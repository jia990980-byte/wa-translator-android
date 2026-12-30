// 主窗口：最上面一排标签，每个标签是一个账号（WhatsApp、Messenger、飞机）。
// 每个账号的登录分开放（各用各的 partition），互相看不到；账号密码由用户在网页里自己填，软件不读取
'use strict';
const path = require('path');
const { BrowserWindow, WebContentsView, Menu, ipcMain, session, shell, clipboard, dialog, nativeTheme, screen } = require('electron');

const TOP = 42, BAR = 52, MAX = 8;
const host = (url) => { try { const u = new URL(url); return u.protocol === 'https:' ? u.hostname : ''; } catch (_) { return ''; } };
const TYPES = {
  wa: { name: 'WhatsApp', part: 'persist:whatsapp', home: 'https://web.whatsapp.com/', inside: (u) => host(u) === 'web.whatsapp.com' },
  // l.facebook.com 是客户发来的外部链接，用系统浏览器打开
  fb: { name: 'Messenger', part: 'persist:facebook', home: 'https://business.facebook.com/latest/inbox/all', inside: (u) => !/^lm?\.facebook\.com$/.test(host(u)) && /(^|\.)(facebook\.com|meta\.com|messenger\.com)$/.test(host(u)) },
  tg: { name: '飞机', part: 'persist:telegram', home: 'https://web.telegram.org/k/', inside: (u) => host(u) === 'web.telegram.org' }
};
const START = [{ id: 'wa1', type: 'wa', name: 'WhatsApp 1', used: true }, { id: 'wa2', type: 'wa', name: 'WhatsApp 2' }, { id: 'fb1', type: 'fb', name: 'Messenger' }, { id: 'tg1', type: 'tg', name: '飞机' }];
const BASE = new Set(['wa1', 'fb1', 'tg1']); // 每种的第一个用原来的位置：以前登录过的不用重新登录
const partOf = (t) => TYPES[t.type].part + (BASE.has(t.id) ? '' : '-' + t.id);

