// 主窗口最上面那排标签，和 Messenger、飞机用的翻译栏
(() => {
  const $ = (id) => document.getElementById(id), W = window.watTabs, nav = $('nav');
  const opt = (sel, v, t) => { const o = document.createElement('option'); o.value = v; o.textContent = t; sel.append(o); return o; };
  const auto = opt($('lang'), '', '自动');
  for (const l of WAT_LANGS) opt($('lang'), l[0], l[1]);
  let cur = 'USD', last = null, renaming = '';

  function draw(v) {
    last = v;
    if (!renaming) {
      for (const t of v.list) {
        let b = nav.querySelector(`[data-id="${t.id}"]`);
        if (!b) {
          b = document.createElement('button');
          b.dataset.id = t.id;
          b.setAttribute('role', 'tab');
          const dot = document.createElement('i'), nm = document.createElement('span'), n = document.createElement('em');
          dot.className = t.type;
          nm.className = 'nm';
          b.append(dot, nm, n);
          // 按下就切换：不等松开，快速点也不会丢
          b.addEventListener('mousedown', (e) => { if (e.button === 0) W.send('go', t.id); });
          b.addEventListener('click', (e) => { if (!e.detail) W.send('go', t.id); });
          b.addEventListener('contextmenu', (e) => { e.preventDefault(); W.send('menu', t.id); });
        }
        nav.insertBefore(b, $('plus'));
        b.children[1].textContent = t.name;
        b.title = t.name + '（右键可以改名字、删掉）';
        b.children[2].textContent = t.n > 99 ? '99+' : t.n;
        b.children[2].hidden = !t.n;
        b.classList.toggle('on', t.id === v.active);
        b.setAttribute('aria-selected', t.id === v.active);
      }
      const ids = new Set(v.list.map((t) => t.id));
      nav.querySelectorAll('[data-id]').forEach((b) => { if (!ids.has(b.dataset.id)) b.remove(); });
    }
    $('tools').hidden = v.type === 'wa';
    $('inbox').hidden = v.type !== 'fb';
    $('bad').hidden = !v.error;
    $('bad').firstElementChild.textContent = v.error || '';
    if (v.type !== 'wa') state(v.state || {}, v.type);
  }
  function rename(id) {
    const b = nav.querySelector(`[data-id="${id}"]`), t = last && last.list.find((x) => x.id === id);
    if (!b || !t || renaming) return;
    renaming = id;
    const i = document.createElement('input');
    i.value = t.name;
    i.maxLength = 20;
    i.setAttribute('aria-label', '账号名字');
    b.replaceWith(i);
    i.focus();
    i.select();
    let done = false;
    const end = (ok) => {
      if (done) return;
      done = true;
      renaming = '';
      i.replaceWith(b);
      W.send('rename', id, ok ? i.value : '');
    };
    i.addEventListener('keydown', (e) => { if (e.isComposing || e.keyCode === 229) return; if (e.key === 'Enter') end(true); else if (e.key === 'Escape') end(false); });
    i.addEventListener('blur', () => end(true));
  }
  function state(s, type) {
    const tip = $('tip');
    tip.textContent = '';
    if (s.noKey) tip.textContent = '还没填阿里云 Key，先到 WhatsApp 的「设置」里填';
    else if (s.chat) { tip.append('正在和 '); const b = document.createElement('b'); b.textContent = s.name || '这位客户'; tip.append(b, ' 聊天'); }
    else tip.textContent = s.inbox ? '点左边一个客户，开始聊天' : type === 'tg' ? '先扫码登录飞机，再点左边一个客户' : '先登录 Facebook，再点「收件箱」';
    $('lang').disabled = $('cur').disabled = !s.chat;
    auto.textContent = '自动' + (s.fixed ? '：' + watLangLabel(s.fixed) : s.auto ? '：' + watLangLabel(s.auto) : '');
    $('lang').value = s.lang || '';
    cur = s.cur || 'USD';
    $('cur').value = cur;
    if ('on' in s) $('auto').checked = s.on;
  }
  W.on((n, v) => {
    if (n === 'tabs') return draw(v);
    if (n === 'rename') return rename(v);
    $('cur').textContent = '';
    for (const [c, t] of v) opt($('cur'), c, t);
    $('cur').value = cur;
  });
  $('plus').addEventListener('click', () => { const r = $('plus').getBoundingClientRect(); W.send('plus', { x: r.left, y: r.bottom + 4 }); });
  for (const id of ['inbox', 'reload', 'diag', 'retry', 'settings']) $(id).addEventListener('click', () => W.send(id));
  $('lang').addEventListener('change', () => W.send('lang', $('lang').value));
  $('cur').addEventListener('change', () => W.send('cur', $('cur').value));
  $('auto').addEventListener('change', () => W.send('auto', $('auto').checked));
})();
