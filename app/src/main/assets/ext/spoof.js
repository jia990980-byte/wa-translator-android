// 手机 App 专用：让 WhatsApp 网页版把这里当成电脑上的 Chrome（手机标识会让它关掉通话等功能）
(function () {
  if (window.__watSpoof) return;
  window.__watSpoof = true;
  var VER = "142";
  var brands = [
    { brand: "Google Chrome", version: VER },
    { brand: "Chromium", version: VER },
    { brand: "Not_A Brand", version: "24" }
  ];
  var uad = {
    brands: brands,
    mobile: false,
    platform: "Windows",
    getHighEntropyValues: function (hints) {
      return Promise.resolve({
        brands: brands, mobile: false, platform: "Windows", platformVersion: "15.0.0",
        architecture: "x86", bitness: "64", model: "", uaFullVersion: VER + ".0.0.0",
        fullVersionList: brands.map(function (b) { return { brand: b.brand, version: b.version + ".0.0.0" }; }),
        wow64: false, formFactors: ["Desktop"]
      });
    },
    toJSON: function () { return { brands: brands, mobile: false, platform: "Windows" }; }
  };
  function def(obj, key, val) {
    try { Object.defineProperty(obj, key, { get: function () { return val; }, configurable: true }); } catch (e) {}
  }
  def(Navigator.prototype, "userAgentData", uad);
  def(Navigator.prototype, "platform", "Win32");
  def(Navigator.prototype, "vendor", "Google Inc.");
  def(Navigator.prototype, "maxTouchPoints", 0);
  // ---------- App 退到后台 ----------
  // 网页内核一旦认为自己“看不见了”，约 5 分钟后会把整页冻住、收不到消息。所以 App 让内核一直当作看得见，
  // 这里再单独告诉 WhatsApp「现在没人在看」：后台收到的消息不会标成已读，你也不会一直显示在线
  if (window.WatNative) {
    var away = false;
    try { away = !!window.WatNative.appHidden(); } catch (e) {}
    var proto = Document.prototype;
    var fake = function (key, val) {
      var real = Object.getOwnPropertyDescriptor(proto, key);
      if (!real) return;
      try { Object.defineProperty(proto, key, { get: function () { return away ? val : real.get.call(this); }, configurable: true, enumerable: true }); } catch (e) {}
    };
    fake("visibilityState", "hidden"); fake("webkitVisibilityState", "hidden");
    fake("hidden", true); fake("webkitHidden", true);
    var hasFocus = proto.hasFocus;
    proto.hasFocus = function () { return away ? false : hasFocus.call(this); };
    window.__watHidden = function (h) {
      h = !!h && !window.__watLinking; // 正在关联时人要切到 WhatsApp 里等，这几分钟别让网页以为没人在看
      if (h === away) return;
      away = h;
      document.dispatchEvent(new Event("visibilitychange"));
      window.dispatchEvent(new Event(h ? "blur" : "focus"));
    };
  }
  // 安卓内嵌浏览器没有「通知」接口：补一个，WhatsApp 发的新消息通知转给手机通知栏（App 会翻成中文）
  if (window.WatNative || typeof window.Notification === "undefined") {
    var seq = 0, live = {};
    var nat = function () { try { return window.WatNative || null; } catch (e) { return null; } };
    var on = function () { var n = nat(); try { return !!(n && n.notifyEnabled && n.notifyEnabled()); } catch (e) { return false; } };
    var N = function (title, opts) {
      opts = opts || {};
      var id = ++seq, self = this;
      this.title = String(title || "");
      this.body = String(opts.body || "");
      this.tag = String(opts.tag || "");
      this.data = opts.data;
      this.onclick = null; this.onshow = null; this.onclose = null; this.onerror = null;
      this.__id = id;
      live[id] = this;
      var keys = Object.keys(live);
      if (keys.length > 60) delete live[keys[0]];
      var n = nat();
      if (n && on()) { try { n.notify(id, this.title, this.body, this.tag); } catch (e) {} }
      setTimeout(function () { if (typeof self.onshow === "function") { try { self.onshow({ target: self }); } catch (e) {} } }, 0);
    };
    N.prototype.close = function () { var n = nat(); try { n && n.cancelNotif(this.__id); } catch (e) {} delete live[this.__id]; };
    N.prototype.addEventListener = function (t, f) { if (t === "click") this.onclick = f; else if (t === "show") this.onshow = f; else if (t === "close") this.onclose = f; };
    N.prototype.removeEventListener = function () {};
    Object.defineProperty(N, "permission", { get: function () { return on() ? "granted" : "default"; } });
    N.maxActions = 0;
    N.requestPermission = function (cb) { var p = N.permission; if (cb) cb(p); return Promise.resolve(p); };
    try { window.Notification = N; } catch (e) {}
    // 点了手机上的通知：交给 WhatsApp 网页自己的处理（打开那个聊天）
    window.__watNotifClick = function (id) {
      var x = live[id];
      if (!x || typeof x.onclick !== "function") return false;
      try { window.focus(); } catch (e) {}
      try { x.onclick({ target: x, currentTarget: x, preventDefault: function () {} }); } catch (e) { return false; }
      return true;
    };
  }
  // ---------- 新消息提醒 ----------
  // 光靠网页自己发通知不够（它在前台时不发，也可能没开通知开关），所以直接看它内部的聊天数据：
  // 某个聊天多了未读、消息又是刚到的，就交给手机提醒。只读网页里已有的数据，不发任何请求。
  var inside = false;
  function chats() {
    // 进到聊天以后才读。没登录、正在关联时就去要，会打乱 WhatsApp 自己的加载，关联可能卡住
    if (!inside) inside = !!document.getElementById("side");
    if (!inside) return null;
    try { return window.require("WAWebChatCollection").ChatCollection; } catch (e) { return null; } // 已登录
  }
  function chatName(c) {
    try { return String(c.formattedTitle || c.name || (c.contact && (c.contact.name || c.contact.pushname || c.contact.verifiedName)) || "WhatsApp"); } catch (e) { return "WhatsApp"; }
  }
  var KIND = { image: "[图片]", video: "[视频]", ptt: "[语音]", audio: "[语音]", document: "[文件]", sticker: "[贴纸]", location: "[位置]", vcard: "[名片]", multi_vcard: "[名片]", album: "[相册]" };
  function lastMsg(c) {
    try { var a = c.msgs.getModelsArray(); return a.length ? a[a.length - 1] : null; } catch (e) { return null; }
  }
  function msgText(c, m, t) {
    if (!m || (+m.t || 0) < t - 5) return "发来一条新消息";
    var text = "";
    if (m.type === "chat") text = String(m.body || "");
    else if (KIND[m.type]) text = KIND[m.type] + (m.caption ? " " + m.caption : "");
    if (!text) return "发来一条新消息";
    if (c.isGroup || /@g\.us$/.test(String(c.id && c.id._serialized))) {
      var who = "";
      try { var s = m.senderObj; who = (s && (s.name || s.pushname || s.formattedName)) || m.notifyName || ""; } catch (e) {}
      if (who) text = who + ": " + text;
    }
    return text.slice(0, 500);
  }
  var seen = null, told = {}, since = Date.now() / 1000;
  // 看一个聊天：多了未读、消息还没提醒过，就交给手机
  function consider(nv, c, first) {
    var id = "";
    try { id = String(c.id._serialized || c.id.toString()); } catch (e) { return; }
    var t = +c.t || 0, u = +c.unreadCount || 0, p = seen[id], now = Date.now() / 1000;
    seen[id] = { t: t, u: u };
    if (first) return;
    if (p && p.u > 0 && u === 0) { try { nv.chatRead(chatName(c)); } catch (e) {} return; }
    if (u <= 0 || (p && u <= p.u && t <= p.t)) return;
    // 手机把 App 暂停过的话，醒来时补提醒（6 小时内、还没看的）
    if (t <= (told[id] || 0) || t < since - 5 || now - t > 6 * 3600) return;
    if (/@(newsletter|broadcast)$/.test(id) || c.archive) return;
    var mute = +c.muteExpiration || (c.mute && +c.mute.expiration) || 0;
    if (mute === -1 || mute > now) return;
    var m = lastMsg(c);
    if (m && m.id && m.id.fromMe) return;
    told[id] = t;
    try { nv.newMessage(id, chatName(c), msgText(c, m, t)); } catch (e) {}
  }
  function scanNew() {
    var nv = window.WatNative;
    if (!nv || !nv.newMessage || typeof window.require !== "function") return;
    var cc = chats(), models = [];
    if (!cc) return;
    try { models = (cc.getModelsArray && cc.getModelsArray()) || cc._models || []; } catch (e) { return; }
    if (!models.length) return;
    var first = !seen;
    if (first) seen = {};
    for (var i = 0; i < models.length; i++) consider(nv, models[i], first);
    hook(cc);
  }
  // 聊天数据一变马上看（手机在后台时网页的定时器会被放慢，靠定时扫不及时）
  var hooked = null, pending = [], waiting = false;
  function flush() {
    waiting = false;
    var list = pending; pending = [];
    var nv = window.WatNative;
    if (!nv || !seen) return;
    for (var i = 0; i < list.length; i++) consider(nv, list[i], false);
  }
  function changed(c) {
    if (!seen || !c || !c.id) return;
    if (pending.indexOf(c) < 0) pending.push(c);
    if (waiting) return;
    waiting = true;
    setTimeout(flush, 250); // 等网页把这条消息的内容写完
  }
  function hook(cc) {
    if (hooked === cc || typeof cc.on !== "function") return;
    hooked = cc;
    try { cc.on("change:unreadCount change:t add", changed); } catch (e) {}
  }
  // 给 App 报个平安：网页还在跑、和 WhatsApp 连着没有（设置里的「后台检查」用）
  var beatAt = 0;
  function beat() {
    var nv = window.WatNative, now = Date.now();
    if (!nv || !nv.beat || now - beatAt < 10000) return;
    beatAt = now;
    var st = "";
    try { st = String(window.__watHas("WAWebSocketModel").Socket.state || ""); } catch (e) {}
    if (!st && window.__watOnLogin) st = "UNPAIRED"; // 登录页的轻量版读不到状态：停在登录页就是没登录
    nv.beat(st);
  }
  if (window.WatNative) setInterval(function () { try { scanNew(); } catch (e) {} try { beat(); } catch (e) {} }, 1500);
  // App 在后台被叫醒：没连着就马上重连，连着就看一眼有没有漏掉的消息
  window.__watPoke = function () {
    beatAt = 0;
    try { beat(); } catch (e) {}
    try { var s = window.__watHas("WAWebSocketModel").Socket; if (/^(TIMEOUT|OPENING)$/.test(String(s.state)) && document.getElementById("side")) { window.dispatchEvent(new Event("online")); if (s.poke) s.poke(); } } catch (e) {}
    try { scanNew(); } catch (e) {}
  };
  // 点提醒打开那个聊天：先点聊天列表里那一行（和你手点一样），列表里没有再调网页内部接口
  window.__watOpenChat = function (id, title) {
    var spans = document.querySelectorAll("#pane-side span[title]");
    for (var i = 0; i < spans.length; i++) {
      if (spans[i].getAttribute("title") !== title) continue;
      ["mousedown", "mouseup", "click"].forEach(function (type) { spans[i].dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0 })); });
      return true;
    }
    try {
      var chat = chats().get(id), Cmd = window.require("WAWebCmd").Cmd; // 已登录
      if (chat) { (Cmd.openChatBottom || Cmd.openChatAt).call(Cmd, { chat: chat }); return true; }
    } catch (e) {}
    return false;
  };
  window.__watNotifOpen = function (webId, chatId, title) {
    if (webId && window.__watNotifClick && window.__watNotifClick(webId)) return;
    window.__watOpenChat(chatId, title);
  };
  // WhatsApp 网页版打电话要求「跨域隔离」。安卓内嵌浏览器里多线程内存（SharedArrayBuffer）其实能用、
  // 只是这个标记是 false：能用时就把标记报成 true，让通话按钮可用
  try {
    if (typeof SharedArrayBuffer === "function" && !window.crossOriginIsolated) {
      Object.defineProperty(window, "crossOriginIsolated", { get: function () { return true; }, configurable: true });
    }
  } catch (e) {}
  // 屏幕共享接口（通话界面会检查它在不在）
  try {
    if (navigator.mediaDevices && !navigator.mediaDevices.getDisplayMedia) {
      MediaDevices.prototype.getDisplayMedia = function () { return Promise.reject(new DOMException("not supported", "NotAllowedError")); };
    }
  } catch (e) {}
})();
