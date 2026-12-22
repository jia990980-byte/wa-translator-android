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
  // 安卓内嵌浏览器没有「通知」接口，电脑 Chrome 有；补一个（不会真的弹通知）
  if (typeof window.Notification === "undefined") {
    var N = function () { this.close = function () {}; };
    N.permission = "default";
    N.requestPermission = function (cb) { if (cb) cb("default"); return Promise.resolve("default"); };
    try { window.Notification = N; } catch (e) {}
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
