// WA翻译助手 · Windows 版主程序
'use strict';
const path = require('path');
const fs = require('fs');
const http = require('http');
const { app, BrowserWindow, WebContentsView, Menu, Tray, ipcMain, session, shell, Notification, dialog, nativeImage, screen } = require('electron');
const Store = require('./store');
const socks = require('./socks');

const SMOKE = process.env.WAT_SMOKE || ''; // 云端试跑：结果写到这个文件夹
if (SMOKE) app.setPath('userData', path.join(SMOKE, 'profile'));

const CHROME = process.versions.chrome.split('.')[0];
const UA = `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${CHROME}.0.0.0 Safari/537.36`;
app.userAgentFallback = UA;
app.setAppUserModelId('com.wat.translator.desktop');

const ICON = path.join(__dirname, '..', 'build', 'icon.png');
const WA_URL = 'https://web.whatsapp.com/';
const isWaUrl = (u) => { try { return new URL(u).origin === 'https://web.whatsapp.com'; } catch (_) { return false; } };

// 这些设置只能在设置页改，网页里的脚本改不了
const APP_ONLY = new Set(['aliKey', 'aliWorkspace', 'aliRegion', 'mtModel', 'callVoice', 'aliVoice', 'numberCheck', 'callLog', 'deepgramKey',
  'bgNotify', 'proxyOn', 'proxySocks', 'proxyHost', 'proxyPort', 'proxyUser', 'proxyPass']);
const HIDE_FROM_WA = ['deepgramKey', 'proxyHost', 'proxyPort', 'proxyUser', 'proxyPass'];

let store, tray, bgWin, waWin, waView, setWin, callsWin, bgReady;
const BAR = 48; // 顶栏高度
const DEEP = '#0c3d36';
const overlay = (height) => ({ titleBarStyle: 'hidden', titleBarOverlay: { color: DEEP, symbolColor: '#ffffff', height } });
let quitting = false;
const kinds = new Map(); // webContents id → 'bg' | 'wa' | 'ui'
const waErrors = [];

if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => showWa());

// ---------------- 设置存取 ----------------
function viewFor(kind, data) {
  if (kind !== 'wa') return data;
  const out = { ...data };
  if (out.aliKey) out.aliKey = '（已在设置里填写）';
  for (const k of HIDE_FROM_WA) delete out[k];
  return out;
}
function kindOf(e) { return kinds.get(e.sender.id) || 'wa'; }

ipcMain.handle('store-get', (e) => viewFor(kindOf(e), store.all()));
ipcMain.handle('store-set', (e, obj) => {
  if (kindOf(e) === 'wa') obj = Object.fromEntries(Object.entries(obj || {}).filter(([k]) => !APP_ONLY.has(k)));
  store.set(obj);
});
ipcMain.on('app-version', (e) => { e.returnValue = app.getVersion(); });

// 把改动告诉所有页面
function broadcast(changes) {
  for (const wc of require('electron').webContents.getAllWebContents()) {
    const kind = kinds.get(wc.id);
    if (!kind) continue;
    let ch = changes;
    if (kind === 'wa') {
      ch = {};
      for (const [k, v] of Object.entries(changes)) {
        if (HIDE_FROM_WA.includes(k)) continue;
        ch[k] = k === 'aliKey' ? { newValue: v.newValue ? '（已在设置里填写）' : '' } : v;
      }
    }
    if (Object.keys(ch).length) wc.send('store-changed', ch);
  }
}

// ---------------- 页面 → 后台页 ----------------
let msgSeq = 0;
const pending = new Map();
async function askBg(msg) {
  await bgReady;
  return new Promise((resolve) => {
    const id = ++msgSeq;
    const timer = setTimeout(() => { pending.delete(id); resolve(undefined); }, 90000);
    pending.set(id, (r) => { clearTimeout(timer); resolve(r); });
    bgWin.webContents.send('msg', id, msg);
  });
}
ipcMain.handle('msg', (_, msg) => askBg(msg));
ipcMain.on('msg-reply', (_, id, r) => { const f = pending.get(id); if (f) { pending.delete(id); f(r); } });

