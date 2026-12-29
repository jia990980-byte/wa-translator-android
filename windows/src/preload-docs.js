// 单证窗口顶部那一栏（本程序自己的页面）
const { ipcRenderer } = require('electron');
require('./once')();
window.watDocs = {
  go: (url) => ipcRenderer.invoke('docs-go', url),
  back: () => ipcRenderer.send('docs-back'),
  reload: () => ipcRenderer.send('docs-reload'),
  folder: () => ipcRenderer.send('docs-folder'),
  onState: (f) => ipcRenderer.on('docs-state', (_, s) => f(s))
};
