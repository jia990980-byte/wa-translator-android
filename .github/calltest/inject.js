// 在翻译代码之前放进网页：假麦克风（按时间表说话）+ 录下我耳机里的译音
module.exports = function () {
  const T = window.__T = { devs: {}, ear: [], earAt: 0, gum: 0 };
  const AC = window.AudioContext, conn = AudioNode.prototype.connect;
  let ctx = null; const mk = () => ctx || (ctx = new AC({ sampleRate: 48000 }));
  T.dev = (id) => { const c = mk(); return T.devs[id] || (T.devs[id] = (() => { const g = c.createGain(); return { g }; })()); };
  // 每次要麦克风：给一条新音轨，接在那个设备上
  MediaDevices.prototype.getUserMedia = async function (k) {
    T.gum++;
    if (!k || !k.audio) throw new DOMException('no', 'NotFoundError');
    const want = k.audio.deviceId && (k.audio.deviceId.exact || k.audio.deviceId.ideal || k.audio.deviceId), id = want || T.cur || 'mic1', c = mk(), d = c.createMediaStreamDestination();
    conn.call(T.dev(id).g, d);
    const t = d.stream.getAudioTracks()[0];
    const real = { deviceId: id, groupId: 'g', sampleRate: 48000, channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true };
    const patch = (x) => { Object.defineProperty(x, 'getSettings', { configurable: true, value: () => real }); Object.defineProperty(x, 'label', { configurable: true, get: () => id }); return x; };
    patch(t);
    return new MediaStream([t]);
  };
  T.load = async (u) => { const b = await (await fetch(u)).arrayBuffer(); return new Float32Array(b); };
  // 在 at（performance.now 毫秒）时从某个麦克风说一段；rate 24000
  T.talk = (id, f, at, vol) => { const c = mk(), b = c.createBuffer(1, f.length, 24000), s = c.createBufferSource(), g = c.createGain(); b.getChannelData(0).set(f); s.buffer = b; g.gain.value = vol || 1; conn.call(s, g); conn.call(g, T.dev(id).g); s.start(c.currentTime + Math.max(0, (at - performance.now()) / 1000)); };
  T.noise = (id, kind, at, sec, vol) => { const c = mk(), n = sec * 24000 | 0, f = new Float32Array(n); if (kind === 'fan') { let y = 0; for (let i = 0; i < n; i++) { y = y * 0.97 + (Math.random() * 2 - 1) * 0.03; f[i] = y * 6; } } else for (let k = 0; k < sec * 5; k++) { const p = Math.random() * (n - 800) | 0; for (let i = 0; i < 700; i++) f[p + i] += (Math.random() * 2 - 1) * Math.exp(-i / 90); } T.talk(id, f, at, vol); };
  // 我耳机里听到的译音：24k 的音频环境接到喇叭时另外录一份
  // 交给 WhatsApp 的那条线上到底放了什么（不经过别的音频环境，看得出是不是真的断）
  const dis = AudioNode.prototype.disconnect, sent = new WeakMap(); T.sent = [];
const WREC = "registerProcessor('wtap',class extends AudioWorkletProcessor{constructor(){super();this.b=new Float32Array(4096);this.n=0}process(i){const c=i[0][0];for(let k=0;k<128;k++){this.b[this.n++]=c?c[k]:0;if(this.n===4096){this.port.postMessage(this.b.slice());this.n=0}}return true}})";
  const ready = new WeakMap(), loadW = (c) => { if (!ready.has(c)) ready.set(c, c.audioWorklet.addModule(URL.createObjectURL(new Blob([WREC], { type: 'text/javascript' })))); return ready.get(c); };
  const tapOf = (d) => { if (sent.has(d)) return sent.get(d); const p = d.context.createGain(), me = { at: 0, sr: d.context.sampleRate, buf: [] }; T.sent.push(me); sent.set(d, p); loadW(d.context).then(() => { const w = new AudioWorkletNode(d.context, 'wtap', { numberOfInputs: 1, numberOfOutputs: 0 }); w.port.onmessage = (e) => { if (!me.at) me.at = performance.now() - 4096 / me.sr * 1000; me.buf.push(e.data); }; conn.call(p, w); }); return p; };
  AudioNode.prototype.disconnect = function (d, ...r) { if (d instanceof MediaStreamAudioDestinationNode && sent.has(d)) { try { dis.call(this, sent.get(d)); } catch (_) {} } return d === undefined ? dis.call(this) : dis.call(this, d, ...r); };
  AudioNode.prototype.connect = function (d, ...r) {
    if (d instanceof MediaStreamAudioDestinationNode && this.context !== ctx && !this.context.__page) conn.call(this, tapOf(d));
    if (d instanceof AudioDestinationNode && this.context.sampleRate === 24000 && !this.__tap) {
      const p = this.context.createScriptProcessor(4096, 1, 1); this.__tap = p; const me = { at: 0, buf: [] }; T.ear.push(me);
      p.onaudioprocess = (e) => { if (!me.at) me.at = performance.now() - 4096 / 24; me.buf.push(e.inputBuffer.getChannelData(0).slice()); };
      conn.call(this, p); conn.call(p, d);
    }
    return conn.call(this, d, ...r);
  };
  window.__conn = conn;
};
