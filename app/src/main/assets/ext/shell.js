// App 外壳。手机：底部四个标签（聊天 / 通话 / 动态 / 我的）、聊天页顶部的语言和报价币种、输入框上方的翻译条。
// 电脑（__watDeskShell）：右边一条工具栏和侧面板，翻译条固定在输入框上方。
// 两边共用：常用语、价格换算、汇率、客户跟进、单证入口。
// 只读写本机的数据；任何消息都要你自己点发送才会发出去。
(function () {
  "use strict";
  if (window.__watShell || !window.WatNative || !window.__watShim) return;
  window.__watShell = true;
  var N = window.WatNative;
  var store = window.__watShim.storage.local;
  var rt = window.__watShim.runtime;
  var html = document.documentElement;
  html.classList.add("wsh");
  var DESK = !!window.__watDeskShell; // 电脑版
  if (DESK) html.classList.add("wsh-desk");

  function $(s, root) { return (root || document).querySelector(s); }
  function A() { return window.__watApi || null; }
  function toast(m, bad) { var a = A(); if (a) a.toast(m, bad); }
  function el(tag, cls, text) {
    var x = document.createElement(tag);
    if (cls) x.className = cls;
    if (text != null) x.textContent = text;
    return x;
  }
  function btn(cls, text, fn) {
    var b = el("button", cls, text);
    b.type = "button";
    if (fn) b.addEventListener("click", function (e) { e.preventDefault(); e.stopPropagation(); fn(e); });
    return b;
  }

  // ---------- 图标（线条画，跟着文字颜色走） ----------
  var ICONS = {
    chat: '<path d="M20.5 11.6c0 4.5-3.8 8.1-8.5 8.1-1.3 0-2.600-.3-3.7-.8L3.6 20.4l1.4-4.1a7.800 7.800 0 0 1-1.500-4.700c0-4.500 3.800-8.100 8.500-8.100s8.500 3.600 8.500 8.100z"/>',
    phone: '<path d="M5.5 3.8h3.3l1.7 4.3-2.2 1.5a11.5 11.5 0 0 0 6.1 6.1l1.500-2.2 4.3 1.7v3.3a1.8 1.8 0 0 1-1.9 1.8C10.500 19.800 4.200 13.500 3.700 5.700a1.800 1.800 0 0 1 1.8-1.9z"/>',
    work: '<rect x="4" y="5" width="16" height="16" rx="3"/><path d="M9 3.500v3M15 3.500v3M8 12h8M8 16h5"/>',
    status: '<circle cx="12" cy="12" r="3.600"/><path d="M10.500 3.600a8.500 8.500 0 0 0-6.800 6.600M3.700 13.900a8.500 8.500 0 0 0 14.300 4.200M20.300 10.200a8.500 8.500 0 0 0-6.800-6.600"/>',
    me: '<circle cx="12" cy="8" r="3.800"/><path d="M4.500 20.500c1.200-3.800 4.100-5.700 7.500-5.700s6.300 1.900 7.500 5.700"/>',
    newchat: '<path d="M20.5 11.6c0 4.5-3.8 8.1-8.5 8.1-1.3 0-2.600-.3-3.7-.8L3.6 20.4l1.4-4.1a7.800 7.800 0 0 1-1.500-4.700c0-4.500 3.800-8.100 8.500-8.100s8.500 3.600 8.500 8.100z"/><path d="M12 8.200v7M8.500 11.700h7"/>',
    globe: '<circle cx="12" cy="12" r="8.500"/><path d="M3.500 12h17M12 3.500c2.400 2.400 3.500 5.200 3.500 8.500s-1.100 6.100-3.500 8.500c-2.400-2.400-3.500-5.200-3.500-8.500s1.100-6.100 3.500-8.500z"/>',
    coin: '<circle cx="12" cy="12" r="8.500"/><path d="M14.800 9.200c-.5-1-1.500-1.500-2.800-1.500-1.600 0-2.700.8-2.700 2.100 0 3 5.700 1.400 5.700 4.400 0 1.300-1.200 2.100-2.9 2.100-1.4 0-2.500-.6-3-1.600M12 6.200v1.500M12 16.300v1.500"/>',
    tag: '<path d="M4 4.500h7.300l8.700 8.700-7 7-8.700-8.700V4.500z"/><circle cx="8.500" cy="9" r="1.300"/>',
    doc: '<path d="M6 3.500h8.500L19 8v12.500H6z"/><path d="M14 3.500V8.500h5M9 13h7M9 16.500h5"/>',
    fx: '<path d="M4 8.500h14l-3.500-3.500M20 15.500H6l3.500 3.500"/>',
    lines: '<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9h8M8 12.500h5"/>',
    people: '<circle cx="9" cy="8.500" r="3.300"/><path d="M3 19.500c.9-3.200 3.2-4.800 6-4.800s5.100 1.600 6 4.800M16 5.600a3.3 3.3 0 0 1 0 5.9M18 14.900c1.6.8 2.6 2.3 3 4.6"/>',
    chev: '<path d="M9.500 6l6 6-6 6"/>',
    down: '<path d="M7 10l5 5 5-5"/>',
    check: '<path d="M5 12.500l4.500 4.500L19 7.500"/>',
    back: '<path d="M14.500 5.500L8 12l6.500 6.500"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M12 3v2.500M12 18.500V21M3 12h2.500M18.500 12H21M5.600 5.600l1.800 1.8M16.600 16.600l1.8 1.800M18.400 5.600l-1.8 1.800M7.400 16.600l-1.8 1.8"/>',
    bell: '<path d="M6 16.500V11a6 6 0 0 1 12 0v5.500l1.500 2h-15zM10 21h4"/>',
    refresh: '<path d="M19 12a7 7 0 1 1-2.100-5M19 4v4h-4"/>',
    info: '<circle cx="12" cy="12" r="8.500"/><path d="M12 11v5.500M12 7.500v.200"/>',
    pics: '<rect x="3.500" y="5" width="17" height="14" rx="2.500"/><circle cx="9" cy="10" r="1.600"/><path d="M4 16.500l5-4 3.500 3 3-2.500 4.500 3.500"/>',
    bolt: '<path d="M13 3L5.500 13.500H11L10 21l8-11h-5.500z"/>',
    trend: '<path d="M4 17l5.500-5.500 3.500 3.500L20 8M14.500 8H20v5.500"/>',
    cash: '<rect x="3" y="6.500" width="18" height="11" rx="2"/><circle cx="12" cy="12" r="2.500"/><path d="M6.500 12h.200M17.500 12h.200"/>',
    plane: '<path d="M21 3L3 10.500l7 2.500 2.500 7.500zM10 13l5-4.500"/>',
    bubble: '<circle cx="12" cy="11.500" r="8"/><path d="M7 17.500L5 20.500l4.500-1.200"/>',
    engine: '<path d="M7 8h7l3 3h2.500v7H17l-2 2H9l-2-3H4v-6h3zM9 4.500h5M11.500 4.500V8"/>',
    palette: '<path d="M12 3.500a8.500 8.500 0 1 0 0 17c1.600 0 2-1 1.500-2s0-2.500 1.500-2.500h2.500c1.800 0 3-1.200 3-3.500 0-5-3.800-9-8.500-9z"/><path d="M7.500 12h.200M10 7.800h.200M15 7.800h.200"/>',
    bag: '<rect x="3.500" y="7.500" width="17" height="12.500" rx="2.500"/><path d="M9 7.500V5.500a1.500 1.500 0 0 1 1.500-1.500h3A1.500 1.500 0 0 1 15 5.500v2M3.500 12.500h17"/>',
    shield: '<path d="M12 3.500l7.500 2.800v5.200c0 4.600-3.100 7.800-7.500 9-4.400-1.200-7.500-4.400-7.500-9V6.300z"/><path d="M8.800 11.800l2.300 2.300 4.200-4.200"/>',
    update: '<path d="M7 17.500a4.500 4.500 0 0 1-.500-9A6 6 0 0 1 18 9.800a3.900 3.900 0 0 1-.500 7.700M12 11.500V20M9 17l3 3 3-3"/>',
    search: '<circle cx="11" cy="11" r="6.500"/><path d="M16 16l4 4"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    inc: '<path d="M17.500 6.500L7 17M7 9v8h8"/>',
    out: '<path d="M6.500 17.500L17 7M9 7h8v8"/>',
    video: '<rect x="3.500" y="6.500" width="11.500" height="11" rx="2.500"/><path d="M15 11l5.500-3v8L15 13"/>',
    text: '<path d="M5 7V5h14v2M12 5v14M9 19h6"/>',
    save: '<path d="M12 4v10.500M8 10.500l4 4 4-4M5 19.500h14"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    addme: '<circle cx="10" cy="8.500" r="3.500"/><path d="M3.500 19.500c1-3.300 3.500-5 6.500-5 1.500 0 2.900.4 4 1.200M18 13v6M15 16h6"/>',
    send: '<path d="M4 12L20 4.500 15 20l-3.500-6.500zM11.500 13.500L20 4.500"/>'
  };
  // 底部标签选中时用实心图标
  var SOLID = {
    chat: '<path d="M12 3C7.000 3 3 6.800 3 11.600c0 1.700.5 3.300 1.400 4.600L3 20.800l4.800-1.400c1.300.6 2.700.9 4.200.9 5 0 9-3.900 9-8.700S17 3 12 3zM8 10.300h8a.9.900 0 0 0 0-1.800H8a.9.900 0 0 0 0 1.800zm0 4h5a.9.900 0 0 0 0-1.800H8a.9.900 0 0 0 0 1.800z"/>',
    phone: '<path d="M5.500 3h3.300c.4 0 .7.2.8.5l1.700 4.300c.1.4 0 .8-.3 1L9.300 10.100a11 11 0 0 0 4.600 4.600l1.300-1.700c.2-.3.7-.4 1-.3l4.300 1.700c.3.2.5.5.5.8v3.300a2.500 2.500 0 0 1-2.700 2.500C10.000 20.400 3.600 14 3 5.700A2.500 2.500 0 0 1 5.500 3z"/>',
    work: '<path d="M7 3.500a1 1 0 0 1 2 0V4h6v-.5a1 1 0 0 1 2 0V4a4 4 0 0 1 4 4v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V8a4 4 0 0 1 4-4zM8 11a1 1 0 0 0 0 2h8a1 1 0 0 0 0-2zm0 4a1 1 0 0 0 0 2h5a1 1 0 0 0 0-2z"/>',
    status: '<circle cx="12" cy="12" r="5"/><path d="M10.300 2.600a9.500 9.500 0 0 0-7.600 7.500l2 .3a7.500 7.500 0 0 1 6-5.800zM2.700 13.900a9.500 9.500 0 0 0 16 4.800l-1.400-1.500a7.500 7.500 0 0 1-12.600-3.700zM21.300 10.100a9.500 9.500 0 0 0-7.600-7.500l-.4 2a7.500 7.500 0 0 1 6 5.800z"/>',
    me: '<circle cx="12" cy="7.800" r="4.600"/><path d="M12 14c-4.200 0-7.400 2.300-8.600 6.300-.2.600.3 1.200.9 1.200h15.400c.6 0 1.100-.6.9-1.200C19.400 16.300 16.200 14 12 14z"/>'
  };
  function solid(name, size) {
    var s = el("span", "wsh-ic wsh-solid");
    s.innerHTML = '<svg viewBox="0 0 24 24" width="' + size + '" height="' + size + '" fill="currentColor" fill-rule="evenodd" aria-hidden="true">' + SOLID[name] + "</svg>";
    return s;
  }
  function icon(name, size) {
    var s = el("span", "wsh-ic wsh-ic-" + name);
    s.innerHTML = '<svg viewBox="0 0 24 24" width="' + (size || 22) + '" height="' + (size || 22) +
      '" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICONS[name] + "</svg>";
    return s;
  }

  // ---------- 设置和数据（存在手机上） ----------
  var QR_DEFAULT = [
    "您好，很高兴认识您！请问您需要什么款式、尺寸和数量？",
    "这是我们的款式图片，请看看喜欢哪一款。",
    "请问您大概需要多少个？数量确定后我给您报价。",
    "请问货发到哪个港口或城市？我帮您算运费。",
    "请问您方便用什么方式付款？",
    "好的，我确认一下，稍后回复您。"
  ];
  var DEF = { mine: "", quickReplies: null, priceConvert: true, markup: 0, quoteCur: "USD", custCur: {}, myRates: {}, useLow: true, crm: {}, previewFirst: false, namesZh: true, chatSums: {}, dealRules: {}, custOpen: true, colorMoved: false, foreignColor: "", textSize: "m", textLevel: 0, wall: "", wallPic: "", zhTop: false, catRecent: [], callRecs: [], callsSeen: 0 };
  var S = JSON.parse(JSON.stringify(DEF));
  S.quickReplies = QR_DEFAULT.slice();
  var storeReady = false;
  store.get(DEF, function (s) {
    for (var k in s) S[k] = s[k];
    storeReady = true;
    textLook(); zhPlace(); wallLook();
    if (!DESK) {
      mineLook();
      if (!S.colorMoved && A()) { // 新样子的默认蓝更深、更清楚；自己选过别的颜色的不动
        var was = A().getSettings().transColor;
        if (was === "#1a73e8" || was == null) A().setSetting("transColor", ""); else if (was === "") A().setSetting("transColor", "#14161a");
        save("colorMoved", true);
      }
    }
    if (!S.chatSums) S.chatSums = {};
    if (!S.dealRules) S.dealRules = {};
    if (!S.quickReplies) S.quickReplies = QR_DEFAULT.slice();
    if (!S.crm) S.crm = {};
    if (!S.custCur) S.custCur = {};
    if (!S.myRates) S.myRates = {};
    if (!S.callRecs) S.callRecs = [];
    if (!S.callsSeen) save("callsSeen", Date.now()); // 以前的未接不算红点
    paintBars();
    if (S.priceConvert) setTimeout(function () { getRates().then(dropOdd); getLow(); }, DESK ? 3000 : 15000); // 先把汇率备好，报价时不用等
  });
  function save(k, v) { S[k] = v; var o = {}; o[k] = v; store.set(o); }

  window.__watNamesOff = function () { return !S.namesZh; };

  // ---------- 当前客户 ----------
  var cinfo = { key: "", pn: "", chat: "", title: "", lang: "", remembered: false, isGroup: false };
  var cinfoAt = 0, cinfoTitle = "";
  function headTitle() {
    var h = $("#main header");
    var sp = h && (h.querySelector("span[dir='auto']") || h.querySelector("span[title]"));
    return sp ? (sp.textContent || "").trim() : "";
  }
  function refreshCinfo(force) {
    var t = headTitle(), a = A();
    if (!a || (!force && t === cinfoTitle && Date.now() - cinfoAt < 2000)) return Promise.resolve(cinfo);
    cinfoTitle = t;
    cinfoAt = Date.now();
    return a.custInfo().then(function (c) {
      if (!c.title) c.title = t;
      cinfo = c;
      paintBars();
      return c;
    }, function () { return cinfo; });
  }
  function short(code) {
    if (!code) return "";
    var l = WAT_LANGS.find(function (x) { return x[0] === code; }) ||
      WAT_LANGS.find(function (x) { return x[0].split("-")[0] === String(code).split("-")[0]; });
    return l ? l[1].split(" ")[0] : code;
  }

  // ---------- 头像：WhatsApp 里有照片就用照片，没有就是名字第一个字，每个人固定一种颜色 ----------
  var TINTS = [["#dcebff", "#1450c4"], ["#ebe4ff", "#5b39c4"], ["#d6f3ef", "#0b6f68"], ["#ffecd2", "#9a5200"], ["#ffe1e4", "#b3263a"], ["#dff3dc", "#22712f"]];
  function picOf(id) {
    try {
      var w = typeof id === "string" ? waIn("WAWebWidFactory").createWid(/@/.test(id) ? id : id + "@c.us") : id;
      var p = w && waIn("WAWebProfilePicThumbCollection").ProfilePicThumbCollection.get(w);
      return (p && (p.img || p.eurl)) || "";
    } catch (e) { return ""; }
  }
  function ava(name, id) {
    var a = el("span", "wsh-ava", initial(name));
    if (DESK) return a;
    var n = 0, s = String(name || ""), url = id ? picOf(id) : "";
    for (var i = 0; i < s.length; i++) n = (n * 31 + s.charCodeAt(i)) % 997;
    a.style.background = TINTS[n % TINTS.length][0];
    a.style.color = TINTS[n % TINTS.length][1];
    if (url) { // 照片打不开就还是那个字
      var im = new Image();
      im.onload = function () { a.textContent = ""; a.appendChild(im); };
      im.alt = "";
      im.src = url;
    }
    return a;
  }

  // ---------- 弹出面板 ----------
  var sheets = [];
  function openSheet(opts) {
    var mask = el("div", "wsh-mask" + (opts.full ? " wsh-drawer" : "")), box = el("div", "wsh-sheet" + (opts.wide ? " wsh-wide" : "") + (opts.full ? " wsh-full" : opts.tall ? " wsh-tall" : ""));
    var head = el("div", "wsh-sh-head");
    var s = { mask: mask, body: el("div", "wsh-sh-body") };
    // 电脑上：弹窗打开时键盘不能还停在聊天输入框里。手机上：长的面板要把键盘收起来，不然挡住一半；关掉时再放回去
    var typing = DESK || opts.tall || opts.full ? document.activeElement : null;
    if (typing && typing.blur) typing.blur();
    if (!DESK && typing && N.hideKeyboard) { N.hideKeyboard(); setTimeout(function () { N.hideKeyboard(); }, 300); } // 点按钮时安卓会自己又把键盘弹出来
    s.close = function (silent) {
      var i = sheets.indexOf(s);
      if (i < 0) return;
      sheets.splice(i, 1);
      mask.remove();
      if (!DESK) bars(false);
      if (typing && typing.isContentEditable && typing.isConnected && !sheets.length) typing.focus();
      if (opts.onClose && silent !== true) opts.onClose();
    };
    s.left = btn("wsh-sh-btn", opts.left || "关闭", function () { s.close(); });
    s.right = opts.right ? btn("wsh-sh-btn wsh-sh-strong", opts.right.text, function () { if (opts.right.fn() !== false) s.close(); }) : el("span", "wsh-sh-btn");
    if (DESK) head.append(s.left, el("div", "wsh-sh-title", opts.title), s.right);
    else { // 手机：整页的左上角是返回，小窗口右上角是叉
      var x = btn("wsh-sh-x", "", function () { s.close(); }), title = el("div", "wsh-sh-title", opts.title);
      x.appendChild(icon(opts.full ? "back" : "close", opts.full ? 24 : 18));
      x.setAttribute("aria-label", opts.full ? "返回" : "关闭");
      if (opts.full) head.append(x, title, s.right);
      else head.append(title, opts.right ? s.right : "", opts.left === " " ? "" : x);
    }
    box.append(head, s.body);
    mask.appendChild(box);
    mask.addEventListener("click", function (e) { if (e.target === mask) s.close(); });
    ["keydown", "keypress", "keyup", "paste"].forEach(function (ev) { mask.addEventListener(ev, function (e) { e.stopPropagation(); }); });
    document.body.appendChild(mask);
    sheets.push(s);
    if (!DESK) bars(false);
    return s;
  }
  function note(text) { return el("div", "wsh-note", text); }
  function label(text) { return el("div", "wsh-label", text); }
  function input(cls, placeholder, type) {
    var i = el("input", cls || "wsh-input");
    i.type = type || "text";
    i.placeholder = placeholder || "";
    return i;
  }
  function rows(items) {
    var card = el("div", "wsh-card wsh-rows");
    items.forEach(function (it) {
      var r = btn("wsh-row", "", it.fn);
      if (it.icon) {
        var t = icon(it.icon, 20);
        if (it.color) t.style.color = it.color;
        r.appendChild(t);
      }
      var m = el("span", "wsh-row-m");
      m.appendChild(el("span", "wsh-row-t", it.title));
      if (it.sub) m.appendChild(el("span", "wsh-row-s", it.sub));
      r.appendChild(m);
      if (it.value != null) r.appendChild(el("span", "wsh-row-v", it.value));
      r.appendChild(icon("chev", 16));
      card.appendChild(r);
    });
    return card;
  }
  function switchBtn(on, fn) {
    var sw = btn("wsh-switch" + (on ? " on" : ""), "", function () {
      on = !on;
      sw.classList.toggle("on", on);
      sw.setAttribute("aria-checked", String(on));
      fn(on);
    });
    sw.setAttribute("role", "switch");
    sw.setAttribute("aria-checked", String(!!on));
    return sw;
  }
  function toggleRow(title, sub, on, fn) {
    var r = el("div", "wsh-row"), m = el("span", "wsh-row-m");
    m.appendChild(el("span", "wsh-row-t", title));
    if (sub) m.appendChild(el("span", "wsh-row-s", sub));
    var sw = switchBtn(on, fn);
    sw.setAttribute("aria-label", title);
    r.append(m, sw);
    return r;
  }
  function selectRow(title, value, options, fn) {
    var r = el("label", "wsh-row"), m = el("span", "wsh-row-m");
    m.appendChild(el("span", "wsh-row-t", title));
    var sel = el("select", "wsh-select");
    options.forEach(function (o) {
      var x = el("option", "", o[1]);
      x.value = o[0];
      sel.appendChild(x);
    });
    sel.value = value;
    sel.addEventListener("change", function () { fn(sel.value); });
    r.append(m, sel);
    return r;
  }

  // ---------- 语言 ----------
  function sheetLang() {
    refreshCinfo(true).then(function (c) {
      var s = openSheet({ title: "发送翻译成", left: "取消", tall: true });
      if (!DESK) {
        var on0 = el("div", "wsh-card wsh-rows"), sw0 = switchBtn(settings().enterTranslate !== false, function (v) { A().setSetting("enterTranslate", v); paintCompose(); });
        sw0.setAttribute("aria-label", "发送时自动翻译");
        on0.appendChild(setRow("plane", "发送时自动翻译", "关掉就按你打的原文发", sw0));
        s.body.appendChild(on0);
      }
      var pickLang = function (code) { s.close(); A().setCustomerLang(code).then(function () { refreshCinfo(true); }); };
      if (!DESK) {
        var often = el("div", "wsh-often");
        ["en", "ar", "fr", "es", "pt", "ur", "fa", "ru", "hi"].forEach(function (k) {
          if (WAT_LANGS.some(function (l) { return l[0] === k; })) often.appendChild(btn(c.lang === k ? "on" : "", short(k), function () { pickLang(k); }));
        });
        s.body.append(often, note("你打中文，客户收到的是这个语言。每个客户单独记住。"));
      } else s.body.appendChild(note("你输入中文，发出去的是这个语言。每个客户单独记住。"));
      var q = input("wsh-input wsh-search", "搜索语言");
      var list = el("div", "wsh-card wsh-rows");
      s.body.append(q, list);
      function draw() {
        list.textContent = "";
        var kw = q.value.trim().toLowerCase();
        [["auto", "自动（按号码和消息判断）", ""]].concat(WAT_LANGS).forEach(function (l) {
          if (kw && (l[1] + " " + (l[2] || "") + " " + (l[3] || "")).toLowerCase().indexOf(kw) < 0) return;
          var on = c.remembered ? l[0] === c.lang : l[0] === "auto";
          var r = btn("wsh-row wsh-pick" + (on ? " on" : ""), "", function () {
            s.close();
            A().setCustomerLang(l[0] === "auto" ? "" : l[0]).then(function () { refreshCinfo(true); });
          });
          var m = el("span", "wsh-row-m");
          m.appendChild(el("span", "wsh-row-t", l[1]));
          if (l[0] === "auto" && !c.remembered && c.lang) m.appendChild(el("span", "wsh-row-s", "现在判断为" + short(c.lang)));
          r.appendChild(m);
          if (on) r.appendChild(icon("check", 20));
          list.appendChild(r);
        });
      }
      q.addEventListener("input", draw);
      draw();
    });
  }

  // ---------- 汇率和价格换算 ----------
  var CURS = [["USD", "美元"], ["EUR", "欧元"], ["GBP", "英镑"], ["CNY", "人民币（不换算）"], ["NGN", "尼日利亚奈拉"], ["DZD", "阿尔及利亚第纳尔"],
    ["SAR", "沙特里亚尔"], ["AED", "阿联酋迪拉姆"], ["KES", "肯尼亚先令"], ["GHS", "加纳塞地"], ["XOF", "西非法郎"], ["XAF", "中非法郎"],
    ["EGP", "埃及镑"], ["MAD", "摩洛哥迪拉姆"], ["TZS", "坦桑尼亚先令"], ["UGX", "乌干达先令"], ["ETB", "埃塞俄比亚比尔"], ["ZAR", "南非兰特"],
    ["IQD", "伊拉克第纳尔"], ["QAR", "卡塔尔里亚尔"], ["KWD", "科威特第纳尔"], ["OMR", "阿曼里亚尔"], ["LYD", "利比亚第纳尔"], ["INR", "印度卢比"],
    ["PKR", "巴基斯坦卢比"], ["BDT", "孟加拉塔卡"], ["RUB", "俄罗斯卢布"], ["TRY", "土耳其里拉"], ["BRL", "巴西雷亚尔"], ["AOA", "安哥拉宽扎"],
    ["JPY", "日元"], ["KRW", "韩元"], ["HKD", "港币"], ["MYR", "马来西亚林吉特"], ["THB", "泰铢"], ["VND", "越南盾"], ["IDR", "印尼盾"]];
  // 其余的全球货币，中文名由系统给
  var curNames = null;
  try { curNames = new Intl.DisplayNames(["zh-CN"], { type: "currency" }); } catch (e) {}
  ("AFN ALL AMD ARS AUD AWG AZN BAM BBD BHD BIF BMD BND BOB BSD BTN BWP BYN BZD CAD CDF CHF CLP COP CRC CUP CVE CZK DJF DKK DOP ERN FJD FKP GEL GIP GMD GNF GTQ GYD HNL HTG HUF ILS IRR ISK JMD JOD KGS KHR KMF KYD KZT " +
    "LAK LBP LKR LRD LSL MDL MGA MKD MMK MNT MOP MRU MUR MVR MWK MXN MZN NAD NIO NOK NPR NZD PAB PEN PGK PHP PLN PYG RON RSD RWF SBD SCR SDG SEK SGD SHP SLE SOS SRD SSP STN SYP SZL TJS TMT TND TOP TTD TWD UAH UYU UZS VES VUV WST XCD XCG XPF YER ZMW ZWG")
    .split(" ").map(function (c) { return [c, { SLE: "塞拉利昂利昂", XCG: "加勒比盾", ZWG: "津巴布韦金币" }[c] || (curNames && curNames.of(c)) || c]; })
    .sort(function (x, y) { return x[1].localeCompare(y[1], "zh-CN"); })
    .forEach(function (x) { CURS.push(x); });
  // 主要市场是非洲、中东、拉美：这些排前面，每个地区里大市场在前
  var REGIONS = [["通用", "USD EUR GBP CNY"],
    ["非洲", "NGN GHS KES TZS UGX ETB ZAR XOF XAF AOA CDF ZMW MZN RWF EGP DZD MAD TND LYD SDG SOS SSP GNF SLE LRD GMD MRU CVE STN MGA MUR SCR KMF DJF ERN BIF MWK ZWG BWP NAD LSL SZL"],
    ["中东", "IQD SAR AED KWD QAR OMR BHD JOD LBP YER SYP IRR ILS TRY"],
    ["拉美", "MXN COP PEN CLP BRL ARS VES BOB PYG UYU GTQ HNL NIO CRC PAB DOP CUP HTG JMD TTD GYD SRD BZD BBD BSD AWG XCG XCD KYD"]];
  var regionOf = {};
  REGIONS = REGIONS.map(function (g) {
    return [g[0], g[1].split(" ").map(function (c) { regionOf[c] = g[0]; return CURS.find(function (x) { return x[0] === c; }); })];
  });
  REGIONS.push(["其他", CURS.filter(function (x) { return !regionOf[x[0]]; })]);
  CURS = [].concat.apply([], REGIONS.map(function (g) { return g[1]; }));
  // 客户区号 → 当地货币
  var LOCAL_CUR = {};
  ("USD:1,503,507,593,670,680,691,692 EUR:30,31,32,33,34,39,43,49,351,352,353,356,357,358,359,370,371,372,376,377,378,382,383,385,386,421,262,590,594,596 GBP:44 RUB:7 EGP:20 ZAR:27 HUF:36 RON:40 CHF:41,423 DKK:45,298,299 SEK:46 NOK:47 PLN:48 PEN:51 MXN:52 CUP:53 ARS:54 BRL:55 CLP:56 COP:57 VES:58 " +
    "MYR:60 AUD:61,674,686,688 IDR:62 PHP:63 NZD:64,682,683,690 SGD:65 THB:66 JPY:81 KRW:82 VND:84 CNY:86 TRY:90 INR:91 PKR:92 AFN:93 LKR:94 MMK:95 IRR:98 SSP:211 MAD:212 DZD:213 TND:216 LYD:218 GMD:220 XOF:221,223,225,226,227,228,229,245 MRU:222 GNF:224 MUR:230 LRD:231 SLE:232 GHS:233 NGN:234 " +
    "XAF:235,236,237,240,241,242 CVE:238 STN:239 CDF:243 AOA:244 SCR:248 SDG:249 RWF:250 ETB:251 SOS:252 DJF:253 KES:254 TZS:255 UGX:256 BIF:257 MZN:258 ZMW:260 MGA:261 ZWG:263 NAD:264 MWK:265 LSL:266 BWP:267 SZL:268 KMF:269 ERN:291 AWG:297 GIP:350 ISK:354 ALL:355 MDL:373 AMD:374 BYN:375 UAH:380 RSD:381 " +
    "BAM:387 MKD:389 CZK:420 BZD:501 GTQ:502 HNL:504 NIO:505 CRC:506 HTG:509 BOB:591 GYD:592 PYG:595 SRD:597 UYU:598 XCG:599 BND:673 PGK:675 TOP:676 SBD:677 VUV:678 FJD:679 WST:685 XPF:687,689 HKD:852 MOP:853 KHR:855 LAK:856 BDT:880 TWD:886 MVR:960 LBP:961 JOD:962 SYP:963 IQD:964 KWD:965 SAR:966 " +
    "YER:967 OMR:968 ILS:970,972 AED:971 BHD:973 QAR:974 BTN:975 MNT:976 NPR:977 TJS:992 TMT:993 AZN:994 GEL:995 KGS:996 UZS:998").split(" ").forEach(function (x) {
    var p = x.split(":");
    p[1].split(",").forEach(function (cc) { LOCAL_CUR[cc] = p[0]; });
  });
  function curName(c) { var x = CURS.find(function (y) { return y[0] === c; }); return x ? x[1] : c; }
  var SYM = { USD: "$", EUR: "€", GBP: "£", CNY: "¥", NGN: "₦", DZD: "DA", SAR: "SR", AED: "Dh", KES: "KSh", GHS: "GH₵", XOF: "CFA", XAF: "FCFA", EGP: "E£",
    MAD: "DH", TZS: "TSh", UGX: "USh", ETB: "Br", ZAR: "R", IQD: "ID", QAR: "QR", KWD: "KD", OMR: "RO", LYD: "LD", INR: "₹", PKR: "Rs", BDT: "৳",
    RUB: "₽", TRY: "₺", BRL: "R$", AOA: "Kz", JPY: "¥", KRW: "₩", HKD: "HK$", MYR: "RM", THB: "฿", VND: "₫", IDR: "Rp" };
  function curFor(key) { return (key && S.custCur[key]) || S.quoteCur || "USD"; }

  var rates = null, ratesP = null, ratesTried = 0;
  // 这种货币用的是不是中国银行的牌价；是就返回牌价时间
  function bankTime(cur) { return rates && rates.bank && rates.bank.list.indexOf(cur) >= 0 ? rates.bank.time.replace(/^\d+\//, "") : ""; }
  function bankUsd() { return !!bankTime("USD"); }
  function getRates() {
    if (rates && Date.now() - rates.got < 1800000) return Promise.resolve(rates);
    if (ratesP) return ratesP;
    ratesTried = Date.now();
    ratesP = new Promise(function (res) {
      rt.sendMessage({ type: "rates" }, function (r) {
        ratesP = null;
        if (r && r.ok) rates = { rates: r.rates, unix: r.unix, bank: r.bank, got: Date.now() };
        res(rates);
      });
    });
    return ratesP;
  }
  // 近 90 天的历史价
  var lowHist = null, lowP = null, lowAt = 0, lowDone = false;
  function getLow() {
    if (lowHist && Date.now() - lowAt < 3600000) return Promise.resolve(lowHist);
    if (lowP) return lowP;
    lowP = new Promise(function (res) {
      rt.sendMessage({ type: "rates-low" }, function (r) {
        lowP = null;
        lowDone = true;
        if (r && r.ok) { lowHist = r; lowAt = Date.now(); }
        res(lowHist);
      });
    });
    return lowP;
  }
  // 90 天里「1 外币 = 几元」最低的那天；今天更低就算今天（day 为空）
  function lowOf(cur) {
    var l = lowHist && lowHist.low[cur], now = rates && rates.rates[cur];
    if (!l) return null;
    return now > l.per ? { per: now, day: "" } : l;
  }
  function lowName() { return "近 " + (lowHist && lowHist.days < 80 ? lowHist.days : 90) + " 天最低"; }
  function yuanPer(cur, per) { return per > 1000 ? "1 元 = " + Number(per.toPrecision(5)) + " " + cur : "1 " + cur + " = " + Number((1 / per).toPrecision(5)) + " 元"; }
  function ratesReady() {
    return Promise.all([getRates(), Promise.race([getLow(), new Promise(function (r) { setTimeout(r, 12000); })])]);
  }
  // 自己填的汇率离市场价太远，多半是把金额填进了汇率框：不用它，免得报错价
  function oddRate(cur) {
    var v = S.myRates[cur], now = rates && rates.rates[cur];
    if (!(v > 0 && now > 0)) return false;
    // 美元、欧元这些价差很小；有些国家当地实际价能比官方价低一大半，只拦填错位数的
    return /^(USD|EUR|GBP)$/.test(cur) ? v * now > 1.4 || v * now < 0.6 : v * now > 3 || v * now < 0.15;
  }
  // 美元、欧元、英镑填成了离谱的数（把金额填进了汇率框）：反正不会用，直接清掉，不再提示
  function dropOdd() {
    var bad = ["USD", "EUR", "GBP"].filter(oddRate);
    if (!bad.length) return;
    var m = Object.assign({}, S.myRates);
    bad.forEach(function (c) { delete m[c]; });
    save("myRates", m);
  }
  function ownRate(cur) { return S.myRates[cur] > 0 && !oddRate(cur) ? S.myRates[cur] : 0; }
  // 1 元人民币换多少目标货币（自己填了汇率用自己的；其次按近 90 天最低价；再次按今天的）
  function perCny(cur) {
    if (cur === "CNY") return 1;
    if (ownRate(cur)) return 1 / ownRate(cur);
    var l = S.useLow && lowOf(cur);
    if (l) return l.per;
    return rates && rates.rates[cur] > 0 ? rates.rates[cur] : 0;
  }
  function convert(cny, cur) { return cny * perCny(cur) * (1 + (S.markup || 0) / 100); }
  function money(v) {
    if (v < 10) return v.toFixed(2).replace(/\.00$/, "");
    if (v < 100) return v.toFixed(1).replace(/\.0$/, "");
    return Math.round(v).toLocaleString("en-US");
  }
  function rateNote(cur) {
    var t = "";
    if (ownRate(cur)) t = "用你填的汇率：1 " + cur + " = " + S.myRates[cur] + " 元";
    else if (S.useLow && lowOf(cur)) t = "按" + lowName() + "价：" + yuanPer(cur, lowOf(cur).per);
    else if (bankTime(cur)) t = "按中国银行结汇价：" + yuanPer(cur, rates.rates[cur]);
    else if (bankUsd() && rates.rates[cur]) t = "按中国银行美元结汇价折算：" + yuanPer(cur, rates.rates[cur]);
    else if (rates && rates.unix) { var d = new Date(rates.unix * 1000); t = (d.getMonth() + 1) + " 月 " + d.getDate() + " 日的汇率"; }
    if (S.useLow && !ownRate(cur) && !lowOf(cur)) t += "（近 90 天最低价还没取到，先按这个算）";
    if (oddRate(cur)) t = "你填的汇率 1 " + cur + " = " + S.myRates[cur] + " 元和市场价差太多，没有用它。" + t;
    if (S.markup) t += "，上浮 " + S.markup + "%";
    return t;
  }
  function ratesCredit(box) {
    var a = el("a", "wsh-credit", "汇率来源：中国银行外汇牌价；Rates By Exchange Rate API");
    a.href = "https://www.exchangerate-api.com";
    a.target = "_blank";
    a.rel = "noreferrer";
    box.appendChild(a);
  }
  // 认人民币价格：¥710、RMB710、710元、710块、195块5、195-200元、1.5万元、单价195（美元、欧元这些不算）
  var NUM = "\\d+(?:,\\d{3})*(?:\\.\\d+)?", SPAN = "(" + NUM + ")(\\s*万)?(?:\\s*(?:-|~|～|–|—|到|至)\\s*(" + NUM + ")(\\s*万)?)?";
  // 「块」也是量词（3块布）：后面是标点、结尾、量词或语气词才当钱
  var KUAI = "[块塊](?:钱|錢|(?=\\s*(?:$|[^\\u4e00-\\u9fa5\\w]|[一每两]?(?:个|個|只|套|件|条|箱|米|双|对|包|组|台|斤|公斤)|人民[币幣]|左右|以上|以下|以内|起|吧|吗|嘛|呢|啊|哦|的|可以|行|给|包邮|出厂|不含|含|[a-zA-Z])))";
  var PRICE_RE = new RegExp(
    "(?:RMB|CNY|¥|￥|人民[币幣]\\s*[:：]?(?!\\s*[\\d.,]+\\s*(?:美|欧|日|港|个|個|只|套|件|条|箱|天|月|年|号|寸|%)))\\s*" + SPAN + "(?:\\s*(?:元|圆|块钱|块))?" +
    "|" + SPAN + "\\s*(?:元钱|元|圆|人民币|RMB|CNY|yuan|" + KUAI + ")" +
    "|(" + NUM + ")[块塊](\\d)(?![\\d.]|\\s*(?:个|個|只|套|件|条|箱|寸|米|双|对|包|组|台|天|月|年|号))" +
    "|(?:单价|价格|价钱|报价|售价|出厂价|批发价)\\s*(?:是|为|：|:)?\\s*" + SPAN + "(?![\\d.,%]|\\s*(?:[a-zA-Z$€£%]|[美欧日港英韩卢迪]|第纳尔|比索|里亚尔|奈拉|寸|个|個|只|套|件|条|箱|天|月|年|号|万|块|塊|多|几))", "gi");
  function findPrices(text) {
    var out = [], m;
    function n(x) { return parseFloat(x.replace(/,/g, "")); }
    PRICE_RE.lastIndex = 0;
    while ((m = PRICE_RE.exec(text))) {
      if (m[9]) { out.push({ raw: m[0], at: m.index, cny: n(m[9]) + Number(m[10]) / 10 }); continue; }
      var k = m[1] ? 1 : m[5] ? 5 : 11, raw = m[0], at = m.index;
      if (k === 11) { var skip = raw.search(/\d/); raw = raw.slice(skip); at += skip; } // 「单价」两个字留着
      var p = { raw: raw, at: at, cny: n(m[k]) * (m[k + 1] ? 10000 : 1) };
      if (m[k + 2]) {
        p.to = n(m[k + 2]) * (m[k + 3] ? 10000 : 1);
        if (m[k + 3] && !m[k + 1] && n(m[k]) < n(m[k + 2])) p.cny *= 10000; // 1-1.5万
      }
      out.push(p);
    }
    // 数字前后说明是人民币的字要一起换掉（价格175人民币、175元人民币、人民币175），不然会变成「USD 26.3人民币」
    var end = 0;
    out.forEach(function (p, i) {
      var stop = i + 1 < out.length ? out[i + 1].at : text.length;
      var after = text.slice(p.at + p.raw.length, stop).match(/^(?:\s*(?:元钱|元(?![旦月宝素件])|圆(?![形的])|块钱|人民[币幣]|RMB|CNY|yuan)|\s*[（(]\s*(?:人民[币幣]|RMB|CNY)\s*[)）])+/i);
      if (after) p.raw += after[0];
      var before = text.slice(end, p.at).match(/(?:(?:人民[币幣]|RMB|CNY|¥|￥)\s*[:：]?\s*)+$/i);
      if (before) { p.at -= before[0].length; p.raw = before[0] + p.raw; }
      end = p.at + p.raw.length;
    });
    return out;
  }
  function priceIn(p, cur) { return cur + " " + money(convert(p.cny, cur)) + (p.to ? "-" + money(convert(p.to, cur)) : ""); }
  function converted(text, found, cur) {
    var out = "", last = 0;
    found.forEach(function (p) {
      out += text.slice(last, p.at) + priceIn(p, cur);
      last = p.at + p.raw.length;
    });
    return out + text.slice(last);
  }
  // 发送前：有人民币价格就先让你确认换算结果。返回要翻译的文字；null = 取消
  window.__watPrice = function (text) {
    if (/【[^】]*填[^】]*】/.test(text)) { // AI 建议里留的空还没填
      setTimeout(function () { toast("【】里的还没填，填好再发", true); }, 80);
      return Promise.resolve(null);
    }
    var found = S.priceConvert ? findPrices(text) : [];
    if (!found.length) return Promise.resolve(text);
    return refreshCinfo(true).then(function (c) {
      var cur = curFor(c.key);
      if (cur === "CNY") return text;
      return ratesReady().then(function () { return confirmPrice(text, found, cur); });
    });
  };
  function confirmPrice(text, found, cur) {
    return new Promise(function (resolve) {
      var done = false;
      var tip = $(".wat-toast");
      if (tip) tip.classList.remove("wat-show");   // 「翻译中…」不要盖住确认面板
      var s = openSheet({ title: "报价换算", left: "取消", onClose: function () { if (!done) { done = true; resolve(null); } } });
      function finish(v) { if (done) return; done = true; s.close(true); resolve(v); }
      if (!perCny(cur)) {
        s.body.appendChild(note("没取到" + curName(cur) + "的汇率。可以按原价发送，或在「汇率换算」里填你自己的汇率。"));
        s.body.appendChild(btn("wsh-primary", "按原价发送", function () { finish(text); }));
        return;
      }
      var card = el("div", "wsh-card");
      found.forEach(function (p) {
        var r = el("div", "wsh-conv");
        r.append(el("span", "", p.raw), icon("chev", 16), el("b", "", priceIn(p, cur)));
        card.appendChild(r);
      });
      s.body.append(card);
      // 整句话换成什么样，发之前摆出来看一眼
      var full = converted(text, found, cur), look = el("div", "wsh-conv-full");
      look.append(el("small", "", "改成这样发"), el("div", "", full));
      s.body.appendChild(look);
      var odd = full.match(/人民[币幣]|RMB|CNY/i);
      if (odd) s.body.appendChild(el("div", "wsh-conv-odd", "这句话里还有「" + odd[0] + "」，已经换成" + curName(cur) + "了，客户可能会看糊涂。不对就点取消，改了再发。"));
      s.body.appendChild(note(rateNote(cur)));
      var use = btn("wsh-primary", found.length === 1 ? "按 " + priceIn(found[0], cur) + " 发出" : "按换算价发出", function () { finish(converted(text, found, cur)); });
      s.body.appendChild(use);
      s.body.appendChild(btn("wsh-ghost", "不换，照原样发", function () { finish(text); }));
      if (!ownRate(cur)) ratesCredit(s.body);
      if (DESK) use.focus(); // 再按一次回车 = 用换算价
    });
  }

  function sheetCur(forDefault, after) {
    var go = forDefault ? Promise.resolve({ key: "" }) : refreshCinfo(true);
    go.then(function (c) {
      var key = c.key || "";
      var s = openSheet({ title: forDefault ? "默认报价货币" : "报价货币", left: " ", tall: true, right: { text: "完成", fn: function () {} },
        onClose: function () { if (page === "me" && sub === "tr") renderPage(); if (after) after(); } });
      var up = el("div", "wsh-up"), seg = el("div", "wsh-seg");
      up.append(el("span", "wsh-up-t", "上浮"), seg);
      var q = input("wsh-input wsh-search", "搜索货币：欧元 / AED / 非洲 / 拉美");
      var list = el("div", "wsh-card wsh-rows");
      var own = el("div", "wsh-card");
      s.body.append(up, q, list, label("我自己的汇率（可以不填）"), own, note("上浮是换算后再加价，客户只看到最终价格。"));
      ratesCredit(s.body);
      function selected() { return forDefault ? S.quoteCur : curFor(key); }
      function drawSeg() {
        seg.textContent = "";
        [0, 3, 5, 10].forEach(function (v) {
          seg.appendChild(btn(S.markup === v ? "on" : "", v ? v + "%" : "不上浮", function () { save("markup", v); drawSeg(); paintBars(); }));
        });
      }
      function drawOwn() {
        own.textContent = "";
        var cur = selected();
        if (cur === "CNY") { own.appendChild(note("人民币不用换算。")); return; }
        var r = el("div", "wsh-inline");
        var i = input("wsh-input", "按市场汇率", "number");
        i.step = "any";
        i.inputMode = "decimal";
        if (S.myRates[cur] > 0) i.value = S.myRates[cur];
        i.addEventListener("change", function () {
          var m = Object.assign({}, S.myRates), v = parseFloat(i.value);
          if (v > 0) m[cur] = v; else delete m[cur];
          save("myRates", m);
          paintBars();
        });
        r.append(el("span", "wsh-inline-t", "1 " + cur + " ="), i, el("span", "wsh-inline-t", "元"));
        own.appendChild(r);
      }
      function draw() {
        list.textContent = "";
        var kw = q.value.trim().toLowerCase(), local = LOCAL_CUR[watTzCode(c.pn || "")];
        var all = CURS.slice();
        if (local) all.sort(function (a, b) { return (b[0] === local || b[0] === "USD" ? 1 : 0) - (a[0] === local || a[0] === "USD" ? 1 : 0); });
        all.forEach(function (x) {
          if (kw && (x[0] + " " + x[1] + " " + (regionOf[x[0]] || "其他")).toLowerCase().indexOf(kw) < 0) return;
          var on = x[0] === selected();
          var r = btn("wsh-row wsh-pick" + (on ? " on" : ""), "", function () {
            if (forDefault || !key) save("quoteCur", x[0]);
            else { var m = Object.assign({}, S.custCur); m[key] = x[0]; save("custCur", m); }
            draw();
            drawOwn();
            paintBars();
          });
          var m = el("span", "wsh-row-m");
          m.appendChild(el("span", "wsh-row-t", x[1]));
          if (x[0] === local) m.appendChild(el("span", "wsh-row-s", "客户当地货币"));
          r.append(m, el("span", "wsh-row-v", (SYM[x[0]] || "") + " " + x[0]));
          if (on) r.appendChild(icon("check", 18));
          list.appendChild(r);
        });
      }
      q.addEventListener("input", draw);
      drawSeg();
      draw();
      drawOwn();
    });
  }

  function sheetFx() {
    var s = openSheet({ title: "汇率换算", left: "关闭" });
    var cur = document.getElementById("main") ? curFor(cinfo.key) : S.quoteCur; // 开着聊天就用这个客户的货币
    if (cur === "CNY") cur = "USD";
    var card = el("div", "wsh-card");
    var a = input("wsh-input wsh-big", "0", "number"), b = input("wsh-input wsh-big", "0", "number");
    a.inputMode = b.inputMode = "decimal";
    a.step = b.step = "any";
    var sel = el("select", "wsh-select");
    REGIONS.forEach(function (g) {
      var og = el("optgroup");
      og.label = g[0];
      g[1].forEach(function (x) { if (x[0] === "CNY") return; var o = el("option", "", x[1] + " " + x[0]); o.value = x[0]; og.appendChild(o); });
      sel.appendChild(og);
    });
    sel.value = cur;
    var r1 = el("div", "wsh-inline"), r2 = el("div", "wsh-inline");
    r1.append(a, el("span", "wsh-fx-unit", "人民币"));
    r2.append(b, sel);
    card.append(r1, r2);
    var info = note("");
    var ref = el("div", "wsh-card wsh-rows");
    var own = el("div", "wsh-card"), mine = el("div", "wsh-inline");
    var unit = el("span", "wsh-inline-t"), rate = input("wsh-input", "不填就按上面的算", "number");
    rate.step = "any";
    rate.inputMode = "decimal";
    mine.append(unit, rate, el("span", "wsh-inline-t", "元"));
    own.appendChild(mine);
    var bad = note("");
    bad.style.color = "#c62828";
    s.body.append(card, info, ref, label("我自己的汇率（可以不填）"), own, bad, note("填 1 外币等于几元，不是要换算的金额。留空就按上面的算。"));
    ratesCredit(s.body);
    var from = "cny";
    function refRow(title, sub, value) {
      var r = el("div", "wsh-row"), m = el("span", "wsh-row-m");
      m.appendChild(el("span", "wsh-row-t", title));
      if (sub) m.appendChild(el("span", "wsh-row-s", sub));
      r.append(m, el("span", "wsh-row-v", value));
      return r;
    }
    function drawRef() {
      var now = rates && rates.rates[cur], l = lowOf(cur), d = l && l.day ? l.day.split("-") : null;
      ref.textContent = "";
      ref.append(
        refRow(bankTime(cur) ? "银行结汇价" : "今天的参考价", bankTime(cur) ? "中国银行现汇买入价，" + bankTime(cur) : now && bankUsd() ? "按中国银行美元结汇价折算" : now ? "市场价，银行结汇价一般会低一点" : "", now ? yuanPer(cur, now) : "没取到"),
        refRow(lowName(), l ? (d ? +d[1] + " 月 " + +d[2] + " 日的价" : "就是今天的价") : "", l ? yuanPer(cur, l.per) : (lowDone ? "没取到" : "正在查…")),
        toggleRow("按最低价换算", "报价会略高一点，更稳妥", S.useLow, function (on) { save("useLow", on); calc(); paintBars(); }));
    }
    function drawOwn() {
      unit.textContent = "1 " + cur + " =";
      rate.value = S.myRates[cur] > 0 ? S.myRates[cur] : "";
    }
    rate.addEventListener("input", function () {
      var m = Object.assign({}, S.myRates), v = parseFloat(rate.value);
      if (v > 0) m[cur] = v; else delete m[cur];
      save("myRates", m);
      calc();
      paintBars();
    });
    function calc() {
      bad.hidden = !oddRate(cur);
      bad.textContent = bad.hidden ? "" : "这个汇率和市场价差太多，没有用它。要换算金额，请填到最上面的框里。";
      var per = perCny(cur) * (1 + (S.markup || 0) / 100);
      info.textContent = perCny(cur) ? rateNote(cur) : "汇率没取到，稍后再试，或在下面填自己的汇率";
      if (!per) { if (from === "cny") b.value = ""; else a.value = ""; return; }
      if (from === "cny") b.value = a.value === "" ? "" : (parseFloat(a.value) * per).toFixed(2);
      else a.value = b.value === "" ? "" : (parseFloat(b.value) / per).toFixed(2);
    }
    a.addEventListener("input", function () { from = "cny"; calc(); });
    b.addEventListener("input", function () { from = "cur"; calc(); });
    sel.addEventListener("change", function () { cur = sel.value; drawRef(); drawOwn(); calc(); });
    drawRef();
    drawOwn();
    function loaded() { drawRef(); calc(); }
    getRates().then(loaded);
    getLow().then(loaded);
  }

  // ---------- 填进输入框（不发送） ----------
  function insertIntoInput(t) {
    var a = A(), box = a && a.getInput();
    if (!box) { toast("先打开一个聊天", true); return false; }
    var cur = (box.innerText || "").trim();
    box.focus();
    var range = document.createRange();
    range.selectNodeContents(box);
    range.collapse(false);
    var sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    document.execCommand("insertText", false, (cur ? " " : "") + t);
    return true;
  }

  // ---------- 常用语 ----------
  function sheetQuick(manage) {
    var editing = !!manage;
    var s = openSheet({ title: "快捷回复", left: "关闭", tall: true, right: { text: editing ? "完成" : "编辑", fn: function () {
      editing = !editing;
      s.right.textContent = editing ? "完成" : "编辑";
      draw();
      return false;
    } } });
    var list = el("div", "wsh-card wsh-rows"), add = el("div", "wsh-card");
    s.body.append(list, add);
    var ta = el("textarea", "wsh-area");
    ta.placeholder = "写一条常用的话（用中文，发送时会自动翻译）";
    add.append(ta, btn("wsh-primary", "添加", function () {
      var v = ta.value.trim();
      if (!v) return;
      save("quickReplies", S.quickReplies.concat([v]));
      ta.value = "";
      draw();
    }));
    function draw() {
      list.textContent = "";
      add.hidden = !editing;
      if (!S.quickReplies.length) list.appendChild(note("还没有快捷回复，点右上角「编辑」添加。"));
      S.quickReplies.forEach(function (t, i) {
        var r = el("div", "wsh-row wsh-qr");
        var main = btn("wsh-qr-t", t, function () {
          if (editing) return;
          if (!$("#main")) return toast("打开聊天后，在输入框上方点「快捷回复」就能用");
          if (insertIntoInput(t)) s.close();
        });
        r.appendChild(main);
        if (editing) r.appendChild(btn("wsh-del", "删除", function () {
          save("quickReplies", S.quickReplies.filter(function (_, k) { return k !== i; }));
          draw();
        }));
        list.appendChild(r);
      });
    }
    draw();
  }

  function openDocs() {
    if (N.openDocs) N.openDocs(); else toast("这个版本还没有单证入口", true);
  }

  // ---------- 款式图片（电脑版）：从自己的文件夹里选图，放进当前聊天 ----------
  function sheetCatalog() {
    if (!N.catalog) return toast("这个版本还不能选款式图片", true);
    var s = openSheet({ title: "选款式", full: true, wide: true, right: { text: "换文件夹", fn: function () { pick(); return false; } }, onClose: function () { if (eye) eye.disconnect(); } });
    var top = el("div", "wsh-cat-top"), find = input("wsh-input", "搜货号或名字，例如 A101"), tabs = el("div", "wsh-cat-tabs");
    var grid = el("div", "wsh-cat-grid"), foot = el("div", "wsh-cat-foot"), count = el("span"), clear = btn("wsh-textbtn", "清空", function () { picked = []; marks(); });
    var go = btn("wsh-primary", "放进聊天，看一眼再发", put);
    // 选了某一款（或者搜到一小批）时，可以一次全选
    var whole = btn("wsh-cat-all", "", function () {
      var ids = shown.map(function (x) { return x.id; }), left = ids.filter(function (id) { return picked.indexOf(id) < 0; });
      if (!left.length) picked = picked.filter(function (id) { return ids.indexOf(id) < 0; });
      else {
        var room = 30 - picked.length;
        picked = picked.concat(left.slice(0, Math.max(0, room)));
        if (left.length > room) toast("一次最多 30 张，先选了前面的，发完再选剩下的", true);
      }
      marks();
    });
    var all = [], shown = [], picked = [], cat = "", drawn = 0, eye = null, queue = [], busy = 0, other = 0;
    top.append(find, tabs);
    foot.append(count, whole, clear, go);
    s.body.classList.add("wsh-cat");
    s.body.append(top, grid, foot);
    find.addEventListener("input", filter);
    // 图片很多：滚到哪里才读到哪里，一次最多读 4 张，不让软件变卡
    eye = new IntersectionObserver(function (list) {
      list.forEach(function (e) {
        if (!e.isIntersecting) return;
        eye.unobserve(e.target);
        if (e.target === tail) return more();
        queue.push(e.target);
      });
      pump();
    }, { root: grid, rootMargin: "300px" });
    var tail = el("div", "wsh-cat-tail");
    function pump() {
      while (busy < 4 && queue.length) {
        var c = queue.shift();
        if (!c.isConnected) continue;
        busy++;
        load(c);
      }
    }
    function load(c) {
      var done = function (url) {
        busy--;
        var p = c.querySelector(".wsh-cat-pic");
        if (url) { var im = el("img"); im.alt = ""; im.draggable = false; im.src = url; p.appendChild(im); } else p.textContent = "看不了预览";
        pump();
      };
      N.catalog.thumb(c._id).then(done, function () { done(""); });
    }
    function empty(text, b) { grid.textContent = ""; var d = el("div", "wsh-cat-empty"); d.append(el("p", "", text)); if (b) d.append(b); grid.append(d); }
    function pick() { N.catalog.pick().then(function (ok) { if (ok && s.mask.isConnected) { picked = []; cat = ""; find.value = ""; read(); } }); }
    function read() {
      empty("正在读图片…");
      N.catalog.list().then(function (r) {
        if (!s.mask.isConnected) return;
        r = r || { items: [] };
        all = r.items;
        other = r.other || 0;
        top.hidden = foot.hidden = !all.length;
        s.right.textContent = r.dir ? "换文件夹" : "";
        if (!r.dir) return empty("把放款式图片的文件夹加进来，以后点图片就能发给客户。图片还在你自己的电脑里，软件只看，不改也不上传。", btn("wsh-primary", "选文件夹", pick));
        if (r.error) return empty(r.error, btn("wsh-primary", "重新选文件夹", pick));
        if (!all.length) return empty("「" + r.dir + "」里没有找到图片（JPG、PNG、WebP）。如果是压缩包，要先解压。", btn("wsh-primary", "换一个文件夹", pick));
        var ids = {};
        all.forEach(function (x) { ids[x.id] = 1; });
        picked = picked.filter(function (id) { return ids[id]; });
        drawTabs();
        filter();
      }, function () { empty("没读到图片，关掉再打开试试。"); });
    }
    function drawTabs() {
      tabs.textContent = "";
      var cats = [], recent = S.catRecent.filter(function (id) { return all.some(function (x) { return x.id === id; }); });
      all.forEach(function (x) { if (x.cat && cats.indexOf(x.cat) < 0) cats.push(x.cat); });
      [["", "全部"]].concat(recent.length ? [["*", "最近发过"]] : [], cats.map(function (c) { return ["/" + c, c + " " + all.filter(function (x) { return x.cat === c; }).length + " 张"]; })).forEach(function (t) {
        var b = btn(cat === t[0] ? "on" : "", t[1], function () { cat = t[0]; drawTabs(); filter(); });
        b.setAttribute("aria-pressed", String(cat === t[0]));
        tabs.appendChild(b);
      });
      tabs.hidden = tabs.childElementCount < 2;
    }
    function filter() {
      var q = find.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
      var from = cat === "*" ? S.catRecent.map(function (id) { return all.find(function (x) { return x.id === id; }); }).filter(Boolean) : all.filter(function (x) { return !cat || "/" + x.cat === cat; });
      shown = from.filter(function (x) { var t = x.id.toLowerCase(); return q.every(function (w) { return t.indexOf(w) >= 0; }); });
      grid.textContent = "";
      grid.scrollTop = 0;
      queue = [];
      drawn = 0;
      if (!shown.length) empty("没有找到「" + find.value.trim() + "」，换个词试试。"); else more();
      marks();
    }
    function more() {
      tail.remove();
      shown.slice(drawn, drawn + 60).forEach(function (x) {
        var c = btn("wsh-cat-c", "", function (e) {
          if (e.detail < 2) c._was = picked.indexOf(x.id) >= 0;
          toggle(x.id);
        });
        c._id = x.id;
        c.title = x.id;
        c.append(el("span", "wsh-cat-pic"), el("b", "", x.name), el("i"));
        // 双击看大图：第一下已经算成选（或取消）了，还原回去
        c.addEventListener("dblclick", function (e) {
          e.preventDefault();
          if (picked.indexOf(x.id) >= 0 !== c._was) toggle(x.id);
          view(x);
        });
        if (x.sub) c.insertBefore(el("small", "", x.sub), c.lastChild);
        grid.appendChild(c);
        eye.observe(c);
      });
      drawn += 60;
      if (drawn < shown.length) { grid.appendChild(tail); eye.observe(tail); }
      else if (other && !cat && !find.value) grid.appendChild(el("div", "wsh-cat-tail", "共 " + all.length + " 张图。另外 " + other + " 个文件不是图片或格式不支持（比如视频、HEIC），没有显示。"));
      marks();
    }
    function toggle(id) {
      var i = picked.indexOf(id);
      if (i >= 0) picked.splice(i, 1);
      else if (picked.length >= 30) return toast("一次最多选 30 张", true);
      else picked.push(id);
      marks();
    }
    // 看大图：左右翻，点图片再放大，看好了直接选上
    function view(x) {
      var at = shown.indexOf(x), turn = 0, v = openSheet({ title: " ", left: "返回", full: true, wide: true, onClose: function () { window.removeEventListener("keydown", key, true); } });
      v.mask.classList.add("wsh-view");
      var box = el("div", "wsh-view-box"), title = v.mask.querySelector(".wsh-sh-title");
      var prev = btn("wsh-view-go", "‹", function () { step(-1); }), next = btn("wsh-view-go", "›", function () { step(1); }), pickB = btn("wsh-primary", "", function () { toggle(shown[at].id); bar(); });
      [prev, next].forEach(function (b) { b.dataset.fast = "1"; }); // 连着点也算数
      prev.setAttribute("aria-label", "上一张");
      next.setAttribute("aria-label", "下一张");
      var foot2 = el("div", "wsh-view-foot");
      foot2.append(prev, pickB, next);
      v.body.append(box, foot2);
      function bar() {
        var on = picked.indexOf(shown[at].id) >= 0;
        title.textContent = shown[at].name + "（" + (at + 1) + " / " + shown.length + "）";
        pickB.textContent = on ? "已选上，点一下取消" : "选这张";
        pickB.classList.toggle("on", on);
        prev.disabled = !at;
        next.disabled = at === shown.length - 1;
      }
      function step(d) { if (shown[at + d]) { at += d; show(); } }
      function key(e) {
        if (sheets[sheets.length - 1] !== v || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        step(e.key === "ArrowLeft" ? -1 : 1);
      }
      function show() {
        var my = ++turn, id = shown[at].id;
        bar();
        box.classList.remove("big");
        box.textContent = "正在打开…";
        // 翻得快的时候，只读最后停下来的那张
        setTimeout(function () {
          if (my !== turn || !v.mask.isConnected) return;
          N.catalog.read([id]).then(function (r) {
            if (my !== turn || !v.mask.isConnected) return;
            var f = r && r.files && r.files[0];
            if (!f) { box.textContent = "这张图打不开，可能太大或者被移走了"; return; }
            var im = el("img");
            im.alt = shown[at].name;
            im.draggable = false;
            im.title = "点一下放大，再点一下缩回来";
            im.addEventListener("click", function (e) {
              var b = im.getBoundingClientRect(), px = (e.clientX - b.left) / b.width, py = (e.clientY - b.top) / b.height;
              if (box.classList.toggle("big")) { box.scrollLeft = im.offsetWidth * px - box.clientWidth / 2; box.scrollTop = im.offsetHeight * py - box.clientHeight / 2; }
            });
            im.onerror = function () { if (my === turn) box.textContent = "这张图打不开"; };
            im.src = "data:" + f.mime + ";base64," + f.b64;
            box.textContent = "";
            box.appendChild(im);
          }, function () { if (my === turn) box.textContent = "这张图没读出来，再试一次"; });
        }, 90);
      }
      window.addEventListener("keydown", key, true);
      show();
    }
    function marks() {
      Array.prototype.forEach.call(grid.querySelectorAll(".wsh-cat-c"), function (c) {
        var i = picked.indexOf(c._id);
        c.classList.toggle("on", i >= 0);
        c.setAttribute("aria-pressed", String(i >= 0));
        c.lastChild.textContent = i >= 0 ? i + 1 : "";
      });
      count.textContent = picked.length ? "已选 " + picked.length + " 张" : "点一下选，双击看大图";
      clear.hidden = !picked.length;
      whole.hidden = !shown.length || !(cat.charAt(0) === "/" || find.value.trim());
      whole.textContent = shown.every(function (x) { return picked.indexOf(x.id) >= 0; }) ? "取消全选" : (cat.charAt(0) === "/" && !find.value.trim() ? "全选这一款（" : "全选搜到的（") + shown.length + " 张）";
      go.disabled = !picked.length;
    }
    function put() {
      if (!$("#main")) return toast("先打开一个客户的聊天，再放图片", true);
      var who = headTitle(), ids = picked.slice();
      go.disabled = true;
      go.textContent = "正在放进去…";
      var back = function (msg) { go.textContent = "放进聊天，看一眼再发"; go.disabled = false; toast(msg, true); };
      N.catalog.read(ids).then(function (r) { return Promise.all(r.files.map(toFile)).then(function (f) { return [f, r.bad]; }); }).then(function (x) {
        if (!s.mask.isConnected) return; // 等的时候关掉了：不放
        if (!x[0].length) return back("图片读不出来，可能太大或者被移走了");
        if (headTitle() !== who || !$("#main")) return back("聊天换了客户，没有放进去。确认好客户再点一次");
        save("catRecent", ids.concat(S.catRecent.filter(function (id) { return ids.indexOf(id) < 0; })).slice(0, 60));
        s.close();
        attachFiles(x[0], "没能自动放进去。点输入框旁边的 ➕ → 照片，自己选一次");
        if (x[1].length) toast("有 " + x[1].length + " 张没放进去（太大或者读不出来）：" + x[1].slice(0, 3).join("，"), true);
      }).catch(function () { back("没放进去，再点一次试试"); });
    }
    read();
  }
  // WebP 发出去会变成贴纸或文件，先转成普通图片
  function toFile(f) {
    var file = new File([bytes(f.b64)], f.name, { type: f.mime });
    if (f.mime !== "image/webp") return Promise.resolve(file);
    return createImageBitmap(file).then(function (m) {
      var c = document.createElement("canvas"), x = c.getContext("2d");
      c.width = m.width; c.height = m.height;
      x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(m, 0, 0);
      return new Promise(function (ok) { c.toBlob(function (b) { ok(new File([b], f.name.replace(/\.webp$/i, ".jpg"), { type: "image/jpeg" })); }, "image/jpeg", 0.92); });
    });
  }
  function bytes(b64) {
    var bin = atob(b64), u8 = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return u8;
  }

  // ---------- 客户跟进 ----------
  var STAGES = ["新客户", "询价中", "已报价", "样单", "已成交", "已流失"];
  var STAGE_CLS = { "新客户": "s1", "询价中": "s2", "已报价": "s3", "样单": "s4", "已成交": "s5", "已流失": "s6" };
  function pad(n) { return String(n).padStart(2, "0"); }
  function ymd(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function today() { return ymd(new Date()); }
  function plusDays(n) { var d = new Date(); d.setDate(d.getDate() + n); return ymd(d); }
  function dueText(next) {
    if (!next) return "";
    var a = new Date(next + "T00:00:00"), n = Math.round((a - new Date(today() + "T00:00:00")) / 86400000);
    if (n < 0) return "逾期 " + -n + " 天";
    if (n === 0) return "今天";
    if (n === 1) return "明天";
    return (a.getMonth() + 1) + " 月 " + a.getDate() + " 日";
  }
  function crmKey(c) { return c.pn || c.chat || c.key || ""; }
  function customers() { return Object.keys(S.crm).map(function (k) { return Object.assign({ k: k }, S.crm[k]); }); }
  // 译好的中文名；没有就是空
  function zhName(n) { return S.namesZh && n && window.__watNameZh ? window.__watNameZh(n) : ""; }
  function dueCount() { var t = today(); return customers().filter(function (x) { return x.next && x.next <= t && x.stage !== "已流失"; }).length; }
  function putCrm(k, patch) {
    var m = Object.assign({}, S.crm);
    var cur = Object.assign({ stage: "新客户", notes: [] }, m[k]);
    Object.assign(cur, patch);
    cur.updated = Date.now();
    m[k] = cur;
    save("crm", m);
    return cur;
  }
  function sheetCustomer(k, base) {
    if (!k) return toast("没识别出这个客户，稍等一下再点", true);
    var s = openSheet({ title: "客户资料", left: "关闭", full: true, onClose: function () { paintBars(); if (page === "work") renderPage(); } });
    function info() { return Object.assign({ name: base.name || "", pn: base.pn || "", chat: base.chat || "" }, S.crm[k]); }
    function set(patch) {
      var b = info();
      putCrm(k, Object.assign({ name: b.name || base.name, pn: b.pn, chat: b.chat }, patch));
      draw();
      paintBars();
    }
    function draw() {
      var c = info(), body = s.body, saved = S.crm[k], ta, when;
      body.textContent = "";
      var top = el("div", "wsh-card");
      var head = el("div", "wsh-who");
      var t = c.pn ? watLocalTime(watTzCode(c.pn)) : null;
      var m = el("div", "wsh-row-m");
      m.append(el("b", "wsh-who-n", c.name || (c.pn ? "+" + c.pn : "客户")),
        el("span", "wsh-row-s", [c.pn ? "+" + c.pn : "", t ? t.country + " " + t.time : ""].filter(Boolean).join("，")));
      head.append(ava(c.name, c.pn || c.chat), m);
      var acts = el("div", "wsh-acts");
      acts.append(btn("", "发消息", function () {
        s.close();
        if (DESK) return openChat(c.chat, c.name, c.pn);
        if ($("#main")) return;
        go("chats");
        if (!(window.__watOpenChat && window.__watOpenChat(c.chat, c.name))) toast("在列表里没找到这个聊天", true);
      }), btn("", "写跟进", function () { ta.focus(); ta.scrollIntoView({ block: "center" }); }),
      btn("", "设提醒", function () { when.scrollIntoView({ block: "center" }); when.classList.add("wsh-flash"); }));
      top.append(head, acts);
      body.appendChild(top);

      var st = el("div", "wsh-card");
      var sh = el("div", "wsh-card-h");
      sh.appendChild(el("span", "wsh-card-t", "客户阶段"));
      sh.appendChild(btn("wsh-textbtn" + (saved && c.stage === "已流失" ? " on" : ""), saved && c.stage === "已流失" ? "已流失" : "标记为已流失", function () { set({ stage: "已流失" }); }));
      var line = el("div", "wsh-steps");
      var cur = saved ? STAGES.indexOf(c.stage) : -1;
      STAGES.slice(0, 5).forEach(function (x, i) {
        line.appendChild(btn("wsh-step" + (i === cur ? " on" : i < cur && c.stage !== "已流失" ? " done" : ""), x, function () { set({ stage: x }); }));
      });
      st.append(sh, line);
      if (saved) st.appendChild(btn("wsh-textbtn wsh-right", DESK ? "不是精准客户，移出工作台" : "不是精准客户，删掉记录", function () {
        var m2 = Object.assign({}, S.crm);
        delete m2[k];
        save("crm", m2);
        s.close();
      }));
      body.appendChild(st);
      when = el("div", "wsh-card");
      when.appendChild(el("div", "wsh-card-t", "下次联系" + (c.next ? "：" + dueText(c.next) : "")));
      var nx = el("div", "wsh-chips");
      [["今天", 0], ["明天", 1], ["3 天后", 3], ["7 天后", 7]].forEach(function (x) {
        nx.appendChild(btn("wsh-chip" + (c.next === plusDays(x[1]) ? " on" : ""), x[0], function () { set({ next: plusDays(x[1]) }); }));
      });
      var date = input("wsh-date", "", "date");
      date.value = c.next || "";
      date.setAttribute("aria-label", "选日期");
      date.addEventListener("change", function () { set({ next: date.value }); });
      if (DESK) nx.appendChild(date);
      else { // 安卓上没选日期时是个空白框：盖一行字说明是干什么的
        var dw = el("label", "wsh-datew" + (c.next ? "" : " none"));
        dw.append(date, el("span", "", "选日期"));
        nx.appendChild(dw);
      }
      if (c.next) nx.appendChild(btn("wsh-chip", "不提醒", function () { set({ next: "" }); }));
      when.appendChild(nx);
      body.appendChild(when);

      var card = el("div", "wsh-card");
      card.appendChild(el("div", "wsh-card-t", "跟进记录"));
      ta = el("textarea", "wsh-area");
      ta.placeholder = "记一笔跟进，例如：客户说下周下单";
      card.append(ta, btn("wsh-primary", "记一笔", function () {
        var v = ta.value.trim();
        if (v) set({ notes: [{ t: Date.now(), s: v }].concat(c.notes || []).slice(0, 100) });
      }));
      if (!(c.notes || []).length) card.appendChild(note("还没有跟进记录"));
      (c.notes || []).forEach(function (n) {
        var d = new Date(n.t), r = el("div", "wsh-noteline");
        r.append(el("span", "", (d.getMonth() + 1) + "/" + d.getDate() + " " + pad(d.getHours()) + ":" + pad(d.getMinutes())), el("p", "", n.s));
        card.appendChild(r);
      });
      body.appendChild(card);
    }
    draw();
  }
  function initial(name) {
    var ch = Array.from(String(name || "").replace(/^[\s+~]+/, ""))[0];
    return ch ? ch.toUpperCase() : "客";
  }

  // ---------- 电脑版：聊天总结 ----------
  var SUM_ROWS = [["next", "现在该做什么"], ["now", "现在到哪一步"], ["need", "客户要什么"], ["qty", "数量"], ["price", "价格"], ["deal", "付款、交期、运输"], ["todo", "我要做的"], ["wait", "等客户的"], ["other", "其他"]];
  // 总结以后又来了几条新消息
  var fresh = { key: "", n: 0 }, freshAt = 0;
  if (DESK) window.addEventListener("message", function (e) {
    if (e.source !== window || !e.data || e.data.__wat !== "chat-new" || e.data.key !== cinfo.key) return;
    if (cinfo.pn && e.data.pn ? e.data.pn !== cinfo.pn : e.data.chat !== cinfo.chat) return;
    fresh = { key: cinfo.key, n: Number(e.data.n) || 0 };
  });
  function askFresh(rec) {
    if (Date.now() - freshAt < 3000) return;
    freshAt = Date.now();
    window.postMessage({ __wat: "chat-new-req", key: cinfo.key, since: rec.last }, "*");
  }
  function readLines() {
    return new Promise(function (ok, no) {
      var id = "sum" + Date.now() + Math.random();
      var end = setTimeout(function () { window.removeEventListener("message", on); no(new Error("聊天记录没读到，再试一次")); }, 25000);
      function on(e) {
        if (e.source !== window || !e.data || e.data.__wat !== "chat-lines" || e.data.reqId !== id) return;
        clearTimeout(end);
        window.removeEventListener("message", on);
        e.data.ok ? ok(e.data) : no(new Error("聊天记录没读到，再试一次"));
      }
      window.addEventListener("message", on);
      window.postMessage({ __wat: "chat-lines-req", reqId: id }, "*");
    });
  }
  function sumText(x) { return SUM_ROWS.filter(function (r) { return x[r[0]]; }).map(function (r) { return r[1] + "：" + x[r[0]]; }).join("\n"); }
  function sheetSummary() {
    refreshCinfo(true).then(function (who) {
      if (!who.key) return toast("没识别出这个客户，稍等一下再点", true);
      if (who.isGroup) return toast("群聊不能总结，打开单个客户的聊天再点", true);
      var k = who.key, busy = false, closed = false;
      var s = openSheet({ title: "聊天总结", left: "关闭", full: true, onClose: function () { closed = true; } });
      function draw(msg, bad) {
        var rec = S.chatSums[k], body = s.body;
        body.textContent = "";
        var top = el("div", "wsh-card"), head = el("div", "wsh-who"), m = el("div", "wsh-row-m");
        m.append(el("b", "wsh-who-n", who.title || "+" + who.pn), el("span", "wsh-row-s", rec ? "总结了最近 " + rec.n + " 条，" + dayText(rec.at) : "还没有总结"));
        head.append(ava(who.title, who.pn || who.chat), m);
        top.appendChild(head);
        body.appendChild(top);
        if (msg) { var n = note(msg); if (bad) n.style.color = "#c62828"; body.appendChild(n); }
        if (rec) {
          var card = el("div", "wsh-card");
          SUM_ROWS.forEach(function (r) {
            if (!rec.sum[r[0]]) return;
            var line = el("div", "wsh-noteline");
            if (r[0] === "next") line.classList.add("wsh-sum-next");
            line.append(el("span", "", r[1]), el("p", "", rec.sum[r[0]]));
            card.appendChild(line);
          });
          body.appendChild(card);
        }
        if (busy) return;
        if (rec) {
          var acts = el("div", "wsh-acts");
          acts.append(btn("", "存到跟进记录", function () {
            putCrm(k, { name: who.title, pn: who.pn, chat: who.chat, notes: [{ t: Date.now(), s: "聊天总结\n" + sumText(rec.sum) }].concat((S.crm[k] || {}).notes || []).slice(0, 100) });
            paintBars();
            toast("已存到跟进记录");
          }), btn("", "复制", function () { navigator.clipboard.writeText(sumText(rec.sum)).then(function () { toast("已复制"); }, function () { toast("没复制成功", true); }); }),
          btn("", "重新总结", run));
          body.appendChild(acts);
        } else body.appendChild(btn("wsh-primary", "再试一次", run));
        if (rec && rec.n < 30) body.appendChild(note("这次只读到 " + rec.n + " 条消息。如果你们聊过更多，先在聊天里往上翻一翻，再点「重新总结」，会更全。"));
        body.appendChild(note("由 AI 根据文字聊天写的，语音和图片里的内容不算在内。价格和数量请对照原聊天。"));
      }
      function dayText(t) { var d = new Date(t); return (d.getMonth() + 1) + "/" + d.getDate() + " " + pad(d.getHours()) + ":" + pad(d.getMinutes()); }
      function run(e, fresh) {
        if (busy) return;
        busy = true;
        draw("正在总结，大约十几秒…");
        readLines().then(function (r) {
          // 读的时候切到了别的客户，就不能把那边的聊天算到这个客户头上
          if (r.isGroup || (who.pn && r.pn ? r.pn !== who.pn : r.chat !== who.chat)) throw new Error("聊天换了，请打开这个客户的聊天再点");
          if (!r.lines.length) throw new Error("这个聊天还没有文字");
          var last = r.lines[r.lines.length - 1].t, old = S.chatSums[k];
          if (fresh && old && old.last === last) return old; // 没有新消息，用上次的，不花钱
          var t = who.pn ? watLocalTime(watTzCode(who.pn)) : null;
          return new Promise(function (ok, no) {
            rt.sendMessage({ type: "chat-summary", lines: r.lines, country: t ? t.country : "" }, function (x) {
              if (rt.lastError || !x || !x.ok) return no(new Error((x && x.error) || "没连上，再试一次"));
              ok({ at: Date.now(), last: last, n: r.lines.length, sum: x.summary });
            });
          });
        }).then(function (rec) {
          var all = Object.assign({}, S.chatSums);
          all[k] = rec;
          Object.keys(all).sort(function (a, b) { return all[b].at - all[a].at; }).slice(300).forEach(function (x) { delete all[x]; });
          save("chatSums", all);
          fresh = { key: k, n: 0 };
          layoutDesk();
          busy = false;
          if (!closed) draw();
        }, function (err) { busy = false; if (!closed) draw(err.message, true); });
      }
      run(null, true);
    });
  }

  // ---------- 电脑版：怎么回客户（AI 只给建议，绝不自己发） ----------
  var RULES = [["off", "最多能让多少", "例如：最多让 3%；300 套以上让 5%"], ["moq", "起订量", "例如：100 套起，可以混 3 个颜色"], ["pay", "付款", "例如：30% 定金，发货前付清"], ["lead", "交期", "例如：收到定金 25 天"], ["good", "我家货好在哪里", "例如：全新 PP 料、TSA 锁、静音轮，轮子保一年"], ["no", "不能答应的", "例如：不免费寄样，不赊账"]];
  var tip = { key: "", busy: false, err: "", res: null, src: "", want: "", box: null };
  function rulesText() { return RULES.filter(function (r) { return S.dealRules[r[0]]; }).map(function (r) { return r[1] + "：" + S.dealRules[r[0]]; }).join("\n"); }
  function sheetRules() {
    var s = openSheet({ title: "我的底线", left: "取消", tall: true, right: { text: "保存", fn: function () {
      var m = {};
      RULES.forEach(function (r, i) { var v = f[i].value.trim(); if (v) m[r[0]] = v; });
      save("dealRules", m);
      toast("已保存，再点「换几句」就会按这个来");
      drawTip();
    } } });
    s.body.appendChild(note("只给 AI 看，不会告诉客户。没填的，AI 就不会替你答应。"));
    var f = RULES.map(function (r) {
      var t = el("textarea", "wsh-area wsh-rule");
      t.rows = 2;
      t.placeholder = r[2];
      t.value = S.dealRules[r[0]] || "";
      t.setAttribute("aria-label", r[1]);
      s.body.append(label(r[1]), t);
      return t;
    });
  }
  // 建议里出现了聊天和底线里都没有的数字：多半是 AI 自己算的，提醒核对
  function oddNums(text, src) {
    var num = function (t) { return (String(t).replace(/(\d),(?=\d{3})/g, "$1").match(/\d+(?:\.\d+)?/g) || []).map(Number); }, have = new Set(num(src));
    return num(text).filter(function (n, i, a) { return !have.has(n) && a.indexOf(n) === i; });
  }
  // 右边这一块：聊天总结和 AI话术 两个标签，点哪个看哪个
  function cuTabs(onTip) {
    var t = el("div", "wsh-cu-tabs");
    [["AI话术", onTip, function () { if (!onTip) openTip(); }], ["聊天总结", !onTip, function () { custEl.classList.remove("tips"); }]].forEach(function (x) {
      var b = btn(x[1] ? "on" : "", x[0], x[2]);
      b.setAttribute("aria-pressed", String(x[1]));
      t.appendChild(b);
    });
    return t;
  }
  function closeTip() { tip = { key: "", busy: false, err: "", res: null, src: "", want: "", box: null }; if (custEl) custEl.classList.remove("tips"); if (custTip) custTip.textContent = ""; }
  function openTip() {
    refreshCinfo(true).then(function (who) {
      if (!who.key) return toast("先打开一个客户的聊天", true);
      if (who.isGroup) return toast("群聊用不了，打开单个客户的聊天再点", true);
      if (tip.busy && tip.key === who.key) return showTip();
      askTip(who, "", tip.key === who.key && tip.res ? tip : null);
    });
  }
  function askTip(who, want, had) {
    var my = tip = { key: who.key, who: who, busy: true, err: "", res: null, src: "", want: want, box: tip.key === who.key ? tip.box : null };
    showTip();
    readLines().then(function (r) {
      // 读的时候切到了别的客户，就不能拿那边的聊天来写
      if (r.isGroup || (who.pn && r.pn ? r.pn !== who.pn : r.chat !== who.chat)) throw new Error("聊天换了，请打开这个客户的聊天再点");
      if (!r.lines.length) throw new Error("这个聊天还没有文字");
      my.last = r.lines[r.lines.length - 1].t;
      if (had && had.last === my.last) { my.src = had.src; return had.res; } // 没有新消息，用上次写好的，不花钱
      var t = who.pn ? watLocalTime(watTzCode(who.pn)) : null, rules = rulesText();
      my.src = r.lines.map(function (l) { return l.text; }).join("\n") + "\n" + rules;
      return new Promise(function (ok, no) {
        rt.sendMessage({ type: "reply-tips", lines: r.lines, rules: rules, old: want, country: t ? t.country : "" }, function (x) {
          if (rt.lastError || !x || !x.ok) return no(new Error((x && x.error) || "没连上，再试一次"));
          ok(x.tips);
        });
      });
    }).then(function (res) { my.res = res; }, function (e) { my.err = e.message; }).then(function () { my.busy = false; if (tip === my) drawTip(); });
  }
  function useTip(text) {
    var k = tip.key;
    refreshCinfo(true).then(function (who) {
      if (who.key !== k) return toast("你换了客户，这条没有放进去", true);
      var box = A() && A().getInput();
      if (box && (box.innerText || "").trim()) { // 输入框里原来有字：换掉，不要接在后面
        box.focus();
        var r = document.createRange(), g = window.getSelection();
        r.selectNodeContents(box);
        g.removeAllRanges();
        g.addRange(r);
        document.execCommand("delete");
      }
      setTimeout(function () {
        if (insertIntoInput(text) === false) return;
        if (tip.sheet) tip.sheet.close();
        toast(/【/.test(text) ? "已放进输入框，【】里的要你自己填" : "已放进输入框，看过、改好再按回车发");
      }, 60);
    });
  }
  // 右边开着客户资料就放在那里，没开就弹一个窗口
  function showTip() {
    if (html.classList.contains("wsh-cust-on")) { ensureCust(); custEl.classList.add("tips"); custEl.scrollTop = 0; tip.box = custTip; }
    else if (!tip.box || !tip.box.isConnected) {
      var my = tip, s = openSheet({ title: "AI话术", left: "关闭", tall: true, onClose: function () { if (tip === my) closeTip(); } });
      tip.box = s.body;
      tip.sheet = s;
    }
    drawTip();
  }
  function drawTip() {
    var b = tip.box;
    if (!b) return;
    b.textContent = "";
    if (b === custTip) {
      var h = el("div", "wsh-cu-h");
      h.append(cuTabs(true));
      b.appendChild(h);
    }
    if (tip.busy) return b.appendChild(el("div", "wsh-tip-wait", "正在看聊天，写话术…大约十秒"));
    if (tip.err) return b.append(el("div", "wsh-tip-bad", tip.err), btn("wsh-cu-go", "再试一次", function () { askTip(tip.who, tip.want); }));
    if (!tip.res) return;
    if (tip.res.mind) {
      var m = el("div", "wsh-cu-nx");
      m.append(el("span", "", "客户在想什么"), el("b", "", tip.res.mind));
      b.appendChild(m);
    }
    tip.res.tips.forEach(function (t, i) {
      var c = el("div", "wsh-tip"), top = el("div", "wsh-tip-h"), odd = oddNums(t.text, tip.src);
      top.append(el("b", "", t.name), i ? "" : el("i", "", "先试这个"), btn("wsh-tip-use", "用这条", function () { useTip(t.text); }));
      c.append(top, el("p", "", t.text));
      if (odd.length) c.appendChild(el("div", "wsh-tip-bad", "聊天里没说过 " + odd.join("、") + "，核对了再发"));
      if (t.why) c.appendChild(el("div", "wsh-cu-s", t.why));
      b.appendChild(c);
    });
    b.append(btn("wsh-cu-go", "换几句", function () { askTip(tip.who, tip.res.tips.map(function (t) { return t.text; }).join("\n")); }));
    var has = !!rulesText(), r = btn("wsh-tip-rule" + (has ? "" : " no"), has ? "改我的底线" : "先填我的底线，AI 才知道能让多少", sheetRules);
    b.append(r, el("div", "wsh-cu-s", "AI 只给建议，不会自己发。价格、交期请自己核对。"));
  }
  // 客户最后一条消息的译文下面，放一个「怎么回」
  var tipChip = null;
  function placeChip() {
    var all = document.querySelectorAll("#main .message-in, #main .message-out"), last = all.length ? all[all.length - 1] : null;
    var slot = last && last.classList.contains("message-in") && !cinfo.isGroup && cinfo.key ? last.querySelector(".wat-slot:not(.wat-hidden)") : null;
    if (slot && !slot.querySelector(".wat-translation")) slot = null; // 等译文出来再放
    if (!slot) { if (tipChip && tipChip.isConnected) tipChip.remove(); return; }
    if (tipChip && tipChip.parentElement === slot && slot.lastChild === tipChip) return;
    if (!tipChip) { tipChip = btn("wat-btn wsh-tip-chip", "AI话术", function (e) { if (e && e.stopPropagation) e.stopPropagation(); openTip(); }); }
    slot.appendChild(tipChip);
  }

  // 电脑版：打开某个客户的聊天。先点列表里那一行，列表里没有再让网页自己打开
  function openChat(chat, title, pn) {
    var spans = document.querySelectorAll("#pane-side span[title]");
    for (var i = 0; i < spans.length; i++) {
      if (spans[i].getAttribute("title") !== title) continue;
      ["mousedown", "mouseup", "click"].forEach(function (type) { spans[i].dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0 })); });
      return;
    }
    window.postMessage({ __wat: "open-chat", chat: chat || "", pn: pn || "" }, "*");
  }

  // ---------- 聊天列表里的聊天（选客户用） ----------
  var chatList = [];
  window.addEventListener("message", function (e) {
    if (e.source !== window || !e.data) return;
    if (e.data.__wat === "chats-info") chatList = e.data.list || [];
    else if (e.data.__wat === "open-chat-failed") toast("在列表里没找到这个聊天，用左上角的搜索找一下", true);
  });
  function sheetPick() {
    window.postMessage({ __wat: "chats-req", reqId: Date.now() }, "*");
    var s = openSheet({ title: "选一个客户", left: "取消", tall: true });
    var q = input("wsh-input wsh-search", "搜索名字或号码");
    var list = el("div", "wsh-card wsh-rows");
    s.body.append(q, list);
    function draw() {
      list.textContent = "";
      var kw = q.value.trim().toLowerCase();
      var hit = chatList.filter(function (c) { return !kw || (c.title + " " + c.pn).toLowerCase().indexOf(kw) >= 0; }).slice(0, 60);
      if (!hit.length) list.appendChild(note(chatList.length ? "没找到" : "聊天列表还没读到，稍等几秒再打开"));
      hit.forEach(function (c) {
        var t = watLocalTime(watTzCode(c.pn));
        var r = btn("wsh-row av", "", function () { s.close(); sheetCustomer(c.pn, { name: c.title, pn: c.pn }); });
        var m = el("span", "wsh-row-m");
        m.append(el("span", "wsh-row-t", c.title), el("span", "wsh-row-s", "+" + c.pn + (t ? "，" + t.country : "")));
        r.append(ava(c.title, c.pn), m);
        list.appendChild(r);
      });
    }
    q.addEventListener("input", draw);
    draw();
    setTimeout(draw, 700);
  }

  // ---------- 新建聊天（整页） ----------
  // ---------- 左侧栏里 WhatsApp 自己的功能（搬到「我的」里） ----------
  function railButtons() {
    var out = [], rail = $('[data-wat-pane="rail"]');
    if (!rail) return out;
    rail.querySelectorAll("button, [role='button']").forEach(function (b) {
      var l = (b.getAttribute("aria-label") || b.getAttribute("title") || "").trim();
      if (l && !/影音内容|^Media$|^菜单$/i.test(l) && !out.some(function (x) { return x.label === l; })) out.push({ label: l, btn: b });
    });
    return out;
  }
  function clickRail(re) {
    var b = railButtons().find(function (x) { return re.test(x.label); });
    if (b) b.btn.click();
    return !!b;
  }

  // ---------- 底部标签和页面 ----------
  var TABS = [["chats", "聊天", "chat"], ["calls", "通话", "phone"], ["status", "动态", "status"], ["me", "我的", "me"]];
  var STATUS_RE = /^(动态|状态|Status|Updates)$/i, statusTapAt = 0, onStatus = false;
  var page = "chats", sub = "", pageEl = null, tabs = null;
  function ensureTabs() {
    if (tabs && tabs.isConnected) return;
    tabs = el("nav", "wsh-tabs");
    TABS.forEach(function (t) {
      var b = btn("wsh-tab", "", function () { go(t[0]); });
      b.dataset.p = t[0];
      b.append(icon(t[2], 22), solid(t[2], 22), el("span", "wsh-tab-t", t[1]), el("i", "wsh-badge"));
      tabs.appendChild(b);
    });
    document.body.appendChild(tabs);
    syncTabs();
  }
  function syncTabs() {
    if (!tabs) return;
    var badge = { chats: unreadCount(), calls: missedCount() };
    var cur = page === "chats" && onStatus ? "status" : page === "work" ? "me" : page;
    Array.prototype.forEach.call(tabs.children, function (b) {
      var on = b.dataset.p === cur;
      b.classList.toggle("on", on);
      if (on) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
      var i = b.querySelector(".wsh-badge"), n = badge[b.dataset.p] || 0;
      i.textContent = n > 99 ? "99+" : n ? String(n) : "";
    });
  }
  // WhatsApp 自己的数据：进到聊天以后才读。没登录、正在关联时就去要，会打乱它的加载，关联可能卡住
  var entered = false;
  function waIn(name) {
    if (!entered) entered = !!document.getElementById("side");
    if (!entered) throw new Error("还没登录好");
    return window.require(name); // 已登录
  }
  function unreadCount() {
    try {
      var arr = waIn("WAWebChatCollection").ChatCollection.getModelsArray();
      return arr.filter(function (c) { return !c.archive && (c.unreadCount > 0 || c.unreadCount === -1); }).length;
    } catch (e) {}
    var b = railButtons().find(function (x) { return /^(对话|Chats)$/i.test(x.label); });
    var m = b && (b.btn.textContent || "").match(/\d+/);
    return m ? +m[0] : 0;
  }
  // 现在开着的是不是 WhatsApp 的动态页：看它自己左边栏哪个按钮是按下的。还在转圈、没加载好时也认得
  function watchStatus() {
    var b = document.querySelector('[data-wat-pane="rail"] [data-navbar-item-selected="true"]');
    var on = b ? STATUS_RE.test(b.getAttribute("aria-label") || "") : page === "chats" && Date.now() - statusTapAt < 1500;
    if (page === "chats" && Date.now() - statusTapAt < 400) on = true; // 刚点下去，WhatsApp 还没来得及换
    if (on !== onStatus) { onStatus = on; syncTabs(); }
    html.classList.toggle("wsh-status", on && page === "chats");
    slowTip(on);
  }
  // 动态一直转圈：网不好。软件会自己重试（page-hook.js），这里说一声
  var slowAt = 0, slowEl = null;
  function slowTip(on) {
    var load = on && !document.querySelector('[data-testid="status-drawer"]') && $('[data-wat-pane="layer"] svg, [data-wat-pane="layer"] circle');
    if (!load) { slowAt = 0; if (slowEl) { slowEl.remove(); slowEl = null; } return; }
    if (!slowAt) slowAt = Date.now();
    if (Date.now() - slowAt < 5000 || slowEl) return;
    slowEl = el("div", "wsh-slow", "网络慢，正在重试…");
    document.body.appendChild(slowEl);
  }
  function openStatus() {
    page = "chats";
    sub = "";
    closePage();
    if (!onStatus) {
      if (html.classList.contains("wat-layer-open")) clickRail(/^(对话|Chats)$/i);
      if (clickRail(STATUS_RE)) { onStatus = true; statusTapAt = Date.now(); }
      else toast("没找到动态页，稍等一下再点", true);
    }
    syncTabs();
  }
  function go(p, s) {
    if (p === "status") return openStatus();
    var fromStatus = p === "chats" && onStatus;
    if (p === "chats") { onStatus = false; statusTapAt = 0; }
    var same = p === page && (s || "") === sub;
    page = p;
    sub = s || "";
    if (p === "chats") {
      closePage();
      if (!DESK && (fromStatus || html.classList.contains("wat-layer-open"))) clickRail(/^(对话|Chats)$/i);
    } else if (!same || !pageEl) renderPage();
    syncTabs();
    if (DESK) { syncRail(); layoutDesk(); }
  }
  function closePage() {
    if (pageEl) pageEl.remove();
    pageEl = null;
    if (!DESK && document.body) bars(false);
    html.classList.remove("wsh-page-open");
  }
  var SUBS = { tr: renderTr, look: renderLook };
  function renderPage() {
    if (page === "chats") return closePage();
    if (!pageEl) {
      pageEl = el("div", "wsh-page");
      ["keydown", "keypress", "keyup", "paste"].forEach(function (ev) { pageEl.addEventListener(ev, function (e) { e.stopPropagation(); }); });
      document.body.appendChild(pageEl);
    }
    html.classList.add("wsh-page-open");
    var key = page + "/" + sub;
    var scroll = pageEl.dataset.key === key ? pageEl.scrollTop : 0;
    pageEl.dataset.key = key;
    pageEl.textContent = "";
    ({ calls: renderCalls, work: renderWork, me: SUBS[sub] || renderMe })[page](pageEl);
    pageEl.scrollTop = scroll;
    if (!DESK) bars(false);
  }
  function pageHead(root, title, action, back) {
    var h = el("div", "wsh-head");
    if (DESK) { // 侧面板：标题靠左，右上角关闭
      h.appendChild(el("h1", "", title));
      if (action) h.appendChild(btn("wsh-head-act", action.text, action.fn));
      var x = btn("wsh-head-x", "", function () { go("chats"); });
      x.appendChild(icon("close", 18));
      x.setAttribute("aria-label", "关闭");
      h.appendChild(x);
      root.appendChild(h);
      return;
    }
    if (!back) { // 底部标签里的页：左边大标题，和聊天列表一样
      h.classList.add("big");
      h.appendChild(el("h1", "", title));
      if (action) h.appendChild(btn("wsh-head-pill", action.text, action.fn));
      root.appendChild(h);
      return;
    }
    h.appendChild(btn("wsh-head-btn wsh-head-back", "", back));
    h.firstChild.appendChild(icon("back", 24));
    h.firstChild.setAttribute("aria-label", "返回");
    h.appendChild(el("h1", "", title));
    h.appendChild(action ? btn("wsh-head-btn wsh-head-act", action.text, action.fn) : el("span", "wsh-head-btn"));
    root.appendChild(h);
  }

  function dayName(t) {
    var d = new Date(t), diff = Math.round((new Date(today() + "T00:00:00") - new Date(ymd(d) + "T00:00:00")) / 86400000);
    if (diff === 0) return "今天";
    if (diff === 1) return "昨天";
    if (diff < 7) return "星期" + "日一二三四五六".charAt(d.getDay());
    return (d.getFullYear() === new Date().getFullYear() ? "" : d.getFullYear() + " 年 ") + (d.getMonth() + 1) + " 月 " + d.getDate() + " 日";
  }
  // ---------- 通话记录：WhatsApp 里谁打来的、打给了谁 ----------
  // WhatsApp 把每通电话记成聊天里的一条 call_log 消息：从内存和本机数据库里找出来，存一份在手机上
  var callScan = { mem: 0, db: 0 }, dbBusy = null, dbAt = 0;
  function idText(x) { return x ? String(x._serialized || x) : ""; }
  function parseCall(m) {
    if (!m || m.type !== "call_log" || !m.id || !m.t) return null;
    var id = typeof m.id === "string" ? m.id : idText(m.id), parts = id.split("_");
    var out = m.id.fromMe !== undefined ? !!m.id.fromMe : parts[0] === "true";
    var chat = m.id.remote ? idText(m.id.remote) : parts[1] || "";
    var sub = String(m.subtype || "").toLowerCase(), oc = m.callOutcome !== undefined ? m.callOutcome : m.callLogOutcome;
    var name = String(oc === undefined || oc === null ? "" : oc).toLowerCase();
    var failed = /miss/.test(sub) || /miss|silenced/.test(name) || oc === 1 || oc === 6 || oc === 7;
    var rejected = /reject|declin/.test(sub + name) || oc === 3;
    return { id: id, chat: chat, t: m.t * 1000, out: out, video: !!(m.isVideoCall || m.isVideo) || /video/.test(sub),
      missed: failed, rejected: rejected, sec: Number(m.callDuration || m.duration || m.durationSecs) || 0 };
  }
  function chatName(id) {
    try {
      var c = waIn("WAWebChatCollection").ChatCollection.get(id);
      var n = c && (c.formattedTitle || c.name || (c.contact && (c.contact.name || c.contact.pushname)));
      if (n) return n;
    } catch (e) {}
    try {
      var p = waIn("WAWebContactCollection").ContactCollection.get(id);
      if (p && (p.name || p.pushname || p.formattedName)) return p.name || p.pushname || p.formattedName;
    } catch (e) {}
    return /@c\.us$/.test(id) ? "+" + id.split("@")[0] : "";
  }
  function memoryCalls() {
    var out = [], seen = function (list) { for (var i = 0; i < list.length; i++) if (list[i] && list[i].type === "call_log") out.push(list[i]); };
    try { seen(waIn("WAWebMsgCollection").MsgCollection.getModelsArray()); } catch (e) {}
    try { seen(waIn("WAWebCollections").Msg.getModelsArray()); } catch (e) {}
    try {
      waIn("WAWebChatCollection").ChatCollection.getModelsArray().forEach(function (c) {
        if (c.msgs && c.msgs.getModelsArray) seen(c.msgs.getModelsArray());
      });
    } catch (e) {}
    return out;
  }
  // 本机数据库（WhatsApp 网页版自己存的消息）。只读；最多找 5 秒
  function dbCalls() {
    if (dbBusy) return dbBusy;
    if (!window.indexedDB || !indexedDB.databases || Date.now() - dbAt < 60000) return Promise.resolve([]);
    dbAt = Date.now();
    dbBusy = new Promise(function (res) {
      var out = [], done = function () { dbBusy = null; res(out); };
      indexedDB.databases().then(function (dbs) {
        if (!dbs.some(function (d) { return d.name === "model-storage"; })) return done();
        var q = indexedDB.open("model-storage");
        q.onupgradeneeded = function () { q.transaction.abort(); }; // 绝不新建或改动 WhatsApp 的数据库
        q.onerror = done;
        q.onsuccess = function () {
          var db = q.result, finish = function () { db.close(); done(); };
          db.onversionchange = function () { db.close(); };
          try {
            var end = Date.now() + 5000, cur = db.transaction("message", "readonly").objectStore("message").openCursor();
            cur.onerror = finish;
            cur.onsuccess = function () {
              var c = cur.result;
              if (!c || Date.now() > end) return finish();
              if (c.value && c.value.type === "call_log") out.push(c.value);
              c.continue();
            };
          } catch (e) { finish(); }
        };
      }).catch(done);
    });
    return dbBusy;
  }
  function mergeCalls(msgs) {
    var by = {}, changed = false;
    S.callRecs.forEach(function (r) { by[r.id] = r; });
    msgs.forEach(function (m) {
      var r = parseCall(m);
      if (!r) return;
      var old = by[r.id];
      r.name = chatName(r.chat) || (old && old.name) || "";
      if (old) { r.video = r.video || old.video; r.sec = r.sec || old.sec; } // 两处来源哪边记得全就用哪边
      if (!old || JSON.stringify(old) !== JSON.stringify(r)) { by[r.id] = r; changed = true; }
    });
    if (changed) {
      save("callRecs", Object.keys(by).map(function (k) { return by[k]; }).sort(function (a, b) { return b.t - a.t; }).slice(0, 200));
    }
    return changed;
  }
  function scanCalls() {
    var m = memoryCalls();
    callScan.mem = m.length;
    return mergeCalls(m);
  }
  function missedCount() {
    return S.callRecs.filter(function (r) { return r.missed && !r.out && r.t > S.callsSeen; }).length;
  }
  function markSeen() {
    save("callsSeen", Math.max(Date.now(), S.callRecs.length ? S.callRecs[0].t : 0));
    syncTabs();
  }
  function duration(sec) { return (sec >= 60 ? Math.floor(sec / 60) + " 分 " : "") + (sec % 60) + " 秒"; }
  function openCallChat(r) {
    go("chats");
    if (!(window.__watOpenChat && window.__watOpenChat(r.chat, r.name))) toast("在列表里没找到这个聊天", true);
  }
  // WhatsApp 的记录和我们的同传记录合在一起，时间挨着、同一个人的算同一通
  function callList(logs) {
    var list = S.callRecs.map(function (r) { return Object.assign({}, r); });
    (logs || []).forEach(function (rec) {
      var hit = list.find(function (r) { return !r.log && Math.abs(r.t - rec.start) < 180000 && (!rec.name || !r.name || r.name === rec.name); });
      if (hit) hit.log = rec;
      else list.push({ t: rec.start, name: rec.name || (rec.pn ? "+" + rec.pn : ""), sec: Math.max(0, Math.round(((rec.end || rec.start) - rec.start) / 1000)), log: rec });
    });
    return list.sort(function (a, b) { return b.t - a.t; }).slice(0, 100);
  }
  function emptyBox(ic, title, text, act, fn) {
    var e = el("div", "wsh-empty");
    if (!DESK) { var i = el("span", "wsh-empty-i"); i.appendChild(icon(ic, 30)); e.appendChild(i); }
    e.append(el("b", "", title), el("p", "", text));
    if (act) e.appendChild(btn("wsh-go", act, fn));
    return e;
  }
  // 手机上的「通话」页：谁打来的、打给了谁，有同传字幕的点进去看字幕
  function renderCalls(root) {
    var dial = railButtons().some(function (x) { return /^(通话|Calls)$/i.test(x.label); });
    pageHead(root, "通话", dial ? { text: "拨号", fn: function () { go("chats"); clickRail(/^(通话|Calls)$/i); } } : null);
    var box = el("div", "wsh-list");
    root.appendChild(box);
    var logs = [], seen = S.callsSeen;
    function draw() {
      if (!box.isConnected) return;
      var list = callList(logs), card = null, day = "";
      box.textContent = "";
      if (!list.length) return box.appendChild(emptyBox("phone", "还没有通话记录", "和客户打过电话后，来电、去电和同传字幕都会在这里。"));
      list.forEach(function (r) {
        var d = new Date(r.t), dn = dayName(r.t);
        if (dn !== day) {
          day = dn;
          box.appendChild(label(dn));
          card = el("div", "wsh-card wsh-rows");
          box.appendChild(card);
        }
        var bad = !r.out && (r.missed || r.rejected), name = r.name || "陌生号码";
        var kind = r.out === undefined ? "语音同传" : r.out ? (r.missed || r.rejected ? "未接通" : "打出") : r.missed ? "未接来电" : r.rejected ? "已拒接" : "来电";
        var row = btn("wsh-row av wsh-callrow" + (bad ? " bad" : "") + (bad && r.t > seen ? " new" : "") + (r.out && (r.missed || r.rejected) ? " miss" : ""), "", function () {
          if (r.log) N.openCalls(); else openCallChat(r);
        });
        var m = el("span", "wsh-row-m"), line = el("span", "wsh-row-t"), zh = zhName(r.name), how = el("span", "wsh-row-s wsh-how");
        line.append(el("span", "wsh-name", name), zh ? el("span", "wsh-name-zh", zh) : "");
        how.append(icon(r.out === undefined ? "globe" : r.video ? "video" : r.out ? "out" : "inc", 15),
          el("span", "", [kind, r.sec ? duration(r.sec) : ""].filter(Boolean).join("，")), r.log && r.out !== undefined ? el("i", "", "有字幕") : "");
        m.append(line, how);
        row.append(ava(name, r.chat), m, el("span", "wsh-row-v", pad(d.getHours()) + ":" + pad(d.getMinutes())));
        card.appendChild(row);
      });
    }
    scanCalls();
    draw();
    store.get({ callLogs: [] }, function (s) { logs = s.callLogs || []; draw(); });
    dbCalls().then(function (msgs) { if (msgs.length) callScan.db = msgs.length; mergeCalls(msgs); draw(); if (box.isConnected) markSeen(); });
    markSeen();
  }

  var workFilter = "";
  function renderWork(root) {
    pageHead(root, DESK ? "工作台" : "客户跟进", { text: DESK ? "添加客户" : "添加", fn: sheetPick }, function () { go("me"); });
    var all = customers();
    if (!all.length) return root.appendChild(emptyBox("people", "还没有跟进中的客户", "打开一个聊天，点输入框上面的「跟进」设好阶段和下次联系时间，到期会排到最上面。", "选一个客户开始跟进", sheetPick));
    var bar = el("div", "wsh-filters");
    [""].concat(STAGES).forEach(function (x) {
      var n = x ? all.filter(function (c) { return c.stage === x; }).length : all.length;
      bar.appendChild(btn("wsh-filter" + (workFilter === x ? " on" : ""), (x || "所有") + " " + n, function () { workFilter = x; renderPage(); }));
    });
    root.appendChild(bar);
    var list = all.filter(function (c) { return !workFilter || c.stage === workFilter; });
    var t = today();
    [["该联系了", function (c) { return c.next && c.next <= t && c.stage !== "已流失"; }],
      ["已排时间", function (c) { return c.next && c.next > t; }],
      ["其他客户", function (c) { return !c.next || (c.next <= t && c.stage === "已流失"); }]].forEach(function (g) {
      var mine = list.filter(g[1]).sort(function (a, b) { return String(a.next || "9").localeCompare(String(b.next || "9")) || (b.updated || 0) - (a.updated || 0); });
      if (!mine.length) return;
      root.appendChild(label(g[0]));
      var card = el("div", "wsh-card wsh-rows");
      mine.forEach(function (c) {
        var r = btn("wsh-row av", "", function () { sheetCustomer(c.k, c); });
        var m = el("span", "wsh-row-m");
        var line = el("span", "wsh-row-t"), zh = zhName(c.name), stage = el("span", "wsh-stage " + STAGE_CLS[c.stage], c.stage);
        var time = c.pn ? watLocalTime(watTzCode(c.pn)) : null, last = c.notes && c.notes[0] ? c.notes[0].s : time ? time.country + " " + time.time : "";
        if (DESK) line.append(el("span", "wsh-name", zh || c.name || "+" + c.pn), stage);
        else line.append(el("span", "wsh-name", c.name || "+" + c.pn), zh ? el("span", "wsh-name-zh", zh) : "");
        var more = el("span", "wsh-row-s", DESK ? last : "");
        if (!DESK) { more.classList.add("wsh-one"); more.append(stage, last.replace(/\s+/g, " ")); }
        m.append(line, more);
        r.append(ava(c.name, c.pn || c.chat), m, el("span", "wsh-row-v" + (c.next && c.next <= t ? " wsh-due" : ""), dueText(c.next)));
        card.appendChild(r);
      });
      root.appendChild(card);
    });
  }

  function myNumber() {
    try {
      var me = waIn("WAWebUserPrefsMeUser");
      var w = (me.getMaybeMePnUser && me.getMaybeMePnUser()) || (me.getMaybeMeUser && me.getMaybeMeUser());
      return w && w.user ? "+" + w.user : "";
    } catch (e) { return ""; }
  }
  function settings() { var a = A(); return a ? a.getSettings() : {}; }
  function engineName() { return settings().mtModel === "qwen-mt-plus" ? "千问 更准" : "千问 极速"; }
  // 一排带颜色小方块的行
  function inkRows(items) {
    var card = el("div", "wsh-card wsh-rows");
    items.forEach(function (it) {
      var r = btn("wsh-row ic", "", it.fn), i = el("span", "wsh-sq " + it.ink), m = el("span", "wsh-row-m");
      i.appendChild(icon(it.icon, 19));
      m.appendChild(el("span", "wsh-row-t", it.title));
      if (it.sub) m.appendChild(el("span", "wsh-row-s", it.sub));
      r.append(i, m);
      if (it.value) r.appendChild(el("span", "wsh-row-v" + (it.bad ? " wsh-due" : ""), it.value));
      r.appendChild(icon("chev", 16));
      card.appendChild(r);
    });
    return card;
  }
  function openPage(k) { if (N.openPage) N.openPage(k); else N.openSettings(); }
  function online() { try { return String(waIn("WAWebSocketModel").Socket.state) === "CONNECTED"; } catch (e) { return false; } }
  // 手机上的「我的」
  function renderMe(root) {
    pageHead(root, "我的");
    var set = settings(), ok = !!(set.aliKey && set.aliWorkspace), num = myNumber(), on = online(), due = dueCount();
    var hero = el("div", "wsh-hero"), top = el("div", "wsh-hero-t"), m = el("div", "wsh-row-m"), st = el("span", "wsh-hero-s" + (on ? "" : " off"));
    st.append(el("i"), on ? "WhatsApp 已连接" : "WhatsApp 正在连接…");
    m.append(el("b", "", num.replace(/^\+86(\d{3})(\d{4})(\d{4})$/, "+86 $1 $2 $3") || "WA翻译助手"), st);
    var face = picOf(num.slice(1)) ? ava("", num.slice(1)) : el("span", "wsh-logo");
    top.append(face, m);
    var plans = btn("wsh-hero-p", "", function () { openPage("ali"); });
    ["文字翻译", "通话翻译"].forEach(function (x) {
      var p = el("span", ok ? "" : "no");
      p.append(el("small", "", x), el("b", "", ok ? "已开通" : "未设置"));
      plans.appendChild(p);
    });
    hero.append(top, plans);
    if (!ok) hero.appendChild(btn("wsh-hero-b", "填阿里云账号，开通翻译", function () { openPage("ali"); }));
    root.appendChild(hero);

    var tiles = el("div", "wsh-tiles");
    [["people", "客户跟进", "c1", function () { go("work"); }, due], ["bolt", "快捷回复", "c2", function () { sheetQuick(true); }], ["fx", "汇率换算", "c3", sheetFx], ["bubble", "我的底线", "c4", sheetRules]].forEach(function (x) {
      var b = btn("wsh-tile", "", x[3]), i = el("span", "wsh-sq " + x[2]);
      i.append(icon(x[0], 21), el("i", "wsh-badge", x[4] ? String(x[4]) : ""));
      b.append(i, el("span", "", x[1]));
      tiles.appendChild(b);
    });
    root.appendChild(tiles);

    var bell = N.notifyState ? N.notifyState() : "";
    root.appendChild(inkRows([
      { icon: "globe", ink: "c1", title: "翻译", value: short(set.incomingLang || "zh-CN") + "，" + engineName(), fn: function () { go("me", "tr"); } },
      { icon: "palette", ink: "c2", title: "外观", value: "颜色、字号、背景", fn: function () { go("me", "look"); } },
      { icon: "phone", ink: "c4", title: "通话同传", value: "声音、官方 WhatsApp", fn: function () { openPage("call"); } },
      { icon: "bell", ink: "c5", title: "新消息提醒", value: bell === "ok" ? "正常" : bell ? "要设置" : "", bad: !!bell && bell !== "ok", fn: function () { openPage("notify"); } }
    ]));
    root.appendChild(inkRows([
      { icon: "shield", ink: "c6", title: "静态 IP（代理）", value: settings().proxyOn ? "使用中" : "", fn: function () { openPage("proxy"); } },
      { icon: "save", ink: "c3", title: "备份客户资料", value: "换手机时用", fn: sheetBackup },
      { icon: "update", ink: "c1", title: "检查更新", value: "现在 " + N.version(), fn: function () { window.open("https://github.com/jia990980-byte/wa-translator-android/releases/latest", "_blank"); } }
    ]));

    var wa = railButtons().filter(function (x) { return !/^(对话|Chats|通话|Calls|动态|状态|Status|Updates)$/i.test(x.label); }); // 这几个在底部标签里
    if (wa.length) {
      root.appendChild(label("WhatsApp 自己的"));
      root.appendChild(inkRows(wa.map(function (x) {
        var ic = /设置|Settings/i.test(x.label) ? "gear" : /社群|Communities/i.test(x.label) ? "people" : /频道|Channels/i.test(x.label) ? "bell" : /自己|个人|Profile|You/i.test(x.label) ? "me" : "bubble";
        return { icon: ic, ink: "c6", title: x.label === "自己" ? "我的 WhatsApp 资料" : x.label, fn: function () { go("chats"); x.btn.click(); } };
      })));
    }
    var end = el("div", "wsh-ver");
    end.append(btn("", "刷新页面", function () { location.reload(); }), btn("", "显示不对，点这里", function () { go("chats"); if (window.__watDiag) window.__watDiag(); }));
    root.appendChild(end);
  }

  // ---------- 备份客户资料：导出成一个文件，换手机、换电脑时带过去 ----------
  var BK_TYPE = "wa-translator-backup";
  function isObj(x) { return !!x && typeof x === "object" && !Array.isArray(x); }
  function okKey(k) { return k !== "__proto__" && k !== "constructor" && k !== "prototype"; }
  function cleanNotes(list) { return (Array.isArray(list) ? list : []).filter(function (n) { return isObj(n) && typeof n.s === "string" && n.s; }); }
  function exportBackup() {
    store.get({ customerLangs: {} }, function (s) {
      var d = new Date(), name = "WA客户资料-" + ymd(d) + ".json";
      var text = JSON.stringify({ type: BK_TYPE, time: d.getTime(), crm: S.crm, quickReplies: S.quickReplies, customerLangs: s.customerLangs || {} });
      N.saveBackup(name, text); // 手机存进「下载/WA备份」，电脑弹「另存为」
    });
  }
  // 只补上和更新，不删现有的记录
  function importBackup(text) {
    var inc = null;
    try { inc = JSON.parse(text.replace(/^\uFEFF/, "")); } catch (e) {}
    if (!isObj(inc) || inc.type !== BK_TYPE) return toast("这个文件不是本软件导出的客户资料", true);
    var crm = Object.assign({}, S.crm), added = 0, updated = 0, src = isObj(inc.crm) ? inc.crm : {};
    Object.keys(src).forEach(function (k) {
      var b = src[k], a = crm[k];
      if (!okKey(k) || !isObj(b)) return;
      // 同一个客户两边都有：以改得晚的那份为准，跟进记录两边合在一起
      var newer = !a || (b.updated || 0) > (a.updated || 0);
      var m = Object.assign({}, newer ? a : b, newer ? b : a), seen = {};
      m.notes = cleanNotes(a && a.notes).concat(cleanNotes(b.notes)).filter(function (n) {
        var id = n.t + "|" + n.s;
        if (seen[id]) return false;
        return (seen[id] = true);
      }).sort(function (x, y) { return y.t - x.t; }).slice(0, 100);
      if (!a) added++;
      else if (m.stage !== a.stage || m.next !== a.next || m.notes.length !== cleanNotes(a.notes).length) updated++;
      crm[k] = m;
    });
    var qr = S.quickReplies.slice(), more = 0;
    (Array.isArray(inc.quickReplies) ? inc.quickReplies : []).forEach(function (t) {
      if (typeof t === "string" && t.trim() && qr.indexOf(t) < 0) { qr.push(t); more++; }
    });
    save("crm", crm);
    if (more) save("quickReplies", qr);
    var langs = {}, from = isObj(inc.customerLangs) ? inc.customerLangs : {};
    Object.keys(from).forEach(function (k) { if (okKey(k) && typeof from[k] === "string") langs[k] = from[k]; });
    store.get({ customerLangs: {} }, function (s) { store.set({ customerLangs: Object.assign(langs, s.customerLangs || {}) }); });
    paintBars();
    if (page === "work") renderPage();
    toast("导入完成：新增客户 " + added + " 位，更新 " + updated + " 位，快捷回复新增 " + more + " 条");
  }
  function sheetBackup() {
    var s = openSheet({ title: "备份客户资料", left: "关闭" });
    var pick = el("input");
    pick.type = "file";
    pick.hidden = true;
    pick.addEventListener("change", function () {
      var f = pick.files && pick.files[0];
      if (!f) return;
      if (f.size > 5e6) return toast("文件太大，不像是客户资料", true);
      var r = new FileReader();
      r.onload = function () { s.close(); importBackup(String(r.result)); };
      r.readAsText(f);
    });
    s.body.append(
      note("包含跟进记录、快捷回复、客户语言，不含 Key 和密码。"),
      btn("wsh-primary", "导出到文件", exportBackup),
      btn("wsh-ghost", "从文件导入", function () { pick.value = ""; pick.click(); }),
      note("导入不会删掉现有记录。"),
      pick);
  }
  window.__watBackup = sheetBackup; // 电脑版从设置窗口打开

  // 一行设置：左边图标，中间标题和说明，右边开关或当前值
  function setRow(ic, title, subText, right, fn) {
    var r = fn ? btn("wsh-row ic", "", fn) : el("div", "wsh-row ic");
    var m = el("span", "wsh-row-m");
    m.appendChild(el("span", "wsh-row-t", title));
    if (subText) m.appendChild(el("span", "wsh-row-s", subText));
    r.append(icon(ic, 20), m);
    if (right) r.appendChild(right);
    return r;
  }
  function valueSelect(value, options, fn) {
    var sel = el("select", "wsh-select");
    options.forEach(function (o) {
      var x = el("option", "", o[1]);
      x.value = o[0];
      sel.appendChild(x);
    });
    sel.value = value;
    sel.addEventListener("change", function () { fn(sel.value); });
    return sel;
  }
  function colorCard(list, cur, none, pick) {
    var box = el("div", "wsh-card wsh-colors");
    list.forEach(function (x) {
      var on = String(cur || "").toLowerCase() === x[0], b = btn("wsh-color" + (on ? " on" : ""), x[0] ? "" : none, function () { pick(x[0]); setTimeout(renderPage, 60); });
      b.style.background = x[0] || (none ? "transparent" : x[1] === "灰色" ? "#55617a" : x[1] === "蓝色" ? "#1450c4" : "#14161a");
      b.setAttribute("aria-label", x[1]);
      b.setAttribute("aria-pressed", String(on));
      b.title = x[1];
      box.appendChild(b);
    });
    return box;
  }
  // 外文颜色和字号：写成变量，desk.css 里用
  // 字号 1–10 号，5 号是标准；以前选过小、大、特大的，换成最接近的号
  function textLevel() { return S.textLevel >= 1 && S.textLevel <= 10 ? S.textLevel : { s: 3, l: 7, xl: 10 }[S.textSize] || 5; }
  function textLook() {
    var st = html.style, z = (DESK ? 11.5 : 10) + textLevel();
    if (S.foreignColor) st.setProperty("--wsh-foreign", S.foreignColor); else st.removeProperty("--wsh-foreign");
    st.setProperty("--wsh-fz", z + "px");
    st.setProperty("--wsh-fz2", Math.round(z * 0.88 * 10) / 10 + "px");
  }
  // 聊天背景：""=浅灰，#色号，orig=WhatsApp 原来的花纹，pic=自己的图片
  var wallUrl = "", wallOf = "";
  function wallLook() {
    var st = html.style, pic = S.wall === "pic" && S.wallPic;
    html.classList.toggle("wsh-wall-orig", S.wall === "orig");
    if (!DESK) { // 手机的聊天底色是 --p-chat
      html.classList.toggle("wsh-wall-pic", !!pic);
      if (/^#[0-9a-f]{6}$/i.test(S.wall)) st.setProperty("--p-chat", S.wall); else st.removeProperty("--p-chat");
    }
    st.setProperty("--wsh-wall", /^#[0-9a-f]{6}$/i.test(S.wall) ? S.wall : "#f4f6fa");
    if (pic && wallOf !== S.wallPic) {
      try {
        var raw = atob(S.wallPic.split(",")[1]), buf = new Uint8Array(raw.length);
        for (var i = 0; i < raw.length; i++) buf[i] = raw.charCodeAt(i);
        if (wallUrl) URL.revokeObjectURL(wallUrl);
        wallUrl = URL.createObjectURL(new Blob([buf], { type: "image/jpeg" }));
        wallOf = S.wallPic;
      } catch (e) { pic = ""; }
    }
    if (pic) st.setProperty("--wsh-wall-img", 'url("' + wallUrl + '")'); else st.removeProperty("--wsh-wall-img");
  }
  // 选一张图：缩小后存在本机，不上传
  function pickWall(done) {
    var f = document.createElement("input");
    f.type = "file";
    f.accept = "image/png,image/jpeg,image/webp";
    f.addEventListener("change", function () {
      var file = f.files && f.files[0];
      if (!file) return;
      createImageBitmap(file).then(function (m) {
        var k = Math.min(1, 1600 / Math.max(m.width, m.height)), c = document.createElement("canvas"), x = c.getContext("2d");
        c.width = Math.max(1, Math.round(m.width * k));
        c.height = Math.max(1, Math.round(m.height * k));
        x.fillStyle = "#fff";
        x.fillRect(0, 0, c.width, c.height);
        x.drawImage(m, 0, 0, c.width, c.height);
        save("wallPic", c.toDataURL("image/jpeg", 0.82));
        save("wall", "pic");
        wallLook();
        done();
      }).catch(function () { toast("这张图打不开，换一张 JPG 或 PNG 试试", true); });
    });
    f.click();
  }
  // 中文放在外文上面还是下面
  function zhPlace() {
    if (!!window.__watZhTop === !!S.zhTop) return;
    window.__watZhTop = !!S.zhTop;
    if (A()) A().redraw();
  }
  function lookCards(root, set, put) {
    root.appendChild(label("中文字的颜色"));
    root.appendChild(colorCard(DESK ? [["", "黑色"], ["#1a73e8", "蓝色"], ["#0b3d91", "深蓝"], ["#0e8a6a", "绿色"], ["#6d4ad6", "紫色"], ["#c2610c", "橙色"], ["#c62828", "红色"]]
        : [["", "蓝色"], ["#14161a", "黑色"], ["#0b7d5c", "绿色"], ["#6d4ad6", "紫色"], ["#b4530a", "橙色"], ["#c62828", "红色"]],
      set.transColor == null ? "" : set.transColor, "", function (v) { put("transColor", v); }));
    root.appendChild(label("外文字的颜色"));
    root.appendChild(colorCard([["", DESK ? "灰色" : "黑色"], [DESK ? "#14161a" : "#69758a", DESK ? "黑色" : "灰色"], ["#1a73e8", "蓝色"], ["#0b3d91", "深蓝"], ["#0e8a6a", "绿色"], ["#6d4ad6", "紫色"], ["#c2610c", "橙色"]],
      S.foreignColor, "", function (v) { save("foreignColor", v); textLook(); }));
    root.appendChild(label("聊天字的大小"));
    var sizes = el("div", "wsh-card wsh-sizes");
    sizes.classList.add("wsh-step3");
    var level = el("b"), less = btn("", "− 小一点", function () { step(-1); }), more = btn("", "大一点 ＋", function () { step(1); });
    level.setAttribute("aria-live", "polite");
    less.dataset.fast = more.dataset.fast = "1"; // 这两个可以连着快点
    var step = function (d) {
      var v = Math.max(1, Math.min(10, textLevel() + d));
      if (d) { save("textLevel", v); textLook(); }
      level.textContent = v + " 号" + (v === 5 ? "（标准）" : "");
      less.disabled = v === 1;
      more.disabled = v === 10;
    };
    step(0);
    sizes.append(less, level, more);
    root.append(sizes, label("中文放在哪里"));
    var places = el("div", "wsh-card wsh-sizes wsh-two");
    [[false, "外文下面"], [true, "外文上面"]].forEach(function (x) {
      var b = btn(!!S.zhTop === x[0] ? "on" : "", x[1], function () { save("zhTop", x[0]); zhPlace(); renderPage(); });
      b.setAttribute("aria-pressed", String(!!S.zhTop === x[0]));
      places.appendChild(b);
    });
    root.append(places, label("聊天背景"));
    var setWall = function (v) { save("wall", v); wallLook(); };
    var walls = colorCard([["", "浅灰"], ["#e8f0f8", "浅蓝"], ["#e9f4ee", "浅绿"], ["#f7f0e3", "米色"], ["#f8ebee", "浅粉"], ["#efecf8", "浅紫"], ["#dde2ea", "深一点的灰"]], S.wall, "", setWall);
    walls.firstChild.style.background = DESK ? "#f4f6fa" : "#edf1f7";
    var more2 = el("div", "wsh-card wsh-sizes wsh-two");
    var mine = btn(S.wall === "pic" ? "on" : "", S.wallPic && S.wall !== "pic" ? "我的图片" : S.wall === "pic" ? "换一张图片" : "用自己的图片", function () {
      if (S.wallPic && S.wall !== "pic") { setWall("pic"); renderPage(); } else pickWall(renderPage);
    });
    var orig = btn(S.wall === "orig" ? "on" : "", "WhatsApp 花纹", function () { setWall("orig"); renderPage(); });
    more2.append(mine, orig);
    root.append(walls, more2);
  }
  // 手机：外观。最上面两个气泡是样子，改什么马上看得到
  function renderLook(root) {
    pageHead(root, "外观", null, function () { go("me"); });
    var a = A();
    if (!a) return;
    var set = a.getSettings(), demo = el("div", "wsh-demo");
    [["in", "How many days to Kano by sea?", "海运到卡诺要多少天？"], ["out", "About 35 days, sir.", "大约 35 天，先生。"]].forEach(function (x) {
      var b = el("div", "wsh-demo-b " + x[0]), f = el("p", "f", x[1]), z = el("p", "z", x[2]);
      if (S.zhTop) b.append(z, f); else b.append(f, z);
      demo.appendChild(b);
    });
    root.append(demo, label("我的消息"));
    var mine = el("div", "wsh-card wsh-sizes");
    [["", "蓝色"], ["green", "绿色"], ["grey", "灰色"]].forEach(function (x) {
      var b = btn(S.mine === x[0] ? "on" : "", x[1], function () { save("mine", x[0]); mineLook(); renderPage(); });
      b.setAttribute("aria-pressed", String(S.mine === x[0]));
      mine.appendChild(b);
    });
    root.appendChild(mine);
    lookCards(root, set, function (k, v) { a.setSetting(k, v); });
  }
  function mineLook() { ["green", "grey"].forEach(function (x) { html.classList.toggle("wsh-mine-" + x, S.mine === x); }); }
  function renderTr(root) {
    pageHead(root, "翻译", null, function () { go("me"); });
    var a = A();
    if (!a) return;
    var set = a.getSettings();
    function put(k, v) { a.setSetting(k, v); }
    function sw(label_, on, fn) { var x = switchBtn(on, fn); x.setAttribute("aria-label", label_); return x; }
    var langs = WAT_LANGS.map(function (l) { return [l[0], l[1].split(" ")[0]]; });
    if (DESK) { lookCards(root, set, put); root.appendChild(label("翻译")); } // 字的样子放最上面，不用往下找
    function many() { // 一组设置；手机上每一行的图标带颜色
      var card = el("div", "wsh-card wsh-rows"), list = Array.prototype.slice.call(arguments);
      list.forEach(function (x) { card.append(x); });
      return card;
    }
    var all = setRow("globe", "翻译总开关", "", sw("翻译总开关", set.autoTranslate !== false || set.enterTranslate !== false, function (v) {
        put("autoTranslate", v); put("enterTranslate", v); setTimeout(renderPage, 60);
      })),
      straight = setRow("plane", DESK ? "回车直接发出" : "点发送直接发出", DESK ? "关掉后先看译文，再按一次才发" : "关掉后先看译文再发",
        sw(DESK ? "回车直接发出" : "点发送直接发出", !S.previewFirst, function (v) { save("previewFirst", !v); put("previewFirst", !v); })),
      auto = setRow("bolt", "自动翻译收到的消息", "", sw("自动翻译收到的消息", set.autoTranslate !== false, function (v) { put("autoTranslate", v); })),
      names = setRow("people", "客户名字显示中文", "", sw("客户名字显示中文", S.namesZh, function (v) { save("namesZh", v); })),
      outTo = setRow(DESK ? "plane" : "globe", "新聊天默认翻译成", "自动 = 按客户号码选",
        valueSelect(set.outgoingLang || "auto", [["auto", "自动"]].concat(langs), function (v) { put("outgoingLang", v); })),
      inTo = setRow("bubble", DESK ? "接收语言" : "收到的翻译成", "",
        valueSelect(set.incomingLang || "zh-CN", langs, function (v) { put("incomingLang", v); })),
      engine = setRow("engine", "翻译引擎", "", el("span", "wsh-row-v", engineName()), function () { openPage("ali"); }),
      swap = setRow("cash", "报价自动换成客户货币", "发送前让你确认", sw("报价自动换成客户货币", S.priceConvert, function (v) { save("priceConvert", v); })),
      mark = setRow("trend", "报价上浮", "客户只看到最终价格",
        valueSelect(String(S.markup || 0), [["0", "不上浮"], ["3", "3%"], ["5", "5%"], ["10", "10%"]], function (v) { save("markup", +v); })),
      money = setRow(DESK ? "cash" : "coin", "默认报价货币", "每个客户可以单独改", el("span", "wsh-row-v", curName(S.quoteCur)), function () { sheetCur(true); });
    if (DESK) return root.appendChild(many(all, straight, auto, names, outTo, inTo, engine, swap, mark, money));
    [["c1", all, engine], ["c4", auto, inTo, names], ["c2", straight, outTo], ["c3", swap, money, mark]].forEach(function (g) {
      g.slice(1).forEach(function (r) { r.firstChild.classList.add("wsh-sq", g[0]); });
    });
    root.append(many(all, engine), label("收到的消息"), many(auto, inTo, names), label("发出的消息"), many(straight, outTo), label("报价"), many(swap, money, mark));
  }

  // ---------- 聊天页：返回箭头 ----------
  // 顶部原来浮着一排「语言 / 币种 / 跟进」，占地方：语言在输入框上方本来就有，跟进挪到那一条里，币种在「跟进」打开的客户资料里
  var backEl = null, curChip, stageChip, custTool, curTool;
  function ensureBack() {
    if (backEl && backEl.isConnected) return;
    backEl = btn("wsh-back", "", function () {
      var a = A(), box = a && a.getInput();
      if (box) box.blur();
      if (window.__watBack) window.__watBack();
    });
    backEl.appendChild(icon("back", 24));
    backEl.setAttribute("aria-label", "返回");
    layerOf().appendChild(backEl);
  }
  function openStage() {
    refreshCinfo(true).then(function (c) { sheetCustomer(crmKey(c), { name: c.title, pn: c.pn, chat: c.chat }); });
  }
  function chip(node, ic, text) {
    if (node.dataset.v === ic + text) return; // 内容没变就不动页面
    node.dataset.v = ic + text;
    node.textContent = "";
    node.append(icon(ic, 14), el("span", "", text), icon("down", 12));
  }
  function paintBars() {
    var c = S.crm[crmKey(cinfo)];
    if (DESK && curChip) {
      chip(curChip, "coin", curName(curFor(cinfo.key)));
      chip(stageChip, "tag", c ? c.stage + (c.next ? "，" + dueText(c.next) : "") : "跟进");
      stageChip.className = "wsh-cb wsh-cb-stage" + (c ? " " + STAGE_CLS[c.stage] : "");
      curChip.hidden = stageChip.hidden = !!cinfo.isGroup;
    }
    if (curTool) {
      var cc = curFor(cinfo.key);
      if (curTool.lastChild.textContent !== cc) curTool.lastChild.textContent = cc;
      curTool.setAttribute("aria-label", "报价货币 " + curName(cc));
      curTool.hidden = !!cinfo.isGroup || !S.priceConvert;
    }
    if (custTool) {
      var name = c ? c.stage : "跟进";
      if (custTool.lastChild.textContent !== name) custTool.lastChild.textContent = name;
      custTool.classList.toggle("due", !!(c && c.next && c.next <= today() && c.stage !== "已流失")); // 该联系了：红点
      custTool.hidden = !!cinfo.isGroup;
    }
    paintCompose();
  }
  function popupOpen() {
    if (html.classList.contains("wat-rd-open") || html.classList.contains("wat-emoji-open")) return true;
    var list = document.querySelectorAll(DESK ? '[role="menu"], [role="dialog"], [data-animate-modal-popup]' : '[data-animate-modal-popup], [role="dialog"], [role="alertdialog"]'); // 手机上菜单浮在我们的按钮上面，不用收起来
    for (var i = 0; i < list.length; i++) { var r = list[i].getBoundingClientRect(); if (r.width > 40 && r.height > (DESK ? 40 : 110)) return true; } // 手机长按出来的那条表情很矮，不算弹窗
    var l2 = $('[data-wat-pane="layer2"]'), c = l2 && l2.firstElementChild;
    return !!c && c.childElementCount > 0 && c.getBoundingClientRect().height > 100 && !!c.textContent.trim();
  }
  // 聊天顶部是否正露在最上面（资料页、弹窗盖住时不显示我们的东西）
  function headVisible(head) {
    var r = head.getBoundingClientRect();
    if (!r.width || popupOpen()) return false;
    var hit = document.elementFromPoint(r.left + r.width * 0.45, r.top + r.height / 2);
    return !hit || head.contains(hit) || !!hit.closest(".wat-hdr, .wat-banner, .wsh-mask, .wsh-back");
  }
  function chatBar(show) {
    var head = show ? $("#main header") : null;
    html.classList.toggle("wsh-chat", !!head);
    if (!head) {
      if (backEl) backEl.hidden = true;
      return;
    }
    ensureBack();
    var r = head.getBoundingClientRect(), vis = headVisible(head);
    backEl.hidden = !vis;
    backEl.style.top = Math.round(r.top + (r.height - 40) / 2) + "px";
    refreshCinfo(false);
  }

  // ---------- 聊天页：输入框上方的翻译条 ----------
  var compEl = null, compLang, compSwitch, compHint, compOn = false, lastUse = 0;
  function ensureCompose() {
    if (compEl && compEl.isConnected) return;
    compEl = el("div", "wsh-compose");
    compEl.addEventListener("mousedown", function (e) { e.preventDefault(); lastUse = Date.now(); });
    compEl.addEventListener("touchstart", function () { lastUse = Date.now(); }, { passive: true });
    var row = el("div", "wsh-comp-row");
    compLang = btn("wsh-comp-lang", "", sheetLang);
    curChip = btn("wsh-cb wsh-cb-cur", "", function () { sheetCur(false); });
    stageChip = btn("wsh-cb wsh-cb-stage", "", openStage);
    var tools = el("span", "wsh-comp-tools");
    [["pics", "款式", "k", sheetCatalog], ["bolt", "快捷回复", "q", function () { sheetQuick(false); }], ["lines", "总结", "s", sheetSummary], ["bubble", "AI话术", "r", openTip], ["fx", "汇率", "f", function () { sheetFx(); }], ["doc", "单证", "d", openDocs]].filter(function (t) { return t[2] === "k" ? DESK && !!N.catalog : DESK || t[2] === "q"; }).filter(function (t) { return t[2] !== "r" || DESK; }).forEach(function (t) {
      var b = btn("wsh-comp-tool " + t[2], "", t[3]);
      b.append(icon(t[0], 18), el("span", "", t[1]));
      b.title = t[1];
      tools.appendChild(b);
    });
    var auto = el("span", "wsh-comp-auto");
    compSwitch = switchBtn(settings().enterTranslate !== false, function (v) {
      A().setSetting("enterTranslate", v);
      toast(v ? "发送时自动翻译：开" : "发送时自动翻译：关，按原文发");
    });
    compSwitch.setAttribute("aria-label", "发送自动翻译");
    auto.append(el("span", "", "自动翻译"), compSwitch);
    row.append(compLang, curChip, stageChip, tools, auto);
    compHint = el("div", "wsh-comp-hint");
    compEl.append(compHint, row); // 放进聊天里（见 composeBar）
  }
  // 手机版：输入框上面一排小按钮，左右可以滑。一直在，不用等打字才出来
  function ensurePhoneBar() {
    if (compEl && compEl.isConnected) return;
    compEl = el("div", "wsh-compose wsh-quick");
    compEl.addEventListener("mousedown", function (e) { e.preventDefault(); });
    var row = el("div", "wsh-q-row");
    compLang = btn("wsh-q wsh-q-lang", "", sheetLang);
    var make = function (cls, ic, text, fn) { var b = btn("wsh-q " + cls, "", fn); b.append(icon(ic, 16), el("span", "", text)); return b; };
    aiTool = make("wsh-q-ai", "bubble", "AI话术", openTip);
    sumTool = make("", "lines", "总结", sheetSummary);
    curTool = make("", "coin", S.quoteCur, function () { sheetCur(false); });
    custTool = make("wsh-q-cust", "tag", "跟进", openStage);
    row.append(compLang, aiTool, sumTool, make("", "bolt", "快捷回复", function () { sheetQuick(false); }), curTool, custTool);
    compHint = el("div", "wsh-comp-hint");
    compEl.append(compHint, row);
    layerOf().appendChild(compEl);
  }
  // 手机：放进 WhatsApp 的界面那一层，这样它的菜单会盖在我们的按钮上面，不会反过来
  function layerOf() { return document.querySelector("#app .app-wrapper-web") || document.body; }
  var aiTool = null, sumTool = null, footWatch = null, footSeen = null;
  var aboveSeen = null, aboveKids = null, aboveSize = null;
  function watchAbove(k) {
    aboveSeen = k;
    if (aboveKids) { aboveKids.disconnect(); aboveSize.disconnect(); }
    aboveSize = new ResizeObserver(placeBar);
    aboveKids = new MutationObserver(function () {
      aboveSize.disconnect();
      if (k.firstElementChild) aboveSize.observe(k.firstElementChild);
      placeBar();
    });
    aboveKids.observe(k, { childList: true, subtree: true });
  }
  function placeBar() {
    if (!compEl || compEl.hidden || !footSeen || !footSeen.isConnected) return;
    html.style.setProperty("--wsh-comp", compEl.offsetHeight + "px");
    // WhatsApp 自己浮在输入框上面的东西。正在回复的那句、网址预览是贴着输入框的：我们这排按钮放到它上面；
    // 新客户的“拉黑 / 关闭”这种卡片：卡片往上让，别被这排按钮压住
    var up = 0;
    Array.prototype.forEach.call(footSeen.children, function (k) {
      if (k.dataset.watAbove == null) k.dataset.watAbove = getComputedStyle(k).position === "absolute" && !k.offsetHeight ? "1" : "";
      if (k.dataset.watAbove !== "1") return;
      if (aboveSeen !== k) watchAbove(k);
      var pp = k.querySelector('[data-testid="popup_panel"]');
      if (pp) up = Math.round(pp.getBoundingClientRect().height);
      var v = pp ? "2" : "1";
      if (k.dataset.watSide !== v) k.dataset.watSide = v;
    });
    compEl.style.bottom = Math.round(window.innerHeight - footSeen.getBoundingClientRect().top) + up + "px";
  }
  function phoneCompose(box, footer) {
    if (!box || !footer || popupOpen()) {
      if (compEl) compEl.hidden = true;
      html.classList.toggle("wsh-composing", !!(box && footer)); // 弹窗盖着时位置留着，聊天内容不跳
      return;
    }
    ensurePhoneBar();
    compEl.hidden = false;
    paintBars();
    html.classList.toggle("wsh-composing", true);
    // 输入框变高、键盘弹出来时马上跟着走
    if (footSeen !== footer) {
      footSeen = footer;
      if (footWatch) footWatch.disconnect();
      footWatch = new ResizeObserver(placeBar);
      footWatch.observe(footer);
      compEl.querySelector(".wsh-q-row").scrollLeft = 0;
    }
    placeBar();
  }
  if (!DESK) window.addEventListener("resize", function () { requestAnimationFrame(placeBar); });
  function paintCompose() {
    if (!compEl) return;
    var from = !cinfo.lang ? "译成" : cinfo.remembered ? "译成，已记住" : "译成，自动";
    var to = cinfo.lang ? short(cinfo.lang) : "选语言";
    if (!DESK) {
      var send = settings().enterTranslate !== false, say = !send ? "发原文" : cinfo.lang ? "译成" + short(cinfo.lang) : "选语言";
      if (compLang.dataset.v !== say) {
        compLang.dataset.v = say;
        compLang.textContent = "";
        compLang.append(icon("globe", 16), el("span", "", say), icon("down", 12));
        compLang.classList.toggle("off", !send);
      }
      aiTool.hidden = sumTool.hidden = !!cinfo.isGroup;
    } else if (compLang.dataset.v !== from + to) {
      compLang.dataset.v = from + to;
      compLang.textContent = "";
      compLang.append(el("small", "", from), el("b", "", to), icon("down", 12));
    }
    var a = A();
    if (a && DESK) {
      var on = a.getSettings().enterTranslate !== false;
      compSwitch.classList.toggle("on", on);
      compSwitch.setAttribute("aria-checked", String(on));
    }
    var box = a && a.getInput(), text = box ? box.innerText || "" : "";
    var found = S.priceConvert && !cinfo.isGroup ? findPrices(text) : [];
    var cur = curFor(cinfo.key), t = "";
    if (found.length && cur !== "CNY") {
      if (perCny(cur)) t = found.slice(0, 3).map(function (p) { return p.raw + " ≈ " + priceIn(p, cur); }).join("，") + "（发送时确认换算）";
      else if (Date.now() - ratesTried > 30000) getRates().then(paintCompose);
    }
    if (compHint.textContent !== t) compHint.textContent = t;
    if (!DESK && compHint.hidden === !!t) { compHint.hidden = !t; placeBar(); }
    compHint.hidden = !t;
  }
  function composeBar(show) {
    var a = A(), box = show && a ? a.getInput() : null, footer = show ? $("#main footer") : null;
    if (DESK) return deskCompose(box, footer);
    phoneCompose(box, footer);
  }

  // ---------- 列表页：我们的名字、搜索框样式、右下角新聊天、跟进标签 ----------
  function brand() {
    var h = $('[data-wat-pane="list"] header');
    if (!h || h.querySelector("[data-wsh-brand]")) return;
    var all = h.querySelectorAll("h1, span, div");
    for (var i = 0; i < all.length; i++) {
      var e = all[i];
      if (e.childElementCount === 0 && /^WhatsApp( Business)?$/i.test((e.textContent || "").trim())) { e.setAttribute("data-wsh-brand", "1"); return; }
    }
  }
  function searchBox() {
    var side = document.getElementById("side");
    if (!side || side.querySelector("[data-wsh-search]")) return;
    var i = side.querySelector('[role="textbox"], input[type="text"], input[type="search"]');
    if (!i) return;
    var n = i;
    for (var k = 0; k < 4 && n.parentElement && n.parentElement !== side; k++, n = n.parentElement) {
      var bg = getComputedStyle(n).backgroundColor;
      if (bg && bg !== "rgba(0, 0, 0, 0)" && bg !== "transparent" && n.getBoundingClientRect().width > 200) break;
    }
    n.setAttribute("data-wsh-search", "1");
  }
  function rowTags() {
    document.querySelectorAll("#side .wat-row-meta[data-pn]").forEach(function (m) {
      var c = S.crm[m.dataset.pn], t = c ? c.stage : "";
      if (t) { if (m.dataset.stage !== t) m.dataset.stage = t; }
      else if (m.dataset.stage) m.removeAttribute("data-stage");
    });
  }

  // ---------- 电脑版：翻译条一直在聊天顶部，放在聊天里面 ----------
  var compTop = false;
  function deskCompose(box, footer) {
    if (!box || !footer) {
      if (compEl) compEl.remove();
      return;
    }
    ensureCompose();
    // 固定在聊天最上面、客户名字下面。放在 footer 前面时，现在的 WhatsApp 会把它排在顶部；要是排到了下面，就改放到顶栏后面
    var head = $("#main header");
    if (!compTop || !head || !head.parentNode.contains(footer)) {
      if (compEl.nextSibling !== footer) footer.parentNode.insertBefore(compEl, footer);
    } else if (head.nextSibling !== compEl) head.parentNode.insertBefore(compEl, head.nextSibling);
    compEl.hidden = false;
    if (!compTop && head && head.parentNode.contains(footer) && compEl.offsetHeight && compEl.getBoundingClientRect().top > head.getBoundingClientRect().bottom + 40) {
      compTop = true;
      head.parentNode.insertBefore(compEl, head.nextSibling);
    }
    refreshCinfo(false);
    paintBars();
  }

  // ---------- 电脑版：右边的工具栏和侧面板 ----------
  var RAIL = [["cust", "客户", "people"], ["work", "工作台", "work"], ["cat", "款式", "pics"], ["quick", "快捷回复", "bolt"], ["fx", "汇率", "fx"], ["doc", "单证", "doc"], null,
    ["calls", "通话", "phone"], ["tr", "翻译", "globe"], ["set", "设置", "gear"]];
  var RAIL_W = 68, PANEL_W = 400, railEl = null;
  function railClick(k) {
    if (k === "cust") return showCust(true);
    if (k === "work") { if (page === "work") go("chats"); else go("work"); }
    else if (k === "tr") { if (page === "me") go("chats"); else go("me", "tr"); }
    else if (k === "quick") sheetQuick(false);
    else if (k === "fx") sheetFx();
    else if (k === "doc") openDocs();
    else if (k === "cat") sheetCatalog();
    else if (k === "calls") { if (window.__watCallPanel && window.__watCallPanel.shut()) window.__watCallPanel.open(); else N.openCalls(); }
    else if (k === "set") N.openSettings();
  }
  function ensureRail() {
    if (railEl && railEl.isConnected) return;
    railEl = el("nav", "wsh-rail");
    railEl.appendChild(el("span", "wsh-logo"));
    RAIL.forEach(function (t) {
      if (!t) return railEl.appendChild(el("span", "wsh-rail-gap"));
      var b = btn("wsh-rail-b", "", function () { railClick(t[0]); });
      b.dataset.p = t[0];
      b.append(icon(t[2], 22), el("span", "", t[1]), el("i", "wsh-badge"));
      railEl.appendChild(b);
    });
    if (NET) railEl.append(el("span", "wsh-rail-end"), netLine(true));
    document.body.appendChild(railEl);
    syncRail();
  }
  function syncRail() {
    if (!railEl) return;
    var cur = page === "work" ? "work" : page === "me" ? "tr" : "";
    Array.prototype.forEach.call(railEl.querySelectorAll(".wsh-rail-b"), function (b) {
      b.classList.toggle("on", b.dataset.p === cur);
      var i = b.querySelector(".wsh-badge"), n = b.dataset.p === "work" ? dueCount() : 0, t = n > 99 ? "99+" : n ? String(n) : "";
      if (i.textContent !== t) i.textContent = t;
    });
  }
  // ---------- 静态 IP / 网络：一个小圆点，掉线时弹出来说明原因 ----------
  var NET = DESK && N.net && N.net.on ? N.net : null;
  var netSt = null, netEls = [], netBar = null, netHide = "";
  function netText(s) {
    if (!s || s.level === "wait") return "正在检查网络";
    return s.title + (s.ms ? "，" + (s.ms / 1000).toFixed(1) + " 秒" : "");
  }
  function netLine(small) {
    if (!NET) return el("span", "wsh-net-none");
    var b = btn("wsh-net" + (small ? " small" : ""), "", sheetNet);
    b.append(el("i"), el("span"));
    netEls = netEls.filter(function (x) { return x.isConnected; }).concat([b]);
    drawNet();
    return b;
  }
  function drawNet() {
    var s = netSt, lv = s ? s.level : "wait";
    netEls.forEach(function (b) {
      b.dataset.lv = lv;
      b.hidden = lv === "off";
      var t = b.classList.contains("small") ? { ok: "网络", slow: "很慢", bad: "掉线" }[lv] || "网络" : netText(s);
      if (b.lastChild.textContent !== t) b.lastChild.textContent = t;
      b.title = netText(s);
      b.setAttribute("aria-label", netText(s));
    });
    var show = !!s && lv === "bad" && netHide !== s.title;
    if (lv !== "bad") netHide = "";
    if (!show) { if (netBar) { netBar.remove(); netBar = null; } return; }
    if (!netBar) {
      netBar = el("div", "wsh-netbar");
      netBar.setAttribute("role", "alert");
      var m = el("div");
      m.append(el("b"), el("span"));
      netBar.append(m, btn("wsh-net-again", "再测一次", function (e) { testNet(e.currentTarget || netBar.querySelector(".wsh-net-again")); }), btn("wsh-net-x", "知道了", function () { netHide = netSt.title; drawNet(); }));
      document.body.appendChild(netBar);
    }
    netBar.querySelector("b").textContent = s.title + (bootEl && bootPhase() === "qr" ? "，先别扫码" : ""); // 网断着时，屏幕上的码扫了也没用
    netBar.querySelector("span").textContent = s.detail;
  }
  function testNet(b, done) {
    if (b) { b.disabled = true; b.textContent = "正在测…"; }
    NET.test().then(function (s) {
      if (s) netSt = s;
      if (b) { b.disabled = false; b.textContent = "再测一次"; }
      drawNet();
      if (done) done(); else toast(netText(netSt), netSt.level === "bad");
    }, function () { if (b) { b.disabled = false; b.textContent = "再测一次"; } });
  }
  function sheetNet() {
    var s = openSheet({ title: "网络检查" }), card = el("div", "wsh-card wsh-net-card"), again = btn("wsh-primary", "再测一次", function () { testNet(again, draw); });
    function draw() {
      var x = netSt || { level: "wait" };
      card.dataset.lv = x.level;
      card.textContent = "";
      var m = el("div");
      m.append(el("b", "", netText(x)), el("span", "", x.detail || (x.level === "ok" ? "打开 WhatsApp 要的时间，4 秒以内都算正常。" : "")));
      card.append(el("i"), m);
    }
    draw();
    var box = el("div", "wsh-boot-list"), all = BOOT ? btn("wsh-ghost", "查原因（同步不了、图片打不开）", function () { runDoctor(all, box); }) : el("span");
    box.hidden = true;
    s.body.append(card, again, all, box, btn("wsh-row wsh-link", "静态 IP 设置", function () { N.openSettings(); }), note("每分钟自动检查一次。掉线或者一直很慢时会提醒你。"));
  }
  if (NET) {
    NET.on(function (s) {
      if (netSt && netSt.level === "bad" && (s.level === "ok" || s.level === "slow")) window.postMessage({ __wat: "net-back" }, "*");
      if (s.level === "slow" && (!netSt || netSt.level !== "slow")) toast(s.title + "。" + s.detail, true); // 变慢只提示一次
      netSt = s;
      drawNet();
    });
    NET.get().then(function (s) { if (s && !netSt) { netSt = s; drawNet(); } }, function () {});
  }
  // 给工具栏和侧面板让出位置：网页整体变窄。窗口太窄时侧面板改成浮在上面
  function layoutDesk() {
    var app = document.getElementById("app") || document.getElementById("side") || document.querySelector('body > div[id^="mount"]');
    while (app && app.parentElement && app.parentElement !== document.body) app = app.parentElement;
    if (app && app.parentElement === document.body && !app.hasAttribute("data-wsh-root")) app.setAttribute("data-wsh-root", "1");
    var open = !!pageEl, push = open && window.innerWidth - RAIL_W - PANEL_W >= 760;
    // 客户资料：一直开着；窗口太窄、或者打开了工作台和翻译设置时让位
    var cust = !open && S.custOpen && !!document.getElementById("side") && window.innerWidth - CUST_W >= 780;
    html.classList.toggle("wsh-cust-on", cust);
    if (cust) paintCust();
    var side = (cust ? CUST_W : RAIL_W + (push ? PANEL_W : 0)) + "px";
    if (html.style.getPropertyValue("--wsh-side") !== side) html.style.setProperty("--wsh-side", side);
    html.classList.toggle("wsh-panel-over", open && !push);
  }
  // ---------- 电脑版：右边一直显示的客户资料 ----------
  var CUST_W = 312, custEl = null, custTop = null, custSum = null, custTip = null, custFoot = null, custSig = "", sumSig = "";
  function showCust(on) {
    save("custOpen", on);
    if (on && page !== "chats") go("chats");
    layoutDesk();
    if (on && !html.classList.contains("wsh-cust-on")) toast("窗口太窄，放大一点就能看到客户资料");
  }
  function ensureCust() {
    if (custEl && custEl.isConnected) return;
    custEl = el("aside", "wsh-cust");
    custEl.setAttribute("aria-label", "客户资料");
    ["keydown", "keypress", "keyup", "paste"].forEach(function (ev) { custEl.addEventListener(ev, function (e) { e.stopPropagation(); }); });
    custTop = el("div", "wsh-cu");
    custSum = el("div", "wsh-cu wsh-cu-sum");
    var acts = el("div", "wsh-cu wsh-cu-acts");
    [["tag", "写跟进，设提醒", openStage]].forEach(function (x) {
      var b = btn("wsh-cu-act", "", x[2]);
      b.append(icon(x[0], 19), el("span", "", x[1]));
      acts.appendChild(b);
    });
    custTip = el("div", "wsh-cu wsh-cu-tip");
    custFoot = el("div", "wsh-cu-foot");
    [["work", "工作台"], ["calls", "通话"], ["tr", "翻译"], ["set", "设置"]].forEach(function (x) {
      var b = btn("", x[1], function () { railClick(x[0]); });
      if (x[0] === "work") b.appendChild(el("i", "wsh-badge"));
      custFoot.appendChild(b);
    });
    custFoot.appendChild(btn("", "收起", function () { showCust(false); }));
    custEl.append(custTop, custTip, custSum, acts, netLine(false), custFoot);
    document.body.appendChild(custEl);
    custSig = sumSig = "";
  }
  function paintCust() {
    ensureCust();
    if (tip.key && tip.key !== cinfo.key) closeTip(); // 换了客户，上一个客户的建议就收起来
    var due = dueCount(), bd = custFoot.querySelector(".wsh-badge"), bt = due > 99 ? "99+" : due ? String(due) : "";
    if (bd.textContent !== bt) bd.textContent = bt;
    var open = !!document.getElementById("main") && !!cinfo.key, k = crmKey(cinfo), c = S.crm[k];
    var t = cinfo.pn ? watLocalTime(watTzCode(cinfo.pn)) : null;
    var zh = S.namesZh && window.__watNameZh && cinfo.title ? window.__watNameZh(cinfo.title) : "";
    var sig = JSON.stringify([open, cinfo.isGroup, k, cinfo.title, zh, t && t.country + t.time, c && c.stage, c && c.next, today()]);
    if (sig !== custSig) {
      custSig = sig;
      custTop.textContent = "";
      if (!open || cinfo.isGroup) custTop.append(el("b", "wsh-cu-n", open ? cinfo.title || "群聊" : "还没打开客户"), el("div", "wsh-cu-s", open ? "群聊没有客户资料" : "在左边点一个客户"));
      else {
        custTop.append(el("b", "wsh-cu-n", zh || cinfo.title || "+" + cinfo.pn),
          el("div", "wsh-cu-s", [zh ? cinfo.title : "", t ? t.country + "，当地 " + t.time + (t.night ? "，深夜" : "") : ""].filter(Boolean).join("，")));
        var line = el("div", "wsh-cu-st"), at = c ? STAGES.indexOf(c.stage) : -1;
        STAGES.slice(1, 5).forEach(function (x, i) {
          var b = btn((c && c.stage === x ? "on " : "") + (at < 5 && i + 1 <= at ? "done" : ""), x, function () {
            putCrm(k, { name: cinfo.title, pn: cinfo.pn, chat: cinfo.chat, stage: x });
            paintBars();
            paintCust();
          });
          b.setAttribute("aria-pressed", String(!!(c && c.stage === x)));
          line.appendChild(b);
        });
        custTop.appendChild(line);
        if (c && c.next) custTop.appendChild(el("div", "wsh-cu-next" + (c.next <= today() ? " due" : ""), "下次联系：" + dueText(c.next)));
      }
    }
    var rec = open && !cinfo.isGroup ? S.chatSums[cinfo.key] : null;
    if (rec) askFresh(rec);
    var news = rec && fresh.key === cinfo.key ? fresh.n : 0;
    var sg = JSON.stringify([open, cinfo.isGroup, cinfo.key, rec && rec.at, news]);
    if (sg === sumSig) return;
    sumSig = sg;
    custSum.textContent = "";
    custSum.hidden = !open || cinfo.isGroup;
    custSum.classList.toggle("full", !!rec);
    var h = el("div", "wsh-cu-h");
    h.append(cuTabs(false));
    custSum.appendChild(h);
    if (!rec) return custSum.append(el("div", "wsh-cu-s", "不用翻聊天，看谈到哪了。"), btn("wsh-cu-go", "总结一下", sheetSummary));
    // 总结全部往下排，一直排到最底；太长就在里面往下滚
    var x = rec.sum, box = el("div", "wsh-cu-all");
    if (x.next) {
      var nx = el("div", "wsh-cu-nx");
      nx.append(el("span", "", "现在该做"), el("b", "", x.next));
      box.appendChild(nx);
    }
    if (news) box.appendChild(btn("wsh-cu-go", "有 " + (news >= 200 ? "很多" : news) + " 条新消息，更新总结", sheetSummary));
    SUM_ROWS.forEach(function (r) {
      if (r[0] === "next" || !x[r[0]]) return;
      var d = el("div", "wsh-cu-row");
      d.append(el("span", "wsh-cu-s", r[1]), el("b", "", x[r[0]]));
      box.appendChild(d);
    });
    box.appendChild(btn("wsh-cu-more", "存到跟进、复制、重新总结", sheetSummary));
    custSum.appendChild(box);
  }
  // 聊天背景：WhatsApp 的米色花纹换成自己选的背景（按大小和有没有底图找，不靠它的类名）。深色模式不动
  function hasPic(e, pseudo) { var c = getComputedStyle(e, pseudo); return /url\(/.test(c.backgroundImage + " " + (c.maskImage || "")) && (!pseudo || c.content !== "none"); }
  function plainWall() {
    var main = document.getElementById("main");
    if (!main) return;
    var R = main.getBoundingClientRect();
    function check(e) {
      var v = (hasPic(e) ? "s" : "") + (hasPic(e, "::before") ? "b" : "") + (hasPic(e, "::after") ? "a" : "");
      var had = e.getAttribute("data-wsh-wall") || "", add = v.split("").filter(function (x) { return had.indexOf(x) < 0; }).join("");
      if (add) e.setAttribute("data-wsh-wall", had + add);
    }
    if (!main.hasAttribute("data-wsh-plain")) check(main); // 换好以后，上面的图是我们自己的
    if (main.parentElement) check(main.parentElement);
    (function walk(n, deep) {
      Array.prototype.forEach.call(n.children, function (e) {
        if (/^(HEADER|FOOTER)$/.test(e.tagName) || e.classList.contains("wsh-compose") || e.closest('[data-testid="msg-container"]')) return;
        var r = e.getBoundingClientRect();
        if (r.width < R.width * 0.8 || r.height < R.height * 0.4) return;
        check(e);
        // 整层的底色会盖住我们换的背景
        if (!/c/.test(e.getAttribute("data-wsh-wall") || "") && !/^(transparent|rgba\(.*, 0\))$/.test(getComputedStyle(e).backgroundColor)) e.setAttribute("data-wsh-wall", (e.getAttribute("data-wsh-wall") || "") + "c");
        // 只画花纹、不放内容的整层图
        if (/^(CANVAS|IMG|svg)$/.test(e.tagName)) e.setAttribute("data-wsh-wall", "x");
        else if (deep) walk(e, deep - 1);
      });
    })(main, 8);
    main.setAttribute("data-wsh-plain", "1");
  }
  // WhatsApp 自己的填写页（新联系人、编辑资料…）：找到输入框、大按钮、确定按钮，打上记号，样子在 desk.css 里
  function lines(c) { return parseFloat(c.borderBottomWidth) > 0 && c.borderBottomStyle !== "none" && !(parseFloat(c.borderTopWidth) > 0); }
  function prettyForms() {
    var main = document.getElementById("main"), side = document.getElementById("pane-side");
    var roots = new Set();
    document.querySelectorAll('#app input:not([type="checkbox"]):not([type="radio"]):not([type="file"])').forEach(function (i) {
      if (ours(i) || (main && main.contains(i)) || !i.getBoundingClientRect().width) return;
      // 往上找到装着这一页的那一栏：占满高度、又没有把聊天或列表包进去
      for (var n = i.parentElement, best = null; n && n !== document.body && !(main && n.contains(main)) && !(side && n.contains(side)); n = n.parentElement) {
        var r = n.getBoundingClientRect();
        if (r.height > window.innerHeight * 0.8 && r.width >= 260 && r.width < 700) best = n;
      }
      if (best) roots.add(best);
    });
    document.querySelectorAll("[data-wsh-form]").forEach(function (x) { if (!roots.has(x)) x.removeAttribute("data-wsh-form"); });
    roots.forEach(function (root) {
      if (!root.hasAttribute("data-wsh-form")) root.setAttribute("data-wsh-form", "1");
      var W = root.getBoundingClientRect().width;
      root.querySelectorAll('input:not([type="checkbox"]):not([type="radio"]), button, [role="button"], [role="combobox"]').forEach(function (e) {
        if (e.dataset.wshSeen || ours(e)) return;
        var r = e.getBoundingClientRect();
        if (!r.width) return;
        e.dataset.wshSeen = "1";
        // 底下带一条线的那一层就是输入框
        for (var n = e, k = 0; n && n !== root && k < 6; n = n.parentElement, k++) {
          var h = n.getBoundingClientRect().height;
          if (h > 90) break;
          if (n.hasAttribute("data-wsh-field")) break;
          if (h >= 22 && (lines(getComputedStyle(n)) || lines(getComputedStyle(n, "::after")) || lines(getComputedStyle(n, "::before")))) { n.setAttribute("data-wsh-field", "1"); break; }
        }
        if (e.tagName === "INPUT") return;
        var c = getComputedStyle(e), round = parseFloat(c.borderTopLeftRadius) >= 16 || /%/.test(c.borderTopLeftRadius);
        var rgb = (c.backgroundColor.match(/[\d.]+/g) || []).map(Number), solid = rgb.length === 3 || rgb[3] > 0.9;
        if (round && r.width > W * 0.5 && r.height >= 36 && r.height < 70) e.setAttribute("data-wsh-pill", "1");
        else if (round && solid && r.width >= 44 && r.width < 90 && Math.abs(r.width - r.height) < 6 && rgb[0] + rgb[1] + rgb[2] < 400) e.setAttribute("data-wsh-ok", "1");
      });
    });
  }
  // 聊天列表：名字后面显示国家和当地时间，跟进中的客户带阶段标签
  var rowsAsked = 0;
  function normName(x) { return String(x || "").replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069\u00a0]/g, " ").replace(/\s+/g, " ").trim().toLowerCase(); }
  function deskRows() {
    if (Date.now() - rowsAsked > (chatList.length ? 30000 : 4000)) {
      rowsAsked = Date.now();
      window.postMessage({ __wat: "chats-req", reqId: rowsAsked }, "*");
    }
    var pane = document.getElementById("pane-side");
    if (!pane) return;
    var byName = {};
    chatList.forEach(function (c) { byName[normName(c.title)] = c.pn; });
    var seen = new Set();
    Array.prototype.forEach.call(pane.querySelectorAll('[role="row"], [role="listitem"]'), function (row) {
      if (seen.has(row)) return;
      seen.add(row);
      var s = row.querySelector("span[title]") || row.querySelector('span[dir="auto"]');
      var holder = s && s.parentElement;
      if (!holder) return;
      var name = s.getAttribute("title") || s.textContent;
      putNameZh(holder, s, name, S.namesZh && window.__watNameZh ? window.__watNameZh(name) : "");
      var pn = byName[normName(name)];
      var cc = pn ? watTzCode(pn) : "", t = cc ? watLocalTime(cc) : null;
      if (!holder.classList.contains("wat-row-name")) holder.classList.add("wat-row-name");
      var meta = holder.querySelector(":scope > .wat-row-meta");
      if (!t) { if (meta) meta.remove(); return; }
      if (!meta) { meta = el("span", "wat-row-meta"); holder.appendChild(meta); }
      var text = t.country + " " + t.time;
      if (meta.dataset.pn !== pn) meta.dataset.pn = pn;
      if (meta.textContent !== text) meta.textContent = text;
      meta.classList.toggle("wat-night", !!t.night);
    });
  }
  // 中文名紧跟在原名后面；原名不动，搜索和点开聊天都靠它
  function putNameZh(holder, s, name, zh) {
    var z = holder.querySelector(":scope > .wat-row-zh");
    if (!zh) { if (z) z.remove(); return; }
    if (!z) z = el("span", "wat-row-zh");
    if (s.nextSibling !== z) s.after(z);
    if (z.textContent !== zh) z.textContent = zh;
    z._for = s;
    z._name = name;
  }
  // 列表滚动时同一行可能换成别的客户：名字对不上马上拿掉，别张冠李戴
  function checkNameZh() {
    document.querySelectorAll("#pane-side .wat-row-zh").forEach(function (z) {
      var s = z._for;
      if (!s || s.parentElement !== z.parentElement || (s.getAttribute("title") || s.textContent) !== z._name) z.remove();
    });
  }
  // WhatsApp 按整个窗口的宽度摆右键菜单，靠右时会伸进客户资料下面，字被挡住：把它挪回聊天区里
  function fitMenus() {
    var R = Math.round(window.innerWidth - (parseFloat(html.style.getPropertyValue("--wsh-side")) || RAIL_W)), H = window.innerHeight, pts = [], i;
    for (i = 6; i < H; i += 16) pts.push([R - 3, i]);
    for (i = 6; i < R; i += 40) pts.push([i, H - 3]);
    pts.forEach(function (p) {
      var pop = null;
      for (var n = document.elementFromPoint(p[0], p[1]); n && n !== document.body && n !== html; n = n.parentElement) {
        if (n.id === "main" || n.id === "side" || n.id === "app" || /(^|\s)(wsh|wat)-/.test(String(n.className))) break;
        var c = getComputedStyle(n), r = n.getBoundingClientRect();
        if (pop && c.overflowX !== "visible") pop = null; // 在能滚动的框里，本来就会超出
        if (/fixed|absolute/.test(c.position) && r.width > 60 && r.width < 620 && r.height < H && (r.right > R + 1 || r.bottom > H + 1)) pop = n;
      }
      if (!pop || (pop.closest("#main") && !pop.querySelector('[role="menu"], [role="menuitem"], [role="button"], button, li'))) return;
      var b = pop.getBoundingClientRect(), old = (pop.style.translate || "0px 0px").split(" ").map(parseFloat);
      var dx = Math.min(0, Math.max(R - 8 - b.right, 8 - b.left)), dy = Math.min(0, Math.max(H - 8 - b.bottom, 8 - b.top));
      if (dx || dy) pop.style.translate = ((old[0] || 0) + dx) + "px " + ((old[1] || 0) + dy) + "px";
      if (!dy) return;
      // 菜单往上挪以后，会碰到它上面那排表情：表情跟着一起往上
      for (var k = 8; k < b.width; k += 24) {
        var e = document.elementFromPoint(b.left + dx + k, b.top + dy - dy / 2);
        while (e && e !== document.body && !/fixed|absolute/.test(getComputedStyle(e).position)) e = e.parentElement;
        if (!e || e === document.body || e === pop || e.contains(pop) || pop.contains(e) || e.closest("#main, #side") || e.offsetWidth > 620 || e.offsetHeight > 90) continue;
        var t = (e.style.translate || "0px 0px").split(" ").map(parseFloat);
        e.style.translate = (t[0] || 0) + "px " + ((t[1] || 0) + Math.max(dy, 8 - e.getBoundingClientRect().top)) + "px";
        break;
      }
    });
  }
  function deskTick() {
    if (!document.body) return;
    ensureRail();
    layoutDesk();
    composeBar(!!document.getElementById("main"));
    checkNameZh();
    placeChip();
    prettyForms();
    if (!S.colorMoved && storeReady && A()) { // 译文原来默认是蓝字，现在大字深色更清楚；自己选过别的颜色的不动
      if (A().getSettings().transColor === "#1a73e8") A().setSetting("transColor", "");
      save("colorMoved", true);
    }
    if (ticks++ % 4 === 0) { deskRows(); rowTags(); syncRail(); plainWall(); }
  }
  if (DESK) {
    // Esc 先关我们的弹窗和侧面板，别让网页把聊天关掉
    window.addEventListener("keydown", function (e) {
      if (e.key !== "Escape") return;
      if (sheets.length) sheets[sheets.length - 1].close();
      else if (pageEl && pageEl.contains(e.target)) go("chats");
      else return;
      e.preventDefault();
      e.stopImmediatePropagation();
    }, true);
    window.addEventListener("resize", function () { if (document.body) layoutDesk(); });
    // 双击我们的按钮只算一下：不然第一下打开的窗口，第二下点在窗口外面又关掉了，看着像没反应；开关也会开了又关
    var lastHit = { t: -1e9, x: 0, y: 0 };
    window.addEventListener("click", function (e) {
      if (!e.isTrusted || !e.detail) return; // 键盘按的不管
      var twice = e.timeStamp - lastHit.t < 500 && Math.abs(e.clientX - lastHit.x) < 8 && Math.abs(e.clientY - lastHit.y) < 8;
      lastHit = { t: e.timeStamp, x: e.clientX, y: e.clientY };
      var on = e.target && e.target.closest ? e.target : null;
      if (!twice || !on || on.closest("[data-fast], input, textarea, select") || !on.closest(".wsh-compose, .wsh-cust, .wsh-rail, .wsh-page, .wsh-mask, .wsh-netbar, .wat-slot")) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    }, true);
    // 点开菜单后看几眼，有没有伸到右边被挡住。只看几次：每一帧都看会让换聊天变卡、点了没反应
    var fitTimers = [];
    ["contextmenu", "click"].forEach(function (t) {
      window.addEventListener(t, function (e) {
        fitTimers.forEach(clearTimeout);
        fitTimers = [];
        if (t === "click" && e.target && e.target.closest && e.target.closest("#pane-side, .wsh-cust, .wsh-rail, .wsh-page, .wsh-mask, .wsh-compose")) return; // 点客户换聊天，没有菜单要看
        fitTimers = [40, 140, 320, 650].map(function (ms) { return setTimeout(fitMenus, ms); });
      }, true);
    });
  }

  // ---------- WhatsApp 自己的整页（设置、个人主页、推广…）盖在聊天列表上 ----------
  function waPage() {
    var side = document.getElementById("side");
    if (!side) return null;
    var hit = document.elementFromPoint(window.innerWidth / 2, window.innerHeight * 0.45);
    if (!hit || hit === document.body || hit === document.documentElement || side.contains(hit) || hit.contains(side)) return null;
    if (hit.closest(".wsh-tabs, .wsh-page, .wsh-mask, .wsh-offline, .wat-banner, .wat-widget, .wat-sheet-mask")) return null;
    var box = hit;
    while (box.parentElement && box.parentElement !== document.body && !box.parentElement.contains(side)) box = box.parentElement;
    // 空的浮层（什么都没打开时 WhatsApp 也留着一层）不算一页
    if (!box.textContent.trim() && !box.querySelector("img, svg, canvas, video, input")) return null;
    return { hit: hit, box: box };
  }
  // 这一页自己左上角有没有「返回 / 关闭」
  function pageHasBack() {
    var list = document.querySelectorAll('[aria-label="返回"], [aria-label="关闭"], [aria-label="Back"], [aria-label="Close"], [data-icon^="back"], [data-icon="x"], [data-icon="x-refreshed"], [data-icon="x-alt"]');
    for (var i = 0; i < list.length; i++) {
      var r = list[i].getBoundingClientRect();
      if (!r.width || r.top > 130 || r.left > 90 || r.left < 0) continue;
      var h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (h && (list[i].contains(h) || h.contains(list[i]))) return true;
    }
    return false;
  }
  // 没有返回键的页（设置首页）保留底部标签，滚动区底下多留一条，最后一行不被盖住
  function roomForTabs(hit) {
    for (var n = hit; n && n !== document.body; n = n.parentElement) {
      if (!/auto|scroll/.test(getComputedStyle(n).overflowY) || n.clientHeight < window.innerHeight * 0.6) continue;
      n.setAttribute("data-wsh-room", "1");
      return;
    }
  }

  // ---------- 来电卡片 / 通话界面 ----------
  // WhatsApp 的来电卡片浮在页面最底下，会被我们的底部导航和蓝色加号压住，接听按钮露不出来 → 这时先收起我们的东西
  var CALL_WORD = /接听|接聽|拒接|挂断|掛斷|结束通话|結束通話|拒绝(来电|通话)|(accept|answer|decline|reject) (voice |video )?call|end call|hang up|leave call/i;
  var CALL_ONLY = /^(接受|拒绝|忽略|accept|answer|decline|reject|ignore)$/i;
  var CALL_ICON = '[data-icon*="call-end"], [data-icon*="end-call"], [data-icon*="accept-call"], [data-icon*="call-accept"], [data-icon*="decline"]';
  function ours(n) { var o = n.closest('[class*="wsh-"], [class*="wat-"]'); return !!o && o !== html && o !== document.body; }
  // 接听 / 挂断这类按钮在不在页面上；返回它离屏幕底部近不近
  function callButtons() {
    var list = document.querySelectorAll('button, [role="button"]'), found = null;
    var pane = document.getElementById("pane-side"), main = document.getElementById("main");
    for (var i = 0; i < list.length; i++) {
      var b = list[i], lab = (b.getAttribute("aria-label") || b.getAttribute("title") || "").trim(), txt = (b.textContent || "").trim();
      var t = lab || (txt.length <= 8 ? txt : ""); // 按钮里的长文字（比如通话记录那一行）不算
      // 「接受」「忽略」这种词聊天里也有（陌生人提示条），只认聊天和列表以外的
      var word = t.length <= 24 && (CALL_WORD.test(t) || (CALL_ONLY.test(t) && !(main && main.contains(b)) && !(pane && pane.contains(b))));
      if (!word && !b.querySelector(CALL_ICON)) continue;
      var r = b.getBoundingClientRect();
      if (r.width < 5 || r.height < 5 || ours(b)) continue;
      found = found || { low: false };
      if (r.bottom > window.innerHeight * 0.6) found.low = true;
    }
    return found;
  }
  // 按钮文字认不出来时的兜底：屏幕底部浮着一张带两个以上按钮、不属于聊天列表和聊天内容的卡片
  function isCard(n, side) {
    var W = window.innerWidth, H = window.innerHeight;
    for (var p = n; p && p !== document.body && !p.contains(side); p = p.parentElement) {
      var r = p.getBoundingClientRect();
      if (r.height > H * 0.75) return false;
      if (r.height < 90 || r.width < W * 0.6 || r.bottom < H * 0.6) continue;
      if (/^(transparent|rgba\(.*, 0\))$/.test(getComputedStyle(p).backgroundColor)) continue;
      var btns = [].filter.call(p.querySelectorAll('button, [role="button"]'), function (b) { return b.getBoundingClientRect().width > 4; });
      if (btns.length < 2) continue;
      for (var q = p; q && q !== document.body && !q.contains(side); q = q.parentElement) {
        if (/fixed|absolute/.test(getComputedStyle(q).position)) return true;
      }
    }
    return false;
  }
  function callCard(wa) {
    var side = document.getElementById("side");
    if (!side || !document.elementsFromPoint) return false;
    var W = window.innerWidth, H = window.innerHeight;
    var base = [document.getElementById("pane-side"), document.getElementById("main"), $('[data-wat-pane="rail"]'), wa && wa.box];
    var inBase = function (n) { return base.some(function (b) { return b && b.contains(n); }); };
    var pts = [[0.2, H - 24], [0.5, H - 24], [0.8, H - 24], [0.3, H - 100], [0.7, H - 100]];
    for (var i = 0; i < pts.length; i++) {
      var list = document.elementsFromPoint(W * pts[i][0], pts[i][1]);
      for (var j = 0; j < list.length; j++) {
        var n = list[j];
        if (ours(n)) continue;
        if (n === html || n === document.body || n.contains(side) || inBase(n)) break;
        if (isCard(n, side)) return true;
      }
    }
    return false;
  }
  function watchCall(loggedIn, wa) {
    var btns = loggedIn ? callButtons() : null;
    var card = loggedIn && (callCard(wa) || !!(btns && btns.low));
    html.classList.toggle("wsh-call", !!btns || card);
    html.classList.toggle("wsh-call-low", card);
  }

  // ---------- 定时对齐界面 ----------
  var maxH = window.innerHeight, lastW = window.innerWidth, ticks = 0, callTicks = 0;
  function tick() {
    if (DESK) return deskTick();
    if (!document.body) return;
    if (window.innerWidth !== lastW) { lastW = window.innerWidth; maxH = 0; }
    maxH = Math.max(maxH, window.innerHeight);
    var loggedIn = !!document.getElementById("side") && !html.classList.contains("wl-on");
    var chat = !!document.getElementById("main");
    var viewer = html.classList.contains("wat-viewer-open");
    var kb = maxH - window.innerHeight > 150;
    if (chat && page !== "chats") { page = "chats"; sub = ""; closePage(); }
    if (!pageEl) html.classList.toggle("wsh-page-open", false);
    if (!loggedIn && page !== "chats") { page = "chats"; closePage(); }
    var wa = loggedIn && !chat && !viewer && page === "chats" ? waPage() : null;
    if (wa && window.__watReflow && !wa.box.closest('[data-wat-pane="layer2"]')) window.__watReflow(wa.box);
    var showTabs = loggedIn && !chat && !viewer && !kb && !(wa && pageHasBack());
    if (wa && showTabs) roomForTabs(wa.hit);
    watchCall(loggedIn, wa);
    watchStatus();
    if (loggedIn && ++callTicks % 50 === 10 && scanCalls()) syncTabs(); // 每 15 秒记一次新的通话
    if (loggedIn) { ensureTabs(); watchModal(); }
    html.classList.toggle("wsh-tabs-on", showTabs);
    if (loggedIn) {
      brand();
      searchBox();
      if (++ticks % 4 === 0) { syncTabs(); rowTags(); }
    }
    chatBar(chat && !viewer);
    composeBar(chat && !viewer);
    bars(viewer);
  }
  // WhatsApp 的弹窗打开时，底下那条导航也一起变暗（它在最外层，不然会一直亮着，还能点）
  var modalWatch = null, modalIn = null;
  function watchModal() {
    var w = layerOf();
    if (w === document.body || w === modalIn) return;
    modalIn = w;
    if (modalWatch) modalWatch.disconnect();
    // 弹窗有两种放法：一种在最外层那几个 span 里，一种直接加在最外层
    var hosts = function () { return Array.prototype.filter.call(w.children, function (k) { return k.tagName === "SPAN" || k.getAttribute("role") === "none"; }); };
    var look = function (list) {
      if (list && list.some(function (r) { return r.target === w; })) hosts().forEach(function (k) { modalWatch.observe(k, { childList: true, subtree: true }); });
      html.classList.toggle("wsh-modal", hosts().some(function (k) { return !!k.querySelector('[role="dialog"], [role="alertdialog"], [data-animate-modal-popup]'); }));
    };
    modalWatch = new MutationObserver(look);
    modalWatch.observe(w, { childList: true });
    hosts().forEach(function (k) { modalWatch.observe(k, { childList: true, subtree: true }); });
  }
  // 手机最上面、最下面那两条的颜色跟着页面走，看着是一整页
  var barSig = "";
  function bars(viewer) {
    if (!N.barColor) return;
    var dark = viewer || document.body.classList.contains("dark"), full = sheets.length && $(".wsh-sheet.wsh-full");
    var page2 = pageEl || full, top = viewer ? "#000000" : dark ? (page2 ? "#0c1017" : "#141b26") : page2 || html.classList.contains("wl-on") ? (page2 ? "#f4f6fa" : "#e8f0fe") : "#ffffff";
    var low = viewer ? "#000000" : full ? top : $("#main") ? (dark ? "#0c111a" : getComputedStyle(html).getPropertyValue("--p-chat").trim() || "#edf1f7") : dark ? "#141b26" : "#ffffff";
    if (!/^#[0-9a-f]{6}$/i.test(low)) low = dark ? "#0c111a" : "#edf1f7";
    if (barSig === top + low + dark) return;
    barSig = top + low + dark;
    N.barColor(top, low, !!dark);
  }
  if (window.__watEvery) { window.__watEvery(300, tick, 2500); window.__watShellNow = tick; } else setInterval(tick, 300); // 手机上：滑动时不跑，界面没变化也不跑
  document.addEventListener("input", function (e) {
    if (e.target && e.target.closest && e.target.closest("#main footer")) setTimeout(tick, 30);
  }, true);

  // ---------- 和 WhatsApp 断开时提示 ----------
  var badSince = 0, offEl = null;
  function dropOffline() {
    if (offEl) { offEl.remove(); offEl = null; }
    html.classList.toggle("wsh-is-offline", false);
  }
  setInterval(function () {
    var st = "";
    try { st = String(waIn("WAWebSocketModel").Socket.state || ""); } catch (e) {}
    var bad = !!st && st !== "CONNECTED" && !!document.getElementById("side");
    if (!bad) { badSince = 0; return dropOffline(); }
    if (!badSince) badSince = Date.now();
    if (Date.now() - badSince < 15000) return;
    var head = $('[data-wat-pane="list"] header');
    if (!head || $("#main") || page !== "chats" || html.classList.contains("wat-layer-open")) return dropOffline();
    if (!offEl) {
      offEl = el("div", "wsh-offline");
      var t = el("div", "wsh-row-m");
      t.append(el("b", "", "WhatsApp 已断开"), el("span", "", "现在收不到新消息，检查一下网络或代理"));
      offEl.append(el("i"), t, btn("wsh-offline-b", "重新连接", function () { location.reload(); }));
      document.body.appendChild(offEl);
      html.classList.add("wsh-is-offline");
    }
    offEl.style.top = Math.round(head.getBoundingClientRect().bottom) + "px";
  }, 1000);

  // ---------- 刚才在后台被手机停掉过：说清楚为什么没提醒，点一下去设置 ----------
  var napEl = null;
  function dropNap() { if (napEl) napEl.remove(); napEl = null; }
  if (!DESK && N.justPaused) document.addEventListener("visibilitychange", function () {
    if (document.visibilityState !== "visible") return;
    setTimeout(function () {
      var min = document.getElementById("side") ? Number(N.justPaused()) || 0 : 0;
      if (!min || napEl) return;
      napEl = el("div", "wsh-nap");
      var t = el("div", "wsh-row-m");
      t.append(el("b", "", "刚才手机把软件停了 " + (min >= 60 ? Math.floor(min / 60) + " 小时" + (min % 60 ? " " + (min % 60) + " 分钟" : "") : min + " 分钟")), el("span", "", "这段时间收不到提醒。去设置一次，以后就不会停了"));
      var x = btn("wsh-nap-x", "", dropNap);
      x.appendChild(icon("close", 16));
      x.setAttribute("aria-label", "知道了");
      napEl.append(t, btn("wsh-nap-b", "去设置", function () { dropNap(); openPage("notify"); }), x);
      document.body.appendChild(napEl);
      setTimeout(dropNap, 20000);
    }, 1500);
  });

  // ---------- 还没进到聊天时（扫码登录、一直转圈、网页出错）也要能进设置 ----------
  // WhatsApp 的登录页会盖住整个窗口，右边的工具栏和底部标签这时都看不到，所以单独放一个浮在最上面的入口
  var bootEl = null, bootSince = 0, qrSeen = false, bootSig = "", sigAt = 0, sickAt = 0, reviving = false;
  // 手机版：在网页里直接试（和 WhatsApp 走同一条网络）。网站回什么都算通
  function quit(ms) { var c = new AbortController(); setTimeout(function () { c.abort(); }, ms); return c.signal; } // 旧手机没有 AbortSignal.timeout
  function reach(url) {
    var go = function () { return fetch(url + "?wat=" + Date.now(), { mode: "cors", credentials: "omit", cache: "no-store", signal: quit(12000) }); };
    return go().catch(go).catch(function () { return null; });
  }
  function webDoctor() {
    return Promise.all([reach("https://web.whatsapp.com/favicon.ico"), reach("https://mmg.whatsapp.net/"), navigator.storage && navigator.storage.estimate ? navigator.storage.estimate().catch(function () { return {}; }) : {}]).then(function (r) {
      var list = [], add = function (ok, a, b, tip) { list.push({ ok: ok, name: ok ? a : b, tip: ok ? "" : tip }); };
      add(!!r[0], "WhatsApp 能连上", "WhatsApp 连不上", "先看手机 VPN 开了没有，再换个节点。用了静态 IP 的话，到设置里点「测试代理」。");
      if (r[0]) {
        add(!!r[1], "聊天记录能下载", "聊天记录下载不了", "会卡在同步。VPN 换个节点，或者改成「全局模式」。");
        var d = Date.parse(r[0].headers.get("date") || ""), off = Math.round(Math.abs(Date.now() - d) / 60000);
        if (d) add(off < 3, "手机时间是准的", "手机时间差了 " + off + " 分钟", "手机设置 → 日期和时间 → 打开「自动设置」。");
      }
      var free = (r[2].quota || 0) - (r[2].usage || 0);
      if (r[2].quota) add(free > 5e8, "手机空间够", "手机空间快满了", "聊天记录存不下就同步不了，清一些东西。");
      return { ok: list.every(function (x) { return x.ok; }), list: list };
    });
  }
  function webRevive() {
    var k = "__wat_revive", a = [];
    try { a = JSON.parse(sessionStorage.getItem(k) || "[]").filter(function (t) { return Date.now() - t < 1800000; }); } catch (e) {}
    if (a.length >= 2) return Promise.resolve(false);
    a.push(Date.now());
    try { sessionStorage.setItem(k, JSON.stringify(a)); } catch (e) { return Promise.resolve(false); }
    location.reload();
    return Promise.resolve(true);
  }
  var BOOT = DESK ? (N.boot && N.boot.doctor ? N.boot : null) : N.resetLogin ? { doctor: webDoctor, revive: webRevive, reset: function () { N.resetLogin(); } } : null;
  window.__watDoctor = function (b, box) { if (BOOT) runDoctor(b, box); };
  // 是不是正在关联（第一次同步）。平时打开软件时那十几秒的加载不算
  var LK = "__wat_link";
  function linkingNow() {
    if (window.__watLinking || qrSeen) return true;
    try { return Date.now() - Number(sessionStorage.getItem(LK) || 0) < 1800000; } catch (e) { return false; }
  }
  // 现在停在哪：qr 二维码；login 用号码登录；sync 扫完码在同步、或平时打开在加载对话；load 刚打开
  function bootPhase() {
    var app = document.getElementById("app") || document.body, bar = app.querySelector("progress, [role=progressbar]");
    var qr = !!app.querySelector("[data-ref], canvas");
    if (qr) qrSeen = true;
    // 已经登录、正在加载对话的（重新打开软件时也会有这一屏）都算同步，不能当成没打开
    // 「用电话号码登录」那一页没有二维码，也没有进度条：是 login，不能当成同步去自动刷新
    var form = !!app.querySelector("input[type=text], input[type=tel]"), words = window.__watLinking || /正在(加载|載入|加載)(你|您|.{0,6}(对话|對話|聊天|消息|訊息))|正在(同步|下载|下載|整理|登录|登入)|(请勿|請勿|不要)(关闭|關閉)|loading your (chats|messages)|syncing|downloading|organi[sz]ing|logging in|don.t close/i.test(app.innerText || "");
    var p = qr ? "qr" : form ? "login" : words || (qrSeen && bar) ? "sync" : qrSeen ? "login" : "load";
    var sig = p + (bar ? "|" + (bar.value || bar.getAttribute("aria-valuenow") || "") : "") + "|" + (app.innerText || "").slice(0, 300);
    if (p === "sync" && qrSeen) try { if (!sessionStorage.getItem(LK)) sessionStorage.setItem(LK, String(Date.now())); } catch (e) {} // 中间刷新过也还认得
    if (sig !== bootSig) { bootSig = sig; sigAt = Date.now(); }
    return p;
  }
  // 卡在同步：3 分钟不动就看停在哪一步，自己处理；处理不了再告诉用户做哪一件事
  var stuck = null;
  window.addEventListener("message", function (e) {
    if (e.source !== window || !e.data || e.data.__wat !== "stuck" || !stuck) return;
    stuck.state = String(e.data.state || ""); stuck.synced = e.data.synced; stuck.err = String(e.data.err || "");
  });
  function helpSync(still) {
    if (still < 180000) { stuck = null; return; }
    if (!stuck) stuck = { at: 0, tried: false, over: false, text: "" };
    if (Date.now() - stuck.at > 15000) { stuck.at = Date.now(); window.postMessage({ __wat: "stuck-req" }, "*"); }
    if (stuck.state === undefined) return;
    var link = linkingNow(), line = stuck.state && !/^(CONNECTED|PAIRING)$/.test(stuck.state), phone = !line && stuck.synced === false && link;
    // 第一次关联时不能刷新，一刷新就白扫了（断线 WhatsApp 会自己接上）：除非已经传完、只是页面没出来，或者 10 分钟都没动。
    // 平时打开的，刷新没有损失，3 分钟不动就重开
    if (!stuck.tried && still > (link ? (stuck.synced === true ? 180000 : 600000) : stuck.state ? 180000 : 480000)) {
      stuck.tried = true;
      BOOT.revive().then(function (ok) { if (!ok && stuck) stuck.over = true; }, function () { if (stuck) stuck.over = true; });
    }
    var code = "\n（" + (stuck.state || "未知") + "，" + (stuck.synced === false ? "没传完" : stuck.synced ? "已传完" : "不清楚") + (stuck.err ? "，" + stuck.err : "") + "）";
    stuck.text = (line ? (stuck.over ? (DESK ? "电脑" : "手机") + "到 WhatsApp 的线路一直不通。VPN 换个节点（香港、新加坡等），会自动接上，不用重新扫码。" : (DESK ? "电脑" : "手机") + "到 WhatsApp 的线路断了，正在自动重连。VPN 换个节点会更快。")
      : stuck.over ? "这次登录坏了，自动重开也没用。手机 WhatsApp「已关联的设备」里退出这台" + (DESK ? "电脑，再点上面的「清空重登」扫码。" : "设备，再点「清空重登」。")
      : phone ? (DESK ? "电脑这边是好的，" : "这边是好的，") + "在等手机把聊天记录传过来。手机打开" + (DESK ? "" : "原来的") + " WhatsApp 停在那里，别切走、别锁屏。"
      : "有点久了，正在自动处理，不用管。") + code;
  }
  function drawDoctor(box, r) {
    box.textContent = "";
    r.list.forEach(function (x) {
      var li = el("div", x.ok ? "ok" : "bad"), t = el("div");
      t.append(el("b", "", x.name));
      if (x.tip) t.append(el("span", "", x.tip));
      li.append(el("i", "", x.ok ? "✓" : "✕"), t);
      box.append(li);
    });
    if (r.ok) box.append(el("p", "", "网络这边都是好的。" + (box.classList.contains("wl-doc") ? "看看号码有没有输错；还是不行，把原来的 WhatsApp 更新到最新，过几个小时再试。"
      : bootEl && bootEl.contains(box) ? "还是进不去，点「清空重登」再" + (DESK ? "扫一次码" : "关联一次") + "；手机上的 WhatsApp 也更新到最新。" : "")));
    var x = btn("wsh-boot-x", "知道了", function () { box.hidden = true; });
    box.append(x);
    box.hidden = false;
  }
  // 结果不能盖住二维码：登录页上放到左边；窗口小、左边也会碰到时，放到二维码下面或收成一句话
  function placeList(phase) {
    var box = bootEl && bootEl.querySelector(".wsh-boot-list");
    if (!box || box.hidden) return;
    var qr = phase === "qr" && document.querySelector("#app canvas, #app [data-ref], canvas");
    box.classList.toggle("left", !!qr);
    if (!qr) return;
    var a = qr.getBoundingClientRect(), b = box.getBoundingClientRect();
    if (a.width && a.left < b.right + 12 && a.right > b.left - 12 && a.top < b.bottom + 12 && a.bottom > b.top - 12) {
      var bad = box.querySelector(".bad b"), tip = box.querySelector(".bad span");
      box.hidden = true;
      toast(bad ? bad.textContent + "。" + (tip ? tip.textContent : "") : "网络都是好的，可以扫码", !!bad);
    }
  }
  function runDoctor(b, box) {
    var old = b.textContent;
    b.disabled = true; b.textContent = "正在查…";
    var end = function () { b.disabled = false; b.textContent = old; };
    BOOT.doctor().then(function (r) { end(); if (r) { drawDoctor(box, r); if (bootEl && bootEl.contains(box)) placeList(bootPhase()); } }, function () { end(); toast("没查成，再点一次", true); });
  }
  function bootBar() {
    if (!document.body) return;
    // 手机版自己画的登录页（mobile.js 的 .wl）底部已经有设置入口
    if (document.getElementById("side") || html.classList.contains("wl-on")) {
      if (bootSince && document.getElementById("side")) try { sessionStorage.removeItem(LK); } catch (e) {}
      bootSince = 0; qrSeen = false; bootSig = "";
      if (bootEl) { bootEl.remove(); bootEl = null; }
      return;
    }
    if (!bootSince) bootSince = Date.now();
    var waited = Date.now() - bootSince, phase = bootPhase(), still = Date.now() - sigAt;
    // 刚打开就一直不动、网又是好的：自动再打开一次。扫过码以后绝不自动刷新，不然会打断同步
    if (BOOT && phase === "load" && still > 90000 && !reviving && (!DESK || (netSt && netSt.level === "ok"))) {
      reviving = true;
      (DESK ? BOOT.revive() : reach("https://web.whatsapp.com/favicon.ico").then(function (ok) { return ok ? BOOT.revive() : false; })).then(function (ok) { if (ok) toast("一直没打开，正在重新打开"); }, function () {});
    }
    if (BOOT && phase === "sync") helpSync(still); else stuck = null;
    if (waited < 2000) return;
    if (!bootEl) {
      bootEl = el("div", "wsh-boot");
      var row = el("div", "wsh-boot-btns"), box = el("div", "wsh-boot-list");
      box.hidden = true;
      var set = btn("wsh-boot-set", "", function () { N.openSettings(); });
      set.append(icon("gear", 18), el("span", "", "设置"));
      row.append(set, btn("wsh-boot-re", "刷新", function () { location.reload(); }));
      if (BOOT) {
        var why = btn("wsh-boot-why", "查原因", function () { runDoctor(why, box); });
        row.append(why, btn("wsh-boot-reset", "清空重登", function () { BOOT.reset(); }));
      }
      var tip = el("p");
      bootEl.append(row, tip, box);
    }
    if (!bootEl.isConnected) document.body.appendChild(bootEl);
    var text = "";
    // 刚打开在加载时先不给这两个按钮，免得没必要就去清空
    var quiet = waited < 15000 && (phase === "load" || (phase === "sync" && !linkingNow()));
    bootEl.querySelectorAll(".wsh-boot-why, .wsh-boot-reset").forEach(function (b) { b.hidden = quiet; });
    bootEl.querySelector(".wsh-boot-re").hidden = phase === "sync" && linkingNow() && still < 180000; // 正在关联时误点刷新，就得重新扫码
    if (BOOT && phase === "sync" && !linkingNow()) text = stuck && stuck.text || (waited < 20000 ? "" : "正在加载聊天，消息多的时候要等一会儿。卡住了软件会自己处理。");
    else if (BOOT && phase === "sync") text = stuck && stuck.text || (DESK ? "正在同步聊天，第一次要等几分钟。手机打开 WhatsApp 别切走、别锁屏。卡住了软件会自己处理。" : "已经连上，正在同步聊天。现在回到手机原来的 WhatsApp，停在那里等 3～5 分钟，别切走、别锁屏。好了会通知你。");
    else if (BOOT && phase === "qr") text = ""; // 登录页上不放字，免得挡住二维码
    else if (BOOT && phase === "login" && html.getAttribute("data-wat-sick")) { // 该出二维码却没出，或者线路断着
      if (!sickAt) sickAt = Date.now();
      if (Date.now() - sickAt > 15000) text = html.getAttribute("data-wat-sick") === "net" ? (netBar ? "" : "网断了，现在登录不了。先看" + (DESK ? "电脑" : "手机") + "的 VPN，网通了会自动好，不用点。") : Date.now() - sickAt > 60000 ? "一直连不上 WhatsApp：VPN 换个节点（香港、新加坡等），再点「刷新」。" : "正在重新连 WhatsApp，卡住了会自动重新打开。";
    }
    else if (window.__watOldWeb) text = "手机的网页组件太旧（" + window.__watOldWeb + " 版），WhatsApp 打不开，不是网络的问题。到应用商店更新「Android System WebView」，搜不到就更新手机系统。";
    else if (waited >= 15000 && phase === "load") text = BOOT ? "一直转圈进不去？先看" + (DESK ? "电脑" : "手机") + "的 VPN 开了没有，再点「查原因」。" : "一直转圈进不去？先看" + (DESK ? "电脑" : "手机") + "的 VPN 开了没有。用了静态 IP 的话，进设置点「测试代理」，或先关掉静态 IP 试一次。";
    if (phase !== "login" || !html.getAttribute("data-wat-sick")) sickAt = 0;
    var p = bootEl.querySelector(":scope > p");
    if (p.textContent !== text) p.textContent = text;
    p.hidden = !text;
    placeList(phase);
  }
  setInterval(bootBar, 1000);

  // ---------- 单证做好了：放进当前聊天（发送前 WhatsApp 会让你预览，自己点发送） ----------
  window.__watAttach = function (name, mime, b64) {
    var folder = DESK ? "「文档」里的「WA单证」" : "「下载/WA单证」";
    if (!document.getElementById("main")) { toast("文件已存到" + folder + "。打开客户聊天后，点 ➕ → 文档就能发"); return; }
    attachFiles([new File([bytes(b64)], name, { type: mime || "application/octet-stream" })], "没能自动带上。点 ➕ → 文档，在" + folder + "里选它");
  };
  // 放进当前聊天的发送预览。只放进去，发送由用户自己点
  function attachFiles(files, failText) {
    var dt = new DataTransfer();
    files.forEach(function (f) { dt.items.add(f); });
    var target = $('#main [role="application"]') || $("#main");
    ["dragenter", "dragover", "drop"].forEach(function (type) {
      target.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt }));
    });
    function previewShown() {
      if ($('[data-testid="media-caption-input-container"], [aria-label*="添加说明"], [aria-label*="Add a caption"]')) return true;
      return Array.prototype.some.call(document.querySelectorAll('[aria-label="发送"], [aria-label="Send"]'), function (x) { return !x.closest("#main footer"); });
    }
    // 预览一出来就停；图片多要等久一点，不能急着再放一次，不然会放两份
    function wait(ms, no) {
      var end = Date.now() + ms;
      (function look() { if (previewShown()) return; if (Date.now() > end) return no(); setTimeout(look, 200); })();
    }
    wait(1500 + files.length * 500, function () {
      var box = A() && A().getInput();
      if (box) box.dispatchEvent(new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: dt }));
      wait(1500 + files.length * 500, function () { toast(failText); });
    });
  }

  // ---------- 客户当地时间（聊天顶部）：加国旗和星期 ----------
  var ISO = "1:US,7:RU,20:EG,27:ZA,30:GR,31:NL,32:BE,33:FR,34:ES,36:HU,39:IT,40:RO,41:CH,43:AT,44:GB,45:DK,46:SE,47:NO,48:PL,49:DE,51:PE,52:MX,53:CU,54:AR,55:BR,56:CL,57:CO,58:VE,60:MY,61:AU,62:ID,63:PH,64:NZ,65:SG,66:TH,81:JP,82:KR,84:VN,86:CN,90:TR,91:IN,92:PK,93:AF,94:LK,95:MM,98:IR,211:SS,212:MA,213:DZ,216:TN,218:LY,220:GM,221:SN,222:MR,223:ML,224:GN,225:CI,226:BF,227:NE,228:TG,229:BJ,230:MU,231:LR,232:SL,233:GH,234:NG,235:TD,236:CF,237:CM,238:CV,240:GQ,241:GA,242:CG,243:CD,244:AO,245:GW,248:SC,249:SD,250:RW,251:ET,252:SO,253:DJ,254:KE,255:TZ,256:UG,257:BI,258:MZ,260:ZM,261:MG,263:ZW,264:NA,265:MW,266:LS,267:BW,268:SZ,269:KM,351:PT,352:LU,353:IE,355:AL,357:CY,358:FI,359:BG,370:LT,371:LV,372:EE,373:MD,374:AM,375:BY,380:UA,381:RS,385:HR,420:CZ,421:SK,502:GT,503:SV,504:HN,505:NI,506:CR,507:PA,509:HT,591:BO,593:EC,595:PY,598:UY,673:BN,675:PG,679:FJ,852:HK,853:MO,855:KH,856:LA,880:BD,886:TW,960:MV,961:LB,962:JO,963:SY,964:IQ,965:KW,966:SA,967:YE,968:OM,970:PS,971:AE,972:IL,973:BH,974:QA,975:BT,976:MN,977:NP,992:TJ,993:TM,994:AZ,995:GE,996:KG,998:UZ";
  var FLAG = {};
  ISO.split(",").forEach(function (x) { var p = x.split(":"); FLAG[p[0]] = String.fromCodePoint(127397 + p[1].charCodeAt(0), 127397 + p[1].charCodeAt(1)); });
  window.__watFlag = function (cc) { return FLAG[cc] || ""; };
  window.__watHdrTime = function (t, cc) {
    var wd = "";
    try { wd = new Intl.DateTimeFormat("zh-CN", { timeZone: t.tz, weekday: "short" }).format(new Date()); } catch (e) {}
    return (FLAG[cc] && !DESK ? FLAG[cc] + " " : "") + t.country + (DESK ? " · " : " ") + wd + " " + t.time + (t.night ? " 深夜" : "");
  };

  // ---------- 返回键 ----------
  var prevBack = window.__watBack;
  window.__watBack = function () {
    if (!html.classList.contains("wat-viewer-open")) {
      if (sheets.length) { sheets[sheets.length - 1].close(); return "ok"; }
      if (!$(".wat-sheet-mask") && page !== "chats") { go(sub ? page : page === "work" ? "me" : "chats"); return "ok"; }
    }
    return prevBack ? prevBack() : "";
  };
  tick();
})();
