// 手机 App 专用：返回键、屏幕宽度
(function () {
  // 按手机返回键：聊天打开着就关掉聊天，回到列表
  window.__watBack = function () {
    var sel = '#main header [data-icon="back"], #main header [data-icon="back-refreshed"], #main header [aria-label="返回"], #main header [aria-label="Back"], [data-icon="back"], [data-icon="back-refreshed"]';
    var b = document.querySelector(sel);
    if (b) { (b.closest('button,[role="button"]') || b).click(); return "ok"; }
    if (document.querySelector('#main')) {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, which: 27, bubbles: true }));
      return "ok";
    }
    return "";
  };
  // 按手机屏幕宽度排版
  try {
    var m = document.querySelector('meta[name="viewport"]');
    if (!m) { m = document.createElement('meta'); m.name = 'viewport'; (document.head || document.documentElement).appendChild(m); }
    m.content = 'width=device-width, initial-scale=1, viewport-fit=cover';
  } catch (e) {}
})();
