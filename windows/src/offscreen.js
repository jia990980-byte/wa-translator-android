// 隐藏的扩展页面：和阿里云的同传 WebSocket 连接放在这里（这里打开的连接能由扩展加上 Authorization 请求头）。
// Key 不在这里，也不进 WhatsApp 页面：后台设置好请求头规则后只把地址告诉这里。
function aliSessionBody(st, lang, voice, clone) {
  const v = clone ? "default" : (voice && voice !== "clone" ? voice : "Tina");
  const session = {
    output_modalities: ["text", "audio"],
    translation: { language: lang }
  };
  if (st === "flat") session.voice = v;
  else session.audio = { input: { format: { type: "pcm", sample_rate: 16000 } }, output: { voice: v } };
  if (clone) { session.enable_voice_clone = true; session.voice_clone_options = { frequency: "once" }; }
  return session;
}

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== "ali-ws") return;
  let sock = null, closed = false, live = false, attempts = [], attempt = -1, cfgTimer = 0, finishing = false;
  let opts = null;
  const send = (o) => { try { if (sock && sock.readyState === 1) sock.send(JSON.stringify({ event_id: "event_" + Date.now() + Math.random().toString(36).slice(2, 8), ...o })); } catch (_) {} };
  const toPage = (o) => { try { port.postMessage(o); } catch (_) {} };
  const close = () => {
    if (closed) return;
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
    send({ type: "session.update", session: aliSessionBody(a.st, opts.lang, opts.voice, a.clone) });
    toPage({ t: "stage", text: "已发送配置（写法 " + (attempt + 1) + "/" + attempts.length + "），等 session.updated" });
    cfgTimer = setTimeout(() => { if (!live && !closed && !nextConfig()) { toPage({ t: "error", error: "阿里云不接受配置" }); close(); } }, 6000);
    return true;
  };

  port.onMessage.addListener(async (m) => {
    if (!m) return;
    if (m.t === "start") {
      opts = m;
      const styles = m.style === "flat" ? ["flat", "nested"] : ["nested", "flat"];
      attempts = m.voice === "clone" ? styles.map((st) => ({ st, clone: true })).concat(styles.map((st) => ({ st, clone: false }))) : styles.map((st) => ({ st, clone: false }));
      let url;
      try {
        const r = await chrome.runtime.sendMessage({ type: "ali-ws-url" });
        if (!r || !r.ok) throw new Error((r && r.error) || "没有收到响应");
        url = r.url;
      } catch (e) { toPage({ t: "error", error: e.message }); return; }
      if (closed) return;
      toPage({ t: "stage", text: "连接阿里云" });
      try { sock = new WebSocket(url); } catch (e) { toPage({ t: "error", error: "连不上阿里云：" + e.message }); return; }
      let opened = false;
      // 12 秒还没连上：多半是阿里云那边同时连接数已满（上一路还没释放）
      const openTimer = setTimeout(() => {
        if (!opened && !closed) { toPage({ t: "error", error: "阿里云没有接受新连接（同时连接数可能已满，稍后会自动重试）" }); close(); }
      }, 12000);
      sock.onopen = () => { opened = true; clearTimeout(openTimer); toPage({ t: "stage", text: "已连上，等 session.created" }); };
      sock.onerror = () => { if (!opened) toPage({ t: "error", error: "连不上阿里云（Key、业务空间 ID 或网络有问题）" }); };
      sock.onclose = (e) => {
        clearTimeout(cfgTimer);
        if (!closed && !finishing) toPage({ t: "error", error: opened ? "和阿里云的连接断了（" + (e.code || "") + (e.reason ? " " + e.reason : "") + "）" : "阿里云拒绝连接（" + (e.code || "") + "），请检查 Key 和业务空间 ID" });
        toPage({ t: "closed" });
        closed = true;
      };
      sock.onmessage = (msg) => {
        let ev;
        try { ev = JSON.parse(msg.data); } catch (_) { return; }
        const t = ev.type;
        if (t === "response.audio.delta") { toPage({ t: "audio", b64: ev.delta || "" }); return; }
        if (t === "session.created") { if (attempt < 0) nextConfig(); }
        else if (t === "session.updated") {
          if (!live) { live = true; clearTimeout(cfgTimer); toPage({ t: "live", style: attempts[attempt] && attempts[attempt].st }); }
        } else if (t === "error") {
          const er = ev.error || {};
          if (!live && attempt >= 0 && nextConfig()) return;
          toPage({ t: "error", error: [er.code, er.message].filter(Boolean).join("：") || "阿里云返回错误" });
          return;
        } else if (t === "session.finished") { close(); return; }
        // 字幕等其它事件原样转给页面（不含音频）
        if (/transcription|transcript|response\.text/.test(t || "")) toPage({ t: "ev", ev });
      };
    } else if (m.t === "audio") {
      if (live) send({ type: "input_audio_buffer.append", audio: m.b64 });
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

