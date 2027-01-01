// WA翻译助手 · Windows 版主程序
'use strict';
const path = require('path');
const fs = require('fs');
const http = require('http');
const { app, BrowserWindow, Menu, Tray, ipcMain, session, shell, Notification, dialog, nativeImage, net, clipboard } = require('electron');
const Store = require('./store');
const socks = require('./socks');
const proxyCheck = require('./proxycheck');
const bank = require('./bankrate');
const makeDocs = require('./docs');
const makeCatalog = require('./catalog');
const makeNetWatch = require('./netwatch');
const makeDoctor = require('./doctor');

const SMOKE = process.env.WAT_SMOKE || ''; // 云端试跑：结果写到这个文件夹
if (SMOKE) app.setPath('userData', path.join(SMOKE, 'profile'));

const CHROME = process.versions.chrome.split('.')[0];
const UA = `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${CHROME}.0.0.0 Safari/537.36`;
app.userAgentFallback = UA;
app.commandLine.appendSwitch('lang', 'zh-CN'); // 系统是别的语言时，WhatsApp 页面也用中文
app.setAppUserModelId('com.wat.translator.desktop');

const ICON = path.join(__dirname, '..', 'build', 'icon.png');
const WA_URL = 'https://web.whatsapp.com/';
const isWaUrl = (u) => { try { return new URL(u).origin === 'https://web.whatsapp.com'; } catch (_) { return false; } };

// 这些设置只能在设置页改，网页里的脚本改不了
const APP_ONLY = new Set(['aliKey', 'aliWorkspace', 'aliRegion', 'mtModel', 'smartArabic', 'callVoice', 'aliVoice', 'numberCheck', 'callLog', 'deepgramKey',
  'bgNotify', 'proxyOn', 'proxySocks', 'proxyHost', 'proxyPort', 'proxyUser', 'proxyPass', 'docsUrl', 'catDir', 'netWatch', 'usage', 'dueRemind', 'dueRemindedDay', 'tabs', 'oneWa']);
const HIDE_FROM_WA = ['tabs', 'deepgramKey', 'catDir', 'proxyHost', 'proxyPort', 'proxyUser', 'proxyPass'];

let store, tray, bgWin, waWin, setWin, callsWin, bgReady, docs;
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
  for (const k of Object.keys(out)) if (k.includes('@')) delete out[k]; // 以前第二个 WhatsApp 的资料，只留着不显示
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
ipcMain.handle('msg', (_, msg) => (msg && msg.type === 'rates' ? rates() : msg && msg.type === 'rates-low' ? ratesLow() : askBg(msg)));

// ---------------- 汇率（报价换算用） ----------------
// 市场价来自 er-api；中国银行有牌价的货币，换成银行的现汇买入价（结汇价）
async function marketRates() {
  const old = store.get('ratesCache', null);
  if (old && Date.now() - old.got < 12 * 3600 * 1000) return old;
  try {
    const res = await net.fetch('https://open.er-api.com/v6/latest/CNY', { signal: AbortSignal.timeout(12000) });
    const j = await res.json();
    if (j.result !== 'success' || !j.rates) throw new Error('汇率返回不对');
    const c = { got: Date.now(), unix: j.time_last_update_unix, rates: j.rates };
    store.set({ ratesCache: c });
    return c;
  } catch (e) { return old; }
}
async function bankRates() {
  const old = store.get('bankCache', null);
  if (old && Date.now() - old.got < 30 * 60 * 1000) return old;
  try {
    const res = await net.fetch(bank.URL, { signal: AbortSignal.timeout(12000) });
    const r = res.ok ? bank.parse(await res.text()) : null;
    if (!r) throw new Error('银行牌价没读到');
    const c = Object.assign({ got: Date.now() }, r);
    store.set({ bankCache: c });
    return c;
  } catch (e) { return old && Date.now() - old.got < 3 * 86400000 ? old : null; }
}
async function rates() {
  const [m, b] = await Promise.all([marketRates(), bankRates()]);
  if (!m && !b) return { ok: false, error: '取不到汇率' };
  const r = bank.merge(m ? m.rates : {}, b);
  return { ok: true, rates: r.rates, unix: m ? m.unix : 0, bank: r.bank };
}

