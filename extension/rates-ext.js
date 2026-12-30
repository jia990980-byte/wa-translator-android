// 报价换算要的汇率：算法和电脑版一样。市场价 er-api，有中国银行牌价的用牌价；近 90 天最低价用公开的历史数据
(() => {
  const get = (d) => new Promise((ok) => chrome.storage.local.get(d, ok));
  const url = (u, ms) => fetch(u, { signal: AbortSignal.timeout(ms), credentials: "omit" });
  async function market() {
    const old = (await get({ ratesCache: null })).ratesCache;
    if (old && Date.now() - old.got < 12 * 3600000) return old;
    try {
      const j = await (await url("https://open.er-api.com/v6/latest/CNY", 12000)).json();
      if (j.result !== "success" || !j.rates) throw new Error("汇率返回不对");
      const c = { got: Date.now(), unix: j.time_last_update_unix, rates: j.rates };
      await chrome.storage.local.set({ ratesCache: c });
      return c;
    } catch (_) { return old; }
  }
  async function bankNow() {
    const old = (await get({ bankCache: null })).bankCache;
    if (old && Date.now() - old.got < 30 * 60000) return old;
    try {
      const res = await url(WAT_BANK.URL, 12000), r = res.ok ? WAT_BANK.parse(await res.text()) : null;
      if (!r) throw new Error("银行牌价没读到");
      const c = Object.assign({ got: Date.now() }, r);
      await chrome.storage.local.set({ bankCache: c });
      return c;
    } catch (_) { return old && Date.now() - old.got < 3 * 86400000 ? old : null; }
  }
  async function rates() {
    const [m, b] = await Promise.all([market(), bankNow()]);
    if (!m && !b) return { ok: false, error: "取不到汇率" };
    const r = WAT_BANK.merge(m ? m.rates : {}, b);
    return { ok: true, rates: r.rates, unix: m ? m.unix : 0, bank: r.bank };
  }
  async function day(d) {
    for (const u of ["https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@" + d + "/v1/currencies/cny.min.json", "https://" + d + ".currency-api.pages.dev/v1/currencies/cny.min.json"]) {
      try {
        const j = await (await url(u, 8000)).json(), out = {};
        for (const [k, v] of Object.entries(j.cny)) if (/^[a-z]{3}$/.test(k) && v > 0) out[k.toUpperCase()] = v;
        if (out.USD) return out;
      } catch (_) {}
    }
    return null;
  }
  let busy = null, next = 0;
  async function history() {
    const hist = (await get({ fxHist: {} })).fxHist || {};
    const days = Array.from({ length: 90 }, (_, i) => new Date(Date.now() - i * 86400000).toISOString().slice(0, 10)), missing = days.filter((d) => !hist[d]);
    if (missing.length && Date.now() > next) {
      let added = 0;
      for (let i = 0; i < missing.length; i += 10) {
        const part = missing.slice(i, i + 10), got = await Promise.all(part.map(day));
        got.forEach((r, n) => { if (r) { hist[part[n]] = r; added++; } });
        if (!got.some(Boolean)) break;
      }
      next = Date.now() + (added ? 3600000 : 300000);
      for (const d of Object.keys(hist)) if (!days.includes(d)) delete hist[d];
      if (added) await chrome.storage.local.set({ fxHist: hist });
    }
    return days.filter((d) => hist[d]).map((d) => [d, hist[d]]);
  }
  async function low() {
    if (!busy) busy = history().finally(() => { busy = null; });
    const list = await busy, by = {}, out = {};
    for (const [d, r] of list) for (const [c, v] of Object.entries(r)) (by[c] = by[c] || []).push([v, d]);
    for (const [c, arr] of Object.entries(by)) {
      const mid = arr.map((x) => x[0]).sort((a, b) => a - b)[arr.length >> 1];
      const [per, d] = arr.filter((x) => Math.abs(x[0] / mid - 1) < 0.2).reduce((a, b) => (b[0] > a[0] ? b : a));
      out[c] = { per, day: d };
    }
    return { ok: list.length > 0, days: list.length, low: out };
  }
  chrome.runtime.onMessage.addListener((m, _, send) => {
    const f = m && (m.type === "rates" ? rates : m.type === "rates-low" ? low : null);
    if (!f) return;
    f().then(send, (e) => send({ ok: false, error: String((e && e.message) || e) }));
    return true;
  });
})();
