// 单证窗口顶部那一栏
(() => {
  const $ = (id) => document.getElementById(id);
  const tip = (title, text, bad) => {
    $('tip').hidden = !title;
    $('tip').className = bad ? 'bad' : '';
    $('tip').querySelector('h1').textContent = title;
    $('tip').querySelector('p').textContent = text || '';
  };
  window.watDocs.onState((s) => {
    $('back').disabled = !s.canBack;
    if (document.activeElement !== $('url')) $('url').value = s.url || '';
    if (s.error) tip(s.error, '检查网址和网络，然后点左上角的刷新。', true);
    else if (!s.url) { tip('填你的单证后台网址', '在上面输入网址后点「打开」，账号密码在网页里自己登录。做好的单证点下载，就能直接发给当前客户。'); $('url').focus(); }
    else tip('');
  });
  $('f').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (await window.watDocs.go($('url').value)) $('url').blur();
    else tip('这个网址打不开', '请输入完整的网址，例如 www.example.com', true);
  });
  $('back').addEventListener('click', () => window.watDocs.back());
  $('reload').addEventListener('click', () => window.watDocs.reload());
  $('folder').addEventListener('click', () => window.watDocs.folder());
})();
