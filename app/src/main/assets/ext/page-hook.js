// 运行在 WhatsApp 页面自己的环境里（world: MAIN），在页面脚本之前加载。
// 做四件事：
//   1. 拦截输入框里的回车，交给扩展先翻译再发送（比 WhatsApp 自己的代码先拿到回车）
//   2. 读取当前聊天对象的手机号，用来按国家区号判断客户语言（只在本机使用，不发送到任何地方）
//   3. 读取语音消息的音频，用来转文字
//   4. 通话语音同传（阿里云）：把送给 WhatsApp 的麦克风声音换成翻译后的外语语音，
//      把客户的声音翻译成中文语音播给自己。只在扩展设置里开启并填好阿里云信息后才生效。
// 结果通过 window.postMessage 交给扩展的 content.js 处理。
(() => {
  "use strict";
  if (window.__watPageHook) return;
  window.__watPageHook = true;

  const post = (msg) => { try { window.postMessage(msg, "*"); } catch (_) {} };
  const post2 = (msg, transfer) => { try { window.postMessage(msg, "*", transfer || []); } catch (_) {} };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  // 读 WhatsApp 自己的数据：一定要等聊天列表出来（已登录、同步好）。
  // 扫码、同步的时候去读，会打乱它自己的加载顺序，WhatsApp 会报错
  const waReq = (name) => { if (!document.getElementById("side")) throw new Error("还没登录好"); return window.require(name); };
  // 没登录时也要看的（连没连着、扫没扫过码）：只看它自己已经装好的。登录页有一种轻量版，大部分都没装，硬去要就一直报错
  const waHas = (name) => {
    if (document.getElementById("side")) return window.require(name); // 已登录
    const m = window.require("__debug").modulesMap[name]; // 只查清单，不会动它的加载
    if (!m || !m.factoryFinished || m.hasError) throw new Error("还没装好");
    return window.require(name); // waHas：已经装好了
  };
  window.__watHas = waHas; // 手机版的 spoof.js 也用
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;

  let watErrs = () => [];
  // ---------- 刷新记录（排查 WhatsApp 自己刷新的原因） ----------
  // 记下页面关闭/刷新前的最后一些报错、是不是自己按了刷新、内存用量；只存在这台电脑上，下次打开时交给扩展显示在设置页。
  try {
    const errs = [];
    watErrs = () => errs;
    const started = Date.now();
    let userReload = false;
    const keep = (kind, msg, stack) => {
      const text = String(msg || "").replace(/\s+/g, " ").slice(0, 160);
      if (!text) return;
      errs.push({ t: Date.now(), kind, msg: text, ext: /chrome-extension:|page-hook|content\.js/.test(String(stack || "")) });
      if (errs.length > 12) errs.shift();
    };
    window.addEventListener("error", (e) => keep("error", e.message, e.error && e.error.stack), true);
    window.addEventListener("unhandledrejection", (e) => { const r = e.reason; keep("reject", r && (r.message || r), r && r.stack); });
    const origErr = console.error;
    console.error = function (...a) {
      try { keep("log", a.map((x) => (x && x.message) || (typeof x === "string" ? x : "")).join(" "), a[0] && a[0].stack); } catch (_) {}
      return origErr.apply(this, a);
    };
    window.addEventListener("keydown", (e) => {
      if (e.key === "F5" || ((e.ctrlKey || e.metaKey) && (e.key === "r" || e.key === "R"))) userReload = true;
    }, true);
    window.addEventListener("pagehide", () => {
      try {
        localStorage.setItem("__wat_unload", JSON.stringify({
          t: Date.now(), up: Math.round((Date.now() - started) / 1000), userReload,
          hidden: document.visibilityState === "hidden",
          mem: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : 0,
          errs
        }));
      } catch (_) {}
    });
    const prev = localStorage.getItem("__wat_unload");
    if (prev) {
      localStorage.removeItem("__wat_unload");
      let nav = "";
      try { nav = (performance.getEntriesByType("navigation")[0] || {}).type || ""; } catch (_) {}
      setTimeout(() => post({ __wat: "reloadlog", rec: prev, nav }), 4000);
    }
  } catch (_) {}

  // 「正在加载你的对话」好几分钟不动时，看一眼 WhatsApp 自己停在哪一步（只在卡住时看，只读）
  window.addEventListener("message", (e) => {
    if (e.source !== window || !e.data || e.data.__wat !== "stuck-req") return;
    const out = { __wat: "stuck", state: "", synced: null, err: "" };
    try { const s = waHas("WAWebSocketModel").Socket; out.state = String(s.state || ""); out.synced = typeof s.hasSynced === "boolean" ? s.hasSynced : null; } catch (_) {}
    try { out.err = watErrs().slice(-1).map((x) => x.msg.slice(0, 90)).join(""); } catch (_) {}
    post(out);
  });

  // ---------- 网通了马上重连 ----------
  // 断线以后 WhatsApp 自己会重试，但间隔越来越长，最久要好几分钟。VPN 重新接上、换了节点，网页并不知道网已经好了，
  // 所以网一通就催它马上连（和 WhatsApp 页面上「立即重新连接」是同一个动作）
  const WAITING = /^(TIMEOUT|OPENING)$/;
  function nudge() {
    try { window.dispatchEvent(new Event("online")); } catch (_) {}
    try {
      const s = waHas("WAWebSocketModel").Socket;
      if (WAITING.test(String(s.state)) && typeof s.poke === "function") s.poke();
    } catch (_) {}
  }
  // 网通没通：自己连一下 WhatsApp 的网站
  async function webOk() {
    const stop = new AbortController(), t = setTimeout(() => stop.abort(), 8000);
    try { await fetch("https://web.whatsapp.com/favicon.ico?wat=" + Date.now(), { method: "HEAD", cache: "no-store", credentials: "omit", signal: stop.signal }); return true; } catch (_) { return false; } finally { clearTimeout(t); }
  }
  window.__watWebOk = webOk;
  // 电脑版的网络检查发现网恢复了
  window.addEventListener("message", (e) => { if (e.source === window && e.data && e.data.__wat === "net-back") nudge(); });
  // 登录后断开超过 12 秒：自己试一下网通没通，通了就催。20 秒最多一次，一次断线最多催 10 次
  let offAt = 0, askAt = 0, asked = 0;
  setInterval(async () => {
    let st = "";
    try { st = String(waReq("WAWebSocketModel").Socket.state || ""); } catch (_) { return; }
    const now = Date.now();
    if (!WAITING.test(st)) { offAt = asked = 0; return; }
    if (!offAt) offAt = now;
    if (now - offAt < 12000 || now - askAt < 20000 || asked >= 10) return;
    askAt = now;
    if (!await webOk()) return;
    asked++;
    nudge();
  }, 3000);

  // ---------- 登录页卡住：二维码一直转圈 ----------
  // 二维码放着的时候网断几秒（VPN 换个节点也算），再接上，WhatsApp 有时会一直转圈，再也不出新码，用号码登录也拿不到关联码。
  // 是它自己的毛病，只有重新打开页面才好。所以：网通了 9 秒它还没好，就替用户重新打开。手机已经扫过码的绝不动
  const sick = { tick: 0, at: 0, okAt: 0, seenAt: 0, askAt: 0, busy: false, well: false, typeAt: 0 };
  const byId = (id) => document.querySelector('#app [data-testid="' + id + '"]');
  const phoneLink = () => [...document.querySelectorAll("#app [role=button], #app button, #app a")].some((x) => /^(使用电话号码登录|用电话号码(关联|登录)|log in with phone number|link with phone number)$/i.test((x.textContent || "").trim()));
  // null 不是登录页；true 有毛病；false 好的
  function loginSick() {
    if (document.getElementById("side") || !document.getElementById("app")) return null;
    const qr = document.querySelector("#app [data-ref]"), qrPage = !!qr || !!byId("link_device_qr_phone_number_link") || phoneLink();
    if (!qrPage && !byId("link-device-phone-number-entry-screen")) return null;
    let st = "";
    try { st = String(waHas("WAWebSocketModel").Socket.state || ""); } catch (_) {}
    return /^(OPENING|PAIRING|TIMEOUT)$/.test(st) || (qrPage && !qr);
  }
  // 手机扫过码没有：扫过以后 WhatsApp 就知道是谁在登录。看不出来的，只要出过码就当扫过，不去动它
  function scanned() {
    try { const m = waHas("WAWebUserPrefsMeUser"); return ["getMaybeMePnUser", "getMaybeMeDevicePn", "getMaybeMeLidUser"].some((k) => typeof m[k] === "function" && !!m[k]()); } catch (_) { return sick.well; }
  }
  function recent(k) { try { return JSON.parse(sessionStorage.getItem(k) || "[]").filter((t) => Date.now() - t < 600000); } catch (_) { return []; } }
  document.addEventListener("input", () => { sick.typeAt = Date.now(); }, true);
  setInterval(() => {
    const now = Date.now(), root = document.documentElement, bad = loginSick();
    if (now - sick.tick > 10000) sick.at = sick.okAt = 0; // 手机切到后台停过：回来重新数
    sick.tick = now;
    window.__watLoginOk = !bad; // 手机版点「获取关联码」前先看这个
    window.__watOnLogin = bad !== null;
    if (!bad) { sick.at = sick.okAt = 0; if (bad === false && !sick.well) { sick.well = true; try { sessionStorage.removeItem("__wat_login_bad"); } catch (_) {} } if (root.hasAttribute("data-wat-sick")) root.removeAttribute("data-wat-sick"); return; }
    if (!sick.at) sick.at = now;
    if (!sick.busy && now - sick.askAt > 4000) {
      sick.busy = true; sick.askAt = now;
      webOk().then((ok) => { sick.busy = false; if (!ok) sick.okAt = 0; else { sick.seenAt = Date.now(); if (!sick.okAt) sick.okAt = Date.now(); } });
    }
    // 给界面看：net 网断了；wait 网是通的，在等它出码
    if (now - sick.at > 3000) root.setAttribute("data-wat-sick", sick.okAt ? "wait" : "net");
    const k = sick.well ? 1 : 4; // 刚打开还没出过码的，可能只是网慢，多等一会儿
    if (!sick.okAt || now - sick.at < 12000 * k || now - sick.okAt < 9000 * k || now - sick.seenAt > 9000 || now - sick.typeAt < 6000) return;
    // 10 分钟里：连着 4 次重新打开都没好就停；好了又断的不算在这 4 次里，总共最多 10 次
    const all = recent("__wat_login_re"), fail = recent("__wat_login_bad");
    if (fail.length >= 4 || all.length >= 10 || scanned()) return;
    try { sessionStorage.setItem("__wat_login_re", JSON.stringify([...all, now])); sessionStorage.setItem("__wat_login_bad", JSON.stringify([...fail, now])); } catch (_) { return; }
    location.reload();
  }, 2000);

  // ---------- 回车拦截 ----------
  // 只有扩展的 content.js 已经发来设置（说明它在运行）时才拦截，否则不影响正常使用。
  const enterCtl = { ready: false, enterTranslate: true };

  // 通话语音同传的设置（content.js 发来；阿里云的 Key 不会传到页面里）
  const vctl = { enabled: false, paused: false, targetLang: "en", voice: "Tina", origVolume: 0.2, callUi: false, cfgStyle: "nested", smooth: false, sequential: false, workletUrl: "" };

  window.addEventListener("message", (e) => {
    if (e.source !== window || !e.data || e.data.__wat !== "ctl") return;
    if ("enterTranslate" in e.data) { enterCtl.enterTranslate = !!e.data.enterTranslate; enterCtl.ready = true; }
    if (e.data.voiceCtl) onVoiceCtl(e.data.voiceCtl);
  });

  window.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || !enterCtl.ready) return;
    const t = e.target;
    const input = t && t.closest && t.closest('#main footer div[contenteditable="true"]');
    if (!input) return;
    if (input.dataset.watBypass) { delete input.dataset.watBypass; return; } // 扩展自己模拟的回车，放行
    if (e.isComposing || e.keyCode === 229) return;                          // 中文输入法正在选字
    let mode = "";
    if (e.ctrlKey && e.shiftKey) mode = "only";       // 只翻译不发送
    else if (e.shiftKey) return;                      // Shift+Enter 换行
    else if (e.altKey) mode = "raw";                  // Alt+Enter 发原文
    else if (e.ctrlKey || e.metaKey) return;
    else if (enterCtl.enterTranslate) mode = "send";  // 回车：翻译后发送
    else return;
    e.preventDefault();
    e.stopImmediatePropagation();
    post({ __wat: "enter", mode });
  }, true);

  // ---------- 当前聊天对象的手机号 ----------
  // 只读取 WhatsApp 网页版内部已经有的数据，不发任何请求。
  function activeChat() {
    if (typeof window.require !== "function") return null;
    const { ChatCollection } = waReq("WAWebChatCollection");
    return ChatCollection && ChatCollection.getActive && ChatCollection.getActive();
  }

  function activeChatInfo() {
    try {
      if (typeof window.require !== "function") return { ok: false };
      const chat = activeChat();
      if (!chat || !chat.id) return { ok: true, chat: "" };
      const id = chat.id;
      const isGroup = !!chat.isGroup || id.server === "g.us";
      let pn = "";
      if (!isGroup) {
        if (id.server === "c.us") pn = id.user;
        if (!pn && id.server === "lid") {
          try { const w = waReq("WAWebLidMigrationUtils").toPn(id); if (w && w.user) pn = w.user; } catch (_) {}
        }
        if (!pn) {
          try { const c = chat.contact; if (c && c.phoneNumber && c.phoneNumber.user) pn = c.phoneNumber.user; } catch (_) {}
        }
      }
      let title = "";
      try { title = String(chat.formattedTitle || chat.name || (chat.contact && (chat.contact.name || chat.contact.pushname || chat.contact.verifiedName)) || ""); } catch (_) {}
      return { ok: true, chat: String(id._serialized || id.toString()), isGroup, pn: /^\d{6,16}$/.test(pn) ? pn : "", title: title.slice(0, 120) };
    } catch (_) {
      return { ok: false };
    }
  }

  // 从聊天对象取手机号
  function chatPn(chat) {
    try {
      const id = chat.id;
      if (!id || chat.isGroup || id.server === "g.us") return "";
      let pn = id.server === "c.us" ? id.user : "";
      if (!pn && id.server === "lid") {
        try { const w = waReq("WAWebLidMigrationUtils").toPn(id); if (w && w.user) pn = w.user; } catch (_) {}
      }
      if (!pn) { try { const c = chat.contact; if (c && c.phoneNumber && c.phoneNumber.user) pn = c.phoneNumber.user; } catch (_) {} }
      return /^\d{6,16}$/.test(pn) ? pn : "";
    } catch (_) { return ""; }
  }

  // 电脑版「总结」：读当前聊天最近的消息（只读，不发任何东西，也不会标记已读）
  function chatLines(chat, max) {
    const all = (chat.msgs && ((chat.msgs.getModelsArray && chat.msgs.getModelsArray()) || chat.msgs._models)) || [];
    const KIND = { image: "图片", video: "视频", document: "文件", ptt: "语音", audio: "语音", sticker: "表情", location: "位置", vcard: "名片", product: "商品", order: "订单" };
    const out = [];
    for (const m of all) {
      try {
        const k = KIND[m.type];
        if (!k && m.type !== "chat") continue; // 系统提示、已删除的不要
        const text = String((k ? m.caption || (m.type === "document" ? m.filename : "") : m.body) || "").replace(/\s+/g, " ").trim().slice(0, 600);
        if (!k && !text) continue;
        out.push({ me: !!(m.id && m.id.fromMe), t: Number(m.t) || 0, text: (k ? "[" + k + "]" : "") + text });
      } catch (_) {}
    }
    return out.sort((x, y) => x.t - y.t).slice(-max);
  }
  window.addEventListener("message", async (e) => {
    if (e.source !== window || !e.data || e.data.__wat !== "chat-lines-req") return;
    const reqId = e.data.reqId;
    try {
      const chat = activeChat(), info = activeChatInfo();
      if (!chat || !info.chat) throw new Error("no chat");
      // 刚打开的聊天只装了最近一小段，往前多读几段；这个接口读不了就用已有的
      try {
        const load = waReq("WAWebChatLoadMessages").loadEarlierMsgs;
        // 新旧版本参数写法不一样，两种都试，哪种读得到就一直用哪种
        let n = chatLines(chat, 200).length;
        for (const arg of [{ chat }, chat]) {
          let got = false;
          for (let i = 0; i < 5 && n < 200; i++) {
            try { await Promise.race([load(arg), new Promise((r) => setTimeout(r, 3000))]); } catch (_) { break; }
            const now = chatLines(chat, 200).length;
            if (now <= n) break;
            n = now;
            got = true;
          }
          if (got) break;
        }
      } catch (_) {}
      post({ __wat: "chat-lines", reqId, ok: true, chat: info.chat, pn: info.pn, isGroup: info.isGroup, lines: chatLines(chat, 200) });
    } catch (_) { post({ __wat: "chat-lines", reqId, ok: false }); }
  });

  // 上次总结以后又来了几条（只数已经在页面里的，不去加载）
  window.addEventListener("message", (e) => {
    if (e.source !== window || !e.data || e.data.__wat !== "chat-new-req") return;
    try {
      const chat = activeChat(), info = activeChatInfo();
      if (chat && info.chat) post({ __wat: "chat-new", key: e.data.key, chat: info.chat, pn: info.pn, n: chatLines(chat, 200).filter((x) => x.t > Number(e.data.since)).length });
    } catch (_) {}
  });

  window.addEventListener("message", (e) => {
    if (e.source !== window || !e.data || e.data.__wat !== "chat-req") return;
    post({ __wat: "chat-info", reqId: e.data.reqId, ...activeChatInfo() });
  });

  // 所有聊天的名称和号码（手机 App 在聊天列表里显示客户国家、当地时间用）
  window.addEventListener("message", (e) => {
    if (e.source !== window || !e.data || e.data.__wat !== "chats-req") return;
    const list = [];
    try {
      const { ChatCollection } = waReq("WAWebChatCollection");
      const models = (ChatCollection.getModelsArray && ChatCollection.getModelsArray()) || ChatCollection._models || [];
      for (const chat of models.slice(0, 800)) {
        let title = "";
        try { title = String(chat.formattedTitle || chat.name || (chat.contact && (chat.contact.name || chat.contact.pushname || chat.contact.verifiedName)) || ""); } catch (_) {}
        const pn = chatPn(chat);
        if (title && pn) list.push({ title: title.slice(0, 120), pn });
      }
    } catch (_) {}
    post({ __wat: "chats-info", reqId: e.data.reqId, list });
  });

  // 电脑版：从工作台打开某个客户的聊天（只是切换到那个聊天，不发任何消息）
  window.addEventListener("message", (e) => {
    if (e.source !== window || !e.data || e.data.__wat !== "open-chat") return;
    try {
      const { ChatCollection } = waReq("WAWebChatCollection");
      const models = (ChatCollection.getModelsArray && ChatCollection.getModelsArray()) || [];
      const chat = (e.data.chat && ChatCollection.get(e.data.chat)) || models.find((c) => e.data.pn && chatPn(c) === e.data.pn);
      if (!chat) return post({ __wat: "open-chat-failed" });
      const Cmd = waReq("WAWebCmd").Cmd;
      (Cmd.openChatBottom || Cmd.openChatAt).call(Cmd, { chat });
    } catch (_) { post({ __wat: "open-chat-failed" }); }
  });

  // ---------- 语音消息：读取音频（和点“下载”按钮一样，不会给对方发“已播放”） ----------
  async function toBlob(ob) {
    if (!ob) return null;
    if (ob instanceof Blob) return ob;
    for (const k of ["forceToBlob", "toBlob", "getBlob", "blob"]) {
      if (typeof ob[k] === "function") {
        try { const b = await ob[k](); if (b instanceof Blob) return b; } catch (_) {}
      }
    }
    for (const k of ["_blob", "blob", "_data"]) if (ob[k] instanceof Blob) return ob[k];
    if (typeof ob.url === "function") {
      try { return await (await fetch(ob.url())).blob(); } catch (_) {}
    }
    return null;
  }

  // 新版 WhatsApp 把下载好的媒体放在内存缓存里（按文件编号 filehash 存），不一定挂在 mediaData.mediaBlob 上
  function cachedBlob(m) {
    try {
      const fh = m.filehash || (m.mediaData && m.mediaData.filehash);
      if (!fh) return null;
      const { InMemoryMediaBlobCache } = waReq("WAWebMediaInMemoryBlobCache");
      if (InMemoryMediaBlobCache && InMemoryMediaBlobCache.has(fh)) return InMemoryMediaBlobCache.get(fh);
    } catch (_) {}
    return null;
  }

  async function readVoice(m) {
    const c = cachedBlob(m);
    if (c) { const b = await toBlob(c); if (b && b.size) return b; }
    if (m.mediaData && m.mediaData.mediaBlob) { const b = await toBlob(m.mediaData.mediaBlob); if (b && b.size) return b; }
    return null;
  }

  async function getVoiceBlob(msgId) {
    const chat = activeChat();
    const m = chat && chat.msgs && chat.msgs.getModelsArray().find((x) => x.id && x.id.id === msgId);
    if (!m) throw new Error("找不到这条语音，请重新打开这个聊天再试");
    let blob = await readVoice(m);
    if (!blob) {
      try {
        // 还没下载（或缓存被清掉了）：和点“下载”一样触发下载。downloadMedia 有时一直不返回，所以不等它，下面轮询结果
        Promise.resolve(m.downloadMedia({ downloadEvenIfExpensive: true, rmrReason: 1, isUserInitiated: true })).catch(() => {});
      } catch (_) {}
      for (let i = 0; i < 40 && !blob; i++) { await sleep(500); blob = await readVoice(m); }
    }
    if (!blob) {
      const md = m.mediaData;
      throw new Error(md && /REUPLOAD/i.test(md.mediaStage || "") ? "语音文件已过期，正在请对方手机重新上传，请过一会儿再点" : "语音还没下载下来，请过一会儿再点");
    }
    return blob;
  }

  // 用 Chrome 自带识别转文字：把语音在后台“静音播放”一遍（不出声），边放边识别
  async function chromeTranscribe(blob, lang) {
    if (!SR) throw new Error("这个浏览器不支持语音识别");
    const ctx = new AudioContext();
    try {
      if (ctx.state === "suspended") await ctx.resume();
      const audio = await ctx.decodeAudioData(await blob.arrayBuffer());
      const dest = ctx.createMediaStreamDestination();
      const src = ctx.createBufferSource();
      src.buffer = audio;
      src.connect(dest);
      const track = dest.stream.getAudioTracks()[0];
      const parts = [];
      let interim = "";
      await new Promise((resolve) => {
        let rec = null, done = false, ended = false;
        const finish = () => { if (done) return; done = true; try { rec && rec.stop(); } catch (_) {} setTimeout(resolve, 300); };
        const startRec = () => {
          if (done) return;
          rec = new SR();
          rec.lang = lang;
          rec.continuous = true;
          rec.interimResults = true;
          rec.onresult = (e) => {
            interim = "";
            for (let i = e.resultIndex; i < e.results.length; i++) {
              const t = (e.results[i][0] && e.results[i][0].transcript || "").trim();
              if (!t) continue;
              if (e.results[i].isFinal) parts.push(t); else interim = t;
            }
          };
          rec.onend = () => {
            if (interim) { parts.push(interim); interim = ""; }
            if (ended) finish(); else setTimeout(startRec, 50); // 识别中途断了，接着识别剩下的
          };
          try { rec.start(track); } catch (_) { finish(); }
        };
        startRec();
        src.onended = () => { ended = true; setTimeout(() => { try { rec && rec.stop(); } catch (_) {} }, 1500); };
        src.start();
        setTimeout(finish, (audio.duration + 20) * 1000); // 保险
      });
      return parts.join(" ").replace(/\s+/g, " ").trim();
    } finally {
      try { ctx.close(); } catch (_) {}
    }
  }

  window.addEventListener("message", async (e) => {
    if (e.source !== window || !e.data || e.data.__wat !== "voice-req") return;
    const { reqId, msgId, mode, lang } = e.data;
    try {
      const blob = await getVoiceBlob(msgId);
      if (mode === "chrome") {
        post2({ __wat: "voice-progress", reqId });
        const text = await chromeTranscribe(blob, lang);
        post2({ __wat: "voice-data", reqId, ok: true, text, lang });
      } else {
        const buf = await blob.arrayBuffer();
        post2({ __wat: "voice-data", reqId, ok: true, buf, mime: blob.type || "audio/ogg" }, [buf]);
      }
    } catch (err) {
      post2({ __wat: "voice-data", reqId, ok: false, error: String((err && err.message) || err) });
    }
  });

  // =====================================================================
  // 通话语音同传
  //   我 → 客户：我的麦克风 → 阿里云（翻译成客户语言的语音）→ 替换后的麦克风 → WhatsApp → 客户
  //   客户 → 我：客户的声音 → 阿里云（翻译成中文语音）→ 我的耳机；客户原声调小
  // 没开通话、或功能没开启时，替换后的麦克风就是原声直通，WhatsApp 用起来和平时一样。
  // =====================================================================
  const OrigPC = window.RTCPeerConnection;
  const rawConnect = AudioNode.prototype.connect;
  const rawDisconnect = AudioNode.prototype.disconnect;
  const rawStop = MediaStreamTrack.prototype.stop;
  const rawApply = MediaStreamTrack.prototype.applyConstraints;
  const ownContexts = new WeakSet();   // 本扩展自己的音频环境，不当成 WhatsApp 的声音
  const ownEls = new WeakSet();        // 本扩展自己的播放元素
  const cvPost = (msg) => post({ __wat: "cv", ...msg });


  function onVoiceCtl(c) {
    const before = { enabled: vctl.enabled, paused: vctl.paused, targetLang: vctl.targetLang, voice: vctl.voice, smooth: vctl.smooth };
    Object.assign(vctl, c);
    applyOrigVolume();
    if (!vctl.enabled || vctl.paused) { if (call.active) stopCall(vctl.paused ? "paused" : "off"); }
    else if (call.active && (before.targetLang !== vctl.targetLang || before.voice !== vctl.voice || before.smooth !== vctl.smooth)) {
      if (before.smooth !== vctl.smooth && call.custSession) { call.custSession.stop(true); call.custSession = null; } // 换了放法，客户那一路也重连
      restartMine();
    }
    tick();
  }

  // ---------- 客户的声音从哪里来 ----------
  const remote = new Map(); // track -> "webrtc" | "media" | "engine"
  const pageConns = new Set(); // WhatsApp 页面建的 RTCPeerConnection
  function addRemote(track, source) {
    if (!track || track.kind !== "audio" || remote.has(track)) return;
    for (const e of subs) if (e.real.id === track.id || e.sub.id === track.id) return;
    remote.set(track, source);
    track.addEventListener("ended", () => { remote.delete(track); tick(); });
    tick();
  }

  // 1) WebRTC 连接收到的远端声音
  if (OrigPC) {
    try {
      const WatPC = class RTCPeerConnection extends OrigPC {
        constructor(...args) {
          super(...args);
          diag.rtc++;
          pageConns.add(this);
          this.addEventListener("connectionstatechange", () => { if (this.connectionState === "closed") pageConns.delete(this); });
          try { this.addEventListener("track", (e) => addRemote(e.track, "webrtc")); } catch (_) {}
        }
        addTrack(track, ...streams) {
          // 只换音轨，WhatsApp 传进来的 stream 原样保留（stream 的 ID 可能被 WhatsApp 用来对应通话）
          return super.addTrack(swapOutgoing(track), ...streams);
        }
        addTransceiver(trackOrKind, init) {
          if (trackOrKind && typeof trackOrKind === "object") trackOrKind = swapOutgoing(trackOrKind);
          return super.addTransceiver(trackOrKind, init);
        }
      };
      window.RTCPeerConnection = WatPC;
      if (window.webkitRTCPeerConnection) window.webkitRTCPeerConnection = WatPC;
    } catch (_) {}
  }

  // 2) 页面用 <audio>/<video> 播放的远端声音（记下这些元素，翻译时调小原声）
  const playEls = new Set();
  try {
    const desc = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, "srcObject");
    if (desc && desc.set) {
      Object.defineProperty(HTMLMediaElement.prototype, "srcObject", {
        configurable: true,
        enumerable: desc.enumerable,
        get() { return desc.get.call(this); },
        set(v) {
          try {
            if (!ownEls.has(this) && v && typeof v.getAudioTracks === "function" && v.getAudioTracks().length) {
              v.getAudioTracks().forEach((t) => addRemote(t, "media"));
              playEls.add(this);
              applyOrigVolume();
            }
          } catch (_) {}
          return desc.set.call(this, v);
        }
      });
    }
  } catch (_) {}

  // 3) 页面用 Web Audio 播放的声音：只在功能开启时，把“送到扬声器”的连接改经一个音量节点（用来调小原声），
  //    并在调音量之前复制一份（用来翻译）
  const ctxPre = new WeakMap();   // 页面的 AudioContext -> 前级节点（声音先到这里）
  const ctxGain = new WeakMap();  // 页面的 AudioContext -> 音量节点
  const pageCtxs = new Set();
  try {
    AudioNode.prototype.connect = function (dest, ...rest) {
      try {
        if (vctl.enabled && typeof AudioDestinationNode !== "undefined" && dest instanceof AudioDestinationNode && !ownContexts.has(this.context)) {
          const ctx = this.context;
          let pre = ctxPre.get(ctx);
          if (!pre) {
            pre = ctx.createGain();
            const gain = ctx.createGain();
            rawConnect.call(pre, gain);
            rawConnect.call(gain, ctx.destination);
            const tap = ctx.createMediaStreamDestination();
            rawConnect.call(pre, tap);
            ctxPre.set(ctx, pre);
            ctxGain.set(ctx, gain);
            pageCtxs.add(ctx);
            const t = tap.stream.getAudioTracks()[0];
            if (t) addRemote(t, "engine");
            applyOrigVolume();
          }
          rawConnect.call(this, pre, ...rest);
          return dest;
        }
      } catch (_) {}
      return rawConnect.call(this, dest, ...rest);
    };
    AudioNode.prototype.disconnect = function (...args) {
      try {
        const d = args[0];
        if (d && typeof AudioDestinationNode !== "undefined" && d instanceof AudioDestinationNode && ctxPre.has(this.context)) {
          args[0] = ctxPre.get(this.context);
          try { return rawDisconnect.apply(this, args); } catch (_) { args[0] = d; }
        }
      } catch (_) {}
      return rawDisconnect.apply(this, args);
    };
  } catch (_) {}

  function applyOrigVolume() {
    const v = call.active && call.custSession && call.custSession.live ? Math.max(0, Math.min(1, Number(vctl.origVolume))) : 1;
    for (const el of playEls) { try { el.volume = v; } catch (_) {} }
    for (const ctx of pageCtxs) { try { const g = ctxGain.get(ctx); if (g) g.gain.value = v; } catch (_) {} }
  }

  // ---------- 我的麦克风：交给 WhatsApp 的是“替换后的麦克风” ----------
  let outCtx = null;
  function getOutCtx() {
    if (!outCtx || outCtx.state === "closed") { outCtx = new AudioContext(); ownContexts.add(outCtx); }
    if (outCtx.state === "suspended") outCtx.resume().catch(() => {});
    return outCtx;
  }

  const subs = new Set(); // { sub, real, dest, pass, transSrc, transEl, transTrack, sent }
  const diag = { gum: 0, sentSub: 0, sentRaw: 0, rtc: 0, gotTrans: false };
  const ownTracks = new WeakSet(); // 本扩展自己产生的声音（送给阿里云的、阿里云返回的）

  // 给一路真麦克风做一个“替换后的麦克风”（默认原声直通）
  function makeSub(real) {
    for (const e of subs) if (e.real === real) return e;
    const ctx = getOutCtx();
    const dest = ctx.createMediaStreamDestination();
    const pass = ctx.createMediaStreamSource(new MediaStream([real]));
    rawConnect.call(pass, dest);
    const sub = dest.stream.getAudioTracks()[0];
    disguiseAsReal(sub, real);
    const e = { sub, real, dest, pass, transSrc: null, transEl: null, transTrack: null, sent: false };
    subs.add(e);
    real.addEventListener("ended", () => setTimeout(tick, 0));
    setTimeout(() => { routeAll(); tick(); }, 0);
    return e;
  }

  // 让“替换后的麦克风”在 WhatsApp 看来和真麦克风一样（设备名、设备 ID、采样率等），避免 WhatsApp 的通话程序出错后自动刷新页面
  function disguiseAsReal(sub, real) {
    try {
      const def = (name, fn) => { try { Object.defineProperty(sub, name, { configurable: true, value: fn }); } catch (_) {} };
      def("getSettings", function () {
        let r = {}, own = {};
        try { r = real.getSettings() || {}; } catch (_) {}
        try { own = MediaStreamTrack.prototype.getSettings.call(sub) || {}; } catch (_) {}
        return { ...own, ...r };
      });
      def("getCapabilities", function () { try { return real.getCapabilities(); } catch (_) { return {}; } });
      def("getConstraints", function () { try { return real.getConstraints(); } catch (_) { return {}; } });
      try { Object.defineProperty(sub, "label", { configurable: true, get: () => real.label }); } catch (_) {}
      try {
        Object.defineProperty(sub, "muted", { configurable: true, get: () => real.muted });
      } catch (_) {}
    } catch (_) {}
  }

  function isSub(track) { for (const e of subs) if (e.sub === track) return true; return false; }

  // 页面拿麦克风：两种调用方式都接管（navigator.mediaDevices.getUserMedia 和 MediaDevices.prototype.getUserMedia）
  try {
    if (typeof MediaDevices !== "undefined" && MediaDevices.prototype.getUserMedia) {
      const origGUM = MediaDevices.prototype.getUserMedia;
      const wrapped = async function (constraints) {
        const stream = await origGUM.call(this, constraints);
        try {
          diag.gum++;
          const real = stream.getAudioTracks()[0];
          if (!vctl.enabled || !real) return stream;
          const e = makeSub(real);
          return new MediaStream([e.sub, ...stream.getVideoTracks()]);
        } catch (_) {
          return stream;
        }
      };
      MediaDevices.prototype.getUserMedia = wrapped;
      if (navigator.mediaDevices && Object.prototype.hasOwnProperty.call(navigator.mediaDevices, "getUserMedia")) {
        navigator.mediaDevices.getUserMedia = wrapped;
      }
    }
  } catch (_) {}

  // 发给对方的声音：如果 WhatsApp 直接把“真麦克风”交给通话连接，也换成“替换后的麦克风”
  function swapOutgoing(track) {
    try {
      if (!vctl.enabled || !track || track.kind !== "audio" || ownTracks.has(track)) return track;
      if (isSub(track)) { for (const e of subs) if (e.sub === track) e.sent = true; diag.sentSub++; return track; }
      for (const e of subs) if (e.real === track) { e.sent = true; diag.sentSub++; return e.sub; }
      // 不是麦克风来的声音（比如远端声音转发）就不动
      if (remote.has(track)) return track;
      diag.sentRaw++;
      const e = makeSub(track);
      e.sent = true;
      return e.sub;
    } catch (_) { return track; }
  }
  const rawReplace = typeof RTCRtpSender !== "undefined" ? RTCRtpSender.prototype.replaceTrack : null;
  const aliSenders = new WeakSet();
  if (rawReplace) {
    RTCRtpSender.prototype.replaceTrack = function (track) {
      if (aliSenders.has(this) || !isPageSender(this)) return rawReplace.call(this, track);
      return rawReplace.call(this, swapOutgoing(track));
    };
  }
  // 只处理 WhatsApp 页面自己建的通话连接
  function isPageSender(sender) {
    for (const pc of pageConns) {
      try { if (pc.signalingState === "closed") { pageConns.delete(pc); continue; } if (pc.getSenders().includes(sender)) return true; } catch (_) {}
    }
    return false;
  }

  function subOf(track) { for (const e of subs) if (e.sub === track) return e; return null; }

  // WhatsApp 停掉/静音/调整替换后的麦克风时，同步到真正的麦克风
  MediaStreamTrack.prototype.stop = function () {
    const e = subOf(this);
    if (e) {
      subs.delete(e);
      try { rawStop.call(e.real); } catch (_) {}
      try { rawDisconnect.call(e.pass); } catch (_) {}
      setTimeout(tick, 0);
    }
    return rawStop.call(this);
  };
  MediaStreamTrack.prototype.applyConstraints = function (c) {
    const e = subOf(this);
    if (e) return rawApply.call(e.real, c).catch(() => {});
    return rawApply.call(this, c);
  };

  // ---------- 和阿里云的一路同传连接（WebSocket，经扩展后台转发；Key 不进页面） ----------
  let wsSeq = 0;
  const wsSessions = new Map();
  window.addEventListener("message", (e) => {
    if (e.source !== window || !e.data || e.data.__wat !== "ali-ws-ev") return;
    const s = wsSessions.get(e.data.sid);
    if (s) s.onRelay(e.data.m || {});
  });
  const wsPost = (sid, m) => post({ __wat: "ali-ws", sid, m });

  function b64FromInt16(i16) {
    const u8 = new Uint8Array(i16.buffer, i16.byteOffset, i16.byteLength);
    let str = "";
    for (let i = 0; i < u8.length; i += 0x8000) str += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
    return btoa(str);
  }
  function int16FromB64(b64) {
    const bin = atob(b64);
    const n = bin.length >> 1;
    const out = new Int16Array(n);
    for (let i = 0; i < n; i++) { const v = bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8); out[i] = v > 32767 ? v - 65536 : v; }
    return out;
  }

  // 采集用的音频线程模块：先试扩展自带的文件，再试 blob；都不行返回 null（改用旧方法）
  const WORKLET_SRC = 'class WatCapture extends AudioWorkletProcessor{constructor(){super();this.buf=new Float32Array(1024);this.n=0}process(i){const c=i[0]&&i[0][0];if(c){for(let k=0;k<c.length;k++){this.buf[this.n++]=c[k];if(this.n===1024){this.port.postMessage(this.buf.slice(0));this.n=0}}}return true}}registerProcessor("wat-capture",WatCapture);';
  // 播放译音的音频线程模块。两种放法：
  //   边说边翻：声音先存一小段再放，网络忽快忽慢时不断；卡过就多存一点，稳了再慢慢减少
  //   整句（smooth）：一句译音全部到齐再开始放，中间一定不断；一口气说很久的，最多等 7 秒就先放
  // 两种都把超过 0.35 秒的空白缩短。整句放法积压超过 6 秒时稍微放快一点，免得越拖越久
  const PLAY_SRC = `class WatPlay extends AudioWorkletProcessor{
constructor(o){super();const p=o.processorOptions||{};this.q=[];this.i=0;this.n=0;this.on=false;this.first=0;this.empty=-99;this.target=p.lead||0.5;this.smooth=!!p.smooth;this.ready=0;this.pend=0;this.pendAt=0;this.run=0;this.under=0;this.last=currentTime;this.a=0;this.b=0;this.f=1;this.g=0;this.end=false;
this.port.onmessage=e=>{if(e.data==="end"){this.end=true;this.done();return}
if(e.data==="done"){this.done();return}
const d=this.trim(e.data);if(!d.length)return;
if(!this.smooth&&!this.on&&!this.n){this.first=currentTime;if(currentTime-this.empty<0.8){this.target=Math.min(1.2,this.target+0.2);this.under++;this.last=currentTime;this.port.postMessage({under:this.under,lead:this.target})}}
if(!this.pend)this.pendAt=currentTime;
this.q.push(d);this.n+=d.length;this.pend+=d.length}}
done(){this.ready+=this.pend;this.pend=0}
trim(d){let k=0;for(let i=0;i<d.length;i++){const v=d[i];this.run=v<0.003&&v>-0.003?this.run+1:0;if(this.run<=8400)d[k++]=v}return k===d.length?d:d.slice(0,k)}
next(){if(this.smooth){if(this.ready<=0)return null;this.ready--}const c=this.q[0];if(!c)return null;const v=c[this.i++];this.n--;if(this.i>=c.length){this.q.shift();this.i=0}return v}
process(_,outs){const o=outs[0][0],fade=1/(0.005*sampleRate),step=24000/sampleRate*(this.smooth&&this.n>144000?1.06:1);
if(this.smooth){if(this.pend&&currentTime-this.pendAt>=7)this.done();if(!this.on&&this.ready>0){this.on=true;this.f=1}}
else if(!this.on&&this.n&&(this.n/24000>=this.target||currentTime-this.first>=this.target)){this.on=true;this.f=1}
if(!this.smooth&&this.on&&currentTime-this.last>30&&this.target>0.4){this.target-=0.05;this.last=currentTime;this.port.postMessage({under:this.under,lead:this.target})}
for(let k=0;k<o.length;k++){
if(this.on){while(this.f>=1){const v=this.next();if(v===null){this.on=false;this.empty=currentTime;if(this.smooth&&this.pend){this.under++;this.port.postMessage({under:this.under,lead:0})}break}this.a=this.b;this.b=v;this.f-=1}}
if(this.on){this.g=Math.min(1,this.g+fade);o[k]=(this.a+(this.b-this.a)*this.f)*this.g;this.f+=step}
else{this.g=Math.max(0,this.g-fade);o[k]=this.b*this.g}}
return !(this.end&&!this.n&&!this.on)}}
registerProcessor("wat-play",WatPlay);`;
  const leads = { mine: 0.5, cust: 0.5 };
  const playReady = new WeakMap(); // 音频环境 → 模块装好了没有
  function loadPlayWorklet(ctx) {
    if (!ctx.audioWorklet || typeof AudioWorkletNode === "undefined") return Promise.resolve(false);
    if (!playReady.has(ctx)) {
      const url = URL.createObjectURL(new Blob([PLAY_SRC], { type: "text/javascript" }));
      playReady.set(ctx, ctx.audioWorklet.addModule(url).then(() => true, () => false));
    }
    return playReady.get(ctx);
  }

  async function loadCaptureWorklet(ctx) {
    if (!ctx.audioWorklet || typeof AudioWorkletNode === "undefined") return null;
    const urls = [];
    if (vctl.workletUrl) urls.push(vctl.workletUrl);
    try { urls.push(URL.createObjectURL(new Blob([WORKLET_SRC], { type: "text/javascript" }))); } catch (_) {}
    for (const u of urls) {
      try {
        await ctx.audioWorklet.addModule(u);
        return new AudioWorkletNode(ctx, "wat-capture", { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] });
      } catch (_) {}
    }
    return null;
  }

  class AliSession {
    // kind: "mine"（我说 → 客户语言）| "cust"（客户说 → 中文）
    constructor(kind, inputTrack, lang, voice, onAudio) {
      this.kind = kind; this.lang = lang; this.voice = voice; this.onAudio = onAudio;
      this.input = inputTrack.clone();
      ownTracks.add(this.input);
      this.live = false; this.closed = false; this.early = [];
      this.src = ""; this.trans = "";
      this.sid = "w" + (++wsSeq) + "_" + Date.now();
    }

    // 显示连接进行到哪一步（卡住时知道卡在哪）
    setStage(text) {
      this.stage = text;
      cvPost({ type: "stage", kind: this.kind, text });
    }

    async start() {
      this.setStage("准备连接");
      this.watchdog = setTimeout(() => {
        if (!this.live && !this.closed) this.fail("连接超时，卡在「" + this.stage + "」");
      }, 30000);
      // 阿里云返回的译音直接在“最终要去的地方”播放，不再经过中间音轨转一手（转一手会因为时钟不同步而卡顿）：
      //   我这一路 → 和“替换后的麦克风”同一个音频环境，直接接进去
      //   客户那一路 → 单独的音频环境，直接放到耳机
      if (this.kind === "mine") { this.outCtx = getOutCtx(); this.ownOut = false; }
      else { this.outCtx = new AudioContext({ sampleRate: 24000 }); ownContexts.add(this.outCtx); this.ownOut = true; } // 和译音一样的采样率，不用一段一段转换
      this.bus = this.outCtx.createGain();
      if (this.kind === "cust") rawConnect.call(this.bus, this.outCtx.destination);
      this.playAt = 0;
      this.lead = 0.3;        // 缓冲（秒）：网络好时小，卡顿后自动加大
      this.lastShrink = 0;
      this.smooth = !!(vctl.smooth && vctl.canSmooth); // 中转那边会报「一句说完」才能整句放
      wsSessions.set(this.sid, this);
      wsPost(this.sid, { t: "start", lang: this.lang, voice: this.voice, style: vctl.cfgStyle, smooth: !!vctl.smooth });
      this.startCapture().catch(() => {}); // 边连边录：连上以前说的话先存着，不丢
      if (await loadPlayWorklet(this.outCtx) && !this.closed) {
        try {
          const n = new AudioWorkletNode(this.outCtx, "wat-play", { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [1], processorOptions: { lead: leads[this.kind], smooth: this.smooth } }); // 重连后沿用刚才摸出来的缓冲
          n.port.onmessage = (e) => { this.under = e.data.under; if (e.data.lead) diag.lead = leads[this.kind] = e.data.lead; diag["under_" + this.kind] = this.under; };
          rawConnect.call(n, this.bus);
          this.player = n;
          diag.play = "音频线程";
        } catch (_) {}
      }
    }

    // 把输入声音（我的麦克风 / 客户的声音）转成 16kHz PCM 发给阿里云
    sendPcm(f) {
      if (this.closed) return;
      const i16 = new Int16Array(f.length);
      for (let i = 0; i < f.length; i++) { const x = Math.max(-1, Math.min(1, f[i])); i16[i] = x < 0 ? x * 32768 : x * 32767; }
      if (this.kind === "mine" && call.entry && call.entry.sub.enabled) for (let i = 0; i < f.length; i += 8) if (f[i] > 0.02) { over.mineLoud = Date.now(); break; }
      const b64 = b64FromInt16(i16);
      if (this.live) return wsPost(this.sid, { t: "audio", b64 });
      this.early.push(b64); // 最多存 5 秒
      if (this.early.length * f.length > 5 * 16000) this.early.shift();
    }
    // 换一路声音来源，不用断开重连
    setInput(track) {
      const old = this.input, oldSrc = this.inSrc;
      this.input = track.clone();
      ownTracks.add(this.input);
      if (this.inCtx && this.inNode) {
        try {
          if (this.inEl) this.inEl.srcObject = null;
          this.inEl = makeHiddenPlayer(this.input, true);
          this.inSrc = this.inCtx.createMediaStreamSource(new MediaStream([this.input]));
          rawConnect.call(this.inSrc, this.inNode);
          if (oldSrc) rawDisconnect.call(oldSrc);
        } catch (_) {}
      }
      try { rawStop.call(old); } catch (_) {}
    }
    async startCapture() {
      const ctx = this.inCtx = new AudioContext({ sampleRate: 16000 });
      ownContexts.add(ctx);
      if (ctx.state === "suspended") ctx.resume().catch(() => {});
      this.inEl = makeHiddenPlayer(this.input, true);
      const mute = ctx.createGain();
      mute.gain.value = 0;
      rawConnect.call(mute, ctx.destination);
      // 优先用独立的音频线程采集（页面忙的时候也不会丢声音）；不行再用旧方法
      const node = await loadCaptureWorklet(ctx);
      if (this.closed) return;
      const src = this.inSrc = ctx.createMediaStreamSource(new MediaStream([this.input]));
      if (node) {
        this.inNode = node;
        node.port.onmessage = (e) => this.sendPcm(e.data);
        rawConnect.call(src, node);
        rawConnect.call(node, mute);
        diag.capture = "音频线程";
      } else {
        const proc = this.inNode = ctx.createScriptProcessor(4096, 1, 1); // 页面忙的时候 1024 会丢声音
        proc.onaudioprocess = (ev) => this.sendPcm(ev.inputBuffer.getChannelData(0));
        rawConnect.call(src, proc);
        rawConnect.call(proc, mute);
        diag.capture = "页面线程";
      }
    }

    playChunk(b64) {
      if (!b64 || this.closed) return;
      const ctx = this.outCtx;
      if (ctx.state === "suspended") ctx.resume().catch(() => {});
      const i16 = int16FromB64(b64);
      if (!i16.length) return;
      if (this.player) {
        const f = new Float32Array(i16.length);
        for (let i = 0; i < i16.length; i++) f[i] = i16[i] / 32768;
        this.player.port.postMessage(f, [f.buffer]);
        return;
      }
      const buf = ctx.createBuffer(1, i16.length, 24000);
      const ch = buf.getChannelData(0);
      for (let i = 0; i < i16.length; i++) ch[i] = i16[i] / 32768;
      const node = ctx.createBufferSource();
      node.buffer = buf;
      rawConnect.call(node, this.bus);
      const now = ctx.currentTime;
      if (this.playAt < now + 0.02) {
        // 一句话说到一半断流了（上一段刚放完不久）= 缓冲不够，加大一点
        if (this.playAt && now - this.playAt < 0.6) { this.lead = Math.min(1, this.lead + 0.12); this.lastShrink = now; diag.underruns = (diag.underruns || 0) + 1; }
        this.playAt = now + this.lead;
      } else if (now - this.lastShrink > 15 && this.lead > 0.1) {
        // 15 秒没卡过，慢慢把缓冲收回来，减少延迟
        this.lead = Math.max(0.1, this.lead - 0.02);
        this.lastShrink = now;
      }
      diag.lead = this.lead;
      node.start(this.playAt);
      this.playAt += buf.duration;
    }

    onRelay(m) {
      if (this.closed) return;
      if (m.t === "audio") this.playChunk(m.b64);
      else if (m.t === "adone") { if (this.player) this.player.port.postMessage("done"); }
      else if (m.t === "stage") this.setStage(m.text);
      else if (m.t === "note") cvPost({ type: "error", kind: this.kind, error: m.text });
      else if (m.t === "error") this.fail(m.error || "阿里云返回错误");
      else if (m.t === "closed") { if (!this.closed) this.fail("和阿里云的连接断了"); }
      else if (m.t === "live") {
        if (this.live) return;
        this.live = true;
        this.liveAt = Date.now();
        clearTimeout(this.watchdog);
        for (const b64 of this.early.splice(0)) wsPost(this.sid, { t: "audio", b64 });
        if (m.style) cvPost({ type: "cfgok", style: m.style });
        this.setStage("同传中");
        this.onAudio(this.bus);
        cvPost({ type: "session", kind: this.kind, state: "live" });
        applyOrigVolume();
        if (this.kind === "mine") custAfterMine();
      } else if (m.t === "ev") this.onEvent(m.ev || {});
    }

    // 字幕
    onEvent(ev) {
      const t = ev.type;
      if (t === "conversation.item.input_audio_transcription.delta") {
        this.src += ev.delta || "";
        cvPost({ type: "sub", kind: this.kind, part: "src", text: this.src, final: false });
      } else if (t === "conversation.item.input_audio_transcription.completed") {
        cvPost({ type: "sub", kind: this.kind, part: "src", text: ev.transcript || this.src, final: true, lang: ev.language || "" });
        this.src = "";
      } else if (t === "response.audio_transcript.delta" || t === "response.text.delta") {
        this.trans += ev.delta || "";
        cvPost({ type: "sub", kind: this.kind, part: "trans", text: this.trans, final: false });
      } else if (t === "response.audio_transcript.done" || t === "response.text.done") {
        cvPost({ type: "sub", kind: this.kind, part: "trans", text: ev.transcript || ev.text || this.trans, final: true });
        this.trans = "";
      }
    }

    fail(msg) {
      if (this.closed) return;
      // 连稳过又断的，多半是这一方一分钟没说话，阿里云自己断开的：马上重连，不当成出错
      if (this.liveAt && Date.now() - this.liveAt > 20000 && !/额度|quota|arrear|denied|unauthor/i.test(msg)) {
        this.idle = true;
        cvPost({ type: "session", kind: this.kind, state: "again" });
        this.setStage("重新连接");
      } else cvPost({ type: "error", kind: this.kind, error: msg });
      this.stop(true);
      onSessionFailed(this);
    }

    stop(immediate) {
      if (this.closed) return;
      this.closed = true; this.live = false;
      clearTimeout(this.watchdog);
      wsPost(this.sid, { t: "stop" });
      wsSessions.delete(this.sid);
      try { this.inCtx && this.inCtx.close(); } catch (_) {}
      try { if (this.inEl) this.inEl.srcObject = null; } catch (_) {}
      try { rawStop.call(this.input); } catch (_) {}
      const oc = this.outCtx, bus = this.bus, own = this.ownOut, pl = this.player;
      if (pl) { try { pl.port.postMessage("end"); } catch (_) {} }
      setTimeout(() => {
        if (own) { try { oc && oc.close(); } catch (_) {} }
        else { try { bus && rawDisconnect.call(bus); } catch (_) {} }
      }, immediate ? 0 : 3000);
    }
  }

  // Chrome 里远端 WebRTC 声音要挂在一个（静音的）播放元素上，Web Audio 才拿得到
  function makeHiddenPlayer(track, muted) {
    const el = new Audio();
    ownEls.add(el);
    el.autoplay = true;
    el.muted = !!muted;
    el.srcObject = new MediaStream([track]);
    el.play().catch(() => {});
    return el;
  }

  // ---------- 一通电话的同传 ----------
  const call = { active: false, entry: null, remoteTrack: null, mineSession: null, custSession: null, custEl: null, mineOut: null, starting: false };

  function zhTarget(lang) { return /^zh/i.test(lang || ""); }

  async function startCall(entry, remoteTrack) {
    call.active = true; call.entry = entry; call.remoteTrack = remoteTrack;
    cvPost({ type: "status", state: "starting", lang: vctl.targetLang });
    if (zhTarget(vctl.targetLang)) {
      cvPost({ type: "status", state: "same-lang", lang: vctl.targetLang });
      return;
    }
    startMine();
    startCust();
  }
  function custAfterMine() {
    if (call.active && !call.custSession) { clearTimeout(call.custTimer); setTimeout(() => { if (call.active && !call.custSession) startCust(); }, 300); }
  }

  function startMine() {
    const entry = call.entry;
    if (!entry) return;
    const s = new AliSession("mine", entry.real, vctl.targetLang, vctl.voice, (bus) => {
      // 翻译后的外语语音 → 所有“替换后的麦克风”（WhatsApp 可能开了不止一路麦克风）
      diag.gotTrans = true;
      call.mineOut = bus;
      routeAll();
    });
    call.mineSession = s;
    routeAll();
    s.start().catch((e) => s.fail(e.message));
  }

  function startCust() {
    const s = new AliSession("cust", call.remoteTrack, "zh", vctl.voice, () => {
      // 翻译后的中文语音已经直接放到耳机了，这里不用再做什么
      diag.gotCustTrans = true;
    });
    call.custSession = s;
    s.start().catch((e) => s.fail(e.message));
  }

  function unhookTrans(entry) {
    const t = entry.transTrack;
    if (t && t !== "hold") { try { rawDisconnect.call(t, entry.dest); } catch (_) {} }
    entry.transTrack = null;
  }
  function restorePassthrough(entry) {
    if (!entry) return;
    unhookTrans(entry);
    if (entry.transSrc) { try { rawDisconnect.call(entry.transSrc); } catch (_) {} entry.transSrc = null; }
    if (entry.transEl) { try { entry.transEl.srcObject = null; } catch (_) {} entry.transEl = null; }
    entry.transTrack = null;
    try { rawDisconnect.call(entry.pass, entry.dest); } catch (_) {}
    try { rawConnect.call(entry.pass, entry.dest); } catch (_) {}
  }

  // 每一路“替换后的麦克风”：同传中且已收到译音 → 只放译音；否则原声直通
  function routeAll() {
    const out = call.active && call.mineSession && call.mineOut ? call.mineOut : null;
    // 同传正在连接（还没有译音）时先静音，不让客户听到中文原声；连接失败才恢复原声
    const hold = !out && call.active && !!call.mineSession && !vctl.paused;
    for (const e of subs) {
      if (hold) {
        if (e.transTrack !== "hold") {
          unhookTrans(e);
          if (e.transSrc) { try { rawDisconnect.call(e.transSrc); } catch (_) {} e.transSrc = null; }
          if (e.transEl) { try { e.transEl.srcObject = null; } catch (_) {} e.transEl = null; }
          try { rawDisconnect.call(e.pass, e.dest); } catch (_) {}
          e.transTrack = "hold";
        }
        continue;
      }
      if (!out) { if (e.transTrack) restorePassthrough(e); continue; }
      if (e.transTrack === out) continue;
      unhookTrans(e);
      try { rawDisconnect.call(e.pass, e.dest); } catch (_) {}
      if (e.transSrc) { try { rawDisconnect.call(e.transSrc); } catch (_) {} e.transSrc = null; }
      if (e.transEl) { try { e.transEl.srcObject = null; } catch (_) {} e.transEl = null; }
      // 译音和“替换后的麦克风”在同一个音频环境里，直接接上
      try { rawConnect.call(out, e.dest); e.transTrack = out; } catch (_) { restorePassthrough(e); }
    }
  }

  function restartMine() {
    if (call.mineSession) call.mineSession.stop(true);
    call.mineSession = null; call.mineOut = null;
    routeAll();
    if (zhTarget(vctl.targetLang)) { cvPost({ type: "status", state: "same-lang", lang: vctl.targetLang }); return; }
    if (!call.custSession) startCust();
    startMine();
    cvPost({ type: "status", state: "starting", lang: vctl.targetLang });
  }

  // 一路出错：我这一路恢复原声（客户至少能听到我本人说话），客户那一路恢复原声音量
  // 一路失败后，通话还在就过几秒自动重连（每路最多 6 次）
  function scheduleRetry(kind) {
    if (!call.active || vctl.paused) return;
    call.retries = call.retries || { mine: 0, cust: 0 };
    if (call.retries[kind] >= 8) return;
    call.retries[kind]++;
    const delay = [500, 2000, 4000][call.retries[kind] - 1] || 8000; // 第一次马上重连，客户几乎听不出来
    cvPost({ type: "stage", kind, text: "将在 " + Math.round(delay / 1000) + " 秒后重连（第 " + call.retries[kind] + " 次）" });
    setTimeout(() => {
      if (!call.active || vctl.paused) return;
      if (kind === "mine" && !call.mineSession && !zhTarget(vctl.targetLang)) startMine();
      if (kind === "cust" && !call.custSession) startCust();
    }, delay);
  }

  function onSessionFailed(s) {
    if (s.idle && call.retries) call.retries[s.kind] = 0; // 连稳过，重新算次数
    if (s === call.mineSession) setTimeout(() => scheduleRetry("mine"), 0);
    if (s === call.custSession) setTimeout(() => scheduleRetry("cust"), 0);
    if (s === call.mineSession) { call.mineSession = null; call.mineOut = null; routeAll(); custAfterMine(); }
    if (s === call.custSession) {
      call.custSession = null;
      if (call.custEl) { try { call.custEl.srcObject = null; } catch (_) {} call.custEl = null; }
    }
    applyOrigVolume();
  }

  function stopCall(reason) {
    if (call.mineSession) call.mineSession.stop(reason !== "ended");
    if (call.custSession) call.custSession.stop(reason !== "ended");
    if (call.custEl) { const el = call.custEl; setTimeout(() => { try { el.srcObject = null; } catch (_) {} }, reason === "ended" ? 3000 : 0); }
    clearTimeout(call.custTimer);
    call.retries = null;
    Object.assign(call, { active: false, entry: null, remoteTrack: null, mineSession: null, custSession: null, custEl: null, mineOut: null });
    routeAll();
    applyOrigVolume();
    cvPost({ type: "status", state: reason || "ended" });
  }

  // ---------- 判断是不是在通话中（每秒检查） ----------
  const live = (t) => t && t.readyState === "live";
  // ---------- 每一路远端声音的音量（WhatsApp 通话时有很多路，挑出真正有客户声音的那一路） ----------
  let meterCtx = null;
  const meters = new Map(); // track -> { an, buf, el, src, level, lastLoud }
  function meterOf(track) {
    let m = meters.get(track);
    if (m) return m;
    try {
      if (!meterCtx || meterCtx.state === "closed") { meterCtx = new AudioContext(); ownContexts.add(meterCtx); }
      if (meterCtx.state === "suspended") meterCtx.resume().catch(() => {});
      const el = makeHiddenPlayer(track, true);
      const src = meterCtx.createMediaStreamSource(new MediaStream([track]));
      const an = meterCtx.createAnalyser();
      an.fftSize = 2048;
      rawConnect.call(src, an);
      m = { an, buf: new Float32Array(2048), el, src, level: 0, lastLoud: 0 };
      meters.set(track, m);
      track.addEventListener("ended", () => {
        try { rawDisconnect.call(src); } catch (_) {}
        try { el.srcObject = null; } catch (_) {}
        meters.delete(track);
      });
    } catch (_) { m = null; }
    return m;
  }
  setInterval(() => {
    if (!meters.size) return;
    const now = Date.now();
    for (const [t, m] of meters) {
      if (!live(t)) continue;
      try {
        m.an.getFloatTimeDomainData(m.buf);
        let sum = 0;
        for (let i = 0; i < m.buf.length; i++) sum += m.buf[i] * m.buf[i];
        const rms = Math.sqrt(sum / m.buf.length);
        m.level = m.level * 0.7 + rms * 0.3;
        if (rms > 0.004) m.lastLoud = now;
      } catch (_) {}
    }
  }, 200);

  function candidates() {
    const list = [];
    for (const [t, src] of remote) if (live(t)) list.push({ t, src });
    return list;
  }
  function pickRemote() {
    const list = candidates();
    const withEngine = vctl.callUi || call.active;
    const usable = list.filter((c) => c.src !== "engine" || withEngine);
    if (!usable.length) return null;
    // 最近有声音的优先
    let best = null, bestLoud = 0;
    for (const c of usable) {
      const m = meters.get(c.t);
      if (m && m.lastLoud > bestLoud) { best = c.t; bestLoud = m.lastLoud; }
    }
    if (best && Date.now() - bestLoud < 8000) return best;
    const rtc = usable.find((c) => c.src === "webrtc" || c.src === "media");
    return (rtc || usable[0]).t;
  }

  // ---------- 电话挂了没有 ----------
  // WhatsApp 挂断后，麦克风和声音通道不一定马上关掉，光看它们会以为还在通话，所以再看：
  // 1) WhatsApp 自己记的“当前通话” 2) 挂断按钮 3) 两边都很久没声音
  const ENDED = new Set([0, 13, "ENDED", "REJECTED", "FAILED", "NOT_ANSWERED", "HANDLED_REMOTELY"]);
  let waStore = null, waTry = 0, waSeen = false; // waSeen：这个记号在本页见过“通话中”，才信它的“没有通话”
  function waInCall() { // true 通话中 / false 没有通话 / null 不知道
    try {
      if (!waStore) {
        if (Date.now() - waTry < 3000 || typeof window.require !== "function") return null;
        waTry = Date.now();
        const m = waReq("WAWebCallCollection");
        waStore = [m && m.CallCollection, m && m.default, m].find((x) => x && typeof x === "object" && "activeCall" in x) || null;
        if (!waStore) return null;
      }
      const c = waStore.activeCall;
      let st; try { st = c && c.getState ? c.getState() : undefined; } catch (_) {}
      const on = !!c && !ENDED.has(st);
      if (on) waSeen = true;
      return on ? true : (waSeen ? false : null);
    } catch (_) { return null; }
  }
  const over = { btn: false, since: 0, blocked: false, at: 0, sub: null };
  function lastRemoteLoud() { let t = 0; for (const [k, m] of meters) if (live(k) && m.lastLoud > t) t = m.lastLoud; return t; }
  // 通话中：返回 true 表示电话已经挂了
  function callOver() {
    const now = Date.now(), wa = waInCall();
    if (vctl.callUi) over.btn = true;
    let gone = false, wait = 0;
    if (wa !== null) { gone = wa === false; wait = 1500; }
    else if (over.btn) { gone = !vctl.callUi && now - lastRemoteLoud() > 4000; wait = 4000; }
    else {
      const mine = Math.max(call.startedAt || 0, over.mineLoud || 0);
      gone = now - Math.max(lastRemoteLoud(), mine) > 120000; wait = 0;
    }
    if (!gone) { over.since = 0; return false; }
    if (!over.since) over.since = now;
    return now - over.since >= wait;
  }
  // 挂断后通道还开着：不要马上又当成新电话。真的有电话了（WhatsApp 说有、按钮又出现、换了新麦克风、客户又有声音）才再开始
  function callBlocked(entry) {
    const wa = waInCall();
    if (wa !== null) { if (wa) over.blocked = false; return !wa; }
    if (over.blocked && (vctl.callUi || (entry && entry.sub !== over.sub) || lastRemoteLoud() > over.at + 1000)) over.blocked = false;
    return over.blocked;
  }

  function tick() {
    for (const e of subs) {
      if (!live(e.real) || !live(e.sub)) continue;
      if (e.real.enabled !== e.sub.enabled) e.real.enabled = e.sub.enabled; // WhatsApp 里点静音，同步到真麦克风
    }
    for (const e of [...subs]) if (!live(e.real) && !live(e.sub)) subs.delete(e);
    const liveSubs = [...subs].filter((e) => live(e.real) && live(e.sub));
    const entry = liveSubs.filter((e) => e.sent).pop() || liveSubs[liveSubs.length - 1] || null;
    if (entry && vctl.enabled) for (const c of candidates()) meterOf(c.t); // 有麦克风在用时，给每路远端声音装上音量表
    const rt = pickRemote();
    const inCall = !!(entry && rt);
    if (vctl.enabled && !vctl.paused && inCall && !call.active) {
      if (!callBlocked(entry)) { over.btn = false; over.since = 0; over.mineLoud = 0; call.startedAt = Date.now(); startCall(entry, rt); }
    }
    else if (call.active && !inCall) stopCall("ended");
    else if (call.active && callOver()) {
      Object.assign(over, { blocked: true, at: Date.now(), sub: entry.sub, since: 0 });
      stopCall("ended");
    } else if (call.active) {
      routeAll(); // 通话中 WhatsApp 新开的麦克风也接上译音
      // 客户那一路选错了（一直没声音，而另一路有声音）：换过去
      const now = Date.now();
      const cur = meters.get(call.remoteTrack);
      const curQuiet = !live(call.remoteTrack) || !cur || now - cur.lastLoud > 6000;
      if (curQuiet && rt && rt !== call.remoteTrack && (!call.lastSwitch || now - call.lastSwitch > 8000)) {
        const m = meters.get(rt);
        if (m && now - m.lastLoud < 3000) {
          call.lastSwitch = now;
          call.remoteTrack = rt;
          if (call.custSession) call.custSession.setInput(rt); // 只换来源，不断开重连
          else if (!zhTarget(vctl.targetLang)) startCust();
        }
      }
    }
    if (call.active) postDiag(liveSubs);
  }

  // 诊断信息（显示在同传小窗口底部，方便排查）
  let lastDiag = "";
  function postDiag(liveSubs) {
    const routed = liveSubs.filter((e) => e.transTrack && e.transTrack !== "hold").length;
    const text = "诊断：麦克风 " + liveSubs.length + " 路，已接译音 " + routed +
      " 路" + (diag.sentSub ? "｜通话连接已替换" : "") + (diag.sentRaw ? "（补换 " + diag.sentRaw + "）" : "") +
      "｜译音：" + (diag.gotTrans ? "已收到" : "还没收到") + "｜采集：" + (diag.capture || "—") + "｜播放：" + (diag.play || "页面线程") + (vctl.smooth && vctl.canSmooth ? "｜整句放" : "｜缓冲 " + Math.round((diag.lead || 0.5) * 1000) + "ms") + "｜卡过：客户听 " + (diag.under_mine || 0) + " 次，我听 " + (diag.under_cust || 0) + " 次" + (diag.underruns ? "，旧方法 " + diag.underruns + " 次" : "") + "｜gum " + diag.gum + " rtc " + diag.rtc +
      "\n远端声音：" + candidates().map((c) => {
        const m = meters.get(c.t);
        return (c.t === call.remoteTrack ? "▶" : "") + c.src + "(" + (m ? Math.round(m.level * 1000) : "-") + ")";
      }).join(" ");
    if (text !== lastDiag) { lastDiag = text; cvPost({ type: "diag", text }); }
  }
  window.__watDiag = () => ({ ...diag, subs: [...subs].map((e) => ({ real: e.real.label, realLive: live(e.real), subLive: live(e.sub), sent: e.sent, routed: !!e.transTrack, enabled: e.sub.enabled })), remote: [...remote.values()], call: { active: call.active, mine: !!call.mineSession, cust: !!call.custSession, mineOut: !!call.mineOut }, vctl: { ...vctl } });

  setInterval(tick, 1000);
})();
