// 支持的语言：[代码, 显示名称（中文名 + 本地名）, 英文名称（用于阿里云翻译）, 主要使用的国家/地区]
var WAT_LANGS = [
  ["zh-CN", "简体中文", "Simplified Chinese", "中国大陆、新加坡"],
  ["zh-TW", "繁体中文 繁體中文", "Traditional Chinese", "台湾、香港、澳门"],
  ["en", "英语 English", "English", "美国、英国、加拿大、澳大利亚、新加坡、印度、菲律宾、尼日利亚、加纳、肯尼亚、乌干达、南非"],
  ["ms", "马来语 Bahasa Melayu", "Malay", "马来西亚、文莱"],
  ["ta", "泰米尔语 தமிழ்", "Tamil", "印度南部、斯里兰卡，马来西亚/新加坡印裔"],
  ["id", "印尼语 Bahasa Indonesia", "Indonesian", "印度尼西亚"],
  ["th", "泰语 ไทย", "Thai", "泰国"],
  ["vi", "越南语 Tiếng Việt", "Vietnamese", "越南"],
  ["ja", "日语 日本語", "Japanese", "日本"],
  ["ko", "韩语 한국어", "Korean", "韩国"],
  ["ar", "阿拉伯语 العربية", "Arabic", "沙特、阿联酋、埃及、阿尔及利亚、摩洛哥、突尼斯、卡塔尔、科威特、阿曼、巴林、伊拉克、约旦"],
  ["hi", "印地语 हिन्दी", "Hindi", "印度"],
  ["es", "西班牙语 Español", "Spanish", "西班牙、墨西哥、哥伦比亚、阿根廷、智利、秘鲁、委内瑞拉、赤道几内亚"],
  ["fr", "法语 Français", "French", "法国、比利时、瑞士、科特迪瓦、塞内加尔、喀麦隆、刚果、马里、几内亚、加蓬、马达加斯加"],
  ["de", "德语 Deutsch", "German", "德国、奥地利、瑞士"],
  ["ru", "俄语 Русский", "Russian", "俄罗斯、哈萨克斯坦、乌兹别克斯坦、吉尔吉斯斯坦、塔吉克斯坦、阿塞拜疆、白俄罗斯"],
  ["pt", "葡萄牙语 Português", "Portuguese", "巴西、葡萄牙、安哥拉、莫桑比克、佛得角"],
  ["it", "意大利语 Italiano", "Italian", "意大利"],
  ["tr", "土耳其语 Türkçe", "Turkish", "土耳其"],
  ["nl", "荷兰语 Nederlands", "Dutch", "荷兰、比利时"],
  ["pl", "波兰语 Polski", "Polish", "波兰"],
  ["uk", "乌克兰语 Українська", "Ukrainian", "乌克兰"],
  ["he", "希伯来语 עברית", "Hebrew", "以色列"],
  ["bn", "孟加拉语 বাংলা", "Bengali", "孟加拉国"],
  ["ur", "乌尔都语 اردو", "Urdu", "巴基斯坦"],
  ["fa", "波斯语 فارسی", "Persian", "伊朗、阿富汗"],
  ["km", "高棉语 ខ្មែរ", "Khmer", "柬埔寨"],
  ["my", "缅甸语 မြန်မာ", "Burmese", "缅甸"]
];

// 阿里云同传还不会说的语言（只出字幕、没有声音，或者不支持）：通话时改用英语
var WAT_NO_VOICE = ["ta", "uk", "bn", "km", "my"];

// 下拉框里显示的文字：中文名 + 本地名，例如“马来语 Bahasa Melayu”
function watLangOption(entry) {
  return entry[1];
}