// 近 90 天最低价。上面的来源只给当天的价，历史用公开的 fawazahmed0/currency-api（不用 Key，一天一个文件）。
// 取过的日子存在 fx.json 里，以后每天只补新的
const FX_DAYS = 90;
let fxBusy = null, fxNext = 0;
const fxFile = () => path.join(app.getPath('userData'), 'fx.json');

async function fxDay(day) {
  for (const url of [`https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@${day}/v1/currencies/cny.min.json`,
    `https://${day}.currency-api.pages.dev/v1/currencies/cny.min.json`]) {
    try {
      const j = await (await net.fetch(url, { signal: AbortSignal.timeout(8000) })).json();
      const out = {};
      for (const [k, v] of Object.entries(j.cny)) if (/^[a-z]{3}$/.test(k) && v > 0) out[k.toUpperCase()] = v;
      if (out.USD) return out;
    } catch (e) { /* 换备用地址 */ }
  }
  return null;
}

async function fxHistory() {
  let hist = {};
  try { hist = JSON.parse(fs.readFileSync(fxFile(), 'utf8')) || {}; } catch (e) {}
  const days = Array.from({ length: FX_DAYS }, (_, i) => new Date(Date.now() - i * 86400000).toISOString().slice(0, 10));
  const missing = days.filter((d) => !hist[d]);
  if (missing.length && Date.now() > fxNext) {
    let added = 0;
    for (let i = 0; i < missing.length; i += 10) {
      const part = missing.slice(i, i + 10);
      const got = await Promise.all(part.map(fxDay));
      got.forEach((r, n) => { if (r) { hist[part[n]] = r; added++; } });
      if (!got.some(Boolean)) break; // 连不上就先不往下试
    }
    // 今天的可能还没发布：取到过东西就一小时后再补，什么都没取到 5 分钟后再试
    fxNext = Date.now() + (added ? 3600000 : 300000);
    for (const d of Object.keys(hist)) if (!days.includes(d)) delete hist[d];
    try { fs.writeFileSync(fxFile(), JSON.stringify(hist)); } catch (e) {}
  }
  return days.filter((d) => hist[d]).map((d) => [d, hist[d]]);
}

// 「1 外币 = 几元」最低，就是 1 元能换到的外币最多（per 最大）
async function ratesLow() {
  if (!fxBusy) fxBusy = fxHistory().finally(() => { fxBusy = null; });
  const list = await fxBusy, byCur = {}, low = {};
  for (const [day, r] of list) for (const [cur, v] of Object.entries(r)) (byCur[cur] = byCur[cur] || []).push([v, day]);
  for (const [cur, arr] of Object.entries(byCur)) {
    const mid = arr.map((x) => x[0]).sort((a, b) => a - b)[arr.length >> 1];
    // 个别日子明显离谱的数不算
    const [per, day] = arr.filter((x) => Math.abs(x[0] / mid - 1) < 0.2).reduce((a, b) => (b[0] > a[0] ? b : a));
    low[cur] = { per, day };
  }
  return { ok: list.length > 0, days: list.length, low };
}
ipcMain.on('msg-reply', (_, id, r) => { const f = pending.get(id); if (f) { pending.delete(id); f(r); } });

