// Messenger 窗口顶部那一栏
(() => {
  const $ = (id) => document.getElementById(id), W = window.watFb;
  const opt = (sel, v, t) => { const o = document.createElement('option'); o.value = v; o.textContent = t; sel.append(o); return o; };
  const auto = opt($('lang'), '', '自动');
  for (const l of WAT_LANGS) opt($('lang'), l[0], l[1]);
  let cur = 'USD';
  W.on((n, v) => {
    if (n === 'fb-curs') { $('cur').textContent = ''; for (const [c, t] of v) opt($('cur'), c, t); $('cur').value = cur; return; }
    if (n === 'fb-nav') { $('bad').hidden = !v.error; $('bad').textContent = v.error || ''; if (!v.keep) state({}); return; }
    state(v);
  });
  function state(s) {
    const tip = $('tip');
    tip.textContent = '';
    if (s.noKey) tip.textContent = '还没填阿里云 Key，先到 WhatsApp 窗口的「设置」里填';
    else if (s.chat) { tip.append('正在和 '); const b = document.createElement('b'); b.textContent = s.name || '这位客户'; tip.append(b, ' 聊天'); }
    else tip.textContent = s.inbox ? '点左边一个客户，开始聊天' : '先登录 Facebook，再点「收件箱」';
    $('lang').disabled = $('cur').disabled = !s.chat;
    auto.textContent = '自动' + (s.fixed ? '：' + watLangLabel(s.fixed) : s.auto ? '：' + watLangLabel(s.auto) : '');
    $('lang').value = s.lang || '';
    cur = s.cur || 'USD';
    $('cur').value = cur;
    if ('on' in s) $('auto').checked = s.on;
  }
  state({});
  for (const id of ['wa', 'inbox', 'reload', 'diag']) $(id).addEventListener('click', () => W.send(id));
  $('lang').addEventListener('change', () => W.send('lang', $('lang').value));
  $('cur').addEventListener('change', () => W.send('cur', $('cur').value));
  $('auto').addEventListener('change', () => W.send('auto', $('auto').checked));
})();
