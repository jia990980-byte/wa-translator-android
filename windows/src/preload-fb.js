// Messenger、飞机：翻译代码在隔离环境里运行，网页碰不到，也拿不到 Key 和 WhatsApp 的客户资料
const { ipcRenderer, webFrame, contextBridge } = require('electron');
const fs = require('fs');
const path = require('path');
const site = /(^|\.)facebook\.com$/.test(location.hostname) ? 'fb' : location.hostname === 'web.telegram.org' ? 'tg' : '';
if (window.top === window && site) {
  require('./notify-hook')(ipcRenderer, contextBridge);
  const start = () => { try {
    webFrame.insertCSS(fs.readFileSync(path.join(__dirname, 'fb.css'), 'utf8'));
    require('../gen/fb.js')(require('./chrome-shim')(ipcRenderer, 'fb'), { ipc: ipcRenderer, site });
  } catch (e) { ipcRenderer.send('wa-error', 'fb ' + String((e && e.stack) || e)); } };
  // 网页还没出来时没有 <html>，等它出来再启动
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true }); else start();
}
