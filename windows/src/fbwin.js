// Messenger：单独的窗口，打开 Facebook 公司主页的收件箱。账号密码由用户在网页里自己填，软件不读取
'use strict';
const path = require('path');
const { BrowserWindow, WebContentsView, ipcMain, session, shell, clipboard, dialog } = require('electron');

const BAR = 60;
const HOME = 'https://business.facebook.com/latest/inbox/all';
const PART = 'persist:facebook';
// Facebook 自己的网页留在窗口里；l.facebook.com 是客户发来的外部链接，用系统浏览器打开
function inside(url) {
  try {
    const u = new URL(url), h = u.hostname;
    return u.protocol === 'https:' && !/^lm?\.facebook\.com$/.test(h) && /(^|\.)(facebook\.com|meta\.com|messenger\.com)$/.test(h);
  } catch (_) { return false; }
}

module.exports = ({ icon, ua, hidden, kinds, showWa, version, contextMenu }) => {
  let win = null, view = null, ready = false;
  const alive = () => !!win && !win.isDestroyed();
  const out = (url) => { if (/^(https?|mailto|tel):/i.test(url)) shell.openExternal(url); };

  function setup() {
    if (ready) return;
    ready = true;
    const s = session.fromPartition(PART);
    s.setUserAgent(ua, 'zh-CN,zh,en');
    const ok = new Set(['notifications', 'media', 'clipboard-read', 'clipboard-sanitized-write', 'fullscreen', 'persistent-storage']);
    s.setPermissionRequestHandler((wc, p, cb, d) => cb(ok.has(p) && inside(d.requestingUrl || wc.getURL())));
    s.setPermissionCheckHandler((wc, p, origin) => ok.has(p) && inside(origin || ''));
  }
  function wire(wc) {
    contextMenu(wc);
    wc.setWindowOpenHandler(({ url }) => {
      if (url === '' || url === 'about:blank' || inside(url)) return { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true, icon, webPreferences: { partition: PART, preload: undefined, contextIsolation: true, sandbox: true, nodeIntegration: false } } };
      out(url);
      return { action: 'deny' };
    });
    wc.on('did-create-window', (w) => wire(w.webContents));
    wc.on('will-navigate', (e, url) => { if (!inside(url)) { e.preventDefault(); out(url); } });
  }
  const bar = (n, v) => { if (alive()) win.webContents.send(n, v); };
  const page = (a, v) => { if (alive()) view.webContents.send('fb-do', a, v); };
  function layout() {
    if (!alive()) return;
    const [w, h] = win.getContentSize();
    view.setBounds({ x: 0, y: BAR, width: w, height: Math.max(0, h - BAR) });
  }
  function load() { view.webContents.loadURL(HOME, { userAgent: ua }).catch(() => {}); }

  function open() {
    if (alive()) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); return win; }
    setup();
    win = new BrowserWindow({ width: 1320, height: 860, minWidth: 820, minHeight: 560, icon, title: 'Messenger', autoHideMenuBar: true, backgroundColor: '#f2f3f6', show: !hidden,
      webPreferences: { preload: path.join(__dirname, 'preload-fbbar.js'), contextIsolation: false, sandbox: false, nodeIntegration: false } });
    win.setMenuBarVisibility(false);
    win.on('page-title-updated', (e) => e.preventDefault());
    view = new WebContentsView({ webPreferences: { preload: path.join(__dirname, 'preload-fb.js'), contextIsolation: true, sandbox: false, nodeIntegration: false, partition: PART, spellcheck: false } });
    const wc = view.webContents, id = wc.id;
    kinds.set(id, 'fb');
    wire(wc);
    win.contentView.addChildView(view);
    layout();
    win.on('resize', layout);
    wc.on('did-start-navigation', (e) => { if (e.isMainFrame && !e.isSameDocument) { view.setVisible(true); bar('fb-nav', {}); } });
    wc.on('dom-ready', () => page('hello'));
    wc.on('did-fail-load', (_, code, desc, url, isMain) => {
      if (!isMain || code === -3) return;
      view.setVisible(false);
      bar('fb-nav', { error: '打不开 Facebook，看一下 VPN 或静态 IP，再点「收件箱」。（' + desc + '）' });
    });
    win.on('closed', () => { kinds.delete(id); if (!wc.isDestroyed()) wc.close(); win = null; view = null; });
    win.loadFile(path.join(__dirname, 'fb.html'));
    win.webContents.once('did-finish-load', load);
    return win;
  }

  const fromBar = (e) => alive() && e.sender === win.webContents;
  const fromPage = (e) => alive() && e.sender === view.webContents;
  ipcMain.on('fb-bar', (e, what, v) => {
    if (!fromBar(e)) return;
    if (what === 'wa') showWa();
    else if (what === 'inbox') load();
    else if (what === 'reload') view.webContents.reload();
    else if (['lang', 'cur', 'auto', 'diag'].includes(what)) page(what, v);
  });
  ipcMain.on('fb-state', (e, s) => { if (fromPage(e)) bar('fb-state', s); });
  ipcMain.on('fb-curs', (e, s) => { if (fromPage(e)) bar('fb-curs', s); });
  ipcMain.on('fb-enter', (e) => {
    if (!fromPage(e)) return;
    const wc = view.webContents;
    wc.focus();
    wc.sendInputEvent({ type: 'keyDown', keyCode: 'Enter' });
    wc.sendInputEvent({ type: 'char', keyCode: '\r' });
    wc.sendInputEvent({ type: 'keyUp', keyCode: 'Enter' });
  });
  ipcMain.on('fb-diag', async (e, text) => {
    if (!fromPage(e)) return;
    await clipboard.writeText('Messenger ' + version + '\n' + String(text).slice(0, 20000));
    dialog.showMessageBox(win, { type: 'info', message: '界面信息已复制', detail: '只有排版信息，没有聊天内容和客户名字。按 Ctrl+V 粘贴发给开发者。', buttons: ['好'] });
  });
  return { open, view: () => view };
};
module.exports.inside = inside;
module.exports.PART = PART;
