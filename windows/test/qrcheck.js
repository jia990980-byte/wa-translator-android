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
// 看真页面的结构：号码框、按钮、连接状态放在哪
const DUMP = `(()=>{const o=[];const g=(f)=>{try{return f()}catch(e){return '报错 '+String(e).slice(0,80)}};
o.push('版本 '+g(()=>window.Debug&&window.Debug.VERSION||'')+' '+g(()=>JSON.stringify(window.require('WAWebBuildConstants'))).slice(0,160));
const m=g(()=>window.require('WAWebSocketModel'));o.push('SocketModel '+typeof m+' '+g(()=>Object.keys(m).join(',')));
const s=g(()=>m.Socket);o.push('Socket '+typeof s+' 名字 '+g(()=>s.constructor.name)+' 自己的 '+g(()=>Object.keys(s).slice(0,60).join(','))+' 上一层 '+g(()=>Object.getOwnPropertyNames(Object.getPrototypeOf(s)).slice(0,80).join(',')));
for(const n of ['WAWebStreamModel','WAWebConnModel','WAWebNetworkStatusModel','WAWebOfflineHandler','WAWebSocketState','WAWebStreamStateModel','WAWebCmd','WAWebSocketConstants']){const x=g(()=>window.require(n));o.push(n+' '+(typeof x==='object'&&x?Object.keys(x).slice(0,30).join(','):String(x)));if(typeof x==='object'&&x)for(const k of Object.keys(x))if(/^(Stream|Conn|NetworkStatus)$/.test(k))o.push('   '+k+' '+g(()=>['state','mode','info','displayInfo','stream','ref','hasSynced','available','online','isSocketConnected'].map(q=>q+'='+String(x[k][q]).slice(0,30)).join(' ')))}
document.querySelectorAll('#app input').forEach(x=>o.push('框 '+[x.type,x.id,x.name,x.getAttribute('aria-label'),x.placeholder,x.value,x.getAttribute('data-testid'),x.getBoundingClientRect().width|0].join(' | ')+' 〔外面〕'+(x.closest('form')?'form ':'')+((x.parentElement.parentElement.parentElement||{}).innerText||'').replace(/\\n+/g,' ').slice(0,60)));
document.querySelectorAll('#app button,#app [role=button],#app a').forEach(x=>o.push('按钮 '+x.tagName+' | '+(x.innerText||'').replace(/\\n+/g,' ').slice(0,40)+' | '+(x.getAttribute('aria-label')||'')+' | '+(x.getAttribute('data-testid')||'')+' | '+(x.id||'')));
const q=document.querySelector('[data-ref]');let u=q,path=[];while(u&&u.id!=='app'){path.push(u.tagName+(u.id?'#'+u.id:'')+(u.getAttribute('data-testid')?'['+u.getAttribute('data-testid')+']':'')+(u.getAttribute('role')?'('+u.getAttribute('role')+')':''));u=u.parentElement}o.push('二维码在 '+path.join(' < '));
o.push('带 testid 的 '+[...document.querySelectorAll('#app [data-testid]')].map(x=>x.getAttribute('data-testid')).join(','));o.push('带 id 的 '+[...document.querySelectorAll('#app [id]')].map(x=>x.id).join(','));
return o.join('\\n')})()`;
const CASES = [0, 1, 2, 3, 4, 5, 6, 7].map((n) => ['看结构 ' + n, null, 0, 1, { dump: 1 }]);
(async () => {
  const all = await Promise.all(CASES.filter((c) => !ONLY || ONLY.test(c[0])).map(async ([name, how, off, after, opt], i) => {
    const log = []; let app; await z(i * 2500);
    try {
      const v = await fakeVpn(), home = path.join(OUT, 'p' + i), url = 'http://127.0.0.1:' + v.port; fs.mkdirSync(home, { recursive: true });
      app = await _electron.launch({ args: ['--no-sandbox', '--disable-gpu', APP], env: { ...process.env, XDG_CONFIG_HOME: home, https_proxy: url, http_proxy: url, no_proxy: 'localhost,127.0.0.1' }, timeout: 90000 });
      const page = () => app.windows().find((p) => /web\.whatsapp/.test(p.url()));
      const see = async () => { const p = page(); if (!p) return { 页: '没有 WhatsApp 页' }; return Promise.race([p.evaluate(LOOK).catch((e) => ({ 页: '读不到' })), z(4000).then(() => ({ 页: '没反应' }))]); };
      let t0 = Date.now(), r = {}; while (Date.now() - t0 < 90000 && !(r.qr && r.ref)) { await z(1000); r = await see(); }
      log.push('二维码出来 ' + Math.round((Date.now() - t0) / 1000) + ' 秒'); await z(6000); await page().evaluate('window.__m=1');
      if (opt.quiet) await page().evaluate(`window.addEventListener('message',(e)=>{if(e.data&&e.data.__wat==='net-back')e.stopImmediatePropagation()},true)`);
      if (opt.num) { await page().getByText(/使用电话号码登录|改用电话号码|Log in with phone number/i).last().click(); await z(4000); }
      log.push('登录页上有没有“我是谁”：' + await page().evaluate(`(()=>{const o={};try{const m=window.require('WAWebUserPrefsMeUser');for(const k of Object.keys(m))if(/^getMaybe/.test(k))try{o[k]=String(m[k]())}catch(e){o[k]='报错'}}catch(e){o.e=String(e).slice(0,60)}o.ls=Object.keys(localStorage).join(',').slice(0,400);return JSON.stringify(o)})()`));
      const shot = async (n) => { try { const b = await app.evaluate(async ({ BrowserWindow, session }) => (await BrowserWindow.getAllWindows().find((w) => w.webContents.session === session.fromPartition('persist:whatsapp')).webContents.capturePage()).toPNG().toString('base64')); fs.writeFileSync(path.join(OUT, n + '.png'), Buffer.from(b, 'base64')); } catch (e) { log.push('没拍到 ' + String(e).slice(0, 60)); } };
      let shots = 0;
      if (opt.dump) { log.push('【二维码页】\n' + await page().evaluate(DUMP)); await page().getByText(/使用电话号码登录|改用电话号码|Log in with phone number/i).last().click(); await z(5000); log.push('【号码页】\n' + await page().evaluate(DUMP)); await shot('num' + i); }
      const ids = []; let last = '', phase = '通', start = Date.now(), cut = 0, back = 0, good = 0, stale = 0;
      const id = (x) => { if (!x) return '无'; const h = crypto.createHash('sha1').update(x).digest('hex').slice(0, 5); if (!ids.includes(h)) ids.push(h); return '码' + (ids.indexOf(h) + 1); };
      const now = () => Math.round((Date.now() - start) / 1000); let oldRefs = [];
      if (how) { v.set(how); cut = Date.now(); phase = '断'; }
      while (Date.now() - start < (off + after) * 1000) {
        if (how && !back && Date.now() - cut > off * 1000) { oldRefs = ids.slice(); v.set('ok'); back = Date.now(); phase = '接上'; log.push('—— ' + now() + ' 秒：VPN 接上'); }
        r = await see(); const key = r.页 ? r.页 : [id(r.ref), r.qr ? '看得到码' : '没有码', r.load ? '转圈' : '', r.btn ? '按钮「' + r.btn + '」' : '', r.st + '/' + r.sm, r.m ? '' : '页面刷新过', r.wat ? '提示「' + r.wat + '」' : ''].filter(Boolean).join(' ');
        if (key !== last) { log.push(phase + ' ' + now() + ' 秒：' + key); last = key; }
        if (back && r.qr && !r.btn && !r.load && !good) { if (r.st === 'UNPAIRED' && !oldRefs.includes(ids[ids.length - 1])) good = Date.now(); else stale++; }
        const t = back ? (Date.now() - back) / 1000 : 0;
        if ((t > 5 && shots === 0) || (t > 45 && shots === 1) || (t > 120 && shots === 2)) { shots++; await shot(i + '_' + shots); log.push('   画面 ' + shots + '：' + await page().evaluate(`(()=>{const a=document.getElementById('app'),b=document.querySelector('.wsh-boot');return (a?a.innerText:'').replace(/\\s+/g,' ').slice(0,260)+' ｜进度条 '+!!(a&&a.querySelector('progress,[role=progressbar]'))+' ｜我们的提示 '+(b?b.innerText.replace(/\\n+/g,' '):'没有')})()`).catch(() => '读不到')); }
        await z(1000);
      }
      if (opt.num) { const n = page(); const box = n.locator('#app input[type=text],#app input[type=tel]').last(); log.push('还有号码框 ' + await box.count()); }
      if (how) log.push('结论：接上以后 ' + (good ? Math.round((good - back) / 1000) + ' 秒有新码' : '一直没有新码') + '；这中间旧码还露着 ' + stale + ' 秒');
    } catch (e) { log.push('出错 ' + String((e && e.stack) || e).slice(0, 500)); }
    try { await Promise.race([app.close(), z(5000)]); } catch (_) {}
    return '===== ' + name + '\n' + log.join('\n');
  }));
  fs.writeFileSync(path.join(OUT, 'log.txt'), all.join('\n\n')); process.exit(0);
})();
