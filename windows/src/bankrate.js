// 中国银行外汇牌价：取「现汇买入价」（公司收外汇结汇时银行给的价），页面上按 100 外币标价
const URL = 'https://www.boc.cn/sourcedb/whpj/';
const CODE = { 美元: 'USD', 欧元: 'EUR', 英镑: 'GBP', 港币: 'HKD', 日元: 'JPY', 韩国元: 'KRW', 新加坡元: 'SGD', 澳大利亚元: 'AUD', 加拿大元: 'CAD', 新西兰元: 'NZD', 瑞士法郎: 'CHF', 文莱元: 'BND',
  阿联酋迪拉姆: 'AED', 沙特里亚尔: 'SAR', 卡塔尔里亚尔: 'QAR', 科威特第纳尔: 'KWD', 以色列谢克尔: 'ILS', 土耳其里拉: 'TRY', 林吉特: 'MYR', 泰国铢: 'THB', 菲律宾比索: 'PHP', 印尼卢比: 'IDR', 越南盾: 'VND', 柬埔寨瑞尔: 'KHR',
  印度卢比: 'INR', 巴基斯坦卢比: 'PKR', 尼泊尔卢比: 'NPR', 毛里求斯卢比: 'MUR', 哈萨克斯坦坚戈: 'KZT', 蒙古图格里克: 'MNT', 卢布: 'RUB', 巴西雷亚尔: 'BRL', 巴西里亚尔: 'BRL', 墨西哥比索: 'MXN', 南非兰特: 'ZAR', 赞比亚克瓦查: 'ZMW',
  瑞典克朗: 'SEK', 丹麦克朗: 'DKK', 挪威克朗: 'NOK', 捷克克朗: 'CZK', 匈牙利福林: 'HUF', 波兰兹罗提: 'PLN', 罗马尼亚列伊: 'RON', 塞尔维亚第纳尔: 'RSD', 澳门元: 'MOP', 新台币: 'TWD' };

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

// 银行有牌价的货币用牌价；没有的（奈拉、第纳尔…）用银行美元价折算：收的是美元，结汇也按美元价。
// 和市场价差 10% 以上的牌价不用
function merge(market, bank) {
  const near = (c) => !market[c] || Math.abs(bank.rates[c] / market[c] - 1) < 0.1;
  if (!bank || !near('USD')) return { rates: Object.assign({}, market), bank: null };
  const k = market.USD ? bank.rates.USD / market.USD : 1, out = {}, used = [];
  for (const [c, v] of Object.entries(market)) out[c] = /^CN[YH]$/.test(c) ? v : v * k;
  for (const c of Object.keys(bank.rates)) if (near(c)) { out[c] = bank.rates[c]; used.push(c); }
  return { rates: out, bank: { list: used, time: bank.time } };
}

module.exports = { URL, parse, merge };
