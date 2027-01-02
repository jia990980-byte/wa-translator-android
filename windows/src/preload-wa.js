// WhatsApp 窗口：页面钩子进网页自己的环境；翻译界面在隔离环境里运行（网页拿不到 Key，也调不到程序功能）
const { ipcRenderer, webFrame, contextBridge } = require('electron');
const fs = require('fs');
const path = require('path');

const here = location.hostname === 'web.whatsapp.com' || location.protocol === 'about:' || location.protocol === 'blob:';
if (here) {
  const top = window.top === window;
  const popup = top && !!window.opener; // WhatsApp 把通话单独弹出来的小窗口：只帮它管麦克风，不放翻译界面
  const chrome = require('./chrome-shim')(ipcRenderer, 'wa');

  contextBridge.exposeInMainWorld('__watDesk', {
    notify: (id, title, body) => ipcRenderer.send('notify', Number(id), String(title).slice(0, 200), String(body).slice(0, 2000)),
    cancel: (id) => ipcRenderer.send('notify-cancel', Number(id)),
    onClick: (cb) => { ipcRenderer.on('notif-click', (_, id) => cb(id)); }
  });

  // WhatsApp 的新消息提醒改由主程序弹出（带中文翻译）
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

  contextBridge.executeInMainWorld({ func: require('../gen/page-hook.js') });

  // 电脑版外壳（右边工具栏、输入框上方的翻译条）只在主页面里开。
  // 这些接口放在隔离环境里，WhatsApp 网页自己看不到、调不到
  if (top && !popup && location.hostname === 'web.whatsapp.com') {
    window.WatNative = {
      version: () => ipcRenderer.sendSync('app-version'),
      openSettings: () => ipcRenderer.send('open-settings'),
      openNotifySettings: () => ipcRenderer.send('open-settings'),
      openCalls: () => ipcRenderer.send('open-calls'),
      openDocs: () => ipcRenderer.send('open-docs'),
      net: {
        get: () => ipcRenderer.invoke('net-get'),
        test: () => ipcRenderer.invoke('net-test'),
        on: (f) => { ipcRenderer.on('net-state', (_, s) => f(s)); }
      },
      boot: {
        doctor: () => ipcRenderer.invoke('wa-doctor'),
        revive: () => ipcRenderer.invoke('wa-revive'),
        reset: () => ipcRenderer.invoke('wa-reset')
      },
      catalog: {
        list: () => ipcRenderer.invoke('cat-list'),
        thumb: (id) => ipcRenderer.invoke('cat-thumb', String(id)),
        read: (ids) => ipcRenderer.invoke('cat-read', ids.map(String)),
        pick: () => ipcRenderer.invoke('cat-pick')
      },
      saveBackup: (name, text) => ipcRenderer.send('save-backup', String(name), String(text))
    };
    window.__watShim = chrome;
    window.__watDeskShell = true;
    // 单证做好后放进当前聊天（只是放进预览框，发送还是自己点）
    // 点了跟进到期提醒：打开工作台
    ipcRenderer.on('open-work', () => { const b = document.querySelector('.wsh-rail [data-p="work"]'); if (b && !b.classList.contains('on')) b.click(); });
    // 设置窗口里点了「备份客户资料」
    ipcRenderer.on('open-backup', () => { if (window.__watBackup) window.__watBackup(); });
    ipcRenderer.on('attach', (_, f) => { if (window.__watAttach) window.__watAttach(f.name, f.mime, f.b64); });
  }

  // 翻译栏被网页里看不见的空白层盖住时，按钮会点不动：发现盖着的是空白层，就把翻译栏提到它上面。
  // 盖着的是菜单、按钮、文字这些看得见的东西时不动
  const LIVE = 'button, a, input, textarea, [contenteditable="true"], svg, img, canvas, video, [role="button"], [role="menu"], [role="menuitem"], [role="dialog"], [role="listbox"], [role="option"], [role="link"], [role="tooltip"]';
  const blankOver = (bar, hit) => {
    if (!hit || bar.contains(hit) || hit.contains(bar)) return false;
    // 只看盖上来的这一层：聊天区外面的大容器自己也带 role，不能算
    for (let n = hit; n && !n.contains(bar); n = n.parentElement) {
      if (n.matches(LIVE)) return false;
      const s = getComputedStyle(n);
      if (s.backgroundImage !== 'none' || !/^(transparent|rgba\(.*,\s*0\))$/.test(s.backgroundColor)) return false;
    }
    return ![...hit.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
  };
  const theBar = () => {
    const bar = document.querySelector('.wsh-compose');
    return !bar || bar.hidden || document.querySelector('.wsh-mask') ? null : bar;
  };
  const uncoverBar = () => {
    const bar = theBar();
    if (!bar) return;
    const covered = [...bar.querySelectorAll('button')].some((b) => {
      const r = b.getBoundingClientRect();
      return !!r.width && blankOver(bar, document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
    });
    if (covered) bar.style.zIndex = '2000';
  };
  // 提高层级也没用时（盖着的层在更外面），把点在空白层上的这一下转给下面的按钮
  const passClick = (e) => {
    const bar = e.isTrusted && theBar();
    if (!bar || !blankOver(bar, e.target)) return;
    const b = [...bar.querySelectorAll('button')].find((x) => {
      const r = x.getBoundingClientRect();
      return r.width && e.clientX >= r.left && e.clientX < r.right && e.clientY >= r.top && e.clientY < r.bottom;
    });
    if (!b) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.type === 'click') b.click();
  };

  const css = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8');
  const start = () => {
    if (popup) return;
    try {
      webFrame.insertCSS(css('../gen/content.css'));
      if (window.WatNative) { webFrame.insertCSS(css('../gen/shell.css')); webFrame.insertCSS(css('desk.css')); }
      require('../gen/content.js')(chrome);
      if (window.WatNative) {
        setInterval(uncoverBar, 500);
        for (const t of ['mousedown', 'mouseup', 'click']) window.addEventListener(t, passClick, true);
      }
      document.documentElement.dataset.watContent = '1';
    } catch (e) {
      console.error('翻译脚本启动失败', e);
      if (top) ipcRenderer.send('wa-error', String((e && e.stack) || e));
    }
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
}
