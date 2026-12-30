// 在浏览器里给 Facebook 公司主页收件箱加翻译：核心代码和电脑版是同一份（fb-core.js），这里是上面那条小栏
(() => {
  if (window.top !== window || window.__watFbExt) return;
  window.__watFbExt = true;
  let run = null, state = {}, cur = "USD";
  const el = (tag, cls, t) => { const e = document.createElement(tag); if (cls) e.className = cls; if (t) e.textContent = t; return e; };
  const send = (a, v) => { if (run) run(null, a, v); };
  const bar = el("div", "wat-fb wat-bar"), tip = el("span", "wat-bar-tip"), lang = el("select"), money = el("select"), autoL = el("label"), auto = el("input"), diag = el("button", "", "不对劲？"), fold = el("button", "wat-bar-fold", "收起");
  const opt = (s, v, t) => { const o = new Option(t, v); s.add(o); return o; };
  const first = opt(lang, "", "自动");
  for (const l of WAT_LANGS) opt(lang, l[0], l[1]);
  lang.title = "译成什么语言";
  money.title = "报价用什么货币";
  auto.type = "checkbox";
  autoL.append(auto, "自动翻译");
  bar.append(el("b", "wat-bar-name", "翻译助手"), tip, lang, money, autoL, diag, fold);
  lang.onchange = () => send("lang", lang.value);
  money.onchange = () => send("cur", money.value);
  auto.onchange = () => send("auto", auto.checked);
  diag.onclick = () => send("diag");
  const setFold = (f) => { bar.classList.toggle("folded", f); fold.textContent = f ? "打开" : "收起"; };
  fold.onclick = () => { const f = !bar.classList.contains("folded"); setFold(f); chrome.storage.local.set({ fbBarFold: f }); };
  chrome.storage.local.get({ fbBarFold: false }, (s) => setFold(!!s.fbBarFold));

  function draw() {
    const s = state;
    bar.hidden = !s.inbox;
    tip.textContent = s.noKey ? "先点浏览器右上角的插件图标，填阿里云 Key" : s.chat ? "和 " + (s.name || "这位客户") + " 聊天" : "点左边一个客户";
    tip.classList.toggle("bad", !!s.noKey);
    lang.disabled = money.disabled = !s.chat;
    const a = s.fixed || s.auto;
    first.textContent = "译成：自动" + (a ? "（" + watLangLabel(a) + "）" : "");
    lang.value = s.lang || "";
    cur = s.cur || "USD";
    money.value = cur;
    auto.checked = s.on !== false;
  }
  const ipc = {
    on: (n, f) => { if (n === "fb-do") run = f; },
    send: (n, v) => {
      if (n === "fb-state") { state = v; draw(); }
      else if (n === "fb-curs") { money.textContent = ""; for (const [c, t] of v) opt(money, c, "报价：" + t); money.value = cur; }
      else if (n === "fb-enter") for (const t of ["keydown", "keypress", "keyup"]) document.activeElement.dispatchEvent(new KeyboardEvent(t, { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true, cancelable: true }));
      else if (n === "fb-diag") {
        const a = el("textarea");
        a.value = "Messenger 插件 " + chrome.runtime.getManifest().version + "\n" + String(v).slice(0, 20000);
        document.body.append(a);
        a.select();
        document.execCommand("copy");
        a.remove();
        window.__watApi.toast("界面信息已复制（没有聊天内容），按 Ctrl+V 粘贴发给开发者");
      }
    }
  };
  document.body.append(bar);
  bar.hidden = true;
  WAT_FB_CORE(chrome, { ipc, site: "fb" });
  send("hello");
})();