// 阿里云在国内，走 VPN 绕到国外再回来会一卡一卡的：能直接连、而且不比 VPN 慢，就直接连；连不上还是走 VPN。
// 只改阿里云这一家，WhatsApp 和别的都不变
let aliRoute = { at: 0, text: '' };
function tlsTime(connect) {
  const tls = require('tls'), t0 = Date.now();
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve(Infinity), 3000);
    const end = (v) => { clearTimeout(t); resolve(v); };
    connect().then((sock) => {
      const host = 'dashscope.aliyuncs.com', s = tls.connect({ socket: sock, servername: host }, () => { s.destroy(); end(Date.now() - t0); });
      s.on('error', () => end(Infinity));
    }).catch(() => end(Infinity));
  });
}
async function pickAliRoute() {
  if (Date.now() - aliRoute.at < 600000 || !bgWin) return aliRoute;
  aliRoute.at = Date.now();
  try {
    const via = await systemProxy(), s = bgWin.webContents.session;
    if (!via) { await s.setProxy({ mode: 'system' }); aliRoute.text = '直接连'; return aliRoute; }
    const net = require('net'), host = 'dashscope.aliyuncs.com';
    const direct = () => new Promise((ok, no) => { const x = net.connect(443, host, () => ok(x)); x.once('error', no); });
    const viaVpn = () => socks.open({ ...via, via: null }, host, 443, 3000);
    const best = async (f) => Math.min(...await Promise.all([tlsTime(f), tlsTime(f)]));
    const [d, v] = await Promise.all([best(direct), best(viaVpn)]);
    const p = (via.socks ? 'SOCKS5 ' : 'PROXY ') + via.host + ':' + via.port;
    if (d < Infinity && d <= v * 1.2) {
      const pac = 'function FindProxyForURL(u,h){return dnsDomainIs(h,".aliyuncs.com")?"DIRECT; ' + p + '":"' + p + '; DIRECT"}';
      await s.setProxy({ mode: 'pac_script', pacScript: 'data:application/x-ns-proxy-autoconfig;base64,' + Buffer.from(pac).toString('base64') });
      aliRoute.text = '直接连 ' + d + ' 毫秒' + (v < Infinity ? '（走 VPN 要 ' + v + '）' : '');
    } else { await s.setProxy({ mode: 'system' }); aliRoute.text = '走 VPN' + (v < Infinity ? ' ' + v + ' 毫秒' : ''); }
  } catch (_) {}
  return aliRoute;
}

