// 设置页和通话记录页（本程序自己的页面）
const { ipcRenderer } = require('electron');
require('./once')();
window.chrome = require('./chrome-shim')(ipcRenderer, 'ui');
window.WatShare = { share: (text) => ipcRenderer.invoke('save-text', text) };
window.watApp = {
  info: () => ipcRenderer.invoke('app-info'),
  testProxy: () => ipcRenderer.invoke('proxy-test'),
  setAutoStart: (on) => ipcRenderer.invoke('auto-start', on),
  openCalls: () => ipcRenderer.send('open-calls'),
  openBackup: () => ipcRenderer.send('open-backup'),
  update: () => ipcRenderer.send('open-update'),
  done: () => ipcRenderer.send('settings-done')
};
