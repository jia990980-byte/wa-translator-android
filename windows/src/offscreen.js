// 隐藏的扩展页面：和阿里云的同传 WebSocket 连接放在这里（这里打开的连接能由扩展加上 Authorization 请求头）。
// Key 不在这里，也不进 WhatsApp 页面：后台设置好请求头规则后只把地址告诉这里。
function aliSessionBody(st, lang, voice, clone, vad) {
  const v = clone ? "default" : (voice && voice !== "clone" ? voice : "Tina");
  const session = {
    output_modalities: ["text", "audio"],
    translation: { language: lang }
  };
  if (st === "flat") session.voice = v;
  else session.audio = { input: { format: { type: "pcm", sample_rate: 16000 } }, output: { voice: v } };
  // 一路只有一个人说话：不用阿里云默认的「分辨好几个人」（停 3 秒才算说完），停 0.7 秒就算一句
  if (vad && st !== "flat") session.audio.input.turn_detection = { type: "server_vad", silence_duration_ms: 700 };
  if (clone) { session.enable_voice_clone = true; session.voice_clone_options = { frequency: "once" }; }
  return session;
}

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== "ali-ws") return;
  let sock = null, closed = false, live = false, attempts = [], attempt = -1, cfgTimer = 0, finishing = false;
  let opts = null;
  const send = (o) => { try { if (sock && sock.readyState === 1) sock.send(JSON.stringify({ event_id: "event_" + Date.now() + Math.random().toString(36).slice(2, 8), ...o })); } catch (_) {} };
  const toPage = (o) => { try { port.postMessage(o); } catch (_) {} };
  // 这一路同传用了多少，断开时报一次给记账
  let used = null, sentSec = 0, reported = false;
  const report = () => {
    if (reported || (!used && !sentSec)) return;
    reported = true;
    try { chrome.runtime.sendMessage({ type: "ali-usage", usage: used, sec: sentSec }); } catch (_) {}
  };
  const close = () => {
    if (closed) return;
    report();
    closed = true;
    clearTimeout(cfgTimer);
    try { sock && sock.close(); } catch (_) {}
  };
  const nextConfig = () => {
    clearTimeout(cfgTimer);
    attempt++;
    const a = attempts[attempt];
    if (!a) return false;
    if (attempt > 0 && attempts[0].clone && !a.clone) toPage({ t: "note", text: "原声克隆不可用，改用默认音色 Tina" });
    send({ type: "session.update", session: aliSessionBody(a.st, opts.lang, opts.voice, a.clone, a.vad) });
    toPage({ t: "stage", text: "已发送配置（写法 " + (attempt + 1) + "/" + attempts.length + "），等 session.updated" });
    cfgTimer = setTimeout(() => { if (!live && !closed && !nextConfig()) { toPage({ t: "error", error: "阿里云不接受配置" }); close(); } }, 6000);
    return true;
  };

  // 一个地址连不上（或 7 秒没反应）就换另一个
  const connect = (urls, i) => {
    let ws;
    try { ws = new WebSocket(urls[i]); } catch (e) { toPage({ t: "error", error: "连不上阿里云：" + e.message }); return; }
    sock = ws;
    let opened = false, moved = false;
    const other = () => {
      if (opened || moved || closed || finishing || i + 1 >= urls.length) return false;
      moved = true;
      clearTimeout(openTimer);
      try { ws.close(); } catch (_) {}
      toPage({ t: "stage", text: "换备用地址连接阿里云" });
      connect(urls, i + 1);
      return true;
    };
    // 最后一个地址还连不上：多半是阿里云那边同时连接数已满（上一路还没释放）
    const openTimer = setTimeout(() => {
      if (!opened && !closed && !other()) { toPage({ t: "error", error: "阿里云没有接受新连接（网络不通，或同时连接数已满，稍后会自动重试）" }); close(); }
    }, i + 1 < urls.length ? 7000 : 12000);
    ws.onopen = () => {
      opened = true;
      clearTimeout(openTimer);
      toPage({ t: "stage", text: "已连上，等 session.created" });
      try { chrome.runtime.sendMessage({ type: "ali-good", host: new URL(urls[i]).hostname }); } catch (_) {}
    };
    ws.onclose = (e) => {
      if (moved || other()) return;
      clearTimeout(openTimer);
      clearTimeout(cfgTimer);
      report();
      if (!closed && !finishing) toPage({ t: "error", error: opened ? "和阿里云的连接断了（" + (e.code || "") + (e.reason ? " " + e.reason : "") + "）" : "连不上阿里云（网络不通，或 Key、业务空间 ID 不对）" });
      toPage({ t: "closed" });
      closed = true;
    };
    ws.onmessage = (msg) => {
      if (ws !== sock) return;
      let ev;
      try { ev = JSON.parse(msg.data); } catch (_) { return; }
      const t = ev.type;
      if (t === "response.audio.delta") { toPage({ t: "audio", b64: ev.delta || "" }); return; }
      if (t === "response.audio.done" || t === "response.done") toPage({ t: "adone" }); // 这一句的声音到齐了
      if (t === "response.done" && ev.response && ev.response.usage) used = ev.response.usage;
      if (t === "session.created") { if (attempt < 0) nextConfig(); }
      else if (t === "session.updated") {
        if (!live) { live = true; clearTimeout(cfgTimer); toPage({ t: "live", style: attempts[attempt] && attempts[attempt].st }); }
      } else if (t === "error") {
        const er = ev.error || {};
        if (!live && attempt >= 0 && nextConfig()) return;
        const text = [er.code, er.message].filter(Boolean).join("：") || "阿里云返回错误";
        const why = typeof aliWhy === "function" ? aliWhy(0, er) : "";
        // 已经在同传了：小错误不断开（真断了连接会自己关，再重连）；到时长、额度这类才断
        if (live && !/internal|expired|timeout|quota|limit|arrear|denied|unauthor/i.test(text)) { toPage({ t: "stage", text: "同传中（阿里云提示：" + text.slice(0, 60) + "）" }); return; }
        toPage({ t: "error", error: why || text });
        return;
      } else if (t === "session.finished") { close(); return; }
      // 字幕等其它事件原样转给页面（不含音频）
      if (/transcription|transcript|response\.text/.test(t || "")) toPage({ t: "ev", ev });
    };
  };

  port.onMessage.addListener(async (m) => {
    if (!m) return;
    if (m.t === "start") {
      opts = m;
      const styles = m.style === "flat" ? ["flat", "nested"] : ["nested", "flat"];
      attempts = m.voice === "clone" ? styles.map((st) => ({ st, clone: true })).concat(styles.map((st) => ({ st, clone: false }))) : styles.map((st) => ({ st, clone: false }));
      if (m.smooth) attempts = attempts.filter((a) => a.st !== "flat").map((a) => ({ ...a, vad: true })).concat(attempts);
      if (m.voice === "clone") attempts.sort((a, b) => (b.clone ? 1 : 0) - (a.clone ? 1 : 0));
      let urls;
      try {
        const r = await chrome.runtime.sendMessage({ type: "ali-ws-url" });
        if (!r || !r.ok) throw new Error((r && r.error) || "没有收到响应");
        urls = r.urls || [r.url];
      } catch (e) { toPage({ t: "error", error: e.message }); return; }
      if (closed) return;
      toPage({ t: "stage", text: "连接阿里云" });
      connect(urls, 0);
    } else if (m.t === "audio") {
      if (live) {
        send({ type: "input_audio_buffer.append", audio: m.b64 });
        sentSec += ((m.b64 || "").length * 0.75) / 32000; // 16kHz 16 位单声道
      }
    } else if (m.t === "stop") {
      finishing = true;
      if (live) { send({ type: "session.finish" }); setTimeout(close, 4000); } else close();
    }
  });
  port.onDisconnect.addListener(() => {
    if (finishing && !live) return close();
    finishing = true;
    if (live) { send({ type: "session.finish" }); setTimeout(close, 4000); } else close();
  });
});

