// 通话记录页面：列出保存的同传通话，显示 AI 总结和双语字幕，可复制、导出、删除、重新总结
(() => {
  const $ = (id) => document.getElementById(id);
  const pad = (n) => String(n).padStart(2, "0");
  const fmtTime = (ms) => { const d = new Date(ms); return (d.getMonth() + 1) + "/" + d.getDate() + " " + pad(d.getHours()) + ":" + pad(d.getMinutes()); };
  const fmtClock = (ms) => { const d = new Date(ms); return pad(d.getHours()) + ":" + pad(d.getMinutes()) + ":" + pad(d.getSeconds()); };
  const fmtDur = (a, b) => { const s = Math.max(0, Math.round((b - a) / 1000)); return s >= 60 ? Math.round(s / 60) + " 分钟" : s + " 秒"; };
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const FIELDS = [["need", "客户要"], ["qty", "数量"], ["price", "价格"], ["todo", "要做的"], ["other", "其他"]];

  // 以前的版本会存下两边都是空的句子（界面上是「…」），不要
  const said = (rec) => (rec.lines || []).filter((l) => l.src || l.trans);

  let logs = [];
  let current = null; // null：刚打开，默认展开最新一条；""：全部收起

  function toast(t) {
    const x = $("toast");
    x.textContent = t;
    x.classList.add("show");
    clearTimeout(toast.t);
    toast.t = setTimeout(() => x.classList.remove("show"), 1800);
  }

  function title(rec) {
    const who = rec.name || (rec.pn ? "+" + rec.pn : "未知客户");
    return who + (rec.country ? " · " + rec.country : "");
  }

  function summaryText(rec) {
    if (!rec.summary) return "";
    return FIELDS.filter(([k]) => rec.summary[k]).map(([k, label]) => label + "：" + rec.summary[k]).join("\n");
  }

  function fullText(rec) {
    const head = title(rec) + "\n" + fmtTime(rec.start) + "，时长 " + fmtDur(rec.start, rec.end || rec.start);
    const sum = summaryText(rec);
    const lines = said(rec).map((l) => "[" + fmtClock(l.t) + "] " + (l.kind === "mine" ? "我：" + l.src + "\n    → " + (l.miss ? "（这句客户没听到）" : l.trans) : "客户：" + l.src + "\n    → 中文：" + l.trans)).join("\n");
    return head + (sum ? "\n\n【AI 总结】\n" + sum : "") + "\n\n【双语字幕】\n" + lines + "\n" + (rec.tech ? "\n（同传情况：" + rec.tech + "）\n" : "");
  }

  const COLORS = [["#dcebff", "#1450c4"], ["#ebe4ff", "#5b39c4"], ["#d6f3ef", "#0b6f68"], ["#ffecd2", "#9a5200"], ["#ffe1e4", "#b3263a"], ["#dff3dc", "#22712f"]];
  function avatar(rec) {
    const key = rec.name || rec.pn || rec.id || "?";
    let h = 0;
    for (const c of String(key)) h = (h * 31 + c.codePointAt(0)) >>> 0;
    const a = el("div", "ava", rec.name ? Array.from(rec.name.trim())[0].toUpperCase() : "客");
    a.style.background = COLORS[h % COLORS.length][0];
    a.style.color = COLORS[h % COLORS.length][1];
    return a;
  }

  function detail(rec) {
    const box = el("div", "body");
    if (rec.summary) {
      const tiles = el("div", "tiles");
      const have = FIELDS.filter(([k]) => rec.summary[k]);
      const main = have.filter(([k]) => k !== "other");
      for (const [k, label] of have) {
        const d = el("div", "tile " + k);
        // 格子是两列：落单的最后一格占满整行
        if (k !== "other" && main.length % 2 === 1 && main[main.length - 1][0] === k) d.classList.add("wide");
        d.append(el("small", null, label), document.createTextNode(rec.summary[k]));
        tiles.append(d);
      }
      box.append(tiles);
    } else if (rec.summaryError) {
      box.append(el("div", "state", "总结失败：" + rec.summaryError));
    } else {
      box.append(el("div", "state", "正在生成总结……如果一直没有，点下面的「重新总结」。"));
    }

    const act = el("div", "actions");
    const copy = el("button", "primary", "复制总结");
    copy.type = "button";
    copy.disabled = !rec.summary;
    copy.addEventListener("click", async () => { await navigator.clipboard.writeText(title(rec) + "\n" + summaryText(rec)); toast("已复制总结"); });
    const exp = el("button", null, "分享全文");
    exp.type = "button";
    exp.addEventListener("click", () => { window.WatShare.share(fullText(rec)); });
    const redo = el("button", null, "重新总结");
    redo.type = "button";
    redo.addEventListener("click", () => {
      redo.disabled = true;
      redo.textContent = "总结中…";
      chrome.runtime.sendMessage({ type: "call-summary", id: rec.id }, (r) => {
        void chrome.runtime.lastError;
        redo.disabled = false;
        redo.textContent = "重新总结";
        toast(r && r.ok ? "总结已更新" : "总结失败：" + ((r && r.error) || "没有响应"));
      });
    });
    const del = el("button", "danger", "删除");
    del.type = "button";
    del.addEventListener("click", async () => {
      if (del.dataset.confirm !== "1") { del.dataset.confirm = "1"; del.textContent = "再点一次确认删除"; setTimeout(() => { del.dataset.confirm = ""; del.textContent = "删除"; }, 3000); return; }
      logs = logs.filter((x) => x.id !== rec.id);
      await chrome.storage.local.set({ callLogs: logs });
      current = "";
      toast("已删除");
      render();
    });
    act.append(copy, exp, redo, del);
    box.append(act);

    const talk = el("div", "talk");
    for (const l of said(rec)) {
      const mine = l.kind === "mine";
      const row = el("div", "say" + (mine ? " mine" : ""));
      // 大字是中文：客户那句看译文，我这句看原话
      const zh = mine ? l.src : l.trans, orig = l.miss ? "这句客户没听到" : mine ? l.trans : l.src;
      if (zh) row.append(el("div", "zh", zh));
      if (orig) row.append(el("div", "orig" + (l.miss ? " miss" : ""), orig));
      row.append(el("div", "time", fmtClock(l.t)));
      talk.append(row);
    }
    box.append(talk);
    return box;
  }

  function render() {
    const list = $("list");
    list.textContent = "";
    if (!logs.length) {
      const e = el("div", "empty");
      const b1 = el("div", "b b1", "Hello, is this the luggage factory?");
      const b2 = el("div", "b b2", "你好，是做箱包的工厂吗？");
      e.append(b1, document.createElement("br"), b2, el("p", null, "还没有通话记录。用通话同传打一次电话，这里就会出现字幕和总结。"));
      list.append(e);
      return;
    }
    for (const rec of logs) {
      const open = rec.id === current;
      const card = el("div", "card" + (open ? " open" : ""));
      const top = el("button", "top");
      top.type = "button";
      top.setAttribute("aria-expanded", open ? "true" : "false");
      const who = el("div", "who");
      who.append(el("div", "name", rec.name || (rec.pn ? "+" + rec.pn : "未知客户")), el("div", "meta", (rec.country ? rec.country + "，" : "") + fmtTime(rec.start) + "，" + fmtDur(rec.start, rec.end || rec.start) + "，" + said(rec).length + " 句"));
      const peek = rec.summary && (rec.summary.need || rec.summary.todo);
      if (!open && peek) who.append(el("div", "peek", peek));
      top.append(avatar(rec), who, el("span", "chev"));
      top.addEventListener("click", () => { current = open ? "" : rec.id; render(); });
      card.append(top);
      if (open) card.append(detail(rec));
      list.append(card);
    }
  }

  function load() {
    chrome.storage.local.get({ callLogs: [] }, (s) => {
      logs = s.callLogs || [];
      if (current === null || (current && !logs.find((x) => x.id === current))) current = logs[0] ? logs[0].id : null;
      render();
    });
  }
  chrome.storage.onChanged.addListener((ch) => { if (ch.callLogs) load(); });
  load();
})();