// 长连接（通话同传用）：页面 ↔ 后台页
const ports = new Map(); // id → 发起页面的 frame
const opening = new Map(); // 还没开好的连接：后面的消息要等它，不能抢在前面
ipcMain.on('port-open', async (e, id, name) => {
  ports.set(id, e.senderFrame);
  let opened;
  opening.set(id, new Promise((r) => { opened = r; }));
  await bgReady;
  if (name === 'ali-ws') await Promise.race([pickAliRoute(), new Promise((r) => setTimeout(r, 2500))]);
  bgWin.webContents.send('port-open', id, name);
  opening.delete(id);
  opened();
  if (name === 'ali-ws' && aliRoute.text) { const f = ports.get(id); try { if (f) f.send('port-msg', id, { t: 'stage', text: '连接阿里云，' + aliRoute.text }); } catch (_) {} }
});
ipcMain.on('port-post', async (e, id, m) => {
  if (bgWin && e.sender.id === bgWin.webContents.id) {
    const f = ports.get(id);
    try { if (f) f.send('port-msg', id, m); } catch (_) {}
  } else {
    const wait = opening.get(id);
    if (wait) await wait; else await bgReady;
    bgWin.webContents.send('port-msg', id, m);
  }
});
ipcMain.on('port-close', async (e, id) => {
  if (opening.has(id)) await opening.get(id);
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
// 电脑上的系统代理（VPN 的“系统代理”模式）。没有开就是 null
async function systemProxy() {
  try {
    const m = /(?:^|;)\s*(PROXY|SOCKS5)\s+\[?([^\];\s]+?)\]?:(\d+)/.exec(await session.defaultSession.resolveProxy('https://web.whatsapp.com'));
    if (m) return { socks: m[1] === 'SOCKS5', host: m[2], port: Number(m[3]), user: '', pass: '' };
  } catch (_) {}
  return null;
}
function proxyConfig() {
  return {
    via: systemProxy,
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
  const sig = c.on && c.host && c.port ? JSON.stringify(c) : 'off'; // 没打开时，只是改了框里的字，不用刷新 WhatsApp
  if (sig === proxySig) return false;
  const first = proxySig === null;
  proxySig = sig;
  const s = session.fromPartition('persist:whatsapp');
  socks.stop();
  if (c.on && c.host && c.port) {
    // 开了代理就不直连：代理连不上时宁可打不开，也不露出本机 IP
    await s.setProxy({ proxyRules: `http://127.0.0.1:${await socks.start(c)}` });
  } else await s.setProxy({ mode: 'system' });
  await s.closeAllConnections();
  return !first;
}
// 每分钟看一次通不通、快不快
let netNote = null;
const watch = makeNetWatch({
  config: proxyConfig, socks,
  enabled: () => store.get('netWatch', true),
  direct: (ms) => session.fromPartition('persist:whatsapp').fetch('https://web.whatsapp.com/favicon.ico?wat=' + Date.now(), { method: 'HEAD', credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(ms) }),
  emit: (s) => { if (waWin && !waWin.isDestroyed()) waWin.webContents.send('net-state', s); },
  alert: (kind, s) => {
    if (!Notification.isSupported()) return;
    if (netNote) netNote.close();
    netNote = new Notification(kind === 'up' ? { title: '网络恢复了', body: s.title + '，可以继续用 WhatsApp 了', icon: ICON } : { title: s.title, body: s.detail + ' 现在收不到新消息。', icon: ICON });
    netNote.on('click', () => showWa());
    netNote.show();
  }
});
const oneWa = (e) => !!waWin && !waWin.isDestroyed() && e.sender === waWin.webContents;
ipcMain.handle('net-get', (e) => (oneWa(e) ? watch.state() : null));
ipcMain.handle('net-test', (e) => (oneWa(e) ? watch.test() : null));
app.on('login', (event, wc, details, authInfo, callback) => {
  if (!authInfo.isProxy) return;
  event.preventDefault();
  callback(socks.USER, socks.TOKEN); // 两种代理都经本机中转
});
ipcMain.handle('proxy-test', () => proxyCheck(proxyConfig()));

// ---------------- 新消息提醒（翻成中文） ----------------
const notes = new Map();
const heard = new Map(); // 会话名 → 最近几条客户消息，给阿拉伯语翻译做前文
ipcMain.on('notify', async (e, id, title, body) => {
  if (!store.get('bgNotify', true)) return;
  if (waWin && waWin.isFocused()) return;
  // 群聊的提醒是「名字: 内容」，只翻内容：和聊天界面里的文字一致，不会翻两次
  const colon = String(body || '').indexOf(': ');
  const who = colon > 0 && colon < 40 ? body.slice(0, colon + 2) : '';
  const text = String(body || '').slice(who.length);
  const lines = heard.get(title) || [];
  const context = { lines: lines.slice(), quote: '', me: false };
  if (text) heard.set(title, [...lines, { me: false, text: text.slice(0, 200) }].slice(-6));
  let zh = '';
  if (text && store.get('aliKey', '')) {
    const r = await Promise.race([askBg({ type: 'translate', text, target: store.get('incomingLang', 'zh-CN'), context }), new Promise((x) => setTimeout(x, 6000))]);
    if (r && r.ok && r.translated && r.translated !== text) zh = who + r.translated;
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
  // 管翻译的后台页崩了：不重开的话，以后每句都翻译不了
  bgWin.webContents.on('render-process-gone', (_, d) => {
    if (quitting || d.reason === 'clean-exit') return;
    bgReady = new Promise((resolve) => bgWin.webContents.once('did-finish-load', resolve));
    setTimeout(() => { if (!quitting && !bgWin.isDestroyed()) bgWin.loadFile(path.join(__dirname, 'background.html')); }, 500);
  });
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

// ---------------- 进不去 WhatsApp 时 ----------------
let failTimer = null, failBox = null, revived = [];
const waFetch = (u, o) => session.fromPartition('persist:whatsapp').fetch(u, o);
const doctor = makeDoctor({ fetch: waFetch, net: () => watch.test(), dir: app.getPath('userData') });
// 等的时候给用户看的页面，不能是一片白。40 秒还没打开就再连一次；网已经通了（比如刚开好 VPN）只是这一次卡住了，20 秒左右就再连
let waitTimer = null;
const waiting = (why) => waWin.loadFile(path.join(__dirname, 'waiting.html'), { hash: why }).catch(() => {});
const loadWa = () => {
  clearInterval(waitTimer);
  if (!waWin) return;
  let at = 0, asking = false;
  const go = () => { at = Date.now(); if (waWin) waWin.loadURL(WA_URL, { userAgent: UA }).catch(() => {}); };
  const timer = waitTimer = setInterval(async () => {
    if (!waWin || isWaUrl(waWin.webContents.getURL())) return clearInterval(timer);
    const began = at;
    if (failBox || asking) return;
    if (Date.now() - at > 40000) return go();
    if (Date.now() - at < 15000) return;
    asking = true;
    const ok = await waFetch('https://web.whatsapp.com/favicon.ico?wat=' + Date.now(), { method: 'HEAD', credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(6000) }).then(() => true, () => false);
    asking = false;
    if (ok && timer === waitTimer && began === at && !failBox && waWin && !isWaUrl(waWin.webContents.getURL())) go();
  }, 5000);
  go();
};
const within = (p, ms) => Promise.race([p.catch(() => {}), new Promise((r) => setTimeout(r, ms))]); // 清理卡住也要往下走
ipcMain.handle('wa-doctor', (e) => (oneWa(e) ? doctor() : null));
// 页面一直转圈、网又是好的：第一次只刷新；还不行就清掉网页的旧文件再打开（不动登录）。半小时最多两次
ipcMain.handle('wa-revive', async (e) => {
  if (!oneWa(e)) return false;
  revived = revived.filter((t) => Date.now() - t < 1800000);
  if (revived.length >= 2) return false;
  revived.push(Date.now());
  if (revived.length === 2) await clearPageFiles();
  loadWa();
  return true;
});
async function clearPageFiles() {
  const s = session.fromPartition('persist:whatsapp');
  await s.clearStorageData({ storages: ['serviceworkers', 'cachestorage', 'shadercache'] }).catch(() => {});
  await s.clearCache().catch(() => {});
}
// 登录坏了、同步老是不成：清掉这台电脑上的 WhatsApp 登录，重新扫码。客户资料和设置在 data.json 里，不动
ipcMain.handle('wa-reset', async (e) => {
  if (!oneWa(e)) return false;
  const r = await dialog.showMessageBox(waWin, { type: 'question', message: '清空后重新扫码？', detail: '会删掉这台电脑上的 WhatsApp 登录和聊天记录，手机上的聊天不会少。\n客户资料、备注、设置都留着。\n\n清空后，请先在手机 WhatsApp「已关联的设备」里，把这台电脑旧的登录退出，再扫码。', buttons: ['清空，重新扫码', '取消'], defaultId: 1, cancelId: 1 });
  if (r.response !== 0 || !waWin) return false;
  clearInterval(waitTimer); // 清完以前别去打开 WhatsApp
  await waiting('clean'); // 先离开 WhatsApp 页面，资料库才删得掉
  await within(session.fromPartition('persist:whatsapp').clearStorageData(), 30000); // 登录都在这里。下载过的页面文件不删，二维码出来得快
  revived = [];
  loadWa();
  return true;
});

async function createWa() {
  // 菜单栏收起来（按 Alt 才出现），常用的功能都在右边工具栏里
  waWin = new BrowserWindow({ width: 1320, height: 860, minWidth: 820, minHeight: 560, icon: ICON, title: 'WA翻译助手', show: !SMOKE, autoHideMenuBar: true, backgroundColor: '#f2f3f6', webPreferences: waPrefs() });
  waWin.setMenuBarVisibility(false);
  wireWa(waWin.webContents);
  waWin.on('page-title-updated', (e, t) => { e.preventDefault(); const m = t.match(/^\((\d+)\)/); waWin.setTitle(m ? `(${m[1]}) WA翻译助手` : 'WA翻译助手'); });
  waWin.webContents.on('did-fail-load', (_, code, desc, url, isMain) => {
    if (!isMain || code === -3 || SMOKE) return;
    // 常见的是软件比 VPN 先打开：不用人点，网一通就自己进去
    clearInterval(failTimer);
    if (failBox) failBox.abort();
    const box = failBox = new AbortController();
    const again = () => { clearInterval(failTimer); if (failBox === box) failBox = null; box.abort(); loadWa(); };
    let trying = false;
    failTimer = setInterval(async () => {
      if (trying) return;
      trying = true;
      try { await waFetch('https://web.whatsapp.com/favicon.ico?wat=' + Date.now(), { method: 'HEAD', credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(8000) }); if (failBox === box) again(); } catch (_) {}
      trying = false;
    }, 5000);
    waiting('offline'); // 提示框后面别留一张空白页
    const why = proxyConfig().on ? '现在连不上 WhatsApp：VPN 没开，或者静态 IP 连不上' : '现在连不上 WhatsApp：网络或 VPN 没开好';
    dialog.showMessageBox(waWin, { type: 'warning', message: why, detail: '先看 VPN 开了没有。网通了会自动进去，不用管这个窗口。\n（' + desc + '）', buttons: ['马上重试', '打开设置'], signal: box.signal })
      .then((r) => { if (box.signal.aborted) return; if (r.response === 1) openSettings(); else again(); }).catch(() => {});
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
  waWin.on('closed', () => { waWin = null; if (!quitting) app.quit(); });
  // 网页内核崩了（多半是内存不够）：不处理会一直白屏。自己重新打开，5 分钟内连崩 3 次就停下来说清楚
  let crashes = [];
  waWin.webContents.on('render-process-gone', (_, d) => {
    if (quitting || SMOKE || !waWin || d.reason === 'clean-exit') return;
    crashes = crashes.filter((t) => Date.now() - t < 300000).concat(Date.now());
    if (crashes.length < 3) return void setTimeout(loadWa, 1000);
    crashes = [];
    dialog.showMessageBox(waWin, { type: 'warning', message: 'WhatsApp 页面一直崩溃', detail: '多半是电脑内存不够。先关掉一些软件，再点「重新打开」。', buttons: ['重新打开'] }).then(loadWa).catch(() => {});
  });
  waWin.webContents.on('did-navigate', (_, url) => { if (isWaUrl(url)) waWin.webContents.navigationHistory.clear(); }); // 按后退不会回到等待页
  await waiting('open');
  await applyProxy();
  loadWa();
}

function showWa() {
  if (!waWin) return;
  if (waWin.isMinimized()) waWin.restore();
  waWin.show();
  waWin.focus();
}

const uiPrefs = () => ({ preload: path.join(__dirname, 'preload-ui.js'), contextIsolation: false, sandbox: false, nodeIntegration: false });

function uiWindow(file, opts) {
  const w = new BrowserWindow({ icon: ICON, autoHideMenuBar: true, backgroundColor: '#f2f3f6', show: !SMOKE, ...opts, webPreferences: uiPrefs() });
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
    if (!quitting && await applyProxy() && waWin) { waWin.loadURL(WA_URL, { userAgent: UA }).catch(() => {}); if (!SMOKE) watch.reset(); } else if (!quitting && !SMOKE && (watch.state().level === 'off') === !!store.get('netWatch', true)) watch.reset();
  });
}
function openCalls() {
  if (callsWin) { callsWin.show(); callsWin.focus(); return; }
  callsWin = uiWindow(path.join(__dirname, '..', 'gen', 'calls.html'), { width: 500, height: 800, title: '通话记录' });
  callsWin.on('closed', () => { callsWin = null; });
}
ipcMain.on('open-calls', openCalls);
ipcMain.on('open-settings', openSettings);
ipcMain.on('open-docs', () => docs.open());
// 款式图片：文件夹只能由用户自己在系统窗口里选
const catalog = makeCatalog({ store: () => store, nativeImage });
ipcMain.handle('cat-list', (e) => (oneWa(e) ? catalog.list() : null));
ipcMain.handle('cat-thumb', (e, id) => (oneWa(e) ? catalog.thumb(id) : ''));
ipcMain.handle('cat-read', (e, ids) => (oneWa(e) ? catalog.read(ids) : { files: [], bad: [] }));
ipcMain.handle('cat-pick', async (e) => {
  if (!oneWa(e)) return false;
  const old = store.get('catDir', '');
  const r = await dialog.showOpenDialog(waWin, { title: '选放款式图片的文件夹', buttonLabel: '就用这个文件夹', defaultPath: old || app.getPath('desktop'), properties: ['openDirectory'] });
  if (r.canceled || !r.filePaths[0]) return false;
  store.set({ catDir: r.filePaths[0] });
  return true;
});
ipcMain.on('save-backup', async (e, name, text) => {
  if (!waWin || e.sender !== waWin.webContents || text.length > 5e6) return;
  const file = String(name).replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').slice(0, 80);
  const r = await dialog.showSaveDialog(waWin, { defaultPath: path.join(app.getPath('documents'), file), filters: [{ name: '客户资料备份', extensions: ['json'] }] });
  if (!r.canceled && r.filePath) {
    try { fs.writeFileSync(r.filePath, text); } catch (err) { dialog.showMessageBox(waWin, { type: 'warning', message: '备份没存成功', detail: err.message, buttons: ['好'] }); }
  }
});
ipcMain.on('open-backup', () => { if (setWin) setWin.close(); showWa(); if (waWin) waWin.webContents.send('open-backup'); });
ipcMain.on('open-update', () => shell.openExternal('https://github.com/jia990980-byte/wa-translator-android/releases/download/windows/WA-translator-Setup.exe'));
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
  const reload = () => { if (waWin) waWin.loadURL(WA_URL, { userAgent: UA }).catch(() => {}); };
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: '设置', click: openSettings, accelerator: 'Ctrl+,' },
    { label: '通话记录', click: openCalls },
    { label: '单证', click: () => docs.open() },
    { label: '编辑', submenu: [{ label: '撤销', role: 'undo' }, { label: '重做', role: 'redo' }, { type: 'separator' }, { label: '剪切', role: 'cut' }, { label: '复制', role: 'copy' }, { label: '粘贴', role: 'paste' }, { label: '全选', role: 'selectAll' }] },
    { label: '查看', submenu: [{ label: '重新载入 WhatsApp', accelerator: 'Ctrl+R', click: reload }, { label: '放大', role: 'zoomIn' }, { label: '缩小', role: 'zoomOut' }, { label: '实际大小', role: 'resetZoom' }, { label: '全屏', role: 'togglefullscreen' }] },
    { label: '退出', click: () => app.quit() }
  ]));
}

