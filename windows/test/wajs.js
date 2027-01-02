// 把 WhatsApp 网页公开的登录页和它的程序文件存一份（只读公开网页，不登录），在本地照着它的真实界面做测试用
const { chromium } = require('playwright-core');
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const OUT = process.env.OUT, z = (ms) => new Promise((r) => setTimeout(r, ms));
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36';
(async () => {
  const log = [], say = (x) => { log.push(x); console.log(String(x).slice(0, 300)); }, F = path.join(OUT, 'mods'); fs.mkdirSync(F, { recursive: true });
  const idx = {}, name = (u) => crypto.createHash('md5').update(u).digest('hex').slice(0, 16);
  const put = (u, type, body) => { if (idx[u]) return; idx[u] = { f: name(u), type, n: body.length }; fs.writeFileSync(path.join(F, name(u)), body); };
  try {
    const b = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] });
    const ctx = await b.newContext({ userAgent: UA, locale: 'zh-CN', viewport: { width: 1280, height: 860 }, serviceWorkers: 'block' });
    const p = await ctx.newPage(), jobs = [];
    p.on('response', (r) => { const u = r.url(); if (/^https:\/\/(web\.whatsapp\.com|static\.whatsapp\.net)\//.test(u) && r.status() === 200) jobs.push(r.body().then((x) => put(u, r.headers()['content-type'] || '', x)).catch(() => {})); });
    await p.goto('https://web.whatsapp.com/', { waitUntil: 'load', timeout: 90000 });
    for (let i = 0; i < 60 && !(await p.evaluate(`!!document.querySelector('[data-ref]')`).catch(() => false)); i++) await z(1000);
    await z(8000); await Promise.all(jobs);
    say('页面 ' + await p.evaluate(`document.title+' '+!!document.querySelector('[data-ref]')`));
    const urls = await p.evaluate(`(()=>{const s=new Set();const h=document.documentElement.innerHTML.replace(/\\\\\\//g,'/');for(const m of h.matchAll(/https:\\/\\/static\\.whatsapp\\.net\\/rsrc\\.php\\/[^"'\\\\\\s<>]+?\\.(?:js|css)[^"'\\\\\\s<>]*/g))s.add(m[0].replace(/&amp;/g,'&').replace(/\\\\u0026/g,'&'));return [...s]})()`);
    say('地址 ' + urls.length + '，已有 ' + Object.keys(idx).length);
    const names = await p.evaluate(`(()=>{try{return Object.keys(window.require('__debug').modulesMap)}catch(e){return [String(e)]}})()`); fs.writeFileSync(path.join(F, 'modules.txt'), names.join('\n')); say('模块 ' + names.length);
    await b.close().catch(() => {});
    const left = urls.filter((u) => !idx[u]); let k = 0;
    await Promise.all([...Array(16)].map(async () => { while (k < left.length) { const u = left[k++]; try { const r = await fetch(u, { headers: { 'user-agent': UA } }); if (r.ok) put(u, r.headers.get('content-type') || '', Buffer.from(await r.arrayBuffer())); } catch (e) {} } }));
    fs.writeFileSync(path.join(F, 'index.json'), JSON.stringify(idx)); say('存下 ' + Object.keys(idx).length + ' 个，共 ' + Math.round(Object.values(idx).reduce((a, x) => a + x.n, 0) / 1e6) + ' MB');
  } catch (e) { say('出错 ' + String((e && e.stack) || e)); }
  fs.writeFileSync(path.join(OUT, 'log.txt'), log.join('\n')); process.exit(0);
})();
