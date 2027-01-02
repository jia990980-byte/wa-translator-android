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

  var every = window.__watEvery; // 省力的定时器（shim.js）：滑动时不跑，界面没变化也不跑

  // ---------- 按手机屏幕宽度排版 ----------
  // 已登录：按手机宽度排（列表/聊天分开）；
  // 未登录（登录页是电脑宽屏排版）：整页按 1024 宽排好再缩小到刚好铺满屏幕，不会超出右边
  var vpMode = "";
  var LOGIN_W = 1024;
  function setViewport() {
    try {
      var loggedIn = !!document.getElementById("side");
      // 已登录，或者正在显示 App 自己的登录界面：按手机宽度；只有退回 WhatsApp 原登录页时才整页缩放
      var mode = (loggedIn || !window.__watLoginFallback) ? "app" : "login";
      var sw = Math.min(screen.width || 400, screen.height || 800) || 400;
      var want = mode === "app"
        ? "width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover"
        : "width=" + LOGIN_W + ", initial-scale=" + (sw / LOGIN_W).toFixed(4) + ", minimum-scale=" + (sw / LOGIN_W).toFixed(4) + ", maximum-scale=2, user-scalable=yes";
      var m = document.querySelector('meta[name="viewport"]');
      if (!m) { m = document.createElement("meta"); m.name = "viewport"; (document.head || html).appendChild(m); }
      if (m.content !== want) m.content = want;   // WhatsApp 自己改回去也会再改过来
      if (mode !== vpMode) {
        html.style.setProperty("--wat-k", mode === "app" ? "1" : (LOGIN_W / sw).toFixed(3));
        html.classList.toggle("wat-login", mode === "login");
        vpMode = mode;
      }
    } catch (e) {}
  }
  setViewport();
  setInterval(setViewport, 800);

  // ---------- 登录页：底部大按钮「用手机号关联」（本机装着 WhatsApp，扫不了自己的二维码） ----------
  function findPhoneLink() {
    var own = document.querySelector('[data-testid="link_device_qr_phone_number_link"]');
    if (own) return own;
    var re = /(电话号码|手机号|phone number)/i;
    var cands = document.querySelectorAll('[role="button"], button, a, span, div');
    for (var i = 0; i < cands.length; i++) {
      var c = cands[i];
      if (c.closest(".wat-login-bar") || c.closest(".wl")) continue;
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
  // ---------- 登录页：App 自己的登录界面（手机号关联 / 扫码关联），WhatsApp 原来的电脑版登录页藏在下面照常工作 ----------
  var LOGIN = {
    tab: "phone",          // phone | qr
    step: "form",          // form | wait | code
    cc: "60", num: "", err: "", code: "", shownPhone: "", waitUntil: 0, fallback: false
  };
  try { var lc = localStorage.getItem("wat_login_cc"); if (lc) LOGIN.cc = lc; } catch (e) {}
  // 网断过，登录页会自己重新打开（page-hook.js）：填过的号码、选的方式不能丢；正在拿关联码的接着拿
  var FORM = "__wat_login_form";
  function keepForm(go, redo) { try { sessionStorage.setItem(FORM, JSON.stringify({ num: LOGIN.num, cc: LOGIN.cc, tab: LOGIN.tab, go: go ? Date.now() : 0, redo: redo ? 1 : 0, swap: LOGIN.swap ? 1 : 0 })); } catch (e) {} }
  try {
    var ff = JSON.parse(sessionStorage.getItem(FORM) || "null");
    if (ff) {
      LOGIN.num = String(ff.num || ""); LOGIN.cc = String(ff.cc || LOGIN.cc); LOGIN.tab = ff.tab === "qr" ? "qr" : "phone";
      var re = JSON.parse(sessionStorage.getItem("__wat_login_re") || "[]").pop() || 0;
      LOGIN.resume = !!LOGIN.num && LOGIN.tab === "phone" && Date.now() - ff.go < 90000 && (!!ff.redo || Date.now() - re < 30000);
      LOGIN.redone = !!ff.redo;
      LOGIN.swap = LOGIN.resume && !!ff.swap; // 给过一个码、后来作废了：新码出来时要说一声
    }
  } catch (e) {}
  function loginNet() { return html.getAttribute("data-wat-sick") || ""; } // net 网断了；wait 网通了，在等 WhatsApp 恢复
  var CCS = [["60", "马来西亚"], ["86", "中国"], ["234", "尼日利亚"], ["213", "阿尔及利亚"], ["966", "沙特"], ["971", "阿联酋"],
             ["254", "肯尼亚"], ["91", "印度"], ["65", "新加坡"], ["852", "香港"], ["1", "美国/加拿大"], ["44", "英国"]];
  var WA_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm5.3 14.1c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .3-3.4-.7-2.9-1.2-4.7-4.2-4.9-4.4-.1-.2-1.2-1.6-1.2-3s.7-2.2 1-2.5c.3-.3.6-.4.8-.4h.6c.2 0 .4 0 .6.5l.9 2.1c.1.2.1.4 0 .6l-.4.6-.4.5c-.1.1-.3.3-.1.6.2.3.7 1.2 1.6 2 1.1 1 2 1.3 2.3 1.4.3.1.4.1.6-.1l.9-1c.2-.3.4-.2.6-.1l2 .9c.3.1.5.2.5.3.1.2.1.8-.2 1.5z"/></svg>';

  // —— 读写 WhatsApp 原来的登录页 ——
  function waPhoneInput() {
    var own = document.querySelector('input[data-testid="phone-number-input"]');
    if (own && !own.closest(".wl")) return own;
    if (document.querySelector('[data-testid="link_device_qr_phone_number_link"]')) return null; // 二维码那一页也有个号码框，是「创建账户」用的，不能填错
    var ins = document.querySelectorAll('input[type="text"], input[type="tel"]');
    for (var i = 0; i < ins.length; i++) {
      var a = (ins[i].getAttribute("aria-label") || "") + " " + (ins[i].placeholder || "");
      if (/phone|电话|手机/i.test(a) && !ins[i].closest(".wl")) return ins[i];
    }
    return null;
  }
  function waButtonByText(re) {
    var bs = document.querySelectorAll('button, [role="button"]');
    for (var i = 0; i < bs.length; i++) {
      if (bs[i].closest(".wl")) continue;
      if (re.test((bs[i].textContent || "").trim())) return bs[i];
    }
    return null;
  }
  function waQrCanvas() { return document.querySelector('[data-ref] canvas, canvas[aria-label]'); }
  // 在 WhatsApp 的关联码那一页：只有「使用二维码登录」，没有号码框
  function waOnCode() { return !waPhoneInput() && !waQrCanvas() && document.querySelector('[data-testid="link_device_phone_number_qr_link"]'); }
  function waCodeText() { var app = document.getElementById("app"); return !waPhoneInput() && !waQrCanvas() && !!app && /(在(您的|你的)?手机上输入代码|在(您的|你的)?手機上輸入代碼|enter (the )?code on)/i.test((app.innerText || "").slice(0, 800)); }
  function waGoPhone() { if (waPhoneInput()) return true; var b = waOnCode() || findPhoneLink(); if (b) b.click(); return false; } // 在关联码那一页要先退回二维码页，再去填号码
  function waGoQr() { if (waQrCanvas()) return true; var b = waButtonByText(/(QR|二维码|扫码)/i); if (b) b.click(); return false; }
  // 关联码：8 个字母数字（可能被拆成一格一格）
  function waReadCode() {
    var own = document.querySelector("[data-link-code]");
    var c8 = own ? String(own.getAttribute("data-link-code") || "").replace(/[^A-Z0-9]/g, "") : "";
    if (c8.length === 8) return c8;
    var els = document.querySelectorAll("div, span");
    for (var i = 0; i < els.length; i++) {
      var e = els[i];
      if (e.closest(".wl")) continue;
      var t = (e.textContent || "").replace(/[\s\u200b-]/g, "");
      if (t.length === 8 && /^[A-Z0-9]{8}$/.test(t) && /[A-Z]/.test(t) && e.children.length >= 2) return t;
    }
    return "";
  }
  // 关联好了，正在把聊天记录传过来
  function waSyncing() {
    var app = document.getElementById("app");
    return !waQrCanvas() && !waPhoneInput() && !waReadCode() && !!app && /正在(加载|載入|加載)(你|您|.{0,6}(对话|對話|聊天|消息|訊息))|正在(同步|下载|下載|整理|登录|登入)|(请勿|請勿|不要)(关闭|關閉)|loading your (chats|messages)|syncing|downloading|organi[sz]ing|logging in|don.t close/i.test(app.innerText || "");
  }
  // 上一次没连成时，WhatsApp 会退回登录页并留一句提示
  function waLinkFailed() {
    var app = document.getElementById("app");
    return !!app && /无法关联设备|無法連結裝置|Couldn.t link device/i.test(app.innerText || "");
  }
  function waReadError() {
    // WhatsApp 弹出的提示框（比如「尝试次数太多」）
    var body = document.body ? document.body.innerText : "";
    if (/Too many attempts|尝试次数过多|尝试次数太多|次数过多/i.test(body)) return "关联次数太多，WhatsApp 暂时不让这个号码关联新设备，请过几个小时再试";
    if (!waPhoneInput()) return "";
    // 提示放在页面哪个位置会变，所以整页找：只看最里层、不长的那句
    var t = "", app = document.getElementById("app"), own = document.getElementById("link-device-phone-number-entry-screen-error");
    if (own) t = (own.textContent || "").trim();
    if (t && !/again|later|稍后|稍後|too many/i.test(t)) return "号码不对：看看区号选对没有，有没有多一位、少一位";
    if (!t && app) app.querySelectorAll("span, div, p").forEach(function (x) {
      if (t || x.children.length) return;
      var v = (x.textContent || "").trim();
      if (v.length > 3 && v.length < 140 && /(valid phone|number is required|invalid|not valid|有效的|有效電話|无效|無效|不正确|不正確|错误|錯誤|try again|稍后|稍後|too many)/i.test(v)) t = v;
    });
    if (/valid phone|number is required|invalid|not valid|有效|无效|無效|不正确|不正確/i.test(t)) return "号码不对：看看区号选对没有，有没有多一位、少一位";
    return t;
  }
  // 号码有很多写法：带 +、带区号、前面多一个 0。都整理成 WhatsApp 要的样子
  var NUM_MAX = { "60": 10, "86": 11, "234": 10, "213": 9, "966": 9, "971": 9, "254": 9, "91": 10, "65": 8, "852": 8, "1": 10, "44": 10 }; // 不带区号最多几位
  function tidyNum(cc, raw) {
    var d = String(raw || "").replace(/[０-９]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 65248); }), plus = /^\s*[(（]?\s*(\+|＋|00)/.test(d);
    d = d.replace(/\D/g, "");
    if (plus) {
      d = d.replace(/^0+/, "");
      var hit = Object.keys(NUM_MAX).sort(function (a, b) { return b.length - a.length; }).filter(function (k) { return d.indexOf(k) === 0 && d.length - k.length <= NUM_MAX[k] + 1 && d.length - k.length >= 6; })[0];
      if (!hit) return { cc: "", num: d }; // 列表里没有的国家：整个交给 WhatsApp 认
      cc = hit; d = d.slice(hit.length);
    } else if (NUM_MAX[cc] && d.indexOf(cc) === 0 && d.length > NUM_MAX[cc]) d = d.slice(cc.length);
    if (NUM_MAX[cc]) d = d.replace(/^0+/, ""); // 这些国家在国内打要加的 0，国际号码里不要
    return { cc: cc, num: d };
  }
  window.__watTidyNum = tidyNum;

  function loginEl(html) { var d = document.createElement("div"); d.innerHTML = html; return d.firstElementChild; }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }

  function renderLogin() {
    var box = document.querySelector(".wl");
    if (!box) return;
    var s = LOGIN, h = "";
    if (s.step === "code") {
      var chars = s.code.split("").map(function (c, i) { return (i === 4 ? '<i class="wl-dash">-</i>' : "") + "<b>" + esc(c) + "</b>"; }).join("");
      h = '<div class="wl-top"><div class="wl-title">输入关联码</div><div class="wl-desc">+' + esc(s.shownPhone) + ' · <button type="button" class="wl-link" data-a="edit">换号码</button></div></div>' +
          '<div class="wl-card"><div class="wl-code' + (s.renewAt ? " old" : "") + '">' + chars + '</div>' + (s.note ? '<div class="wl-note2">' + esc(s.note) + "</div>" : "") + '<button type="button" class="wl-copy" data-a="copy"' + (s.renewAt ? " hidden" : "") + '>复制关联码</button>' +
          '<div class="wl-steps"><p><span>1</span><em>打开手机上原来的 <b>WhatsApp</b></em></p><p><span>2</span><em>点 <b>⋮ → 已关联的设备 → 关联新设备</b></em></p>' +
          '<p><span>3</span><em>在扫码页面点 <b>改用电话号码关联</b></em></p><p><span>4</span><em>输入上面的 8 位关联码</em></p><p><span>5</span><em><b>输完留在 WhatsApp 等 3～5 分钟</b>，别切走、别锁屏，不然连不上。好了会通知你</em></p></div></div>' +
          '<div class="wl-note">关联码几分钟内有效，过期会自动换新的</div>';
    } else {
      h = '<div class="wl-brand"><div class="wl-logo">' + WA_ICON + '<span>译</span></div><div class="wl-title">WA翻译助手</div><div class="wl-desc">关联你的 WhatsApp，聊天自动翻译</div></div>' +
          '<div class="wl-seg"><button type="button" data-a="tab-phone" class="' + (s.tab === "phone" ? "on" : "") + '">手机号关联</button>' +
          '<button type="button" data-a="tab-qr" class="' + (s.tab === "qr" ? "on" : "") + '">扫码关联</button></div>';
      if (s.tab === "phone") {
        var opts = CCS.map(function (c) { return '<option value="' + c[0] + '"' + (c[0] === s.cc ? " selected" : "") + ">+" + c[0] + " " + c[1] + "</option>"; }).join("");
        if (!CCS.some(function (c) { return c[0] === s.cc; })) opts = '<option value="' + esc(s.cc) + '" selected>+' + esc(s.cc) + "</option>" + opts;
        h += '<form class="wl-card" data-a="submit"><label class="wl-lab" for="wl-num">你的 WhatsApp 号码</label>' +
             '<div class="wl-inp"><select id="wl-cc" aria-label="国家区号">' + opts + '</select>' +
             '<input id="wl-num" type="tel" inputmode="tel" autocomplete="tel" placeholder="手机号" value="' + esc(s.num) + '"></div>' +
             (s.err ? '<div class="wl-err">' + esc(s.err) + "</div>" : '<div class="wl-hint">本机装着 WhatsApp 就用这种方式：输入号码，拿到 8 位关联码，再到手机上输入。</div>') +
             '<button type="submit" class="wl-btn"' + (s.step === "wait" ? " disabled" : "") + ">" + (s.step === "wait" ? "正在获取关联码…" : "获取关联码") + "</button></form>";
      } else {
        h += '<div class="wl-card"><div class="wl-qr"><canvas id="wl-qrc" width="264" height="264"></canvas><div class="wl-qr-wait">二维码加载中…</div></div>' +
             '<div class="wl-hint wl-center">二维码会自动刷新</div><button type="button" class="wl-link wl-reload" data-a="reload" hidden>二维码过期了，点这里刷新</button>' +
             '<div class="wl-steps"><p><span>1</span><em>用<b>另一台</b>装着 WhatsApp 的手机打开 WhatsApp</em></p><p><span>2</span><em>点 <b>⋮ → 已关联的设备 → 关联新设备</b></em></p><p><span>3</span><em>对准上面的二维码扫一下，<b>那台手机停在 WhatsApp 等 3～5 分钟</b></em></p></div></div>';
      }
    }
    if (s.step !== "code" && waLinkFailed()) h += '<div class="wl-err wl-fail">上次没连成：输完关联码后，手机上的 WhatsApp 要一直开着，别切走。手机 VPN 也要通。</div>';
    h += '<div class="wl-doc wsh-boot-list" hidden></div><div class="wl-foot"><button type="button" data-a="doctor">连不上？查原因</button><button type="button" data-a="settings">⚙ 设置</button></div>';
    box.innerHTML = h;
  }

  function loginAction(a, ev) {
    var s = LOGIN;
    if (a === "tab-phone") { s.tab = "phone"; s.err = ""; waGoPhone(); renderLogin(); keepForm(); }
    else if (a === "tab-qr") { s.tab = "qr"; s.step = "form"; waGoQr(); renderLogin(); drawQr(); keepForm(); }
    else if (a === "doctor") { if (window.__watDoctor) window.__watDoctor(document.querySelector('.wl [data-a="doctor"]'), document.querySelector(".wl-doc")); }
    else if (a === "settings") { if (N && N.openSettings) N.openSettings(); }
    else if (a === "copy") { if (N && N.copyText) N.copyText(s.code); var c = document.querySelector(".wl-copy"); if (c) c.textContent = "已复制 ✓"; }
    else if (a === "edit") { s.step = "form"; s.code = ""; if (N && N.linking) N.linking(false); location.reload(); }
    else if (a === "reload") { var rb = waButtonByText(/(reload|重新加载|刷新|click)/i); if (rb) rb.click(); }
    else if (a === "submit") {
      ev.preventDefault();
      var ccEl = document.getElementById("wl-cc"), numEl = document.getElementById("wl-num");
      askCode(ccEl ? ccEl.value : s.cc, numEl ? numEl.value : "");
    }
  }
  function askCode(cc, raw, again) {
    var s = LOGIN, tn = tidyNum(cc, raw);
    s.cc = cc; s.num = tn.num;
    if (!again) s.redone = s.swap = false;
    if (s.num.length < 6) { s.err = "请输入完整的手机号"; renderLogin(); return; }
    if (tn.cc) { s.cc = tn.cc; try { localStorage.setItem("wat_login_cc", s.cc); } catch (e) {} }
    s.full = "+" + (tn.cc ? tn.cc + " " : "") + tn.num;
    s.err = s.note = ""; s.renewAt = 0; s.step = "wait"; s.nextAt = 0; s.waitUntil = Date.now() + 45000; s.shownPhone = s.full.slice(1);
    keepForm(true);
    renderLogin();
    whenOk(0);
  }
  // 和 WhatsApp 的线路断着时，点了也没用：等它接上再填（最多 12 秒。要重新打开页面才好的，打开后会接着来）
  function whenOk(tries) {
    var s = LOGIN, ok = window.__watLoginOk === true;
    if (s.step !== "wait") return;
    if (!ok && tries < 30) return setTimeout(function () { whenOk(tries + 1); }, 400);
    if (!ok && loginNet() === "net") { s.step = "form"; s.err = "现在连不上 WhatsApp：先看手机 VPN 开了没有，网通了再点一次"; keepForm(); return renderLogin(); }
    submitPhone(0);
  }
  function submitPhone(tries) {
    var s = LOGIN;
    var inp = waPhoneInput();
    if (!inp) { waGoPhone(); if (tries < 20) return setTimeout(function () { submitPhone(tries + 1); }, 400); s.step = "form"; s.err = "打不开 WhatsApp 的手机号登录，请稍后再试"; return renderLogin(); }
    var setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    inp.focus();
    setter.call(inp, s.full);
    inp.dispatchEvent(new Event("input", { bubbles: true }));
    setTimeout(function () {
      var next = waButtonByText(/^(Next|下一步|继续|Continue)$/i);
      if (next) next.click();
      s.nextAt = Date.now(); s.waitUntil = s.nextAt + 25000;
      inp.blur();
    }, 500);
  }

  function drawQr() {
    var c = document.getElementById("wl-qrc");
    if (!c) return;
    var src = loginNet() ? null : waQrCanvas(), wait = document.querySelector(".wl-qr-wait"), rl = document.querySelector(".wl-reload"); // 网断着时，那个旧码扫了也没用，不给看
    var expired = !!waButtonByText(/(reload|重新加载|Click to reload)/i);
    if (rl) rl.hidden = !expired;
    if (!src || !src.width) {
      if (!wait) return;
      wait.hidden = false;
      // 等太久：多半是网络的事，直接告诉人该看哪里
      if (!LOGIN.qrSince) LOGIN.qrSince = Date.now();
      var tip = loginNet() === "net" ? "网断了，先别扫。看看手机 VPN，网通了会自动出新码" : Date.now() - LOGIN.qrSince > 15000 ? "还没出来：先看手机 VPN 开了没有，再点下面的「设置」测试代理" : "二维码加载中…";
      if (wait.textContent !== tip) wait.textContent = tip;
      return;
    }
    LOGIN.qrSince = 0;
    try {
      var g = c.getContext("2d");
      g.imageSmoothingEnabled = false;
      g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
      g.drawImage(src, 0, 0, c.width, c.height);
      if (wait) wait.hidden = true;
    } catch (e) {}
  }

  // 关联期间：让 App 在后台别被系统停掉，也别弹「登录掉了」把人从 WhatsApp 叫回来
  // 平时打开（早就登录过的）也会有「正在加载你的对话」，那不算关联。关联到一半刷新过页面的，靠 sessionStorage 接着认
  var LK = "__wat_link";
  function linkFresh() { try { return Date.now() - Number(sessionStorage.getItem(LK) || 0) < 1800000; } catch (e) { return false; } }
  function linkOn() {
    if (LOGIN.linking) return;
    LOGIN.linking = window.__watLinking = true;
    try { sessionStorage.setItem(LK, String(Date.now())); } catch (e) {}
    if (window.__watHidden) window.__watHidden(false);
    if (N && N.linking) N.linking(true);
  }
  function linkOver() {
    LOGIN.linking = window.__watLinking = false;
    try { sessionStorage.removeItem(LK); } catch (e) {}
    if (window.__watHidden && N && N.appHidden) window.__watHidden(N.appHidden());
    if (N && N.linking) N.linking(false);
  }
  // 换新码一般几秒。网通了 15 秒还不出来，就重新打开再要一次；再不行就让人重新点
  function renewCode(box) {
    var s = LOGIN, now = Date.now();
    if (!s.renewAt) { s.renewAt = now; s.netOk = 0; s.netAsk = 0; }
    if (now - s.renewAt < 2000) return;
    var note = "网断了一下，这个码不能用了，正在换新的…";
    if (s.note !== note) { s.note = note; if (box) renderLogin(); }
    if (now - s.netAsk > 5000 && window.__watWebOk) { s.netAsk = now; window.__watWebOk().then(function (ok) { if (!ok) s.netOk = 0; else if (!s.netOk) s.netOk = Date.now(); }); }
    if (!s.netOk || now - s.netOk < 15000) return;
    if (!s.redone) { s.redone = true; s.netOk = now; s.swap = true; keepForm(true, true); location.reload(); return; }
    s.step = "form"; s.code = s.note = ""; s.renewAt = 0; s.err = "关联码没出来，再点一次「获取关联码」"; linkOver(); keepForm(); waGoPhone(); if (box) renderLogin();
  }
  function loginTick() {
    var loggedIn = !!document.getElementById("side"), s = LOGIN;
    var box = document.querySelector(".wl"), code = loggedIn ? "" : waReadCode();
    // 关联码不见了，但还停在那一页：网断过，旧码作废了，WhatsApp 正在换新的
    var renew = s.step === "code" && !code && !loggedIn && (!!waOnCode() || waCodeText());
    if (!renew && !code) s.renewAt = 0;
    if (renew) renewCode(box);
    // 关联码不见了：不是手机上输对了（WhatsApp 往下走），就是过期了（又要你填号码）
    var gone = s.step === "code" && !code && !renew;
    if (!gone) s.goneAt = 0; else if (!s.goneAt) s.goneAt = Date.now();
    var left = gone && Date.now() - s.goneAt > 4000, back = !!(waPhoneInput() || waQrCanvas());
    if (left && back && !loggedIn) { s.step = "form"; s.code = ""; s.err = "关联码过期了，再点一次「获取关联码」"; linkOver(); if (N && N.linkDone) N.linkDone(false); if (box) renderLogin(); }
    var syncing = !loggedIn && (waSyncing() || (left && !back));
    // 连上以后不能还停在关联码那一页：收起来，露出 WhatsApp 的进度，并让 App 在后台别被系统停掉
    if (syncing) {
      s.step = "form"; s.code = ""; s.err = "";
      if (s.sawLogin || linkFresh()) linkOn();
    } else if (s.linking && s.step !== "code" && (loggedIn || back)) { linkOver(); if (N && N.linkDone) N.linkDone(loggedIn); }
    if (loggedIn) { if (s.sawLogin) try { sessionStorage.removeItem(FORM); } catch (e) {} s.sawLogin = false; } else if (back || code) s.sawLogin = true;
    // 关联码页面上既没有二维码也没有号码框，也要算登录页
    var onLogin = !loggedIn && !syncing && !!document.body && !!(back || findPhoneLink() || s.step !== "form" || code);
    if (!onLogin || LOGIN.fallback) { if (box) box.remove(); html.classList.remove("wl-on"); return; }
    if (!box) {
      box = document.createElement("div");
      box.className = "wl";
      box.addEventListener("click", function (e) { var t = e.target.closest("[data-a]"); if (t && t.tagName !== "FORM") loginAction(t.getAttribute("data-a"), e); });
      box.addEventListener("submit", function (e) { loginAction("submit", e); });
      document.body.appendChild(box);
      html.classList.add("wl-on");
      if (LOGIN.tab === "phone") waGoPhone(); else waGoQr();
      if (s.step === "form" && !s.linking && !s.resume && N && N.linking) N.linking(false); // 刷新过页面：上一次关联留下的后台服务收掉
      renderLogin();
      box.addEventListener("input", function () { var n = document.getElementById("wl-num"), c = document.getElementById("wl-cc"); if (n) s.num = n.value; if (c) s.cc = c.value; keepForm(); });
      if (s.resume) { s.resume = false; askCode(s.cc, s.num, true); }
    }
    if (s.tab === "qr") { drawQr(); return; }
    if (s.step === "wait" || s.step === "code") {
      if (code && (code !== s.code || s.renewAt)) {
        linkOn();
        s.note = s.swap || (s.step === "code" && code !== s.code) ? "换了新的关联码，旧的不能用了，用这个" : "";
        s.swap = false;
        s.code = code; s.step = "code"; s.redone = false; s.renewAt = 0; keepForm(); renderLogin(); return;
      }
      if (s.step === "wait") {
        var er = s.nextAt && Date.now() - s.nextAt > 1500 ? waReadError() : ""; // 刚点下去时，页面上可能还留着上一次的提示
        if (er) {
          s.step = "form"; s.err = /^(关联次数太多|号码不对)/.test(er) ? er : "WhatsApp 提示：" + er; keepForm(); renderLogin();
          var ok = waButtonByText(/^(OK|确定|好)$/i); if (ok) ok.click();   // 关掉 WhatsApp 自己的提示框
          return;
        }
        if (Date.now() > s.waitUntil && waPhoneInput()) { s.step = "form"; s.err = "没拿到关联码。看看号码对不对、手机 VPN 通不通，再点一次"; keepForm(); renderLogin(); return; }
        // 进了关联码那一页，码却一直不出来（线路不好时会这样）：重新打开再要一次
        if (Date.now() > s.waitUntil && !s.redone) { s.redone = true; s.waitUntil = Date.now() + 25000; keepForm(true, true); location.reload(); return; }
        if (Date.now() > s.waitUntil) { LOGIN.fallback = true; window.__watLoginFallback = true; loginTick(); }   // 读不到关联码：直接显示 WhatsApp 原来的页面
      }
    }
  }
  setInterval(loginTick, 700);
  // 刚打开时马上盖上我们的登录页，别让 WhatsApp 原来的页面闪一下
  setInterval(function () { if (!document.getElementById("side") && !LOGIN.fallback && !document.querySelector(".wl") && document.querySelector('[data-testid="link_device_qr_phone_number_link"], #app [data-ref]')) loginTick(); }, 120);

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
    // 资料页没打开时它是个空壳，不能铺满屏幕挡住点击
    var rd = root.querySelector(':scope > [data-wat-pane="rdrawer"]');
    if (rd) {
      var open = root.classList.contains("three") || rd.innerHTML.length > 300;
      if (open !== rd.hasAttribute("data-wat-open")) {
        if (open) rd.setAttribute("data-wat-open", "1"); else rd.removeAttribute("data-wat-open");
        html.classList.toggle("wat-rd-open", open);
      }
    }
    // 底部的设置、通话、动态等标签页打开时（右上角齿轮会挡住它们的按钮）
    var lf = root.querySelector(':scope > [data-wat-pane="layer"] > :first-child');
    var lopen = !!lf && Array.prototype.some.call(lf.children, function (e) { return e.getBoundingClientRect().height > 100; });
    if (lopen !== html.classList.contains("wat-layer-open")) html.classList.toggle("wat-layer-open", lopen);
  }

  // ---------- 聊天窗口打开 / 回到列表：WhatsApp 打开聊天时才有 #main ----------
  var chatOpen = false;
  function chatTitleNow() {
    var h = document.querySelector("#main header");
    var sp = h && (h.querySelector("span[dir='auto']") || h.querySelector("span[title]"));
    return sp ? (sp.textContent || "").trim() : "";
  }
  // ---------- 键盘：只有你点了输入框才弹 ----------
  // WhatsApp 网页版打开聊天时会自己把光标放进输入框。以前是事后取消光标、收键盘，网页又放回去，键盘就一下一下闪。
  // 现在改成：没点过的输入框标上 inputmode=none（有光标也不弹键盘），你点了才去掉，之后不再干预。
  var BOX = '#main footer [contenteditable="true"]';
  var kbChat = null;   // 你点过输入框的那个聊天
  function kbAllowed() { var t = chatTitleNow(); return kbChat !== null && (!t || t === kbChat); }
  function guardBox(box) {
    if (!box) return;
    if (kbAllowed()) box.removeAttribute("inputmode");
    else if (box.getAttribute("inputmode") !== "none") box.setAttribute("inputmode", "none");
  }
  document.addEventListener("focusin", function (e) {
    if (e.target && e.target.matches && e.target.matches(BOX)) guardBox(e.target);
  }, true);
  document.addEventListener("touchstart", function (e) {
    var box = document.querySelector(BOX), p = e.touches && e.touches[0];
    if (!box || !p) return;
    var r = box.getBoundingClientRect();
    // 输入框上面盖着「输入消息」几个字，所以按点到的位置判断
    if (p.clientX < r.left - 8 || p.clientX > r.right + 8 || p.clientY < r.top - 14 || p.clientY > r.bottom + 14) return;
    kbChat = chatTitleNow();
    box.removeAttribute("inputmode");
  }, true);
  function emojiPanelOpen() {
    return Array.prototype.some.call(document.querySelectorAll("input"), function (x) {
      return x.getBoundingClientRect().width > 0 && /表情|emoji/i.test((x.placeholder || "") + (x.getAttribute("aria-label") || ""));
    });
  }
  var boxNow = null, boxAt = 0;
  function syncChat() {
    var v = !!document.getElementById("main");
    if (v !== chatOpen) { chatOpen = v; html.classList.toggle("wat-chat-open", v); }
    if (!v) { kbChat = boxNow = endBox = null; return; }
    watchEnd();
    var box = document.querySelector(BOX);
    if (!box) return;
    if (box !== boxNow) { boxNow = box; boxAt = Date.now(); }
    // 刚打开的头一会儿也要管：点提醒进来时，WhatsApp 先放好了光标、手机才切到 App，键盘会自己弹出来
    if (document.activeElement !== box || Date.now() - boxAt < 1500) guardBox(box);
  }

  // ---------- 图片、视频按手机屏幕缩小 ----------
  // WhatsApp 给图片写死了电脑上的尺寸。消息一放进页面、还没画出来时就按尺寸算好比例，不会先大后小跳一下
  var MSG = '[data-testid="msg-container"]', MEDIA = '[data-testid="image-thumb"], [data-testid="video-content"], [data-testid="sticker"]';
  function sizeOf(m) {
    for (var n = m, i = 0; n && i < 4; n = n.parentElement, i++) if (parseFloat(n.style.width) >= 60) return [parseFloat(n.style.width), parseFloat(n.style.height)];
    var k = m.querySelector('[style*="width"]');
    return k && parseFloat(k.style.width) >= 60 ? [parseFloat(k.style.width), parseFloat(k.style.height)] : null;
  }
  function dressMsg(c) {
    var m = c.querySelector(MEDIA);
    if (!m) return;
    var wh = sizeOf(m);
    if (!wh) return;
    var W = window.innerWidth, k = Math.min(1, W * 0.66 / wh[0], wh[1] ? screen.height * 0.36 / wh[1] : 1), v = k.toFixed(3);
    if (c.dataset.watK !== v) { c.dataset.watK = v; c.style.setProperty("--wat-media", v); }
  }
  new MutationObserver(function (list) {
    var rows = false;
    for (var i = 0; i < list.length; i++) for (var j = 0; j < list[i].addedNodes.length; j++) {
      var n = list[i].addedNodes[j];
      if (n.nodeType !== 1) continue;
      var host = n.closest && n.closest(MSG);
      if (host) dressMsg(host); else if (n.firstElementChild) n.querySelectorAll(MSG).forEach(dressMsg);
      if (!rows && !host && n.firstElementChild && (n.matches('[role="row"]') || n.querySelector('[role="row"] [data-id]'))) rows = true;
    }
    if (rows) quiet();
  }).observe(html, { childList: true, subtree: true });

  // ---------- 「安全码已更改」一条接一条：只留最后一条；中间空下来的日期也收起来 ----------
  function quiet() {
    var c = document.querySelector('#main [data-testid="conversation-panel-messages"] > [tabindex="0"]');
    if (!c) return;
    var next = "", any = false;
    for (var k = c.lastElementChild; k; k = k.previousElementSibling) {
      if (k.getAttribute("tabindex") === "-1") { // 日期
        k.toggleAttribute("data-wat-quiet", !any && !!next);
        any = false;
        continue;
      }
      var rows = k.querySelectorAll('[role="row"]');
      for (var i = rows.length - 1; i >= 0; i--) {
        var s = rows[i].querySelector('[data-testid="system_message"]'), safe = !!s && /安全码|security code/i.test(s.textContent);
        rows[i].toggleAttribute("data-wat-quiet", safe && next === "safe");
        if (!safe || next !== "safe") any = true;
        next = safe ? "safe" : "msg";
      }
    }
  }

  // ---------- 本来停在最下面的：译文接上去、键盘弹出来以后，还停在最下面 ----------
  var endBox = null, endOn = true;
  var endWatch = window.ResizeObserver && new ResizeObserver(function () { if (endBox && endOn) endBox.scrollTop = endBox.scrollHeight; });
  function watchEnd() {
    var s = document.querySelector('#main [data-testid="conversation-panel-messages"]');
    if (s === endBox || !endWatch) return;
    endWatch.disconnect();
    endBox = s;
    endOn = true;
    if (!s) return;
    s.addEventListener("scroll", function () { endOn = s.scrollHeight - s.scrollTop - s.clientHeight < 70; }, { passive: true });
    endWatch.observe(s);
    Array.prototype.forEach.call(s.children, function (c) { endWatch.observe(c); });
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

  // ---------- 整页的资料页（个人主页、推广…）：按手机宽度重新排，字不缩小 ----------
  function tallness(box) {
    var h = box.getBoundingClientRect().height, q = [[box, 0]];
    while (q.length) {
      var it = q.shift();
      for (var i = 0; i < it[0].children.length && i < 8; i++) {
        var e = it[0].children[i];
        h = Math.max(h, e.getBoundingClientRect().height);
        if (it[1] < 4) q.push([e, it[1] + 1]);
      }
    }
    return h;
  }
  function important(e, k, v) { e.style.setProperty(k, v, "important"); }
  // 横向滑动的小条（图片条、标签条）才允许超出屏幕；整页的上下滚动区不算
  function inStrip(e, top) {
    for (var n = e.parentElement; n && n !== top; n = n.parentElement) {
      var o = getComputedStyle(n).overflowX;
      if ((o === "auto" || o === "scroll") && n.clientHeight < window.innerHeight * 0.4) return true;
    }
    return false;
  }
  // 返回 true：已经排进屏幕里了
  function reflow(box) {
    var W = window.innerWidth;
    var els = box.querySelectorAll("*");
    var sig = els.length + ":" + W + ":" + (box.scrollWidth > W + 2 ? 1 : 0);
    if (box.dataset.watFlow === sig) return box.dataset.watFits === "1";
    box.style.removeProperty("zoom");
    var n = Math.min(els.length, 2500), i, e, r, cs;
    for (i = 0; i < n; i++) {
      e = els[i];
      if (!(e instanceof HTMLElement)) continue;
      r = e.getBoundingClientRect();
      if (!r.width) continue;
      cs = getComputedStyle(e);
      if (parseFloat(cs.minWidth) > W * 0.5) important(e, "min-width", "0px");
      if ((r.width > W + 1 || (r.right > W + 2 && r.width > W * 0.6)) && !inStrip(e, box)) {
        var side = Math.max(0, (parseFloat(cs.marginLeft) || 0) + (parseFloat(cs.marginRight) || 0));
        important(e, "box-sizing", "border-box");
        important(e, "max-width", "min(calc(100% - " + side + "px), 100vw)");
        important(e, "min-width", "0px");
        r = e.getBoundingClientRect();
        cs = getComputedStyle(e);
      }
      // 电脑版页面两边的大留白：左右都很宽才算（单边的缩进一般是给图标留的位置）
      if (r.width >= W * 0.6 && parseFloat(cs.paddingLeft) > 24 && parseFloat(cs.paddingRight) > 24) {
        important(e, "box-sizing", "border-box");
        important(e, "padding-left", "16px");
        important(e, "padding-right", "16px");
      }
      if (/flex/.test(cs.display) && !/column/.test(cs.flexDirection) && e.scrollWidth > e.clientWidth + 4 && !/auto|scroll/.test(cs.overflowX)) {
        for (var c = 0; c < e.children.length; c++) { important(e.children[c], "min-width", "0px"); important(e.children[c], "flex-shrink", "1"); }
      }
    }
    var fits = true;
    for (i = 0; i < n && fits; i++) {
      r = els[i].getBoundingClientRect();
      if (r.width && r.height && r.right > W + 2 && !inStrip(els[i], box)) fits = false;
    }
    box.dataset.watFlow = els.length + ":" + W + ":" + (box.scrollWidth > W + 2 ? 1 : 0);
    box.dataset.watFits = fits ? "1" : "0";
    return fits;
  }
  window.__watReflow = reflow;

  function fitLayer2() {
    var l2 = document.querySelector('[data-wat-pane="layer2"]');
    var c = l2 && l2.firstElementChild;
    if (!c) return;
    if (tallness(c) >= window.innerHeight * 0.7 && reflow(c)) return;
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

  every(400, function () { tagLayout(); syncChat(); fitLayer2(); });
  // 打开、关掉聊天要马上换版面：晚半拍的话，WhatsApp 右边那张空白页（广告）会闪一下
  new MutationObserver(function () {
    if (!!document.getElementById("main") === chatOpen) return;
    tagLayout(); syncChat();
    if (window.__watShellNow) window.__watShellNow(); // 底部导航、返回箭头跟着马上换，不慢半拍
  }).observe(html, { childList: true, subtree: true });

  // ---------- App 开着时来了新消息：顶上弹一条，点它打开那个聊天 ----------
  var banner = null, bannerTimer = 0;
  function hideBanner() { if (banner) banner.classList.remove("wat-on"); }
  window.__watBanner = function (title, text, chatId) {
    if (!banner) {
      banner = el("div", "wat-banner");
      banner.appendChild(el("b"));
      banner.appendChild(el("span"));
      banner.addEventListener("click", function () {
        hideBanner();
        if (window.__watOpenChat) window.__watOpenChat(banner.dataset.chat, banner.dataset.title);
      });
    }
    if (!banner.isConnected) document.body.appendChild(banner);
    banner.dataset.title = title;
    banner.dataset.chat = chatId || "";
    banner.firstChild.textContent = title;
    banner.lastChild.textContent = text;
    banner.classList.add("wat-on");
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(hideBanner, 5000);
  };

  // 手机返回键：面板 → 菜单 → 资料页/抽屉 → 关闭聊天 → 退到后台
  // ---------- 发图片那一页：配文框放宽；我们那排小按钮让开，别压住缩略图和发送键 ----------
  var mediaSeen = null, mediaWatch = null;
  function dressMedia() {
    var cap = document.querySelector('[data-testid="media-caption-input-container"]'), on = !!(cap && cap.getBoundingClientRect().width);
    if (html.classList.contains("wat-media") !== on) html.classList.toggle("wat-media", on);
    if (!on || cap.dataset.watCap) return;
    cap.dataset.watCap = "1";
    // 从配文框往外找：铺满整行的那层是“行”，里面那层是配文框的外壳
    var W = window.innerWidth, x = cap, n = 0;
    while (x.parentElement && n++ < 8 && x.parentElement.getBoundingClientRect().width < W - 30) x = x.parentElement;
    x.dataset.watCapRow = "1";
    for (var y = cap; y && y !== x; y = y.parentElement) if (y.parentElement === x) y.dataset.watCapPill = "1";
    var page = cap.closest('[data-testid="drawer-middle"]'), tools = page && page.querySelector('[data-testid="media-editor-header-tools"]');
    if (tools && tools.parentElement) tools.parentElement.dataset.watMediaHead = "1";
  }
  every(300, function () {
    var d = document.querySelector('[data-testid="drawer-middle"]');
    if (d && d !== mediaSeen) {
      mediaSeen = d;
      if (mediaWatch) mediaWatch.disconnect();
      mediaWatch = new MutationObserver(dressMedia);
      mediaWatch.observe(d, { childList: true, subtree: true });
    }
    dressMedia();
  }, 2000);
  // 手指点一下消息，网页会当成“鼠标移上来”，冒出小箭头和笑脸，又乱又费电。长按就有菜单，不用它们
  ["mouseover", "mouseout", "pointerover", "pointerout"].forEach(function (t) {
    window.addEventListener(t, function (e) {
      var inMsgs = function (x) { return !!(x && x.closest && x.closest('#main [data-testid="conversation-panel-messages"]')); };
      if (inMsgs(e.target) || inMsgs(e.relatedTarget)) e.stopImmediatePropagation();
    }, true);
  });
  // WhatsApp 自己弹出来的小菜单（长按消息、长按客户、三个点）：返回键先关它们。
  // 像“点一下空白处”那样关：消息的菜单和表情条会一起关，也不会把聊天退掉
  function escKey() { return new KeyboardEvent("keydown", { key: "Escape", code: "Escape", keyCode: 27, which: 27, bubbles: true, cancelable: true }); }
  var menusAt = 0, menuWas = null;
  function closeMenus() {
    var list = Array.prototype.filter.call(document.querySelectorAll('[role="menu"]'), function (m) { return !m.closest(".wsh-mask, .wat-sheet-mask, .wat-gear-menu") && m.getBoundingClientRect().height > 20; });
    if (!list.length) return false;
    var again = list.indexOf(menuWas) >= 0 && Date.now() - menusAt > 400;
    menuWas = list[list.length - 1];
    menusAt = Date.now();
    if (again) list[list.length - 1].dispatchEvent(escKey()); // 刚才没关掉，换一种关法
    else ["pointerdown", "mousedown", "pointerup", "mouseup", "click"].forEach(function (t) { document.body.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, clientX: 1, clientY: 1 })); });
    return true;
  }
  // WhatsApp 的弹窗（拉黑、删除、转发给谁…）：返回键＝取消。先按“退出”，没关掉再点它的“取消”或“关闭”
  function closeDialog() {
    var vis = function (d) { var r = d.getBoundingClientRect(); return d.isConnected && r.width > 120 && r.height > 110; };
    var list = Array.prototype.filter.call(document.querySelectorAll('[role="dialog"], [role="alertdialog"]'), function (d) { return vis(d) && !d.closest("#main footer, .wsh-mask, .wat-sheet-mask, [data-testid='media-viewer-modal']"); });
    var d = list[list.length - 1];
    if (!d) return false;
    (d.contains(document.activeElement) ? document.activeElement : d).dispatchEvent(escKey());
    setTimeout(function () {
      if (!vis(d)) return;
      var b = Array.prototype.find.call(d.querySelectorAll('button, [role="button"]'), function (x) { return /^(取消|关闭|以后再说|Cancel|Close|Not now)$/i.test((x.getAttribute("aria-label") || x.textContent || "").trim()); });
      if (b) b.click();
    }, 400);
    return true;
  }
  window.__watBack = function () {
    if (closeViewer()) return "ok";
    if (closeMenus()) return "ok";
    if (closeDialog()) return "ok";
    if (closeSheet()) return "ok";
    if (closeGearMenu()) return "ok";
    if (html.classList.contains("wat-more-open")) { setMore(false); return "ok"; }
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
    if (chatOpen && emojiPanelOpen()) {
      var tg = Array.prototype.find.call(document.querySelectorAll("#main footer button"), function (x) { return /表情|emoji/i.test(x.getAttribute("aria-label") || ""); });
      if (tg) { tg.click(); return "ok"; }
    }
    if (chatOpen) {
      document.dispatchEvent(escKey());
      return "ok";
    }
    return "";
  };

  // WhatsApp 的「接收通知」弹窗：App 里用不上浏览器通知，自动点「以后再说」
  every(1500, function () {
    if (!document.getElementById("side")) return;
    var btns = document.querySelectorAll("[role='dialog'] button, [data-animate-modal-popup] button, [role='dialog'] [role='button'], [data-animate-modal-popup] [role='button']");
    for (var i = 0; i < btns.length; i++) {
      var b = btns[i], t = (b.textContent || "").trim();
      if (!/^(以后再说|Not now|Later)$/i.test(t)) continue;
      var box = b.closest("[role='dialog'], [data-animate-modal-popup]") || b.parentElement && b.parentElement.parentElement && b.parentElement.parentElement.parentElement;
      if (box && /通知|notification/i.test(box.textContent || "")) { b.click(); return; }
    }
  }, 30000);

  // 底部导航栏：常用的「对话、动态、设置」留着，其余收进「更多」
  var NAV_MAIN = /^(对话|Chats|动态|Status|Updates|设置|Settings)$/i;
  function navItem(b, box) {
    var chain = [], x = b;
    while (x && x !== box) { chain.push(x); x = x.parentElement; }
    for (var i = chain.length - 1; i >= 0; i--) if (getComputedStyle(chain[i]).display !== "contents") return chain[i];
    return b;
  }
  function setMore(open) { html.classList.toggle("wat-more-open", !!open); }
  every(1500, function () {
    var rail = document.querySelector('[data-wat-pane="rail"]');
    var box = rail && rail.firstElementChild;
    if (!box) return;
    rail.querySelectorAll("button, [role='button']").forEach(function (b) {
      if (b.dataset.watNavDone || b.classList.contains("wat-more-btn")) return;
      var name = b.getAttribute("aria-label") || b.getAttribute("title") || "";
      if (!name) return;
      b.dataset.watNavDone = "1";
      var it = navItem(b, box);
      if (/影音内容|^Media$/i.test(name)) { it.style.setProperty("display", "none", "important"); return; }
      it.setAttribute("data-wat-nav", NAV_MAIN.test(name) ? "main" : "more");
      b.addEventListener("click", function () { setTimeout(function () { setMore(false); }, 60); });
    });
    if (!document.querySelector(".wat-menu-btn")) {
      var mb = document.createElement("button");
      mb.className = "wat-menu-btn";
      mb.setAttribute("aria-label", "菜单");
      mb.innerHTML = '<svg viewBox="0 0 24 24" width="24" height="24"><path fill="currentColor" d="M3 6.2h18v1.9H3zm0 4.85h18v1.9H3zm0 4.85h18v1.9H3z"/></svg>';
      mb.addEventListener("click", function (e) { e.stopPropagation(); setMore(true); });
      document.body.appendChild(mb);
      var mk = document.createElement("div");
      mk.className = "wat-drawer-mask";
      mk.addEventListener("click", function (e) { e.stopPropagation(); setMore(false); });
      document.body.appendChild(mk);
    }
  }, 30000);
  // 抽屉打开时点外面：只收起抽屉，不让这一下点到后面的聊天
  ["pointerdown", "mousedown", "click", "touchstart"].forEach(function (ev) {
    document.addEventListener(ev, function (e) {
      if (!html.classList.contains("wat-more-open")) return;
      var rail = document.querySelector('[data-wat-pane="rail"]');
      if (rail && rail.contains(e.target)) return;
      if (e.target.closest && e.target.closest(".wat-menu-btn")) return;
      e.preventDefault(); e.stopPropagation();
      if (ev === "click") setMore(false);
    }, true);
  });

  // 列表顶上 WhatsApp 的广告条（「找到新顾客」这类）：不显示
  every(1500, function () {
    var side = document.getElementById("side");
    for (var k = side && side.firstElementChild; k; k = k.nextElementSibling) {
      if (k.id === "pane-side" || k.hasAttribute("data-wat-ad") || k.childElementCount === 0 || k.querySelector("#pane-side, [role='textbox'], input, [role='tab']")) continue;
      if (k.querySelector("button") && /新顾客|新客户|广告|推广|advertis|promote/i.test(k.textContent)) k.setAttribute("data-wat-ad", "1");
    }
    // 「消息通知已关闭」：说的是浏览器的通知。App 有自己的提醒，这条只会让人误会
    document.querySelectorAll('#side [data-testid="chat-butterbar"] > *').forEach(function (k) {
      var off = /通知已关闭|接收.{0,8}通知|没有收到通知|notifications are off|get notif|not receiving notif/i.test(k.textContent);
      k.toggleAttribute("data-wat-ad", off);
      k.toggleAttribute("data-wat-ok", !off); // 没看过的先不显示（phone.css），不会闪一下
    });
  }, 15000);
  // 列表顶上的「开启后台同步」提示条：App 用不上，自动关掉
  every(2000, function () {
    var bar = document.querySelector('[data-testid="chat-butterbar"]');
    var sp = bar && Array.prototype.find.call(bar.querySelectorAll("span"), function (x) { return x.children.length === 0 && /后台同步|background sync/i.test(x.textContent || ""); });
    if (!sp) return;
    for (var p = sp, i = 0; i < 7 && p; i++, p = p.parentElement) {
      var c = p.querySelector("button[aria-label='关闭'], button[aria-label='Close'], [role='button'][aria-label='关闭'], [role='button'][aria-label='Close']");
      if (c) { c.click(); return; }
    }
  }, 30000);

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
    try { var g = window.require && window.require("WAWebVoipGatingUtils"); /* 已登录：正在打电话 */ reason = g ? (" 原因:" + JSON.stringify(g.getUnsupportedBrowserReason()) + " 可通话:" + g.isCallingEnabled()) : ""; } catch (e) { reason = " 原因读取失败"; }
    out.push("能力 coi:" + window.crossOriginIsolated + " sab:" + typeof window.SharedArrayBuffer + " notif:" + typeof window.Notification + " sw:" + typeof window.SharedWorker + reason);
    out.push("chats " + chatsN + " hook " + !!window.__watPageHook + " vw " + window.innerWidth + " doc " + document.documentElement.scrollWidth);
    // 聊天顶部的层级和大小（不带名字），排版不对时看这个
    var head = document.querySelector("#main header");
    if (head) {
      out.push("顶部 3.8.7:");
      (function walk(e, d) {
        var r = e.getBoundingClientRect(), lab = e.getAttribute("aria-label") || "", tag = e.tagName.toLowerCase();
        out.push(new Array(d + 1).join(" ") + tag + (e.getAttribute("role") ? "[" + e.getAttribute("role") + "]" : "") + (/通话|call|搜索|search|菜单|menu|标签|列表|list/i.test(lab) ? "«" + lab.slice(0, 10) + "»" : "") + (e.dataset && e.dataset.watH ? " " + e.dataset.watH : "") + " " + Math.round(r.left) + "," + Math.round(r.top) + " " + Math.round(r.width) + "x" + Math.round(r.height));
        if (d < 6 && tag !== "svg") for (var i = 0; i < e.children.length && i < 6; i++) walk(e.children[i], d + 1);
      })(head, 0);
    }
    return out.join("\n");
  }
  // ---------- 弹出菜单（标签、更多…）被屏幕边切掉时，挪回屏幕里 ----------
  // 只挪「比屏幕窄的弹出菜单」。整页的面板（设置、个人主页…）一律不动：以前会左右来回挪，页面一直晃。
  // 菜单外面那层（白底、圆角画在它上面）：要挪就挪它，只挪里面的字会跑出白底
  function popRoot(m) {
    var r = m.getBoundingClientRect();
    for (var p = m, i = 0; p && p !== document.body && i < 9; p = p.parentElement, i++) {
      var q = p.getBoundingClientRect();
      if (q.width && (q.width > r.width + 40 || q.height > r.height + 60)) break;
      if (/absolute|fixed/.test(getComputedStyle(p).position)) return p;
    }
    return m;
  }
  function fixPopups() {
    var W = window.innerWidth, H = window.innerHeight, pops = [], low = 0, high = H;
    var tabs = html.classList.contains("wsh-tabs-on") && document.querySelector(".wsh-tabs"), floor = (tabs ? tabs.getBoundingClientRect().top : H) - 10; // 底下那条导航不能压住菜单
    document.querySelectorAll('[role="menu"], [role="listbox"], [role="dialog"], [role="application"]').forEach(function (m) {
      if (m.closest(".wat-sheet-mask") || m.closest("#main footer") || m.dataset.watZoom) return;
      var r = m.getBoundingClientRect();
      if (!r.width) return;
      var page = r.height >= H * 0.75;
      // 比屏幕还宽（表情面板 560 宽）：先收窄到屏幕宽度
      if (!page && r.width > W - 16 && !m.dataset.watNarrow) {
        m.dataset.watNarrow = "1";
        m.style.setProperty("width", (W - 16) + "px", "important");
        m.style.setProperty("max-width", (W - 16) + "px", "important");
        m.style.setProperty("min-width", "0", "important");
        r = m.getBoundingClientRect();
      }
      var root = popRoot(m);
      if (pops.some(function (x) { return x.root === root; })) return;
      var c = (root.dataset.watShift || "0,0").split(","), x = { m: m, root: root, r: r, page: page, x: +c[0] || 0, y: +c[1] || 0 };
      x.small = !page && r.width <= W - 15 && /^(menu|dialog)$/.test(m.getAttribute("role"));
      if (x.small) { low = Math.max(low, r.bottom - x.y); high = Math.min(high, r.top - x.y); }
      pops.push(x);
    });
    // 下面放不下：长按出来的表情条和菜单是两块，一起往上挪，不能把“删除”切在屏幕外面
    var up = low > floor ? Math.min(0, Math.max(floor - low, 10 - high)) : 0;
    pops.forEach(function (x) {
      var want = 0, r = x.r, y = x.small ? up : 0;
      if (!x.page && r.width <= W - 15) {
        // 按「没挪之前」的位置算，算几次结果都一样，不会来回跳
        var k = x.m.offsetWidth ? r.width / x.m.offsetWidth : 1;
        var left = r.left - x.x * k;
        if (left < 6) want = (8 - left) / k;
        else if (left + r.width > W - 6) want = (W - 8 - left - r.width) / k;
      }
      if (Math.abs(want - x.x) < 1 && Math.abs(y - x.y) < 1) return;
      if (Math.abs(want) < 1 && Math.abs(y) < 1) { delete x.root.dataset.watShift; x.root.style.removeProperty("translate"); return; }
      x.root.dataset.watShift = want + "," + y;
      x.root.style.setProperty("translate", want + "px " + y + "px", "important");
    });
  }
  // 长按刚出菜单那半秒，每一帧都摆一下位置，不会先跑到屏幕外面再跳回来
  document.addEventListener("contextmenu", function () {
    var end = Date.now() + 500;
    (function f() { fixPopups(); if (Date.now() < end) requestAnimationFrame(f); })();
  }, true);
  every(250, fixPopups, 3000);
  // 弹窗按电脑宽度排、超出屏幕的（例如「此群组已无法访问」）：整个缩到屏幕里
  function inSideScroller(e, top) {
    for (var n = e.parentElement; n && n !== top; n = n.parentElement) {
      var o = getComputedStyle(n).overflowX;
      if (o === "auto" || o === "scroll") return true;
    }
    return false;
  }
  function fitDialogs() {
    var W = window.innerWidth;
    document.querySelectorAll('[role="dialog"], [data-animate-modal-popup]').forEach(function (d) {
      if (d.dataset.watFit || d.dataset.watZoom || d.closest(".wat-sheet-mask, #main footer")) return;
      if (d.parentElement && d.parentElement.closest('[role="dialog"], [data-animate-modal-popup]')) return;
      // 缩内容、不缩弹窗这层（弹窗本身是铺满屏幕的）
      var box = d;
      while (box.children.length === 1 && box.firstElementChild.children.length) box = box.firstElementChild;
      if (d.getBoundingClientRect().height >= window.innerHeight * 0.7 && box.getBoundingClientRect().height >= window.innerHeight * 0.7 && reflow(box)) return;
      var lo = Infinity, hi = -Infinity;
      box.querySelectorAll("*").forEach(function (e) {
        if (e.children.length && e.tagName !== "BUTTON") return;
        var r = e.getBoundingClientRect();
        if (!r.width || !r.height || ((r.left < 0 || r.right > W) && inSideScroller(e, box))) return;
        lo = Math.min(lo, r.left); hi = Math.max(hi, r.right);
      });
      if (hi === -Infinity || (lo >= -2 && hi <= W + 2)) return;
      d.dataset.watFit = "1";
      box.style.setProperty("zoom", Math.max(0.55, (W - 20) / (hi - lo)).toFixed(3), "important");
    });
  }
  every(300, fitDialogs, 3000);
  // ---------- 点开图片/视频的大图页面：黑底白图标，左右滑动翻页 ----------
  var viewerEl = null;
  var V_CLOSE = '[aria-label="关闭"], [aria-label="Close"], [data-icon="x-viewer"], [data-icon="x"], [data-icon="x-refreshed"]';
  function bigMedia(box) {
    var W = window.innerWidth;
    return Array.prototype.some.call(box.querySelectorAll("img, video"), function (m) {
      var r = m.getBoundingClientRect();
      return r.width >= W * 0.45 && r.height >= 120;
    });
  }
  // 铺满屏幕、里面有「关闭」和一张大图、又不是聊天界面本身的那一层
  function findViewer() {
    var W = window.innerWidth, H = window.innerHeight;
    var marks = document.querySelectorAll('[data-animate-media-viewer], [data-icon="x-viewer"], [aria-label="下载"], [aria-label="Download"], [data-icon="download"], [data-icon="download-refreshed"]');
    for (var i = 0; i < marks.length; i++) {
      if (marks[i].closest("#main, #side")) continue;
      for (var p = marks[i]; p && p !== document.body; p = p.parentElement) {
        if (p.id === "app" || p.querySelector("#main, #side")) break;
        var r = p.getBoundingClientRect();
        if (r.width < W * 0.95 || r.height < H * 0.7) continue;
        if (p.querySelector(V_CLOSE) && bigMedia(p)) return p;
      }
    }
    return null;
  }
  function lum(color) {
    var m = String(color).match(/[\d.]+/g);
    if (!m || m.length < 3 || (m.length > 3 && +m[3] < 0.3)) return null;
    return (0.299 * m[0] + 0.587 * m[1] + 0.114 * m[2]) / 255;
  }
  // 浅色底改成透明（露出黑底），深色字和图标改成白色；里面弹出的菜单保持原样
  function paintViewer(v) {
    var all = v.querySelectorAll("*");
    for (var i = 0; i < all.length && i < 800; i++) {
      var e = all[i];
      if (e.dataset.watPaint) continue;
      e.dataset.watPaint = "1";
      var pop = e.closest('[role="menu"], [role="listbox"], [role="dialog"], [role="application"]');
      if (pop && pop !== v && v.contains(pop)) continue;
      var cs = getComputedStyle(e), bg = lum(cs.backgroundColor), fg = lum(cs.color);
      if ((bg !== null && bg > 0.6 && e.offsetHeight > 8) || /gradient\(.*25[0-5], 25[0-5], 25[0-5]/.test(cs.backgroundImage)) e.setAttribute("data-wat-dk", "1");
      if (fg !== null && fg < 0.65) e.setAttribute("data-wat-lt", "1");
    }
  }
  var V_PREV = /^(上一个|上一张|上一步|Previous)$/i, V_NEXT = /^(下一个|下一张|下一步|Next)$/i;
  function viewerArrow(dir) {
    if (!viewerEl) return null;
    var x = Array.prototype.find.call(viewerEl.querySelectorAll("[aria-label], [data-icon]"), function (n) {
      var l = n.getAttribute("aria-label") || "", ic = n.getAttribute("data-icon") || "";
      return dir < 0 ? V_PREV.test(l) || /^(chevron-left|media-left)/.test(ic) : V_NEXT.test(l) || /^(chevron-right|media-right)/.test(ic);
    });
    return x && (x.closest('button, [role="button"]') || x);
  }
  function tendViewer() {
    if (viewerEl && !(viewerEl.isConnected && viewerEl.getBoundingClientRect().width && viewerEl.querySelector(V_CLOSE))) {
      viewerEl.removeAttribute("data-wat-viewer");
      viewerEl = null;
    }
    if (!viewerEl) viewerEl = findViewer();
    if (html.classList.contains("wat-viewer-open") !== !!viewerEl) html.classList.toggle("wat-viewer-open", !!viewerEl);
    if (!viewerEl) return;
    viewerEl.setAttribute("data-wat-viewer", "1");
    paintViewer(viewerEl);
    // 下面那条小图在大图外面，单独一块
    for (var k = viewerEl; k && k.parentElement && k.parentElement.childElementCount < 2; ) k = k.parentElement;
    var strip = k && k.nextElementSibling;
    if (strip && getComputedStyle(strip).position === "absolute" && !strip.hasAttribute("data-wat-strip")) strip.setAttribute("data-wat-strip", "1");
    [viewerArrow(-1), viewerArrow(1)].forEach(function (b) { if (b) b.setAttribute("data-wat-arrow", "1"); });
  }
  every(250, tendViewer, 3000);
  function closeViewer() {
    var x = viewerEl && viewerEl.isConnected && viewerEl.querySelector(V_CLOSE);
    if (!x) return false;
    (x.closest('button, [role="button"]') || x).dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    return true;
  }
  var swipe = null;
  document.addEventListener("touchstart", function (e) {
    swipe = null;
    if (!viewerEl || e.touches.length !== 1 || !viewerEl.contains(e.target) || inSideScroller(e.target, viewerEl)) return;
    if (e.target.closest('button, [role="button"], [role="slider"], input')) return;
    swipe = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  }, { capture: true, passive: true });
  document.addEventListener("touchend", function (e) {
    var s0 = swipe;
    swipe = null;
    if (!s0 || (window.visualViewport && window.visualViewport.scale > 1.05)) return; // 放大看细节时不翻页
    var dx = e.changedTouches[0].clientX - s0.x, dy = e.changedTouches[0].clientY - s0.y;
    if (Math.abs(dx) < 60 || Math.abs(dy) > Math.abs(dx) * 0.6) return;
    var b = viewerArrow(dx < 0 ? 1 : -1);
    if (b) b.click();
  }, { capture: true, passive: true });

  // 表情面板：内容按电脑宽度排（540），按比例缩到屏幕里；搜索框默认不弹键盘，你点它才弹
  function fitEmoji() {
    var x = Array.prototype.find.call(document.querySelectorAll("input"), function (i) { return /表情|emoji/i.test((i.placeholder || "") + (i.getAttribute("aria-label") || "")) && i.getBoundingClientRect().width > 0; });
    if (!!x !== html.classList.contains("wat-emoji-open")) html.classList.toggle("wat-emoji-open", !!x);
    if (!x) return;
    if (!x.dataset.watIm) {
      x.dataset.watIm = "1";
      x.setAttribute("inputmode", "none");
      x.addEventListener("touchstart", function () { x.removeAttribute("inputmode"); }, true);
      x.addEventListener("blur", function () { x.setAttribute("inputmode", "none"); });
    }
    var app = x.closest('[role="application"]');
    if (!app) return;
    if (app.dataset.watZoom) {
      // 缩放后自己对齐：左边留 8px（translate 会跟着缩放，所以要除以比例）
      var kk = parseFloat(app.dataset.watZoom), rr = app.getBoundingClientRect();
      var sh = 8 - rr.left;
      if (Math.abs(sh) >= 1) {
        var cur = parseFloat(app.dataset.watZx || "0") + sh / kk;
        app.dataset.watZx = String(cur);
        app.style.setProperty("translate", cur + "px 0", "important");
      }
      return;
    }
    var cw = Math.min(app.clientWidth, window.innerWidth - 16), mx = 0;
    app.querySelectorAll('[role="row"], [role="listitem"]').forEach(function (r, i) { if (i < 12) mx = Math.max(mx, r.scrollWidth); });
    if (!cw || mx <= cw + 4) return;
    var k = Math.max(0.6, cw / (mx + 8));
    app.dataset.watZoom = String(k);
    app.dataset.watZx = String(parseFloat(app.dataset.watShift || "0"));
    app.style.setProperty("zoom", String(k));
    app.style.setProperty("width", Math.round(cw / k) + "px", "important");
    app.style.setProperty("max-width", "none", "important");
  }
  every(300, fitEmoji, 3000);

  // ---------- 聊天列表：记下每一行的号码（给跟进阶段标签、聊天顶部查号用） ----------
  var chatsMap = {}, chatsAt = 0, chatsN = -1;
  function normName(x) { return String(x || "").replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069\u00a0]/g, " ").replace(/\s+/g, " ").trim().toLowerCase(); }
  window.addEventListener("message", function (e) {
    if (e.source !== window || !e.data || e.data.__wat !== "chats-info") return;
    var m = {};
    (e.data.list || []).forEach(function (x) { m[normName(x.title)] = x.pn; });
    var more = Object.keys(m).length !== Object.keys(chatsMap).length;
    chatsMap = m;
    chatsN = (e.data.list || []).length;
    chatsAt = Date.now();
    if (more && !chatOpen && listBox) listBox.querySelectorAll(CELL).forEach(dressRow);
  });
  // 每一行：名字后面是中文名，头像角上是国旗，跟进中的客户带阶段标签。行一出现就写好，不会先空着再跳一下
  function put(box, cls, text, tag) {
    var x = box.querySelector(":scope > ." + cls);
    if (text === null) { if (x) x.remove(); return null; }
    if (!x) { x = document.createElement(tag || "span"); x.className = cls; box.appendChild(x); }
    if (x.textContent !== text) x.textContent = text;
    return x;
  }
  var strangers = {};
  function dressRow(cell) {
    var t = cell.querySelector('[data-testid="cell-frame-title"]'), s = t && (t.querySelector("span[title]") || t.querySelector('span[dir="auto"]'));
    if (!s || !s.parentElement) return;
    var name = s.getAttribute("title") || s.textContent, pn = chatsMap[normName(name)] || "", box = s.parentElement;
    if (!pn && chatsN !== 0 && (strangers[name] || 0) < 3 && Date.now() - chatsAt > 1500) { // 新来的客户：号码还没记下，马上问一次
      strangers[name] = (strangers[name] || 0) + 1;
      chatsAt = Date.now();
      window.postMessage({ __wat: "chats-req", reqId: chatsAt }, "*");
    }
    if (!box.dataset.watHolder) box.dataset.watHolder = "1";
    var zh = window.__watNameZh && !(window.__watNamesOff && window.__watNamesOff()) ? window.__watNameZh(name) : "";
    put(box, "wat-row-zh", zh || null);
    var meta = put(box, "wat-row-meta", pn ? "" : null);
    if (meta && meta.dataset.pn !== pn) { meta.dataset.pn = pn; meta.removeAttribute("data-stage"); }
    var face = cell.firstElementChild, pic = face && (face.querySelector("img, svg") || face.firstElementChild);
    while (pic && pic !== face && getComputedStyle(pic).position !== "relative") pic = pic.parentElement;
    if (pic && pic !== face) put(pic, "wat-flag", (pn && window.__watFlag && window.__watFlag(watTzCode(pn))) || null, "i");
  }
  function annotateList() {
    if (chatOpen) return;
    if (Date.now() - chatsAt > (chatsN > 0 ? 30000 : 3000)) { chatsAt = Date.now(); window.postMessage({ __wat: "chats-req", reqId: Date.now() }, "*"); }
    var pane = document.getElementById("pane-side");
    if (!pane) return;
    if (pane !== listBox) {
      listBox = pane;
      listWatch.disconnect();
      listWatch.observe(pane, { childList: true, subtree: true, attributes: true, attributeFilter: ["title"] });
    }
    pane.querySelectorAll(CELL).forEach(dressRow);
  }
  var CELL = '[data-testid="cell-frame-container"]', listBox = null;
  var listWatch = new MutationObserver(function (list) {
    var todo = new Set();
    list.forEach(function (x) {
      if (x.type === "attributes") { var c = x.target.closest(CELL); if (c) todo.add(c); return; }
      x.addedNodes.forEach(function (n) {
        if (n.nodeType !== 1 || /wat-/.test(n.className || "")) return;
        var own = n.closest(CELL);
        if (own) todo.add(own); else n.querySelectorAll(CELL).forEach(function (c) { todo.add(c); });
      });
    });
    todo.forEach(dressRow);
  });
  every(1200, annotateList, 20000);
  // 聊天顶部查不到号码时，用聊天列表里同名的那个
  window.__watPnByName = function (name) {
    var pn = chatsMap[normName(name)];
    if (!pn && Date.now() - chatsAt > 3000) { chatsAt = Date.now(); window.postMessage({ __wat: "chats-req", reqId: chatsAt }, "*"); }
    return pn || "";
  };

  // ---------- 打语音电话前：语音同传面板 ----------
  var VOICES = [
    ["clone", "我自己的声音", "通话里先学你的声音：第一句是标准音，之后就是你的声音。"],
    ["Tina", "温暖女声", ""], ["Serena", "温柔女声", ""], ["Maia", "知性女声", ""],
    ["Ethan", "阳光男声", ""], ["Andre", "沉稳男声", ""], ["Harvey", "低沉男声", ""]
  ];
  var QUICK = ["en", "ar", "fr", "es", "pt", "ru", "ur", "hi", "tr", "id", "ms"];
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
    var mute = typeof WAT_NO_VOICE !== "undefined" ? WAT_NO_VOICE : []; // 阿里云还不会说的语言
    if (lang === "zh" || mute.indexOf(lang) >= 0) lang = "en";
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
      var hero = el("div", "wat-sheet-hero");
      hero.append(el("span", "", "你说中文"), el("i", "", "→"), el("span", "", "客户听到" + langName(lang)));
      box.appendChild(hero);

      box.appendChild(el("div", "wat-sheet-label", "客户的语言"));
      var chips = el("div", "wat-chips");
      var codes = showAll ? (WAT_LANGS || []).map(function (l) { return l[0].split("-")[0]; }).filter(function (c, i, a) { return c !== "zh" && mute.indexOf(c) < 0 && a.indexOf(c) === i; }) : QUICK.slice();
      if (codes.indexOf(lang) < 0) codes.unshift(lang);
      codes.forEach(function (c) {
        var b = el("button", "wat-chip" + (c === lang ? " on" : ""), langName(c));
        b.type = "button";
        b.onclick = function () { lang = c; render(); };
        chips.appendChild(b);
      });
      if (!showAll) {
        var more = el("button", "wat-chip wat-chip-more", "更多…");
        more.type = "button";
        more.onclick = function () { showAll = true; render(); };
        chips.appendChild(more);
      }
      box.appendChild(chips);

      box.appendChild(el("div", "wat-sheet-label", "用谁的声音"));
      var list = el("div", "wat-chips two"), say = "";
      VOICES.forEach(function (v) {
        var b = el("button", "wat-chip" + (v[0] === voice ? " on" : ""), v[1]);
        b.type = "button";
        b.onclick = function () { voice = v[0]; render(); };
        list.appendChild(b);
        if (v[0] === voice) say = v[2];
      });
      box.appendChild(list);
      box.appendChild(el("div", "wat-sheet-foot", say + "只对这通电话有效，接通后自动开始。通话请戴耳机。"));

      var btns = el("div", "wat-sheet-btns");
      var direct = el("button", "wat-sheet-direct", "直接拨打"); direct.type = "button";
      direct.onclick = function () { go(true); };
      var call = el("button", "wat-sheet-call", "带同传拨打"); call.type = "button";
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
    var pre = el("pre", "wat-diag", snapshot());
    box.appendChild(pre);
    back.appendChild(box);
    back.addEventListener("click", function (e) { if (e.target === back) closeSheet(); });
    document.body.appendChild(back);
    sheet = back;
  }

  window.__watDiag = showDiag;

  // ---------- 右下角小齿轮：设置、通话记录、刷新（有外壳时收进「我的」，这里藏起来） ----------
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
  every(1500, ensureGear, 8000);
})();