// 跟进到期提醒：每天 9 点以后提醒一次（软件开着才有）
const ymd = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
let dueNote = null;
function remindDue(now = new Date()) {
  if (!store.get('dueRemind', true) || now.getHours() < 9 || !Notification.isSupported()) return;
  const day = ymd(now);
  if (store.get('dueRemindedDay', '') === day) return;
  store.set({ dueRemindedDay: day });
  const list = Object.values(store.get('crm', {}) || {}).filter((x) => x && x.next && x.next <= day && x.stage !== '已流失')
    .sort((a, b) => (a.next < b.next ? 1 : -1));
  if (!list.length) return;
  const names = list.slice(0, 3).map((x) => x.name || x.pn || '客户').join('、');
  dueNote = new Notification({ title: '今天该联系 ' + list.length + ' 位客户', body: names + (list.length > 3 ? ' 等' : '') + '。点这里打开工作台', icon: ICON });
  dueNote.on('click', () => { showWa(); if (waWin) waWin.webContents.send('open-work'); });
  dueNote.show();
}

// 界面出问题时用：把网页的排版结构（标签、层级、大小，不含任何文字内容）复制出来
function diagnose() {
  if (!waWin) return;
  const probe = () => {
    const d = (e) => {
      const s = getComputedStyle(e), r = e.getBoundingClientRect();
      const cls = typeof e.className === 'string' ? e.className.trim().split(/\s+/).filter(Boolean).slice(0, 2).join('.') : '';
      return [e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (cls ? '.' + cls : ''), s.position, 'z=' + s.zIndex, [r.left, r.top, r.width, r.height].map(Math.round).join(',')].join(' ');
    };
    const chain = (e) => { const a = []; for (; e; e = e.parentElement) a.push(d(e)); return a.join('\n    '); };
    const out = ['窗口 ' + innerWidth + 'x' + innerHeight, '最外层:', '  ' + [...document.body.children].map(d).join('\n  ')];
    const at = (name, el) => {
      if (!el) return out.push(name + ': 没有');
      const r = el.getBoundingClientRect();
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      out.push(name + ':', '  自己 ' + chain(el), '  最上面是 ' + (top ? chain(top) : '无'));
    };
    at('右边工具栏', document.querySelector('.wsh-rail [data-p="set"]'));
    at('翻译栏', document.querySelector('.wsh-compose .wsh-comp-lang'));
    at('输入框', document.querySelector('#main footer [contenteditable="true"]'));
    return out.join('\n');
  };
  waWin.webContents.executeJavaScript('(' + probe.toString() + ')()').then(async (text) => {
    await clipboard.writeText('WA翻译助手 ' + app.getVersion() + '\n' + text);
    showWa();
    dialog.showMessageBox(waWin, { type: 'info', message: '界面信息已复制', detail: '只有排版信息，不含聊天内容。到聊天里按 Ctrl+V 粘贴发给开发者。', buttons: ['好'] });
  }).catch((e) => dialog.showMessageBox(waWin, { type: 'warning', message: '没有读到界面信息', detail: String(e), buttons: ['好'] }));
}

