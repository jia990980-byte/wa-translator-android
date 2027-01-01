// 在真的 Windows 上检查已发布的安装包：装好、打开真的 WhatsApp 登录页，把登录相关的都点一遍。
// 不登录、不填真账号、不发布。结果和截图加密后存到 wincheck 分支
const { _electron } = require('playwright-core');
const { execFileSync, spawn } = require('child_process');
const fs = require('fs'), path = require('path');
const OUT = process.env.OUT, SETUP = process.env.SETUP;
const z = (ms) => new Promise((r) => setTimeout(r, ms));
const log = [], say = (k, v) => { log.push(k + ': ' + (typeof v === 'string' ? v : JSON.stringify(v))); console.log(log[log.length - 1]); fs.writeFileSync(path.join(OUT, 'log.txt'), log.join('\n')); };
const ONLY = process.env.ONLY ? new RegExp(process.env.ONLY) : null; // 只跑其中几项
const step = async (name, f) => { if (ONLY && !ONLY.test(name)) return; const t = Date.now(); try { await f(); } catch (e) { say('✗ ' + name, String((e && e.stack) || e).slice(0, 700)); } say('—', name + ' 用了 ' + Math.round((Date.now() - t) / 1000) + ' 秒'); };
const find = (dir, name) => { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const p = path.join(dir, e.name); if (e.isDirectory()) { const r = find(p, name); if (r) return r; } else if (e.name === name) return p; } return ''; };
const REG = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings';
const vpn = (dead) => { if (dead) execFileSync('reg', ['add', REG, '/v', 'ProxyServer', '/t', 'REG_SZ', '/d', '127.0.0.1:9', '/f']); execFileSync('reg', ['add', REG, '/v', 'ProxyEnable', '/t', 'REG_DWORD', '/d', dead ? '1' : '0', '/f']); };
const install = () => execFileSync(SETUP, ['/S'], { timeout: 240000 });