// 手机号国家/地区区号 → 客户默认语言（可以在扩展设置里改）
var WAT_COUNTRY_LANG = {
  "1": "en",                                   // 美国、加拿大
  "7": "ru",                                   // 俄罗斯、哈萨克斯坦
  "20": "ar", "27": "en", "30": "en", "31": "nl", "32": "fr", "33": "fr", "34": "es", "36": "en",
  "39": "it", "40": "en", "41": "de", "43": "de", "44": "en", "45": "en", "46": "en", "47": "en",
  "48": "pl", "49": "de", "51": "es", "52": "es", "53": "es", "54": "es", "55": "pt", "56": "es",
  "57": "es", "58": "es",
  "60": "ms",                                  // 马来西亚
  "61": "en",                                  // 澳大利亚
  "62": "id",                                  // 印度尼西亚
  "63": "en",                                  // 菲律宾
  "64": "en",                                  // 新西兰
  "65": "en",                                  // 新加坡
  "66": "th",                                  // 泰国
  "81": "ja", "82": "ko", "84": "vi",
  "86": "zh-CN",                               // 中国大陆
  "90": "tr",
  "91": "en",                                  // 印度
  "92": "ur",                                  // 巴基斯坦
  "93": "fa", "94": "en", "95": "my", "98": "fa",
  // 非洲：阿拉伯语区
  "211": "en", "212": "ar", "213": "ar", "216": "ar", "218": "ar", "222": "ar", "249": "ar",
  // 非洲：法语区
  "221": "fr", "223": "fr", "224": "fr", "225": "fr", "226": "fr", "227": "fr", "228": "fr",
  "229": "fr", "235": "fr", "236": "fr", "237": "fr", "240": "es", "241": "fr", "242": "fr",
  "243": "fr", "253": "fr", "257": "fr", "261": "fr", "269": "fr",
  // 非洲：葡萄牙语区
  "238": "pt", "239": "pt", "244": "pt", "245": "pt", "258": "pt",
  // 非洲：英语区
  "220": "en", "230": "en", "231": "en", "232": "en", "233": "en", "234": "en", "250": "en",
  "251": "en", "252": "en", "254": "en", "255": "en", "256": "en", "260": "en", "263": "en",
  "264": "en", "265": "en", "266": "en", "267": "en", "268": "en",
  // 中亚、高加索（商务上多用俄语）
  "374": "ru", "375": "ru", "992": "ru", "993": "ru", "994": "ru", "995": "en", "996": "ru", "998": "ru",
  "351": "pt", "352": "fr", "353": "en", "354": "en", "358": "en", "380": "uk",
  "852": "zh-TW",                              // 香港
  "853": "zh-TW",                              // 澳门
  "855": "km",                                 // 柬埔寨
  "856": "en",                                 // 老挝
  "880": "bn",                                 // 孟加拉
  "886": "zh-TW",                              // 台湾
  "960": "en", "961": "ar", "962": "ar", "963": "ar", "964": "ar", "965": "ar", "966": "ar",
  "967": "ar", "968": "ar", "970": "ar", "971": "ar", "972": "he", "973": "ar", "974": "ar",
  "975": "en", "977": "en"
};

// 从号码（纯数字，含国家区号）找区号：先试 3 位，再 2 位，再 1 位
function watCountryCode(digits) {
  if (!digits) return "";
  for (const n of [3, 2, 1]) {
    const cc = digits.slice(0, n);
    if (WAT_COUNTRY_LANG[cc]) return cc;
  }
  return "";
}

// 区号 → 语言；用户在设置里写的“60=en”这类规则优先
function watLangForCountry(cc, overrides) {
  if (!cc) return "";
  const rules = {};
  String(overrides || "").split(/[\n,，;；]+/).forEach((line) => {
    const m = line.trim().match(/^\+?(\d{1,4})\s*[=:：]\s*([A-Za-z-]+)$/);
    if (m) rules[m[1]] = m[2];
  });
  return rules[cc] || WAT_COUNTRY_LANG[cc] || "";
}

