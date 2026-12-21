package com.wat.translator;

import java.util.LinkedHashMap;
import java.util.Map;

/** 语言表、区号表（由电脑版扩展的 languages.js 自动生成，保持一致） */
final class Langs {
  private Langs() {}

  /** 代码, 显示名称, 英文名称（给阿里云翻译用） */
  static final String[][] LIST = {
    {"zh-CN", "简体中文", "Simplified Chinese"},
    {"zh-TW", "繁体中文 繁體中文", "Traditional Chinese"},
    {"en", "英语 English", "English"},
    {"ms", "马来语 Bahasa Melayu", "Malay"},
    {"ta", "泰米尔语 தமிழ்", "Tamil"},
    {"id", "印尼语 Bahasa Indonesia", "Indonesian"},
    {"th", "泰语 ไทย", "Thai"},
    {"vi", "越南语 Tiếng Việt", "Vietnamese"},
    {"ja", "日语 日本語", "Japanese"},
    {"ko", "韩语 한국어", "Korean"},
    {"ar", "阿拉伯语 العربية", "Arabic"},
    {"hi", "印地语 हिन्दी", "Hindi"},
    {"es", "西班牙语 Español", "Spanish"},
    {"fr", "法语 Français", "French"},
    {"de", "德语 Deutsch", "German"},
    {"ru", "俄语 Русский", "Russian"},
    {"pt", "葡萄牙语 Português", "Portuguese"},
    {"it", "意大利语 Italiano", "Italian"},
    {"tr", "土耳其语 Türkçe", "Turkish"},
    {"nl", "荷兰语 Nederlands", "Dutch"},
    {"pl", "波兰语 Polski", "Polish"},
    {"uk", "乌克兰语 Українська", "Ukrainian"},
    {"he", "希伯来语 עברית", "Hebrew"},
    {"bn", "孟加拉语 বাংলা", "Bengali"},
    {"ur", "乌尔都语 اردو", "Urdu"},
    {"fa", "波斯语 فارسی", "Persian"},
    {"km", "高棉语 ខ្មែរ", "Khmer"},
    {"my", "缅甸语 မြန်မာ", "Burmese"}
  };

