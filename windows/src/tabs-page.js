// 主窗口最上面那排标签
(() => {
  const $ = (id) => document.getElementById(id), W = window.watTabs, nav = $('nav');
  let last = null, renaming = '';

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
    $('bad').hidden = !v.error;
    $('bad').firstElementChild.textContent = v.error || '';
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
  W.on((n, v) => {
    if (n === 'tabs') return draw(v);
    rename(v);
  });
  $('plus').addEventListener('click', () => W.send('plus'));
  for (const id of ['retry', 'settings']) $(id).addEventListener('click', () => W.send(id));
})();
