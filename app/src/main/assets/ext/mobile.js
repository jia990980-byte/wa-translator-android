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

  // ---------- 找出“聊天列表”“聊天窗口”“左侧导航”三块，做上标记 ----------
  // 按位置判断：从 #side 一路往上找，哪一层旁边“右边有一块高高的区域”，那块就是聊天窗口，左边窄条是图标栏
  function tagLayout() {
    var side = document.getElementById("side");
    if (!side) return false;
    var oldList = document.querySelector('[data-wat-pane="list"]');
    var oldChat = document.querySelector('[data-wat-pane="chat"]');
    if (oldList && oldChat && oldList.contains(side) && oldList.parentElement === oldChat.parentElement) {
      fillWidth(side, oldList);
      if (!document.querySelector('[data-wat-pane="rail"]') && !html.classList.contains("wat-chat-open")) findRail(oldList);
      var m0 = document.getElementById("main");
      if (m0 && oldChat.contains(m0)) fillWidth(m0, oldChat);
      return true;
    }
    if (html.classList.contains("wat-chat-open")) return false; // 列表被藏着时量不准，等回到列表再量
    var H = window.innerHeight || 600;
    var a = side, found = null, rail = null;
    while (a && a.parentElement && a.parentElement !== document.body) {
      var par = a.parentElement;
      var ar = a.getBoundingClientRect();
      var chat = null;
      for (var i = 0; i < par.children.length; i++) {
        var k = par.children[i];
        if (k === a || k.nodeType !== 1 || /^(SCRIPT|STYLE)$/.test(k.tagName)) continue;
        var r = k.getBoundingClientRect();
        if (r.width < 40 || r.height < H * 0.5) continue;
        if (r.left >= ar.right - 4 && !chat) chat = k;
        else if (r.right <= ar.left + 4 && r.width < 130 && !rail) rail = k;
      }
      if (chat) { found = { list: a, chat: chat, panes: par }; break; }
      a = par;
    }
    if (!found) return false;
    document.querySelectorAll("[data-wat-pane]").forEach(function (x) { x.removeAttribute("data-wat-pane"); });
    found.list.setAttribute("data-wat-pane", "list");
    found.chat.setAttribute("data-wat-pane", "chat");
    found.panes.setAttribute("data-wat-panes", "1");
    if (rail) rail.setAttribute("data-wat-pane", "rail");
    fillWidth(side, found.list);
    // 往上一路解除“最小宽度”，免得手机上要左右滑
    var up = found.panes;
    while (up && up !== document.body) { up.style.minWidth = "0"; up.style.maxWidth = "100vw"; up = up.parentElement; }
    return true;
  }
  // 左边的竖排图标栏：可能和列表同级，也可能在更外层
  function findRail(listPane) {
    var H = window.innerHeight || 600;
    var lr = listPane.getBoundingClientRect();
    var a = listPane;
    while (a && a.parentElement && a.parentElement !== document.body) {
      var kids = a.parentElement.children;
      for (var i = 0; i < kids.length; i++) {
        var k = kids[i];
        if (k === a || k.hasAttribute("data-wat-pane") || k.contains(listPane)) continue;
        var r = k.getBoundingClientRect();
        if (r.width >= 20 && r.width < 130 && r.height >= H * 0.5 && r.right <= lr.left + 4) {
          k.setAttribute("data-wat-pane", "rail");
          return k;
        }
      }
      a = a.parentElement;
    }
    return null;
  }
  // 从里层元素到这一栏之间，每一层都撑满宽度（WhatsApp 给列表定了固定宽度）
  function fillWidth(inner, pane) {
    var x = inner;
    while (x && x !== pane) {
      if (x.style.maxWidth !== "none") {
        x.style.setProperty("width", "100%", "important");
        x.style.setProperty("max-width", "none", "important");
        x.style.setProperty("min-width", "0", "important");
        x.style.setProperty("flex", "1 1 auto", "important");
      }
      x = x.parentElement;
    }
  }

  // ---------- 聊天窗口打开 / 回到列表 ----------
  var chatOpen = false, lastTitle = "";
  function setChatOpen(v) {
    chatOpen = v;
    html.classList.toggle("wat-chat-open", v);
  }
  function currentTitle() {
    var h = document.querySelector("#main header");
    if (!h) return "";
    var s = h.querySelector("span[dir='auto']") || h.querySelector("span[title]");
    return s ? (s.getAttribute("title") || s.textContent || "").trim() : "";
  }
  // 在列表里点了某个聊天 → 打开聊天窗口
  document.addEventListener("click", function (e) {
    var t = e.target;
    if (!t || !t.closest) return;
    var list = t.closest('[data-wat-pane="list"]');
    if (!list) return;
    if (t.closest('[role="listitem"], [role="row"], [role="gridcell"], [data-testid="cell-frame-container"]')) {
      setTimeout(function () { if (document.getElementById("main")) { setChatOpen(true); lastTitle = currentTitle(); } }, 120);
    }
  }, true);
  function tidyChat() {
    var panes = document.querySelector("[data-wat-panes]");
    var chatPane = document.querySelector('[data-wat-pane="chat"]');
    var m = document.getElementById("main");
    if (m && chatPane && chatPane.contains(m)) fillWidth(m, chatPane);
    // 消息两边的大边距（电脑大屏用的）改小，客户消息靠左、你的消息靠右
    if (m) {
      var rows = m.querySelectorAll('[role="row"]');
      for (var ri = 0; ri < rows.length; ri++) slimRow(rows[ri]);
      if (rows.length) {
        var up = rows[rows.length - 1].parentElement;
        while (up && up !== m) {
          if (!up.dataset.watSlimUp) {
            up.dataset.watSlimUp = "1";
            var ucs = getComputedStyle(up);
            if (parseFloat(ucs.paddingLeft) >= 20) up.style.setProperty("padding-left", "6px", "important");
            if (parseFloat(ucs.paddingRight) >= 20) up.style.setProperty("padding-right", "6px", "important");
            if (parseFloat(ucs.marginLeft) >= 20) up.style.setProperty("margin-left", "0", "important");
          }
          up = up.parentElement;
        }
      }
      // 头部的「目录」「标签」按钮在手机上太占地方
      m.querySelectorAll("header button, header [role='button']").forEach(function (b) {
        var lb = (b.getAttribute("aria-label") || b.getAttribute("title") || "") + " " + (b.querySelector("[data-icon]") ? b.querySelector("[data-icon]").getAttribute("data-icon") : "");
        var bw = b.getBoundingClientRect().width;
        var hasArrow = !!b.querySelector('[data-icon*="down"], [data-icon*="chevron"], [data-icon*="arrow"], [data-icon*="caret"]');
        if (/目录|商品|catalog|shop|store/i.test(lb)) { b.style.setProperty("display", "none", "important"); return; }
        // 标签按钮（带下拉箭头的胶囊）：保留，缩成小图标
        if ((hasArrow || bw >= 70 || /标签|label/i.test(lb)) && !b.dataset.watCompact) {
          b.dataset.watCompact = "1";
          b.style.setProperty("padding", "0 6px", "important");
          b.style.setProperty("min-width", "0", "important");
          b.style.setProperty("width", "auto", "important");
          b.querySelectorAll('[data-icon*="down"], [data-icon*="chevron"], [data-icon*="arrow"], [data-icon*="caret"]').forEach(function (a) { a.style.setProperty("display", "none", "important"); });
          var bp = b.parentElement;
          if (bp && bp !== hd) { bp.style.setProperty("min-width", "0", "important"); bp.style.setProperty("padding", "0", "important"); }
        }
      });
    }
    // 顶部：名字、头像、按钮都放进一行
    var hd = m && m.querySelector("header");
    if (hd) fitHeader(hd);
    if (panes) {
      for (var i = 0; i < panes.children.length; i++) {
        var k = panes.children[i];
        if (k.hasAttribute("data-wat-pane")) continue;
        var r = k.getBoundingClientRect();
        if (r.width > 0 && r.width <= 3) k.setAttribute("data-wat-sep", "1");
      }
    }
  }
  function fitHeader(hd) {
    var W = hd.getBoundingClientRect().width || window.innerWidth;
    hd.style.setProperty("overflow", "hidden", "important");
    hd.style.setProperty("padding-left", "8px", "important");
    hd.style.setProperty("padding-right", "4px", "important");
    // 1) 标签胶囊等宽按钮：只留图标
    hd.querySelectorAll('button, [role="button"], [tabindex]').forEach(function (b) {
      if (b.dataset.watCompact || b.querySelector("img") || b.querySelector("span[dir='auto'], span[title]") || b.querySelector("button, [role='button']") || b.querySelectorAll("svg").length > 2) return;
      var bw = b.getBoundingClientRect().width;
      if (bw < 60) return;
      b.dataset.watCompact = "1";
      b.style.setProperty("max-width", "44px", "important");
      b.style.setProperty("min-width", "0", "important");
      b.style.setProperty("padding", "0 4px", "important");
      b.style.setProperty("overflow", "hidden", "important");
      b.style.setProperty("border-width", "0", "important");
      var icons = b.querySelectorAll("svg");
      for (var i = 1; i < icons.length; i++) icons[i].style.setProperty("display", "none", "important");
    });
    // 2) 右边一排图标按钮之间别留太大空隙
    hd.querySelectorAll('button, [role="button"]').forEach(function (b) {
      if (b.dataset.watTight || b.querySelector("span[dir='auto'], span[title]")) return;
      b.dataset.watTight = "1";
      b.style.setProperty("margin-left", "0", "important");
      b.style.setProperty("margin-right", "0", "important");
      b.style.setProperty("flex-shrink", "0", "important");
      var p = b.parentElement;
      if (p && p !== hd) { p.style.setProperty("gap", "0", "important"); p.style.setProperty("margin", "0", "important"); p.style.setProperty("padding", "0", "important"); p.style.setProperty("min-width", "0", "important"); }
    });
    // 3) 名字那一块：占掉剩下的宽度，名字太长就显示省略号
    var ts = null;
    hd.querySelectorAll("span[dir='auto'], span[title]").forEach(function (sp) { if (!ts && (sp.textContent || "").trim() && !sp.closest("button, [role='button'][data-wat-compact]")) ts = sp; });
    if (!ts) return;
    var x = ts;
    while (x && x !== hd) {
      x.style.setProperty("min-width", "0", "important");
      x.style.setProperty("max-width", "none", "important");
      if (x !== ts) x.style.setProperty("overflow", "hidden", "important");
      if (x.parentElement === hd) { x.style.setProperty("flex", "1 1 auto", "important"); break; }
      x = x.parentElement;
    }
    ts.style.setProperty("white-space", "nowrap", "important");
    ts.style.setProperty("overflow", "hidden", "important");
    ts.style.setProperty("text-overflow", "ellipsis", "important");
    ts.style.setProperty("display", "block", "important");
    // 名字所在那一列别被压成 0：其它按钮固定宽度，名字列可伸缩
    var nameBox = ts.parentElement;
    for (var d = 0; d < 4 && nameBox && nameBox !== hd; d++) {
      if (nameBox.getBoundingClientRect().width < 60) nameBox.style.setProperty("flex", "1 1 auto", "important");
      nameBox = nameBox.parentElement;
    }
  }
  function slimRow(row) {
    if (row.dataset.watSlim) return;
    row.dataset.watSlim = "1";
    var stack = [[row, 0]];
    while (stack.length) {
      var it = stack.pop(), e = it[0], d = it[1];
      var cs = getComputedStyle(e);
      if (parseFloat(cs.paddingLeft) >= 20) e.style.setProperty("padding-left", "8px", "important");
      if (parseFloat(cs.paddingRight) >= 20) e.style.setProperty("padding-right", "8px", "important");
      if (parseFloat(cs.marginLeft) >= 20 && cs.marginLeft !== "auto") e.style.setProperty("margin-left", "8px", "important");
      if (parseFloat(cs.marginRight) >= 20 && cs.marginRight !== "auto") e.style.setProperty("margin-right", "8px", "important");
      if (d < 7) for (var i = 0; i < e.children.length && i < 8; i++) stack.push([e.children[i], d + 1]);
    }
  }
  // 屏幕上贯穿上下的细竖线（藏起来那几栏留下的边线）
  function tallThings() {
    var H = window.innerHeight, W = window.innerWidth, out = [];
    var all = document.body ? document.body.getElementsByTagName("*") : [];
    for (var i = 0; i < all.length; i++) {
      var e = all[i];
      if (e.closest && e.closest(".wat-sheet-mask")) continue;
      var r = e.getBoundingClientRect();
      if (r.height < H * 0.6 || r.width >= W - 4 || r.width === 0) continue;
      out.push(e);
    }
    return out;
  }
  function hideThinLines() {
    tallThings().forEach(function (e) {
      if (e.dataset.watLine) return;
      var r = e.getBoundingClientRect();
      if (r.width <= 3 && !(e.id === "main" || e.querySelector("#main"))) {
        e.dataset.watLine = "1";
        e.style.setProperty("display", "none", "important");
      } else {
        // 竖线也可能是一块透明区域的左右边框
        var cs = getComputedStyle(e);
        if ((parseFloat(cs.borderLeftWidth) > 0 || parseFloat(cs.borderRightWidth) > 0) && !e.querySelector("#main") && !e.closest("#main")) {
          e.dataset.watLine = "b";
          e.style.setProperty("border-left-width", "0", "important");
          e.style.setProperty("border-right-width", "0", "important");
        }
      }
    });
  }
  setInterval(function () { if (chatOpen) hideThinLines(); }, 2500);

  // ---------- 滑出来的抽屉（已归档、新聊天、个人资料、设置、客户资料…）铺满整屏 ----------
  function fixDrawers() {
    var root = document.querySelector("[data-wat-panes]");
    if (!root) return;
    var H = window.innerHeight, W = window.innerWidth;
    var q = [[root, 0]];
    while (q.length) {
      var it = q.shift(), e = it[0], d = it[1];
      for (var i = 0; i < e.children.length; i++) {
        var k = e.children[i];
        if (k.id === "side" || k.id === "main" || k.tagName === "SCRIPT" || k.tagName === "STYLE") continue;
        if (d + 1 <= 7) q.push([k, d + 1]);
        if (k.dataset.watDrawer) continue;
        var cs = getComputedStyle(k);
        if (cs.position !== "absolute" && cs.position !== "fixed") continue;
        var r = k.getBoundingClientRect();
        if (r.height < H * 0.6 || r.width <= 3 || r.width >= W - 2) continue;
        if (k.hasAttribute("data-wat-pane") || k.querySelector("#side") || k.querySelector("#main") || k.querySelector("[data-wat-pane]")) continue;
        k.dataset.watDrawer = "1";
      }
    }
  }
  setInterval(fixDrawers, 600);

  // ---------- 弹出菜单（标签、更多…）被屏幕边切掉时，挪回屏幕里 ----------
  function fixPopups() {
    var W = window.innerWidth;
    document.querySelectorAll('[role="menu"], [role="listbox"], [role="dialog"], [role="application"]').forEach(function (m) {
      if (m.closest(".wat-sheet-mask") || m.closest("#main footer")) return;
      var r = m.getBoundingClientRect();
      if (!r.width || r.width >= W) return;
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
  // 诊断：记下聊天窗口打开时的排版
  function snapshot() {
    var out = [];
    function line(e, pre) {
      var r = e.getBoundingClientRect(), cs = getComputedStyle(e);
      out.push(pre + e.tagName.toLowerCase() + (e.id ? "#" + e.id : "") + (e.getAttribute("data-wat-pane") ? "[" + e.getAttribute("data-wat-pane") + "]" : "") +
        " x" + Math.round(r.left) + " w" + Math.round(r.width) + " h" + Math.round(r.height) + " " + cs.display + (cs.position !== "static" ? " " + cs.position : "") +
        (cs.gridTemplateColumns && cs.gridTemplateColumns !== "none" ? " cols:" + cs.gridTemplateColumns.slice(0, 40) : "") + " kids" + e.children.length);
    }
    ["side", "main"].forEach(function (id) {
      var e = document.getElementById(id);
      out.push("== #" + id + (e ? "" : " 无"));
      var d = 0;
      while (e && e !== document.body && d < 12) {
        line(e, "");
        if (e.parentElement && e.parentElement.children.length > 1 && e.parentElement.children.length < 8) {
          for (var i = 0; i < e.parentElement.children.length; i++) {
            var k = e.parentElement.children[i];
            if (k !== e) line(k, "   ↳ ");
          }
        }
        e = e.parentElement; d++;
      }
    });
    out.push("== 高元素");
    tallThings().slice(0, 30).forEach(function (e) {
      var r = e.getBoundingClientRect(), cs = getComputedStyle(e);
      out.push(e.tagName.toLowerCase() + (e.id ? "#" + e.id : "") + "." + String(e.className || "").slice(0, 18) + " x" + Math.round(r.left) + " w" + Math.round(r.width) +
        " bl" + cs.borderLeftWidth + " br" + cs.borderRightWidth + " pl" + cs.paddingLeft + " " + cs.position + (cs.pointerEvents === "none" ? " pe-none" : "") + (e.dataset.watLine ? " 已藏" : ""));
    });
    var rw = document.querySelector('#main [role="row"]');
    if (rw) { var rr = rw.getBoundingClientRect(); out.push("row x" + Math.round(rr.left) + " w" + Math.round(rr.width)); var x = rw; for (var q = 0; q < 6 && x; q++) { x = x.firstElementChild; if (x) { var xr = x.getBoundingClientRect(), xc = getComputedStyle(x); out.push("  ↓ x" + Math.round(xr.left) + " w" + Math.round(xr.width) + " pl" + xc.paddingLeft + " ml" + xc.marginLeft); } } }
    var hdd = document.querySelector("#main header");
    if (hdd) { out.push("== 头部 w" + Math.round(hdd.getBoundingClientRect().width)); for (var hc = 0; hc < hdd.children.length; hc++) { var hk = hdd.children[hc], hr = hk.getBoundingClientRect(); out.push("  " + hc + " x" + Math.round(hr.left) + " w" + Math.round(hr.width) + " kids" + hk.children.length + " " + (hk.textContent || "").trim().slice(0, 12)); } }
    document.querySelectorAll("#main header button, #main header [role='button']").forEach(function (b) {
      var ic = b.querySelector("[data-icon]");
      var lab = (b.getAttribute("aria-label") || "") + "|" + (b.getAttribute("title") || "") + "|" + (ic ? ic.getAttribute("data-icon") : "");
      if (/call|通话|视频|video/i.test(lab)) out.push("通话按钮 " + lab + " disabled=" + (b.disabled || b.getAttribute("aria-disabled")));
    });
    out.push("能力 notif:" + typeof window.Notification + " sw:" + typeof window.SharedWorker + " coi:" + window.crossOriginIsolated + " sab:" + typeof window.SharedArrayBuffer +
      " gdm:" + !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia) + " uad:" + (navigator.userAgentData ? navigator.userAgentData.platform + "/" + navigator.userAgentData.mobile : "无") + " hook:" + !!window.__watPageHook);
    out.push("chats " + chatsN + " rail " + !!document.querySelector('[data-wat-pane="rail"]'));
    out.push("vw " + window.innerWidth + " sw " + screen.width + " doc " + document.documentElement.scrollWidth);
    return out.join("\n");
  }
  var chatSnap = "", snapAt = 0;
  // 从别的地方打开了聊天（搜索、通知等）
  setInterval(function () {
    tagLayout();
    tidyChat();
    if (chatOpen && Date.now() - snapAt > 4000) { snapAt = Date.now(); chatSnap = snapshot(); }
    var t = currentTitle();
    if (t && t !== lastTitle) { lastTitle = t; setChatOpen(true); }
    if (!document.getElementById("main") && chatOpen) setChatOpen(false);
    html.classList.toggle("wat-has-side", !!document.getElementById("side"));
  }, 700);

  // 手机返回键
  window.__watBack = function () {
    if (closeSheet()) return "ok";
    if (closeGearMenu()) return "ok";
    if (chatOpen) {
      setChatOpen(false);
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", keyCode: 27, which: 27, bubbles: true }));
      return "ok";
    }
    return "";
  };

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
    var pane = document.querySelector('[data-wat-pane="list"]') || document.getElementById("side");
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

  // ---------- 左侧图标栏：可以收起 ----------
  var railHidden = true;
  try { railHidden = localStorage.getItem("wat_rail") !== "show"; } catch (e) {}
  html.classList.toggle("wat-rail-hidden", railHidden);
  function ensureRailTab() {
    var tab = document.querySelector(".wat-rail-tab");
    var hasRail = !!document.querySelector('[data-wat-pane="rail"]');
    if (!hasRail || !document.body) { if (tab) tab.remove(); return; }
    if (!tab) {
      tab = document.createElement("button");
      tab.type = "button";
      tab.className = "wat-rail-tab";
      tab.setAttribute("aria-label", "展开/收起左侧图标栏");
      tab.onclick = function () {
        railHidden = !railHidden;
        html.classList.toggle("wat-rail-hidden", railHidden);
        try { localStorage.setItem("wat_rail", railHidden ? "hide" : "show"); } catch (e) {}
        tab.textContent = railHidden ? "›" : "‹";
      };
      document.body.appendChild(tab);
    }
    tab.textContent = railHidden ? "›" : "‹";
  }
  setInterval(ensureRailTab, 1000);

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