// 长连接（通话同传用）：页面 ↔ 后台页
const ports = new Map(); // id → 发起页面的 frame
ipcMain.on('port-open', async (e, id, name) => {
  ports.set(id, e.senderFrame);
  await bgReady;
  bgWin.webContents.send('port-open', id, name);
});
ipcMain.on('port-post', async (e, id, m) => {
  if (bgWin && e.sender.id === bgWin.webContents.id) {
    const f = ports.get(id);
    try { if (f) f.send('port-msg', id, m); } catch (_) {}
  } else { await bgReady; bgWin.webContents.send('port-msg', id, m); }
});
ipcMain.on('port-close', (e, id) => {
  if (bgWin && e.sender.id === bgWin.webContents.id) {
    const f = ports.get(id);
    try { if (f) f.send('port-closed', id); } catch (_) {}
  } else if (bgWin) bgWin.webContents.send('port-closed', id);
  ports.delete(id);
});

// ---------------- 给阿里云的同传连接加上 Key（代替扩展的请求头规则） ----------------
let dnrRules = [];
ipcMain.handle('dnr-get', () => dnrRules);
ipcMain.handle('dnr-set', (_, u) => {
  dnrRules = dnrRules.filter((r) => !(u.removeRuleIds || []).includes(r.id)).concat(u.addRules || []);
});
function setupBgSession(s) {
  s.webRequest.onBeforeSendHeaders({ urls: ['https://*.aliyuncs.com/*', 'wss://*.aliyuncs.com/*', 'https://api.deepgram.com/*'] }, (details, callback) => {
    const headers = details.requestHeaders;
    delete headers.Origin;
    for (const rule of dnrRules) {
      const host = String(rule.condition.urlFilter || '').replace(/^\|\|/, '');
      if (details.url.startsWith('wss://') && details.url.includes('://' + host)) {
        for (const h of rule.action.requestHeaders || []) if (h.operation === 'set') headers[h.header] = h.value;
      }
    }
    callback({ requestHeaders: headers });
  });
}

// ---------------- 静态 IP（只影响 WhatsApp 这个窗口） ----------------
let proxySig = null;
function proxyConfig() {
  return {
    on: !!store.get('proxyOn', false),
    socks: store.get('proxySocks', true) !== false,
    host: String(store.get('proxyHost', '')).trim(),
    port: String(store.get('proxyPort', '')).trim(),
    user: String(store.get('proxyUser', '')).trim(),
    pass: String(store.get('proxyPass', ''))
  };
}
async function applyProxy() {
  const c = proxyConfig();
  const sig = JSON.stringify(c);
  if (sig === proxySig) return false;
  const first = proxySig === null;
  proxySig = sig;
  const s = session.fromPartition('persist:whatsapp');
  socks.stop();
  if (c.on && c.host && c.port) {
    // 开了代理就不直连：代理连不上时宁可打不开，也不露出本机 IP
    const rules = c.socks ? `http://127.0.0.1:${await socks.start(c)}` : `http://${c.host}:${c.port}`;
    await s.setProxy({ proxyRules: rules });
  } else await s.setProxy({ mode: 'system' });
  await s.closeAllConnections();
  return !first;
}
app.on('login', (event, wc, details, authInfo, callback) => {
  if (!authInfo.isProxy) return;
  const c = proxyConfig();
  event.preventDefault();
  if (c.socks) callback(socks.USER, socks.TOKEN);
  else callback(c.user, c.pass);
});
ipcMain.handle('proxy-test', async () => {
  const c = proxyConfig();
  if (!c.host || !c.port) return '❌ 请先填写代理地址和端口';
  try {
    if (c.socks) (await socks.open(c, 'web.whatsapp.com', 443)).destroy();
    else await new Promise((resolve, reject) => {
      const headers = c.user ? { 'Proxy-Authorization': 'Basic ' + Buffer.from(c.user + ':' + c.pass).toString('base64') } : {};
      const req = http.request({ host: c.host, port: Number(c.port), method: 'CONNECT', path: 'web.whatsapp.com:443', headers, timeout: 15000 });
      req.on('connect', (res, sock) => { sock.destroy(); res.statusCode === 200 ? resolve() : reject(new Error(res.statusCode === 407 ? '代理账号或密码不对' : '代理返回 ' + res.statusCode)); });
      req.on('timeout', () => req.destroy(new Error('连接超时')));
      req.on('error', reject);
      req.end();
    });
    return '✅ 代理可以用，已经连到 WhatsApp';
  } catch (e) { return '❌ ' + (e.message || e); }
});

