// 静态 IP：浏览器内核不支持带账号密码的 SOCKS5，这里在本机开一个小中转（只收本程序的连接）。
// 很多 VPN 只开“系统代理”：直接去连静态 IP 并不会走 VPN，在国内会被掐断，所以有系统代理就经它去连。
const net = require('net');
const crypto = require('crypto');

const USER = 'wat';
const TOKEN = crypto.randomBytes(18).toString('hex');

function reader(sock) {
  let buf = Buffer.alloc(0);
  let want = null;
  const pump = () => {
    if (!want) return;
    const n = want.size(buf);
    if (n < 0) { if (buf.length > 16384) { const w = want; want = null; w.reject(new Error('代理回应异常')); } return; }
    const out = buf.subarray(0, n);
    buf = buf.subarray(n);
    const w = want; want = null; w.resolve(out);
  };
  const onData = (d) => { buf = Buffer.concat([buf, d]); pump(); };
  sock.on('data', onData);
  const take = (size) => new Promise((resolve, reject) => { want = { size, resolve, reject }; pump(); });
  return {
    read: (len) => take((b) => (b.length >= len ? len : -1)),
    head: () => take((b) => { const i = b.indexOf('\r\n\r\n'); return i < 0 ? -1 : i + 4; }),
    fail: (e) => { if (want) { want.reject(e); want = null; } },
    done: () => { sock.removeListener('data', onData); return buf; }
  };
}

const fatal = (m) => Object.assign(new Error(m), { fatal: true }); // 账号密码这类错误：换条路走也一样

// 在已经连上代理 p 的 sock 上握手，让它接到 host:port
async function hello(sock, r, p, host, port) {
  if (!p.socks) {
    const auth = p.user ? 'Proxy-Authorization: Basic ' + Buffer.from(p.user + ':' + p.pass).toString('base64') + '\r\n' : '';
    sock.write('CONNECT ' + host + ':' + port + ' HTTP/1.1\r\nHost: ' + host + ':' + port + '\r\n' + auth + '\r\n');
    const m = (await r.head()).toString('latin1').match(/^HTTP\/\d(?:\.\d)? (\d{3})/);
    if (!m) throw new Error('这个地址不是 HTTP 代理');
    if (m[1] === '407') throw fatal(p.user ? '代理账号或密码不对' : '这个代理需要账号密码');
    if (m[1] !== '200') throw new Error('代理拒绝访问这个网站（' + m[1] + '）');
    return;
  }
  sock.write(Buffer.from(p.user ? [5, 2, 0, 2] : [5, 1, 0]));
  const m = await r.read(2);
  if (m[0] !== 5) throw new Error('这个地址不是 SOCKS5 代理');
  if (m[1] === 2) {
    const u = Buffer.from(p.user || ''), pw = Buffer.from(p.pass || '');
    sock.write(Buffer.concat([Buffer.from([1, u.length]), u, Buffer.from([pw.length]), pw]));
    if ((await r.read(2))[1] !== 0) throw fatal('代理账号或密码不对');
  } else if (m[1] !== 0) throw fatal('代理要求账号密码');
  const h = Buffer.from(host);
  sock.write(Buffer.concat([Buffer.from([5, 1, 0, 3, h.length]), h, Buffer.from([port >> 8, port & 255])]));
  const rep = await r.read(4);
  if (rep[1] !== 0) throw new Error('代理连不上目标网站（代码 ' + rep[1] + '）');
  const len = rep[3] === 1 ? 4 : rep[3] === 4 ? 16 : (await r.read(1))[0];
  await r.read(len + 2);
}

