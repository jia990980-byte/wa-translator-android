// 静态 IP / 网络检查：每分钟悄悄连一次，掉线或变慢时告诉用户，并说清楚是 VPN 断了还是静态 IP 连不上。
// 只看连不连得上，不登录、不收发内容
'use strict';
const net = require('net');
const tls = require('tls');

const TIMES = { every: 60000, retry: 8000, down: 15000, slow: 4000, slowN: 3, timeout: 12000 };

// deps: config() 静态 IP 设置；socks；direct(ms) 没用静态 IP 时怎么测；emit(state) 状态变了；alert(kind, state) 掉线、恢复
module.exports = ({ config, socks, direct, emit, alert, enabled = () => true, times = {} }) => {
  const T = { ...TIMES, ...times };
  let state = { level: 'wait', proxy: false, ms: 0, title: '正在检查网络', detail: '', at: 0 };
  let timer = null, busy = null, gen = 0, fails = 0, slows = 0, down = false, quietTill = 0;

  const set = (s) => { state = { ...state, ...s, at: Date.now() }; emit(state); return state; };
  const shake = (sock, host) => new Promise((resolve, reject) => {
    const t = tls.connect({ socket: sock, servername: host }, () => { t.destroy(); resolve(); });
    t.setTimeout(T.timeout, () => t.destroy(new Error('连接超时')));
    t.once('error', (e) => { sock.destroy(); reject(e); });
    t.once('close', () => reject(new Error('连接断开了')));
  });
  const tcp = (host, port) => new Promise((resolve) => {
    const s = net.connect(Number(port), host);
    const end = (ok) => { clearTimeout(t); s.destroy(); resolve(ok); };
    const t = setTimeout(() => end(false), 5000);
    s.once('connect', () => end(true));
    s.once('error', () => end(false));
  });
  const probe = async (c) => {
    const t0 = Date.now();
    if (!c.on) await direct(T.timeout);
    else await shake(await socks.open(c, 'web.whatsapp.com', 443, T.timeout), 'web.whatsapp.com');
    return Date.now() - t0;
  };

  // 掉线了，看断在哪一段。测 VPN 时连的是谷歌，不用本机 IP 去碰 WhatsApp
  async function why(c, err) {
    const m = String((err && err.message) || err);
    if (/账号/.test(m)) return ['静态 IP 的账号或密码不对', '到「设置 → 静态 IP」里重新填，照服务商给的复制，别带空格。'];
    const online = await tcp('www.baidu.com', 443);
    if (!online) return ['电脑没有网', '先看 Wi-Fi 或网线。'];
    if (!c.on) return ['连不上 WhatsApp', 'VPN 可能断了，或者节点不好用。打开 VPN 软件看一下，换个节点试试。'];
    const via = c.via ? await c.via() : null;
    if (via && !await tcp(via.host, via.port)) return ['VPN 断了', 'VPN 软件没有开，或者退出了。重新打开 VPN 就好。'];
    let vpn = true;
    try {
      const s = via ? await socks.open({ ...via, via: null }, 'www.google.com', 443, 8000)
        : await new Promise((ok, no) => { const x = net.connect(443, 'www.google.com', () => ok(x)); x.once('error', no); x.setTimeout(8000, () => { x.destroy(); no(new Error('连接超时')); }); });
      await shake(s, 'www.google.com');
    } catch (_) { vpn = false; }
    return vpn ? ['静态 IP 掉线了', 'VPN 是好的，是静态 IP 连不上。先在 VPN 里换个节点；还不行，就问静态 IP 服务商是不是过期了。']
      : ['VPN 断了', 'VPN 连不出去。打开 VPN 软件看一下，换个节点（香港、新加坡等）试试。'];
  }

  async function run() {
    const my = gen, c = config();
    const on = !!(c.on && c.host && c.port);
    c.on = on;
    if (c.via === undefined) c.via = null;
    try {
      const ms = await probe(c);
      if (my !== gen) return;
      fails = 0;
      slows = ms > T.slow ? slows + 1 : 0;
      const slow = slows >= T.slowN;
      const was = down;
      down = false;
      set({ level: slow ? 'slow' : 'ok', proxy: on, ms, title: (on ? '静态 IP ' : '网络') + (slow ? '很慢' : '正常'), detail: slow ? '发消息和收消息都会慢。在 VPN 里换个节点试试。' : '' });
      if (was) alert('up', state);
      return next(T.every);
    } catch (e) {
      if (my !== gen) return;
      fails++;
      slows = 0;
      if (Date.now() < quietTill) return next(T.retry); // 电脑刚睡醒，网还没连好
      if (fails < 2) return next(T.retry); // 断一下不算，再试一次
      const [title, detail] = await why(c, e);
      if (my !== gen) return;
      const first = !down;
      down = true;
      set({ level: 'bad', proxy: on, ms: 0, title, detail });
      if (first) alert('down', state);
      return next(T.down);
    }
  }
  function next(ms) { clearTimeout(timer); timer = setTimeout(check, ms); }
  function check() {
    clearTimeout(timer);
    if (!enabled()) return Promise.resolve(state.level === 'off' ? state : set({ level: 'off', title: '没有开检查', detail: '', ms: 0 }));
    if (!busy) { const p = busy = run().finally(() => { if (busy === p) busy = null; }); }
    return busy.then(() => state);
  }
  return {
    state: () => state,
    // 用户点了「再测一次」：马上给结果，不等第二次
    test() { if (!busy) fails = Math.max(fails, 1); return check(); },
    // 静态 IP 设置改了：从头测
    reset() { gen++; busy = null; fails = slows = 0; down = false; set({ level: 'wait', title: '正在检查网络', detail: '', ms: 0 }); return check(); },
    wake() { quietTill = Date.now() + 25000; fails = 0; next(6000); },
    stop() { gen++; clearTimeout(timer); }
  };
};
