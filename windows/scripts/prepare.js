// 打包前：把手机版和电脑版共用的翻译代码整理到 gen/（源码只保留一份，在 app/src/main/assets/ext）
const fs = require('fs');
const path = require('path');
const ext = path.join(__dirname, '..', '..', 'app', 'src', 'main', 'assets', 'ext');
const out = path.join(__dirname, '..', 'gen');
fs.mkdirSync(out, { recursive: true });
const read = (f) => fs.readFileSync(path.join(ext, f), 'utf8');
const write = (f, s) => fs.writeFileSync(path.join(out, f), s);
const must = (s, from, to) => {
  if (!s.includes(from)) throw new Error('找不到要替换的文字：' + from);
  return s.split(from).join(to);
};

// 网页里的翻译界面：放在预加载脚本的隔离环境里运行（和浏览器扩展一样，WhatsApp 网页碰不到）
let content = read('content.js');
// 电脑软件里没有“扩展”这个说法
for (const [from, to] of [['扩展已更新，请刷新 WhatsApp 页面', '软件已更新，请重新打开'], ['扩展设置里固定的发送语言', '设置里固定的发送语言'],
  ['扩展没有响应', '软件没有响应'], ['（扩展设置 → 通话记录）', '（菜单「通话记录」）']]) content = must(content, from, to);
write('content.js', 'module.exports = function (chrome) {\n' + read('languages.js') + '\n;\n' + content + '\n};\n');
// 页面钩子：原样放进 WhatsApp 网页自己的环境
write('page-hook.js', 'module.exports = function watPageHookMain() {\n' + read('page-hook.js') + '\n};\n');
write('content.css', read('content.css'));
write('languages.js', read('languages.js'));

// 通话记录页：和手机版同一套样子，文字改成电脑上的说法
let html = read('calls.html');
html = must(html, '这台手机', '这台电脑');
html = must(html, '<div class="intro">', '<div class="intro"><h1>通话记录</h1>');
html = must(html, '</style>', '  .intro { padding-top: 16px; } .intro h1 { margin: 0 0 4px; font-size: 22px; color: #fff; }\n  main { padding-top: 16px; }\n</style>');
write('calls.html', html);
write('calls.js', must(read('calls.js'), '分享全文', '导出全文'));
console.log('gen/ 已生成');
