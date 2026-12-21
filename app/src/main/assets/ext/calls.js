// 通话记录页面：列出保存的同传通话，显示 AI 总结和双语字幕，可复制、导出、删除、重新总结
(() => {
  const $ = (id) => document.getElementById(id);
  const pad = (n) => String(n).padStart(2, "0");
  const fmtTime = (ms) => { const d = new Date(ms); return (d.getMonth() + 1) + "/" + d.getDate() + " " + pad(d.getHours()) + ":" + pad(d.getMinutes()); };
  const fmtClock = (ms) => { const d = new Date(ms); return pad(d.getHours()) + ":" + pad(d.getMinutes()) + ":" + pad(d.getSeconds()); };
  const fmtDur = (a, b) => { const s = Math.max(0, Math.round((b - a) / 1000)); return s >= 60 ? Math.round(s / 60) + " 分钟" : s + " 秒"; };
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const FIELDS = [["need", "客户要"], ["qty", "数量"], ["price", "价格"], ["todo", "要做的"], ["other", "其他"]];

  let logs = [];
  let current = "";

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
    const lines = rec.lines.map((l) => "[" + fmtClock(l.t) + "] " + (l.kind === "mine" ? "我：" + l.src + "\n    → " + l.trans : "客户：" + l.src + "\n    → 中文：" + l.trans)).join("\n");
    return head + (sum ? "\n\n【AI 总结】\n" + sum : "") + "\n\n【双语字幕】\n" + lines + "\n";
  }

  function renderList() {
    const list = $("list");
    list.textContent = "";
    if (!logs.length) { list.append(el("div", "empty", "暂无记录")); return; }
    for (const rec of logs) {
      const b = el("button");
      b.type = "button";
      b.setAttribute("aria-current", rec.id === current ? "true" : "false");
      b.append(el("div", "li-name", title(rec)), el("div", "li-meta", fmtTime(rec.start) + " · " + fmtDur(rec.start, rec.end || rec.start) + " · " + rec.lines.length + " 句"));
      b.addEventListener("click", () => { current = rec.id; render(); });
      list.append(b);
    }
  }

  function renderDetail() {
    const box = $("detail");
    box.textContent = "";
    const rec = logs.find((x) => x.id === current);
    if (!rec) { box.append(el("div", "empty", logs.length ? "在左边选一次通话" : "还没有通话记录。用语音同传打一次电话后，这里会出现记录。")); return; }

    const head = el("div", "head");
    head.append(el("h2", null, title(rec)), el("span", "muted", fmtTime(rec.start) + " · " + fmtDur(rec.start, rec.end || rec.start)));
    box.append(head);

    const sum = el("div", "sum");
    sum.append(el("h3", null, "AI 总结"));
    if (rec.summary) {
      for (const [k, label] of FIELDS) {
        if (!rec.summary[k]) continue;
        const d = el("div");
        d.append(el("b", null, label + "："), document.createTextNode(rec.summary[k]));
        sum.append(d);
      }
    } else if (rec.summaryError) {
      sum.append(el("div", null, "总结失败：" + rec.summaryError));
    } else {
      sum.append(el("div", "muted", "正在生成总结……（如果一直没有，点下面的「重新总结」）"));
    }
    box.append(sum);

    const act = el("div", "actions");
    const copy = el("button", "primary", "复制总结");
    copy.type = "button";
    copy.disabled = !rec.summary;
    copy.addEventListener("click", async () => { await navigator.clipboard.writeText(title(rec) + "\n" + summaryText(rec)); toast("已复制总结"); });
    const exp = el("button", null, "导出全文");
    exp.type = "button";
    exp.addEventListener("click", () => {
      const blob = new Blob([fullText(rec)], { type: "text/plain;charset=utf-8" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      const d = new Date(rec.start);
      a.download = "通话记录_" + (rec.name || rec.pn || "客户").replace(/[\\/:*?"<>|]/g, "") + "_" + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + "_" + pad(d.getHours()) + pad(d.getMinutes()) + ".txt";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    });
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
      current = logs[0] ? logs[0].id : "";
      toast("已删除");
      render();
    });
    act.append(copy, exp, redo, del);
    box.append(act);

    const lines = el("div", "lines");
    for (const l of rec.lines) {
      const row = el("div", "line");
      const first = el("div");
      first.append(el("span", l.kind === "mine" ? "who-mine" : "who-cust", l.kind === "mine" ? "我：" : "客户："), document.createTextNode(l.src || "…"), el("span", "time", fmtClock(l.t)));
      row.append(first, el("div", "tr", (l.kind === "mine" ? "→ " : "→ 中文：") + (l.trans || "")));
      lines.append(row);
    }
    box.append(lines);
  }

  function render() { renderList(); renderDetail(); }

  function load() {
    chrome.storage.local.get({ callLogs: [] }, (s) => {
      logs = s.callLogs || [];
      if (!logs.find((x) => x.id === current)) current = logs[0] ? logs[0].id : "";
      render();
    });
  }
  chrome.storage.onChanged.addListener((ch) => { if (ch.callLogs) load(); });
  load();
})();
