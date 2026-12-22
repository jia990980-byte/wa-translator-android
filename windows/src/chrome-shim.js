// 代替浏览器扩展接口（chrome.storage / chrome.runtime）：翻译代码原样运行，实际的事交给主程序
module.exports = function makeChrome(ipc, kind) {
  const changed = [], messages = [], connects = [];
  const ports = new Map();
  let seq = 0;

  function makePort(id, name) {
    const msgL = [], discL = [];
    const port = {
      name,
      postMessage: (m) => ipc.send('port-post', id, m),
      disconnect: () => { ports.delete(id); ipc.send('port-close', id); },
      onMessage: { addListener: (f) => msgL.push(f) },
      onDisconnect: { addListener: (f) => discL.push(f) },
      _msg: (m) => msgL.forEach((f) => { try { f(m); } catch (e) { console.error(e); } }),
      _closed: () => discL.forEach((f) => { try { f(); } catch (e) { console.error(e); } })
    };
    ports.set(id, port);
    return port;
  }
  ipc.on('port-msg', (_, id, m) => { const p = ports.get(id); if (p) p._msg(m); });
  ipc.on('port-closed', (_, id) => { const p = ports.get(id); if (p) { ports.delete(id); p._closed(); } });
  ipc.on('store-changed', (_, ch) => changed.forEach((f) => { try { f(ch, 'local'); } catch (e) { console.error(e); } }));

  const pick = (all, def) => {
    if (def == null) return all;
    const res = {};
    if (typeof def === 'string') { if (def in all) res[def] = all[def]; }
    else if (Array.isArray(def)) def.forEach((k) => { if (k in all) res[k] = all[k]; });
    else for (const k of Object.keys(def)) res[k] = k in all ? all[k] : def[k];
    return res;
  };
  const storage = {
    local: {
      get: (def, cb) => { const p = ipc.invoke('store-get').then((all) => pick(all, def)); if (cb) p.then(cb); return p; },
      set: (obj, cb) => { const p = ipc.invoke('store-set', obj); if (cb) p.then(() => cb()); return p; }
    },
    onChanged: { addListener: (f) => changed.push(f) }
  };

  // 在后台页里：消息就地分发；别的页面：交给主程序转给后台页
  function dispatch(msg) {
    return new Promise((resolve) => {
      let waiting = false, done = false;
      const send = (r) => { if (!done) { done = true; resolve(r); } };
      for (const f of messages) { if (f(msg, {}, send) === true) waiting = true; }
      if (!waiting && !done) resolve(undefined);
    });
  }

  const runtime = {
    lastError: undefined,
    getManifest: () => ({ version: ipc.sendSync('app-version') }),
    getURL: () => '',
    onMessage: { addListener: (f) => messages.push(f) },
    onConnect: { addListener: (f) => connects.push(f) },
    sendMessage: (msg, cb) => {
      const p = kind === 'bg' ? dispatch(msg) : ipc.invoke('msg', msg);
      if (cb) p.then(cb, () => cb(undefined));
      return p;
    },
    connect: (info) => {
      const id = kind + '-' + Date.now() + '-' + (++seq);
      const port = makePort(id, (info && info.name) || '');
      ipc.send('port-open', id, port.name);
      return port;
    },
    getContexts: async () => [{}]
  };

  if (kind === 'bg') {
    ipc.on('msg', async (_, id, msg) => ipc.send('msg-reply', id, await dispatch(msg)));
    ipc.on('port-open', (_, id, name) => { const port = makePort(id, name); connects.forEach((f) => f(port)); });
  }

  return {
    storage,
    runtime,
    offscreen: { createDocument: async () => {} },
    declarativeNetRequest: {
      getSessionRules: () => ipc.invoke('dnr-get'),
      updateSessionRules: (u) => ipc.invoke('dnr-set', u)
    },
    tabs: { create: () => ipc.send('open-calls') }
  };
};
