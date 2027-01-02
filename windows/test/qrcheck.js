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
const LOOK = `(()=>{const g=(f)=>{try{return f()}catch(e){return '?'}};const app=document.getElementById('app');if(!app)return {页:document.title||'空'};const s=g(()=>{const m=window.require('__debug').modulesMap.WAWebSocketModel;return m&&m.factoryFinished?window.require('WAWebSocketModel').Socket:{}});
const r=document.querySelector('[data-ref]'),c=document.querySelector('#app canvas');const btn=r&&r.querySelector('button');const load=!!(r&&r.querySelector('svg circle,[role=progressbar],progress'));
return {st:String(s.state),sm:String(s.stream),ref:r?r.dataset.ref:'',qr:!!c&&c.getBoundingClientRect().width>50,btn:btn?(btn.innerText||btn.getAttribute('aria-label')||'有按钮').slice(0,20):'',load,wat:[...document.querySelectorAll('.wsh-netbar,.wsh-boot>p')].map(x=>x.hidden||!x.offsetParent?'':x.innerText.replace(/\\n/g,' ').slice(0,40)).filter(Boolean).join('/'),m:window.__m||0,sick:document.documentElement.getAttribute('data-wat-sick')||''}})()`;
// 号码登录：只用美国留给影视剧用的假号码（+1 202-555-01xx，永远不会分给真人），不会打扰任何人
const NUM = '+1 202555014';
const CASES = [
  ['断 20 秒', 'refuse', 20, 70, {}], ['断 20 秒，第二次', 'refuse', 20, 70, {}], ['断 6 秒', 'refuse', 6, 70, {}], ['断 90 秒', 'refuse', 90, 70, {}], ['断 60 秒不吭声', 'hole', 60, 70, {}],
  ['号码登录页，断 30 秒', 'refuse', 30, 70, { num: 1 }], ['一直放着不动', null, 0, 260, {}], ['假号码，正常时', null, 0, 1, { ask: 'ok' }]
];
(async () => {
  const all = await Promise.all(CASES.filter((c) => !ONLY || ONLY.test(c[0])).map(async ([name, how, off, after, opt], i) => {
    const log = []; let app; await z(i * 2500);
    try {
      const v = await fakeVpn(), home = path.join(OUT, 'p' + i), url = 'http://127.0.0.1:' + v.port; fs.mkdirSync(home, { recursive: true });
      app = await _electron.launch({ args: ['--no-sandbox', '--disable-gpu', APP], env: { ...process.env, XDG_CONFIG_HOME: home, https_proxy: url, http_proxy: url, no_proxy: 'localhost,127.0.0.1' }, timeout: 90000 });
      const page = () => app.windows().find((p) => /web\.whatsapp/.test(p.url()));
      const see = async () => { const p = page(); if (!p) return { 页: '没有 WhatsApp 页' }; return Promise.race([p.evaluate(LOOK).catch((e) => ({ 页: '读不到' })), z(4000).then(() => ({ 页: '没反应' }))]); };
      const errs = []; const hook = (p) => p && p.on('console', (m) => { if (m.type() === 'error' && /Requiring|WAWeb/.test(m.text())) errs.push(m.text().slice(0, 160)); }); app.windows().filter((p) => !/waiting|background/.test(p.url())).forEach(hook); app.on('window', hook);
      let t0 = Date.now(), r = {}; while (Date.now() - t0 < 90000 && !(r.qr && r.ref)) { await z(1000); r = await see(); }
      log.push('二维码出来 ' + Math.round((Date.now() - t0) / 1000) + ' 秒'); await z(6000); await page().evaluate('window.__m=1');
      if (opt.quiet) await page().evaluate(`window.addEventListener('message',(e)=>{if(e.data&&e.data.__wat==='net-back')e.stopImmediatePropagation()},true)`);
      if (opt.num) { await page().getByText(/使用电话号码登录|改用电话号码|Log in with phone number/i).last().click(); await z(4000); }
      const shot = async (n) => { try { const b = await app.evaluate(async ({ BrowserWindow, session }) => (await BrowserWindow.getAllWindows().find((w) => w.webContents.session === session.fromPartition('persist:whatsapp')).webContents.capturePage()).toPNG().toString('base64')); fs.writeFileSync(path.join(OUT, n + '.png'), Buffer.from(b, 'base64')); } catch (e) { log.push('没拍到 ' + String(e).slice(0, 60)); } };
      let shots = 0;
const KIND = `(()=>{try{const m=window.require('__debug').modulesMap;const f=(n)=>m[n]?(m[n].factoryFinished?'装好了':'没装好'):'没有';if(!m.WAWebSocketModel||!m.WAWebSocketModel.factoryFinished)return '轻量登录页（连接 '+f('WAWebSocketModel')+'，我是谁 '+f('WAWebUserPrefsMeUser')+'）';return '普通登录页 连接 '+String(window.require('WAWebSocketModel').Socket.state)+'（我是谁 '+f('WAWebUserPrefsMeUser')+'）'}catch(e){return '读不到 '+e}})()`;
      log.push(await page().evaluate(KIND));
      if (opt.ask) {
        if (opt.ask === 'idle') { await page().getByText(/使用电话号码登录/).last().click(); await z(200000); }
        if (opt.ask === 'stuck') { await page().evaluate(`sessionStorage.setItem('__wat_login_re',JSON.stringify([1,2,3,4].map(()=>Date.now()+400000)))`); await page().getByText(/使用电话号码登录/).last().click(); v.set('refuse'); await z(20000); v.set('ok'); await z(20000); }
        if (opt.ask === 'ok') { await page().getByText(/使用电话号码登录/).last().click(); await z(4000); }
        log.push('填之前 ' + await page().evaluate(KIND));
        const box = page().locator('input[data-testid="phone-number-input"]'); await box.click(); await box.fill(NUM + i % 10); await z(800); await page().getByText(/^下一步$/).last().click();
        let was = '', t1 = Date.now(), cutAt = 0, upAt = 0; while (Date.now() - t1 < (opt.keep || 40) * 1000) { if (opt.cut && !cutAt && Date.now() - t1 > 10000) { cutAt = Date.now(); v.set(opt.cut[0]); log.push('—— 断网'); } if (cutAt && !upAt && Date.now() - cutAt > opt.cut[1] * 1000) { upAt = Date.now(); v.set('ok'); log.push('—— 接上'); } const n = await page().evaluate(`(()=>{const a=document.getElementById('app');const c=document.querySelector('[data-link-code]');return (c?'有关联码 ':'')+(a?a.innerText:'').replace(/\\s+/g,' ').replace(/^.*?共享等。 下载 /,'').slice(0,230)+' ｜testid '+[...document.querySelectorAll('#app [data-testid]')].map(x=>x.getAttribute('data-testid')).filter(x=>/link|code|phone/.test(x)).join(',').slice(0,200)})()`).catch(() => '读不到') + ' ｜' + await page().evaluate(KIND).catch(() => ''); if (n !== was) { was = n; log.push(Math.round((Date.now() - t1) / 1000) + ' 秒：' + n); } await z(1000); }
        await shot('ask' + i);
      }
      const ids = []; let last = '', phase = '通', start = Date.now(), cut = 0, back = 0, good = 0, stale = 0;
      const id = (x) => { if (!x) return '无'; const h = crypto.createHash('sha1').update(x).digest('hex').slice(0, 5); if (!ids.includes(h)) ids.push(h); return '码' + (ids.indexOf(h) + 1); };
      const now = () => Math.round((Date.now() - start) / 1000); let oldRefs = [];
      if (how) { v.set(how); cut = Date.now(); phase = '断'; }
      while (Date.now() - start < (off + after) * 1000) {
        if (how && !back && Date.now() - cut > off * 1000) { oldRefs = ids.slice(); v.set('ok'); back = Date.now(); phase = '接上'; log.push('—— ' + now() + ' 秒：VPN 接上'); }
        r = await see(); const key = r.页 ? r.页 : [id(r.ref), r.qr ? '看得到码' : '没有码', r.load ? '转圈' : '', r.btn ? '按钮「' + r.btn + '」' : '', r.st + '/' + r.sm, r.m ? '' : '页面刷新过', r.sick ? '标记 ' + r.sick : '', r.wat ? '提示「' + r.wat + '」' : ''].filter(Boolean).join(' ');
        if (key !== last) { log.push(phase + ' ' + now() + ' 秒：' + key); last = key; }
        if (back && r.qr && !r.btn && !r.load && !good) { if (/^UNPAIRED|undefined/.test(r.st) && !oldRefs.includes(crypto.createHash('sha1').update(r.ref).digest('hex').slice(0, 5))) good = Date.now(); else stale++; }
        const t = back ? (Date.now() - back) / 1000 : 0;
        if ((t > 5 && shots === 0) || (t > 45 && shots === 1) || (t > 120 && shots === 2)) { shots++; await shot(i + '_' + shots); log.push('   画面 ' + shots + '：' + await page().evaluate(`(()=>{const a=document.getElementById('app'),b=document.querySelector('.wsh-boot');return (a?a.innerText:'').replace(/\\s+/g,' ').slice(0,260)+' ｜进度条 '+!!(a&&a.querySelector('progress,[role=progressbar]'))+' ｜我们的提示 '+(b?b.innerText.replace(/\\n+/g,' '):'没有')})()`).catch(() => '读不到')); }
        await z(1000);
      }
            log.push('WhatsApp 报错 ' + errs.length + ' 条' + (errs.length ? '，例如：' + errs[0] : ''));
      if (how) log.push('结论：接上以后 ' + (good ? Math.round((good - back) / 1000) + ' 秒有新码' : '一直没有新码') + '；这中间旧码还露着 ' + stale + ' 秒');
    } catch (e) { log.push('出错 ' + String((e && e.stack) || e).slice(0, 500)); }
    try { await Promise.race([app.close(), z(5000)]); } catch (_) {}
    return '===== ' + name + '\n' + log.join('\n');
  }));
  fs.writeFileSync(path.join(OUT, 'log.txt'), all.join('\n\n')); process.exit(0);
})();
