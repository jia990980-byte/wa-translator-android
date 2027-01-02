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

// 没登录就去要 WhatsApp 自己的数据，会让它报错、打乱它的加载。只许走 waReq / waHas / waIn 这几个入口
for (const f of ['page-hook.js', 'spoof.js', 'shell.js', 'mobile.js', 'content.js', 'shim.js']) read(f).split('\n').forEach((l, i) => {
  if (/window\.require\(/.test(l) && !/waReq = |waHas|__debug|已登录/.test(l)) throw new Error(f + ' 第 ' + (i + 1) + ' 行：不能直接读 WhatsApp 的数据，要走 waReq / waHas / waIn');
});

// 网页里的翻译界面：放在预加载脚本的隔离环境里运行（和浏览器扩展一样，WhatsApp 网页碰不到）
let content = read('content.js');
// 电脑软件里没有“扩展”这个说法
for (const [from, to] of [['扩展已更新，请刷新 WhatsApp 页面', '软件已更新，请重新打开'], ['扩展设置里固定的发送语言', '设置里固定的发送语言'],
  ['扩展没有响应', '软件没有响应'], ['（扩展设置 → 通话记录）', '（菜单「通话记录」）']]) content = must(content, from, to);
// 外壳（和手机版同一份）接在翻译代码后面，共用语言和时区表；没有 WatNative 时它自己不启动
write('content.js', 'module.exports = function (chrome) {\n' + read('languages.js') + '\n;\n' + content + '\n;\n' + read('shell.js') + '\n};\n');
// 页面钩子：原样放进 WhatsApp 网页自己的环境
write('page-hook.js', 'module.exports = function watPageHookMain() {\n' + read('page-hook.js') + '\n};\n');
write('content.css', read('content.css'));
write('shell.css', read('shell.css'));
write('languages.js', read('languages.js'));

// 通话记录页：和手机版同一套样子，文字改成电脑上的说法
let html = read('calls.html');
html = must(html, '这台手机', '这台电脑');
html = must(html, '<div class="intro">', '<div class="intro"><h1>通话记录</h1>');
html = must(html, '</style>', '  .intro { padding-top: 16px; } .intro h1 { margin: 0 0 4px; font-size: 20px; color: var(--ink); }\n  main { padding-top: 16px; }\n'
  // 和手机版一样的蓝色浅色样子
  + '  :root { --bg:#f2f3f6; --ink:#14161a; --sub:#6b7280; --line:#e6e8ed; --jade:#1b66f5; --jade2:#3d82ff; --mint:#e8f0fe; --field:#f3f4f7; --deep:#14316b; }\n'
  + '  .intro { background:#fff; color:#6b7280; padding:16px 20px 14px; border-radius:0 0 22px 22px; }\n'
  + '  .empty .b2 { background:#1b66f5; color:#fff; } .chev { border-color:#a3a9b4; } #toast { background:#14161a; }\n'
  + '  @media (prefers-color-scheme: dark) { :root { --bg:#101216; --card:#1b1e24; --ink:#e9ebf0; --sub:#9aa1ad; --line:#2a2e37; --mint:#1c2b4a; --field:#22262e; } .intro { background:#1b1e24; color:#9aa1ad; } }\n'
  + '</style>');
write('calls.html', html);
write('calls.js', must(read('calls.js'), '分享全文', '导出全文'));
console.log('gen/ 已生成');
