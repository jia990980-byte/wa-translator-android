// 主窗口最上面那排标签（本程序自己的页面）
const { ipcRenderer } = require('electron');
window.watTabs = {
  send: (what, v, v2) => ipcRenderer.send('tabs', what, v, v2),
  on: (f) => { for (const n of ['tabs', 'rename', 'fb-curs']) ipcRenderer.on(n, (_, v) => f(n, v)); }
};
