// 二维码放着、VPN 断了又接上时，屏幕上的二维码还能不能用。打开真的 WhatsApp 登录页，每秒看一次。
// 不登录、不扫码。几种断法一起跑，每种用自己的程序、自己的代理
const { _electron } = require('playwright-core');
const net = require('net'), http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const OUT = process.env.OUT, APP = process.env.APP, ONLY = process.env.ONLY ? new RegExp(process.env.ONLY) : null;
const z = (ms) => new Promise((r) => setTimeout(r, ms));
// 假 VPN：ok 通；hole 断了但不吭声（包丢掉，不回也不关，和真的断 VPN 一样）；refuse 直接拒绝
function fakeVpn() {
  let mode = 'ok'; const live = new Set();
  const s = http.createServer((q, r) => { r.writeHead(502); r.end(); });
  s.on('connect', (req, c) => {
    c.on('error', () => {});
    if (mode === 'refuse') return c.destroy();
    if (mode === 'hole') return c.on('data', () => {});
    const [h, p] = req.url.split(':'), t = { dead: false };
    const up = net.connect(Number(p) || 443, h, () => { c.write('HTTP/1.1 200 OK\r\n\r\n'); });
    live.add(t); t.kill = (quiet) => { t.dead = true; if (!quiet) { c.destroy(); up.destroy(); } };
    up.on('error', () => { if (!t.dead) c.destroy(); });
    up.on('data', (d) => { if (!t.dead) c.write(d); }); c.on('data', (d) => { if (!t.dead) up.write(d); });
    up.on('close', () => { if (!t.dead) c.end(); live.delete(t); }); c.on('close', () => { up.destroy(); live.delete(t); });
  });
  return new Promise((ok) => s.listen(0, '127.0.0.1', () => ok({ port: s.address().port, set(m) { mode = m; if (m !== 'ok') { for (const t of live) t.kill(m === 'hole'); live.clear(); } } })));
}
const LOOK = `(()=>{const g=(f)=>{try{return f()}catch(e){return '?'}};const app=document.getElementById('app');if(!app)return {页:document.title||'空'};const s=g(()=>window.require('WAWebSocketModel').Socket);
const r=document.querySelector('[data-ref]'),c=document.querySelector('#app canvas');const btn=r&&r.querySelector('button');const load=!!(r&&r.querySelector('svg circle,[role=progressbar],progress'));
return {st:String(s.state),sm:String(s.stream),ref:r?r.dataset.ref:'',qr:!!c&&c.getBoundingClientRect().width>50,btn:btn?(btn.innerText||btn.getAttribute('aria-label')||'有按钮').slice(0,20):'',load,wat:[...document.querySelectorAll('.wsh-qr-old,.wsh-netbar')].map(x=>x.hidden||!x.offsetParent?'':x.innerText.replace(/\\n/g,' ').slice(0,40)).filter(Boolean).join('/'),m:window.__m||0}})()`;
const CASES = [
  ['一直放着不动 330 秒', null, 0, 330],
  ['断 20 秒（不吭声）', 'hole', 20, 200], ['断 45 秒（不吭声）', 'hole', 45, 200], ['断 100 秒（不吭声）', 'hole', 100, 200], ['断 240 秒（不吭声）', 'hole', 240, 200],
  ['断 20 秒（直接拒绝）', 'refuse', 20, 200], ['断 100 秒（直接拒绝）', 'refuse', 100, 200], ['断 240 秒（直接拒绝）', 'refuse', 240, 200]
];
(async () => {
  const all = await Promise.all(CASES.filter((c) => !ONLY || ONLY.test(c[0])).map(async ([name, how, off, after], i) => {
    const log = []; let app; await z(i * 2500);
    try {
      const v = await fakeVpn(), home = path.join(OUT, 'p' + i), url = 'http://127.0.0.1:' + v.port; fs.mkdirSync(home, { recursive: true });
      app = await _electron.launch({ args: ['--no-sandbox', '--disable-gpu', APP], env: { ...process.env, XDG_CONFIG_HOME: home, https_proxy: url, http_proxy: url, no_proxy: 'localhost,127.0.0.1' }, timeout: 90000 });
      const page = () => app.windows().find((p) => /web\.whatsapp/.test(p.url()));
      const see = async () => { const p = page(); if (!p) return { 页: '没有 WhatsApp 页' }; return Promise.race([p.evaluate(LOOK).catch((e) => ({ 页: '读不到' })), z(4000).then(() => ({ 页: '没反应' }))]); };
      let t0 = Date.now(), r = {}; while (Date.now() - t0 < 90000 && !(r.qr && r.ref)) { await z(1000); r = await see(); }
      log.push('二维码出来 ' + Math.round((Date.now() - t0) / 1000) + ' 秒'); await z(6000); await page().evaluate('window.__m=1');
      const ids = []; let last = '', phase = '通', start = Date.now(), cut = 0, back = 0, good = 0, stale = 0;
      const id = (x) => { if (!x) return '无'; const h = crypto.createHash('sha1').update(x).digest('hex').slice(0, 5); if (!ids.includes(h)) ids.push(h); return '码' + (ids.indexOf(h) + 1); };
      const now = () => Math.round((Date.now() - start) / 1000); let oldRefs = [];
      if (how) { v.set(how); cut = Date.now(); phase = '断'; }
      while (Date.now() - start < (off + after) * 1000) {
        if (how && !back && Date.now() - cut > off * 1000) { oldRefs = ids.slice(); v.set('ok'); back = Date.now(); phase = '接上'; log.push('—— ' + now() + ' 秒：VPN 接上'); }
        r = await see(); const key = r.页 ? r.页 : [id(r.ref), r.qr ? '看得到码' : '没有码', r.load ? '转圈' : '', r.btn ? '按钮「' + r.btn + '」' : '', r.st + '/' + r.sm, r.m ? '' : '页面刷新过', r.wat ? '提示「' + r.wat + '」' : ''].filter(Boolean).join(' ');
        if (key !== last) { log.push(phase + ' ' + now() + ' 秒：' + key); last = key; }
        if (back && r.qr && !r.btn && !r.load && !good) { if (r.st === 'UNPAIRED' && !oldRefs.includes(ids[ids.length - 1])) good = Date.now(); else stale++; }
        await z(1000);
      }
      if (how) log.push('结论：接上以后 ' + (good ? Math.round((good - back) / 1000) + ' 秒有新码' : '一直没有新码') + '；这中间旧码还露着 ' + stale + ' 秒');
    } catch (e) { log.push('出错 ' + String((e && e.stack) || e).slice(0, 500)); }
    try { await Promise.race([app.close(), z(5000)]); } catch (_) {}
    return '===== ' + name + '\n' + log.join('\n');
  }));
  fs.writeFileSync(path.join(OUT, 'log.txt'), all.join('\n\n')); process.exit(0);
})();
