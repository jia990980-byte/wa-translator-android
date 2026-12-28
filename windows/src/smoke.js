// 云端试跑：打开 WhatsApp、设置页、通话记录页，记下结果和截图（不登录、不填任何账号）
const fs = require('fs');
const path = require('path');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

module.exports = async ({ dir, app, store, waWin, bgWin, openSettings, openCalls, openDocs, windows, askBg, waErrors, rates }) => {
  const out = { ok: false, errors: waErrors, console: [] };
  const write = () => fs.writeFileSync(path.join(dir, 'status.json'), JSON.stringify(out, null, 1));
  fs.mkdirSync(dir, { recursive: true });
  for (const w of [waWin, bgWin]) w.webContents.on('console-message', (e) => { if (/error|warning/.test(String(e.level)) && /wat|翻译|Uncaught|preload/i.test(e.message)) out.console.push(e.message.slice(0, 300)); });
  waWin.webContents.on('preload-error', (_, p, err) => out.errors.push('preload-error ' + p + ' ' + err.message));
  bgWin.webContents.on('preload-error', (_, p, err) => out.errors.push('preload-error ' + p + ' ' + err.message));
  try {
    await sleep(45000);
    out.wa = await waWin.webContents.executeJavaScript(`({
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
    const now = Date.now() - 600000;
    store.set({ callLogs: [{ id: 'c' + now, name: 'Alh Test（示例）', pn: '2348012345678', country: '尼日利亚', start: now, end: now + 185000,
      lines: [{ t: now + 3000, kind: 'cust', src: 'How much is the 20 inch suitcase per carton?', trans: '20寸行李箱一箱多少钱？' }, { t: now + 12000, kind: 'mine', src: '一箱六个，三百美金。', trans: 'Six pieces per carton, 300 US dollars.' }],
      summary: { need: '20 寸行李箱', qty: '50 箱', price: '一箱（6 个）300 美元', todo: '确认交期' } }] });
    // 主窗口实拍（未登录，只有登录二维码）
    waWin.showInactive();
    await sleep(1500);
    fs.writeFileSync(path.join(dir, 'wa.png'), (await waWin.webContents.capturePage()).toPNG());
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
