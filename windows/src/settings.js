// 设置页：改了就存。Key 和代理密码只存在这台电脑上。
(() => {
  const $ = (id) => document.getElementById(id);
  const DEF = { aliRegion: 'cn-beijing', aliKey: '', aliWorkspace: '', mtModel: 'qwen-mt-flash', smartArabic: true, callVoice: false, aliVoice: 'Tina',
    enterTranslate: true, autoTranslate: true, numberCheck: true, bgNotify: true, callLogs: [],
    proxyOn: false, proxySocks: true, proxyHost: '', proxyPort: '', proxyUser: '', proxyPass: '' };
  const TEXT = ['aliKey', 'aliWorkspace', 'proxyHost', 'proxyPort', 'proxyUser', 'proxyPass'];
  const SWITCH = ['smartArabic', 'callVoice', 'enterTranslate', 'autoTranslate', 'numberCheck', 'bgNotify', 'proxyOn'];
  const save = (o) => chrome.storage.local.set(o).then(refresh);
  const radio = (name, value) => { const r = document.querySelector('input[name="' + name + '"][value="' + value + '"]'); if (r) r.checked = true; };

  // 地址框里贴的是整串时（地址:端口:账号:密码、账号:密码@地址:端口、socks5://…），拆到各个框里
  function splitProxy() {
    const raw = $('proxyHost').value.replace(/\uFF1A/g, ':').replace(/[\u3002\uFF0E]/g, '.').trim();
    let m, p = null;
    if ((m = raw.match(/^(socks5h?|socks|https?):\/\/(?:([^:@\s]*):([^\s]*)@)?([^:\/\s@]+):(\d+)\/?$/i))) p = [m[4], m[5], m[2], m[3], /^socks/i.test(m[1])];
    else if ((m = raw.match(/^([^:@\s]+):(\S*)@([^:\s@]+):(\d+)$/))) p = [m[3], m[4], m[1], m[2]];
    else if ((m = raw.match(/^([^:\s@\/]+):(\d+):([^:\s]+):(\S+)$/))) p = [m[1], m[2], m[3], m[4]];
    else if ((m = raw.match(/^([^:\s@\/]+):(\d+)$/))) p = [m[1], m[2]];
    if (!p) { $('proxyHost').value = raw; return; }
    $('proxyHost').value = p[0];
    $('proxyPort').value = p[1];
    if (p[2] !== undefined) $('proxyUser').value = p[2];
    if (p[3] !== undefined) $('proxyPass').value = p[3];
    if (p[4] !== undefined) { radio('proxySocks', p[4] ? '1' : '0'); save({ proxySocks: p[4] }); }
  }

  function collectText() {
    const o = {};
    for (const k of TEXT) {
      let v = $(k).value;
      if (k !== 'proxyPass') v = v.trim();
      if (k === 'aliWorkspace') v = v.toLowerCase();
      o[k] = v;
    }
    return o;
  }

  function refresh() {
    return chrome.storage.local.get(DEF).then((s) => {
      const set = (id, text, cls) => { $(id).textContent = text; $(id).className = cls || ''; };
      const ok = s.aliKey && s.aliWorkspace;
      set('sAli', ok ? '已填写' : '还没填写，填好才能翻译', ok ? 'ok' : 'bad');
      set('sCall', s.callVoice ? '已开启' : '没有开启', s.callVoice ? 'ok' : '');
      set('sLog', s.callLogs.length ? s.callLogs.length + ' 次通话的字幕和总结' : '打过同传电话后在这里看');
      set('sNotify', s.bgNotify ? '已开启' : '已关闭');
      set('sProxy', s.proxyOn && s.proxyHost ? '使用中：' + s.proxyHost : (s.proxyOn ? '已打开，还没填地址' : '没有使用'));
      return s;
    });
  }

  refresh().then((s) => {
    for (const k of TEXT) $(k).value = s[k];
    for (const k of SWITCH) $(k).checked = !!s[k];
    radio('aliRegion', s.aliRegion);
    radio('mtModel', s.mtModel);
    radio('aliVoice', s.aliVoice);
    radio('proxySocks', s.proxySocks ? '1' : '0');
    if (!s.aliKey || !s.aliWorkspace) $('gAli').open = true;
  });
  window.watApp.info().then((i) => { $('autoStart').checked = i.autoStart; $('ver').textContent = '当前版本 ' + i.version; });
  $('update').addEventListener('click', () => window.watApp.update());

  for (const k of ['aliKey', 'aliWorkspace']) $(k).addEventListener('change', () => save(collectText()));
  for (const k of SWITCH) $(k).addEventListener('change', (e) => save({ [k]: e.target.checked, ...(k === 'proxyOn' ? collectText() : {}) }));
  for (const n of ['aliRegion', 'mtModel', 'aliVoice']) document.querySelectorAll('input[name="' + n + '"]').forEach((r) => r.addEventListener('change', () => save({ [n]: r.value })));
  document.querySelectorAll('input[name="proxySocks"]').forEach((r) => r.addEventListener('change', () => save({ proxySocks: r.value === '1' })));
  $('autoStart').addEventListener('change', (e) => window.watApp.setAutoStart(e.target.checked));
  $('openCalls').addEventListener('click', (e) => { e.preventDefault(); window.watApp.openCalls(); });

  const out = (id, text, cls) => { $(id).textContent = text; $(id).className = 'out ' + (cls || ''); };
  $('testAli').addEventListener('click', async () => {
    await save(collectText());
    out('aliOut', '测试中…');
    const r = await chrome.runtime.sendMessage({ type: 'ali-diag' });
    if (!r || !r.ok) return out('aliOut', '❌ ' + ((r && r.error) || '没有响应'), 'bad');
    const good = r.list.filter((x) => x.ok).length;
    const lines = r.list.map((x) => x.name + '：' + (x.ok ? '✅ 通（' + (x.ms / 1000).toFixed(1) + ' 秒）' : '❌ ' + x.error));
    lines.push(good ? '可以翻译了' + (good < r.list.length ? '（不通的那个会自动绕开）' : '') : '两个都不通：检查 Key、业务空间 ID；开着 VPN 就换成“规则模式”');
    if (r.smart) lines.push('阿拉伯语上下文翻译：' + (r.smart.ok ? '✅ 可用' : '❌ ' + r.smart.error + '（先用普通翻译）'));
    out('aliOut', lines.join('\n'), good ? (good < r.list.length ? 'warn' : 'ok') : 'bad');
  });
  $('testProxy').addEventListener('click', async () => {
    splitProxy();
    await save({ ...collectText(), proxyOn: $('proxyOn').checked });
    out('proxyOut', '测试中…');
    const r = await window.watApp.testProxy();
    out('proxyOut', r, r.startsWith('✅') ? 'ok' : r.startsWith('⚠') ? 'warn' : 'bad');
  });
  $('done').addEventListener('click', async () => { splitProxy(); await save(collectText()); window.watApp.done(); });
  window.addEventListener('beforeunload', () => { chrome.storage.local.set(collectText()); });
})();
