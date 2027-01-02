// 看 WhatsApp 网页打电话时怎么用麦克风、怎么放声音、通话有哪几种状态（只读它公开的网页代码，给模拟测试用）
const { _electron } = require('playwright-core');
const fs = require('fs'), path = require('path');
const OUT = process.env.OUT, APP = process.env.APP;
const z = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const log = []; const say = (x) => log.push(x);
  try {
    const home = path.join(OUT, 'pj'); fs.mkdirSync(home, { recursive: true });
    const app = await _electron.launch({ args: ['--no-sandbox', '--disable-gpu', APP], env: { ...process.env, XDG_CONFIG_HOME: home }, timeout: 90000 });
    const page = () => app.windows().find((p) => /web\.whatsapp/.test(p.url()));
    for (let i = 0; i < 90 && !(page() && await page().evaluate(`!!document.querySelector('[data-ref]')`).catch(() => false)); i++) await z(1000);
    await z(8000);
    const urls = await page().evaluate(`(()=>{const s=new Set(performance.getEntriesByType('resource').map(e=>e.name).filter(n=>/rsrc\\.php.*\\.js/.test(n)));
      const h=document.documentElement.innerHTML.replace(/\\\\\\//g,'/');for(const m of h.matchAll(/https:\\/\\/static\\.whatsapp\\.net\\/rsrc\\.php\\/[^"'\\\\\\s<>]+?\\.js[^"'\\\\\\s<>]*/g))s.add(m[0].replace(/&amp;/g,'&'));return [...s]})()`);
    const names = await page().evaluate(`(()=>{try{return Object.keys(window.require('__debug').modulesMap).filter(n=>/(Voip|Call(?!back)|Ringtone|Ringback|MicroPhone|Microphone|AudioDevice|MediaDevice|GetUserMedia)/i.test(n)).slice(0,1500)}catch(e){return [String(e)]}})()`);
    say('脚本 ' + urls.length + ' 个；和通话有关的模块 ' + names.length + ' 个'); say(names.join(' '));
    await app.close().catch(() => {});
    const files = []; let k = 0;
    await Promise.all([...Array(12)].map(async () => { while (k < urls.length) { const u = urls[k++]; try { files.push([u, await (await fetch(u)).text()]); } catch (e) { files.push([u, '']); } } }));
    say('读到 ' + files.filter((f) => f[1]).length + ' 个，共 ' + Math.round(files.reduce((a, f) => a + f[1].length, 0) / 1e6) + ' MB');
    fs.mkdirSync(path.join(OUT, 'mods'), { recursive: true });
    const want = /getUserMedia|echoCancellation|autoGainControl|noiseSuppression|MediaStreamTrackProcessor|createMediaStreamSource|AudioWorkletNode|ringback|Ringback|setMicrophone|\.enabled\s*=|CallState|getAudioTracks/;
    let n = 0;
    for (const [u, t] of files) {
      // 每个模块一段：__d("名字",[依赖],(function...),编号);
      for (const part of t.split(/(?=__d\(")/)) {
        const m = part.match(/^__d\("([^"]+)"/); if (!m) continue;
        if (/(Voip|Call|Ring|Mic|AudioDevice|MediaDevice|UserMedia|AudioWorklet|AudioCapture|AudioPlay)/.test(m[1]) && want.test(part) || /getUserMedia|echoCancellation|MediaStreamTrackProcessor/.test(part)) { n++; fs.appendFileSync(path.join(OUT, 'mods', 'all.txt'), '\n\n######## ' + m[1] + '  (' + part.length + ')\n' + part.slice(0, 60000)); }
      }
    }
    say('存下 ' + n + ' 个模块');
  } catch (e) { say('出错 ' + String((e && e.stack) || e)); }
  fs.writeFileSync(path.join(OUT, 'log.txt'), log.join('\n')); process.exit(0);
})();
