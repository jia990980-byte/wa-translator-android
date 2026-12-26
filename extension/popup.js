// 插件的设置小窗：改了就存，只存在这台电脑的浏览器里
(() => {
  const $ = (id) => document.getElementById(id);
  const TEXT = ["aliKey", "aliWorkspace"];
  const SWITCH = ["smartArabic", "enterTranslate", "autoTranslate", "translateOwn", "numberCheck", "callVoice"];
  const SELECT = ["aliRegion", "mtModel", "incomingLang", "outgoingLang", "aliVoice"];

  for (const [id, list] of [["incomingLang", WAT_LANGS], ["outgoingLang", WAT_OUT_LANGS]]) {
    for (const entry of list) $(id).add(new Option(watLangOption(entry), entry[0]));
  }

  const text = () => ({ aliKey: $("aliKey").value.trim(), aliWorkspace: $("aliWorkspace").value.trim().toLowerCase() });
  const status = (id, t, cls) => { $(id).textContent = t; $(id).className = cls || ""; };
  function summary() {
    const ok = $("aliKey").value.trim() && $("aliWorkspace").value.trim();
    status("sAli", ok ? "已填写" : "还没填写", ok ? "ok" : "bad");
    status("sCall", $("callVoice").checked ? "已开启" : "没有开启", $("callVoice").checked ? "ok" : "");
  }

  chrome.storage.local.get(WAT_DEFAULTS, (s) => {
    for (const k of TEXT) $(k).value = s[k] || "";
    for (const k of SWITCH) $(k).checked = !!s[k];
    for (const k of SELECT) $(k).value = s[k];
    if (!s.aliKey || !s.aliWorkspace) $("gAli").open = true;
    summary();
  });

  // 小窗点到外面就关了，所以边打字边存
  for (const k of TEXT) $(k).addEventListener("input", () => { chrome.storage.local.set(text()); summary(); });
  for (const k of SWITCH) $(k).addEventListener("change", (e) => { chrome.storage.local.set({ [k]: e.target.checked }); summary(); });
  for (const k of SELECT) $(k).addEventListener("change", (e) => chrome.storage.local.set({ [k]: e.target.value }));

  $("test").addEventListener("click", async () => {
    const show = (t, cls) => { $("out").textContent = t; $("out").className = "out " + (cls || ""); };
    await chrome.storage.local.set(text());
    $("test").disabled = true;
    show("测试中…（最多约 12 秒）");
    let r;
    try { r = await chrome.runtime.sendMessage({ type: "ali-diag" }); } catch (e) { r = { ok: false, error: e.message }; }
    $("test").disabled = false;
    if (!r || !r.ok) return show("❌ " + ((r && r.error) || "没有响应"), "bad");
    const good = r.list.filter((x) => x.ok).length;
    const lines = r.list.map((x) => x.name + "：" + (x.ok ? "✅ 通（" + (x.ms / 1000).toFixed(1) + " 秒）" : "❌ " + x.error));
    lines.push(good === 2 ? "两个地址都通。" : good ? "可以翻译，不通的那个会自动绕开。" : "两个都不通：检查 Key 和业务空间 ID；开着 VPN 就换成“规则模式”。");
    if (r.smart) lines.push("阿拉伯语上下文翻译：" + (r.smart.ok ? "✅ 可用" : "❌ " + r.smart.error + "（先用普通翻译）"));
    show(lines.join("\n"), good === 2 ? "ok" : good ? "warn" : "bad");
  });

  $("ver").textContent = "版本 " + chrome.runtime.getManifest().version;
})();
