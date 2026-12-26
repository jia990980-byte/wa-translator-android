// 在 App 的网页里运行一段代码并打印结果（通过 Chrome 调试协议，只在 wat_debug 启动时可用）
const { execSync } = require("child_process");
const http = require("http");
const WebSocket = require("ws");
const code = process.argv[2] || "document.title";
let pid = "";
try { pid = execSync("adb shell pidof com.wat.translator").toString().trim(); } catch (e) {}
if (!pid) { console.log("App 没在运行"); process.exit(0); }
try { execSync(`adb forward tcp:9333 localabstract:webview_devtools_remote_${pid}`); } catch (e) {}
http.get("http://127.0.0.1:9333/json", res => {
  let b = ""; res.on("data", d => b += d); res.on("end", () => {
    let pages = [];
    try { pages = JSON.parse(b).filter(p => p.type === "page"); } catch (e) {}
    // PAGE=网址里的一段：要操作别的页面（比如单证页）时指定
    const want = process.env.PAGE || "whatsapp";
    const pg = pages.find(p => p.url.includes(want)) || (process.env.PAGE ? null : pages[0]);
    if (!pg) { console.log("没找到网页"); process.exit(0); }
    const ws = new WebSocket(pg.webSocketDebuggerUrl);
    ws.on("open", () => ws.send(JSON.stringify({ id: 1, method: "Runtime.evaluate", params: { expression: code, awaitPromise: true, returnByValue: true } })));
    ws.on("message", m => {
      const r = JSON.parse(m);
      if (r.id !== 1) return;
      const res = r.result || {};
      if (res.exceptionDetails) console.log("出错: " + ((res.exceptionDetails.exception || {}).description || res.exceptionDetails.text));
      else { const v = (res.result || {}).value; console.log(typeof v === "string" ? v : JSON.stringify(v, null, 1)); }
      ws.close(); process.exit(0);
    });
  });
}).on("error", e => { console.log("连不上网页调试: " + e.message); process.exit(0); });
setTimeout(() => { console.log("超时"); process.exit(0); }, 25000);
