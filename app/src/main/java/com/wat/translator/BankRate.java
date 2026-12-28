package com.wat.translator;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TimeZone;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** 中国银行外汇牌价：取「现汇买入价」（结汇价）。规则和电脑版 windows/src/bankrate.js 一样，改的时候两边一起改 */
final class BankRate {
    private BankRate() {}

    static final String URL = "https://www.boc.cn/sourcedb/whpj/";
    private static final Map<String, String> CODE = new HashMap<>();
    static {
        String all = "美元 USD 欧元 EUR 英镑 GBP 港币 HKD 日元 JPY 韩国元 KRW 新加坡元 SGD 澳大利亚元 AUD 加拿大元 CAD 新西兰元 NZD 瑞士法郎 CHF 文莱元 BND "
            + "阿联酋迪拉姆 AED 沙特里亚尔 SAR 卡塔尔里亚尔 QAR 科威特第纳尔 KWD 以色列谢克尔 ILS 土耳其里拉 TRY 林吉特 MYR 泰国铢 THB 菲律宾比索 PHP 印尼卢比 IDR 越南盾 VND 柬埔寨瑞尔 KHR "
            + "印度卢比 INR 巴基斯坦卢比 PKR 尼泊尔卢比 NPR 毛里求斯卢比 MUR 哈萨克斯坦坚戈 KZT 蒙古图格里克 MNT 卢布 RUB 巴西雷亚尔 BRL 巴西里亚尔 BRL 墨西哥比索 MXN 南非兰特 ZAR 赞比亚克瓦查 ZMW "
            + "瑞典克朗 SEK 丹麦克朗 DKK 挪威克朗 NOK 捷克克朗 CZK 匈牙利福林 HUF 波兰兹罗提 PLN 罗马尼亚列伊 RON 塞尔维亚第纳尔 RSD 澳门元 MOP 新台币 TWD";
        String[] p = all.split(" ");
        for (int i = 0; i + 1 < p.length; i += 2) CODE.put(p[i], p[i + 1]);
    }
    private static final Pattern TR = Pattern.compile("(?is)<tr\\b[^>]*>(.*?)</tr>");
    private static final Pattern TD = Pattern.compile("(?is)<t[dh]\\b[^>]*>(.*?)</t[dh]>");
    private static final Pattern TIME = Pattern.compile("(\\d{4})[/.-](\\d{1,2})[/.-](\\d{1,2})\\s+(?:\\S+\\s+)*?(\\d{1,2}:\\d{2})");

    /** 返回 {rates:{USD:1 元换多少}, time:"2026/12/28 11:08"}；看不懂页面、牌价太旧就返回 null */
    static JSONObject parse(String html, long now) throws Exception {
        List<List<String>> list = new ArrayList<>();
        Matcher m = TR.matcher(html);
        while (m.find()) {
            List<String> r = new ArrayList<>();
            Matcher c = TD.matcher(m.group(1));
            while (c.find()) r.add(c.group(1).replaceAll("<[^>]*>", "").replace("&nbsp;", " ").trim());
            list.add(r);
        }
        int name = -1, buy = -1;
        JSONObject rates = new JSONObject();
        String time = "";
        for (List<String> r : list) {
            if (buy < 0) {
                if (r.contains("货币名称") && r.contains("现汇买入价")) { name = r.indexOf("货币名称"); buy = r.indexOf("现汇买入价"); }
                continue;
            }
            if (r.size() <= Math.max(name, buy)) continue;
            String cur = CODE.get(r.get(name));
            double v;
            try { v = Double.parseDouble(r.get(buy)); } catch (NumberFormatException e) { continue; }
            if (cur == null || !(v > 0)) continue;
            rates.put(cur, 100 / v);
            Matcher t = TIME.matcher(String.join(" ", r));
            if (t.find()) time = t.group(1) + "/" + t.group(2) + "/" + t.group(3) + " " + t.group(4);
        }
        if (!rates.has("USD") || time.isEmpty()) return null;
        SimpleDateFormat f = new SimpleDateFormat("yyyy/M/d H:mm", Locale.US);
        f.setTimeZone(TimeZone.getTimeZone("GMT+8"));
        // 长假最多停八九天，再旧就是页面出了问题
        if (now - f.parse(time).getTime() >= 10 * 86400_000L) return null;
        return new JSONObject().put("rates", rates).put("time", time);
    }

    private static boolean near(JSONObject market, JSONObject bank, String c) {
        double m = market.optDouble(c, 0);
        return !(m > 0) || Math.abs(bank.optDouble(c) / m - 1) < 0.1;
    }

    /** 银行有牌价的用牌价，没有的用银行美元价折算；和市场价差 10% 以上的牌价不用。返回 {rates, bank?} */
    static JSONObject merge(JSONObject market, JSONObject bank) throws Exception {
        JSONObject b = bank == null ? null : bank.getJSONObject("rates"), out = new JSONObject();
        boolean use = b != null && near(market, b, "USD");
        double k = use && market.optDouble("USD", 0) > 0 ? b.getDouble("USD") / market.getDouble("USD") : 1;
        for (Iterator<String> it = market.keys(); it.hasNext(); ) {
            String c = it.next();
            double v = market.getDouble(c);
            out.put(c, "CNY".equals(c) || "CNH".equals(c) ? v : v * k);
        }
        JSONObject res = new JSONObject().put("rates", out);
        if (!use) return res;
        JSONArray used = new JSONArray();
        for (Iterator<String> it = b.keys(); it.hasNext(); ) {
            String c = it.next();
            if (near(market, b, c)) { out.put(c, b.getDouble(c)); used.put(c); }
        }
        return res.put("bank", new JSONObject().put("list", used).put("time", bank.getString("time")));
    }
}
