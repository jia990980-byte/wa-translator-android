  // ========== Messenger（Facebook 公司主页收件箱）和飞机（Telegram 网页版 K）==========
  // 网页的类名经常变，所以按「长什么样、在哪里」来认：输入框在下面，消息是它上面带底色的圆角气泡，靠右的是自己发的。
  // 前面接了 shell.js 里的弹窗和报价换算（见 scripts/prepare.js），S / save / refreshCinfo 在那里用到
  var ipc = env.ipc, TG = env.site === "tg"; // 飞机的网页是公开源码，类名固定，直接按名字找
  var tgAt = function (q) { return document.querySelector(".chat.active " + q); };
  var L = Object.assign({}, WAT_DEFAULTS);
  var FB = { fbLangs: {}, fbCur: {}, fbSent: {} };
  var ready = false, busy = false, strayed = false, lastTranslated = "", passUntil = 0, auto = { key: "", lang: "" };
  var HAN = /[\u4e00-\u9fff]/;
  var langName = function (c) { return watLangLabel(c) || c; };
  var norm = function (t) { return String(t || "").replace(/[\s\u200b\ufeff]+/g, " ").trim().toLowerCase(); };
  var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  var ask = function (m) { return new Promise(function (ok) { rt.sendMessage(m, ok); }); };
  var isInbox = function () { return TG ? !!document.querySelector(".chatlist-chat") : /(^|\.)facebook\.com$/.test(location.hostname) && /\/(inbox|messages)(\/|$)/.test(location.pathname); };
  var ours = function (e) { return !!(e.closest && e.closest(".wat-fb, .wsh-mask, .wat-toast")); };

  var toastTimer = 0;
  window.__watApi = { toast: function (m, bad) {
    var t = document.querySelector(".wat-toast");
    if (!t) { t = el("div", "wat-toast"); t.setAttribute("role", "status"); document.body.appendChild(t); }
    t.textContent = m;
    t.classList.toggle("wat-toast-error", !!bad);
    t.classList.add("wat-show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove("wat-show"); }, bad ? 6000 : 2600);
  } };

  store.get(Object.assign({}, WAT_DEFAULTS, S, FB), function (s) {
    for (var k in s) { if (k in FB) FB[k] = s[k] || {}; if (k in S) S[k] = s[k] == null ? S[k] : s[k]; if (k in L) L[k] = s[k]; }
    ready = true;
    look();
    scan();
    setTimeout(function () { getRates(); getLow(); }, 3000);
  });
  chrome.storage.onChanged.addListener(function (ch) {
    var again = false;
    for (var k in ch) {
      var v = ch[k].newValue;
      if (k in FB) FB[k] = v || {};
      if (k in S) S[k] = v;
      if (k in L) L[k] = v;
      if (/^(incomingLang|autoTranslate|translateOwn|aliKey|aliWorkspace|mtModel)$/.test(k)) again = true;
    }
    look();
    if (again) document.querySelectorAll(".wat-fb").forEach(function (x) { if (x._b) x.remove(); });
    scan();
  });
  function look() {
    var c = /^#[0-9a-f]{6}$/i.test(L.transColor || "") ? L.transColor : "";
    if (c) html.style.setProperty("--fb-zh", c); else html.style.removeProperty("--fb-zh");
  }

  // ---------- 认页面 ----------
  var seen = function (e) { var r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 ? r : null; };
  var labelOf = function (e) { return [e.getAttribute("aria-label"), e.getAttribute("placeholder"), e.getAttribute("aria-placeholder"), e.getAttribute("data-placeholder"), e.getAttribute("title")].filter(Boolean).join(" "); };
  // 「通过 Messenger 回复…」有时不是写在输入框上，而是旁边的一行灰字，一打字就没了：认出来一次就记住
  var known = new WeakSet();
  function hint(e) {
    if (known.has(e)) return true;
    for (var n = e, i = 0; n && i < 5; n = n.parentElement, i++) {
      var t = n.textContent.trim();
      if (t.length > 60) return false;
      if (/messenger|instagram|whatsapp|reply|回复|回覆|répon|respond|رد/i.test(t) && !/备注|備註|note|评论|comment/i.test(t)) { known.add(e); return true; }
    }
    return false;
  }
  function composer() {
    if (TG) { var e0 = tgAt('.input-message-input[contenteditable="true"]:not(.input-field-input-fake)'); return e0 && seen(e0) ? e0 : null; }
    if (!isInbox()) return null;
    var best = null, top = 0;
    document.querySelectorAll('[contenteditable="true"], textarea').forEach(function (e) {
      var r = !ours(e) && seen(e);
      if (!r || r.width < 160 || r.bottom < innerHeight * 0.45 || r.top > innerHeight) return;
      var t = labelOf(e), hit = /messag|messenger|repl(y|ies)|respond|回复|回覆|消息|訊息|信息|mensaje|mensagem|répon/i.test(t) || hint(e), wide = r.width / innerWidth;
      if (/\bnote|label|search|comment|备注|備註|标签|標籤|搜索|搜尋|评论|留言|笔记/i.test(t) || (!hit && wide < 0.26)) return;
      var n = (hit ? 5 : 0) + wide * 4 + r.bottom / innerHeight * 2;
      if (n > top) { top = n; best = e; }
    });
    return best;
  }
  // 聊天这一栏：strip 是输入框那一条（给出左右边界），col 是整栏
  function layout(c) {
    var strip = c, n = c.parentElement;
    for (; n && n !== document.body; n = n.parentElement) {
      if (n.getBoundingClientRect().height > innerHeight * 0.55) break;
      strip = n;
    }
    var r = strip.getBoundingClientRect();
    return { col: n || document.body, strip: strip, left: r.left, right: r.right, top: c.getBoundingClientRect().top };
  }
  var painted = function (e) {
    var s = getComputedStyle(e);
    if (parseFloat(s.borderTopLeftRadius) < 8 && parseFloat(s.borderBottomRightRadius) < 8 && parseFloat(s.borderTopRightRadius) < 8) return false;
    if (/gradient/.test(s.backgroundImage)) return true;
    var m = (s.backgroundColor.match(/[\d.]+/g) || []).map(Number);
    return m.length === 3 || m[3] > 0.04;
  };
  function tgBubbles() {
    return [].map.call(document.querySelectorAll(".chat.active .bubble[data-mid]:not(.service)"), function (b) {
      var m = b.querySelector(".message"), r = m && seen(m);
      return r && { el: m, r: r, mine: b.classList.contains("is-out") };
    }).filter(Boolean);
  }
  // 飞机的一条消息里，文字在最前面，后面跟着时间、回应、文件、网页预览
  function tgText(m) {
    var t = m.querySelector(".translatable-message");
    if (t) return t.innerText.trim();
    var s = "";
    for (var n = m.firstChild; n; n = n.nextSibling) {
      if (n.nodeType === 3) s += n.nodeValue;
      else if (n.nodeType === 1) {
        if (n.matches(".time, .wat-fb, div, reactions-element, .clearfix")) break;
        s += n.tagName === "BR" ? "\n" : n.tagName === "IMG" ? n.alt || "" : n.innerText;
      }
    }
    return s.trim();
  }
  function bubbles(c) {
    if (TG) return tgBubbles();
    var lay = layout(c), out = [], done = new Set(), W = lay.right - lay.left;
    var walk = document.createTreeWalker(lay.col, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      var t = walk.currentNode, p = t.parentElement;
      if (!t.nodeValue.trim() || !p || ours(p) || lay.strip.contains(p)) continue;
      var b = null;
      for (var n = p, i = 0; n && n !== lay.col && i < 14; n = n.parentElement, i++) {
        if (done.has(n)) { b = null; break; }
        if (/^(BUTTON|TIME|H1|H2|H3|H4|HEADER|NAV|STYLE|SCRIPT)$/.test(n.tagName) || /^(button|heading|navigation|tab|menuitem)$/.test(n.getAttribute("role") || "")) break;
        if (painted(n)) { b = n; break; }
      }
      if (!b || done.has(b)) continue;
      var r = seen(b);
      if (!r || r.width > W * 0.92 || r.bottom > lay.top + 4 || r.left < lay.left - 4 || r.right > lay.right + 4 || b.contains(c)) continue;
      if (r.width < 48 && Math.abs(r.width - r.height) < 3) continue; // 圆头像里的字母
      done.add(b);
      out.push({ el: b, r: r, mine: r.left - lay.left > lay.right - r.right });
    }
    return out;
  }
  // 气泡里装着全部文字的那一层
  function textEl(b) {
    var n = b;
    for (;;) {
      var kids = [].filter.call(n.childNodes, function (x) { return x.textContent.trim() && !(x.nodeType === 1 && x.matches(".wat-fb")); });
      if (kids.length !== 1 || kids[0].nodeType !== 1) return n;
      n = kids[0];
    }
  }
  var slotOf = function (b) { return b.querySelector(".wat-fb"); };
  function rawText(b) { // 不含我们加的字
    var s = slotOf(b);
    if (s && s.dataset.sig === b.textContent.length - s.textContent.length + ":" + s.dataset.head) return s._src;
    if (TG) return tgText(b);
    var t = textEl(b);
    if (s) s.hidden = true;
    var x = (t.innerText || t.textContent).trim();
    if (s) s.hidden = false;
    return x;
  }

  // ---------- 当前客户 ----------
  function chatId() {
    if (TG) { var p = tgAt(".chat-info .peer-title[data-peer-id]"); return p ? "tg:" + p.dataset.peerId + (p.dataset.threadId ? "_" + p.dataset.threadId : "") : ""; }
    var q = new URLSearchParams(location.search), id = q.get("selected_item_id") || (/\/messages\/(?:e2ee\/)?t\/([^/]+)/.exec(location.pathname) || [])[1] || "";
    return id ? "fb:" + id : "";
  }
  function chatName(c) {
    if (TG) { var p = tgAt(".chat-info .peer-title"); return p ? p.textContent.trim().slice(0, 60) : ""; }
    var lay = layout(c), top = lay.col.getBoundingClientRect().top, w = document.createTreeWalker(lay.col, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) {
      var p = w.currentNode.parentElement, t = w.currentNode.nodeValue.trim();
      if (!t || !p || ours(p) || /^(STYLE|SCRIPT)$/.test(p.tagName)) continue;
      var r = p.getBoundingClientRect();
      if (r.top > top + 130) break;
      if (r.width && r.left >= lay.left - 4 && r.right <= lay.right + 4 && parseFloat(getComputedStyle(p).fontSize) >= 13) return t.slice(0, 60);
    }
    return "";
  }
  function now() {
    var c = composer();
    if (!c) return null;
    var name = chatName(c), id = chatId();
    return { c: c, name: name, key: id || (name && !TG ? "fb-n:" + name : "") };
  }
  function refreshCinfo() { var x = now(); return Promise.resolve({ key: x ? x.key : "", pn: "", title: x ? x.name : "" }); }

  function custTexts(c, max) {
    return bubbles(c).filter(function (b) { return !b.mine; }).reverse().map(function (b) { return rawText(b.el); })
      .filter(function (t) { return t && t.replace(/[\s\p{P}\p{S}\d]/gu, "").length >= 3; }).slice(0, max);
  }
  // 翻成什么语言：给这个客户选过的 → 设置里固定的 → 看客户最近发来的消息
  async function target(x) {
    if (x.key && FB.fbLangs[x.key]) return FB.fbLangs[x.key];
    if (L.outgoingLang && L.outgoingLang !== "auto") return L.outgoingLang;
    var texts = custTexts(x.c, 3);
    if (!texts.length) return auto.key === x.key ? auto.lang : "";
    var r = await ask({ type: "detect", text: texts.join("\n").slice(0, 400) });
    if (r && r.ok && r.lang) auto = { key: x.key, lang: r.lang };
    return auto.key === x.key ? auto.lang : "";
  }

  // ---------- 收到的消息：下面显示中文 ----------
  var jobs = [], running = 0;
  function pump() {
    while (running < 3 && jobs.length) {
      var j = jobs.shift();
      if (!j.slot.isConnected) continue;
      running++;
      run(j).finally(function () { running--; pump(); });
    }
  }
  async function run(j) {
    var r = await ask({ type: "translate", text: j.text, target: L.incomingLang, context: j.context });
    if (!j.slot.isConnected) return;
    if (!r || !r.ok) {
      j.slot.textContent = "";
      j.slot.append(el("span", "wat-fb-err", "没翻出来：" + ((r && r.error) || "网络没有反应") + " "), btn("wat-fb-btn", "重试", function () { j.slot.textContent = "翻译中…"; jobs.push(j); pump(); }));
      j.slot.dataset.head = "e";
      return sign(j.slot);
    }
    var t = (r.translated || "").trim(), a = String(r.detected || "").toLowerCase().split("-")[0], b = String(L.incomingLang).toLowerCase().split("-")[0];
    show(j.slot, !t || (a === b && a !== "zh") || norm(t) === norm(j.text) ? "" : t);
  }
  function show(slot, t) {
    slot.textContent = "";
    slot.classList.toggle("none", !t);
    if (t) slot.appendChild(el("div", "wat-fb-zh", t));
    sign(slot);
  }
  function sign(slot) {
    var b = slot._b;
    slot.dataset.head = slot.dataset.head || "";
    slot.dataset.sig = b.textContent.length - slot.textContent.length + ":" + slot.dataset.head;
  }
  function scan() {
    if (!ready) return;
    var x = now();
    tell(x);
    if (!x) return;
    var list = bubbles(x.c), lines = [];
    list.forEach(function (b) {
      var s = slotOf(b.el), text = rawText(b.el);
      if (text) lines.push({ me: b.mine, text: text.slice(0, 200) });
      if (s && s._src === text) return;
      if (s) s.remove();
      if (!text || b.r.bottom < -600 || !/\p{L}/u.test(text)) return;
      if (/^(https?:\/\/|www\.)\S+$/i.test(text)) return;
      if (b.mine && !L.translateOwn) return;
      var known = b.mine && FB.fbSent[norm(text)];
      if (!known && b.mine && HAN.test(text)) return;
      if (!known && /^zh/i.test(L.incomingLang) && (text.match(/[\u4e00-\u9fff]/g) || []).length > text.length * 0.5) return;
      s = el("div", "wat-fb" + (b.mine ? " mine" : ""));
      s._b = b.el;
      s._src = text;
      if (TG) b.el.insertBefore(s, [].find.call(b.el.children, function (n) { return n.matches(".time, reactions-element, .clearfix"); }) || null);
      else textEl(b.el).appendChild(s);
      if (known) return show(s, known);
      var job = { slot: s, text: text, context: { lines: lines.slice(-7, -1), quote: "", me: b.mine } };
      if (!L.autoTranslate) { s.appendChild(btn("wat-fb-btn", "翻译", function () { s.textContent = "翻译中…"; jobs.push(job); pump(); })); return sign(s); }
      s.textContent = "翻译中…";
      sign(s);
      jobs.push(job);
    });
    jobs.reverse(); // 最新的先翻
    pump();
  }

  // ---------- 发送 ----------
  var isArea = function (c) { return c.tagName === "TEXTAREA"; };
  var getText = function (c) { return (isArea(c) ? c.value : c.innerText.replace(/\n\n/g, "\n")).replace(/[\u200b\ufeff]/g, "").trim(); };
  async function write(c, text) {
    if (isArea(c)) {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set.call(c, text);
      c.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }));
      await sleep(60);
      return norm(getText(c)) === norm(text);
    }
    // 不同的编辑器认的写法不一样：一种不行换一种
    for (var way = 0; way < 2; way++) {
      for (var i = 0; i < 3 && getText(c); i++) {
        c.focus();
        var sel = getSelection(), g = document.createRange();
        g.selectNodeContents(c);
        sel.removeAllRanges();
        sel.addRange(g);
        await sleep(40);
        if (i % 2) c.dispatchEvent(new InputEvent("beforeinput", { inputType: "deleteContentBackward", bubbles: true, cancelable: true }));
        else document.execCommand("delete");
        await sleep(50);
      }
      if (getText(c)) continue;
      c.focus();
      if (!way) {
        var rows = text.split("\n");
        for (var k = 0; k < rows.length; k++) {
          if (k) { document.execCommand("insertLineBreak"); await sleep(20); }
          if (rows[k]) { document.execCommand("insertText", false, rows[k]); await sleep(20); }
        }
      } else {
        var d = new DataTransfer();
        d.setData("text/plain", text);
        c.dispatchEvent(new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: d }));
      }
      await sleep(80);
      if (norm(getText(c)) === norm(text)) return true;
    }
    return false;
  }
  function sendButton(c) {
    if (TG) { var q0 = tgAt(".btn-send.send"); return q0 && seen(q0) && q0.getAttribute("aria-disabled") !== "true" ? q0 : null; }
    var lay = layout(c), r = c.getBoundingClientRect();
    return [].filter.call(document.querySelectorAll('button, [role="button"]'), function (b) {
      var q = !ours(b) && seen(b);
      if (!q || q.left < r.left + r.width * 0.4 || q.right > lay.right + 8 || q.top < r.top - 60 || q.bottom > r.bottom + 120) return false;
      if (b.disabled || b.getAttribute("aria-disabled") === "true") return false;
      return [labelOf(b), b.textContent].some(function (t) { return /^(press enter to )?(send|发送|傳送|按 ?enter ?键?发送|enviar|envoyer|إرسال)( ?(message|reply|消息|訊息))?$/i.test(t.trim()); });
    })[0] || null;
  }
  async function fire(c) {
    passUntil = Date.now() + 1500;
    var b = sendButton(c);
    if (b) b.click(); else { c.focus(); ipc.send("fb-enter"); } // 没有认出发送按钮，就由程序真的按一下回车
    for (var i = 0; i < 15; i++) { await sleep(120); if (!c.isConnected || !getText(c)) { passUntil = 0; return true; } }
    passUntil = 0;
    return false;
  }
  function confirmSend(source, t, why) {
    return new Promise(function (ok) {
      var done = false, end = function (v) { if (!done) { done = true; s.close(true); ok(v); } };
      var s = openSheet({ title: why, left: "先不发", onClose: function () { if (!done) { done = true; ok(false); } } });
      var card = el("div", "wsh-card");
      card.append(el("div", "wat-fb-cmp", "中文：" + source), el("div", "wat-fb-cmp", "译文：" + t));
      s.body.append(card, btn("wsh-primary", "没问题，发出去", function () { end(true); }), btn("wsh-ghost", "先不发，我改一下", function () { end(false); }));
    });
  }
  async function go(x) {
    if (busy) return;
    var text = getText(x.c);
    if (!text) return;
    busy = true;
    strayed = false;
    toast("翻译中…");
    // 等翻译的时候要是切到了别的客户，绝不能写进去
    var same = function () { var y = now(); return !strayed && !!y && y.key === x.key && (x.key || y.c === x.c) && (chatId() || y.name === x.name) && y.c === x.c && x.c.isConnected; };
    try {
      var to = await target(x);
      if (!to) throw new Error("还不知道客户用什么语言，先在上面选「译成」");
      if (/^zh/i.test(to)) { if (same()) { lastTranslated = text; if (await fire(x.c)) toast("客户用中文，已按原文发送"); } return; }
      var source = await window.__watPrice(text);
      if (source === null) return toast("已取消，消息没有发送");
      if (!same()) throw new Error("你换了客户，这条没有发");
      toast("翻译中…");
      var r = await ask({ type: "translate", text: source, target: to });
      if (!r || !r.ok) throw new Error((r && r.error) || "网络没有反应");
      var t = (r.translated || "").trim();
      if (!t) throw new Error("翻译结果是空的");
      if (!same()) throw new Error("你换了客户，这条没有发");
      if (getText(x.c) !== text) throw new Error("翻译时你又改了内容，再按一次回车");
      var odd = L.numberCheck !== false && watCompareNumbers(source, t) ? "数字好像对不上" : HAN.test(t) && !/^ja/i.test(to) ? "译文里还有中文" : "";
      if (odd && !(await confirmSend(source, t, odd))) return toast("没有发送，原文还在输入框里");
      if (!same()) throw new Error("你换了客户，这条没有发");
      if (!(await write(x.c, t))) { await write(x.c, text); throw new Error("译文放不进输入框"); }
      if (!same()) throw new Error("你换了客户，这条没有发");
      var m = Object.assign({}, FB.fbSent), ks = Object.keys(m);
      if (ks.length > 400) ks.slice(0, 100).forEach(function (k) { delete m[k]; });
      m[norm(t)] = source;
      FB.fbSent = m;
      store.set({ fbSent: m });
      lastTranslated = t;
      if (S.previewFirst) return toast("已翻译成" + langName(to) + "，看没问题再按一次回车");
      if (await fire(x.c)) { lastTranslated = ""; toast("已翻译成" + langName(to) + "并发送"); }
      else toast("已翻译成" + langName(to) + "，还没发出去，请点一下发送", true);
    } catch (e) { toast(e.message + "（没有发送）", true); } finally { busy = false; setTimeout(scan, 400); }
  }
  // 翻译的时候用户点了别处（比如左边另一个客户）：网页可能还没换过去，这条就不发了
  window.addEventListener("mousedown", function (e) {
    if (!busy || !e.isTrusted || !e.target.closest || e.target.closest(".wsh-mask, .wat-toast")) return;
    var c = composer();
    if (TG ? !e.target.closest(".chat.active") : !c || !layout(c).col.contains(e.target)) strayed = true;
  }, true);
  // 按回车或点发送：输入框里是还没翻译的字，就先拦下来翻译
  function mustTranslate(x) {
    var t = getText(x.c);
    return !!t && L.enterTranslate && Date.now() > passUntil && !(lastTranslated && norm(t) === norm(lastTranslated)) && /\p{L}/u.test(t);
  }
  window.addEventListener("keydown", function (e) {
    if (e.key !== "Enter" || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey || e.isComposing || e.keyCode === 229 || !e.isTrusted || Date.now() < passUntil) return; // passUntil 之内是程序自己按的回车
    var x = now();
    if (!x || !(x.c === e.target || x.c.contains(e.target))) return;
    if (!busy && !mustTranslate(x)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    go(x);
  }, true);
  window.addEventListener("click", function (e) {
    if (!e.isTrusted || !e.target.closest) return;
    var b = e.target.closest('button, [role="button"]'), x = b && !ours(b) && now();
    if (!x || b !== sendButton(x.c) || (!busy && !mustTranslate(x))) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    go(x);
  }, true);

  // ---------- 和顶部那一栏互通 ----------
  var told = "";
  function tell(x) {
    var st = { inbox: isInbox(), chat: !!x, name: x ? x.name : "", lang: x ? FB.fbLangs[x.key] || "" : "", auto: x && auto.key === x.key ? auto.lang : "", fixed: L.outgoingLang !== "auto" ? L.outgoingLang : "",
      cur: curFor(x ? x.key : ""), on: !!L.autoTranslate, noKey: !L.aliKey };
    var j = JSON.stringify(st);
    if (j === told) return;
    told = j;
    ipc.send("fb-state", st);
    if (x && !st.lang && !st.auto && !st.fixed && ready && !st.noKey) target(x).then(function (l) { if (l) { told = ""; tell(now()); } });
  }
  ipc.on("fb-do", function (_, a, v) {
    var x = now();
    if (a === "hello") { told = ""; ipc.send("fb-curs", CURS); return tell(x); }
    if (a === "auto") return store.set({ autoTranslate: !!v });
    if (a === "diag") return ipc.send("fb-diag", diag());
    if (!x || !x.key) return toast("先打开一个客户的聊天", true);
    var k = a === "lang" ? "fbLangs" : "fbCur", m = Object.assign({}, FB[k]);
    if (v) m[x.key] = v; else delete m[x.key];
    FB[k] = m;
    var o = {};
    o[k] = m;
    store.set(o);
    told = "";
    tell(x);
  });

  // 界面信息：只有排版，不含聊天文字和客户名字
  function diag() {
    var d = function (e) { var s = getComputedStyle(e), r = e.getBoundingClientRect(); return e.tagName.toLowerCase() + (e.getAttribute("role") ? "[" + e.getAttribute("role") + "]" : "") + " " + [r.left, r.top, r.width, r.height].map(Math.round).join(",") + " 圆角" + s.borderTopLeftRadius + " 底" + s.backgroundColor.replace(/\s/g, "") + " " + s.display; };
    var up = function (e, n) { var a = []; for (; e && e !== document.body && n--; e = e.parentElement) a.push(d(e)); return a.join("\n    "); };
    var c = composer(), out = ["窗口 " + innerWidth + "x" + innerHeight, "页面 " + location.hostname + location.pathname, "参数 " + Array.from(new URLSearchParams(location.search).keys()).join(",")];
    out.push("能打字的地方：");
    document.querySelectorAll('[contenteditable="true"], textarea').forEach(function (e) { if (!ours(e)) out.push("  " + d(e) + " 名称=" + labelOf(e).slice(0, 40)); });
    if (!c) return out.concat("没认出输入框").join("\n");
    out.push("输入框：\n    " + up(c, 12), "发送按钮：" + (sendButton(c) ? d(sendButton(c)) : "没认出"));
    var bs = bubbles(c);
    out.push("认出气泡 " + bs.length + " 个，自己的 " + bs.filter(function (b) { return b.mine; }).length + " 个");
    bs.slice(-3).forEach(function (b) { out.push("  " + (b.mine ? "我" : "客户") + "\n    " + up(textEl(b.el), 10)); });
    if (!bs.length) {
      var lay = layout(c), w = document.createTreeWalker(lay.col, NodeFilter.SHOW_TEXT), all = [];
      while (w.nextNode()) if (w.currentNode.nodeValue.trim() && !lay.strip.contains(w.currentNode)) all.push(w.currentNode.parentElement);
      all.slice(-4).forEach(function (e) { out.push("  有字的地方\n    " + up(e, 10)); });
    }
    return out.join("\n");
  }

  var timer = 0;
  var start = function () {
    html.dataset.watFb = "1";
    new MutationObserver(function (l) {
      if (timer || !l.some(function (m) { return !(m.target.nodeType === 1 ? ours(m.target) : ours(m.target.parentElement || document.body)); })) return;
      timer = setTimeout(function () { timer = 0; scan(); }, 350);
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
    setInterval(scan, 2000); // 换客户、滚动时网页不一定有改动
  };
  if (document.body) start(); else document.addEventListener("DOMContentLoaded", start);