var WAT_DEFAULTS = {
  mtModel: "qwen-mt-flash", // 文字翻译模型（阿里云）：qwen-mt-flash 或 qwen-mt-plus
  smartArabic: true,       // 阿拉伯语消息结合上下文用大模型翻译（口语、错别字翻得更准）
  incomingLang: "zh-CN",   // 收到的消息翻译成什么语言
  outgoingLang: "auto",    // 发出的消息翻译成什么语言；"auto" = 按客户手机号区号判断，判断不了再看聊天内容
  phoneLang: true,         // 自动模式下，按客户手机号的国家区号判断语言
  enterTranslate: true,    // 按回车时先翻译再发送
  autoTranslate: true,     // 自动翻译收到的消息；关闭则显示“翻译”按钮
  translateOwn: true,      // 我发出的消息下面显示中文（优先显示发送时输入的原文）
  customerLangs: {},       // 按客户记住的语言：{ "pn:6012...": "en", ... }
  deepgramKey: "",         // Deepgram API Key（语音消息转文字）
  voiceAuto: false,        // 打开聊天时自动把客户的语音消息转文字（会消耗 Deepgram 额度）
  transColor: "#1a73e8",   // 译文颜色；空字符串 = 跟原文同色
  callVoice: false,        // 通话语音同传（阿里云）：你说中文客户听到他的语言，客户说话你听到中文
  aliKey: "",              // 阿里云百炼 API Key（只在扩展后台使用）
  aliWorkspace: "",        // 阿里云百炼 业务空间 ID（Workspace ID）
  aliRegion: "cn-beijing", // cn-beijing（国内站）或 ap-southeast-1（国际站 新加坡）
  aliModel: "qwen3.8-livetranslate-flash-realtime",
  aliVoice: "Tina",        // 翻译语音的音色
  numberCheck: true,        // 回车发送前检查数字和价格有没有翻错
  callLog: true,            // 保存同传通话的双语字幕和总结
  aliCfgStyle: "nested",    // 同传配置写法（测试成功时自动记住）
  callOrigVolume: 0.2      // 同传时客户原声的音量（0～1）
};

// 阿里云同传可选的音色：[值, 说明]
var WAT_ALI_VOICES = [
  ["clone", "说话人自己的声音（通话中自动克隆）"],
  ["Tina", "Tina · 女声，甜美温暖（默认）"],
  ["Serena", "Serena · 女声，温柔"],
  ["Maia", "Maia · 女声，知性"],
  ["Chloe", "Chloe · 女声，马来西亚白领"],
  ["Jennifer", "Jennifer · 女声，美式"],
  ["Ethan", "Ethan · 男声，阳光温暖"],
  ["Andre", "Andre · 男声，磁性沉稳"],
  ["Aiden", "Aiden · 男声，美式"],
  ["Harvey", "Harvey · 男声，低沉温和"]
];

// 发送语言下拉框的选项（多一个“自动”）
var WAT_OUT_LANGS = [["auto", "自动（跟随客户）", ""]].concat(WAT_LANGS);

// 语言代码 → 显示名称（Google 检测出的代码不在列表里时直接显示代码）
function watLangLabel(code) {
  if (!code) return "";
  const c = code.toLowerCase();
  const hit = WAT_LANGS.find(([k]) => k.toLowerCase() === c) ||
    WAT_LANGS.find(([k]) => k.toLowerCase().split("-")[0] === c.split("-")[0]);
  return hit ? hit[1] : code;
}

