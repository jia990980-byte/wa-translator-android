// 静态 IP：浏览器内核不支持带账号密码的 SOCKS5，这里在本机开一个小中转（只收本程序的连接）
const net = require('net');
const crypto = require('crypto');

const USER = 'wat';
const TOKEN = crypto.randomBytes(18).toString('hex');

function reader(sock) {
  let buf = Buffer.alloc(0);
  let want = null;
  const onData = (d) => { buf = Buffer.concat([buf, d]); pump(); };
  const pump = () => {
    if (!want) return;
    if (buf.length < want.n) return;
    const out = buf.subarray(0, want.n);
    buf = buf.subarray(want.n);
    const w = want; want = null; w.resolve(out);
  };
  sock.on('data', onData);
  return {
    read: (n) => new Promise((resolve, reject) => { want = { n, resolve, reject }; pump(); }),
    fail: (e) => { if (want) { want.reject(e); want = null; } },
    done: () => { sock.removeListener('data', onData); return buf; }
  };
}

// 经 SOCKS5（可带账号密码）连到目标网站
function open(proxy, host, port, timeout = 15000) {
  return new Promise((resolve, reject) => {
    const sock = net.connect(Number(proxy.port), proxy.host);
    const r = reader(sock);
    let done = false;
    const fail = (e) => { if (done) return; done = true; clearTimeout(timer); r.fail(e); sock.destroy(); reject(e); };
    const timer = setTimeout(() => fail(new Error('连接超时')), timeout);
    sock.on('error', (e) => fail(new Error('连不上代理服务器（' + e.code + '）')));
    sock.on('close', () => fail(new Error('代理服务器断开了连接')));
    sock.once('connect', async () => {
      try {
        const auth = !!proxy.user;
        sock.write(Buffer.from(auth ? [5, 2, 0, 2] : [5, 1, 0]));
        const m = await r.read(2);
        if (m[0] !== 5) throw new Error('这个地址不是 SOCKS5 代理');
        if (m[1] === 2) {
          const u = Buffer.from(proxy.user || ''), p = Buffer.from(proxy.pass || '');
          sock.write(Buffer.concat([Buffer.from([1, u.length]), u, Buffer.from([p.length]), p]));
          const a = await r.read(2);
          if (a[1] !== 0) throw new Error('代理账号或密码不对');
        } else if (m[1] !== 0) throw new Error('代理要求账号密码');
        const h = Buffer.from(host);
        sock.write(Buffer.concat([Buffer.from([5, 1, 0, 3, h.length]), h, Buffer.from([port >> 8, port & 255])]));
        const rep = await r.read(4);
        if (rep[1] !== 0) throw new Error('代理连不上目标网站（代码 ' + rep[1] + '）');
        const len = rep[3] === 1 ? 4 : rep[3] === 4 ? 16 : (await r.read(1))[0];
        await r.read(len + 2);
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
