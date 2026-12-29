// 双击只算一下：不然开关会开了又关，「删除」会连确认一起点掉
module.exports = () => {
  let last = { t: -1e9, x: 0, y: 0, el: null };
  window.addEventListener('click', (e) => {
    if (!e.isTrusted || !e.detail) return; // 键盘按的不管
    const dt = e.timeStamp - last.t;
    const same = Math.abs(e.clientX - last.x) < 8 && Math.abs(e.clientY - last.y) < 8;
    // 点文字时，浏览器会替旁边的勾选框补一下：这不是双击
    const label = last.el && last.el !== e.target && last.el.closest && last.el.closest('label');
    if (same && label && label.control === e.target) return;
    last = { t: e.timeStamp, x: e.clientX, y: e.clientY, el: e.target };
    const typing = e.target.closest && e.target.closest('select, textarea, input:not([type="checkbox"]):not([type="radio"])');
    if (!same || dt >= 500 || typing) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  }, true);
};
