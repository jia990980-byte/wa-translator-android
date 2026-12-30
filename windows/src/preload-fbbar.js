// Messenger 窗口顶部那一栏（本程序自己的页面）
const { ipcRenderer } = require('electron');
require('./once')();
window.watFb = {
  send: (what, v) => ipcRenderer.send('fb-bar', what, v),
  on: (f) => { for (const n of ['fb-state', 'fb-curs', 'fb-nav']) ipcRenderer.on(n, (_, v) => f(n, v)); }
};
