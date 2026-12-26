// 外贸单证：在软件里打开用户自己网站的后台。做好的 PI / 报价单下载下来后，可以直接放进当前客户的聊天。
// 账号密码由用户在网页里自己填，软件不读取。
'use strict';
const path = require('path');
const fs = require('fs');
const { BrowserWindow, WebContentsView, ipcMain, session, dialog, shell, app } = require('electron');

const BAR = 58;
const MAX = 30 * 1024 * 1024;
const MIME = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', txt: 'text/plain', csv: 'text/csv', zip: 'application/zip',
  doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };

// 只开 https；没写 http 前缀的自动补上
function normalize(input) {
  let u = String(input || '').trim();
  if (!u) return '';
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(u)) u = 'https://' + u;
  u = u.replace(/^http:\/\//i, 'https://');
  try {
    const x = new URL(u);
    return x.protocol === 'https:' && x.hostname.includes('.') ? x.href : '';
  } catch (_) { return ''; }
}

function uniqueFile(dir, raw) {
  const clean = String(raw || '').replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').replace(/^\.+/, '').slice(-120) || '单证.pdf';
  const ext = path.extname(clean), base = clean.slice(0, clean.length - ext.length);
  let file = path.join(dir, clean);
  for (let i = 2; fs.existsSync(file); i++) file = path.join(dir, `${base} (${i})${ext}`);
  return file;
}

module.exports = function makeDocs({ store, icon, hidden, sendToChat }) {
  let win = null, view = null, sessionReady = false, error = '';
  const folder = () => path.join(app.getPath('documents'), 'WA单证');
  const message = (opts) => (win && !win.isDestroyed() ? dialog.showMessageBox(win, opts) : dialog.showMessageBox(opts));

  async function saved(file) {
    const name = path.basename(file);
    const r = await message({ type: 'question', title: '单证已保存', message: name, detail: '已保存到「文档」里的「WA单证」文件夹。', buttons: ['发给当前客户', '打开文件夹', '先不发'], defaultId: 0, cancelId: 2, noLink: true });
    if (r.response === 1) return shell.showItemInFolder(file);
    if (r.response !== 0) return;
    if (fs.statSync(file).size > MAX) return message({ type: 'warning', message: '文件超过 30MB', detail: '请在聊天里点 ➕ → 文档，手动选这个文件。' });
    const mime = MIME[path.extname(name).slice(1).toLowerCase()] || 'application/octet-stream';
    sendToChat({ name, mime, b64: fs.readFileSync(file).toString('base64') });
  }

  function setupSession() {
    if (sessionReady) return;
    sessionReady = true;
    const s = session.fromPartition('persist:docs');
    const allow = new Set(['clipboard-read', 'clipboard-sanitized-write', 'fullscreen']);
    s.setPermissionRequestHandler((wc, permission, cb) => cb(allow.has(permission)));
    s.on('will-download', (e, item) => {
      fs.mkdirSync(folder(), { recursive: true });
      const file = uniqueFile(folder(), item.getFilename());
      item.setSavePath(file);
      item.once('done', (_, state) => {
        if (state === 'completed') saved(file).catch((err) => message({ type: 'warning', message: '没能处理这个文件', detail: String(err.message || err) }));
        else if (state !== 'cancelled') message({ type: 'warning', message: '下载失败', detail: path.basename(file) });
      });
    });
  }

  const prefs = () => ({ partition: 'persist:docs', contextIsolation: true, sandbox: true, nodeIntegration: false, plugins: true });

  function state() {
    if (!win || win.isDestroyed()) return;
    const wc = view.webContents;
    const url = store().get('docsUrl', '');
    view.setVisible(!!url && !error);
    win.webContents.send('docs-state', { url, now: wc.getURL(), canBack: wc.navigationHistory.canGoBack(), loading: wc.isLoading(), error });
  }

  function layout() {
    if (!win || win.isDestroyed()) return;
    const [w, h] = win.getContentSize();
    view.setBounds({ x: 0, y: BAR, width: w, height: Math.max(0, h - BAR) });
  }

  function load(url) {
    error = '';
    view.webContents.loadURL(url).catch(() => {});
    state();
  }

  function open() {
    if (win && !win.isDestroyed()) { win.show(); win.focus(); return win; }
    setupSession();
    error = '';
    win = new BrowserWindow({ width: 1180, height: 820, minWidth: 720, minHeight: 480, icon, title: '外贸单证', autoHideMenuBar: true, backgroundColor: '#f2f3f6', show: !hidden,
      webPreferences: { preload: path.join(__dirname, 'preload-docs.js'), contextIsolation: false, sandbox: false, nodeIntegration: false } });
    win.setMenuBarVisibility(false);
    view = new WebContentsView({ webPreferences: prefs() });
    view.setBackgroundColor('#ffffff');
    view.setVisible(false);
    win.contentView.addChildView(view);
    layout();
    win.on('resize', layout);
    const wc = view.webContents;
    wc.setWindowOpenHandler(({ url }) => {
      if (url === '' || url === 'about:blank' || /^(https|blob|data):/i.test(url)) return { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true, icon, webPreferences: prefs() } };
      if (/^(mailto|tel):/i.test(url)) shell.openExternal(url);
      return { action: 'deny' };
    });
    wc.on('will-navigate', (e, url) => {
      if (/^(https?|blob|data|about):/i.test(url)) return;
      e.preventDefault();
      if (/^(mailto|tel):/i.test(url)) shell.openExternal(url);
    });
    for (const name of ['did-start-loading', 'did-stop-loading', 'did-navigate', 'did-navigate-in-page']) wc.on(name, () => state());
    wc.on('did-fail-load', (_, code, desc, url, isMain) => {
      if (!isMain || code === -3) return;
      error = '打不开这个网址（' + desc + '）';
      state();
    });
    win.on('closed', () => { win = null; view = null; });
    win.loadFile(path.join(__dirname, 'docs.html'));
    win.webContents.once('did-finish-load', () => {
      const url = normalize(store().get('docsUrl', ''));
      if (url) load(url); else state();
    });
    return win;
  }

  // 只听单证窗口顶部那一栏的指令
  const mine = (e) => win && !win.isDestroyed() && e.sender === win.webContents;
  ipcMain.handle('docs-go', (e, input) => {
    if (!mine(e)) return false;
    const url = normalize(input);
    if (!url) return false;
    store().set({ docsUrl: url });
    load(url);
    return true;
  });
  ipcMain.on('docs-back', (e) => { if (mine(e) && view.webContents.navigationHistory.canGoBack()) view.webContents.navigationHistory.goBack(); });
  ipcMain.on('docs-reload', (e) => {
    if (!mine(e)) return;
    const url = normalize(store().get('docsUrl', ''));
    if (error && url) load(url); else view.webContents.reload();
  });
  ipcMain.on('docs-folder', (e) => {
    if (!mine(e)) return;
    fs.mkdirSync(folder(), { recursive: true });
    shell.openPath(folder());
  });

  return { open, view: () => view };
};
module.exports.normalize = normalize;