// ---------------- 新消息提醒（翻成中文） ----------------
const notes = new Map();
ipcMain.on('notify', async (e, id, title, body) => {
  if (!store.get('bgNotify', true)) return;
  if (waWin && waWin.isFocused()) return;
  let zh = '';
  if (body && store.get('aliKey', '')) {
    const r = await Promise.race([askBg({ type: 'translate', text: body, target: store.get('incomingLang', 'zh-CN') }), new Promise((x) => setTimeout(x, 6000))]);
    if (r && r.ok && r.translated && r.translated !== body) zh = r.translated;
  }
  const n = new Notification({ title, body: zh ? zh + '\n' + body : body, icon: ICON });
  notes.set(id, n);
  const frame = e.senderFrame;
  n.on('click', () => { showWa(); try { frame.send('notif-click', id); } catch (_) {} });
  n.on('close', () => notes.delete(id));
  n.show();
});
ipcMain.on('notify-cancel', (_, id) => { const n = notes.get(id); if (n) { n.close(); notes.delete(id); } });
ipcMain.on('wa-error', (_, s) => waErrors.push(s));

// ---------------- 窗口 ----------------
function createBg() {
  bgWin = new BrowserWindow({
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload-bg.js'),
      contextIsolation: false, sandbox: false, nodeIntegration: false,
      webSecurity: false, // 只加载本程序自己的文件；这样才能直接访问阿里云
      partition: 'persist:bg', backgroundThrottling: false
    }
  });
  kinds.set(bgWin.webContents.id, 'bg');
  setupBgSession(bgWin.webContents.session);
  bgReady = new Promise((resolve) => bgWin.webContents.once('did-finish-load', resolve));
  bgWin.loadFile(path.join(__dirname, 'background.html'));
}

const waPrefs = () => ({
  preload: path.join(__dirname, 'preload-wa.js'),
  contextIsolation: true, sandbox: false, nodeIntegration: false, nodeIntegrationInSubFrames: true,
  partition: 'persist:whatsapp', backgroundThrottling: false, spellcheck: false
});

function contextMenu(wc) {
  wc.on('context-menu', (_, p) => {
    const items = [];
    if (p.isEditable) items.push({ label: '剪切', role: 'cut' }, { label: '复制', role: 'copy' }, { label: '粘贴', role: 'paste' }, { label: '全选', role: 'selectAll' });
    else if (p.selectionText) items.push({ label: '复制', role: 'copy' });
    if (p.mediaType === 'image') items.push({ label: '复制图片', click: () => wc.copyImageAt(p.x, p.y) });
    if (items.length) Menu.buildFromTemplate(items).popup();
  });
}

