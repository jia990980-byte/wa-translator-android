(() => {
  "use strict";

  let settings = { ...WAT_DEFAULTS };

  chrome.storage.local.get(WAT_DEFAULTS, (s) => {
    settings = s;
    applyTransColor();
    scan();
    ensureWidget();
    pushPageCtl();
  });

  // 译文颜色（扩展设置里选），通过 CSS 变量作用到所有译文
  function applyTransColor() {
    const c = /^#[0-9a-f]{6}$/i.test(settings.transColor || "") ? settings.transColor : "";
    if (c) document.documentElement.style.setProperty("--wat-trans-color", c);
    else document.documentElement.style.removeProperty("--wat-trans-color");
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    for (const k in changes) settings[k] = changes[k].newValue;
    if (changes.enterTranslate || changes.callVoice || changes.aliKey || changes.aliWorkspace || changes.aliVoice || changes.callOrigVolume) {
      pushPageCtl();
      updateCallPanel();
    }
    if (Object.keys(changes).every((k) => ["callVoice", "aliModel", "aliVoice", "callOrigVolume"].includes(k))) return;
    if (changes.transColor) applyTransColor();
    // 只是记录了客户语言，不需要刷新别的
    if (Object.keys(changes).every((k) => k === "sentOriginals" || k === "customerLangs")) {
      if (changes.customerLangs) refreshCustomerLang(true);
      return;
    }
    if (changes.translateOwn) { document.querySelectorAll(".wat-slot:not(.wat-voice)").forEach((s) => s.remove()); scan(); }
    if (changes.incomingLang || changes.mtModel || changes.smartArabic || changes.autoTranslate || changes.translateOwn || changes.aliKey || changes.aliWorkspace || changes.aliRegion) {
      resetAll();
    }
    updateWidget();
  });

  // ---------- 翻译请求（限制并发，避免一次打开聊天就发几十个请求） ----------
  const MAX_CONCURRENT = 3;
  let running = 0;
  const queue = [];

  function translate(text, target, context) {
    return new Promise((resolve, reject) => {
      queue.push({ text, target, context, resolve, reject });
      pump();
    });
  }

  function pump() {
    while (running < MAX_CONCURRENT && queue.length) {
      const job = queue.shift();
      running++;
      sendTranslate(job.text, job.target, job.context)
        .then(job.resolve, job.reject)
        .finally(() => { running--; pump(); });
    }
  }

  function sendTranslate(text, target, context) {
    return new Promise((resolve, reject) => {
      try {
        chrome.runtime.sendMessage({ type: "translate", text, target, context }, (r) => {
          if (chrome.runtime.lastError) return reject(new Error(friendlyError(chrome.runtime.lastError.message)));
          if (!r) return reject(new Error("没有收到响应"));
          r.ok ? resolve(r) : reject(new Error(r.error));
        });
      } catch (e) {
        reject(new Error(friendlyError(e.message)));
      }
    });
  }

  function detectLang(text) {
    return new Promise((resolve, reject) => {
      try {
        chrome.runtime.sendMessage({ type: "detect", text }, (r) => {
          if (chrome.runtime.lastError) return reject(new Error(friendlyError(chrome.runtime.lastError.message)));
          r && r.ok ? resolve(r.lang || "") : reject(new Error((r && r.error) || "没有收到响应"));
        });
      } catch (e) {
        reject(new Error(friendlyError(e.message)));
      }
    });
  }

  function friendlyError(m) {
    return /context invalidated/i.test(m || "") ? "扩展已更新，请刷新 WhatsApp 页面" : m;
  }

  // ---------- 收到的消息 ----------
  // WhatsApp 2026 版页面：每条消息是 [data-testid="msg-container"]，
  // 旧版页面用 div.message-in / div.message-out，两种都支持。
  function findMessages() {
    const list = document.querySelectorAll('#main [data-testid="msg-container"]');
    return list.length ? [...list] : [...document.querySelectorAll("div.message-in, div.message-out")];
  }

  const dirs = new WeakMap(); // 谁发的：认过一次就记住，不用每次都量位置
  function direction(msg) {
    const had = dirs.get(msg);
    if (had) return had;
    const d = whoSent(msg);
    if (d) { dirs.set(msg, d); if (window.__watEvery) msg.setAttribute("data-wat-dir", d); } // 手机版的样式要用
    return d;
  }
  function whoSent(msg) {
    // 每个气泡开头都有一段给读屏用的字：「你：」或者客户的名字
    const lab = msg.querySelector('span[aria-label$="："], span[aria-label$=":"]');
    if (lab) return /^(你|您|You)\s*[：:]$/i.test(lab.getAttribute("aria-label")) ? "out" : "in";
    if (msg.classList.contains("message-in") || msg.querySelector('[data-testid="tail-in"]')) return "in";
    if (msg.classList.contains("message-out") || msg.querySelector('[data-testid="tail-out"]')) return "out";
    // 连续消息没有“尾巴”，按气泡在聊天区的左右位置判断（对方在左，自己在右）
    const main = document.querySelector("#main");
    if (!main) return null;
    const m = main.getBoundingClientRect(), r = msg.getBoundingClientRect();
    if (!r.width) return null;
    return (r.left + r.right) / 2 > (m.left + m.right) / 2 ? "out" : "in";
  }

  function getTextEl(msg) {
    // 跳过引用回复里的原消息文字
    return [...msg.querySelectorAll("span.selectable-text")]
      .find((s) => !s.closest('[data-testid*="quoted"], .quoted-mention')) || null;
  }

  // 阿拉伯语消息：把前面几句和引用的那句一起带上，翻译时好理解口语、错别字和“改正上一句”
  const ARABIC = /[\u0600-\u06FF\u0750-\u077F]/;
  function chatContext(el, text) {
    const msg = el.closest('[data-testid="msg-container"], div.message-in, div.message-out');
    if (!msg || !ARABIC.test(text) || !/^zh/i.test(settings.incomingLang)) return undefined;
    const all = findMessages();
    const lines = [];
    for (let i = all.indexOf(msg) - 1; i >= 0 && lines.length < 6; i--) {
      const t = getTextEl(all[i]);
      const line = t && t.innerText.trim();
      if (line) lines.unshift({ me: direction(all[i]) === "out", text: line.slice(0, 200) });
    }
    const q = msg.querySelector(".quoted-mention") || msg.querySelector('[data-testid*="quoted"]');
    return { lines, quote: q ? q.innerText.trim().slice(0, 200) : "", me: direction(msg) === "out" };
  }

  function scan() {
    for (const msg of findMessages()) {
      const dir = direction(msg);
      if (dir === "in" && isVoiceMsg(msg)) { processVoice(msg); continue; }
      if (dir === "in") processMsg(msg, false);
      else if (dir === "out" && settings.translateOwn) processMsg(msg, true);
    }
  }

  // ---------- 语音消息：转文字 + 翻译 ----------
  const VOICE_LABELS = /语音|voice|audio|播放|play|暂停|pause|下载|download/i;
  function isVoiceMsg(msg) {
    if (!msg.querySelector('[role="slider"]')) return false;
    return [...msg.querySelectorAll('button, [role="button"]')].some((b) => VOICE_LABELS.test(b.getAttribute("aria-label") || ""));
  }

  function voiceMsgId(msg) {
    const row = msg.closest("[data-id]");
    return row ? row.getAttribute("data-id") : "";
  }

  // 识别过的语音记在本机：再打开聊天直接显示文字和译文，不用重新识别、不再花钱
  let voiceTexts = {};
  const VOICE_MAX = 3000;
  chrome.storage.local.get({ voiceTexts: {} }, (r) => {
    voiceTexts = r.voiceTexts || {};
    document.querySelectorAll(".wat-slot.wat-voice").forEach((s) => s.remove());
    scan();
  });
  function rememberVoice(msgId, text, lang) {
    voiceTexts[msgId] = { text, lang };
    const keys = Object.keys(voiceTexts);
    if (keys.length > VOICE_MAX) keys.slice(0, keys.length - VOICE_MAX).forEach((x) => delete voiceTexts[x]);
    chrome.storage.local.set({ voiceTexts });
  }

  const voiceAutoDone = new Set();
  function processVoice(msg) {
    if (msg.querySelector(".wat-voice")) return;
    const msgId = voiceMsgId(msg);
    if (!msgId) return;
    const slot = el("div", "wat-slot wat-voice");
    // 语音气泡内部是叠放布局：放到进度条往上最外层的普通区块末尾，才会出现在波形下方而不重叠
    let target = null;
    for (let n = msg.querySelector('[role="slider"]'); n && n !== msg; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (cs.display === "block" && cs.position === "static") target = n;
    }
    (target || msg).appendChild(slot);
    const btn = el("button", "wat-btn", "转文字");
    btn.title = settings.deepgramKey ? "用 Deepgram 识别这条语音，并翻译成中文" : "用 Chrome 自带识别（免费，需要等语音那么长的时间），并翻译成中文";
    btn.addEventListener("click", (e) => { e.stopPropagation(); e.preventDefault(); transcribeVoice(slot, msgId); });
    slot.appendChild(btn);
    if (voiceTexts[msgId]) { transcribeVoice(slot, msgId); return; }
    // 设置里开了“自动转文字”且有 Deepgram Key：新出现的语音自动转
    if (settings.voiceAuto && settings.deepgramKey && !voiceAutoDone.has(msgId)) {
      voiceAutoDone.add(msgId);
      transcribeVoice(slot, msgId);
    }
  }

  let voiceSeq = 0;
  function requestVoice(msgId, mode, lang, onProgress) {
    return new Promise((resolve, reject) => {
      const reqId = "v" + (++voiceSeq) + "_" + Date.now();
      const onMsg = (e) => {
        if (e.source !== window || !e.data || e.data.reqId !== reqId) return;
        if (e.data.__wat === "voice-progress") { onProgress && onProgress(); return; }
        if (e.data.__wat !== "voice-data") return;
        window.removeEventListener("message", onMsg);
        clearTimeout(timer);
        e.data.ok ? resolve(e.data) : reject(new Error(e.data.error || "失败"));
      };
      const timer = setTimeout(() => { window.removeEventListener("message", onMsg); reject(new Error("超时了，请再试一次")); }, 6 * 60 * 1000);
      window.addEventListener("message", onMsg);
      window.postMessage({ __wat: "voice-req", reqId, msgId, mode, lang }, "*");
    });
  }

  function bufToB64(buf) {
    const bytes = new Uint8Array(buf);
    let bin = "";
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }

  function aliAsrReq(buf, mime) {
    return new Promise((resolve, reject) => {
      try {
        chrome.runtime.sendMessage({ type: "ali-asr", b64: bufToB64(buf), mime }, (r) => {
          if (chrome.runtime.lastError) return reject(new Error(friendlyError(chrome.runtime.lastError.message)));
          r && r.ok ? resolve(r) : reject(new Error((r && r.error) || "没有收到响应"));
        });
      } catch (e) { reject(new Error(friendlyError(e.message))); }
    });
  }

  function deepgramFileReq(buf, mime) {
    return new Promise((resolve, reject) => {
      try {
        chrome.runtime.sendMessage({ type: "dg-file", b64: bufToB64(buf), mime }, (r) => {
          if (chrome.runtime.lastError) return reject(new Error(friendlyError(chrome.runtime.lastError.message)));
          r && r.ok ? resolve(r) : reject(new Error((r && r.error) || "没有收到响应"));
        });
      } catch (e) { reject(new Error(friendlyError(e.message))); }
    });
  }

  async function transcribeVoice(slot, msgId) {
    if (slot.dataset.busy) return;
    slot.dataset.busy = "1";
    const setStatus = (t, cls) => slot.replaceChildren(el("span", cls || "wat-loading", t));
    try {
      const saved = voiceTexts[msgId];
      let text = saved ? saved.text : "", lang = saved ? saved.lang : "";
      // 优先用阿里云识别（自动判断语种）；不行再用 Deepgram；最后用 Chrome 自带识别
      let mode = saved ? "done" : settings.aliKey && settings.aliWorkspace ? "ali" : (settings.deepgramKey ? "deepgram" : "chrome");
      if (!saved) setStatus(mode === "chrome" ? "正在下载语音…" : "正在下载并识别语音…");
      if (mode === "ali") {
        const d = await requestVoice(msgId, "deepgram");
        try {
          const r = await aliAsrReq(d.buf, d.mime);
          text = r.text; lang = r.lang;
          if (!text) mode = settings.deepgramKey ? "deepgram" : "done"; // 阿里云没听出文字（比如豪萨语），再让 Deepgram 试一次
        } catch (e) {
          toast("阿里云语音识别失败：" + e.message + (settings.deepgramKey ? "，改用 Deepgram" : "，改用 Chrome 自带识别"), true);
          mode = settings.deepgramKey ? "deepgram" : "chrome";
        }
      }
      if (mode === "deepgram") {
        const d = await requestVoice(msgId, "deepgram");
        try {
          const r = await deepgramFileReq(d.buf, d.mime);
          text = r.text; lang = r.lang;
        } catch (e) {
          // Deepgram 不可用（Key 错、没余额、断网）：改用 Chrome 自带识别
          toast("Deepgram 识别失败：" + e.message + "，改用 Chrome 自带识别", true);
          mode = "chrome";
        }
      }
      if (mode === "chrome") {
        const cl = await customerLang().catch(() => null);
        const speechLang = toSpeechLocale((cl && cl.lang) || "en");
        const d = await requestVoice(msgId, "chrome", speechLang, () => setStatus("正在识别（按" + watLangLabel((cl && cl.lang) || "en") + "识别，需要语音那么长的时间）…"));
        text = d.text; lang = (cl && cl.lang) || "";
      }
      if (!text) {
        slot.replaceChildren(el("span", "wat-note", "（没有识别出文字）"), retryBtn(slot, msgId));
        return;
      }
      if (!saved) rememberVoice(msgId, text, lang);
      const orig = el("div", "wat-voice-orig", "🎤 " + text);
      slot.replaceChildren(orig, el("span", "wat-loading", "翻译中…"));
      let trans = "";
      if (!(lang && (sameLang(lang, settings.incomingLang) || (/^zh/i.test(lang) && /^zh/i.test(settings.incomingLang))))) {
        try {
          const r = await translate(text, settings.incomingLang, chatContext(slot, text));
          trans = (r.translated || "").trim();
          if (norm(trans) === norm(text)) trans = "";
        } catch (e) {
          slot.replaceChildren(orig, el("span", "wat-error", "翻译失败：" + e.message + " "), retryBtn(slot, msgId));
          return;
        }
      }
      const parts = [orig];
      if (trans) {
        const d = el("div", "wat-translation", trans);
        d.title = "点击复制译文";
        d.addEventListener("click", (e) => { e.stopPropagation(); navigator.clipboard.writeText(trans).then(() => toast("译文已复制")); });
        parts.push(d);
      }
      slot.replaceChildren(...parts);
    } catch (e) {
      slot.replaceChildren(el("span", "wat-error", e.message + " "), retryBtn(slot, msgId));
    } finally {
      delete slot.dataset.busy;
    }
  }

  function retryBtn(slot, msgId) {
    const b = el("button", "wat-btn", "重试");
    b.addEventListener("click", (e) => { e.stopPropagation(); e.preventDefault(); transcribeVoice(slot, msgId); });
    return b;
  }

  function hideSlot(slot) { slot.classList.add("wat-hidden"); if (slot.__host) slot.__host.removeAttribute("data-wat-tr"); }
  const LINK_ONLY = /^(?:https?:\/\/\S+|[\w.+-]+@[\w-]+(?:\.[\w-]+)+|(?:www\.\S+|(?:[a-z0-9-]+\.)+(?:com|net|org|cn|co|io|shop|store|info|biz|me|top|vip|app|ng|gh|ke|za|ae|sa|mx|br)(?:\/\S*)?))$/i;
  function processMsg(msg, own) {
    const textEl = getTextEl(msg);
    if (!textEl) return;
    const existing = msg.querySelector(".wat-slot"), raw = textEl.textContent;
    if (existing && existing.__raw === raw) return; // 字没变：不用再看（innerText 会让手机重新排一遍版，很慢）
    const text = textEl.innerText.trim();
    if (!text) return;
    if (existing && existing.dataset.src === text) { existing.__raw = raw; return; }
    if (existing) existing.remove();
    if (LINK_ONLY.test(text)) return; // 只有一个网址或邮箱：没什么可翻的

    const slot = document.createElement("div");
    slot.className = "wat-slot";
    slot.dataset.src = text;
    slot.__raw = raw;
    const host = textEl.closest("div.copyable-text, [data-pre-plain-text]") || textEl.parentElement;
    slot.__host = host;
    if (window.__watZhTop) slot.dataset.top = "1";
    else if (window.__watEvery) host.setAttribute("data-wat-tr", "1"); // 下面有中文：外文末尾不用再给时间留空（样式里用）
    // 中文放在外文下面；电脑版可以选放上面
    host.insertAdjacentElement(window.__watZhTop ? "beforebegin" : "afterend", slot);

    // 我发出的消息：优先显示发送时输入的中文原文（只在这台电脑上看得到）
    if (own) {
      const original = sentOriginalFor(text);
      if (original) {
        if (norm(original) === norm(text)) { hideSlot(slot); return; }
        const d = el("div", "wat-translation wat-own", original);
        d.title = "你发送时输入的中文原文（只有你自己看得到）";
        slot.replaceChildren(d);
        return;
      }
    }

    if (settings.autoTranslate || own) doTranslate(slot, text, false);
    else addButton(slot, text);
  }

  // ---------- 记住“我发出去的译文 ↔ 当时输入的中文” ----------
  // 存在这台电脑的浏览器里，用来在我发出的消息下面显示中文原文
  let sentOriginals = {};
  const SENT_MAX = 5000;
  const sentKey = (s) => String(s || "").replace(/\s+/g, " ").trim().slice(0, 500);
  chrome.storage.local.get({ sentOriginals: {} }, (r) => {
    sentOriginals = r.sentOriginals || {};
    document.querySelectorAll(".wat-slot").forEach((s) => s.remove()); // 用原文重新显示
    scan();
  });

  function sentOriginalFor(text) {
    return sentOriginals[sentKey(text)] || "";
  }

  let sentSaveTimer;
  function rememberSent(translated, original) {
    const k = sentKey(translated);
    if (!k || !original || norm(translated) === norm(original)) return;
    delete sentOriginals[k];
    sentOriginals[k] = original;
    const keys = Object.keys(sentOriginals);
    if (keys.length > SENT_MAX) keys.slice(0, keys.length - SENT_MAX).forEach((x) => delete sentOriginals[x]);
    clearTimeout(sentSaveTimer);
    sentSaveTimer = setTimeout(() => chrome.storage.local.set({ sentOriginals }), 500);
  }

  function addButton(slot, text) {
    slot.replaceChildren();
    const b = el("button", "wat-btn", "翻译");
    b.addEventListener("click", (e) => { e.stopPropagation(); doTranslate(slot, text, true); });
    slot.appendChild(b);
  }

  // ---------- 因为连不上而没翻出来的消息：过一会儿自动再翻，网络一恢复马上翻 ----------
  const failed = new Map(); // 显示位置 → 原文
  const RETRY_WAIT = [5000, 15000, 45000, 90000, 180000];
  let retryTimer = 0, retryStep = 0;
  function queueRetry(slot, text) {
    failed.set(slot, text);
    if (!retryTimer && retryStep < 12) retryTimer = setTimeout(retryFailed, RETRY_WAIT[Math.min(retryStep, RETRY_WAIT.length - 1)]);
  }
  function retryFailed() {
    clearTimeout(retryTimer);
    retryTimer = 0;
    retryStep++;
    const list = [...failed];
    failed.clear();
    for (const [slot, text] of list) if (slot.isConnected && slot.dataset.src === text) doTranslate(slot, text, false);
  }
  window.addEventListener("online", () => { retryStep = 0; retryFailed(); });

  async function doTranslate(slot, text, manual) {
    failed.delete(slot);
    slot.classList.remove("wat-hidden");
    slot.replaceChildren(el("span", "wat-loading", "翻译中…"));
    try {
      const r = await translate(text, settings.incomingLang, chatContext(slot, text));
      const t = (r.translated || "").trim();
      // 这条通了：说明网络好了，之前没翻出来的接着翻
      retryStep = 0;
      if (failed.size) setTimeout(retryFailed, 300);
      if (!t || sameLang(r.detected, settings.incomingLang) || norm(t) === norm(text)) {
        if (manual) slot.replaceChildren(el("span", "wat-note", "（已经是目标语言）"));
        else { slot.replaceChildren(); hideSlot(slot); }
        return;
      }
      const d = el("div", "wat-translation", t);
      d.title = "点击复制译文";
      d.addEventListener("click", (e) => {
        e.stopPropagation();
        navigator.clipboard.writeText(t).then(() => toast("译文已复制"));
      });
      slot.replaceChildren(d);
    } catch (e) {
      const retry = el("button", "wat-btn", "重试");
      retry.addEventListener("click", (ev) => { ev.stopPropagation(); retryStep = 0; doTranslate(slot, text, true); });
      const net = /连不上阿里云|没有收到响应|message (port|channel) closed/i.test(e.message);
      slot.replaceChildren(el("span", "wat-error", "翻译失败：" + e.message + (net ? "。会自动再试 " : " ")), retry);
      if (net) queueRetry(slot, text);
    }
  }

  function sameLang(detected, target) {
    if (!detected) return false;
    const d = detected.toLowerCase(), t = target.toLowerCase();
    if (d === t) return true;
    const db = d.split("-")[0], tb = t.split("-")[0];
    return db === tb && db !== "zh"; // 简繁体之间仍然翻译
  }

  function norm(s) {
    return s.replace(/\s+/g, " ").trim().toLowerCase();
  }

  function resetAll() {
    document.querySelectorAll(".wat-slot").forEach((s) => s.remove());
    scan();
  }

  // ---------- 输入框：翻译后替换 ----------
  function getInput() {
    return document.querySelector('#main footer div[contenteditable="true"]');
  }

  // 悬浮的「译」按钮：挂在页面最外层（不放进 WhatsApp 的输入框里），可以拖到任何位置，位置会记住
  function ensureWidget() {
    const footer = document.querySelector("#main footer");
    const existing = document.querySelector(".wat-widget");
    if (existing) {
      existing.hidden = !footer; // 没打开聊天时隐藏
      return;
    }
    if (!footer) return;

    const w = el("div", "wat-widget");
    w.addEventListener("mousedown", (e) => { if (e.target.tagName !== "SELECT" && e.target.tagName !== "INPUT") e.preventDefault(); });

    const fab = el("button", "wat-fab");
    fab.type = "button";
    fab.append(el("span", "wat-fab-main", "译"), el("span", "wat-fab-lang", ""), el("span", "wat-fab-time", ""));
    const panel = el("div", "wat-panel");
    panel.hidden = true;
    fab.addEventListener("click", (e) => {
      e.preventDefault(); e.stopPropagation();
      if (w.dataset.dragged === "1") { w.dataset.dragged = ""; return; } // 刚拖动过，不算点击
      panel.hidden = !panel.hidden;
      placePopups();
    });
    makeDraggable(w, fab);

    const enterBox = document.createElement("label");
    enterBox.className = "wat-enter";
    enterBox.title = "勾选后：按回车会先翻译成客户的语言再发送；Alt+Enter 发送原文";
    const chk = document.createElement("input");
    chk.type = "checkbox";
    chk.checked = settings.enterTranslate;
    chk.addEventListener("change", () => chrome.storage.local.set({ enterTranslate: chk.checked }));
    enterBox.append(chk, document.createTextNode("回车翻译发送"));

    const sel = document.createElement("select");
    sel.className = "wat-select";
    for (const entry of WAT_OUT_LANGS) {
      const o = document.createElement("option");
      o.value = entry[0];
      o.textContent = watLangOption(entry);
      sel.appendChild(o);
    }
    sel.className = "wat-select wat-cust-lang";
    sel.title = "这个客户用的语言。选好后会记住，以后和这个客户聊天、通话都用这个语言";
    // 选择 = 给“当前这个客户”记住语言；选“自动”= 取消记住
    sel.addEventListener("change", async () => {
      await setCustomerLangForCurrentChat(sel.value === "auto" ? "" : sel.value);
      refreshCustomerLang(true);
    });

    const detected = el("span", "wat-detected", "");

    const btn = el("button", "wat-send-btn", "只翻译不发送");
    btn.title = "把输入框里的文字翻译成客户的语言，先不发送（快捷键 Ctrl+Shift+Enter）";
    btn.addEventListener("click", (e) => { e.preventDefault(); translateInput(false); });

    const langRow = el("div", "wat-row");
    langRow.append(el("span", "wat-label", "客户语言"), sel, detected);
    const timeRow = el("div", "wat-row wat-time-row");
    timeRow.append(el("span", "wat-label", "当地时间"), el("span", "wat-time-text", "—"));
    panel.append(enterBox, langRow, timeRow, btn, el("div", "wat-hint", "回车 = 翻译并发送 · Alt+回车 = 发原文 · Shift+回车 = 换行"));

    w.append(panel, fab);
    document.body.appendChild(w);
    restoreFabPos(w);
    updateFab("");
    refreshCustomerLang(true);
    updateLocalTime();
  }

  // ---------- 悬浮按钮：拖动、记住位置、弹出框朝向 ----------
  const FAB_POS_KEY = "wat_fab_pos";
  function restoreFabPos(w) {
    let pos = null;
    try { pos = JSON.parse(localStorage.getItem(FAB_POS_KEY) || "null"); } catch (_) {}
    // 默认：右下角、输入框上方
    setFabPos(w, pos && typeof pos.right === "number" ? pos : { right: 24, bottom: 96 });
  }
  function setFabPos(w, pos) {
    const maxR = Math.max(0, window.innerWidth - 52), maxB = Math.max(0, window.innerHeight - 52);
    const right = Math.min(Math.max(4, pos.right), maxR), bottom = Math.min(Math.max(4, pos.bottom), maxB);
    w.style.right = right + "px";
    w.style.bottom = bottom + "px";
    w.dataset.right = right; w.dataset.bottom = bottom;
    placePopups();
  }
  function makeDraggable(w, handle) {
    let start = null;
    handle.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      start = { x: e.clientX, y: e.clientY, right: Number(w.dataset.right) || 24, bottom: Number(w.dataset.bottom) || 96, moved: false };
      handle.setPointerCapture(e.pointerId);
    });
    handle.addEventListener("pointermove", (e) => {
      if (!start) return;
      const dx = e.clientX - start.x, dy = e.clientY - start.y;
      if (!start.moved && Math.abs(dx) + Math.abs(dy) < 5) return;
      start.moved = true;
      w.classList.add("wat-dragging");
      setFabPos(w, { right: start.right - dx, bottom: start.bottom - dy });
    });
    const end = () => {
      if (!start) return;
      if (start.moved) {
        w.dataset.dragged = "1";
        try { localStorage.setItem(FAB_POS_KEY, JSON.stringify({ right: Number(w.dataset.right), bottom: Number(w.dataset.bottom) })); } catch (_) {}
      }
      w.classList.remove("wat-dragging");
      start = null;
    };
    handle.addEventListener("pointerup", end);
    handle.addEventListener("pointercancel", end);
  }
  window.addEventListener("resize", () => {
    const w = document.querySelector(".wat-widget");
    if (w) setFabPos(w, { right: Number(w.dataset.right) || 24, bottom: Number(w.dataset.bottom) || 96 });
  });
  // 弹出框：按钮在下半屏就往上弹，在上半屏往下弹；在右半屏靠右对齐，否则靠左
  function placePopups() {
    const w = document.querySelector(".wat-widget");
    if (!w) return;
    const r = w.getBoundingClientRect();
    w.classList.toggle("wat-pop-down", r.top < window.innerHeight / 2);
    w.classList.toggle("wat-pop-left", r.left < window.innerWidth / 2);
  }

  // ---------- 聊天顶部：客户名字的中文、当地时间 ----------
  // 不改动 WhatsApp 的页面：用一层浮在名字和「在线」旁边的文字显示，点击会直接穿过去，不影响点开联系人资料
  const NAME_ZH_KEY = "watNameZh";
  let nameZh = {};
  chrome.storage.local.get({ [NAME_ZH_KEY]: {} }, (s) => { nameZh = s[NAME_ZH_KEY] || {}; });
  const nameAsking = new Set();
  function needsNameZh(name) {
    // 只翻译非拉丁字母的名字（阿拉伯文、俄文、泰文、印地文等）；已经有中文的不翻
    if (!name || /[\u4e00-\u9fff]/.test(name)) return false;
    if (window.__watNamesOff) {
      if (window.__watNamesOff()) return false;
      return (name.match(/\p{L}/gu) || []).length >= 2; // 英文等也译；纯号码、表情不译
    }
    return /[\u0400-\u04FF\u0590-\u05FF\u0600-\u06FF\u0750-\u077F\u0900-\u0DFF\u0E00-\u0E7F\u1000-\u109F\u1780-\u17FF\uAC00-\uD7AF\u3040-\u30FF]/.test(name);
  }
  function askNameZh(name) {
    if (nameZh[name] || nameAsking.has(name) || !needsNameZh(name)) return;
    nameAsking.add(name);
    if (window.__watNamesOff) { // 攒几个一起译，英文名也译
      nameQueue.push(name);
      if (!nameTimer) nameTimer = setTimeout(sendNames, 400);
      return;
    }
    translate(name, "zh-CN").then((r) => {
      const zh = ((r && r.translated) || "").trim();
      if (zh && zh !== name) {
        nameZh[name] = zh.slice(0, 40);
        const keys = Object.keys(nameZh);
        if (keys.length > 2000) delete nameZh[keys[0]];
        chrome.storage.local.set({ [NAME_ZH_KEY]: nameZh });
      }
    }).catch(() => {}).finally(() => { setTimeout(() => nameAsking.delete(name), 60000); });
  }

  const nameQueue = [];
  let nameTimer = 0;
  function sendNames() {
    nameTimer = 0;
    const list = nameQueue.splice(0, 20);
    if (!list.length) return;
    if (nameQueue.length) nameTimer = setTimeout(sendNames, 1500);
    // 没连上的一分钟后再试；译不出来的这次打开就不再问
    const again = () => setTimeout(() => list.forEach((n) => nameAsking.delete(n)), 60000);
    try {
      chrome.runtime.sendMessage({ type: "names", list }, (r) => {
        if (chrome.runtime.lastError || !r || !r.ok) return again();
        list.forEach((n, i) => { if (r.list[i]) nameZh[n] = r.list[i]; });
        const keys = Object.keys(nameZh);
        keys.slice(0, Math.max(0, keys.length - 2000)).forEach((k) => delete nameZh[k]);
        chrome.storage.local.set({ [NAME_ZH_KEY]: nameZh });
      });
    } catch (e) { again(); }
  }
  const nameKey = (s) => String(s || "").replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, "").trim();
  // 聊天列表用：有译好的就给，没有就排队去译
  window.__watNameZh = (name) => { const n = nameKey(name); askNameZh(n); return nameZh[n] || ""; };

  function textRect(node) {
    try { const r = document.createRange(); r.selectNodeContents(node); return r.getBoundingClientRect(); } catch (_) { return node.getBoundingClientRect(); }
  }
  let chatTitle = "";
  let hdrDiag = "";
  function leafTexts(root) {
    const out = [];
    for (const e of root.querySelectorAll("span, div, h1, h2")) {
      if (e.closest(".wat-hdr")) continue;
      const t = (e.textContent || "").trim();
      if (!t || t.length > 120) continue;
      // 只要“自己直接带文字”的元素
      if (![...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
      if (e.closest(".wat-hdr-line, .wat-hdr-zh")) continue; // 我们自己加的字不算
      out.push(e);
    }
    return out;
  }
  function headerParts() {
    const main = document.querySelector("#main");
    if (!main) { hdrDiag = "没打开聊天"; return null; }
    const head = main.querySelector("header") || main.firstElementChild;
    if (!head) { hdrDiag = "没找到聊天顶部"; return null; }
    const leaves = leafTexts(head).filter((e) => { const r = textRect(e); return r.width > 0 && r.height > 0; });
    // 名字：① 和 WhatsApp 记录的客户名字一样的文字 ② span[dir=auto] ③ 顶部第一段文字
    const norm2 = (s) => (s || "").replace(/[\u200e\u200f\u202a-\u202e\s]/g, "");
    let nameEl = chatTitle ? leaves.find((e) => norm2(e.textContent) === norm2(chatTitle)) : null;
    if (!nameEl) nameEl = head.querySelector("span[dir='auto']");
    if (!nameEl) nameEl = leaves[0];
    if (!nameEl) { hdrDiag = "顶部没找到名字（共 " + leaves.length + " 段文字）"; return null; }
    const nr = textRect(nameEl);
    if (!nr.width) { hdrDiag = "名字没有大小"; return null; }
    let sub = null, sr = null;
    for (const s of leaves) {
      if (s === nameEl || nameEl.contains(s) || s.contains(nameEl)) continue;
      const r = textRect(s);
      if (r.height > 0 && r.height < 40 && r.top >= nr.bottom - 4 && Math.abs(r.left - nr.left) < 24) { sub = s; sr = r; break; } // 和名字左对齐的才是名字下面那行
    }
    const name = (nameEl.textContent || nameEl.getAttribute("title") || chatTitle || "").replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, "").trim();
    return { head, hr: head.getBoundingClientRect(), nameEl, name, nr, sub, sr };
  }
  function hdrEl(cls) {
    let e = document.querySelector("body > ." + cls);
    if (!e) { e = el("div", "wat-hdr " + cls, ""); document.body.appendChild(e); }
    return e;
  }
  function placeHdr(e, text, left, top, maxRight) {
    if (!text) { e.hidden = true; return; }
    e.hidden = false;
    e.textContent = text;
    e.style.left = Math.round(left) + "px";
    e.style.top = Math.round(top) + "px";
    e.style.maxWidth = Math.max(40, Math.round(maxRight - left)) + "px";
  }
  // 手机版：WhatsApp 顶部每一块都有固定的名字，直接用，不用量位置
  function phoneHeader() {
    if (!window.__watEvery) return false;
    const col = document.querySelector('#main [data-testid="conversation-info-header-content"]');
    if (!col) return !document.getElementById("main");
    const nameEl = col.querySelector('[data-testid="conversation-info-header-chat-title"]') || col.querySelector("span[dir='auto']");
    if (!nameEl) return false;
    const name = (nameEl.textContent || "").replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, "").trim();
    if (!name) return true;
    refreshHeaderCC(name);
    askNameZh(name);
    const zh = window.__watNamesOff && window.__watNamesOff() ? "" : nameZh[name], t = curLocal;
    writeHeader(col, nameEl, zh || "", !t ? "" : window.__watHdrTime ? window.__watHdrTime(t, curCC) : t.country + " " + t.time, !!(t && t.night), true);
    return true;
  }
  function updateHeaderInfo() {
    if (phoneHeader()) return;
    const nameBox = hdrEl("wat-hdr-name");
    const timeBox = hdrEl("wat-hdr-time");
    const p = headerParts();
    // 顶部被别的东西盖住（弹窗、资料面板）时不显示
    let visible = !!p;
    if (p) {
      const hit = document.elementFromPoint(p.nr.left + 2, p.nr.top + p.nr.height / 2);
      visible = !!hit && !!hit.closest("#main");
      if (!visible) hdrDiag = "顶部被别的东西盖住";
    }
    if (!visible) { nameBox.hidden = true; timeBox.hidden = true; saveHdrDiag(); return; }
    refreshHeaderCC(p.name);
    // 右边留给 WhatsApp 的通话、搜索按钮
    const maxRight = p.hr.right - 150;
    askNameZh(p.name);
    const zh = window.__watNamesOff && window.__watNamesOff() ? "" : nameZh[p.name];
    placeHdr(nameBox, zh ? "（" + zh + "）" : "", p.nr.right + 6, p.nr.top + (p.nr.height - 18) / 2, maxRight);
    const t = curLocal;
    const tText = !t ? "" : window.__watHdrTime ? window.__watHdrTime(t, curCC)
      : t.country + " " + t.time + "（" + watDiffText(t.diff) + (t.night ? "，深夜" : "") + "）";
    const night = !!(t && t.night);
    const col = titleColumn(p.head, p.nameEl);
    if (col) {
      nameBox.hidden = true;
      timeBox.hidden = true;
      // 手机顶部窄：我们这行顶替网页自己那行；电脑上够高，网页的「在线」等照常显示
      writeHeader(col, p.nameEl, zh || "", tText, night, document.documentElement.classList.contains("wat-mobile"));
    } else {
      if (p.sr) placeHdr(timeBox, tText ? "· " + tText : "", p.sr.right + 8, p.sr.top + (p.sr.height - 16) / 2, maxRight);
      else placeHdr(timeBox, tText, p.nr.left, p.nr.bottom + 2, maxRight);
      timeBox.classList.toggle("wat-hdr-night", night);
    }
    hdrDiag = "名字「" + p.name.slice(0, 20) + "」" + (zh ? "→" + zh : (needsNameZh(p.name) ? "（中文翻译中/失败）" : "（不用翻译）")) +
      "｜副标题：" + (p.sub ? "「" + (p.sub.textContent || "").trim().slice(0, 12) + "」" : "没有") +
      "｜当地时间：" + (t ? t.time : "没有（" + (curCC ? "区号 " + curCC : "没拿到手机号") + "）");
    saveHdrDiag();
  }
  // 名字和地区时间所在的那一块（头像右边）：手机版 mobile.js 已经打好记号；电脑版在这里找
  function titleColumn(head, nameEl) {
    const marked = head.querySelector('[data-wat-h="title"]');
    if (marked && marked.contains(nameEl)) return marked;
    if (document.documentElement.classList.contains("wat-mobile")) return null;
    const left = nameEl.getBoundingClientRect().left;
    const isAvatar = (c) => { const r = c.getBoundingClientRect(); return r.width >= 28 && r.width <= 64 && Math.abs(r.width - r.height) <= 4 && r.right <= left + 4; };
    for (let n = nameEl; n && n !== head; n = n.parentElement) {
      if ([...n.parentElement.children].some((c) => c !== n && isAvatar(c))) return n === nameEl ? null : n;
    }
    return null;
  }

  // 中文名跟在名字后面，地区和时间写在名字下面一行，都写进网页顶部里面
  // （浮在上面的字会被白色顶栏盖住，看不到）
  function writeHeader(col, nameEl, zh, text, night, replaceSub) {
    const row = nameEl.parentElement;
    let z = col.querySelector(".wat-hdr-zh");
    if (zh && row && row !== col) {
      if (!z || z.parentElement !== row) {
        if (z) z.remove();
        z = el("span", "wat-hdr-zh");
        row.appendChild(z);
      }
      row.classList.add("wat-hdr-namerow");
      if (z.textContent !== "（" + zh + "）") z.textContent = "（" + zh + "）";
    } else if (z) z.remove();
    let line = col.querySelector(":scope > .wat-hdr-line");
    if (!line) { line = el("div", "wat-hdr-line"); col.appendChild(line); }
    // 手机上网页名字下面那行（在线、点击查看资料）让位；对方正在输入时还是显示它的
    const others = [...col.children].filter((c) => c !== line && c !== nameEl && !c.contains(nameEl));
    const typing = replaceSub && others.some((c) => /正在|typing|recording/i.test(c.textContent || ""));
    const show = !!text && !typing;
    others.forEach((c) => c.classList.toggle("wat-hdr-hide", show && replaceSub));
    line.hidden = !show;
    line.classList.toggle("wat-hdr-night", night);
    const key = text + "|" + col.clientWidth;
    if (!show || line.dataset.key === key) return;
    line.dataset.key = key;
    // 放不下就依次去掉“深夜”（颜色已经标出来了）、星期、国旗
    const short = text.replace(/ 深夜$/, "");
    const shorter = short.replace(/ 周./, "");
    for (const s of [text, short, shorter, shorter.replace(/^[\u{1F1E6}-\u{1F1FF}]{2} /u, "")]) {
      if (line.textContent !== s) line.textContent = s;
      if (line.scrollWidth <= line.clientWidth + 1) break;
    }
  }
  let savedHdrDiag = "";
  function saveHdrDiag() {
    if (hdrDiag === savedHdrDiag) return;
    savedHdrDiag = hdrDiag;
    try { chrome.storage.local.set({ watHdrDiag: hdrDiag + "（" + new Date().toLocaleTimeString() + "）" }); } catch (_) {}
  }
  if (window.__watEvery) window.__watEvery(400, updateHeaderInfo, 5000); else setInterval(updateHeaderInfo, 400);

  // ---------- 客户当地时间（按手机号区号） ----------
  let curCC = "";
  let curLocal = null;

  // 用哪个号码：以前只在判断客户语言时顺带查一次，手机慢、那一下没查到就一直空着。现在没查到就接着查；
  // 网页里查不到时用聊天列表里同名的号码，没存名字的客户名字本身就是号码
  const hdrCC = { name: null, cc: "", at: 0, busy: false };
  function setCC(cc) {
    if (cc === curCC) return;
    curCC = cc;
    updateLocalTime();
  }
  function refreshHeaderCC(name) {
    if (name !== hdrCC.name) { hdrCC.name = name; hdrCC.cc = ""; hdrCC.at = 0; setCC(""); }
    if (hdrCC.busy || Date.now() - hdrCC.at < (hdrCC.cc ? 10000 : 1000)) return;
    hdrCC.busy = true;
    getActiveChatInfo(2000).then((info) => {
      hdrCC.busy = false;
      if (name !== hdrCC.name) return;
      hdrCC.at = Date.now();
      if (info && info.isGroup) return;
      let pn = (info && info.pn) || "";
      if (!pn && /^\+[\d\s()\-]{7,24}$/.test(name)) pn = name.replace(/\D/g, "");
      if (!pn && window.__watPnByName) pn = window.__watPnByName(name);
      const cc = pn ? watTzCode(pn) : "";
      if (cc) hdrCC.cc = cc;
      setCC(hdrCC.cc);
    });
  }
  function updateLocalTime() {
    curLocal = curCC ? watLocalTime(curCC) : null;
    const t = curLocal;
    const fabTime = document.querySelector(".wat-widget .wat-fab-time");
    if (fabTime) {
      fabTime.textContent = t ? t.time : "";
      fabTime.classList.toggle("wat-night", !!(t && t.night));
    }
    const txt = document.querySelector(".wat-widget .wat-time-text");
    if (txt) {
      txt.textContent = t
        ? t.time + " " + t.country + (t.multi ? "（多时区）" : "") + " · " + watDiffText(t.diff) + " · " + (t.night ? "深夜" : (t.work ? "工作时间" : "非工作时间"))
        : "看不出（没有手机号）";
      txt.classList.toggle("wat-night-text", !!(t && t.night));
    }
    const fab = document.querySelector(".wat-widget .wat-fab");
    if (fab && t) fab.title = fab.title.replace(/\n当地时间.*$/, "") + "\n当地时间 " + t.time + "（" + t.country + "，" + watDiffText(t.diff) + "）";
    callLocalTime();
  }
  // 通话窗口上的当地时间：电话那头的人的，不是现在打开的这个聊天的
  function callLocalTime() {
    const cvTime = document.querySelector(".wat-cv .wat-cv-local");
    if (!cvTime) return;
    const t = peer ? (peer.pn ? watLocalTime(watTzCode(peer.pn)) : null) : curLocal;
    cvTime.textContent = t ? "客户当地 " + t.time : "";
  }
  setInterval(updateLocalTime, 30000);

  function updateWidget() {
    document.querySelectorAll(".wat-widget .wat-enter input").forEach((c) => (c.checked = settings.enterTranslate));
    updateFab(null);
    refreshCustomerLang(true);
  }

  // 圆形按钮上显示：发送语言（自动时显示识别出的客户语言），关闭回车翻译时变灰
  let fabDetected = "";
  function updateFab(detectedCode) {
    if (detectedCode !== null) fabDetected = detectedCode || "";
    const fab = document.querySelector(".wat-widget .wat-fab");
    if (!fab) return;
    const code = fabDetected;
    const short = code ? code.split("-")[0].toUpperCase() : "自动";
    fab.querySelector(".wat-fab-lang").textContent = short;
    fab.classList.toggle("wat-off", !settings.enterTranslate);
    fab.title = (settings.enterTranslate ? "回车翻译发送：开" : "回车翻译发送：关") +
      "\n客户语言：" + (code ? watLangLabel(code) : "还没识别出来") + "\n点击打开设置";
  }

  // ---------- 判断客户语言 ----------
  function lastCustomerTexts(max) {
    const out = [];
    const msgs = findMessages();
    for (let i = msgs.length - 1; i >= 0 && out.length < max; i--) {
      if (direction(msgs[i]) !== "in") continue;
      const t = getTextEl(msgs[i]);
      const text = t && t.innerText.trim();
      // 太短的（如 "ok"、表情）判断不准，跳过
      if (text && text.replace(/[\s\p{P}\p{S}\d]/gu, "").length >= 3) out.push(text);
    }
    return out;
  }

  // 向页面里的 call-hook.js 询问当前聊天对象的手机号（只在本机用来判断区号）
  let chatReqSeq = 0;
  function getActiveChatInfo(wait) {
    return new Promise((resolve) => {
      const reqId = "r" + (++chatReqSeq) + "_" + Date.now();
      const onMsg = (e) => {
        if (e.source !== window || !e.data || e.data.__wat !== "chat-info" || e.data.reqId !== reqId) return;
        window.removeEventListener("message", onMsg);
        clearTimeout(timer);
        resolve(e.data.ok ? e.data : null);
      };
      const timer = setTimeout(() => { window.removeEventListener("message", onMsg); resolve(null); }, wait || 400);
      window.addEventListener("message", onMsg);
      window.postMessage({ __wat: "chat-req", reqId }, "*");
    });
  }

  // ---------- 按客户记住语言 ----------
  // 用手机号作为客户标识（没有号码时用聊天编号），存在 settings.customerLangs 里
  function chatKeyOf(info) {
    if (info && info.pn) return "pn:" + info.pn;
    if (info && info.chat) return "chat:" + info.chat;
    const id = currentChatId();
    return id ? "aria:" + id : "";
  }

  async function setCustomerLangForCurrentChat(lang) { await rememberLang(chatKeyOf(await getActiveChatInfo()), lang); }
  async function rememberLang(key, lang) {
    if (!key) { toast("没识别出当前客户，无法记住语言", true); return; }
    const map = Object.assign({}, settings.customerLangs || {});
    if (lang) map[key] = lang; else delete map[key];
    settings.customerLangs = map;
    await chrome.storage.local.set({ customerLangs: map });
    toast(lang ? "已记住：这个客户用" + watLangLabel(lang) : "已改回自动判断");
  }

  // 客户语言：⓪ 你给这个客户记住的语言 ① 手机号国家区号 ② 客户最近的消息内容
  // 返回 { lang, how, remembered }，how 是给人看的判断依据
  async function customerLang() {
    const info = await getActiveChatInfo();
    const key = chatKeyOf(info);
    const saved = key && settings.customerLangs && settings.customerLangs[key];
    if (saved) return { lang: saved, how: "你为这个客户记住的语言", remembered: true };
    if (settings.phoneLang) {
      if (info && info.pn) {
        const cc = watCountryCode(info.pn);
        const lang = watLangForCountry(cc, settings.countryLangOverrides);
        if (lang) return { lang, how: "按手机号 +" + cc };
      }
    }
    const texts = lastCustomerTexts(5);
    for (const text of texts) {
      const lang = await detectLang(text);
      if (lang && !sameLang(lang, settings.incomingLang)) return { lang, how: "按客户消息内容" };
    }
    return null;
  }

  // 发送语言：给这个客户记住的 > 设置里固定的 > 自动判断
  async function resolveTarget() {
    const r = await customerLang();
    if (r && r.remembered) return r.lang;
    if (settings.outgoingLang !== "auto") return settings.outgoingLang;
    if (!r) throw new Error("还看不出客户用什么语言，请点输入框右边的「译」按钮，给这个客户选择语言");
    return r.lang;
  }

  let lastLangKey = "";
  async function refreshCustomerLang(force) {
    const span = document.querySelector(".wat-widget .wat-detected");
    if (!span) return;
    const sel = document.querySelector(".wat-widget .wat-cust-lang");
    const key = currentChatId() + "|" + (lastCustomerTexts(1)[0] || "");
    if (!force && key === lastLangKey) return;
    lastLangKey = key;
    try {
      getActiveChatInfo().then((info) => { chatTitle = (info && info.title) || ""; });
      let r = await customerLang();
      // 没给这个客户记住语言、但设置里固定了发送语言：按固定的来
      if (!(r && r.remembered) && settings.outgoingLang !== "auto") r = { lang: settings.outgoingLang, how: "扩展设置里固定的发送语言" };
      const lang = r && r.lang;
      if (lang && lang !== callTarget) { callTarget = lang; pushPageCtl(); updateCallPanel(); }
      if (sel) sel.value = r && r.remembered ? lang : "auto";
      const ccMatch = r && r.how.match(/\+\d+/);
      span.textContent = lang
        ? (r.remembered ? "✓ 已记住" : "→ " + watLangLabel(lang) + (ccMatch ? "（" + ccMatch[0] + "）" : ""))
        : "→ 未识别";
      span.title = lang ? "判断依据：" + r.how : "看不出客户语言（群聊或客户还没发消息），回车时请手动选择语言";
      updateFab(lang || "");
    } catch (_) {
      span.textContent = "";
      updateFab("");
    }
  }

  // ---------- 翻译输入框，可选自动发送 ----------
  let busy = false;
  let lastTranslated = "";

  async function translateInput(andSend) {
    if (busy) return;
    const input = getInput();
    if (!input) return;
    // 编辑器里每一行是一个段落，innerText 会用两个换行分隔，这里还原成一个
    const text = input.innerText.replace(/\n\n/g, "\n").trim();
    if (!text) return;

    // 刚翻译过、内容没改，直接发送，不再重复翻译
    if (andSend && lastTranslated && norm(text) === norm(lastTranslated)) {
      lastTranslated = "";
      hideNumWarn();
      return clickSend();
    }
    hideNumWarn();

    busy = true;
    const btn = document.querySelector(".wat-send-btn");
    const btnText = btn && btn.textContent;
    if (btn) { btn.disabled = true; btn.textContent = "翻译中…"; }
    toast("翻译中…");
    try {
      const target = await resolveTarget();
      // 客户和你用同一种语言（例如都是中文）：不翻译，说清楚原因
      if (sameLang(target, settings.incomingLang) || (/^zh/i.test(target) && /^zh/i.test(settings.incomingLang))) {
        if (andSend) {
          lastTranslated = "";
          const ok = await clickSend();
          toast(ok ? "这个客户的语言是" + watLangLabel(target) + "，不用翻译，已按原文发送"
                   : "这个客户的语言是" + watLangLabel(target) + "，不用翻译；没找到发送按钮，请再按一次回车", !ok);
        } else {
          toast("这个客户的语言是" + watLangLabel(target) + "，不用翻译。语言不对的话，点「译」按钮给他选语言");
        }
        return;
      }
      // 手机 App：有人民币价格时换成客户的货币（先让你确认）
      let source = text;
      if (window.__watPrice) {
        source = await window.__watPrice(text);
        if (source === null) { toast("已取消，消息没有发送"); return; }
        toast("翻译中…");
      }
      const r = await translate(source, target);
      const t = (r.translated || "").trim();
      if (!t) throw new Error("翻译结果为空");
      if (!(await setInputText(input, t, text))) throw new Error("无法写入输入框，已恢复原文");
      rememberSent(t, source);

      // 数字和价格检查：原文里的数字在译文里找不到，就先不发，让你确认
      const numDiff = settings.numberCheck !== false ? watCompareNumbers(source, t) : null;
      if (numDiff && andSend) {
        lastTranslated = t; // 再按一次回车 = 照发
        showNumWarn(input, source, t, numDiff);
        toast("数字对不上，消息还没发送，请确认", true);
        return;
      }
      hideNumWarn();

      if (andSend) {
        lastTranslated = "";
        if (!(await clickSend())) {
          lastTranslated = t;
          toast("已翻译成" + watLangLabel(target) + "，但没找到发送按钮，请再按一次回车", true);
          return;
        }
        toast("已翻译成" + watLangLabel(target) + "并发送");
      } else {
        lastTranslated = t;
        toast("已翻译成" + watLangLabel(target) + (window.__watMobile ? "，看没问题再点发送" : "，检查后按回车发送"));
      }
    } catch (e) {
      toast("翻译失败：" + e.message + "（消息未发送）", true);
    } finally {
      busy = false;
      if (btn) { btn.disabled = false; btn.textContent = btnText; }
    }
  }

  // ---------- 数字对不上时的提示框（在悬浮按钮旁边，处理完就消失） ----------
  function fmtNum(v) {
    const n = Number(v);
    return isNaN(n) ? String(v) : n.toLocaleString("en-US", { maximumFractionDigits: 4 });
  }
  // 把一段文字里“数值在 bad 里”的数字标出来
  function markNumbers(text, bad, cls) {
    const box = el("span", "wat-nw-text", "");
    const re = /\d[\d,.\u00A0\u202F ]*\d|\d/g;
    let last = 0, m;
    while ((m = re.exec(text))) {
      const vals = watExtractNumbers(m[0]).map((v) => String(Math.round(v * 10000) / 10000));
      if (vals.some((v) => bad.has(v))) {
        box.append(document.createTextNode(text.slice(last, m.index)), el("mark", cls, m[0]));
        last = m.index + m[0].length;
      }
    }
    box.append(document.createTextNode(text.slice(last)));
    return box;
  }
  function hideNumWarn() {
    const old = document.querySelector(".wat-numwarn");
    if (old) old.remove();
  }
  function showNumWarn(input, original, translated, diff) {
    hideNumWarn();
    const w = document.querySelector(".wat-widget");
    if (!w) { toast("数字对不上：原文的 " + diff.missing.map(fmtNum).join("、") + " 在译文里找不到。确认没问题再按一次回车发送", true); return; }
    const panel = w.querySelector(".wat-panel");
    if (panel) panel.hidden = true;
    const box = el("div", "wat-numwarn");
    box.append(el("div", "wat-nw-title", "数字对不上，消息还没发送"));
    const srcRow = el("div", "wat-nw-row");
    srcRow.append(el("div", "wat-nw-label", "你写的"), markNumbers(original, new Set(diff.missing), "wat-nw-miss"));
    const dstRow = el("div", "wat-nw-row");
    dstRow.append(el("div", "wat-nw-label", "译文"), markNumbers(translated, new Set(diff.extra), "wat-nw-extra"));
    const why = el("div", "wat-nw-why",
      "原文有 " + diff.missing.map(fmtNum).join("、") + "，译文里没有" +
      (diff.extra.length ? "；译文多了 " + diff.extra.map(fmtNum).join("、") : "") + "。");
    const btns = el("div", "wat-nw-btns");
    const fix = el("button", "wat-nw-fix", "回去改一下");
    fix.type = "button";
    fix.addEventListener("click", async (e) => {
      e.preventDefault(); e.stopPropagation();
      hideNumWarn();
      lastTranslated = "";
      await setInputText(input, original);
      try { input.focus(); } catch (_) {}
    });
    const go = el("button", "wat-nw-go", "没问题，照发");
    go.type = "button";
    go.addEventListener("click", async (e) => {
      e.preventDefault(); e.stopPropagation();
      hideNumWarn();
      lastTranslated = "";
      if (await clickSend()) toast("已发送"); else toast("没找到发送按钮，请按一次回车", true);
    });
    btns.append(fix, go);
    box.append(srcRow, dstRow, why, btns, el("div", "wat-hint", "也可以直接再按一次回车照发"));
    box.addEventListener("mousedown", (e) => { if (e.target.tagName !== "BUTTON") e.preventDefault(); });
    w.appendChild(box);
    placePopups();
  }

  const SEND_LABELS = /^(发送|發送|send|kirim|hantar|enviar|envoyer|senden|invia|送信|보내기|отправить|إرسال|gửi|ส่ง)$/i;

  function findSendButton() {
    const footer = document.querySelector("#main footer");
    if (!footer) return null;
    const btns = [...footer.querySelectorAll('button, [role="button"]')].filter((b) => !b.closest(".wat-widget"));
    return btns.find((b) => SEND_LABELS.test((b.getAttribute("aria-label") || "").trim())) ||
      btns.find((b) => b.querySelector('[data-icon*="send"]') || b.getAttribute("data-testid") === "send") ||
      null;
  }

  async function clickSend() {
    for (let i = 0; i < 15; i++) {
      const b = findSendButton();
      if (b) { sendClickBypass = true; try { b.click(); } finally { setTimeout(() => { sendClickBypass = false; }, 0); } return true; }
      await sleep(70);
    }
    // 备用：模拟一次回车，让 WhatsApp 自己发送
    const input = getInput();
    if (!input) return false;
    bypassNextEnter = true;
    input.dataset.watBypass = "1"; // 告诉页面里的回车拦截：这一下是扩展自己按的，放行
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true, cancelable: true }));
    await sleep(300);
    return norm(input.innerText) === "";
  }

  function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

  function selectAllIn(node) {
    const range = document.createRange();
    range.selectNodeContents(node);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  }

  // WhatsApp 的编辑器（Lexical）不认“选中后直接覆盖”，所以先清空、再逐行写入。
  async function clearInput(input) {
    for (let i = 0; i < 3 && norm(input.innerText) !== ""; i++) {
      input.focus();
      selectAllIn(input);
      await sleep(30);
      input.dispatchEvent(new InputEvent("beforeinput", { inputType: "deleteContentBackward", bubbles: true, cancelable: true }));
      await sleep(40);
    }
    return norm(input.innerText) === "";
  }

  async function insertText(input, text) {
    input.focus();
    await sleep(20);
    const lines = text.split("\n");
    for (let i = 0; i < lines.length; i++) {
      if (i > 0) {
        input.dispatchEvent(new InputEvent("beforeinput", { inputType: "insertParagraph", bubbles: true, cancelable: true }));
        await sleep(20);
      }
      if (lines[i]) {
        document.execCommand("insertText", false, lines[i]);
        await sleep(20);
      }
    }
    await sleep(50);
  }

  // 成功返回 true；失败时把原文写回去，返回 false
  async function setInputText(input, text, original) {
    if (await clearInput(input)) {
      await insertText(input, text);
      if (norm(input.innerText) === norm(text)) return true;
    }
    if (await clearInput(input)) await insertText(input, original);
    return false;
  }

  // 点工具条以外的地方，收起设置面板
  document.addEventListener("click", (e) => {
    document.querySelectorAll(".wat-widget").forEach((w) => {
      if (!w.contains(e.target)) w.querySelector(".wat-panel").hidden = true;
    });
  }, true);

  let bypassNextEnter = false;
  let sendClickBypass = false;

  // 打开「先看译文再发」时：第一次只翻译，内容没改再点一次才发出
  function sendNow() {
    if (!settings.previewFirst) return true;
    const input = getInput();
    return !!input && !!lastTranslated && norm(input.innerText) === norm(lastTranslated);
  }
  let longPressAt = 0;

  // ---------- 发图片、文件时写的配文：写中文也先翻译成客户的语言，再和图片一起发 ----------
  function captionBox() {
    const b = document.getElementById("main") && document.querySelector('[data-testid="media-caption-input-container"]');
    return b && b.isContentEditable && b.getBoundingClientRect().width ? b : null;
  }
  function captionSend(box) {
    const page = box.closest('[data-testid="drawer-middle"]') || document.body;
    return [...page.querySelectorAll('button, [role="button"]')].find((b) => !b.closest("#main footer") && /^(发送|發送|send\b)/i.test((b.getAttribute("aria-label") || "").trim())) || null;
  }
  const captionText = (box) => box.innerText.replace(/\n\n/g, "\n").trim();
  const HAN = /[\u3400-\u9fff]/;
  let captionBusy = false;
  const captionOk = new Set();    // 已经翻好的、不用翻的
  const captionOf = new Map();    // 几张图各写各的配文：缩略图 → 它的配文
  const captionNew = (t) => HAN.test(t) && !captionOk.has(norm(t));
  const thumbNow = () => document.querySelector('[data-testid="media-editor-attachment-thumb"][aria-selected="true"]');
  const captionOthers = () => { const cur = thumbNow(); return [...captionOf].filter(([t, x]) => t.isConnected && t !== cur && captionNew(x)).map(([t]) => t); };
  const captionWants = (box) => captionBusy || captionNew(captionText(box)) || captionOthers().length > 0;
  // 点别的缩略图之前，先记下这张写了什么
  window.addEventListener("click", (e) => {
    if (!e.target || !e.target.closest || !e.target.closest('[data-testid="media-editor-attachment-thumb"]')) return;
    const box = captionBox(), t = thumbNow();
    [...captionOf.keys()].forEach((k) => { if (!k.isConnected) captionOf.delete(k); });
    if (box && t) captionOf.set(t, captionText(box));
  }, true);
  async function showThumb(t) {
    if (!t || !t.isConnected) return null;
    if (thumbNow() !== t) t.click();
    for (let i = 0; i < 25; i++) { await sleep(60); if (thumbNow() === t && captionBox()) { await sleep(60); return captionBox(); } }
    return null;
  }
  // 翻译一张图的配文。返回 false = 先别发
  async function turnCaption(box, target) {
    const text = captionText(box);
    if (!captionNew(text)) return true;
    let source = text;
    if (window.__watPrice) {
      source = await window.__watPrice(text);
      if (source === null) { toast("已取消，还没有发送"); return false; }
    }
    toast("正在翻译配文…");
    const t = ((await translate(source, target)).translated || "").trim();
    if (!t) throw new Error("翻译结果为空");
    if (!(await setInputText(box, t, text))) throw new Error("写不进去，已恢复原文");
    rememberSent(t, source);
    captionOk.add(norm(t));
    if (settings.numberCheck !== false && watCompareNumbers(source, t)) { toast("配文里的数字对不上，还没发。核对好，再点一次发送", true); return false; }
    return true;
  }
  async function sendCaption(box) {
    if (captionBusy) return;
    captionBusy = true;
    const cur = thumbNow();
    const fire = () => { const b = captionBox() && captionSend(captionBox()); if (!b) return false; sendClickBypass = true; try { b.click(); } finally { setTimeout(() => { sendClickBypass = false; }, 0); } return true; };
    try {
      const target = await resolveTarget(), others = captionOthers();
      if (sameLang(target, settings.incomingLang) || (/^zh/i.test(target) && /^zh/i.test(settings.incomingLang))) { fire(); return; }
      for (const t of others) {
        const b = await showThumb(t);
        if (!b) throw new Error("有一张图的配文没翻到，请点开那张看看");
        if (!(await turnCaption(b, target))) return;
        captionOf.set(t, captionText(b));
      }
      if (others.length) { box = await showThumb(cur); if (!box) throw new Error("请再点一次发送"); }
      if (!(await turnCaption(box, target))) return;
      if (settings.previewFirst) { toast("配文已翻译成" + watLangLabel(target) + "，看没问题再点发送"); return; }
      const ok = fire();
      toast(ok ? "配文已翻译成" + watLangLabel(target) + "，一起发送" : "配文已翻译好，请再点一次发送", !ok);
    } catch (e) {
      toast("配文翻译失败：" + e.message + "（还没有发送）", true);
    } finally {
      captionBusy = false;
    }
  }
  window.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey || e.isComposing || e.keyCode === 229 || sendClickBypass || !settings.enterTranslate) return;
    const box = captionBox();
    if (!box || !box.contains(e.target) || !captionWants(box)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    sendCaption(box);
  }, true);

  // 手机上是点「发送」按钮，不是按回车：同样先翻译再发送
  const onSendTap = (e) => {
    if (sendClickBypass || !settings.enterTranslate) return;
    const b = e.target && e.target.closest && e.target.closest('button, [role="button"]');
    const cap = b && captionBox();
    if (cap && b === captionSend(cap)) {
      if (!captionWants(cap)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.type === "click") sendCaption(cap);
      return;
    }
    if (!b || b !== findSendButton()) return;
    const input = getInput();
    if (!input || !norm(input.innerText)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.type === "click" && Date.now() - longPressAt > 1500) translateInput(sendNow());
  };
  window.addEventListener("contextmenu", (e) => {
    if (!window.__watMobile || !settings.enterTranslate) return;
    const b = e.target && e.target.closest && e.target.closest('button, [role="button"]');
    if (!b || b !== findSendButton()) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    longPressAt = Date.now();
    translateInput(false);
  }, true);
  window.addEventListener("pointerdown", onSendTap, true);
  window.addEventListener("mousedown", onSendTap, true);
  window.addEventListener("click", onSendTap, true);

  // 回车主要由 call-hook.js 在页面最早的位置拦截（比 WhatsApp 自己的代码先拿到），再通知这里处理
  window.addEventListener("message", (e) => {
    if (e.source !== window || !e.data || e.data.__wat !== "enter") return;
    if (e.data.mode === "only") translateInput(false);
    else if (e.data.mode === "raw") clickSend();
    else if (e.data.mode === "send") translateInput(sendNow());
  });

  // 备用拦截（页面脚本没准备好时）
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    if (bypassNextEnter) { bypassNextEnter = false; return; }
    const input = e.target.closest && e.target.closest('#main footer div[contenteditable="true"]');
    if (!input) return;
    if (e.isComposing || e.keyCode === 229) return; // 中文输入法正在选字，不处理

    const stop = () => { e.preventDefault(); e.stopImmediatePropagation(); };

    if (e.ctrlKey && e.shiftKey) { stop(); translateInput(false); return; } // 只翻译
    if (e.shiftKey) return;                                                // Shift+Enter 换行，交给 WhatsApp
    if (e.altKey) { stop(); clickSend(); return; }                         // Alt+Enter 发送原文
    if (e.ctrlKey || e.metaKey) return;
    if (!settings.enterTranslate) return;                                  // 关闭时保持 WhatsApp 原样

    stop();
    translateInput(true);
  }, true);

  // ---------- 语音识别的语言代码（语音消息转文字用） ----------
  const SPEECH_LOCALES = {
    en: "en-US", ms: "ms-MY", id: "id-ID", "zh-cn": "zh-CN", zh: "zh-CN", "zh-tw": "zh-TW",
    ta: "ta-IN", th: "th-TH", vi: "vi-VN", ja: "ja-JP", ko: "ko-KR", ar: "ar-SA", hi: "hi-IN",
    es: "es-ES", fr: "fr-FR", de: "de-DE", ru: "ru-RU", pt: "pt-BR", it: "it-IT", tr: "tr-TR",
    nl: "nl-NL", pl: "pl-PL", uk: "uk-UA", he: "he-IL", bn: "bn-BD", ur: "ur-PK", fa: "fa-IR",
    km: "km-KH", my: "my-MM"
  };
  function toSpeechLocale(code) {
    const c = (code || "en").toLowerCase();
    return SPEECH_LOCALES[c] || SPEECH_LOCALES[c.split("-")[0]] || code;
  }

  // 当前聊天的标识（输入框的说明文字里带着聊天对象的名字）
  function currentChatId() {
    const input = getInput();
    return input ? (input.getAttribute("aria-label") || "") : "";
  }

  // 告诉页面脚本（page-hook.js）当前设置：回车翻译开没开、通话语音同传的设置。
  // 阿里云的 Key 不会传给页面，页面只知道“功能开没开”。
  function pushPageCtl() {
    try {
      window.postMessage({
        __wat: "ctl",
        enterTranslate: !!settings.enterTranslate,
        voiceCtl: {
          enabled: callVoiceReady(),
          paused: callPaused,
          targetLang: aliLang(callLang()),
          voice: (oneCall && oneCall.voice) || settings.aliVoice || "Tina",
          origVolume: Number(settings.callOrigVolume),
          callUi: callUiVisible,
          cfgStyle: settings.aliCfgStyle || "nested",
          peer: peerKey,
          workletUrl: chrome.runtime.getURL("capture-worklet.js")
        }
      }, "*");
    } catch (_) {}
  }

  // =====================================================================
  // 通话语音同传（阿里云）：页面脚本负责声音，这里负责设置、连接中转和控制面板
  // =====================================================================
  let callTarget = "";      // 现在打开的这个聊天的客户语言（和文字翻译用的同一套判断：记住的 > 固定的 > 区号/消息）
  let callPaused = false;
  let oneCall = null;       // 手机 App 打电话前选的设置（只对这一通电话有效）

  // 电话那头的人用什么语言：打着电话去点别的聊天、或者开着别的聊天时来了电话，都不会弄错
  let peer = null, peerKey = "", peerAsk = 0; // { pn, chat, title, lang }
  const callLang = () => (oneCall && oneCall.lang) || (peer ? peer.lang : callTarget) || "en";
  async function setPeer(m) {
    const ask = ++peerAsk;
    if (!m.pn && !m.chat) { peer = null; peerKey = m.key || ""; return pushPageCtl(); }
    const p = { pn: m.pn || "", chat: m.chat || "", title: m.title || "", lang: "" };
    try { p.lang = await peerLang(p); } catch (_) {}
    if (ask !== peerAsk) return;
    peer = p;
    peerKey = m.key || "";
    pushPageCtl();
    if (callRec) recWho(callRec);
    updateCallPanel();
  }
  async function peerLang(p) {
    const saved = (settings.customerLangs || {})[chatKeyOf(p)];
    if (saved) return saved;
    if (settings.outgoingLang !== "auto") return settings.outgoingLang;
    const lang = settings.phoneLang && p.pn ? watLangForCountry(watCountryCode(p.pn), settings.countryLangOverrides) : "";
    if (lang) return lang;
    const info = await getActiveChatInfo(); // 号码看不出来，正好开着他的聊天：按聊天里看出来的
    return info && (info.chat === p.chat || (p.pn && info.pn === p.pn)) ? callTarget : "";
  }

  // 手机 App：打电话前选好的语言、声音、是否直接拨打
  window.addEventListener("message", async (e) => {
    if (e.source !== window || !e.data || e.data.__wat !== "call-prefs") return;
    const p = e.data.prefs || {};
    oneCall = { ...p, at: Date.now() };
    if (p.lang && p.lang !== callTarget) { try { await setCustomerLangForCurrentChat(p.lang); } catch (_) {} callTarget = p.lang; }
    callPaused = !!p.direct;
    pushPageCtl();
    updateCallPanel();
  });
  // 手机 App 读：当前客户语言、同传是否可用
  window.__watInfo = () => ({ lang: callTarget || "en", ready: callVoiceReady(), voice: settings.aliVoice || "Tina" });
  let callUiVisible = false;

  function callVoiceReady() {
    return !!(settings.callVoice && (settings.aliKey || "").trim() && (settings.aliWorkspace || "").trim());
  }

  // 阿里云同传的语言代码。它还不会说的语言用英语，不然客户什么也听不到
  function aliLang(code) {
    const c = String(code || "en").toLowerCase().split("-")[0];
    return WAT_NO_VOICE.includes(c) ? "en" : c;
  }

  // 页面上有没有通话界面（挂断按钮）
  const HANGUP_LABELS = /结束通话|挂断|掛斷|結束通話|end call|leave call|hang up|end voice call|end video call|terminer l'appel|raccrocher|encerrar chamada|finalizar llamada|завершить звонок|إنهاء المكالمة|tamatkan panggilan|akhiri panggilan/i;
  function detectCallUi() {
    const found = [...document.querySelectorAll('button[aria-label], [role="button"][aria-label]')]
      .some((b) => HANGUP_LABELS.test(b.getAttribute("aria-label") || ""));
    if (found !== callUiVisible) {
      const ended = callUiVisible && !found;
      callUiVisible = found;
      // 通话界面关掉了：打电话前选的“只对这一通电话”的设置作废
      if (ended && oneCall) { oneCall = null; callPaused = false; }
      pushPageCtl();
    }
    // 选了“直接拨打”但一直没出现通话界面（比如取消了）：1 分钟后作废
    if (oneCall && !callUiVisible && oneCall.at && Date.now() - oneCall.at > 60000) { oneCall = null; callPaused = false; pushPageCtl(); }
  }

  setInterval(() => { if (cv.state && cv.state !== "ended" && cv.state !== "off") detectCallUi(); }, 1000); // 通话中每秒看一眼挂断按钮还在不在

  // 刷新记录：页面脚本在打开时交来“上次关闭前”的情况，存到扩展里，设置页可以看
  window.addEventListener("message", (e) => {
    if (e.source !== window || !e.data || e.data.__wat !== "reloadlog") return;
    let rec;
    try { rec = JSON.parse(e.data.rec); } catch (_) { return; }
    if (!rec || !rec.t) return;
    rec.nav = e.data.nav || "";
    rec.ver = chrome.runtime.getManifest().version;
    chrome.storage.local.get({ watReloadLog: [] }, (s) => {
      const list = (s.watReloadLog || []).concat([rec]).slice(-10);
      chrome.storage.local.set({ watReloadLog: list });
    });
  });

  // 页面脚本和阿里云之间的转发：每一路同传一个连接，后台用 API Key 连阿里云（Key 不进页面）
  const aliPorts = new Map();
  window.addEventListener("message", (e) => {
    if (e.source !== window || !e.data || e.data.__wat !== "ali-ws") return;
    const { sid, m } = e.data;
    if (!sid || !m) return;
    const toPage = (msg) => window.postMessage({ __wat: "ali-ws-ev", sid, m: msg }, "*");
    let port = aliPorts.get(sid);
    if (m.t === "start") {
      aliPorts.set(sid, null);
      // 先让后台准备好连接页面，再连过去
      chrome.runtime.sendMessage({ type: "ali-ws-prep" }, (r) => {
        if (chrome.runtime.lastError || !r || !r.ok) {
          toPage({ t: "error", error: friendlyError((chrome.runtime.lastError && chrome.runtime.lastError.message) || (r && r.error) || "扩展没有响应") });
          return;
        }
        if (!aliPorts.has(sid)) return; // 等待期间已经停止
        openAliPort(sid, m, toPage);
      });
      return;
    }
    if (!port) { if (m.t === "stop") aliPorts.delete(sid); return; }
    try { port.postMessage(m); } catch (_) {}
    if (m.t === "stop") {
      setTimeout(() => { try { port.disconnect(); } catch (_) {} aliPorts.delete(sid); }, (m.wait || 4000) + 1000);
    }
  });

  function openAliPort(sid, startMsg, toPage) {
    let port;
    {
      try {
        port = chrome.runtime.connect({ name: "ali-ws" });
      } catch (err) {
        toPage({ t: "error", error: friendlyError(err.message) });
        return;
      }
      aliPorts.set(sid, port);
      port.onMessage.addListener(toPage);
      port.onDisconnect.addListener(() => {
        aliPorts.delete(sid);
        void chrome.runtime.lastError;
        toPage({ t: "closed" });
      });
    }
    try { port.postMessage(startMsg); } catch (_) {}
  }

  // 同传没翻出来的一句，换一条路：后台听写、翻译、念出来，再交回页面放给对方
  window.addEventListener("message", (e) => {
    if (e.source !== window || !e.data || e.data.__wat !== "ali-say") return;
    const { id, m } = e.data;
    chrome.runtime.sendMessage({ type: "ali-say", ...m }, (r) => {
      const err = chrome.runtime.lastError;
      window.postMessage({ __wat: "ali-say-ev", id, r: err || !r ? { ok: false, error: friendlyError((err && err.message) || "扩展没有响应") } : r }, "*");
    });
  });

  // ---------- 通话时的控制面板 ----------
  // on：两边各自能不能翻（wait 正在连 / on 好了 / off 连不上），why：连不上的原因
  const cv = { box: null, state: "", lines: [], on: { mine: "wait", cust: "wait" }, why: { mine: "", cust: "" }, tip: "", tipAt: 0, said: "", hideTimer: 0, drawTimer: 0 };

  window.addEventListener("message", (e) => {
    if (e.source !== window || !e.data || e.data.__wat !== "cv") return;
    const m = e.data;
    if (m.type === "status") {
      if (m.state === "starting" && cv.state !== "starting") Object.assign(cv, { on: { mine: "wait", cust: "wait" }, why: { mine: "", cust: "" }, tip: "", said: "" });
      cv.state = m.state;
      if (m.state === "starting") startCallRecord();
      if (m.state === "ended" || m.state === "off") {
        cv.shut = false;
        finishCallRecord();
        if (m.state === "ended" && oneCall) { oneCall = null; callPaused = false; pushPageCtl(); } // 只对这一通电话有效
        clearTimeout(cv.hideTimer);
        cv.hideTimer = setTimeout(() => { if (cv.state === "ended" || cv.state === "off") removeCallPanel(); }, 3000);
      } else {
        clearTimeout(cv.hideTimer);
        ensureCallPanel();
      }
    } else if (m.type === "peer") {
      setPeer(m);
    } else if (m.type === "state") {
      cv.on[m.kind] = m.state;
      cv.why[m.kind] = m.why || "";
    } else if (m.type === "tip") {
      cv.tip = m.tip;
      cv.tipAt = Date.now();
      setTimeout(updateCallPanel, 8200);
    } else if (m.type === "cfgok") {
      if (m.style && m.style !== settings.aliCfgStyle) chrome.storage.local.set({ aliCfgStyle: m.style });
      return;
    } else if (m.type === "tech") {
      if (callRec) callRec.tech = m.text;
      return;
    } else if (m.type === "line") {
      const i = cv.lines.findIndex((l) => l.id === m.id);
      const l = { id: m.id, kind: m.kind, src: m.src || "", trans: m.trans || "", done: !!m.done, miss: !!m.miss, t: m.t || Date.now() };
      if (m.gone || (!l.src && !l.trans)) { if (i >= 0) cv.lines.splice(i, 1); }
      else if (i >= 0) cv.lines[i] = l;
      else if (cv.lines.push(l) > 60) cv.lines.shift();
      keepCallLine(m.gone ? { id: m.id } : l);
    } else return;
    // 字窗关着的时候，出了问题也要说一声
    const bad = callTrouble();
    if (bad && bad !== cv.said && cv.shut) toast(bad, true);
    cv.said = bad;
    if (!cv.drawTimer) cv.drawTimer = setTimeout(() => { cv.drawTimer = 0; updateCallPanel(); }, 100);
  });

  // 有问题才说话，平时什么都不显示
  function callTrouble() {
    if (callPaused || cv.state !== "starting") return "";
    const tip = Date.now() - cv.tipAt < 8000 ? cv.tip : "";
    if (tip === "mute") return "你在 WhatsApp 里关了麦克风，客户听不到你说话";
    if (cv.on.mine === "off") return "客户现在听不到你：" + cv.why.mine + "。正在自动重连；急着说就点「暂停」，用原声说";
    if (tip === "miss") return "刚才有一句客户没听到，请再说一遍";
    if (cv.on.cust === "off") return "客户的话暂时翻不出来：" + cv.why.cust + "。正在自动重连";
    return "";
  }

  // ---------- 通话记录：保存每次同传通话的双语字幕，挂断后让阿里云写中文总结 ----------
  let callRec = null;
  async function startCallRecord() {
    if (callRec || settings.callLog === false) return;
    const rec = callRec = { id: "c" + Date.now(), start: Date.now(), lines: [], name: "", pn: "", country: "", lang: callLang() };
    await recWho(rec);
  }
  // 记下电话那头是谁；不知道（群通话之类）才用现在打开的聊天
  async function recWho(rec) {
    try {
      if (peer) { rec.name = peer.title.slice(0, 80); rec.pn = peer.pn; }
      else {
        const head = document.querySelector("#main header");
        const nameEl = head && (head.querySelector("span[dir='auto']") || head.querySelector("span[title]"));
        rec.name = ((nameEl && (nameEl.getAttribute("title") || nameEl.textContent)) || "").trim().slice(0, 80);
        const info = await getActiveChatInfo();
        if (!peer) rec.pn = (info && info.pn) || ""; // 等的时候知道了电话那头是谁，就不用这个
      }
      const t = rec.pn ? watLocalTime(watTzCode(rec.pn)) : null;
      rec.country = t ? t.country : "";
      rec.lang = callLang();
    } catch (_) {}
  }
  function keepCallLine(l) {
    if (!callRec) return;
    const list = callRec.lines, i = list.findIndex((x) => x.id === l.id);
    if (!l.kind) { if (i >= 0) list.splice(i, 1); return; }
    const row = { id: l.id, kind: l.kind, src: l.src, trans: l.trans, t: l.t };
    if (l.miss) row.miss = 1;
    if (i >= 0) list[i] = row; else if (list.length < 3000) list.push(row);
  }
  async function finishCallRecord() {
    const rec = callRec;
    callRec = null;
    if (!rec || !rec.lines.length) return;
    for (const l of rec.lines) delete l.id;
    rec.lines.sort((x, y) => x.t - y.t);
    rec.end = Date.now();
    try {
      const s = await chrome.storage.local.get({ callLogs: [] });
      const list = [rec].concat((s.callLogs || []).filter((x) => x.id !== rec.id)).slice(0, 200);
      await chrome.storage.local.set({ callLogs: list });
      chrome.runtime.sendMessage({ type: "call-summary", id: rec.id }, () => void chrome.runtime.lastError);
      toast("通话记录已保存，正在写总结（扩展设置 → 通话记录）");
    } catch (e) {
      toast("通话记录保存失败：" + e.message, true);
    }
  }

  // 关掉以后想再看：点「通话」
  window.__watCallPanel = { shut: () => !!cv.shut, open: () => { cv.shut = false; ensureCallPanel(); } };
  function ensureCallPanel() {
    if (cv.shut) return null;
    if (cv.box && document.body.contains(cv.box)) return cv.box;
    const box = el("div", "wat-cv");
    const head = el("div", "wat-cv-head");
    head.append(el("span", "wat-cv-title", "语音同传"), el("span", "wat-cv-status", ""), el("span", "wat-cv-local", ""));
    const pauseBtn = el("button", "wat-cv-btn wat-cv-pause", "暂停");
    pauseBtn.type = "button";
    pauseBtn.title = "暂停：客户听到你的原声，你听到客户的原声，不再计费";
    pauseBtn.addEventListener("click", () => {
      callPaused = !callPaused;
      pushPageCtl();
      if (callPaused) cv.state = "paused";
      updateCallPanel();
    });
    const minBtn = el("button", "wat-cv-icon", "—");
    minBtn.type = "button";
    minBtn.setAttribute("aria-label", "收起或展开");
    minBtn.addEventListener("click", () => box.classList.toggle("wat-cv-min"));
    const shutBtn = el("button", "wat-cv-icon wat-cv-shut", "✕");
    shutBtn.type = "button";
    shutBtn.title = "关闭字幕窗口（翻译不会停）";
    shutBtn.setAttribute("aria-label", "关闭字幕窗口");
    shutBtn.addEventListener("click", () => {
      const on = !(cv.state === "ended" || cv.state === "off");
      if (!on) return removeCallPanel();
      cv.shut = true; // 只对这一通电话有效，下一通照常弹出来
      box.remove();
      cv.box = null;
      toast(callPaused ? "字幕窗口关了" : "字幕窗口关了，翻译还在继续" + (window.__watDeskShell ? "。要再看，点右边的「通话」" : ""));
    });
    head.append(pauseBtn, minBtn, shutBtn);

    const ctrl = el("div", "wat-cv-ctrl");
    const langLabel = el("label", "wat-cv-field");
    const langSel = document.createElement("select");
    langSel.className = "wat-select wat-cv-lang";
    for (const entry of WAT_LANGS) {
      if (WAT_NO_VOICE.includes(entry[0])) continue; // 阿里云还不会说的语言
      const o = document.createElement("option");
      o.value = entry[0];
      o.textContent = watLangOption(entry);
      langSel.appendChild(o);
    }
    langSel.addEventListener("change", async () => {
      const lang = langSel.value;
      if (oneCall) oneCall.lang = "";
      if (peer) peer.lang = lang; else callTarget = lang;
      pushPageCtl();
      updateCallPanel();
      if (peer) await rememberLang(chatKeyOf(peer), lang); else await setCustomerLangForCurrentChat(lang); // 同时给这个客户记住
    });
    langLabel.append(el("span", null, "客户语言"), langSel);

    const volLabel = el("label", "wat-cv-field");
    const vol = document.createElement("input");
    vol.type = "range"; vol.min = "0"; vol.max = "100"; vol.step = "5";
    vol.className = "wat-cv-vol";
    vol.addEventListener("input", () => chrome.storage.local.set({ callOrigVolume: Number(vol.value) / 100 }));
    volLabel.append(el("span", null, "客户原声音量"), vol);
    ctrl.append(langLabel, volLabel);

    const err = el("div", "wat-cv-err", "");
    const list = el("div", "wat-cv-list");
    const tip = el("div", "wat-cv-tip", "请戴耳机，不然喇叭的声音会被再翻译一遍。");
    box.append(head, ctrl, err, list, tip);
    document.body.appendChild(box);
    cv.box = box;

    // 拖动标题栏移动
    head.addEventListener("mousedown", (e) => {
      if (e.target.closest("button")) return;
      const r = box.getBoundingClientRect();
      const dx = e.clientX - r.left, dy = e.clientY - r.top;
      const move = (ev) => {
        box.style.left = ev.clientX - dx + "px";
        box.style.top = Math.max(0, Math.min(window.innerHeight - 40, ev.clientY - dy)) + "px";
        box.style.transform = "none";
        keepCallPanelIn();
      };
      const up = () => { document.removeEventListener("mousemove", move); document.removeEventListener("mouseup", up); };
      document.addEventListener("mousemove", move);
      document.addEventListener("mouseup", up);
      e.preventDefault();
    });
    updateCallPanel();
    return box;
  }

  // 通话窗口能用的宽度：电脑版右边那一条（客户资料、工具栏）不算，不然会被挡住
  const callRoom = () => Math.min(window.innerWidth, document.documentElement.getBoundingClientRect().width || window.innerWidth);
  function keepCallPanelIn() {
    const box = cv.box;
    if (!box || box.style.transform !== "none") return; // 没拖过的，自己就在正中间
    box.style.left = Math.max(8, Math.min(window.innerWidth - box.offsetWidth - 8, parseFloat(box.style.left) || 0)) + "px";
  }
  window.addEventListener("resize", () => { if (cv.box) updateCallPanel(); });

  function removeCallPanel() {
    if (cv.box) cv.box.remove();
    cv.box = null;
    cv.lines = [];
  }

  function updateCallPanel() {
    const box = cv.box;
    if (!box) return;
    const now = aliLang(callLang()), langName = watLangLabel(now);
    let status;
    if (callPaused) status = "已暂停：双方听到的是原声";
    else if (cv.state === "same-lang") status = "客户说中文，不需要翻译";
    else if (cv.state === "ended") status = "通话已结束";
    else if (cv.on.mine === "on") status = "同传中：你说中文 → 客户听到" + langName;
    else status = "正在连接，马上就好…";
    box.querySelector(".wat-cv-status").textContent = status;
    callLocalTime();
    box.querySelector(".wat-cv-pause").textContent = callPaused ? "继续" : "暂停";
    const sel = box.querySelector(".wat-cv-lang");
    if (document.activeElement !== sel) sel.value = aliLangOption(callLang());
    const vol = box.querySelector(".wat-cv-vol");
    if (document.activeElement !== vol) vol.value = String(Math.round(Number(settings.callOrigVolume) * 100));
    const err = box.querySelector(".wat-cv-err");
    err.textContent = callTrouble();
    err.hidden = !err.textContent;

    // 窗口够宽：左边客户、右边我，两栏分开；手机上窄，就还是一列，客户靠左、我靠右
    const list = box.querySelector(".wat-cv-list"), two = callRoom() >= 640;
    box.classList.toggle("wat-cv-two", two);
    keepCallPanelIn();
    const rows = two ? cv.lines : cv.lines.slice(-8);
    // 你要看的是中文，所以中文用大字：客户那边是译文，我这边是原话
    const line = (l) => {
      const row = el("div", "wat-cv-line wat-cv-" + l.kind + (l.done ? "" : " wat-cv-pending"));
      const zh = el("div", "wat-cv-zh", l.kind === "cust" ? l.trans : l.src);
      const other = el("div", "wat-cv-other" + (l.miss ? " wat-cv-miss" : ""), l.miss ? "这句客户没听到" : l.kind === "cust" ? l.src : l.trans);
      zh.dir = other.dir = "auto";
      if (l.kind === "cust") row.append(other, zh); else row.append(zh, other);
      return row;
    };
    if (!two) {
      list.replaceChildren(...rows.map(line));
      list.hidden = rows.length === 0;
      list.scrollTop = list.scrollHeight;
      return;
    }
    list.hidden = false;
    for (const k of ["cust", "mine"]) {
      let col = list.querySelector(".wat-cv-col-" + k);
      if (!col) {
        if (k === "cust") list.replaceChildren();
        col = el("div", "wat-cv-col wat-cv-col-" + k);
        col.append(el("div", "wat-cv-who"), el("div", "wat-cv-rows"));
        list.append(col);
      }
      const who = col.firstChild, body = col.lastChild, on = cv.on[k] === "on" && !callPaused;
      who.replaceChildren(el("i", on ? "on" : ""), el("b", null, k === "cust" ? "客户" : "我"), el("span", null, k === "cust" ? langName + " → 中文" : "中文 → " + langName));
      const mine = rows.filter((l) => l.kind === k);
      const stick = body.scrollHeight - body.scrollTop - body.clientHeight < 40; // 往上翻看前面的时候，不要自己跳回来
      body.replaceChildren(...(mine.length ? mine.map(line) : [el("div", "wat-cv-empty", k === "cust" ? "客户说的话会显示在这里" : "你说的话会显示在这里")]));
      if (stick) body.scrollTop = body.scrollHeight;
    }
  }

  // 语言代码不在列表里（例如 "en-US"）时，找最接近的选项；阿里云还不会说的，显示英语
  function aliLangOption(code) {
    const b = aliLang(code), same = WAT_LANGS.filter((x) => aliLang(x[0]) === b && !WAT_NO_VOICE.includes(x[0]));
    return (same.find((x) => x[0] === code) || same[0] || ["en"])[0];
  }

  // ---------- 工具函数 ----------
  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  let toastTimer;
  function toast(msg, isError) {
    let t = document.querySelector(".wat-toast");
    if (!t) {
      t = el("div", "wat-toast");
      document.body.appendChild(t);
    }
    t.textContent = msg;
    t.classList.toggle("wat-toast-error", !!isError);
    t.classList.add("wat-show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("wat-show"), 2600);
  }

  // ---------- 给手机 App 外壳（shell.js）用的接口 ----------
  let custCache = null, custSig = "";
  async function custInfo() {
    const info = await getActiveChatInfo();
    const key = chatKeyOf(info);
    const sig = [key, lastCustomerTexts(1)[0] || "", settings.outgoingLang, (settings.customerLangs || {})[key] || ""].join("|");
    if (sig === custSig && custCache) return Object.assign({}, custCache);
    let r = null;
    try { r = await customerLang(); } catch (_) {}
    if (!(r && r.remembered) && settings.outgoingLang !== "auto") r = { lang: settings.outgoingLang };
    custSig = sig;
    custCache = {
      key, pn: (info && info.pn) || "", chat: (info && info.chat) || "", title: (info && info.title) || "",
      isGroup: !!(info && info.isGroup), lang: (r && r.lang) || "", remembered: !!(r && r.remembered)
    };
    return Object.assign({}, custCache);
  }
  if (window.WatNative) {
    window.__watApi = {
      redraw: resetAll,
      getSettings: () => settings,
      setSetting: (k, v) => { settings[k] = v; chrome.storage.local.set({ [k]: v }); },
      getInput,
      toast,
      custInfo,
      setCustomerLang: async (code) => { await setCustomerLangForCurrentChat(code); custSig = ""; refreshCustomerLang(true); }
    };
  }

  // ---------- 监听页面变化（切换聊天、新消息） ----------
  let timer;
  const isMsg = (n) => n.nodeType === 1 && (n.matches('[data-testid="msg-container"]') || !!(n.firstElementChild && n.querySelector('[data-testid="msg-container"]')));
  new MutationObserver((list) => {
    // 手机版：消息一放进页面，还没画出来就把译文的位置接上，顶部也一起写好，画面不会再跳一下
    if (window.__watEvery && list.some((m) => [...m.addedNodes].some(isMsg))) { scan(); updateHeaderInfo(); }
    clearTimeout(timer);
    timer = setTimeout(() => { scan(); ensureWidget(); refreshCustomerLang(false); detectCallUi(); }, 250);
  }).observe(document.body, { childList: true, subtree: true });
})();
