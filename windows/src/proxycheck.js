// 静态 IP 测试：经代理连一次 WhatsApp，再查出口 IP。返回给用户看的结果（✅ / ⚠️ / ❌ 开头）
const http = require('http');
const tls = require('tls');
const socks = require('./socks');

function tunnel(c, host, timeout = 15000) {
  if (c.socks) return socks.open(c, host, 443, timeout);
  return new Promise((resolve, reject) => {
    const headers = c.user ? { 'Proxy-Authorization': 'Basic ' + Buffer.from(c.user + ':' + c.pass).toString('base64') } : {};
    const req = http.request({ host: c.host, port: Number(c.port), method: 'CONNECT', path: host + ':443', headers, timeout });
    req.on('connect', (res, sock) => {
      if (res.statusCode === 200) { sock.setTimeout(0); resolve(sock); return; }
      sock.destroy();
      reject(new Error(res.statusCode === 407 ? (c.user ? '代理账号或密码不对' : '这个代理需要账号密码') : '代理拒绝访问这个网站（' + res.statusCode + '）'));
    });
    req.on('timeout', () => req.destroy(new Error('连接超时')));
    req.on('error', (e) => reject(/hang up|Parse Error/i.test(e.message) || e.code === 'ECONNRESET' ? new Error('这个地址不是 HTTP 代理') : e));
    req.end();
  });
}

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
  (await secure(await tunnel(c, 'web.whatsapp.com'), 'web.whatsapp.com')).destroy();
  const sec = ((Date.now() - t0) / 1000).toFixed(1);
  const ip = await exitIp(c);
  return '✅ 连接成功，能打开 WhatsApp（' + sec + ' 秒）\n' + (ip ? '出口 IP：' + ip : '出口 IP 这次没查到，不影响使用');
}

function reason(e) {
  const m = String((e && e.message) || e);
  const all = m + ' ' + ((e && e.code) || '');
  if (m.includes('账号或密码')) return m + '（照服务商给的复制，别带空格）';
  if (e && e.tls) return '代理连上了，但打开 WhatsApp 失败（加密握手不通），换一个节点或问服务商';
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
    if (/不是|断开了连接|连接超时/.test(String(e.message)) && !/代理服务器（/.test(e.message)) {
      try {
        (await tunnel({ ...c, socks: !c.socks }, 'web.whatsapp.com', 8000)).destroy();
        return '⚠️ 类型选错了：上面改选 ' + (c.socks ? 'HTTP' : 'SOCKS5') + '，再点一次测试';
      } catch (_) {}
    }
    return '❌ ' + reason(e);
  }
};
