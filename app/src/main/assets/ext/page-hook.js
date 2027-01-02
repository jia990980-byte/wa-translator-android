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

  // ---------- 点开才下载的部分（动态、表情、看大图、设置…） ----------
  // 这些页面点开时，WhatsApp 才去下载它们的代码。VPN 抖一下、那几秒没下成，它就再也不试了：一直转圈，只有刷新整个页面才好。
  // 这里替它一直试：没下成先不告诉它，隔几秒再要一次，网一通马上要。下好了它自己就接着往下走
  const GAPS = [600, 1500, 3000, 5000, 8000], waiting = new Set();
  function again(n, fn) {
    const go = () => { clearTimeout(t); waiting.delete(go); fn(); };
    const t = setTimeout(go, GAPS[n] || 10000);
    waiting.add(go);
  }
  window.addEventListener("online", () => [...waiting].forEach((go) => go()));
  {
    const X = XMLHttpRequest.prototype, open = X.open, send = X.send;
    X.open = function (method, url) {
      const r = open.apply(this, arguments);
      if (!/\/ajax\/bootloader-endpoint\//.test(String(url)) || this.__watTry !== undefined) return r;
      const x = this, args = arguments;
      x.__watTry = 0;
      x.addEventListener("readystatechange", (e) => { // 排在网页自己的处理前面
        if (x.readyState !== 4) return;
        clearTimeout(x.__watLate);
        if (![0, 502, 503, 504].includes(x.status) || x.__watTry >= 40) return;
        e.stopImmediatePropagation();
        again(x.__watTry++, () => { open.apply(x, args); X.send.call(x); });
      });
      return r;
    };
    X.send = function () {
      if (this.__watTry !== undefined) {
        clearTimeout(this.__watLate);
        this.__watLate = setTimeout(() => this.abort(), 20000); // 连上了却一直没回音，也重来
      }
      return send.apply(this, arguments);
    };
  }
  window.addEventListener("error", (e) => {
    const s = e.target;
    if (!s || s.nodeType !== 1 || !/^(SCRIPT|LINK)$/.test(s.tagName) || document.readyState === "loading" || !/\/rsrc\.php\//.test(s.src || s.href || "")) return;
    const o = s.__watOf || s, n = s.__watTry || 0;
    if (n >= 30) { if (o !== s && o.onerror) o.onerror(e); return; }
    e.stopImmediatePropagation();
    again(n, () => {
      const c = document.createElement(s.tagName);
      for (const a of s.attributes) c.setAttribute(a.name, a.value);
      if (s.tagName === "SCRIPT") { c.async = true; if (s.nonce) c.nonce = s.nonce; }
      c.__watOf = o;
      c.__watTry = n + 1;
      c.onload = (ev) => { if (o.onload) o.onload(ev); };
      if (o.isConnected) o.after(c); else document.head.appendChild(c);
      if (s !== o) s.remove();
    });
  }, true);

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
  const vctl = { enabled: false, paused: false, targetLang: "en", voice: "Tina", origVolume: 0.2, callUi: false, cfgStyle: "nested", workletUrl: "", peer: "" };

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
  // 客户只听得到译音：没连上、断了、没翻出来的时候放的是静音，绝不放中文原声。只有点「暂停」才放原声。
  // 说完几秒还没有译音的句子，自动换一条路（听写 → 翻译 → 念出来）补给对方。
  // 没在打电话、或功能没开启时，替换后的麦克风就是原声直通，WhatsApp 用起来和平时一样（发语音消息不受影响）。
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
    const { targetLang, voice } = vctl;
    Object.assign(vctl, c);
    applyOrigVolume();
    if (!vctl.enabled || vctl.paused) { if (call.active) stopCall(vctl.paused ? "paused" : "off"); }
    else if (call.active && (targetLang !== vctl.targetLang || voice !== vctl.voice)) restartMine();
    routeAll();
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
    const v = call.active && call.cust && call.cust.works() ? Math.max(0, Math.min(1, Number(vctl.origVolume))) : 1;
    for (const el of playEls) { try { if (el.volume !== v) el.volume = v; } catch (_) {} }
    for (const ctx of pageCtxs) { try { const g = ctxGain.get(ctx); if (g && g.gain.value !== v) g.gain.value = v; } catch (_) {} }
  }

  // ---------- 我的麦克风：交给 WhatsApp 的是“替换后的麦克风” ----------
  let outCtx = null;
  function getOutCtx() {
    if (!outCtx || outCtx.state === "closed") { outCtx = new AudioContext(); ownContexts.add(outCtx); }
    wake(outCtx);
    return outCtx;
  }
  const wake = (ctx) => { if (ctx && ctx.state !== "running" && ctx.state !== "closed") ctx.resume().catch(() => {}); };

  const subs = new Set(); // { sub 替换后的, real 真麦克风, dest, pass 原声, on 现在接着谁, sent }
  const diag = { gum: 0, sentSub: 0, sentRaw: 0, rtc: 0, opens: 0, saved: 0, missed: 0 };
  const ownTracks = new WeakSet(); // 本扩展自己产生的声音

  // 给一路真麦克风做一个“替换后的麦克风”。打电话时一开始就是静音，等译音；平时是原声直通
  function makeSub(real) {
    for (const e of subs) if (e.real === real) return e;
    const ctx = getOutCtx();
    const dest = ctx.createMediaStreamDestination();
    const pass = ctx.createMediaStreamSource(new MediaStream([real]));
    const sub = dest.stream.getAudioTracks()[0];
    disguiseAsReal(sub, real);
    const e = { sub, real, dest, pass, on: null, sent: false };
    subs.add(e);
    real.addEventListener("ended", () => setTimeout(tick, 0));
    routeAll();
    setTimeout(tick, 0);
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

  // WhatsApp 把通话单独弹成小窗口时，麦克风是从小窗口要的：交给主窗口一起管
  window.__watMic = (real) => (vctl.enabled ? makeSub(real).sub : null);
  const mainWin = () => { try { const o = window.opener; return o && o !== window && typeof o.__watMic === "function" ? o : null; } catch (_) { return null; } };

  // 页面拿麦克风：两种调用方式都接管（navigator.mediaDevices.getUserMedia 和 MediaDevices.prototype.getUserMedia）
  try {
    if (typeof MediaDevices !== "undefined" && MediaDevices.prototype.getUserMedia) {
      const origGUM = MediaDevices.prototype.getUserMedia;
      const wrapped = async function (constraints) {
        const stream = await origGUM.call(this, constraints);
        try {
          diag.gum++;
          const real = stream.getAudioTracks()[0];
          const sub = real && (mainWin() || window).__watMic(real);
          return sub ? new MediaStream([sub, ...stream.getVideoTracks()]) : stream;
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
  if (rawReplace) {
    RTCRtpSender.prototype.replaceTrack = function (track) {
      return rawReplace.call(this, isPageSender(this) ? swapOutgoing(track) : track);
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
      if (e.on && e.on !== e.pass) { try { rawDisconnect.call(e.on, e.dest); } catch (_) {} }
      setTimeout(tick, 0);
    }
    return rawStop.call(this);
  };
  MediaStreamTrack.prototype.applyConstraints = function (c) {
    const e = subOf(this);
    if (e) return rawApply.call(e.real, c).catch(() => {});
    return rawApply.call(this, c);
  };

  const zhTarget = (lang) => /^zh/i.test(lang || "");
  // 这会儿该不该给对方放译音。在打电话就该：响铃的时候起就不放中文了
  function wantTrans() {
    if (!vctl.enabled || vctl.paused || zhTarget(vctl.targetLang)) return false;
    const wa = waInCall();
    return wa === null ? call.active || vctl.callUi : wa;
  }
  // 每一路“替换后的麦克风”接什么声音：同传时只接译音（还没有译音就是静音），别的时候是原声
  function routeAll() {
    const trans = wantTrans(), bus = (call.mine && call.mine.bus) || null;
    for (const e of subs) {
      const node = trans ? bus : e.pass;
      if (e.on === node) continue;
      if (e.on) { try { rawDisconnect.call(e.on, e.dest); } catch (_) {} }
      e.on = null;
      if (node) { try { rawConnect.call(node, e.dest); e.on = node; } catch (_) {} }
    }
  }

  // ---------- 和阿里云来往（经扩展后台转发；Key 不进页面） ----------
  let seq = 0;
  const conns = new Map();  // 连接编号 → 哪一路的哪条连接
  const asks = new Map();   // 换一条路翻的句子：编号 → 回来以后做什么
  window.addEventListener("message", (e) => {
    const d = e.data;
    if (e.source !== window || !d) return;
    if (d.__wat === "ali-ws-ev") { const c = conns.get(d.sid); if (c) c.line.onRelay(c, d.m || {}); }
    else if (d.__wat === "ali-say-ev") { const f = asks.get(d.id); if (f) { asks.delete(d.id); f(d.r || {}); } }
  });
  const wsPost = (sid, m) => post({ __wat: "ali-ws", sid, m });
  function askSay(m, limit) {
    return new Promise((done) => {
      const id = "s" + (++seq) + "_" + Date.now();
      const t = setTimeout(() => { asks.delete(id); done({ ok: false, error: "超时" }); }, limit);
      asks.set(id, (r) => { clearTimeout(t); done(r); });
      post({ __wat: "ali-say", id, m });
    });
  }

  // 阿里云一分钟最多让开 10 条同传连接，超了就全都连不上：自己数着，我说的那一路优先
  const opened = [];
  let noOpenTill = 0;
  function mayOpen(kind) {
    const now = Date.now();
    while (opened.length && now - opened[0] > 60000) opened.shift();
    return now >= noOpenTill && opened.length < (kind === "mine" ? 9 : 6);
  }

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
  // 一段录音 → WAV。声音太小的放大一点，听写才听得清
  function wavB64(list) {
    const n = list.reduce((a, x) => a + x.pcm.length, 0), w = new Int16Array(22 + n), h = new DataView(w.buffer);
    let peak = 1, k = 22;
    for (const x of list) for (const v of x.pcm) { const a = v < 0 ? -v : v; if (a > peak) peak = a; }
    const g = Math.max(1, Math.min(8, 16000 / peak));
    for (const x of list) for (const v of x.pcm) w[k++] = Math.max(-32768, Math.min(32767, v * g));
    const str = (o, s) => { for (let i = 0; i < s.length; i++) h.setUint8(o + i, s.charCodeAt(i)); };
    str(0, "RIFF"); h.setUint32(4, 36 + n * 2, true); str(8, "WAVEfmt "); h.setUint32(16, 16, true); h.setUint16(20, 1, true); h.setUint16(22, 1, true);
    h.setUint32(24, 16000, true); h.setUint32(28, 32000, true); h.setUint16(32, 2, true); h.setUint16(34, 16, true); str(36, "data"); h.setUint32(40, n * 2, true);
    return b64FromInt16(w);
  }

  // 采集用的音频线程模块：先试扩展自带的文件，再试 blob；都不行返回 null（改用旧方法）
  const WORKLET_SRC = 'class WatCapture extends AudioWorkletProcessor{constructor(){super();this.buf=new Float32Array(1024);this.n=0}process(i){const c=i[0]&&i[0][0];if(c){for(let k=0;k<c.length;k++){this.buf[this.n++]=c[k];if(this.n===1024){this.port.postMessage(this.buf.slice(0));this.n=0}}}return true}}registerProcessor("wat-capture",WatCapture);';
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

  // 听得出是不是有人在说话：比底噪响，而且有音高（人声的元音有，敲键盘、风扇没有）
  class Ear {
    constructor() { this.floor = 0.004; this.rms = 0; }
    hear(f) {
      let s = 0;
      for (let i = 0; i < f.length; i++) s += f[i] * f[i];
      const rms = this.rms = Math.sqrt(s / f.length);
      this.floor = rms < this.floor ? this.floor * 0.7 + rms * 0.3 : Math.min(0.03, this.floor * 1.015 + 1e-6); // 降得快、涨得慢
      if (rms < Math.max(0.006, this.floor * 2.5)) return false;
      const n = f.length >> 1, x = new Float32Array(n);
      let mean = 0;
      for (let i = 0; i < n; i++) mean += x[i] = (f[2 * i] + f[2 * i + 1]) / 2;
      mean /= n;
      for (let i = 0; i < n; i++) x[i] -= mean;
      for (let lag = 20; lag <= 100; lag++) { // 8kHz 下 80～400 赫兹
        let a = 0, b = 0, c = 0;
        for (let i = 0; i + lag < n; i += 2) { a += x[i] * x[i + lag]; b += x[i] * x[i]; c += x[i + lag] * x[i + lag]; }
        if (a > 0.6 * Math.sqrt(b * c)) return true;
      }
      return false;
    }
  }

  // 放译音：攒齐一句再放，中间不断。到齐了、或 1.2 秒没有新的了就放；很长的一句，按来的快慢算得出放起来不会断，就先开始放
  class Speaker {
    constructor(ctx, bus) { Object.assign(this, { ctx, bus, buf: [], have: 0, first: 0, last: 0, end: 0, flow: false, run: 1e9 }); }
    playing() { return this.ctx.currentTime < this.end; }
    push(i16) {
      const f = new Float32Array(i16.length);
      let k = 0;
      for (let i = 0; i < i16.length; i++) { // 开头的空白不要，中间超过 0.35 秒的空白缩短
        const v = i16[i] / 32768;
        this.run = v < 0.003 && v > -0.003 ? this.run + 1 : 0;
        if (this.run <= 8400) f[k++] = v;
      }
      if (!k) return;
      const now = performance.now();
      if (!this.have && !this.flow) this.first = now;
      this.last = now;
      this.buf.push(f.subarray(0, k));
      this.have += k;
      this.check();
    }
    check() {
      if (!this.have) return;
      const now = performance.now(), sec = this.have / 24000, age = (now - this.first) / 1000;
      if (this.flow) { // 这一句已经开始放了：后面的紧接着放。接不上了，剩下的重新攒
        const left = this.end - this.ctx.currentTime;
        if (left > 0.6 && sec < 0.5) return; // 还够放，多攒一点再接
        if (left > 0.01) return this.play();
        this.flow = false;
        this.first = now;
      } else if (now - this.last >= 1200 || age >= 7 || (sec >= 1.2 && sec >= 9 - 6 * sec / Math.max(0.2, age))) { this.play(); this.flow = true; }
    }
    done() { if (this.have) this.play(); this.flow = false; this.run = 1e9; }
    say(b64, rate) { // 整句送来的
      this.done();
      const i16 = int16FromB64(b64), f = new Float32Array(i16.length);
      for (let i = 0; i < i16.length; i++) f[i] = i16[i] / 32768;
      if (f.length) this.put(f, rate || 24000);
    }
    play() {
      const f = new Float32Array(this.have);
      let i = 0;
      for (const x of this.buf) { f.set(x, i); i += x.length; }
      this.buf = []; this.have = 0;
      this.put(f, 24000);
    }
    put(f, rate) {
      const ctx = this.ctx, now = ctx.currentTime, src = ctx.createBufferSource();
      wake(ctx);
      src.buffer = ctx.createBuffer(1, f.length, rate);
      src.buffer.getChannelData(0).set(f);
      const fast = this.end - now > 6 ? 1.08 : 1; // 排队的太多就放快一点点，免得越拖越久
      src.playbackRate.value = fast;
      rawConnect.call(src, this.bus);
      const at = Math.max(now + 0.03, this.end + (this.flow ? 0 : 0.15));
      src.start(at);
      this.end = at + f.length / rate / fast;
    }
  }

  // 字幕：一句一格，原文、译文谁先到都行。按阿里云给的编号对上；没有编号就按先后
  class Talk {
    constructor(kind) { this.kind = kind; this.rows = []; this.link = new Map(); this.part = 0; }
    row(x) {
      const r = { id: this.kind + (++seq) + "_" + Date.now(), item: "", src: "", ok: false, parts: new Map(), at: Date.now(), made: false, ...x };
      this.rows.push(r);
      if (this.rows.length > 40) this.rows.shift();
      return r;
    }
    on(ev) { // 返回 true：来了译文
      const t = ev.type || "", it = ev.item_id || "", now = Date.now();
      if (t === "conversation.item.created") {
        if (ev.previous_item_id && ev.item && ev.item.id) this.link.set(ev.item.id, ev.previous_item_id);
        if (this.link.size > 200) this.link.delete(this.link.keys().next().value);
        return false;
      }
      if (/input_audio_transcription/.test(t)) {
        const r = (it && this.rows.find((x) => x.item === it)) || this.rows.find((x) => !x.made && !x.item && !x.ok && now - x.at < 15000) || this.row();
        if (it) r.item = it;
        if (/delta$/.test(t)) r.src += ev.delta || "";
        else { r.ok = true; if (ev.transcript) r.src = ev.transcript; }
        this.show(r);
        return false;
      }
      if (!/(transcript|response\.text)\.(delta|done)$/.test(t)) return false;
      const key = it || "#" + this.part, of = this.link.get(it);
      const r = this.rows.find((x) => x.parts.has(key)) || (of && (this.rows.find((x) => x.item === of) || this.row({ item: of }))) ||
        this.rows.find((x) => !x.made && !x.parts.size && now - x.at < 15000) || this.rows.filter((x) => !x.made && now - x.at < 8000).pop() || this.row();
      const p = r.parts.get(key) || { text: "", ok: false };
      r.parts.set(key, p);
      if (/delta$/.test(t)) p.text += ev.delta || "";
      else { p.text = ev.transcript || ev.text || p.text; p.ok = true; if (!it) this.part++; }
      this.show(r);
      return !!p.text.trim();
    }
    show(r, over) {
      const all = [...r.parts.values()], trans = all.map((p) => p.text.trim()).filter(Boolean).join(this.kind === "cust" ? "" : " "), src = r.src.trim();
      if (!src && !trans && !r.on) return; // 空的不显示
      r.on = true;
      cvPost({ type: "line", kind: this.kind, id: r.id, t: r.at, src, trans, done: !!over || (r.ok && !!all.length && all.every((p) => p.ok)), miss: !!r.miss });
    }
    // 另一条路翻好的一句。同一句话阿里云只听出原文、没给译文的那一格去掉
    add(src, trans, miss) {
      const old = this.rows.filter((x) => !x.made && x.on && ![...x.parts.values()].some((p) => p.text.trim()));
      this.rows = this.rows.filter((x) => !old.includes(x));
      for (const x of old) cvPost({ type: "line", kind: this.kind, id: x.id, gone: true });
      const r = this.row({ src, ok: true, made: true, miss: !!miss });
      r.parts.set("b", { text: trans || "", ok: true });
      this.show(r, true);
    }
    end() { for (const r of this.rows) if (r.on && !r.made) this.show(r, true); }
  }

  const KEEP = 400;                                       // 最近 25 秒的声音都留着（一段 64 毫秒），断线、没翻出来时补
  const ZERO = b64FromInt16(new Int16Array(1024));        // 一段静音
  const SAY = new Set(["zh", "en", "fr", "de", "it", "pt", "es", "ja", "ko", "ru"]); // 「听写 → 翻译 → 念」会念的语言
  let noVoice = false;                                    // 念的那个模型用不了（没开通之类）
  const canSay = (lang) => !noVoice && SAY.has(lang);
  // 同传连着两通电话一句都没翻出来：半天内一开始就走另一条路。翻出来一次就清零
  const badKey = (kind) => "__wat_cv_bad_" + kind;
  const badGet = (kind) => { try { const [n, t] = (localStorage.getItem(badKey(kind)) || "0|0").split("|").map(Number); return Date.now() - t < 12 * 3600e3 ? n : 0; } catch (_) { return 0; } };
  const badSet = (kind, n) => { try { if (n) localStorage.setItem(badKey(kind), n + "|" + Date.now()); else localStorage.removeItem(badKey(kind)); } catch (_) {} };

  // 单独开一条同传连接，只翻这一段：发完就说“说完了”，阿里云会把剩下的全翻出来再关。返回 { b64, src, trans }，没翻出来是 null
  function once(lang, part, limit) {
    return new Promise((done) => {
      if (!mayOpen("mine")) return done(null);
      opened.push(Date.now());
      diag.opens++;
      const sid = "o" + (++seq) + "_" + Date.now(), got = [];
      let src = "", trans = "", on = false;
      const end = () => {
        if (!conns.delete(sid)) return;
        clearTimeout(t);
        if (!on) wsPost(sid, { t: "stop" });
        const n = got.reduce((a, x) => a + x.length, 0), all = new Int16Array(n);
        let i = 0;
        for (const x of got) { all.set(x, i); i += x.length; }
        done(n > 2400 ? { b64: b64FromInt16(all), src, trans } : null);
      };
      const t = setTimeout(end, limit);
      conns.set(sid, { line: { onRelay(c, m) {
        if (m.t === "live" && !on) {
          on = true;
          for (const x of part) wsPost(sid, { t: "audio", b64: x.b64 || (x.b64 = b64FromInt16(x.pcm)) });
          for (let k = 0; k < 8; k++) wsPost(sid, { t: "audio", b64: ZERO, quiet: true });
          wsPost(sid, { t: "stop", wait: limit });
        } else if (m.t === "audio") got.push(int16FromB64(m.b64 || ""));
        else if (m.t === "ev" && /transcription\.completed$/.test(m.ev.type)) src += m.ev.transcript || "";
        else if (m.t === "ev" && /^response\..*(transcript|text)\.done$/.test(m.ev.type)) trans += (trans ? " " : "") + (m.ev.transcript || m.ev.text || "");
        else if (m.t === "closed" || m.t === "error") end();
      } } });
      wsPost(sid, { t: "start", lang, voice: vctl.voice === "clone" ? "Tina" : vctl.voice, style: vctl.cfgStyle });
    });
  }

  // 一路翻译。采集和播放从接通到挂断只有一份；和阿里云的连接断了就换新的，换的时候说的话存着，连上补发，不丢
  class Line {
    // kind: "mine"（我说 → 客户语言）| "cust"（客户说 → 中文）
    constructor(kind, track, lang) {
      Object.assign(this, {
        kind, lang, closed: false,
        frames: [], n: 0, min: 1,       // 录到的声音；min 以前的已经处理完，不再补发
        said: [], saidAt: 0, utt: 0,    // 说了、还没等到译音的人声 { n 第几段, t 时间, u 第几句 }
        outAt: 0, part: -1,             // 上次来译音的时间；part：这一句已经翻了一部分
        conn: null, nextAt: 0, tries: 0, why: "", offAt: Date.now(),
        hushed: false, trial: null, fails: 0, outs: 0,
        planB: false, okB: false, badB: false, jobs: [], held: [], level: 0.04, voiceAt: 0, ringAt: 0, beatAt: 0, tip: 0
      });
      this.planB = badGet(kind) >= 2;
      this.ear = new Ear();
      this.talk = new Talk(kind);
      this.input = track.clone();
      this.input.enabled = true;
      ownTracks.add(this.input);
      // 我这一路：和“替换后的麦克风”同一个音频环境，直接接进去。客户那一路：单独的环境，直接放到耳机
      if (kind === "mine") this.ctx = getOutCtx();
      else { this.ctx = new AudioContext({ sampleRate: 24000 }); ownContexts.add(this.ctx); wake(this.ctx); }
      this.bus = this.ctx.createGain();
      if (kind === "cust") rawConnect.call(this.bus, this.ctx.destination);
      this.speaker = new Speaker(this.ctx, this.bus);
      this.capture().catch((e) => { this.why = "拿不到声音：" + e.message; });
      this.timer = setInterval(() => this.beat(), 250);
      this.beat();
    }

    // 把声音（我的麦克风 / 客户的声音）变成 16kHz，一段一段交给 onFrame
    async capture() {
      const ctx = this.inCtx = new AudioContext({ sampleRate: 16000 });
      ownContexts.add(ctx);
      wake(ctx);
      const mute = ctx.createGain();
      mute.gain.value = 0;
      rawConnect.call(mute, ctx.destination);
      // 优先用独立的音频线程采集（页面忙的时候也不会丢声音）；不行再用旧方法
      let node = await loadCaptureWorklet(ctx);
      if (this.closed) return;
      if (node) node.port.onmessage = (e) => this.onFrame(e.data);
      else {
        node = ctx.createScriptProcessor(4096, 1, 1); // 页面忙的时候 1024 会丢声音
        node.onaudioprocess = (ev) => { const f = ev.inputBuffer.getChannelData(0); for (let i = 0; i < f.length; i += 1024) this.onFrame(f.slice(i, i + 1024)); };
      }
      diag.capture = node.port ? "音频线程" : "页面线程";
      this.inNode = node;
      rawConnect.call(node, mute);
      this.plug();
    }
    plug() {
      const old = this.inSrc;
      if (this.inEl) { try { this.inEl.srcObject = null; } catch (_) {} }
      this.inEl = this.kind === "cust" ? makeHiddenPlayer(this.input, true) : null;
      this.inSrc = this.inCtx.createMediaStreamSource(new MediaStream([this.input]));
      rawConnect.call(this.inSrc, this.inNode);
      if (old) { try { rawDisconnect.call(old); } catch (_) {} }
    }
    // 换麦克风、换客户那一路声音：别的都不用停
    setInput(track) {
      const old = this.input;
      this.input = track.clone();
      this.input.enabled = true;
      ownTracks.add(this.input);
      if (this.inNode) { try { this.plug(); } catch (_) {} }
      try { rawStop.call(old); } catch (_) {}
    }

    // 麦克风里的人声是他自己说的，还是喇叭里漏进来的（没戴耳机时）：漏进来的小得多
    own(now) {
      const c = call.cust;
      if (!c || (now - c.voiceAt > 300 && !c.speaker.playing())) { this.level = this.level * 0.95 + this.ear.rms * 0.05; return true; }
      return this.ear.rms > this.level * 0.5;
    }

    onFrame(f) {
      if (this.closed) return;
      const now = Date.now(), mine = this.kind === "mine", voice = this.ear.hear(f);
      if (voice) this.voiceAt = now;
      if (ringing()) { this.frames = []; this.said = []; this.min = this.n + 1; this.ringAt = now; } // 还没接通：铃声、自己嘀咕的都不翻
      else if (mine && micOff()) { if (voice && this.own(now) && now - this.tip > 4000) { this.tip = now; cvPost({ type: "tip", tip: "mute" }); } }
      else {
        const pcm = new Int16Array(f.length);
        for (let i = 0; i < f.length; i++) { const x = Math.max(-1, Math.min(1, f[i])); pcm[i] = x < 0 ? x * 32768 : x * 32767; }
        this.frames.push({ n: ++this.n, pcm, b64: "" });
        if (this.frames.length > KEEP) this.frames.shift();
        if (voice && now - this.ringAt > 500 && (!mine || this.own(now))) {
          const s = this.said;
          if (now - this.saidAt > 1000) { // 停过一秒，算新的一句
            this.utt++;
            if (s.length === 1) s.length = 0; // 前面只是“嗒”地响了一下
          }
          this.saidAt = now;
          s.push({ n: this.n, t: now, u: this.utt });
          this.hushed = false;
        }
        if (mine && voice) over.mineLoud = now;
        this.flush();
      }
      if (now - this.beatAt > 150) this.beat();
    }

    // ---- 连接 ----
    open() {
      const now = Date.now();
      opened.push(now);
      diag.opens++;
      const c = this.conn = { sid: "w" + (++seq) + "_" + now, line: this, live: false, at: now, liveAt: 0, sent: 0, fresh: true };
      conns.set(c.sid, c);
      wsPost(c.sid, { t: "start", lang: this.lang, voice: vctl.voice, style: vctl.cfgStyle });
    }
    shut() {
      const c = this.conn;
      if (!c) return;
      this.conn = null;
      this.offAt = Date.now();
      conns.delete(c.sid);
      wsPost(c.sid, { t: "stop" });
    }
    // 换一条新连接（旧的不回话了）
    swap() { this.shut(); this.nextAt = 0; }
    // 断了
    lost(msg) {
      const now = Date.now(), c = this.conn, steady = c && c.live && now - c.liveAt > 20000;
      const full = /1007|rate limit|频繁/i.test(msg), hard = !/连不上|网络/.test(msg) && /欠费|Key|额度|没有开通|业务空间/.test(msg);
      this.shut();
      // 连稳过又断的，多半是这一方一分钟没说话，阿里云自己断开的：马上重连，不算出错
      if (steady && !full && !hard) { this.tries = 0; this.why = ""; } else this.why = msg;
      if (full) noOpenTill = now + 20000;
      this.nextAt = now + (hard ? 20000 : [200, 1500, 4000, 8000, 12000][Math.min(this.tries, 4)]);
      this.tries++;
      this.report();
    }
    onRelay(c, m) {
      if (this.closed || this.conn !== c) return;
      if (m.t === "audio") {
        const i16 = int16FromB64(m.b64 || "");
        if (i16.some((v) => v > 120 || v < -120)) { this.heard(c.fresh); c.fresh = false; } // 全是空白的不算
        this.play(i16);
      } else if (m.t === "adone") { c.fresh = true; this.play(null); }
      else if (m.t === "ev") this.talk.on(m.ev || {});
      else if (m.t === "error") this.lost(m.error || "阿里云返回错误");
      else if (m.t === "closed") this.lost("和阿里云的连接断了");
      else if (m.t === "live" && !c.live) {
        c.live = true;
        c.liveAt = Date.now();
        // 还没翻的从头补发；都翻过了就从刚才半秒前接着发
        c.sent = Math.max(this.min, this.said.length ? this.said[0].n - 6 : this.n - 8) - 1;
        this.hushed = false;
        this.why = "";
        this.flush();
        if (m.style) cvPost({ type: "cfgok", style: m.style });
        this.report();
      }
    }
    flush() {
      const c = this.conn, l = this.frames;
      if (!c || !c.live || !l.length) return;
      for (let i = Math.max(0, l.length - (this.n - c.sent)); i < l.length; i++) {
        wsPost(c.sid, { t: "audio", b64: l[i].b64 || (l[i].b64 = b64FromInt16(l[i].pcm)) });
        c.sent = l[i].n;
      }
    }

    // ---- 译音 ----
    play(i16) { // null 表示这一句到齐了。前面还有补翻的句子没放，就排在后面
      if (this.jobs.length) this.held.push(i16);
      else if (i16) this.speaker.push(i16);
      else this.speaker.done();
    }
    // 译音来了。新开始的一段：翻的是 0.7 秒以前说的；接着上一段不停地来：翻的大约是 3.5 秒以前说的
    heard(fresh) {
      const now = Date.now(), s = this.said, t = now - (fresh || now - this.outAt > 400 ? 700 : 3500);
      this.outAt = now;
      let k = 0;
      while (k < s.length && s[k].t <= t) this.part = s[k++].u;
      if (k) s.splice(0, k);
      if (this.trial && !(s.length && s[0].n <= this.trial.n)) { this.trial.off = true; this.trial = null; }
      this.fails = 0;
      if (!this.outs++) badSet(this.kind, 0);
    }

    // ---- 每句都要送到 ----
    beat() {
      if (this.closed) return;
      const now = this.beatAt = Date.now(), c = this.conn;
      this.speaker.check();
      if (c) { if (!c.live && now - c.at > 20000) this.lost("连接超时"); }
      else if (!this.planB && now >= this.nextAt) { if (mayOpen(this.kind)) this.open(); else this.why = this.why || "连得太频繁，阿里云让等一分钟"; }
      this.look(now);
      while (this.jobs.length && this.jobs[0].done) this.give(this.jobs.shift());
      if (!this.jobs.length && this.held.length) for (const x of this.held.splice(0)) this.play(x);
      this.report();
    }
    look(now) {
      if (this.trial && now - this.trial.t >= 4500) return this.unheard(this.trial);
      const s = this.said;
      if (!s.length) return;
      const quiet = now - s[s.length - 1].t, c = this.conn, live = !!(c && c.live);
      // 停下来了还没有译音：补一段静音，让阿里云知道这句说完了（它默认要静 3 秒才算）
      if (live && quiet >= 1300 && !this.hushed) { this.hushed = true; for (let i = 0; i < 50; i++) wsPost(c.sid, { t: "audio", b64: ZERO, quiet: true }); }
      // 这一句大部分已经翻了，只剩一点尾巴：不补，免得客户听到重复的半句
      const k = s.findIndex((x) => x.u !== this.part), tail = k < 0 ? s.length : k;
      if (tail && tail < 12 && (k > 0 || quiet > 2500)) s.splice(0, tail);
      if (s.length < 2) { if (quiet > 3000) s.length = 0; return; } // “嗒”地响一下不算
      const last = s[s.length - 1];
      if (!live) {
        if (this.planB || canSay(this.lang)) { // 没连上：说完就走另一条路。马上就能连上的稍等一下
          const soon = !this.planB && (c ? now - c.at < 4000 : this.nextAt - now < 500 && mayOpen(this.kind));
          if (quiet >= (soon ? 2500 : 700)) this.take(last.n);
          else if (now - s[0].t > 8000) this.take(this.cut());
        } else if (now - s[0].t > 23000) { const n = this.cut(); this.drop(n); this.miss(); } // 存不下了
        return;
      }
      if (this.trial) return;
      const wait = now - Math.max(last.t, c.liveAt);
      if (wait >= 2500) this.trial = this.say(last.n, now - wait); // 先翻着，到 4.5 秒还没有译音就用它
      else if (now - Math.max(s[0].t, c.liveAt) > 9000) this.trial = this.say(this.cut(), now - 2000); // 一直在说，一声译音都没有
    }
    // 说了很久没停：在后半段找停得最长的地方切开，尽量不切在一句话中间
    cut() {
      const s = this.said;
      let at = s[s.length - 1].n, most = 3;
      for (let i = s.length >> 1; i < s.length - 1; i++) { const gap = s[i + 1].n - s[i].n; if (gap >= most) { most = gap; at = s[i].n; } }
      return at;
    }
    drop(n) { this.said = this.said.filter((x) => x.n > n); this.min = Math.max(this.min, n + 1); }
    take(n) {
      const j = this.trial && this.trial.n === n ? this.trial : this.say(n, Date.now());
      this.trial = null;
      this.jobs.push(j);
      this.drop(n);
    }
    // 另一条路翻这一段：听写 → 翻译 → 念出来。念不了的语言、念不出来、4 秒还没好的时候：单独开一条同传，只翻这一段。
    // 哪边先好用哪边；最多等 14 秒，不能挡着后面的话
    say(n, t) {
      const a = this.said[0].n - 6, part = this.frames.filter((x) => x.n >= a && x.n <= n + 6), can = canSay(this.lang), t0 = Date.now();
      const j = { n, t, done: false, ok: false, src: "", trans: "", pcm: "", rate: 24000, same: false };
      const m = { kind: this.kind, lang: this.lang, voice: vctl.voice, b64: wavB64(part) };
      let heard = null, alone = 0; // heard：听写、翻译的结果；alone：1 单独那条正在翻，2 翻完了也没有
      const gone = () => j.done || j.off || this.closed; // off：同传自己翻出来了，用不着了
      const fin = (r) => {
        if (gone()) return;
        clearTimeout(soon);
        clearTimeout(late);
        Object.assign(j, { done: true, ok: !!r.ok, src: r.src || "", trans: r.trans || "", pcm: r.b64 || "", rate: r.rate || 24000, same: !!r.same });
        this.beat();
      };
      const goAlone = () => {
        if (alone || gone()) return;
        alone = 1;
        once(this.lang, part, 9000).then((o) => {
          alone = 2;
          if (o) fin({ ok: true, src: (heard && heard.src) || o.src, trans: o.trans, b64: o.b64 });
          else if (heard) fin(heard);
        });
      };
      const soon = setTimeout(goAlone, can ? 4000 : this.planB ? 0 : 1000), late = setTimeout(() => fin(heard || {}), 14000);
      const ask = () => askSay(m, 13000).then((r) => {
        if (gone()) return;
        if (!r.ok && Date.now() - t0 < 1500) return void setTimeout(ask, 800); // 网络闪了一下，再来一次
        if (r.voiceOff) noVoice = true;
        heard = r;
        if (r.b64 || r.same || (r.ok && !r.src) || alone === 2) fin(r); // 有声音了；或者确定只是杂音
        else goAlone();
      });
      ask();
      return j;
    }
    // 说完 4.5 秒了，同传还是没有译音
    unheard(j) {
      this.trial = null;
      this.drop(j.n);
      if (j.done && j.ok && (!j.src || j.same)) { // 听写也没听出话来（杂音），或者客户说的就是中文
        if (j.src) this.talk.add(j.src, j.trans);
        return;
      }
      this.jobs.push(j);
      if (++this.fails < 2) return this.swap();
      // 连着两句都没翻：这通电话后面都走另一条路
      if (!this.outs) badSet(this.kind, badGet(this.kind) + 1);
      this.planB = true;
      this.shut();
    }
    give(j) {
      if (!j.src && !j.pcm) { if (!j.ok) { this.okB = false; this.badB = true; this.miss(); } return; }
      this.okB = !!j.pcm;
      this.badB = !j.pcm;
      if (j.pcm) { this.speaker.say(j.pcm, j.rate); diag.saved++; }
      const miss = this.kind === "mine" && !j.pcm;
      this.talk.add(j.src, j.trans, miss);
      if (miss) this.miss();
    }
    miss() { diag.missed++; if (this.kind === "mine") cvPost({ type: "tip", tip: "miss" }); }

    // 现在能不能翻（另一条路能用也算）
    works() { return !!(this.conn && this.conn.live) || this.planB || (this.okB && canSay(this.lang)); }
    report() {
      // 同传没连上、但另一条路多半能用：先不吓人
      const state = this.works() ? "on" : this.why && Date.now() - this.offAt > 5000 && (this.badB || !canSay(this.lang)) ? "off" : "wait", key = state + this.why;
      if (key === this.shown) return;
      this.shown = key;
      cvPost({ type: "state", kind: this.kind, state, why: state === "off" ? this.why : "" });
      applyOrigVolume();
    }

    stop(later) { // later：电话挂了，最后半句放完再关
      if (this.closed) return;
      this.closed = true;
      clearInterval(this.timer);
      this.talk.end();
      this.shut();
      try { this.inCtx && this.inCtx.close(); } catch (_) {}
      try { if (this.inEl) this.inEl.srcObject = null; } catch (_) {}
      try { rawStop.call(this.input); } catch (_) {}
      setTimeout(() => { try { if (this.kind === "cust") this.ctx.close(); else rawDisconnect.call(this.bus); } catch (_) {} }, later ? 3000 : 0);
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
  const call = { active: false, entry: null, remote: null, mine: null, cust: null, startedAt: 0, lastSwitch: 0 };

  function startCall(entry, rt) {
    Object.assign(call, { active: true, entry, remote: rt, startedAt: Date.now(), lastSwitch: 0 });
    Object.assign(diag, { opens: 0, saved: 0, missed: 0 });
    cvPost({ type: "status", state: "starting", lang: vctl.targetLang });
    startLines();
  }
  function startLines() {
    if (zhTarget(vctl.targetLang)) { cvPost({ type: "status", state: "same-lang", lang: vctl.targetLang }); return routeAll(); }
    if (!call.mine && call.entry) call.mine = new Line("mine", call.entry.real, vctl.targetLang);
    if (!call.cust && call.remote) call.cust = new Line("cust", call.remote, "zh");
    routeAll();
  }
  // 换了客户语言、换了音色：我这一路重新开始
  function restartMine() {
    const zh = zhTarget(vctl.targetLang);
    if (call.mine) { call.mine.stop(); call.mine = null; }
    if (zh && call.cust) { call.cust.stop(); call.cust = null; }
    if (!zh) cvPost({ type: "status", state: "starting", lang: vctl.targetLang });
    startLines();
    applyOrigVolume();
  }
  function stopCall(reason) {
    const later = reason === "ended";
    if (call.mine) call.mine.stop(later);
    if (call.cust) call.cust.stop(later);
    cvPost({ type: "tech", text: "连接 " + diag.opens + " 次，补翻 " + diag.saved + " 句，没送到 " + diag.missed + " 句，" + (diag.capture || "没有采集") });
    Object.assign(call, { active: false, entry: null, remote: null, mine: null, cust: null });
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
      wake(meterCtx);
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
    if (subs.size) routeAll(); // 一响铃就要静音，不能等一秒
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
  function pickRemote(wa) {
    const list = candidates();
    const withEngine = vctl.callUi || call.active || wa === true;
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
  const ENDED = new Set([0, 7, 13, "ENDED", "REJECTED", "FAILED", "NOT_ANSWERED", "HANDLED_REMOTELY"]); // 7：在别的设备上接了
  const RINGING = new Set([1, 2, 3, 8, 12, 14, 15, "INCOMING_RING", "OUTGOING_RING", "OUTGOING_CALLING"]);
  let waStore = null, waTry = 0, waSeen = false; // waSeen：这个记号在本页见过“通话中”，才信它的“没有通话”
  function waInCall() { // true 通话中（响铃也算） / false 没有通话 / null 不知道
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
  // 还在响铃，没接通
  function ringing() { try { const c = waStore && waStore.activeCall; return !!c && RINGING.has(c.getState()); } catch (_) { return false; } }
  // 他在 WhatsApp 里关了麦克风
  function micOff() {
    try { return !!(call.entry && !call.entry.sub.enabled) || !!(waStore && waStore.activeCall && waStore.activeCall.selfMicMuted === true); } catch (_) { return false; }
  }
  // 电话那头是谁：用他的语言翻译，和现在打开着哪个聊天没有关系
  let peerKey = "", peerAt = 0;
  function postPeer(wa) {
    const info = { pn: "", chat: "", title: "" };
    try {
      const c = wa ? waStore.activeCall : null, id = c && !c.isGroup && c.peerJid;
      if (id) {
        info.chat = String(id._serialized || id);
        let chat = null;
        try { chat = waReq("WAWebChatCollection").ChatCollection.get(id) || null; } catch (_) {}
        info.pn = chatPn(chat || { id });
        if (chat) info.title = String(chat.formattedTitle || chat.name || "").slice(0, 120);
      }
    } catch (_) {}
    const key = info.pn + "|" + info.chat;
    if (key === peerKey) return;
    peerKey = key;
    peerAt = Date.now();
    cvPost({ type: "peer", key, ...info });
  }
  // 他用什么语言查好了没有：查好才开始连，免得先连错语言再重来
  const peerReady = () => !peerKey || vctl.peer === peerKey || Date.now() - peerAt > 1500;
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

  const devOf = (t) => { try { return t.getSettings().deviceId || t.label; } catch (_) { return ""; } };
  function tick() {
    for (const e of subs) {
      if (!live(e.real) || !live(e.sub)) continue;
      if (e.real.enabled !== e.sub.enabled) e.real.enabled = e.sub.enabled; // WhatsApp 里点静音，同步到真麦克风
    }
    for (const e of [...subs]) if (!live(e.real) && !live(e.sub)) subs.delete(e);
    const liveSubs = [...subs].filter((e) => live(e.real) && live(e.sub));
    const entry = liveSubs.filter((e) => e.sent).pop() || liveSubs[liveSubs.length - 1] || null;
    if (entry && vctl.enabled) for (const c of candidates()) meterOf(c.t); // 有麦克风在用时，给每路远端声音装上音量表
    const wa = subs.size || call.active || vctl.callUi ? waInCall() : null, rt = pickRemote(wa); // 没用麦克风、没在打电话，就不去碰 WhatsApp 的数据
    if (vctl.enabled && !(call.active && wa === false)) postPeer(wa); // 刚挂断、还没收尾的那一下先不动
    // 在通话：有麦克风，并且听得到客户那头，或者 WhatsApp 说已经接通（找不到客户的声音也要先让客户听到我）
    const inCall = !!entry && (!!rt || (wa === true && !ringing()));
    if (vctl.enabled && !vctl.paused && inCall && !call.active) {
      if (!callBlocked(entry) && peerReady()) { over.btn = false; over.since = 0; over.mineLoud = 0; startCall(entry, rt); }
    } else if (call.active && !inCall && wa !== true) stopCall("ended"); // WhatsApp 说还在打：换麦克风那一下，不算挂断
    else if (call.active && callOver()) {
      Object.assign(over, { blocked: true, at: Date.now(), sub: entry && entry.sub, since: 0 });
      stopCall("ended");
    } else if (call.active) {
      const now = Date.now();
      // 换了麦克风（插上耳机、在 WhatsApp 里选了别的）：跟着换
      if (entry && entry !== call.entry) {
        const same = devOf(entry.real) === devOf(call.entry.real);
        call.entry = entry;
        if (call.mine && (!same || !live(call.mine.input))) call.mine.setInput(entry.real);
      } else if (entry && call.mine && !live(call.mine.input)) call.mine.setInput(entry.real);
      if (!call.remote && rt) { call.remote = rt; startLines(); }
      // 客户那一路选错了（一直没声音，而另一路有声音）：换过去
      const cur = meters.get(call.remote);
      const curQuiet = !live(call.remote) || !cur || now - cur.lastLoud > 6000;
      if (curQuiet && rt && rt !== call.remote && now - call.lastSwitch > 8000) {
        const m = meters.get(rt);
        if (!live(call.remote) || (m && now - m.lastLoud < 3000)) {
          call.lastSwitch = now;
          call.remote = rt;
          if (call.cust) call.cust.setInput(rt); // 只换来源，不断开重连
          else startLines();
        }
      }
      for (const l of [call.mine, call.cust]) if (l) { wake(l.ctx); wake(l.inCtx); }
      applyOrigVolume();
    }
    routeAll();
  }

  // 排查用（测试脚本读）
  window.__watDiag = () => ({
    ...diag, subs: [...subs].map((e) => ({ real: e.real.label, realLive: live(e.real), subLive: live(e.sub), sent: e.sent, on: e.on === e.pass ? "原声" : e.on ? "译音" : "静音", enabled: e.sub.enabled })),
    remote: candidates().map((c) => ({ src: c.src, cur: c.t === call.remote, level: (meters.get(c.t) || {}).level })),
    call: { active: call.active, mine: call.mine && lineDiag(call.mine), cust: call.cust && lineDiag(call.cust) }, vctl: { ...vctl }
  });
  const lineDiag = (l) => ({ live: !!(l.conn && l.conn.live), planB: l.planB, okB: l.okB, n: l.n, said: l.said.length, jobs: l.jobs.length, outs: l.outs, fails: l.fails, why: l.why, rms: l.ear.rms, floor: l.ear.floor, lang: l.lang });

  setInterval(tick, 1000);
})();
