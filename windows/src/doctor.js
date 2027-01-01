// 「查原因」：进不去 WhatsApp、同步卡住时，一项一项试，告诉用户是哪一项不行、怎么办。
// 只看连不连得上，不登录、不收发内容
'use strict';
const fs = require('fs');

// 网站回什么都算通（拒绝、找不到也算）；一点回应都没有才算不通
// deps: fetch(url, opts) 用 WhatsApp 那个窗口的网络；net() 网络检查的结果；dir 资料放在哪
module.exports = ({ fetch, net, dir, timeout = 12000, now = Date.now }) => async function doctor() {
  const list = [];
  const add = (ok, name, tip) => list.push({ ok, name, tip: ok ? '' : tip });
  const reach = async (url) => {
    for (let i = 0; i < 2; i++) {
      try { return await fetch(url + '?wat=' + now(), { method: 'HEAD', credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(timeout) }); }
      catch (_) {} // 再试一次
    }
    return null;
  };
  const [web, media, files] = await Promise.all([reach('https://web.whatsapp.com/favicon.ico'), reach('https://mmg.whatsapp.net/'), reach('https://static.whatsapp.net/')]);
  if (!web) {
    const s = await net();
    const bad = s && s.level === 'bad';
    add(false, bad ? s.title : 'WhatsApp 连不上', bad ? s.detail : 'VPN 换个节点（香港、新加坡等）再试。');
  } else {
    add(true, 'WhatsApp 能连上');
    add(!!files, files ? '页面文件能下载' : '页面文件下载不了', '这个 VPN 节点不好用，页面会一直转圈。换个节点再刷新。');
    add(!!media, media ? '聊天记录能下载' : '聊天记录下载不了', '扫码后会卡在同步。VPN 换个节点，或者改成「全局模式」，再重新扫码。');
    const d = Date.parse((web.headers && web.headers.get && web.headers.get('date')) || '');
    if (d) {
      const off = Math.round(Math.abs(now() - d) / 60000);
      add(off < 3, off < 3 ? '电脑时间是准的' : '电脑时间差了 ' + (off < 120 ? off + ' 分钟' : Math.round(off / 60) + ' 小时'), '右键点电脑右下角的时间 →「调整日期和时间」→「立即同步」。');
    }
  }
  try {
    const f = await fs.promises.statfs(dir), gb = f.bavail * f.bsize / 1e9;
    add(gb > 1.5, gb > 1.5 ? 'C 盘空间够' : 'C 盘快满了，只剩 ' + gb.toFixed(1) + ' GB', '聊天记录存不下就同步不了。清一些东西，留出 5 GB 以上。');
  } catch (_) {}
  return { ok: list.every((x) => x.ok), list };
};