function buildTray() {
  tray = new Tray(nativeImage.createFromPath(ICON).resize({ width: 16, height: 16 }));
  tray.setToolTip('WA翻译助手');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: '打开', click: showWa }, { label: '单证', click: () => docs.open() }, { label: '通话记录', click: openCalls }, { label: '设置', click: openSettings }, { label: '界面诊断', click: diagnose },
    { type: 'separator' }, { label: '退出', click: () => app.quit() }
  ]));
  tray.on('click', showWa);
}

app.on('before-quit', () => { quitting = true; });
app.on('window-all-closed', () => app.quit());

app.whenReady().then(async () => {
  store = new Store(path.join(app.getPath('userData'), 'data.json'));
  store.onChange(broadcast);
  docs = makeDocs({ store: () => store, icon: ICON, hidden: !!SMOKE, sendToChat: (file) => { if (!waWin) return; showWa(); waWin.webContents.send('attach', file); } });
  // 2.0.25～2.0.29 可以开多个账号，后来改回一个：把别的账号留在这台电脑上的登录清掉。它们的客户资料还留在 data.json 里
  if (!store.get('oneWa', false)) {
    const base = { wa: 'persist:whatsapp', fb: 'persist:facebook', tg: 'persist:telegram' }, saved = store.get('tabs', null);
    const extra = (Array.isArray(saved) ? saved : []).filter((t) => t && /^(wa|fb|tg)[a-z0-9]+$/.test(t.id) && !/^(wa1|fb1|tg1)$/.test(t.id)).map((t) => base[t.id.slice(0, 2)] + '-' + t.id);
    for (const part of new Set([base.fb, base.tg, ...extra])) session.fromPartition(part).clearStorageData().catch(() => {});
    store.set({ oneWa: true, tabs: undefined });
  }
  buildMenu();
  setupWaSession();
  createBg();
  await createWa();
  if (SMOKE) return require('./smoke')({ dir: SMOKE, app, store, waWin, bgWin, openSettings, openCalls, openDocs: () => docs.open(), windows: () => ({ setWin, callsWin }), askBg, waErrors, rates, watch, doctor });
  buildTray();
  setTimeout(remindDue, 20000);
  setTimeout(pickAliRoute, 10000); // 打电话前先选好走哪条路
  setTimeout(() => watch.reset(), 15000); // 等 WhatsApp 先打开
  const { powerMonitor } = require('electron');
  powerMonitor.on('resume', () => watch.wake());
  powerMonitor.on('unlock-screen', () => watch.wake());
  setTimeout(() => { ratesLow().catch(() => {}); }, 5000); // 先把 90 天汇率备好
  setInterval(remindDue, 60000);
  if (!store.get('aliKey', '') || !store.get('aliWorkspace', '')) openSettings();
});