// ---------- 区号 → 国家名、时区（显示客户当地时间） ----------
// [中文国名, IANA 时区, 是否多时区（多时区时显示首都/最大城市时间）]
var WAT_CC_TZ = {
  "1": ["美国/加拿大", "America/New_York", true], "7": ["俄罗斯/哈萨克斯坦", "Europe/Moscow", true],
  "20": ["埃及", "Africa/Cairo"], "27": ["南非", "Africa/Johannesburg"], "30": ["希腊", "Europe/Athens"],
  "31": ["荷兰", "Europe/Amsterdam"], "32": ["比利时", "Europe/Brussels"], "33": ["法国", "Europe/Paris"],
  "34": ["西班牙", "Europe/Madrid"], "36": ["匈牙利", "Europe/Budapest"], "39": ["意大利", "Europe/Rome"],
  "40": ["罗马尼亚", "Europe/Bucharest"], "41": ["瑞士", "Europe/Zurich"], "43": ["奥地利", "Europe/Vienna"],
  "44": ["英国", "Europe/London"], "45": ["丹麦", "Europe/Copenhagen"], "46": ["瑞典", "Europe/Stockholm"],
  "47": ["挪威", "Europe/Oslo"], "48": ["波兰", "Europe/Warsaw"], "49": ["德国", "Europe/Berlin"],
  "51": ["秘鲁", "America/Lima"], "52": ["墨西哥", "America/Mexico_City", true], "53": ["古巴", "America/Havana"],
  "54": ["阿根廷", "America/Argentina/Buenos_Aires"], "55": ["巴西", "America/Sao_Paulo", true], "56": ["智利", "America/Santiago"],
  "57": ["哥伦比亚", "America/Bogota"], "58": ["委内瑞拉", "America/Caracas"],
  "60": ["马来西亚", "Asia/Kuala_Lumpur"], "61": ["澳大利亚", "Australia/Sydney", true], "62": ["印尼", "Asia/Jakarta", true],
  "63": ["菲律宾", "Asia/Manila"], "64": ["新西兰", "Pacific/Auckland"], "65": ["新加坡", "Asia/Singapore"],
  "66": ["泰国", "Asia/Bangkok"], "81": ["日本", "Asia/Tokyo"], "82": ["韩国", "Asia/Seoul"], "84": ["越南", "Asia/Ho_Chi_Minh"],
  "86": ["中国", "Asia/Shanghai"], "90": ["土耳其", "Europe/Istanbul"], "91": ["印度", "Asia/Kolkata"],
  "92": ["巴基斯坦", "Asia/Karachi"], "93": ["阿富汗", "Asia/Kabul"], "94": ["斯里兰卡", "Asia/Colombo"],
  "95": ["缅甸", "Asia/Yangon"], "98": ["伊朗", "Asia/Tehran"],
  "211": ["南苏丹", "Africa/Juba"], "212": ["摩洛哥", "Africa/Casablanca"], "213": ["阿尔及利亚", "Africa/Algiers"],
  "216": ["突尼斯", "Africa/Tunis"], "218": ["利比亚", "Africa/Tripoli"], "220": ["冈比亚", "Africa/Banjul"],
  "221": ["塞内加尔", "Africa/Dakar"], "222": ["毛里塔尼亚", "Africa/Nouakchott"], "223": ["马里", "Africa/Bamako"],
  "224": ["几内亚", "Africa/Conakry"], "225": ["科特迪瓦", "Africa/Abidjan"], "226": ["布基纳法索", "Africa/Ouagadougou"],
  "227": ["尼日尔", "Africa/Niamey"], "228": ["多哥", "Africa/Lome"], "229": ["贝宁", "Africa/Porto-Novo"],
  "230": ["毛里求斯", "Indian/Mauritius"], "231": ["利比里亚", "Africa/Monrovia"], "232": ["塞拉利昂", "Africa/Freetown"],
  "233": ["加纳", "Africa/Accra"], "234": ["尼日利亚", "Africa/Lagos"], "235": ["乍得", "Africa/Ndjamena"],
  "236": ["中非", "Africa/Bangui"], "237": ["喀麦隆", "Africa/Douala"], "238": ["佛得角", "Atlantic/Cape_Verde"],
  "240": ["赤道几内亚", "Africa/Malabo"], "241": ["加蓬", "Africa/Libreville"], "242": ["刚果（布）", "Africa/Brazzaville"],
  "243": ["刚果（金）", "Africa/Kinshasa", true], "244": ["安哥拉", "Africa/Luanda"], "245": ["几内亚比绍", "Africa/Bissau"],
  "248": ["塞舌尔", "Indian/Mahe"], "249": ["苏丹", "Africa/Khartoum"], "250": ["卢旺达", "Africa/Kigali"],
  "251": ["埃塞俄比亚", "Africa/Addis_Ababa"], "252": ["索马里", "Africa/Mogadishu"], "253": ["吉布提", "Africa/Djibouti"],
  "254": ["肯尼亚", "Africa/Nairobi"], "255": ["坦桑尼亚", "Africa/Dar_es_Salaam"], "256": ["乌干达", "Africa/Kampala"],
  "257": ["布隆迪", "Africa/Bujumbura"], "258": ["莫桑比克", "Africa/Maputo"], "260": ["赞比亚", "Africa/Lusaka"],
  "261": ["马达加斯加", "Indian/Antananarivo"], "263": ["津巴布韦", "Africa/Harare"], "264": ["纳米比亚", "Africa/Windhoek"],
  "265": ["马拉维", "Africa/Blantyre"], "266": ["莱索托", "Africa/Maseru"], "267": ["博茨瓦纳", "Africa/Gaborone"],
  "268": ["斯威士兰", "Africa/Mbabane"], "269": ["科摩罗", "Indian/Comoro"],
  "351": ["葡萄牙", "Europe/Lisbon"], "352": ["卢森堡", "Europe/Luxembourg"], "353": ["爱尔兰", "Europe/Dublin"],
  "355": ["阿尔巴尼亚", "Europe/Tirane"], "357": ["塞浦路斯", "Asia/Nicosia"], "358": ["芬兰", "Europe/Helsinki"],
  "359": ["保加利亚", "Europe/Sofia"], "370": ["立陶宛", "Europe/Vilnius"], "371": ["拉脱维亚", "Europe/Riga"],
  "372": ["爱沙尼亚", "Europe/Tallinn"], "373": ["摩尔多瓦", "Europe/Chisinau"], "374": ["亚美尼亚", "Asia/Yerevan"],
  "375": ["白俄罗斯", "Europe/Minsk"], "380": ["乌克兰", "Europe/Kyiv"], "381": ["塞尔维亚", "Europe/Belgrade"],
  "385": ["克罗地亚", "Europe/Zagreb"], "420": ["捷克", "Europe/Prague"], "421": ["斯洛伐克", "Europe/Bratislava"],
  "502": ["危地马拉", "America/Guatemala"], "503": ["萨尔瓦多", "America/El_Salvador"], "504": ["洪都拉斯", "America/Tegucigalpa"],
  "505": ["尼加拉瓜", "America/Managua"], "506": ["哥斯达黎加", "America/Costa_Rica"], "507": ["巴拿马", "America/Panama"],
  "509": ["海地", "America/Port-au-Prince"], "591": ["玻利维亚", "America/La_Paz"], "593": ["厄瓜多尔", "America/Guayaquil"],
  "595": ["巴拉圭", "America/Asuncion"], "598": ["乌拉圭", "America/Montevideo"],
  "673": ["文莱", "Asia/Brunei"], "675": ["巴布亚新几内亚", "Pacific/Port_Moresby"], "679": ["斐济", "Pacific/Fiji"],
  "852": ["中国香港", "Asia/Hong_Kong"], "853": ["中国澳门", "Asia/Macau"], "855": ["柬埔寨", "Asia/Phnom_Penh"],
  "856": ["老挝", "Asia/Vientiane"], "880": ["孟加拉国", "Asia/Dhaka"], "886": ["中国台湾", "Asia/Taipei"],
  "960": ["马尔代夫", "Indian/Maldives"], "961": ["黎巴嫩", "Asia/Beirut"], "962": ["约旦", "Asia/Amman"],
  "963": ["叙利亚", "Asia/Damascus"], "964": ["伊拉克", "Asia/Baghdad"], "965": ["科威特", "Asia/Kuwait"],
  "966": ["沙特", "Asia/Riyadh"], "967": ["也门", "Asia/Aden"], "968": ["阿曼", "Asia/Muscat"],
  "970": ["巴勒斯坦", "Asia/Gaza"], "971": ["阿联酋", "Asia/Dubai"], "972": ["以色列", "Asia/Jerusalem"],
  "973": ["巴林", "Asia/Bahrain"], "974": ["卡塔尔", "Asia/Qatar"], "975": ["不丹", "Asia/Thimphu"],
  "976": ["蒙古", "Asia/Ulaanbaatar"], "977": ["尼泊尔", "Asia/Kathmandu"], "992": ["塔吉克斯坦", "Asia/Dushanbe"],
  "993": ["土库曼斯坦", "Asia/Ashgabat"], "994": ["阿塞拜疆", "Asia/Baku"], "995": ["格鲁吉亚", "Asia/Tbilisi"],
  "996": ["吉尔吉斯斯坦", "Asia/Bishkek"], "998": ["乌兹别克斯坦", "Asia/Tashkent"]
};

