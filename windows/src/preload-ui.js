// 设置页和通话记录页（本程序自己的页面）
const { ipcRenderer } = require('electron');
window.chrome = require('./chrome-shim')(ipcRenderer, 'ui');
window.WatShare = { share: (text) => ipcRenderer.invoke('save-text', text) };
window.watApp = {
  info: () => ipcRenderer.invoke('app-info'),
  testProxy: () => ipcRenderer.invoke('proxy-test'),
  setAutoStart: (on) => ipcRenderer.invoke('auto-start', on),
  openCalls: () => ipcRenderer.send('open-calls'),
  openSettings: () => ipcRenderer.send('open-settings'),
  reload: () => ipcRenderer.send('wa-reload'),
  more: () => ipcRenderer.send('bar-more'),
  done: () => ipcRenderer.send('settings-done')
};
// 设置和通话记录窗口没有系统标题栏了：深绿色的页头可以按住拖动窗口
window.addEventListener('DOMContentLoaded', () => {
  if (!document.querySelector('.hero, .intro')) return;
  const style = document.createElement('style');
  style.textContent = '.hero, .intro { -webkit-app-region: drag; padding-top: 30px !important; } button, input, a, label, summary { -webkit-app-region: no-drag; }';
  document.head.appendChild(style);
});
