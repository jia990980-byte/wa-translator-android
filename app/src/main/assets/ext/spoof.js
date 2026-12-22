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
})();
