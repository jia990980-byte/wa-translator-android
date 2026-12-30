// WhatsApp 的新消息提醒改由主程序弹出（带中文翻译）
module.exports = (ipcRenderer, contextBridge) => {
  contextBridge.exposeInMainWorld('__watDesk', {
    notify: (id, title, body) => ipcRenderer.send('notify', Number(id), String(title).slice(0, 200), String(body).slice(0, 2000)),
    cancel: (id) => ipcRenderer.send('notify-cancel', Number(id)),
    onClick: (cb) => { ipcRenderer.on('notif-click', (_, id) => cb(id)); }
  });

  contextBridge.executeInMainWorld({
    func: function watNotifyHook() {
      const desk = window.__watDesk;
      if (!desk || window.__watNotify) return;
      window.__watNotify = true;
      let seq = 0;
      const live = new Map();
      function N(title, opts) {
        opts = opts || {};
        const id = ++seq;
        this.title = String(title || '');
        this.body = String(opts.body || '');
        this.tag = String(opts.tag || '');
        this.data = opts.data;
        this.onclick = null; this.onshow = null; this.onclose = null; this.onerror = null;
        this.__id = id;
        live.set(id, this);
        if (live.size > 60) live.delete(live.keys().next().value);
        desk.notify(id, this.title, this.body);
        setTimeout(() => { if (typeof this.onshow === 'function') this.onshow({ target: this }); }, 0);
      }
      N.prototype.close = function () { desk.cancel(this.__id); live.delete(this.__id); };
      N.prototype.addEventListener = function (t, f) { if (t === 'click') this.onclick = f; else if (t === 'show') this.onshow = f; else if (t === 'close') this.onclose = f; };
      N.prototype.removeEventListener = function () {};
      Object.defineProperty(N, 'permission', { get: () => 'granted' });
      N.maxActions = 0;
      N.requestPermission = (cb) => { if (cb) cb('granted'); return Promise.resolve('granted'); };
      window.Notification = N;
      desk.onClick((id) => {
        const x = live.get(id);
        if (x && typeof x.onclick === 'function') x.onclick({ target: x, currentTarget: x, preventDefault() {} });
      });
    }
  });
};
