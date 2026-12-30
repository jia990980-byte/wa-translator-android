// Messenger 窗口：翻译代码在隔离环境里运行，Facebook 网页碰不到，也拿不到 Key 和 WhatsApp 的客户资料
const { ipcRenderer, webFrame } = require('electron');
const fs = require('fs');
const path = require('path');
if (window.top === window && /(^|\.)facebook\.com$/.test(location.hostname)) {
  const start = () => { try {
    webFrame.insertCSS(fs.readFileSync(path.join(__dirname, 'fb.css'), 'utf8'));
    require('../gen/fb.js')(require('./chrome-shim')(ipcRenderer, 'fb'), { ipc: ipcRenderer });
  } catch (e) { ipcRenderer.send('wa-error', 'fb ' + String((e && e.stack) || e)); } };
  // 网页还没出来时没有 <html>，等它出来再启动
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true }); else start();
}
