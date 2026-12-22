// 手机 App 专用：把 WhatsApp 网页版改成手机界面
//   - 聊天列表、聊天窗口分开全屏显示，返回键回到列表
//   - 聊天列表里每个客户后面显示：国家 + 当地时间
//   - 点语音通话：先弹出「语音同传」面板，选对方听到的语言、用谁的声音
//   - 右下角小齿轮：设置、通话记录、刷新
(function () {
  if (window.__watMobile) return;
  window.__watMobile = true;
  var N = window.WatNative;
  var html = document.documentElement;
  html.classList.add("wat-mobile");

  // ---------- 按手机屏幕宽度排版 ----------
  // 已登录：按手机宽度排（列表/聊天分开）；
  // 未登录（登录页是电脑宽屏排版）：整页按 1024 宽排好再缩小到刚好铺满屏幕，不会超出右边
  var vpMode = "";
  var LOGIN_W = 1024;
  function setViewport() {
    try {
      var loggedIn = !!document.getElementById("side");
      var mode = loggedIn ? "app" : "login";
      if (mode === vpMode) return;
      var m = document.querySelector('meta[name="viewport"]');
      if (!m) { m = document.createElement("meta"); m.name = "viewport"; (document.head || html).appendChild(m); }
      var sw = Math.min(screen.width || 400, screen.height || 800) || 400;
      if (loggedIn) {
        m.content = "width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover";
        html.style.setProperty("--wat-k", "1");
      } else {
        var sc = (sw / LOGIN_W).toFixed(4);
        m.content = "width=" + LOGIN_W + ", initial-scale=" + sc + ", minimum-scale=" + sc + ", maximum-scale=2, user-scalable=yes";
        html.style.setProperty("--wat-k", (LOGIN_W / sw).toFixed(3));
      }
      html.classList.toggle("wat-login", !loggedIn);
      vpMode = mode;
    } catch (e) {}
  }
  setViewport();
  setInterval(setViewport, 800);

  // ---------- 登录页：底部大按钮「用手机号关联」（本机装着 WhatsApp，扫不了自己的二维码） ----------
  function findPhoneLink() {
    var re = /(电话号码|手机号|phone number)/i;
    var cands = document.querySelectorAll('[role="button"], button, a, span, div');
    for (var i = 0; i < cands.length; i++) {
      var c = cands[i];
      if (c.closest(".wat-login-bar")) continue;
      var t = (c.textContent || "").trim();
      if (t.length > 0 && t.length < 30 && re.test(t)) {
        // 只要最里层那个（它的子元素里没有再匹配的），再往上找能点的按钮/链接
        var inner = Array.prototype.some.call(c.children, function (k) { return re.test(k.textContent || ""); });
        if (inner) continue;
        return c.closest('[role="button"], button, a') || c;
      }
    }
    return null;
  }
  function ensureLoginBar() {
    var bar = document.querySelector(".wat-login-bar");
    var show = !document.getElementById("side") && !!document.body;
    var link = show ? findPhoneLink() : null;
    if (!show || !link) { if (bar) bar.remove(); return; }
    if (bar) return;
    bar = document.createElement("div");
    bar.className = "wat-login-bar";
    var b = document.createElement("button");
    b.type = "button";
    b.className = "wat-login-btn";
    b.textContent = "用手机号关联登录";
    b.onclick = function () { var l = findPhoneLink(); if (l) l.click(); };
    var tip = document.createElement("div");
    tip.className = "wat-login-tip";
    tip.textContent = "本机装着 WhatsApp，扫不了自己的二维码，点这里输入号码获取 8 位关联码";
    bar.appendChild(tip);
    bar.appendChild(b);
    document.body.appendChild(bar);
  }
  setInterval(ensureLoginBar, 1000);

  // ---------- 排版 ----------
  // WhatsApp 网页版的主容器（class 是 two 或 three）里依次是：
  //   左侧图标栏(header) / 抽屉层(左边放「已归档、设置…」，右边放聊天里的弹层) / 聊天列表 / 聊天窗口 / 右侧资料页
  // 它按电脑宽度排（最小 748 宽、列表占 45%），这里给每块做上标记，再用 mobile.css 改成手机排法
  function findRoot() {
    var side = document.getElementById("side");
    if (!side) return null;
    var x = side.parentElement;
    while (x && x !== document.body) {
      if (x.classList && (x.classList.contains("two") || x.classList.contains("three"))) return x;
      x = x.parentElement;
    }
    x = side.parentElement;
    while (x && x !== document.body) {
      if (parseFloat(getComputedStyle(x).minWidth) >= 600) return x;
      x = x.parentElement;
    }
    return null;
  }
  function tagLayout() {
    var root = findRoot();
    if (!root) return;
    if (!root.hasAttribute("data-wat-root")) root.setAttribute("data-wat-root", "1");
    var kids = root.children, chat = null;
    for (var i = 0; i < kids.length; i++) {
      var k = kids[i];
      if (k.hasAttribute("data-wat-pane")) { if (k.getAttribute("data-wat-pane") === "chat") chat = k; continue; }
      var cs = getComputedStyle(k);
      if (k.tagName === "HEADER") k.setAttribute("data-wat-pane", "rail");
      else if (k.querySelector("#side") && cs.position !== "absolute") k.setAttribute("data-wat-pane", "list");
      else if (cs.position === "absolute" && k.children.length === 2 && !root.querySelector(':scope > [data-wat-pane="layer"]')) k.setAttribute("data-wat-pane", "layer");
      else if (cs.position === "absolute" && i < 3 && k.children.length === 1 && k.firstElementChild.tagName === "SPAN" && !root.querySelector(':scope > [data-wat-pane="layer2"]')) k.setAttribute("data-wat-pane", "layer2");
      else if (!chat && cs.position !== "absolute" && cs.position !== "fixed" && (k.querySelector("#main") || cs.flexGrow === "1")) { k.setAttribute("data-wat-pane", "chat"); chat = k; }
    }
    // 右侧资料页：聊天窗口后面第一个不是浮层的块
    if (chat && !root.querySelector(':scope > [data-wat-pane="rdrawer"]')) {
      for (var n = chat.nextElementSibling; n; n = n.nextElementSibling) {
        var p = getComputedStyle(n).position;
        if (p === "relative") { n.setAttribute("data-wat-pane", "rdrawer"); break; }
      }
    }
  }

  // ---------- 聊天窗口打开 / 回到列表：WhatsApp 打开聊天时才有 #main ----------
  var chatOpen = false, lastTouch = 0, lastTitleSeen = "";
  document.addEventListener("touchstart", function () { lastTouch = Date.now(); }, true);
  function chatTitleNow() {
    var h = document.querySelector("#main header");
    var sp = h && (h.querySelector("span[dir='auto']") || h.querySelector("span[title]"));
    return sp ? (sp.textContent || "").trim() : "";
  }
  function dropAutoFocus() {
    // 只收起 WhatsApp 自己放进去的光标；你刚点过输入框就不动
    [150, 450, 900].forEach(function (ms) {
      setTimeout(function () {
        var a = document.activeElement;
        if (a && a.isContentEditable && a.closest("#main footer") && Date.now() - lastTouch > 600) a.blur();
      }, ms);
    });
  }
  function syncChat() {
    var v = !!document.getElementById("main");
    if (v !== chatOpen) { chatOpen = v; html.classList.toggle("wat-chat-open", v); }
    var t = v ? chatTitleNow() : "";
    if (t && t !== lastTitleSeen) dropAutoFocus();
    lastTitleSeen = t;
  }

  // 消息两边的大边距（电脑大屏用的 57/62px）改小：客户消息贴左、你的消息贴右
  var slimDone = new WeakSet();
  function slimRow(row) {
    var stack = [[row, 0]];
    while (stack.length) {
      var it = stack.pop(), e = it[0], d = it[1];
      if (!slimDone.has(e)) {
        slimDone.add(e);
        var cs = getComputedStyle(e);
        if (parseFloat(cs.paddingLeft) >= 20) e.style.setProperty("padding-left", "10px", "important");
        if (parseFloat(cs.paddingRight) >= 20) e.style.setProperty("padding-right", "10px", "important");
      }
      if (d < 6) for (var i = 0; i < e.children.length && i < 6; i++) stack.push([e.children[i], d + 1]);
    }
  }
  function compactHeader(m) {
    var g = m.querySelector("header > :last-child");
    if (!g) return;
    g.querySelectorAll("button").forEach(function (b) {
      if (b.dataset.watCompact) return;
      var svgs = b.querySelectorAll("svg");
      if (b.getBoundingClientRect().width < 56 || svgs.length < 2) return;
      b.dataset.watCompact = "1";
      b.style.setProperty("border", "0", "important");
      b.style.setProperty("width", "auto", "important");
      b.style.setProperty("padding", "0 7px", "important");
      for (var i = 1; i < svgs.length; i++) {
        var w = svgs[i];
        while (w.parentElement && w.parentElement !== b && w.parentElement.children.length === 1) w = w.parentElement;
        w.style.setProperty("display", "none", "important");
      }
    });
  }
  function tidyChat() {
    var m = document.getElementById("main");
    if (!m) return;
    compactHeader(m);
    var rows = m.querySelectorAll('[role="row"]');
    for (var i = 0; i < rows.length; i++) slimRow(rows[i]);
  }

  // 打开着的抽屉/资料页：找它左上角的「返回/关闭」按钮
  function drawerBack(box) {
    if (!box) return null;
    var r = box.getBoundingClientRect();
    if (r.width < 50 || r.height < 50) return null;
    var bs = box.querySelectorAll('[aria-label="返回"], [aria-label="关闭"], [aria-label="Back"], [aria-label="Close"]');
    for (var i = 0; i < bs.length; i++) { var br = bs[i].getBoundingClientRect(); if (br.width > 0 && br.top < 140) return bs[i]; }
    return null;
  }

  function fitLayer2() {
    var l2 = document.querySelector('[data-wat-pane="layer2"]');
    var c = l2 && l2.firstElementChild;
    if (!c) return;
    var W = window.innerWidth, maxR = 0, n = 0;
    var q = [[c, 0]];
    while (q.length && n < 400) {
      var it = q.shift(), e = it[0], d = it[1]; n++;
      var r = e.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) maxR = Math.max(maxR, r.right);
      if (d < 10) for (var i = 0; i < e.children.length; i++) q.push([e.children[i], d + 1]);
    }
    var cur = parseFloat(c.style.zoom || "1") || 1;
    if (maxR > W + 2) c.style.setProperty("zoom", String(Math.max(0.5, cur * W / maxR).toFixed(3)), "important");
    else if (maxR === 0 && cur !== 1) c.style.removeProperty("zoom");
  }

  setInterval(function () { tagLayout(); syncChat(); tidyChat(); fitLayer2(); }, 500);

  // 手机返回键：面板 → 菜单 → 资料页/抽屉 → 关闭聊天 → 退到后台
  window.__watBack = function () {
    if (closeSheet()) return "ok";
    if (closeGearMenu()) return "ok";
    var b = drawerBack(document.querySelector('[data-wat-pane="layer2"] > *')) || (chatOpen
      ? (drawerBack(document.querySelector('[data-wat-pane="rdrawer"]')) || drawerBack(document.querySelector('[data-wat-pane="layer"] > :nth-child(2)')))
      : drawerBack(document.querySelector('[data-wat-pane="layer"] > :first-child')));
    if (b) { b.click(); return "ok"; }
    // 设置、通话、动态这类底部标签页没有返回箭头：返回键回到「对话」
    if (!chatOpen) {
      var lf = document.querySelector('[data-wat-pane="layer"] > :first-child');
      var open = lf && Array.prototype.some.call(lf.querySelectorAll("*"), function (e) { return e.getBoundingClientRect().height > 100; });
      if (open) {
        var rail = document.querySelector('[data-wat-pane="rail"]');
        var chats = rail && Array.prototype.find.call(rail.querySelectorAll("button, [role='button']"), function (x) { return /^(对话|Chats)$/i.test(x.getAttribute("aria-label") || x.getAttribute("title") || ""); });
        if (chats) { chats.click(); return "ok"; }
      }
    }
    if (chatOpen) {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", keyCode: 27, which: 27, bubbles: true }));
      return "ok";
    }
    return "";
  };

  // 底部导航栏里用不上的「影音内容」
  setInterval(function () {
    var rail = document.querySelector('[data-wat-pane="rail"]');
    if (!rail) return;
    rail.querySelectorAll("button, [role='button']").forEach(function (b) {
      if (b.dataset.watHide) return;
      if (/影音内容|^Media$/i.test(b.getAttribute("aria-label") || b.getAttribute("title") || "")) {
        b.dataset.watHide = "1";
        var it = b;
        while (it.parentElement && it.parentElement !== rail && it.parentElement.children.length === 1) it = it.parentElement;
        it.style.setProperty("display", "none", "important");
      }
    });
  }, 2000);

  // 诊断
  function snapshot() {
    var out = [];
    var root = findRoot();
    out.push("root " + (root ? String(root.className).split(" ").filter(function (c) { return c === "two" || c === "three"; }).join("") + " w" + Math.round(root.getBoundingClientRect().width) : "无"));
    if (root) for (var i = 0; i < root.children.length; i++) {
      var k = root.children[i], r = k.getBoundingClientRect(), cs = getComputedStyle(k);
      out.push(" " + i + " " + (k.getAttribute("data-wat-pane") || "-") + " x" + Math.round(r.left) + " w" + Math.round(r.width) + " " + cs.position + " " + cs.display);
    }
    document.querySelectorAll("#main header button, #main header [role='button']").forEach(function (b) {
      var lab = (b.getAttribute("aria-label") || "") + "|" + (b.getAttribute("title") || "");
      if (/call|通话|视频|video/i.test(lab)) out.push("通话按钮 " + lab + " disabled=" + (b.disabled || b.getAttribute("aria-disabled")));
    });
    var reason = "";
    try { var g = window.require && window.require("WAWebVoipGatingUtils"); reason = g ? (" 原因:" + JSON.stringify(g.getUnsupportedBrowserReason()) + " 可通话:" + g.isCallingEnabled()) : ""; } catch (e) { reason = " 原因读取失败"; }
    out.push("能力 coi:" + window.crossOriginIsolated + " sab:" + typeof window.SharedArrayBuffer + " notif:" + typeof window.Notification + " sw:" + typeof window.SharedWorker + reason);
    out.push("chats " + chatsN + " hook " + !!window.__watPageHook + " vw " + window.innerWidth + " doc " + document.documentElement.scrollWidth);
    return out.join("\n");
  }
  var chatSnap = "";
  setInterval(function () { if (chatOpen) chatSnap = snapshot(); }, 4000);

  // ---------- 弹出菜单（标签、更多…）被屏幕边切掉时，挪回屏幕里 ----------
  function fixPopups() {
    var W = window.innerWidth;
    document.querySelectorAll('[role="menu"], [role="listbox"], [role="dialog"], [role="application"]').forEach(function (m) {
      if (m.closest(".wat-sheet-mask") || m.closest("#main footer")) return;
      var r = m.getBoundingClientRect();
      if (!r.width) return;
      // 比屏幕还宽（表情面板 560 宽）：先收窄到屏幕宽度
      if (r.width > W - 16 && !m.dataset.watNarrow) {
        m.dataset.watNarrow = "1";
        m.style.setProperty("width", (W - 16) + "px", "important");
        m.style.setProperty("max-width", (W - 16) + "px", "important");
        m.style.setProperty("min-width", "0", "important");
        r = m.getBoundingClientRect();
      }
      var shift = 0;
      if (r.left < 6) shift = 8 - r.left;
      else if (r.right > W - 6) shift = (W - 8) - r.right;
      if (Math.abs(shift) < 1) return;
      var cur = parseFloat(m.dataset.watShift || "0");
      m.dataset.watShift = String(cur + shift);
      m.style.setProperty("translate", (cur + shift) + "px 0", "important");
    });
  }
  setInterval(fixPopups, 250);
  // ---------- 聊天列表：客户国家 + 当地时间 ----------
  var chatsMap = {}, chatsAt = 0, chatsN = -1;
  function normName(x) { return String(x || "").replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069\u00a0]/g, " ").replace(/\s+/g, " ").trim().toLowerCase(); }
  window.addEventListener("message", function (e) {
    if (e.source !== window || !e.data || e.data.__wat !== "chats-info") return;
    var m = {};
    (e.data.list || []).forEach(function (x) { m[normName(x.title)] = x.pn; });
    chatsMap = m;
    chatsN = (e.data.list || []).length;
    chatsAt = Date.now();
  });
  function weekday(tz) {
    try { return new Intl.DateTimeFormat("zh-CN", { timeZone: tz, weekday: "short" }).format(new Date()); } catch (e) { return ""; }
  }
  function annotateList() {
    if (chatOpen) return;
    if (Date.now() - chatsAt > (chatsN > 0 ? 30000 : 3000)) { chatsAt = Date.now(); window.postMessage({ __wat: "chats-req", reqId: Date.now() }, "*"); }
    var pane = document.getElementById("side");
    if (!pane) return;
    var spans = pane.querySelectorAll('span[title], [role="listitem"] span[dir="auto"], [role="row"] span[dir="auto"]');
    var seen = new Set();
    for (var i = 0; i < spans.length; i++) {
      var s = spans[i];
      if (s.closest(".wat-row-meta")) continue;
      var title = normName(s.getAttribute("title") || s.textContent);
      var pn = chatsMap[title];
      if (pn) { var row = s.closest('[role="listitem"], [role="row"]') || s.parentElement; if (seen.has(row)) continue; seen.add(row); }
      var holder = s.parentElement;
      if (!holder) continue;
      var meta = holder.querySelector(":scope > .wat-row-meta");
      if (!pn) { if (meta) meta.remove(); continue; }
      var cc = typeof watTzCode === "function" ? watTzCode(pn) : "";
      var t = cc ? watLocalTime(cc) : null;
      if (!t) { if (meta) meta.remove(); continue; }
      var text = t.country + " " + weekday(t.tz) + " " + t.time;
      if (!meta) { meta = document.createElement("span"); meta.className = "wat-row-meta"; holder.appendChild(meta); }
      if (meta.textContent !== text) meta.textContent = text;
      meta.classList.toggle("wat-night", !!t.night);
    }
  }
  setInterval(annotateList, 1500);

  // ---------- 打语音电话前：语音同传面板 ----------
  var VOICES = [
    ["clone", "实时复刻（你的声音）", "通话里先学你的声音：第一句是标准音，之后就是你的声音"],
    ["Tina", "温暖女声", ""], ["Serena", "温柔女声", ""], ["Maia", "知性女声", ""],
    ["Ethan", "阳光男声", ""], ["Andre", "沉稳男声", ""], ["Harvey", "低沉男声", ""]
  ];
  var QUICK = ["en", "ar", "fr", "pt", "es", "ru", "hi", "ur", "ms", "id", "tr", "ja", "ko", "vi", "th"];
  var bypass = false, sheet = null;

  function isVoiceCallButton(el) {
    if (!el) return false;
    var label = (el.getAttribute("aria-label") || el.getAttribute("title") || "").trim();
    if (/^(语音通话|语音电话|voice call|audio call)$/i.test(label)) return true;
    if (el.querySelector && el.querySelector('[data-icon="voice-call"], [data-icon="audio-call"], [data-icon="voice-call-refreshed"], [data-icon="call-refreshed"]')) return true;
    var txt = (el.textContent || "").trim();
    return el.getAttribute("role") === "menuitem" && /^(语音通话|语音电话|voice call|audio call)$/i.test(txt);
  }
  document.addEventListener("click", function (e) {
    if (bypass) return;
    var t = e.target && e.target.closest && e.target.closest('button, [role="button"], [role="menuitem"], li');
    if (!t || !isVoiceCallButton(t)) return;
    var info = window.__watInfo && window.__watInfo();
    if (!info || !info.ready) return; // 没开同传，就照常打电话
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
    showSheet(t, info);
  }, true);

  function el(tag, cls, text) {
    var x = document.createElement(tag);
    if (cls) x.className = cls;
    if (text != null) x.textContent = text;
    return x;
  }
  function langName(code) {
    var l = (typeof WAT_LANGS !== "undefined" ? WAT_LANGS : []).find(function (x) { return x[0] === code || x[0].split("-")[0] === code; });
    return l ? l[1].split(" ")[0] : code;
  }

  function showSheet(btn, info) {
    closeSheet();
    var lang = (info.lang || "en").split("-")[0];
    if (lang === "zh") lang = "en";
    var voice = info.voice || "Tina";
    var showAll = false;
    var back = el("div", "wat-sheet-mask");
    var box = el("div", "wat-sheet");
    back.appendChild(box);
    function render() {
      box.textContent = "";
      box.appendChild(el("div", "wat-sheet-grip"));
      var head = el("div", "wat-sheet-head");
      head.appendChild(el("div", "wat-sheet-title", "语音同传"));
      var x = el("button", "wat-sheet-x", "×"); x.type = "button"; x.setAttribute("aria-label", "关闭");
      x.onclick = closeSheet;
      head.appendChild(x);
      box.appendChild(head);

      box.appendChild(el("div", "wat-sheet-label", "对方听到"));
      var chips = el("div", "wat-sheet-card wat-chips");
      var codes = showAll ? (WAT_LANGS || []).map(function (l) { return l[0].split("-")[0]; }).filter(function (c, i, a) { return c !== "zh" && a.indexOf(c) === i; }) : QUICK.slice();
      if (codes.indexOf(lang) < 0) codes.unshift(lang);
      codes.forEach(function (c) {
        var b = el("button", "wat-chip" + (c === lang ? " on" : ""), langName(c));
        b.type = "button";
        b.onclick = function () { lang = c; render(); };
        chips.appendChild(b);
      });
      if (!showAll) {
        var more = el("button", "wat-chip wat-chip-more", "更多语言 ›");
        more.type = "button";
        more.onclick = function () { showAll = true; render(); };
        chips.appendChild(more);
      }
      box.appendChild(chips);

      box.appendChild(el("div", "wat-sheet-label", "用谁的声音"));
      var list = el("div", "wat-sheet-card wat-voices");
      VOICES.forEach(function (v) {
        var row = el("label", "wat-voice-row");
        var r = el("input"); r.type = "radio"; r.name = "wat-voice"; r.checked = v[0] === voice;
        r.onchange = function () { voice = v[0]; render(); };
        row.appendChild(r);
        row.appendChild(el("span", "wat-voice-name", v[1]));
        list.appendChild(row);
        if (v[2] && v[0] === voice) list.appendChild(el("div", "wat-voice-note", v[2]));
      });
      box.appendChild(list);
      box.appendChild(el("div", "wat-sheet-foot", "只对这通电话有效，接通后自动开始同传。通话请戴耳机。"));

      var btns = el("div", "wat-sheet-btns");
      var direct = el("button", "wat-sheet-direct", "改为直接拨打"); direct.type = "button";
      direct.onclick = function () { go(true); };
      var call = el("button", "wat-sheet-call", "拨打"); call.type = "button";
      call.onclick = function () { go(false); };
      btns.appendChild(direct);
      btns.appendChild(call);
      box.appendChild(btns);
    }
    function go(isDirect) {
      window.postMessage({ __wat: "call-prefs", prefs: { lang: lang, voice: voice, direct: isDirect } }, "*");
      closeSheet();
      setTimeout(function () {
        bypass = true;
        try { btn.click(); } finally { setTimeout(function () { bypass = false; }, 300); }
      }, 150);
    }
    back.addEventListener("click", function (e) { if (e.target === back) closeSheet(); });
    render();
    document.body.appendChild(back);
    sheet = back;
  }
  function closeSheet() {
    if (!sheet) return false;
    sheet.remove();
    sheet = null;
    return true;
  }

  function showDiag() {
    closeSheet();
    var back = el("div", "wat-sheet-mask");
    var box = el("div", "wat-sheet");
    box.appendChild(el("div", "wat-sheet-grip"));
    var head = el("div", "wat-sheet-head");
    head.appendChild(el("div", "wat-sheet-title", "排版诊断"));
    var x = el("button", "wat-sheet-x", "×"); x.type = "button"; x.onclick = closeSheet;
    head.appendChild(x);
    box.appendChild(head);
    var pre = el("pre", "wat-diag", "【列表页】\n" + snapshot() + "\n\n【聊天页】\n" + (chatSnap || "（还没打开过聊天：先点开一个聊天，返回后再看）"));
    box.appendChild(pre);
    back.appendChild(box);
    back.addEventListener("click", function (e) { if (e.target === back) closeSheet(); });
    document.body.appendChild(back);
    sheet = back;
  }

  // ---------- 右下角小齿轮：设置、通话记录、刷新 ----------
  var gearMenu = null;
  function closeGearMenu() {
    if (!gearMenu) return false;
    gearMenu.remove();
    gearMenu = null;
    return true;
  }
  function ensureGear() {
    if (document.querySelector(".wat-gear") || !document.body) return;
    var g = el("button", "wat-gear");
    g.type = "button";
    g.setAttribute("aria-label", "翻译设置");
    g.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M19.14 12.94c.04-.3.06-.61.06-.94s-.02-.64-.07-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.49.49 0 0 0-.59-.22l-2.39.96a7 7 0 0 0-1.62-.94l-.36-2.54a.48.48 0 0 0-.48-.41h-3.84a.47.47 0 0 0-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96a.48.48 0 0 0-.59.22L2.74 8.87a.47.47 0 0 0 .12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32a.48.48 0 0 0-.12-.61zM12 15.6a3.6 3.6 0 1 1 0-7.2 3.6 3.6 0 0 1 0 7.2z"/></svg>';
    g.onclick = function () {
      if (closeGearMenu()) return;
      gearMenu = el("div", "wat-gear-menu");
      [["翻译和同传设置", function () { N && N.openSettings(); }],
       ["通话记录", function () { N && N.openCalls(); }],
       ["排版诊断（截图发给开发）", showDiag],
       ["刷新页面", function () { location.reload(); }]].forEach(function (it) {
        var b = el("button", "", it[0]);
        b.type = "button";
        b.onclick = function () { closeGearMenu(); it[1](); };
        gearMenu.appendChild(b);
      });
      document.body.appendChild(gearMenu);
    };
    document.body.appendChild(g);
  }
  setInterval(ensureGear, 1500);
})();
