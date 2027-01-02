// 云端手机：在 App 里打模拟电话。网页换成假的 WhatsApp 通话页，翻译代码、App 原生部分都是真的。用法：node pcall.js 场景…
const { execSync } = require("child_process"), http = require("http"), https = require("https"), fs = require("fs"), crypto = require("crypto"), WebSocket = require("ws");
const D = __dirname + "/", OUT = D + "out/"; fs.mkdirSync(OUT, { recursive: true });
const z = (ms) => new Promise((r) => setTimeout(r, ms));
const get = (u) => new Promise((ok, no) => http.get(u, (r) => { let b = ""; r.on("data", (d) => (b += d)); r.on("end", () => ok(b)); }).on("error", no));
const ali = (m, p, b) => new Promise((ok, no) => { const q = https.request({ host: "127.0.0.1", port: 9443, path: p, method: m, rejectUnauthorized: false, headers: { "content-type": "application/json" } }, (r) => { let s = ""; r.on("data", (d) => (s += d)); r.on("end", () => ok(JSON.parse(s || "{}"))); }); q.on("error", no); q.end(b ? JSON.stringify(b) : undefined); });
const wav = (t) => { const b = fs.readFileSync(D + "wav/" + crypto.createHash("md5").update(t).digest("hex").slice(0, 12) + ".npy"); return b.subarray(10 + b.readUInt16LE(8)); };
(async () => {
  const pid = execSync("adb shell pidof com.wat.translator").toString().trim();
  execSync(`adb forward tcp:9333 localabstract:webview_devtools_remote_${pid}`);
  const pages = JSON.parse(await get("http://127.0.0.1:9333/json")).filter((p) => p.type === "page");
  const ver = JSON.parse(await get("http://127.0.0.1:9333/json/version")); console.log("网页组件", ver.Browser);
  const ws = new WebSocket(pages[0].webSocketDebuggerUrl, { perMessageDeflate: false, maxPayload: 1 << 30 }); await new Promise((r) => ws.on("open", r));
  let id = 0; const wait = new Map();
  const send = (method, params) => new Promise((ok) => { const i = ++id; wait.set(i, ok); ws.send(JSON.stringify({ id: i, method, params: params || {} })); });
  ws.on("message", (m) => {
    const r = JSON.parse(m);
    if (r.id) { const f = wait.get(r.id); wait.delete(r.id); return f && f(r); }
    if (r.method === "Runtime.exceptionThrown") console.log("页面报错:", String(((r.params.exceptionDetails.exception || {}).description) || r.params.exceptionDetails.text).slice(0, 300));
    if (r.method !== "Fetch.requestPaused") return;
    const u = new URL(r.params.request.url), rid = r.params.requestId;
    const reply = (code, type, body) => send("Fetch.fulfillRequest", { requestId: rid, responseCode: code, responseHeaders: [{ name: "content-type", value: type }, { name: "access-control-allow-origin", value: "*" }], body: Buffer.from(body).toString("base64") });
    if (u.pathname === "/say") reply(200, "application/octet-stream", wav(u.searchParams.get("t")));
    else if (u.pathname === "/") reply(200, "text/html; charset=utf-8", fs.readFileSync(D + "page.html"));
    else reply(r.params.request.method === "HEAD" ? 200 : 404, "text/plain", "");
  });
  const J = async (c) => { const r = await send("Runtime.evaluate", { expression: c, awaitPromise: true, returnByValue: true, userGesture: true }); const x = r.result || {}; if (x.exceptionDetails) throw new Error(((x.exceptionDetails.exception || {}).description) || x.exceptionDetails.text); return (x.result || {}).value; };
  await send("Network.enable"); await send("Network.setBypassServiceWorker", { bypass: true }); await send("Runtime.enable"); await send("Page.enable");
  await send("Fetch.enable", { patterns: [{ urlPattern: "https://web.whatsapp.com/*" }] });
  const SC = JSON.parse(fs.readFileSync(D + "sc.json", "utf8")), say = (l) => (l || []).map((x) => ({ ...x, u: "https://web.whatsapp.com/say?t=" + encodeURIComponent(x.t) }));
  for (const name of process.argv.slice(2).filter((x) => SC[x])) {
    const s = SC[name]; await ali("POST", "/ctl", s.ali || {});
    await send("Page.navigate", { url: "https://web.whatsapp.com/?" + Date.now() }); await z(2500);
    for (let i = 0; i < 40 && !(await J("document.documentElement.classList.contains('wat-app')&&!!window.__watDiag&&!!window.__call&&!!window.__T").catch(() => 0)); i++) await z(300);
    await J("localStorage.removeItem('__wat_cv_bad_mine');localStorage.removeItem('__wat_cv_bad_cust');0"); if (s.open) await J("__open(" + JSON.stringify(s.open) + ")"); await z(1500);
    const o = { ...s.call, mine: say(s.call.mine), cust: say(s.call.cust), ringTalk: say(s.call.ringTalk) }, t0 = Date.now();
    for (const ms of s.shots || []) setTimeout(() => { try { execSync(`adb exec-out screencap -p > ${OUT}${name}_${ms}.png`); } catch (_) {} }, ms);
    let r; try { r = await J("__call(" + JSON.stringify(o) + ")"); } catch (e) { console.log(name, "出错", String(e).slice(0, 400)); continue; }
    fs.writeFileSync(OUT + name + ".heard.pcm", Buffer.from(r.heard, "base64"));
    r.sent.forEach((e, i) => fs.writeFileSync(OUT + name + ".sent" + i + ".pcm", Buffer.from(e.b, "base64"))); r.ear.forEach((e, i) => fs.writeFileSync(OUT + name + ".ear" + i + ".pcm", Buffer.from(e.b, "base64")));
    await z(800); const logs = JSON.parse(await J("window.WatNative?WatNative.storageGet():'{}'")).callLogs || [];
    fs.writeFileSync(OUT + name + ".json", JSON.stringify({ ...r, heard: undefined, sent: r.sent.map((e) => ({ at: e.at, sr: e.sr })), ear: r.ear.map((e) => ({ at: e.at })), log: await ali("GET", "/log"), t0, rec: logs[0], sc: s }, null, 1));
    console.log(name, "录好了", Math.round((Date.now() - t0) / 1000) + "秒");
  }
  process.exit(0);
})().catch((e) => { console.log("ERR", e); process.exit(1); });
