// 设置页：改了就存。Key 和代理密码只存在这台电脑上。
(() => {
  const $ = (id) => document.getElementById(id);
  const DEF = { aliRegion: 'cn-beijing', aliKey: '', aliWorkspace: '', mtModel: 'qwen-mt-flash', callVoice: false, aliVoice: 'Tina',
    enterTranslate: true, autoTranslate: true, numberCheck: true, bgNotify: true, callLogs: [],
    proxyOn: false, proxySocks: true, proxyHost: '', proxyPort: '', proxyUser: '', proxyPass: '' };
  const TEXT = ['aliKey', 'aliWorkspace', 'proxyHost', 'proxyPort', 'proxyUser', 'proxyPass'];
  const SWITCH = ['callVoice', 'enterTranslate', 'autoTranslate', 'numberCheck', 'bgNotify', 'proxyOn'];
  const save = (o) => chrome.storage.local.set(o).then(refresh);
  const radio = (name, value) => { const r = document.querySelector('input[name="' + name + '"][value="' + value + '"]'); if (r) r.checked = true; };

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
  window.watApp.info().then((i) => { $('autoStart').checked = i.autoStart; });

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
    const r = await chrome.runtime.sendMessage({ type: 'translate', text: 'Good morning, how much is it? (test ' + (Date.now() % 1000) + ')', target: 'zh-CN' });
    if (r && r.ok) out('aliOut', '✅ 连接成功：' + r.translated, 'ok');
    else out('aliOut', '❌ 失败：' + ((r && r.error) || '没有响应').replace('扩展设置', '设置'), 'bad');
  });
  $('testProxy').addEventListener('click', async () => {
    await save({ ...collectText(), proxyOn: $('proxyOn').checked });
    out('proxyOut', '测试中…');
    const r = await window.watApp.testProxy();
    out('proxyOut', r, r.startsWith('✅') ? 'ok' : 'bad');
  });
  $('done').addEventListener('click', async () => { await save(collectText()); window.watApp.done(); });
  window.addEventListener('beforeunload', () => { chrome.storage.local.set(collectText()); });
})();