  /** 国家区号 → 语言代码 */
  static final Map<String, String> COUNTRY = new LinkedHashMap<>();
  /** 国家区号 → 中文国名 */
  static final Map<String, String> COUNTRY_NAME = new LinkedHashMap<>();
  static {
    COUNTRY.put("1", "en");
    COUNTRY.put("7", "ru");
    COUNTRY.put("20", "ar");
    COUNTRY.put("27", "en");
    COUNTRY.put("30", "en");
    COUNTRY.put("31", "nl");
    COUNTRY.put("32", "fr");
    COUNTRY.put("33", "fr");
    COUNTRY.put("34", "es");
    COUNTRY.put("36", "en");
    COUNTRY.put("39", "it");
    COUNTRY.put("40", "en");
    COUNTRY.put("41", "de");
    COUNTRY.put("43", "de");
    COUNTRY.put("44", "en");
    COUNTRY.put("45", "en");
    COUNTRY.put("46", "en");
    COUNTRY.put("47", "en");
    COUNTRY.put("48", "pl");
    COUNTRY.put("49", "de");
    COUNTRY.put("51", "es");
    COUNTRY.put("52", "es");
    COUNTRY.put("53", "es");
    COUNTRY.put("54", "es");
    COUNTRY.put("55", "pt");
    COUNTRY.put("56", "es");
    COUNTRY.put("57", "es");
    COUNTRY.put("58", "es");
    COUNTRY.put("60", "ms");
    COUNTRY.put("61", "en");
    COUNTRY.put("62", "id");
    COUNTRY.put("63", "en");
    COUNTRY.put("64", "en");
    COUNTRY.put("65", "en");
    COUNTRY.put("66", "th");
    COUNTRY.put("81", "ja");
    COUNTRY.put("82", "ko");
    COUNTRY.put("84", "vi");
    COUNTRY.put("86", "zh-CN");
    COUNTRY.put("90", "tr");
    COUNTRY.put("91", "en");
    COUNTRY.put("92", "ur");
    COUNTRY.put("93", "fa");
    COUNTRY.put("94", "en");
    COUNTRY.put("95", "my");
    COUNTRY.put("98", "fa");
    COUNTRY.put("211", "en");
    COUNTRY.put("212", "ar");
    COUNTRY.put("213", "ar");
    COUNTRY.put("216", "ar");
    COUNTRY.put("218", "ar");
    COUNTRY.put("220", "en");
    COUNTRY.put("221", "fr");
    COUNTRY.put("222", "ar");
    COUNTRY.put("223", "fr");
    COUNTRY.put("224", "fr");
    COUNTRY.put("225", "fr");
    COUNTRY.put("226", "fr");
    COUNTRY.put("227", "fr");
    COUNTRY.put("228", "fr");
    COUNTRY.put("229", "fr");
    COUNTRY.put("230", "en");
    COUNTRY.put("231", "en");
    COUNTRY.put("232", "en");
    COUNTRY.put("233", "en");
    COUNTRY.put("234", "en");
    COUNTRY.put("235", "fr");
    COUNTRY.put("236", "fr");
    COUNTRY.put("237", "fr");
    COUNTRY.put("238", "pt");
    COUNTRY.put("239", "pt");
    COUNTRY.put("240", "es");
    COUNTRY.put("241", "fr");
    COUNTRY.put("242", "fr");
    COUNTRY.put("243", "fr");
    COUNTRY.put("244", "pt");
    COUNTRY.put("245", "pt");
    COUNTRY.put("249", "ar");
    COUNTRY.put("250", "en");
    COUNTRY.put("251", "en");
    COUNTRY.put("252", "en");
    COUNTRY.put("253", "fr");
    COUNTRY.put("254", "en");
    COUNTRY.put("255", "en");
    COUNTRY.put("256", "en");
    COUNTRY.put("257", "fr");
    COUNTRY.put("258", "pt");
    COUNTRY.put("260", "en");
    COUNTRY.put("261", "fr");
    COUNTRY.put("263", "en");
    COUNTRY.put("264", "en");
    COUNTRY.put("265", "en");
    COUNTRY.put("266", "en");
    COUNTRY.put("267", "en");
    COUNTRY.put("268", "en");
    COUNTRY.put("269", "fr");
    COUNTRY.put("351", "pt");
    COUNTRY.put("352", "fr");
    COUNTRY.put("353", "en");
    COUNTRY.put("354", "en");
    COUNTRY.put("358", "en");
    COUNTRY.put("374", "ru");
    COUNTRY.put("375", "ru");
    COUNTRY.put("380", "uk");
    COUNTRY.put("852", "zh-TW");
    COUNTRY.put("853", "zh-TW");
    COUNTRY.put("855", "km");
    COUNTRY.put("856", "en");
    COUNTRY.put("880", "bn");
    COUNTRY.put("886", "zh-TW");
    COUNTRY.put("960", "en");
    COUNTRY.put("961", "ar");
    COUNTRY.put("962", "ar");
    COUNTRY.put("963", "ar");
    COUNTRY.put("964", "ar");
    COUNTRY.put("965", "ar");
    COUNTRY.put("966", "ar");
    COUNTRY.put("967", "ar");
    COUNTRY.put("968", "ar");
    COUNTRY.put("970", "ar");
    COUNTRY.put("971", "ar");
    COUNTRY.put("972", "he");
    COUNTRY.put("973", "ar");
    COUNTRY.put("974", "ar");
    COUNTRY.put("975", "en");
    COUNTRY.put("977", "en");
    COUNTRY.put("992", "ru");
    COUNTRY.put("993", "ru");
    COUNTRY.put("994", "ru");
    COUNTRY.put("995", "en");
    COUNTRY.put("996", "ru");
    COUNTRY.put("998", "ru");
    COUNTRY_NAME.put("1", "美国/加拿大");
    COUNTRY_NAME.put("7", "俄罗斯/哈萨克斯坦");
    COUNTRY_NAME.put("20", "埃及");
    COUNTRY_NAME.put("27", "南非");
    COUNTRY_NAME.put("30", "希腊");
    COUNTRY_NAME.put("31", "荷兰");
    COUNTRY_NAME.put("32", "比利时");
    COUNTRY_NAME.put("33", "法国");
    COUNTRY_NAME.put("34", "西班牙");
    COUNTRY_NAME.put("36", "匈牙利");
    COUNTRY_NAME.put("39", "意大利");
    COUNTRY_NAME.put("40", "罗马尼亚");
    COUNTRY_NAME.put("41", "瑞士");
    COUNTRY_NAME.put("43", "奥地利");
    COUNTRY_NAME.put("44", "英国");
    COUNTRY_NAME.put("45", "丹麦");
    COUNTRY_NAME.put("46", "瑞典");
    COUNTRY_NAME.put("47", "挪威");
    COUNTRY_NAME.put("48", "波兰");
    COUNTRY_NAME.put("49", "德国");
    COUNTRY_NAME.put("51", "秘鲁");
    COUNTRY_NAME.put("52", "墨西哥");
    COUNTRY_NAME.put("53", "古巴");
    COUNTRY_NAME.put("54", "阿根廷");
    COUNTRY_NAME.put("55", "巴西");
    COUNTRY_NAME.put("56", "智利");
    COUNTRY_NAME.put("57", "哥伦比亚");
    COUNTRY_NAME.put("58", "委内瑞拉");
    COUNTRY_NAME.put("60", "马来西亚");
    COUNTRY_NAME.put("61", "澳大利亚");
    COUNTRY_NAME.put("62", "印尼");
    COUNTRY_NAME.put("63", "菲律宾");
    COUNTRY_NAME.put("64", "新西兰");
    COUNTRY_NAME.put("65", "新加坡");
    COUNTRY_NAME.put("66", "泰国");
    COUNTRY_NAME.put("81", "日本");
    COUNTRY_NAME.put("82", "韩国");
    COUNTRY_NAME.put("84", "越南");
    COUNTRY_NAME.put("86", "中国");
    COUNTRY_NAME.put("90", "土耳其");
    COUNTRY_NAME.put("91", "印度");
    COUNTRY_NAME.put("92", "巴基斯坦");
    COUNTRY_NAME.put("93", "阿富汗");
    COUNTRY_NAME.put("94", "斯里兰卡");
    COUNTRY_NAME.put("95", "缅甸");
    COUNTRY_NAME.put("98", "伊朗");
    COUNTRY_NAME.put("211", "南苏丹");
    COUNTRY_NAME.put("212", "摩洛哥");
    COUNTRY_NAME.put("213", "阿尔及利亚");
    COUNTRY_NAME.put("216", "突尼斯");
    COUNTRY_NAME.put("218", "利比亚");
    COUNTRY_NAME.put("220", "冈比亚");
    COUNTRY_NAME.put("221", "塞内加尔");
    COUNTRY_NAME.put("222", "毛里塔尼亚");
    COUNTRY_NAME.put("223", "马里");
    COUNTRY_NAME.put("224", "几内亚");
    COUNTRY_NAME.put("225", "科特迪瓦");
    COUNTRY_NAME.put("226", "布基纳法索");
    COUNTRY_NAME.put("227", "尼日尔");
    COUNTRY_NAME.put("228", "多哥");
    COUNTRY_NAME.put("229", "贝宁");
    COUNTRY_NAME.put("230", "毛里求斯");
    COUNTRY_NAME.put("231", "利比里亚");
    COUNTRY_NAME.put("232", "塞拉利昂");
    COUNTRY_NAME.put("233", "加纳");
    COUNTRY_NAME.put("234", "尼日利亚");
    COUNTRY_NAME.put("235", "乍得");
    COUNTRY_NAME.put("236", "中非");
    COUNTRY_NAME.put("237", "喀麦隆");
    COUNTRY_NAME.put("238", "佛得角");
    COUNTRY_NAME.put("240", "赤道几内亚");
    COUNTRY_NAME.put("241", "加蓬");
    COUNTRY_NAME.put("242", "刚果（布）");
    COUNTRY_NAME.put("243", "刚果（金）");
    COUNTRY_NAME.put("244", "安哥拉");
    COUNTRY_NAME.put("245", "几内亚比绍");
    COUNTRY_NAME.put("248", "塞舌尔");
    COUNTRY_NAME.put("249", "苏丹");
    COUNTRY_NAME.put("250", "卢旺达");
    COUNTRY_NAME.put("251", "埃塞俄比亚");
    COUNTRY_NAME.put("252", "索马里");
    COUNTRY_NAME.put("253", "吉布提");
    COUNTRY_NAME.put("254", "肯尼亚");
    COUNTRY_NAME.put("255", "坦桑尼亚");
    COUNTRY_NAME.put("256", "乌干达");
    COUNTRY_NAME.put("257", "布隆迪");
    COUNTRY_NAME.put("258", "莫桑比克");
    COUNTRY_NAME.put("260", "赞比亚");
    COUNTRY_NAME.put("261", "马达加斯加");
    COUNTRY_NAME.put("263", "津巴布韦");
    COUNTRY_NAME.put("264", "纳米比亚");
    COUNTRY_NAME.put("265", "马拉维");
    COUNTRY_NAME.put("266", "莱索托");
    COUNTRY_NAME.put("267", "博茨瓦纳");
    COUNTRY_NAME.put("268", "斯威士兰");
    COUNTRY_NAME.put("269", "科摩罗");
    COUNTRY_NAME.put("351", "葡萄牙");
    COUNTRY_NAME.put("352", "卢森堡");
    COUNTRY_NAME.put("353", "爱尔兰");
    COUNTRY_NAME.put("355", "阿尔巴尼亚");
    COUNTRY_NAME.put("357", "塞浦路斯");
    COUNTRY_NAME.put("358", "芬兰");
    COUNTRY_NAME.put("359", "保加利亚");
    COUNTRY_NAME.put("370", "立陶宛");
    COUNTRY_NAME.put("371", "拉脱维亚");
    COUNTRY_NAME.put("372", "爱沙尼亚");
    COUNTRY_NAME.put("373", "摩尔多瓦");
    COUNTRY_NAME.put("374", "亚美尼亚");
    COUNTRY_NAME.put("375", "白俄罗斯");
    COUNTRY_NAME.put("380", "乌克兰");
    COUNTRY_NAME.put("381", "塞尔维亚");
    COUNTRY_NAME.put("385", "克罗地亚");
    COUNTRY_NAME.put("420", "捷克");
    COUNTRY_NAME.put("421", "斯洛伐克");
    COUNTRY_NAME.put("502", "危地马拉");
    COUNTRY_NAME.put("503", "萨尔瓦多");
    COUNTRY_NAME.put("504", "洪都拉斯");
    COUNTRY_NAME.put("505", "尼加拉瓜");
    COUNTRY_NAME.put("506", "哥斯达黎加");
    COUNTRY_NAME.put("507", "巴拿马");
    COUNTRY_NAME.put("509", "海地");
    COUNTRY_NAME.put("591", "玻利维亚");
    COUNTRY_NAME.put("593", "厄瓜多尔");
    COUNTRY_NAME.put("595", "巴拉圭");
    COUNTRY_NAME.put("598", "乌拉圭");
    COUNTRY_NAME.put("673", "文莱");
    COUNTRY_NAME.put("675", "巴布亚新几内亚");
    COUNTRY_NAME.put("679", "斐济");
    COUNTRY_NAME.put("852", "中国香港");
    COUNTRY_NAME.put("853", "中国澳门");
    COUNTRY_NAME.put("855", "柬埔寨");
    COUNTRY_NAME.put("856", "老挝");
    COUNTRY_NAME.put("880", "孟加拉国");
    COUNTRY_NAME.put("886", "中国台湾");
    COUNTRY_NAME.put("960", "马尔代夫");
    COUNTRY_NAME.put("961", "黎巴嫩");
    COUNTRY_NAME.put("962", "约旦");
    COUNTRY_NAME.put("963", "叙利亚");
    COUNTRY_NAME.put("964", "伊拉克");
    COUNTRY_NAME.put("965", "科威特");
    COUNTRY_NAME.put("966", "沙特");
    COUNTRY_NAME.put("967", "也门");
    COUNTRY_NAME.put("968", "阿曼");
    COUNTRY_NAME.put("970", "巴勒斯坦");
    COUNTRY_NAME.put("971", "阿联酋");
    COUNTRY_NAME.put("972", "以色列");
    COUNTRY_NAME.put("973", "巴林");
    COUNTRY_NAME.put("974", "卡塔尔");
    COUNTRY_NAME.put("975", "不丹");
    COUNTRY_NAME.put("976", "蒙古");
    COUNTRY_NAME.put("977", "尼泊尔");
    COUNTRY_NAME.put("992", "塔吉克斯坦");
    COUNTRY_NAME.put("993", "土库曼斯坦");
    COUNTRY_NAME.put("994", "阿塞拜疆");
    COUNTRY_NAME.put("995", "格鲁吉亚");
    COUNTRY_NAME.put("996", "吉尔吉斯斯坦");
    COUNTRY_NAME.put("998", "乌兹别克斯坦");
  }

  static String label(String code) {
    for (String[] l : LIST) if (l[0].equalsIgnoreCase(code)) return l[1];
    return code;
  }

  /** 阿里云翻译用的语言名称 */
  static String mtName(String code) {
    String c = code == null ? "" : code.toLowerCase();
    if (c.equals("zh-cn") || c.equals("zh")) return "Chinese";
    if (c.equals("zh-tw")) return "Traditional Chinese";
    for (String[] l : LIST) if (l[0].equalsIgnoreCase(code)) return l[2];
    String base = c.contains("-") ? c.substring(0, c.indexOf("-")) : c;
    for (String[] l : LIST) if (l[0].equalsIgnoreCase(base)) return l[2];
    return code;
  }

  /** 电话号码（纯数字）→ 区号（最长匹配） */
  static String countryCode(String digits) {
    if (digits == null) return "";
    for (int n = 4; n >= 1; n--) {
      if (digits.length() < n) continue;
      String cc = digits.substring(0, n);
      if (COUNTRY.containsKey(cc)) return cc;
    }
    return "";
  }

  static String langForPhone(String digits) {
    String cc = countryCode(digits);
    return cc.isEmpty() ? "" : COUNTRY.get(cc);
  }
}