// 走一条路连一次：via 有值就先经电脑的系统代理转到静态 IP
function attempt(proxy, via, host, port, timeout) {
  return new Promise((resolve, reject) => {
    const first = via || proxy;
    const sock = net.connect(Number(first.port), first.host);
    const r = reader(sock);
    let done = false;
    const fail = (e) => { if (done) return; done = true; clearTimeout(timer); r.fail(e); sock.destroy(); reject(e); };
    const timer = setTimeout(() => fail(new Error('连接超时')), timeout);
    sock.on('error', (e) => fail(Object.assign(new Error((e.code === 'ECONNRESET' || e.code === 'EPIPE' ? '代理服务器把连接掐断了（' : '连不上代理服务器（') + e.code + '）'), { code: e.code })));
    sock.on('close', () => fail(new Error('代理服务器断开了连接')));
    sock.once('connect', async () => {
      try {
        if (via) {
          try { await hello(sock, r, via, proxy.host, Number(proxy.port)); }
          catch (e) { e.fatal = false; throw e; } // 系统代理这一段不通，可以改直连
        }
        await hello(sock, r, proxy, host, port);
        done = true;
        clearTimeout(timer);
        const rest = r.done();
        sock.removeAllListeners('close');
        sock.removeAllListeners('error');
        sock.on('error', () => sock.destroy());
        if (rest.length) sock.unshift(rest);
        resolve(sock);
      } catch (e) { fail(e); }
    });
  });
}

// 经静态 IP 代理连到目标网站。proxy.via() 返回电脑的系统代理（VPN），有就先经它走，不通再直连
let lastVia = true;
async function open(proxy, host, port, timeout = 15000) {
  const via = proxy.via ? await proxy.via() : null;
  const routes = !via ? [null] : lastVia ? [via, null] : [null, via];
  const errors = [];
  for (const v of routes) {
    try {
      const sock = await attempt(proxy, v, host, port, timeout);
      lastVia = !!v;
      sock.watVia = !!v;
      return sock;
    } catch (e) {
      e.hadVia = !!via;
      if (e.fatal) throw e;
      errors[v ? 0 : 1] = e;
    }
  }
  // 两条路都不通：报经 VPN 那条的原因；要是系统代理本身就没开着，报直连的
  const [byVia, direct] = errors;
  const badAddr = (e) => !!e && /ECONNREFUSED|ENOTFOUND/.test(e.code || '');
  throw direct && (!byVia || badAddr(direct) || badAddr(byVia)) ? direct : byVia;
}

let server = null;
function stop() { if (server) { server.close(); server = null; } }

// 本机中转：只认带随机口令的 CONNECT 请求
function start(proxy) {
  stop();
  const expected = 'basic ' + Buffer.from(USER + ':' + TOKEN).toString('base64');
  server = net.createServer((client) => {
    client.on('error', () => client.destroy());
    let head = Buffer.alloc(0);
    const onHead = async (d) => {
      head = Buffer.concat([head, d]);
      const end = head.indexOf('\r\n\r\n');
      if (end < 0) { if (head.length > 16384) client.destroy(); return; }
      client.removeListener('data', onHead);
      client.pause();
      const lines = head.subarray(0, end).toString('latin1').split('\r\n');
      const rest = head.subarray(end + 4);
      head = Buffer.alloc(0);
      const m = lines[0].match(/^CONNECT\s+\[?([^\]\s]+?)\]?:(\d+)\s/i);
      const auth = lines.map((l) => l.match(/^proxy-authorization:\s*(.+)$/i)).find(Boolean);
      if (!m) { client.end('HTTP/1.1 405 Method Not Allowed\r\n\r\n'); return; }
      if (!auth || auth[1].replace(/^basic/i, 'basic').trim() !== expected) {
        client.end('HTTP/1.1 407 Proxy Authentication Required\r\nProxy-Authenticate: Basic realm="wat"\r\nContent-Length: 0\r\nConnection: close\r\n\r\n');
        return;
      }
      try {
        const up = await open(proxy, m[1], Number(m[2]));
        if (client.destroyed) return up.destroy(); // 等的时候页面已经不要了，别占着静态 IP 的连接数
        for (const s of [client, up]) { s.setNoDelay(true); s.setKeepAlive(true, 30000); } // 长时间没消息时，线路断了能早点发现
        client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
        if (rest.length) up.write(rest);
        client.pipe(up);
        up.pipe(client);
        client.on('close', () => up.destroy());
        up.on('close', () => client.destroy());
        client.resume();
      } catch (_) { client.end('HTTP/1.1 502 Bad Gateway\r\nContent-Length: 0\r\n\r\n'); }
    };
    client.on('data', onHead);
  });
  return new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => resolve(server.address().port));
  });
}

module.exports = { open, start, stop, USER, TOKEN, running: () => !!server };