// 手机号（纯数字）→ 区号（在时区表里找，最长匹配）
function watTzCode(digits) {
  if (!digits) return "";
  for (const n of [3, 2, 1]) {
    const cc = digits.slice(0, n);
    if (WAT_CC_TZ[cc]) return cc;
  }
  return "";
}

// 客户当地时间：{ country, time "17:42", hour, diff（比你晚/早几小时，负数=晚）, multi, night, work }
function watLocalTime(cc, now) {
  const row = WAT_CC_TZ[cc];
  if (!row) return null;
  now = now || new Date();
  try {
    const parts = new Intl.DateTimeFormat("en-GB", { timeZone: row[1], hour: "2-digit", minute: "2-digit", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
    const get = (t) => Number((parts.find((p) => p.type === t) || {}).value);
    const hour = get("hour"), minute = get("minute");
    // 和本机时间差几小时（按“墙上时间”算）
    const remoteMs = Date.UTC(get("year"), get("month") - 1, get("day"), hour, minute);
    const localMs = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours(), now.getMinutes());
    const diff = Math.round((remoteMs - localMs) / 360000) / 10;
    return {
      country: row[0], tz: row[1], multi: !!row[2],
      time: String(hour).padStart(2, "0") + ":" + String(minute).padStart(2, "0"),
      hour, diff,
      night: hour >= 22 || hour < 7,
      work: hour >= 9 && hour < 18
    };
  } catch (_) { return null; }
}

function watDiffText(diff) {
  if (!diff) return "和你同一时间";
  const h = Math.abs(diff);
  return (diff < 0 ? "比你晚 " : "比你早 ") + (Number.isInteger(h) ? h : h.toFixed(1)) + " 小时";
}

// ---------- 数字和价格检查：从一段文字里找出所有数字（统一成数值） ----------
// 认得：38、3,800、3 800、1.5、15k、1.5万、3千、三十八、两千五百、百分之二十、阿拉伯/波斯数字、"30 thousand"
var WAT_CN_DIGIT = { "零": 0, "〇": 0, "一": 1, "二": 2, "两": 2, "三": 3, "四": 4, "五": 5, "六": 6, "七": 7, "八": 8, "九": 9 };
var WAT_CN_UNIT = { "十": 10, "百": 100, "千": 1000, "万": 10000, "亿": 100000000 };

function watCnToNumber(s) {
  // 中文数字 → 数值（如 三十八、两千五百、一万二千、十五）
  let total = 0, section = 0, num = 0;
  for (const ch of s) {
    if (ch in WAT_CN_DIGIT) num = WAT_CN_DIGIT[ch];
    else if (ch === "十" || ch === "百" || ch === "千") { section += (num || (ch === "十" ? 1 : 0)) * WAT_CN_UNIT[ch]; num = 0; }
    else if (ch === "万" || ch === "亿") { total += (section + num) * WAT_CN_UNIT[ch]; section = 0; num = 0; }
  }
  return total + section + num;
}

function watExtractNumbers(text) {
  let t = String(text || "");
  // 阿拉伯-印度数字、波斯数字 → 0-9；阿拉伯小数点/千分位
  t = t.replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
       .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06F0))
       .replace(/\u066B/g, ".").replace(/\u066C/g, ",");
  // 全角数字
  t = t.replace(/[０-９]/g, (d) => String(d.charCodeAt(0) - 0xFF10)).replace(/．/g, ".").replace(/，(?=\d{3}\b)/g, ",");
  const out = [];
  // 百分之二十 / 百分之20
  t = t.replace(/百分之([零〇一二两三四五六七八九十百]+|\d+(?:\.\d+)?)/g, (m, n) => { out.push(/\d/.test(n) ? parseFloat(n) : watCnToNumber(n)); return " "; });
  // 阿拉伯数字（可带千分位/小数）+ 可选 万/千/亿/k/thousand/million
  const re = /(\d{1,3}(?:[,\u00A0\u202F ]\d{3})+(?:\.\d+)?|\d+(?:[.,]\d+)?)\s*(万|千|亿|k\b|K\b|thousand|million|mil\b|mille|milles|millions?|ألف|آلاف|مليون)?/g;
  t = t.replace(re, (m, n, unit) => {
    let s = n.replace(/[\u00A0\u202F ]/g, "");
    // "1,5" 这种欧洲小数写法（逗号后不是 3 位）当小数
    if (/^\d+,\d{1,2}$/.test(s)) s = s.replace(",", ".");
    else s = s.replace(/,/g, "");
    let v = parseFloat(s);
    if (isNaN(v)) return m;
    const u = (unit || "").toLowerCase();
    if (u === "万") v *= 10000;
    else if (u === "千" || u === "k" || u === "thousand" || u === "mille" || u === "milles" || u === "ألف" || u === "آلاف") v *= 1000;
    else if (u === "亿") v *= 100000000;
    else if (u === "million" || u === "millions" || u === "mil" || u === "مليون") v *= 1000000;
    out.push(v);
    return " ";
  });
  // 中文数字（至少两个字，或带单位，避免把“一个”“一下”当成数字）
  t.replace(/[零〇一二两三四五六七八九十百千万亿]{2,}/g, (m) => {
    if (/^[一二两三四五六七八九]$/.test(m)) return m;
    if (/^(一一|一些|一下|一起|一直|一定|一样|万一|千万)$/.test(m)) return m;
    const v = watCnToNumber(m);
    if (v) out.push(v);
    return m;
  });
  return out;
}

// 对比原文和译文的数字。只比较 ≥10 的数和小数（1–9 这样的小数字经常被写成单词，容易误报）
// 返回 null = 没问题；否则 { missing: [原文有、译文没有], extra: [译文有、原文没有] }
function watCompareNumbers(src, dst) {
  const key = (v) => String(Math.round(v * 10000) / 10000);
  const pick = (arr) => new Set(arr.filter((v) => v >= 10 || !Number.isInteger(v)).map(key));
  // 月份（12月 → December）和折扣（八五折 → 15% off）在译文里常换成别的写法，不参与比较
  const s = String(src || "")
    .replace(/(\d{1,2}|[一二三四五六七八九十]{1,3})\s*月份?/g, " ")
    .replace(/[\d.一二三四五六七八九十]+\s*折/g, " ");
  const a = pick(watExtractNumbers(s));
  const b = pick(watExtractNumbers(dst));
  const missing = [...a].filter((x) => !b.has(x));
  const extra = [...b].filter((x) => !a.has(x));
  // 只在“原文的数字在译文里找不到”时提醒（写错的数字总会表现为这一点）
  if (!missing.length) return null;
  return { missing, extra };
}
