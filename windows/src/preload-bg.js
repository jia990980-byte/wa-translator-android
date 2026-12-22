// 后台页（隐藏）：只加载本程序自己的文件
const { ipcRenderer } = require('electron');
window.chrome = require('./chrome-shim')(ipcRenderer, 'bg');
window.importScripts = () => {};