function wireWa(wc) {
  kinds.set(wc.id, 'wa');
  wc.once('destroyed', () => kinds.delete(wc.id));
  contextMenu(wc);
  // 通话可能开小窗口：WhatsApp 自己的放行，别的链接用系统浏览器打开
  wc.setWindowOpenHandler(({ url }) => {
    if (url === '' || url === 'about:blank' || isWaUrl(url)) return { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true, icon: ICON, webPreferences: waPrefs() } };
    if (/^(https?|mailto|tel):/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  wc.on('did-create-window', (win) => wireWa(win.webContents));
  wc.on('will-navigate', (e, url) => { if (!isWaUrl(url)) { e.preventDefault(); if (/^https?:/i.test(url)) shell.openExternal(url); } });
}

function setupWaSession() {
  const s = session.fromPartition('persist:whatsapp');
  s.setUserAgent(UA, 'zh-CN,zh,en');
  const ok = new Set(['media', 'notifications', 'clipboard-read', 'clipboard-sanitized-write', 'fullscreen', 'speaker-selection', 'persistent-storage', 'mediaKeySystem']);
  s.setPermissionRequestHandler((wc, permission, callback, details) => callback(ok.has(permission) && isWaUrl(details.requestingUrl || wc.getURL())));
  s.setPermissionCheckHandler((wc, permission, origin) => ok.has(permission) && /^https:\/\/web\.whatsapp\.com/.test(origin || ''));
}

const loadWa = () => { if (waView) waView.webContents.loadURL(WA_URL, { userAgent: UA }).catch(() => {}); };

// 主窗口：上面一条自己的顶栏（bar.html），下面是 WhatsApp
async function createWa() {
  waWin = new BrowserWindow({ width: 1280, height: 840, minWidth: 760, minHeight: 540, icon: ICON, title: 'WA翻译助手', show: !SMOKE, backgroundColor: DEEP, ...overlay(BAR), webPreferences: uiPrefs() });
  waWin.setMenuBarVisibility(false);
  kinds.set(waWin.webContents.id, 'ui');
  waWin.loadFile(path.join(__dirname, 'bar.html'));
  waView = new WebContentsView({ webPreferences: waPrefs() });
  waView.setBackgroundColor('#f2f6f5');
  waWin.contentView.addChildView(waView);
  const layout = () => {
    if (!waWin) return;
    const [width, height] = waWin.getContentSize();
    waView.setBounds({ x: 0, y: BAR, width, height: Math.max(0, height - BAR) });
  };
  for (const ev of ['resize', 'maximize', 'unmaximize', 'restore', 'show', 'enter-full-screen', 'leave-full-screen']) waWin.on(ev, layout);
  layout();
  waWin.on('focus', () => { if (waView) waView.webContents.focus(); });
  wireWa(waView.webContents);
  waWin.on('page-title-updated', (e) => e.preventDefault());
  waView.webContents.on('page-title-updated', (_, t) => { const m = t.match(/^\((\d+)\)/); if (waWin) waWin.setTitle(m ? `(${m[1]}) WA翻译助手` : 'WA翻译助手'); });
  waView.webContents.on('did-fail-load', (_, code, desc, url, isMain) => {
    if (!isMain || code === -3 || SMOKE) return;
    const why = proxyConfig().on ? '打不开 WhatsApp：代理可能连不上（到「设置 → 静态 IP」里测试一下）' : '打不开 WhatsApp：请检查网络或 VPN';
    dialog.showMessageBox(waWin, { type: 'warning', message: why, detail: desc, buttons: ['重试', '打开设置'] }).then((r) => { if (r.response === 1) openSettings(); else loadWa(); });
  });
  waWin.on('close', (e) => {
    if (quitting || !store.get('bgNotify', true)) return;
    e.preventDefault();
    waWin.hide();
    if (!store.get('trayTipShown', false)) {
      store.set({ trayTipShown: true });
      new Notification({ title: 'WA翻译助手还在运行', body: '关掉窗口后仍会提醒新消息。要彻底退出，右键点右下角的图标选「退出」。', icon: ICON }).show();
    }
  });
  waWin.on('closed', () => { waWin = null; waView = null; if (!quitting) app.quit(); });
  await applyProxy();
  loadWa();
}

function zoomWa(step) {
  if (!waView) return;
  const wc = waView.webContents;
  wc.setZoomLevel(step === 0 ? 0 : Math.max(-3, Math.min(4, wc.getZoomLevel() + step)));
}
const viewItems = () => [
  { label: '放大', accelerator: 'Ctrl+=', click: () => zoomWa(0.5) },
  { label: '缩小', accelerator: 'Ctrl+-', click: () => zoomWa(-0.5) },
  { label: '实际大小', accelerator: 'Ctrl+0', click: () => zoomWa(0) },
  { label: '全屏', accelerator: 'F11', click: () => { if (waWin) waWin.setFullScreen(!waWin.isFullScreen()); } }
];
ipcMain.on('open-settings', () => openSettings());
ipcMain.on('wa-reload', () => { loadWa(); if (waView) waView.webContents.focus(); });
// 不常用的收在「⋯」里
ipcMain.on('bar-more', () => Menu.buildFromTemplate([...viewItems(), { type: 'separator' }, { label: '退出', click: () => app.quit() }]).popup({ window: waWin }));

function showWa() {
  if (!waWin) return;
  if (waWin.isMinimized()) waWin.restore();
  waWin.show();
  waWin.focus();
  if (waView) waView.webContents.focus();
}

const uiPrefs = () => ({ preload: path.join(__dirname, 'preload-ui.js'), contextIsolation: false, sandbox: false, nodeIntegration: false });

function uiWindow(file, opts) {
  const h = Math.min(800, screen.getPrimaryDisplay().workAreaSize.height);
  const w = new BrowserWindow({ icon: ICON, autoHideMenuBar: true, backgroundColor: '#f2f6f5', show: !SMOKE, ...overlay(36), ...opts, height: h, webPreferences: uiPrefs() });
  w.setMenuBarVisibility(false);
  const id = w.webContents.id;
  kinds.set(id, 'ui');
  w.on('closed', () => kinds.delete(id));
  contextMenu(w.webContents);
  w.loadFile(file);
  return w;
}
function openSettings() {
  if (setWin) { setWin.show(); setWin.focus(); return; }
  setWin = uiWindow(path.join(__dirname, 'settings.html'), { width: 500, height: 800, title: '设置', parent: SMOKE ? undefined : waWin || undefined });
  setWin.on('closed', async () => {
    setWin = null;
    if (!quitting && await applyProxy() && waWin) loadWa();
  });
}
function openCalls() {
  if (callsWin) { callsWin.show(); callsWin.focus(); return; }
  callsWin = uiWindow(path.join(__dirname, '..', 'gen', 'calls.html'), { width: 500, height: 800, title: '通话记录' });
  callsWin.on('closed', () => { callsWin = null; });
}
ipcMain.on('open-calls', openCalls);
ipcMain.on('settings-done', () => { if (setWin) setWin.close(); showWa(); });
ipcMain.handle('app-info', () => ({ version: app.getVersion(), autoStart: app.getLoginItemSettings().openAtLogin, chrome: process.versions.chrome }));
ipcMain.handle('auto-start', (_, on) => { app.setLoginItemSettings({ openAtLogin: !!on }); });
ipcMain.handle('save-text', async (e, text) => {
  const d = new Date();
  const name = `通话记录 ${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}.txt`;
  const r = await dialog.showSaveDialog(BrowserWindow.fromWebContents(e.sender), { defaultPath: path.join(app.getPath('documents'), name), filters: [{ name: '文本', extensions: ['txt'] }] });
  if (!r.canceled && r.filePath) fs.writeFileSync(r.filePath, '\ufeff' + text.replace(/\n/g, '\r\n'));
});

function buildMenu() {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: '设置', click: openSettings, accelerator: 'Ctrl+,' },
    { label: '通话记录', click: openCalls },
    { label: '编辑', submenu: [{ label: '撤销', role: 'undo' }, { label: '重做', role: 'redo' }, { type: 'separator' }, { label: '剪切', role: 'cut' }, { label: '复制', role: 'copy' }, { label: '粘贴', role: 'paste' }, { label: '全选', role: 'selectAll' }] },
    { label: '查看', submenu: [{ label: '重新载入 WhatsApp', accelerator: 'Ctrl+R', click: loadWa }, ...viewItems()] },
    { label: '退出', click: () => app.quit() }
  ]));
}

function buildTray() {
  tray = new Tray(nativeImage.createFromPath(ICON).resize({ width: 16, height: 16 }));
  tray.setToolTip('WA翻译助手');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: '打开', click: showWa }, { label: '设置', click: openSettings }, { label: '通话记录', click: openCalls },
    { type: 'separator' }, { label: '退出', click: () => app.quit() }
  ]));
  tray.on('click', showWa);
}

app.on('before-quit', () => { quitting = true; });
app.on('window-all-closed', () => app.quit());

app.whenReady().then(async () => {
  store = new Store(path.join(app.getPath('userData'), 'data.json'));
  store.onChange(broadcast);
  buildMenu();
  setupWaSession();
  createBg();
  await createWa();
  if (SMOKE) return require('./smoke')({ dir: SMOKE, app, store, waWin, waView, bgWin, openSettings, openCalls, windows: () => ({ setWin, callsWin }), askBg, waErrors });
  buildTray();
  if (!store.get('aliKey', '') || !store.get('aliWorkspace', '')) openSettings();
});
