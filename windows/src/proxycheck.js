// 静态 IP 测试：经代理连一次 WhatsApp，再查出口 IP。返回给用户看的结果（✅ / ⚠️ / ❌ 开头）
const tls = require('tls');
const socks = require('./socks');

const tunnel = (c, host, timeout = 15000) => socks.open(c, host, 443, timeout);

function secure(sock, host) {
  return new Promise((resolve, reject) => {
    const t = tls.connect({ socket: sock, servername: host }, () => resolve(t));
    t.setTimeout(15000, () => t.destroy(new Error('连接超时')));
    t.once('error', (e) => { sock.destroy(); reject(Object.assign(e, { tls: true })); });
  });
}

async function get(c, host) {
  const s = await secure(await tunnel(c, host), host);
  return new Promise((resolve, reject) => {
    let data = '';
    s.on('data', (d) => { data += d; if (data.length > 16384) s.destroy(); });
    s.on('error', reject);
    s.on('close', () => {
      const i = data.indexOf('\r\n\r\n');
      if (i < 0 || !/^HTTP\/1\.\d 200 /.test(data)) return reject(new Error('查询失败'));
      resolve(data.slice(i + 4).trim());
    });
    s.write('GET / HTTP/1.0\r\nHost: ' + host + '\r\nUser-Agent: Mozilla/5.0\r\nConnection: close\r\n\r\n');
  });
}

// 别人看到的是哪个 IP（顺带查国家）。查不到返回空
async function exitIp(c) {
  try {
    const o = JSON.parse(await get(c, 'api.country.is'));
    let name = '';
    try { name = o.country ? new Intl.DisplayNames(['zh-CN'], { type: 'region' }).of(o.country) : ''; } catch (_) {}
    if (o.ip) return o.ip + (name ? '（' + name + '）' : '');
  } catch (_) {}
  try {
    const ip = await get(c, 'api.ipify.org');
    if (/^[0-9a-fA-F.:]{3,45}$/.test(ip)) return ip;
  } catch (_) {}
  return '';
}

async function once(c) {
  const t0 = Date.now();
  const raw = await tunnel(c, 'web.whatsapp.com');
  const viaText = raw.watVia ? '连接方式：经电脑 VPN → 静态 IP' : '连接方式：直接连静态 IP';
  (await secure(raw, 'web.whatsapp.com')).destroy();
  const sec = ((Date.now() - t0) / 1000).toFixed(1);
  const ip = await exitIp(c);
  return '✅ 连接成功，能打开 WhatsApp（' + sec + ' 秒）\n' + (ip ? '出口 IP：' + ip : '出口 IP 这次没查到，不影响使用') + '\n' + viaText;
}

function reason(e) {
  const m = String((e && e.message) || e);
  const all = m + ' ' + ((e && e.code) || '');
  if (m.includes('账号或密码')) return m + '（照服务商给的复制，别带空格）';
  if (e && e.tls) return '代理连上了，但打开 WhatsApp 失败（加密握手不通），换一个节点或问服务商';
  if (/掐断|断开了连接/.test(m)) {
    return m + '\n' + (e.hadVia
      ? '经电脑 VPN 和直连两种都试过了。先给 VPN 换个节点（香港、新加坡等）再测；还不行就问静态 IP 服务商：是否过期、要不要把你的 IP 加白名单。'
      : '没找到电脑的系统代理，现在是直连。请在 VPN 软件里打开“系统代理”或“TUN（虚拟网卡）模式”再测；还不行就问静态 IP 服务商：是否过期、要不要加 IP 白名单。');
  }
  if (/ECONNREFUSED|ENOTFOUND|EHOSTUNREACH|ENETUNREACH/.test(all)) return '连不上代理服务器：检查地址和端口；电脑 VPN 要开着';
  if (/超时|ETIMEDOUT/.test(all)) return '连接超时：检查地址和端口；电脑 VPN 要开着（很多静态 IP 在国内直连不了）';
  if (/[\u4e00-\u9fa5]/.test(m)) return m;
  return '代理连不上：' + m;
}

module.exports = async function check(c) {
  if (!c.host || !c.port) return '❌ 请先填写代理地址和端口';
  try {
    return await once(c);
  } catch (e) {
    // 像是类型选错了：换另一种试一下
    if (!e.fatal && /不是|掐断|断开了连接|连接超时/.test(String(e.message))) {
      try {
        (await tunnel({ ...c, socks: !c.socks }, 'web.whatsapp.com', 8000)).destroy();
        return '⚠️ 类型选错了：上面改选 ' + (c.socks ? 'HTTP' : 'SOCKS5') + '，再点一次测试';
      } catch (_) {}
    }
    return '❌ ' + reason(e);
  }
};
