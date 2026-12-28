// 中国银行外汇牌价：取「现汇买入价」（公司收外汇结汇时银行给的价），页面上按 100 外币标价
const URL = 'https://www.boc.cn/sourcedb/whpj/';
const CODE = { 美元: 'USD', 欧元: 'EUR', 英镑: 'GBP', 港币: 'HKD', 日元: 'JPY', 韩国元: 'KRW', 韩元: 'KRW', 新加坡元: 'SGD', 澳大利亚元: 'AUD', 加拿大元: 'CAD', 新西兰元: 'NZD', 瑞士法郎: 'CHF',
  阿联酋迪拉姆: 'AED', 沙特里亚尔: 'SAR', 林吉特: 'MYR', 马来西亚林吉特: 'MYR', 泰国铢: 'THB', 菲律宾比索: 'PHP', 印尼卢比: 'IDR', 印度卢比: 'INR', 卢布: 'RUB', 俄罗斯卢布: 'RUB', 土耳其里拉: 'TRY', 南非兰特: 'ZAR',
  巴西里亚尔: 'BRL', 瑞典克朗: 'SEK', 丹麦克朗: 'DKK', 挪威克朗: 'NOK', 澳门元: 'MOP', 新台币: 'TWD' };

const cells = (tr) => [...tr.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((m) => m[1].replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim());

// 返回 { rates: { USD: 1 元换多少美元 }, time: '2026/12/28 11:08' }；看不懂页面就返回 null
function parse(html, now = Date.now()) {
  const list = [...String(html).matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map((m) => cells(m[1]));
  const head = list.findIndex((r) => r.includes('货币名称') && r.includes('现汇买入价'));
  if (head < 0) return null;
  const name = list[head].indexOf('货币名称'), buy = list[head].indexOf('现汇买入价');
  const rates = {};
  let time = '';
  for (const r of list.slice(head + 1)) {
    const cur = CODE[r[name]], v = parseFloat(r[buy]);
    if (!cur || !(v > 0)) continue;
    rates[cur] = 100 / v;
    const t = r.join(' ').match(/(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})\s+(?:\S+\s+)*?(\d{1,2}:\d{2})/);
    if (t) time = `${t[1]}/${t[2]}/${t[3]} ${t[4]}`;
  }
  // 长假最多停八九天，再旧就是页面出了问题
  const age = time ? now - Date.parse(time.replace(/\//g, '-').replace(/-(\d)(?=[-\s])/g, '-0$1').replace(' ', 'T') + ':00+08:00') : NaN;
  if (!rates.USD || !(age < 10 * 86400000)) return null;
  return { rates, time };
}

// 只换和市场价差得不远（10% 以内）的，别的照用市场价
function merge(market, bank) {
  const out = Object.assign({}, market), used = [];
  if (bank) for (const [c, v] of Object.entries(bank.rates)) if (!market[c] || Math.abs(v / market[c] - 1) < 0.1) { out[c] = v; used.push(c); }
  return { rates: out, bank: used.length ? { list: used, time: bank.time } : null };
}

module.exports = { URL, parse, merge };
