// 主窗口：最上面一排标签，每个标签是一个 WhatsApp 账号。
// 每个账号的登录分开放（各用各的 partition），互相看不到；账号密码由用户在网页里自己填，软件不读取
'use strict';
const path = require('path');
const { BrowserWindow, WebContentsView, Menu, ipcMain, session, shell, dialog, nativeTheme, screen } = require('electron');

const TOP = 42, MAX = 8;
const host = (url) => { try { const u = new URL(url); return u.protocol === 'https:' ? u.hostname : ''; } catch (_) { return ''; } };
const TYPES = {
  wa: { name: 'WhatsApp', part: 'persist:whatsapp', home: 'https://web.whatsapp.com/', inside: (u) => host(u) === 'web.whatsapp.com' }
};
const START = [{ id: 'wa1', type: 'wa', name: 'WhatsApp 1', used: true }, { id: 'wa2', type: 'wa', name: 'WhatsApp 2' }];
const BASE = new Set(['wa1']); // 第一个用原来的位置：以前登录过的不用重新登录
const partOf = (t) => TYPES[t.type].part + (BASE.has(t.id) ? '' : '-' + t.id);

module.exports = ({ store, icon, ua, hidden, kinds, waPreload, contextMenu, version, setProxy, proxyOn, openSettings, onHide, onClosed, onRemove }) => {
  let win = null, tabs = [], active = 'wa1', lastWa = 'wa1', full = false, seq = 0, asking = false;
  const saved = store.get('tabs', null);
  tabs = (Array.isArray(saved) && saved.length ? saved : START).filter((t) => t && TYPES[t.type] && /^[a-z0-9]{2,24}$/.test(t.id)).slice(0, MAX).map((t) => ({ id: t.id, type: t.type, name: String(t.name || TYPES[t.type].name).slice(0, 20), used: !!t.used, n: 0, view: null, error: '' }));
  if (!tabs.some((t) => t.id === 'wa1')) tabs.unshift({ ...START[0], n: 0, view: null, error: '' });

  const alive = () => !!win && !win.isDestroyed();
  const by = (id) => tabs.find((t) => t.id === id);
  const live = (t) => !!(t && t.view && !t.view.webContents.isDestroyed());
  const byWc = (wc) => tabs.find((t) => live(t) && t.view.webContents === wc);
  const now = () => by(active) || tabs[0];
  const save = () => store.set({ tabs: tabs.map(({ id, type, name, used }) => ({ id, type, name, used })) });
  const out = (url) => { if (/^(https?|mailto|tel):/i.test(url)) shell.openExternal(url); };
  const bar = (n, v) => { if (alive()) win.webContents.send(n, v); };

  function push() {
    if (!alive()) return;
    const t = now();
    bar('tabs', { list: tabs.map((x) => ({ id: x.id, type: x.type, name: x.name, n: x.id === active && win.isFocused() ? 0 : x.n })), active, error: t.error });
    const n = tabs.reduce((s, x) => s + x.n, 0);
    win.setTitle(n ? `(${n}) WA翻译助手` : 'WA翻译助手');
  }
  function layout() {
    if (!alive()) return;
    const [w, h] = win.getContentSize(), t = now(), y = full ? 0 : TOP;
    for (const x of tabs) {
      if (!live(x)) continue;
      const on = x === t && !x.error;
      if (on) x.view.setBounds({ x: 0, y, width: w, height: Math.max(0, h - y) });
      x.view.setVisible(on);
    }
  }
  const focusPage = () => { const t = now(); if (live(t) && !t.error) t.view.webContents.focus(); };

  // ---------- 账号 ----------
  const owner = new Map(); // 网页（连同它弹出来的小窗口）是哪个号的
  const ready = new Set();
  function setup(t) {
    const p = partOf(t), T = TYPES[t.type], s = session.fromPartition(p);
    if (ready.has(p)) return s;
    ready.add(p);
    s.setUserAgent(ua, 'zh-CN,zh,en');
    const ok = new Set(['media', 'notifications', 'clipboard-read', 'clipboard-sanitized-write', 'fullscreen', 'speaker-selection', 'persistent-storage', 'mediaKeySystem']);
    s.setPermissionRequestHandler((wc, perm, cb, d) => cb(ok.has(perm) && T.inside(d.requestingUrl || wc.getURL())));
    s.setPermissionCheckHandler((wc, perm, origin) => ok.has(perm) && T.inside(origin || ''));
    return s;
  }
  const prefs = (t) => ({
    preload: waPreload,
    contextIsolation: true, sandbox: false, nodeIntegration: false, nodeIntegrationInSubFrames: true,
    partition: partOf(t), backgroundThrottling: false, spellcheck: false
  });
  function wire(t, wc) {
    const T = TYPES[t.type], id = wc.id;
    kinds.set(id, 'wa');
    owner.set(id, t.id);
    wc.once('destroyed', () => { kinds.delete(id); owner.delete(id); });
    contextMenu(wc);
    wc.setWindowOpenHandler(({ url }) => {
      if (url === '' || url === 'about:blank' || T.inside(url)) return { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true, icon, webPreferences: prefs(t) } };
      out(url);
      return { action: 'deny' };
    });
    wc.on('did-create-window', (w) => wire(t, w.webContents));
    wc.on('will-navigate', (e, url) => { if (!T.inside(url)) { e.preventDefault(); out(url); } });
  }
  function load(t) { t.error = ''; layout(); push(); t.view.webContents.loadURL(TYPES[t.type].home, { userAgent: ua }).catch(() => {}); }
  async function start(t) {
    if (t.view || !alive()) return;
    const s = setup(t);
    t.view = new WebContentsView({ webPreferences: prefs(t) });
    t.view.setBackgroundColor('#f2f3f6');
    const wc = t.view.webContents;
    wire(t, wc);
    win.contentView.addChildView(t.view);
    layout();
    wc.on('enter-html-full-screen', () => { full = true; layout(); });
    wc.on('leave-html-full-screen', () => { full = false; layout(); });
    wc.on('page-title-updated', (_, title) => {
      const m = title.match(/^\((\d+)\+?\)/), n = m ? Number(m[1]) : 0;
      if (t.n !== n) { t.n = n; push(); }
    });
    wc.on('dom-ready', () => { if (t === now() && win && win.isFocused() && !win.webContents.isFocused()) focusPage(); });
    if (t === now() && win.isFocused()) focusPage();
    wc.on('did-fail-load', (_, code, desc, url, isMain) => {
      if (!isMain || code === -3 || hidden) return;
      t.error = `打不开 ${t.name}：` + (proxyOn() ? '静态 IP 可能连不上，到「设置 → 静态 IP」里测试一下。' : '请检查网络或 VPN。') + '（' + desc + '）';
      layout();
      push();
    });
    try { await setProxy(s); } catch (e) { t.error = '静态 IP 没有准备好：' + e.message; layout(); return push(); } // 不走静态 IP 就不打开
    if (live(t)) load(t);
  }
  function go(id) {
    const t = by(id);
    if (!t || !alive()) return;
    active = id;
    lastWa = id;
    if (!t.used) { t.used = true; save(); }
    start(t);
    layout();
    push();
    focusPage();
  }
  function show(id) {
    if (!alive()) return;
    if (id && id !== active) go(id);
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
    focusPage();
  }
  function add(type) {
    if (tabs.length >= MAX) return dialog.showMessageBox(win, { type: 'info', message: '最多放 ' + MAX + ' 个', detail: '开太多电脑会很慢。先删掉一个不用的再加。', buttons: ['好'] });
    const T = TYPES[type], names = new Set(tabs.map((t) => t.name));
    let k = 1;
    while (names.has(T.name + ' ' + k)) k++;
    const id = type + Date.now().toString(36) + (++seq);
    tabs.push({ id, type, name: T.name + ' ' + k, used: true, n: 0, view: null, error: '' });
    save();
    go(id);
  }
  async function remove(t) {
    if (t.id === 'wa1' || asking) return;
    asking = true;
    const r = await dialog.showMessageBox(win, { type: 'question', message: '删掉「' + t.name + '」？', detail: '会在这台电脑上退出这个号，它的客户资料、跟进、总结、快捷回复也会一起删掉，找不回来。想留着就先点「不删」，到「设置」里备份客户资料。手机上的聊天和别的号不受影响。', buttons: ['删掉', '不删'], defaultId: 1, cancelId: 1 });
    asking = false;
    if (r.response !== 0 || !by(t.id)) return;
    tabs = tabs.filter((x) => x !== t);
    save();
    if (live(t)) { win.contentView.removeChildView(t.view); t.view.webContents.close(); }
    if (lastWa === t.id) lastWa = 'wa1';
    if (active === t.id) go('wa1'); else push();
    if (t.used) session.fromPartition(partOf(t)).clearStorageData().catch(() => {});
    onRemove(t.id);
  }

  // ---------- 窗口 ----------
  const overlay = () => ({ color: nativeTheme.shouldUseDarkColors ? '#1b1e24' : '#ffffff', symbolColor: nativeTheme.shouldUseDarkColors ? '#e9ebf0' : '#14161a', height: TOP - 1 });
  function create() {
    win = new BrowserWindow({ width: 1320, height: 860, minWidth: 820, minHeight: 560, icon, title: 'WA翻译助手', show: !hidden, backgroundColor: '#f2f3f6',
      titleBarStyle: 'hidden', titleBarOverlay: overlay(),
      webPreferences: { preload: path.join(__dirname, 'preload-tabs.js'), contextIsolation: false, sandbox: false, nodeIntegration: false } });
    win.setMenuBarVisibility(false);
    nativeTheme.on('updated', () => { if (alive()) try { win.setTitleBarOverlay(overlay()); } catch (_) {} });
    win.on('page-title-updated', (e) => e.preventDefault());
    for (const ev of ['resize', 'enter-full-screen', 'leave-full-screen', 'maximize', 'unmaximize', 'restore', 'show']) win.on(ev, layout);
    win.on('focus', () => {
      push();
      // 切回这个窗口时，光标回到聊天里；正在点最上面那排时不抢
      const c = screen.getCursorScreenPoint(), b = win.getContentBounds();
      if (c.x >= b.x && c.x < b.x + b.width && c.y >= b.y && c.y < b.y + TOP) return;
      focusPage();
    });
    win.on('blur', push);
    win.on('close', onHide);
    win.on('closed', () => { win = null; onClosed(); });
    win.loadFile(path.join(__dirname, 'tabs.html'));
    win.webContents.on('did-finish-load', push);
    start(by('wa1'));
    // 用过的账号自动打开，好收新消息。一个一个来，免得一下子太卡
    if (!hidden) tabs.filter((t) => t.used && t.id !== 'wa1').forEach((t, i) => setTimeout(() => { if (by(t.id)) start(t); }, 8000 * (i + 1)));
    return win;
  }

  // ---------- 最上面那排 ----------
  const fromBar = (e) => alive() && e.sender === win.webContents;
  ipcMain.on('tabs', (e, what, v, v2) => {
    if (!fromBar(e)) return;
    const t = now();
    if (what === 'go') go(v);
    else if (what === 'plus') add('wa');
    else if (what === 'menu') {
      const x = by(v);
      if (!x) return;
      Menu.buildFromTemplate([
        { label: '改名字', click: () => { win.webContents.focus(); bar('rename', x.id); } }, { label: '重新载入', click: () => { go(x.id); reload(); } },
        ...(x.id === 'wa1' ? [] : [{ type: 'separator' }, { label: '删掉这个账号', click: () => remove(x) }])
      ]).popup({ window: win });
    } else if (what === 'rename') { const x = by(v), n = String(v2 || '').trim().slice(0, 20); if (x && n) { x.name = n; save(); } push(); focusPage(); }
    else if (what === 'retry') { if (live(t)) load(t); }
    else if (what === 'settings') openSettings();
  });
  function reload() { const t = now(); if (live(t)) load(t); }

  return {
    create, show, go, reload,
    win: () => (alive() ? win : null),
    ids: () => tabs.map((t) => t.id),
    accOf: (wc) => owner.get(wc.id) || '',
    parts: () => tabs.map(partOf),
    // 现在用的（或最近用过的）那个 WhatsApp
    wa: () => { const t = by(lastWa); return live(t) ? t.view.webContents : live(by('wa1')) ? by('wa1').view.webContents : null; },
    showWa: () => show(by(lastWa) ? lastWa : 'wa1'),
    eachWa: (f) => tabs.forEach((t) => { if (live(t)) f(t.view.webContents); }),
    isWa: (wc) => { const t = byWc(wc); return !!t && t.type === 'wa'; },
    of: (wc) => { const t = byWc(wc); return t ? { id: t.id, name: t.name, type: t.type, more: tabs.filter((x) => x.used).length > 1 } : null; },
    looking: (wc) => { const t = byWc(wc); return !!t && t.id === active && alive() && win.isFocused(); },
    reloadAll: () => tabs.forEach((t) => { if (live(t)) load(t); }),
    view: (id) => { const t = by(id); return live(t) ? t.view : null; }
  };
};