module.exports = ({ store, icon, ua, hidden, kinds, waPreload, contextMenu, version, setProxy, proxyOn, openSettings, onHide, onClosed }) => {
  let win = null, tabs = [], active = 'wa1', lastWa = 'wa1', full = false, seq = 0, asking = false;
  const saved = store.get('tabs', null);
  tabs = (Array.isArray(saved) && saved.length ? saved : START).filter((t) => t && TYPES[t.type] && /^[a-z0-9]{2,24}$/.test(t.id)).slice(0, MAX).map((t) => ({ id: t.id, type: t.type, name: String(t.name || TYPES[t.type].name).slice(0, 20), used: !!t.used, n: 0, view: null, error: '', state: null }));
  if (!tabs.some((t) => t.id === 'wa1')) tabs.unshift({ ...START[0], n: 0, view: null, error: '', state: null });

  const alive = () => !!win && !win.isDestroyed();
  const by = (id) => tabs.find((t) => t.id === id);
  const live = (t) => !!(t && t.view && !t.view.webContents.isDestroyed());
  const byWc = (wc) => tabs.find((t) => live(t) && t.view.webContents === wc);
  const now = () => by(active) || tabs[0];
  const save = () => store.set({ tabs: tabs.map(({ id, type, name, used }) => ({ id, type, name, used })) });
  const out = (url) => { if (/^(https?|mailto|tel):/i.test(url)) shell.openExternal(url); };
  const bar = (n, v) => { if (alive()) win.webContents.send(n, v); };
  const page = (t, a, v) => { if (live(t)) t.view.webContents.send('fb-do', a, v); };

  function push() {
    if (!alive()) return;
    const t = now();
    bar('tabs', { list: tabs.map((x) => ({ id: x.id, type: x.type, name: x.name, n: x.id === active && win.isFocused() ? 0 : x.n })), active, error: t.error, type: t.type, state: t.state });
    const n = tabs.reduce((s, x) => s + x.n, 0);
    win.setTitle(n ? `(${n}) WA翻译助手` : 'WA翻译助手');
  }
  function layout() {
    if (!alive()) return;
    const [w, h] = win.getContentSize(), t = now(), y = full ? 0 : TOP + (t.type === 'wa' ? 0 : BAR);
    for (const x of tabs) {
      if (!live(x)) continue;
      const on = x === t && !x.error;
      if (on) x.view.setBounds({ x: 0, y, width: w, height: Math.max(0, h - y) });
      x.view.setVisible(on);
    }
  }
  const focusPage = () => { const t = now(); if (live(t) && !t.error) t.view.webContents.focus(); };

  // ---------- 账号 ----------
  const ready = new Set();
  function setup(t) {
    const p = partOf(t), T = TYPES[t.type], s = session.fromPartition(p);
    if (ready.has(p)) return s;
    ready.add(p);
    if (t.type === 'fb') watchLogin(t, s);
    s.setUserAgent(ua, 'zh-CN,zh,en');
    const ok = new Set(['media', 'notifications', 'clipboard-read', 'clipboard-sanitized-write', 'fullscreen', 'speaker-selection', 'persistent-storage', 'mediaKeySystem']);
    s.setPermissionRequestHandler((wc, perm, cb, d) => cb(ok.has(perm) && T.inside(d.requestingUrl || wc.getURL())));
    s.setPermissionCheckHandler((wc, perm, origin) => ok.has(perm) && T.inside(origin || ''));
    return s;
  }
  const prefs = (t) => ({
    preload: t.type === 'wa' ? waPreload : path.join(__dirname, 'preload-fb.js'),
    contextIsolation: true, sandbox: false, nodeIntegration: false, nodeIntegrationInSubFrames: t.type === 'wa',
    partition: partOf(t), backgroundThrottling: false, spellcheck: false
  });
  // WhatsApp 的通话小窗口要带翻译代码；别的网站弹出来的（比如登录窗口）不带
  const popPrefs = (t) => (t.type === 'wa' ? prefs(t) : { partition: partOf(t), preload: undefined, contextIsolation: true, sandbox: true, nodeIntegration: false });
  function wire(t, wc) {
    const T = TYPES[t.type], id = wc.id, pop = !t.view || wc !== t.view.webContents;
    // Facebook 登录时可能要用 Google 账号验证：这一步留在软件里，验证完才接得回来
    const stay = (u, w) => T.inside(u) || (t.type === 'fb' && w && /^accounts\.(google\.[a-z.]+|youtube\.com)$/.test(host(u)));
    if (t.type === 'wa' || wc === t.view.webContents) { kinds.set(id, t.type === 'wa' ? 'wa' : 'fb'); wc.once('destroyed', () => kinds.delete(id)); }
    const logging = () => pop || !/\/(inbox|messages)(\/|\?|$)/.test(wc.getURL().split('?')[0]); // 收件箱里客户发来的链接不算
    contextMenu(wc);
    wc.setWindowOpenHandler(({ url }) => {
      if (url === '' || url === 'about:blank' || stay(url, logging())) return { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true, icon, webPreferences: popPrefs(t) } };
      out(url);
      return { action: 'deny' };
    });
    wc.on('did-create-window', (w) => {
      wire(t, w.webContents);
      if (t.type !== 'fb') return;
      pops.add(w);
      w.on('closed', () => { pops.delete(w); setTimeout(() => signedIn(t), 1500); });
    });
    wc.on('will-navigate', (e, url) => { if (!stay(url, logging())) { e.preventDefault(); out(url); } });
  }
  // Facebook 在小窗口里登录：换到 Google 验证再回来，网页自己常常不知道已经登上了。
  // 软件看「有没有登录」这个标记（只看有没有，不看内容），登上了就打开收件箱、关掉小窗口
  const pops = new Set();
  const atInbox = (t) => /\/latest\/inbox/.test(t.view.webContents.getURL());
  async function signedIn(t) {
    if (!live(t) || atInbox(t)) return;
    const c = await session.fromPartition(partOf(t)).cookies.get({ domain: 'facebook.com', name: 'c_user' }).catch(() => []);
    if (!c.length || !live(t) || atInbox(t)) return;
    t.view.webContents.once('did-finish-load', () => { if (live(t) && atInbox(t)) for (const w of pops) if (!w.isDestroyed()) w.close(); });
    load(t);
  }
  function watchLogin(t, s) {
    let timer = 0;
    s.cookies.on('changed', (_, c, cause, removed) => {
      if (removed || c.name !== 'c_user' || !/(^|\.)facebook\.com$/.test(c.domain)) return;
      clearTimeout(timer);
      timer = setTimeout(() => signedIn(t), 3000);
    });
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
    let clear = 0;
    wc.on('page-title-updated', (_, title) => {
      const m = title.match(/\((\d+)\+?\)/) || (t.type === 'tg' && title.match(/^\D{0,12}(\d+)/));
      clearTimeout(clear);
      const set = (n) => { if (t.n !== n) { t.n = n; push(); } };
      // 飞机的标题会一闪一闪：数字没了先等几秒再算
      if (m) set(Number(m[1])); else if (t.type === 'tg') clear = setTimeout(() => set(0), 4000); else set(0);
    });
    wc.on('did-start-navigation', (e) => { if (e.isMainFrame && !e.isSameDocument) { t.state = null; push(); } });
    wc.on('dom-ready', () => { page(t, 'hello'); if (t === now() && win && win.isFocused() && !win.webContents.isFocused()) focusPage(); });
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
    if (t.type === 'wa') lastWa = id;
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
    while (names.has(T.name + ' ' + k) || (type !== 'wa' && k === 1 && names.has(T.name))) k++;
    // 这种的第一个被删掉过，就用回原来的位置
    const first = [...BASE].find((x) => x.startsWith(type)), id = by(first) ? type + Date.now().toString(36) + (++seq) : first;
    tabs.push({ id, type, name: type !== 'wa' && k === 1 ? T.name : T.name + ' ' + k, used: true, n: 0, view: null, error: '', state: null });
    save();
    go(id);
  }
  async function remove(t) {
    if (t.id === 'wa1' || asking) return;
    asking = true;
    const r = await dialog.showMessageBox(win, { type: 'question', message: '删掉「' + t.name + '」？', detail: '会在这台电脑上退出这个账号，以后要用得重新登录。手机上的聊天和你存的客户资料都还在。', buttons: ['删掉', '不删'], defaultId: 1, cancelId: 1 });
    asking = false;
    if (r.response !== 0 || !by(t.id)) return;
    tabs = tabs.filter((x) => x !== t);
    save();
    if (live(t)) { win.contentView.removeChildView(t.view); t.view.webContents.close(); }
    if (lastWa === t.id) lastWa = 'wa1';
    if (active === t.id) go('wa1'); else push();
    if (t.used) session.fromPartition(partOf(t)).clearStorageData().catch(() => {});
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
      if (c.x >= b.x && c.x < b.x + b.width && c.y >= b.y && c.y < b.y + TOP + BAR) return;
      focusPage();
    });
    win.on('blur', push);
    win.on('close', onHide);
    win.on('closed', () => { win = null; onClosed(); });
    win.loadFile(path.join(__dirname, 'tabs.html'));
    win.webContents.on('did-finish-load', push);
    start(by('wa1'));
    // 用过的账号自动打开，好收新消息。一个一个来，免得一下子太卡；Messenger 很占内存，点了才开
    if (!hidden) tabs.filter((t) => t.used && t.id !== 'wa1' && t.type !== 'fb').forEach((t, i) => setTimeout(() => { if (by(t.id)) start(t); }, 8000 * (i + 1)));
    return win;
  }

  // ---------- 最上面那排 ----------
  const fromBar = (e) => alive() && e.sender === win.webContents;
  ipcMain.on('tabs', (e, what, v, v2) => {
    if (!fromBar(e)) return;
    const t = now();
    if (what === 'go') go(v);
    else if (what === 'plus') Menu.buildFromTemplate([
      { label: '再加一个 WhatsApp', click: () => add('wa') }, { label: '加 Messenger（公司主页）', click: () => add('fb') }, { label: '加飞机 Telegram', click: () => add('tg') }
    ]).popup({ window: win, x: Math.round(v.x), y: Math.round(v.y) });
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
    else if (what === 'inbox') { if (live(t)) load(t); }
    else if (what === 'reload') reload();
    else if (['lang', 'cur', 'auto', 'diag'].includes(what)) { page(t, what, v); focusPage(); }
  });
  function reload() { const t = now(); if (live(t)) load(t); }

  // ---------- Messenger、飞机页面 ----------
  const web = (e) => { const t = byWc(e.sender); return t && t.type !== 'wa' ? t : null; };
  ipcMain.on('fb-state', (e, s) => { const t = web(e); if (t) { t.state = s; if (t === now()) push(); } });
  ipcMain.on('fb-curs', (e, s) => { if (web(e)) bar('fb-curs', s); });
  ipcMain.on('fb-enter', (e) => {
    const t = web(e);
    if (!t || t !== now()) return; // 已经切到别的账号了，不能替他按
    const wc = t.view.webContents;
    wc.focus();
    for (const x of [{ type: 'keyDown', keyCode: 'Enter' }, { type: 'char', keyCode: '\r' }, { type: 'keyUp', keyCode: 'Enter' }]) wc.sendInputEvent(x);
  });
  ipcMain.on('fb-diag', async (e, text) => {
    const t = web(e);
    if (!t) return;
    await clipboard.writeText(TYPES[t.type].name + ' ' + version + '\n' + String(text).slice(0, 20000));
    dialog.showMessageBox(win, { type: 'info', message: '界面信息已复制', detail: '只有排版信息，没有聊天内容和客户名字。按 Ctrl+V 粘贴发给开发者。', buttons: ['好'] });
  });

  return {
    create, show, go, reload,
    win: () => (alive() ? win : null),
    parts: () => tabs.map(partOf),
    // 现在用的（或最近用过的）那个 WhatsApp
    wa: () => { const t = by(lastWa); return live(t) ? t.view.webContents : live(by('wa1')) ? by('wa1').view.webContents : null; },
    showWa: () => show(by(lastWa) ? lastWa : 'wa1'),
    eachWa: (f) => tabs.forEach((t) => { if (t.type === 'wa' && live(t)) f(t.view.webContents); }),
    isWa: (wc) => { const t = byWc(wc); return !!t && t.type === 'wa'; },
    of: (wc) => { const t = byWc(wc); return t ? { id: t.id, name: t.name, type: t.type, more: tabs.filter((x) => x.used).length > 1 } : null; },
    looking: (wc) => { const t = byWc(wc); return !!t && t.id === active && alive() && win.isFocused(); },
    reloadAll: () => tabs.forEach((t) => { if (live(t)) load(t); }),
    diag: () => { const t = now(); if (t.type === 'wa') return false; page(t, 'diag'); return true; },
    view: (id) => { const t = by(id); return live(t) ? t.view : null; }
  };
};
