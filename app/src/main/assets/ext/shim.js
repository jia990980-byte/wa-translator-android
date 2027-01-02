// 手机 App 里代替浏览器扩展接口（chrome.storage / chrome.runtime）的小桥：
// 网页里的翻译代码通过它找 App 的原生部分要翻译结果；阿里云 Key 只在 App 里，不进网页。
(function () {
  if (window.__watShim) return;
  var N = window.WatNative;
  if (!N) return;

  // ---------- 省力：手指在滑的时候什么都不查；界面没变化也不查 ----------
  // 以前十几个定时器每秒反复量界面，滑动时也在量，手机上就一顿一顿的
  var gen = 0, fingerAt = 0, moved = false, scrollAt = 0;
  new MutationObserver(function () { gen++; }).observe(document.documentElement, { childList: true, subtree: true });
  document.addEventListener("touchstart", function () { fingerAt = Date.now(); moved = false; }, { capture: true, passive: true });
  document.addEventListener("touchmove", function () { moved = true; }, { capture: true, passive: true });
  ["touchend", "touchcancel"].forEach(function (t) { document.addEventListener(t, function () { if (moved) scrollAt = Date.now(); fingerAt = 0; moved = false; }, { capture: true, passive: true }); });
  document.addEventListener("scroll", function () { scrollAt = Date.now(); }, { capture: true, passive: true });
  function busy() { var t = Date.now(); return (moved && t - fingerAt < 8000) || t - scrollAt < 180; }
  window.__watBusy = busy;
  // 界面有变化、又没在滑，才跑一次；没变化时最多隔 rest 毫秒也跑一次（对时间、对状态）
  window.__watEvery = function (ms, fn, rest) {
    var seen = -1, last = 0;
    return setInterval(function () {
      if (busy()) return;
      var t = Date.now();
      if (seen === gen && t - last < (rest || 4000)) return;
      seen = gen; last = t;
      fn();
    }, ms);
  };

  var seq = 0;
  var cbs = {};
  var ports = {};
  var listeners = [];

  window.__watReply = function (id, json) {
    var cb = cbs[id];
    delete cbs[id];
    if (cb) { try { cb(JSON.parse(json)); } catch (e) {} }
  };
  window.__watPortMsg = function (pid, json) {
    var p = ports[pid];
    if (p) { try { p._emit(JSON.parse(json)); } catch (e) {} }
  };
  window.__watPortClosed = function (pid) {
    var p = ports[pid];
    if (p) { delete ports[pid]; p._closed(); }
  };
  // App 设置页改了设置时通知网页
  window.__watStorageChanged = function (json) {
    var ch = {};
    try { ch = JSON.parse(json); } catch (e) {}
    listeners.forEach(function (f) { try { f(ch, "local"); } catch (e) {} });
  };

  // 安卓内嵌网页不给写剪贴板（「复制」会没反应）：改走手机系统的剪贴板
  try {
    if (N.copy && navigator.clipboard) {
      navigator.clipboard.writeText = function (t) {
        try { N.copy(String(t)); return Promise.resolve(); } catch (e) { return Promise.reject(e); }
      };
    }
  } catch (e) {}

  function readAll() {
    try { return JSON.parse(N.storageGet()); } catch (e) { return {}; }
  }

  var storageLocal = {
    get: function (def, cb) {
      var all = readAll();
      var res = {};
      if (def == null) res = all;
      else if (typeof def === "string") { if (def in all) res[def] = all[def]; }
      else if (Array.isArray(def)) def.forEach(function (k) { if (k in all) res[k] = all[k]; });
      else { for (var k in def) res[k] = (k in all) ? all[k] : def[k]; }
      if (cb) setTimeout(function () { cb(res); }, 0);
      return Promise.resolve(res);
    },
    set: function (obj, cb) {
      try { N.storageSet(JSON.stringify(obj)); } catch (e) {}
      var ch = {};
      for (var k in obj) ch[k] = { newValue: obj[k] };
      setTimeout(function () {
        listeners.forEach(function (f) { try { f(ch, "local"); } catch (e) {} });
        if (cb) cb();
      }, 0);
      return Promise.resolve();
    }
  };

  var runtime = {
    lastError: undefined,
    getManifest: function () { return { version: N.version() }; },
    getURL: function () { return ""; },
    sendMessage: function (msg, cb) {
      var id = ++seq;
      return new Promise(function (resolve) {
        cbs[id] = function (r) { if (cb) cb(r); resolve(r); };
        N.send(id, JSON.stringify(msg));
      });
    },
    connect: function (info) {
      var pid = ++seq;
      var msgL = [], discL = [];
      var port = {
        name: info && info.name,
        postMessage: function (m) { N.portPost(pid, JSON.stringify(m)); },
        disconnect: function () { delete ports[pid]; N.portClose(pid); },
        onMessage: { addListener: function (f) { msgL.push(f); } },
        onDisconnect: { addListener: function (f) { discL.push(f); } },
        _emit: function (m) { msgL.forEach(function (f) { try { f(m); } catch (e) {} }); },
        _closed: function () { discL.forEach(function (f) { try { f(); } catch (e) {} }); }
      };
      ports[pid] = port;
      N.portOpen(pid, (info && info.name) || "");
      return port;
    }
  };

  // 只给翻译代码自己用（不改动 WhatsApp 页面的全局 chrome 对象）
  window.__watShim = { storage: { local: storageLocal, onChanged: { addListener: function (f) { listeners.push(f); } } }, runtime: runtime };
})();
