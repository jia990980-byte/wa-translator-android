// 云端试跑：打开 WhatsApp、设置页、通话记录页，记下结果和截图（不登录、不填任何账号）
const fs = require('fs');
const path = require('path');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

module.exports = async ({ dir, app, store, T, bgWin, openSettings, openCalls, openDocs, windows, askBg, waErrors, rates, watch }) => {
  const wa = T.wa(), waWin = T.win();
  const out = { ok: false, errors: waErrors, console: [] };
  const write = () => fs.writeFileSync(path.join(dir, 'status.json'), JSON.stringify(out, null, 1));
  fs.mkdirSync(dir, { recursive: true });
  for (const w of [wa, bgWin.webContents, waWin.webContents]) w.on('console-message', (e) => { if (/error|warning/.test(String(e.level)) && /wat|翻译|Uncaught|preload/i.test(e.message)) out.console.push(e.message.slice(0, 300)); });
  wa.on('preload-error', (_, p, err) => out.errors.push('preload-error ' + p + ' ' + err.message));
  bgWin.webContents.on('preload-error', (_, p, err) => out.errors.push('preload-error ' + p + ' ' + err.message));
  try {
    await sleep(45000);
    out.wa = await wa.executeJavaScript(`({
      url: location.href, title: document.title, contentScript: document.documentElement.dataset.watContent || '',
      pageHook: !!window.__watPageHook, notifyHook: !!window.__watNotify, sharedArrayBuffer: typeof SharedArrayBuffer, rail: !!document.querySelector('.wsh-rail'),
      crossOriginIsolated: self.crossOriginIsolated, loginQr: !!document.querySelector('canvas'),
      text: document.body.innerText.replace(/\\s+/g, ' ').slice(0, 300)
    })`);
    // 后台页能不能回消息（没有 Key 时应当回一句“请先填写”）
    out.bg = await askBg({ type: 'translate', text: 'smoke test', target: 'zh-CN' });
    // 银行牌价读没读到（只记录，不影响结果：云端可能连不上银行网站）
    const fx = await rates();
    out.fx = { ok: fx.ok, usd: fx.ok && 1 / fx.rates.USD, bank: fx.bank };
    // 网络检查能不能跑出结果
    const nw = await watch.reset();
    out.net = { level: nw.level, ms: nw.ms, title: nw.title };
    if (!/^(ok|slow|bad)$/.test(nw.level)) out.errors.push('网络检查没有结果 ' + JSON.stringify(out.net));
    // 款式图片：建一个小文件夹，看读不读得到、缩略图出不出得来
    const cdir = path.join(dir, 'cat');
    fs.mkdirSync(path.join(cdir, 'ABS'), { recursive: true });
    fs.copyFileSync(path.join(__dirname, '..', 'build', 'icon.png'), path.join(cdir, 'ABS', 'A101.png'));
    store.set({ catDir: cdir });
    const cat = require('./catalog')({ store: () => store, nativeImage: require('electron').nativeImage });
    const cl = await cat.list(), ct = await cat.thumb('ABS/A101.png'), cr = await cat.read(['ABS/A101.png', '../status.json']);
    out.cat = { n: cl.items.length, thumb: ct.length, read: cr.files.length, bad: cr.bad.length };
    if (cl.items.length !== 1 || ct.length < 500 || cr.files.length !== 1 || cr.bad.length !== 1) out.errors.push('款式图片读取不对 ' + JSON.stringify(out.cat));
    const now = Date.now() - 600000;
    store.set({ callLogs: [{ id: 'c' + now, name: 'Alh Test（示例）', pn: '2348012345678', country: '尼日利亚', start: now, end: now + 185000,
      lines: [{ t: now + 3000, kind: 'cust', src: 'How much is the 20 inch suitcase per carton?', trans: '20寸行李箱一箱多少钱？' }, { t: now + 12000, kind: 'mine', src: '一箱六个，三百美金。', trans: 'Six pieces per carton, 300 US dollars.' }],
      summary: { need: '20 寸行李箱', qty: '50 箱', price: '一箱（6 个）300 美元', todo: '确认交期' } }] });
    // 主窗口实拍（未登录，只有登录二维码）
    waWin.showInactive();
    const snap = async (wc, name, must) => {
      let err;
      for (let i = 0; i < 4; i++) { await sleep(1500); try { fs.writeFileSync(path.join(dir, name + '.png'), (await wc.capturePage()).toPNG()); return true; } catch (e) { err = e; } }
      if (must) throw err;
      return String(err);
    };
    await snap(wa, 'wa', true);
    await snap(waWin.webContents, 'tabs', true);
    out.tabs = await waWin.webContents.executeJavaScript("[...document.querySelectorAll('nav [data-id]')].map((b) => b.innerText).join('|')");
    if (out.tabs.split('|').length !== 4) out.errors.push('标签不对 ' + out.tabs);
    // 第二个 WhatsApp、Messenger、飞机：云端没有登录，只看打不打得开、我们的代码进没进去
    out.more = {};
    for (const id of ['wa2', 'fb1', 'tg1']) {
      T.go(id);
      const wc = T.view(id).webContents, fails = [];
      wc.on('did-fail-load', (_, code, desc, url, isMain) => { if (isMain) fails.push(desc + ' ' + code + ' ' + url); });
      wc.on('did-navigate', (_, url, code) => fails.push(code + ' ' + url.slice(0, 80)));
      await sleep(id === 'wa2' ? 30000 : 15000);
      if (/^chrome-error/.test(wc.getURL()) || fails.some((x) => /ERR_/.test(x))) { T.reload(); await sleep(15000); }
      const r = out.more[id] = await wc.executeJavaScript("({ url: location.host + location.pathname, on: document.documentElement.dataset.watFb || document.documentElement.dataset.watContent || '', notify: !!window.__watNotify, leak: typeof window.__watPrice + typeof window.WatNative })").catch((e) => ({ err: String(e) }));
      r.shot = await snap(wc, id);
      r.nav = fails;
      // 网页没打开时，用不带任何设置的连接再试一次：也连不上就是云端电脑的网络问题，不算软件的错
      if (r.on !== '1') r.plain = await require('electron').net.fetch(id === 'tg1' ? 'https://web.telegram.org/k/' : 'https://example.com/', { signal: AbortSignal.timeout(15000) }).then((x) => x.status + ' ' + x.url, (e) => String(e));
      if (id === 'tg1' && /Error/.test(r.plain || '')) { out.console.push('云端连不上飞机：' + r.plain); continue; }
      if (r.on !== '1' || r.leak !== 'undefinedundefined') out.errors.push(id + ' 的翻译代码没有进到网页里');
    }
    T.go('wa1');
    openSettings();
    openCalls();
    const docsWin = openDocs();
    await sleep(6000);
    const { setWin, callsWin } = windows();
    for (const [name, w] of [['settings', setWin], ['calls', callsWin], ['docs', docsWin]]) {
      w.showInactive();
      await sleep(1500);
      fs.writeFileSync(path.join(dir, name + '.png'), (await w.webContents.capturePage()).toPNG());
    }
    out.ok = !!(out.wa.contentScript && out.wa.pageHook && out.wa.rail && !out.errors.length);
  } catch (e) { out.errors.push(String((e && e.stack) || e)); }
  write();
  app.exit(0);
};