(async () => {
  install(); await z(4000);
  const exe = find(path.join(process.env.LOCALAPPDATA, 'Programs'), 'WA-translator.exe');
  say('装在', exe.replace(process.env.USERPROFILE, '~'));
  try { execFileSync('taskkill', ['/IM', 'WA-translator.exe', '/F']); } catch (_) {}
  await z(2000);
  let app, wa;
  const launch = async () => {
    app = await _electron.launch({ executablePath: exe, timeout: 90000 });
    app.process().stderr.on('data', (d) => { const s = String(d); if (/Uncaught|TypeError|ReferenceError|翻译脚本/.test(s)) say('程序报错', s.slice(0, 400)); });
    await app.evaluate(({ dialog }) => {
      globalThis.__dlg = [];
      dialog.showMessageBox = (w, o) => { const opt = o || w, rec = { message: opt.message, detail: opt.detail, open: true }; globalThis.__dlg.push(rec); return new Promise((r) => { rec.pick = (i) => { rec.open = false; r({ response: i }); }; if (opt.signal) opt.signal.addEventListener('abort', () => { rec.open = false; r({ response: -1 }); }); }); };
    });
  };
  const dlg = () => app.evaluate(() => globalThis.__dlg.map((d) => ({ m: d.message, d: d.detail, open: d.open })));
  const pick = (i) => app.evaluate((_, n) => { const d = globalThis.__dlg[globalThis.__dlg.length - 1]; d.pick(n); }, i);
  const wins = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map((w) => ({ id: w.id, url: w.webContents.getURL().replace(/^file:.*\//, 'file:'), see: w.isVisible(), title: w.getTitle() })));
  const waId = async () => (await app.evaluate(({ BrowserWindow, session }) => BrowserWindow.getAllWindows().find((w) => w.webContents.session === session.fromPartition('persist:whatsapp')).id));
  // 不等页面加载完就能看：加载中途也要知道屏幕上是什么
  const J = (code) => app.evaluate(({ BrowserWindow, session }, c) => BrowserWindow.getAllWindows().find((w) => w.webContents.session === session.fromPartition('persist:whatsapp')).webContents.mainFrame.executeJavaScript(c), code);
  const shot = async (name, id) => { try { const b = await app.evaluate(async ({ BrowserWindow }, i) => (await BrowserWindow.fromId(i).webContents.capturePage()).toPNG().toString('base64'), id || await waId()); fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from(b, 'base64')); } catch (e) { say('没拍到 ' + name, String(e).slice(0, 80)); } };
  const LOOK = `(()=>{const a=document.getElementById('app'),b=document.querySelector('.wsh-boot'),t=document.getElementById('t');const q=document.querySelector('#app canvas');let see='';if(q){const r=q.getBoundingClientRect();let n=0,ok=0;for(let x=5;x<r.width;x+=14)for(let y=5;y<r.height;y+=14){n++;if(document.elementFromPoint(r.left+x,r.top+y)===q||(document.elementFromPoint(r.left+x,r.top+y)||{}).closest?.('[data-ref]'))ok++}see=Math.round(ok/n*100)+'%'}return JSON.stringify({页:location.protocol==='file:'?'等待页 '+(t?t.textContent+'/'+document.getElementById('p').textContent:''):location.href,二维码露出:see,我们的提示:b?[...b.querySelectorAll(':scope > p')].filter(p=>!p.hidden).map(p=>p.textContent).join():'没有',字:a?a.innerText.replace(/\\s+/g,' ').slice(0,90):''})})()`;
  const look = async () => { try { return JSON.parse(await J(LOOK)); } catch (e) { return { 页: '读不到 ' + String(e).slice(0, 80) }; } };
  const until = async (f, ms) => { const t = Date.now(); while (Date.now() - t < ms) { const r = await look(); if (f(r)) return { 秒: +((Date.now() - t) / 1000).toFixed(1), ...r }; await z(400); } return { 没等到: Math.round(ms / 1000) + ' 秒', ...(await look()) }; };
  const QR = (r) => !!r.二维码露出;
  const page = () => app.windows().find((p) => /web\.whatsapp/.test(p.url()));
  const net = () => J(`(document.querySelector('.wsh-net')||{title:''}).title+' | '+((document.querySelector('.wsh-netbar')||{innerText:'没有横条'}).innerText||'').replace(/\\n/g,' ')`).catch(() => '');

  await step('第一次打开', async () => {
    const t = Date.now(); await launch();
    say('程序起来', Math.round((Date.now() - t) / 100) / 10 + ' 秒'); say('最先看到', await look());
    say('二维码出来', await until(QR, 90000)); await z(3000);
    say('窗口', await wins()); await shot('1二维码');
  });
  await step('设置页：填错的 Key', async () => {
    const w = (await wins()).find((x) => /settings/.test(x.url)); say('第一次自动开设置', !!w); if (!w) return;
    const p = app.windows().find((x) => /settings/.test(x.url()));
    await p.fill('#aliKey', 'sk-testtesttesttest'); await p.fill('#aliWorkspace', 'ws-testabcd1234'); await p.click('#testAli'); await z(12000);
    say('测试结果', (await p.textContent('#aliOut')).replace(/\n/g, ' | ')); await shot('2设置', w.id);
    await p.evaluate(() => document.querySelectorAll('details').forEach((d) => { d.open = true; })); await z(500);
    await p.fill('#proxyHost', '203.0.113.9:1080:u1:p1'); await p.click('#testProxy'); await z(32000);
    say('静态 IP 填错', (await p.textContent('#proxyOut')).replace(/\n/g, ' | ')); say('版本', await p.textContent('#ver'));
    await p.click('#done').catch(() => {}); await z(1500); say('点完成后窗口', (await wins()).map((x) => x.url));
  });
  await step('填了静态 IP 但没打开：不该刷新', async () => {
    await until((r) => r.我们的提示 !== '没有', 15000); await J(`window.__m=7`); await app.evaluate(({ ipcMain }) => { ipcMain.emit('open-settings'); }); await z(2500);
    const p = app.windows().find((x) => /settings/.test(x.url())); await p.evaluate(() => document.querySelectorAll('details').forEach((d) => { d.open = true; })); await p.fill('#proxyHost', '203.0.113.77'); await p.fill('#proxyPort', '1081'); await p.click('#done'); await z(4000);
    say('没刷新', await J(`window.__m===7`));
  });
  await step('查原因', async () => {
    say('登录页', await until((r) => r.我们的提示 !== '没有', 20000)); await shot('3登录页');
    await page().locator('.wsh-boot-why').click(); await z(9000);
    say('结果', await J(`document.querySelector('.wsh-boot-list').innerText.replace(/\\n+/g,' ')`)); say('二维码', await look()); await shot('3查原因');
    await page().locator('.wsh-boot-x').click(); await z(300); say('知道了 关掉', await J(`document.querySelector('.wsh-boot-list').hidden`));
  });
  await step('窗口缩小，二维码有没有被挡', async () => {
    for (const [w, h] of [[1000, 640], [820, 560]]) { await app.evaluate(({ BrowserWindow, session }, [a, b]) => BrowserWindow.getAllWindows().find((x) => x.webContents.session === session.fromPartition('persist:whatsapp')).setContentSize(a, b), [w, h]); await z(1500); await page().locator('.wsh-boot-why').click(); await z(6000); say(w + 'x' + h, (await look()).二维码露出); await shot('3窗口' + w); await J(`(document.querySelector('.wsh-boot-x')||{click(){}}).click()`); }
    await app.evaluate(({ BrowserWindow, session }) => BrowserWindow.getAllWindows().find((x) => x.webContents.session === session.fromPartition('persist:whatsapp')).setContentSize(1000, 680)); await z(800);
  });
  await step('号码登录页放 200 秒', async () => {
    await J(`window.__m=1`); await page().getByText(/使用电话号码登录|Log in with phone number/i).last().click(); await z(5000);
    say('打开后', await look()); say('有号码框', await J(`!!document.querySelector('#app input[type=text],#app input[type=tel]')`)); await shot('4号码登录'); await z(200000);
    say('200 秒后', await look()); say('没被刷新', await J(`window.__m===1`)); say('还有号码框', await J(`!!document.querySelector('#app input[type=text],#app input[type=tel]')`));
    await page().getByText(/二维码登录|QR code/i).last().click(); say('回到二维码', await until(QR, 20000));
  });
  await step('清空重登', async () => {
    await J(`localStorage.setItem('wat_test','1');document.querySelector('.wsh-boot-reset').click()`); await z(900); say('问一遍', (await dlg()).slice(-1)); await pick(0);
    await z(700); say('0.7 秒后', await look()); await shot('5清空中');
    say('二维码重新出来', await until(QR, 90000)); say('旧登录', await J(`localStorage.getItem('wat_test')||'已清'`));
  });
  await step('开着时 VPN 断了，再接上', async () => {
    vpn(true); await app.evaluate(({ session }) => session.fromPartition('persist:whatsapp').closeAllConnections()); await z(75000);
    say('断了 75 秒', await look()); say('网络小圆点', await net()); await shot('6断开');
    await page().locator('.wsh-boot-why').click(); await z(30000); await shot('6断开查原因'); say('断开时查原因', await J(`document.querySelector('.wsh-boot-list').innerText.replace(/\\n+/g,' ')`)); await J(`document.querySelector('.wsh-boot-x').click()`);
    const REF = `(document.querySelector('[data-ref]')||{dataset:{}}).dataset.ref||''`, SOCK = `(()=>{try{return String(window.require('WAWebSocketModel').Socket.state)}catch(e){return '读不到'}})()`;
    const old = await J(REF); say('断开时 WhatsApp 的状态', await page().evaluate(SOCK)); vpn(false); const t0 = Date.now(); let back = '';
    while (Date.now() - t0 < 170000 && !back) { await z(2500); const s = Math.round((Date.now() - t0) / 1000), r = await J(REF), v = await look(); if (s > 18 && s < 22) await shot('6接上20秒'); if (r && r !== old && v.二维码露出) back = s + ' 秒'; }
    say('VPN 接上后，新二维码回来用了', back || '170 秒还没回来'); say('WhatsApp 的状态', await page().evaluate(SOCK)); say('网络小圆点', await net()); await shot('6接上');
  });
  await step('软件比 VPN 先打开', async () => {
    await app.evaluate(({ app }) => app.quit()).catch(() => {}); await z(4000); vpn(true); await launch(); await z(1500); say('刚打开', await look()); await z(25000); say('25 秒', await look()); say('弹窗', (await dlg()).slice(-1)); await shot('6没开VPN');
    await z(60000); say('85 秒', await look()); vpn(false); await shot('6没开VPN久'); say('弹窗', (await dlg()).slice(-1)); say('VPN 开了以后自己进去', await until(QR, 240000)); say('弹窗还开着几个', (await dlg()).filter((d) => d.open).length);
  });
  await step('对比：VPN 接上后多久恢复', async () => {
    const REF = `(document.querySelector('[data-ref]')||{dataset:{}}).dataset.ref||''`, SOCK = `(()=>{try{return String(window.require('WAWebSocketModel').Socket.state)}catch(e){return '读不到'}})()`;
    const setWatch = async (on) => { await app.evaluate(({ ipcMain }) => { ipcMain.emit('open-settings'); }); await z(2500); const p = app.windows().find((x) => /settings/.test(x.url())); await p.evaluate((v) => { document.querySelectorAll('details').forEach((d) => { d.open = true; }); const c = document.getElementById('netWatch'); if (c.checked !== v) c.click(); }, on); await z(800); await p.click('#done').catch(() => {}); await z(2000); };
    for (const on of [false, true, false, true]) {
      await setWatch(on); await until(QR, 30000); await z(on ? 20000 : 3000);
      const old = await J(REF), kind = await J('location.pathname'); vpn(true); await app.evaluate(({ session }) => session.fromPartition('persist:whatsapp').closeAllConnections()); await z(90000);
      const st = await page().evaluate(SOCK), dot = on ? await net() : ''; vpn(false); const t0 = Date.now(); let back = '';
      while (Date.now() - t0 < 200000 && !back) { await z(1500); const r = await J(REF).catch(() => ''), v = await look(); if (r && r !== old && v.二维码露出) back = Math.round((Date.now() - t0) / 1000) + ' 秒'; }
      say((on ? '开着「网通了马上重连」' : '关掉') + '，页面 ' + kind + '，断开时状态 ' + st + (dot ? '，' + dot.slice(0, 12) : ''), '恢复用了 ' + (back || '200 秒还没恢复'));
      if (!back) { await J('location.reload()'); await until(QR, 60000); }
    }
  });
  await step('页面崩溃', async () => {
    await app.evaluate(({ BrowserWindow, session }) => BrowserWindow.getAllWindows().find((w) => w.webContents.session === session.fromPartition('persist:whatsapp')).webContents.forcefullyCrashRenderer());
    await z(1500); say('自己恢复', await until(QR, 60000));
  });
  await step('关窗口到右下角，再打开', async () => {
    await app.evaluate(({ BrowserWindow, session }) => BrowserWindow.getAllWindows().find((w) => w.webContents.session === session.fromPartition('persist:whatsapp')).close());
    await z(1500); say('关掉后', (await wins()).filter((w) => w.see).map((w) => w.title));
    spawn(exe, [], { detached: true, stdio: 'ignore' }).unref(); await z(6000); say('再点图标', (await wins()).filter((w) => w.see).map((w) => w.title)); say('没重新加载', await look());
  });
  await step('别的窗口', async () => {
    await J(`document.querySelector('.wsh-rail [data-p="set"]').click()`).catch(() => {}); await z(1500);
    for (const [n, c] of [['单证', 'open-docs'], ['通话记录', 'open-calls']]) await app.evaluate(({ ipcMain }, x) => { ipcMain.emit(x, {}); }, c);
    await z(5000); const ws = await wins(); say('窗口', ws.map((w) => w.title + ' ' + w.url)); for (const w of ws) if (/docs|calls/.test(w.url)) await shot('7' + (/docs/.test(w.url) ? '单证' : '通话'), w.id);
  });
  await step('占用', async () => { await z(20000); await app.evaluate(({ app }) => app.getAppMetrics()); await z(10000); const m = await app.evaluate(({ app }) => app.getAppMetrics().map((x) => ({ t: x.type, mb: Math.round(x.memory.workingSetSize / 1024), cpu: +x.cpu.percentCPUUsage.toFixed(1) }))); say('占用', { 内存MB: m.reduce((a, x) => a + x.mb, 0), 处理器: +m.reduce((a, x) => a + x.cpu, 0).toFixed(1) + '%', 细: m }); });
  await step('退出再打开，资料还在', async () => {
    const dir = await app.evaluate(({ app }) => app.getPath('userData')); await app.evaluate(({ app }) => app.quit()).catch(() => {}); await z(5000);
    const d = JSON.parse(fs.readFileSync(path.join(dir, 'data.json'), 'utf8')); say('Key 加密存着', String(d.aliKey).startsWith('enc:')); d.crm = { 'pn:1': { name: '老客户' } }; fs.writeFileSync(path.join(dir, 'data.json'), JSON.stringify(d));
    await launch(); say('再次打开', await until(QR, 90000)); await z(3000);
    say('设置页没有再弹', !(await wins()).some((w) => /settings/.test(w.url)));
    // 开着的时候直接装新版
    install(); await z(8000); let alive = true; try { await app.evaluate(() => 1); } catch (_) { alive = false; }
    say('开着时盖着装：旧的关掉了', !alive); try { execFileSync('taskkill', ['/IM', 'WA-translator.exe', '/F']); } catch (_) {} await z(3000);
    await launch(); say('装完再打开', await until(QR, 90000)); const e = JSON.parse(fs.readFileSync(path.join(dir, 'data.json'), 'utf8')); say('客户资料', e.crm); say('文件', fs.readdirSync(dir).filter((x) => /^data/.test(x)));
    await app.evaluate(({ app }) => app.quit()).catch(() => {});
  });
  try { vpn(false); } catch (_) {}
  say('全部', '跑完'); process.exit(0);
})().catch((e) => { say('中断', String((e && e.stack) || e)); process.exit(0); });
setTimeout(() => { say('中断', '超时'); process.exit(0); }, 33 * 60000);
