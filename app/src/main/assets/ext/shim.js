// 手机 App 里代替浏览器扩展接口（chrome.storage / chrome.runtime）的小桥：
// 网页里的翻译代码通过它找 App 的原生部分要翻译结果；阿里云 Key 只在 App 里，不进网页。
(function () {
  if (window.__watShim) return;
  var N = window.WatNative;
  if (!N) return;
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
