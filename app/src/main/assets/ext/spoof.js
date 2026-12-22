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
  // 安卓内嵌浏览器没有「通知」接口：补一个，WhatsApp 发的新消息通知转给手机通知栏（App 会翻成中文）
  if (typeof window.Notification === "undefined") {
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
      if (!x) return;
      try { window.focus(); } catch (e) {}
      if (typeof x.onclick === "function") { try { x.onclick({ target: x, currentTarget: x, preventDefault: function () {} }); } catch (e) {} }
    };
  }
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
