import { jsonResponse } from "../_utils.js";
import { inferLanguageFromCountry } from "./leads.js";
import { getUserMailSettings } from "./crm-settings.js";
import { ensureColumns } from "../_schema.js";
import { sendViaSmtp, listSenderAccounts, normalizeEmail } from "../_smtp.js";
import { ensureTrackingSchema, newTrackToken, buildTrackedHtml } from "../_email_tracking.js";
import {
  ensureOutreachGuardSchema, checkBeforeSend, claimSendingSlot, unsubscribeUrl, withUnsubscribeFooter,
  unsubscribeHeaders, dailyLimitOf, sentInLast24h, isUnsubscribed
} from "../_outreach_guard.js";

// ---- 外语信防中文混入 ----
// 线索的 business_type / product_tags / notes 等内部字段是中文记录（搜客入库口径），
// 绝不能原样填进外语开发信。规则：非中文信里，描述类字段含中文就整段降级为
// 对应语言的通用表述（客户类型/产品大类本地化标签），名称类字段剔除中文后
// 保留拉丁部分、无可保留内容则用通用称呼；签名人名「蒋子文」例外保留。
// 最后还有一道全文兜底清洗（主题+正文），自定义模板也一样。
const CJK_RE = /[㐀-䶿一-鿿豈-﫿]/;
const hasCJK = (v) => CJK_RE.test(String(v || ""));

function cleanupForeignText(text) {
  return String(text || "")
    .split("\n")
    .map((line) => line
      .replace(/\(\s*\)/g, "")
      .replace(/\s+([,.;:!?])/g, "$1")
      .replace(/([,;])\s*([,.;:])/g, "$2")
      .replace(/[ \t]{2,}/g, " ")
      .replace(/^[\s,;·|/-]+|[\s·|/-]+$/g, "")
      .trimEnd())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// 剔除中文字符与中文标点；签名人名「蒋子文」保留。
function stripCJK(text) {
  const KEEP = "\uE000KEEPNAME\uE001";
  const protectedText = String(text || "").split("蒋子文").join(KEEP);
  const stripped = protectedText.replace(/[㐀-䶿一-鿿豈-﫿　-〿＀-￯]/g, " ");
  return cleanupForeignText(stripped.split(KEEP).join("蒋子文"));
}

// 名称类（公司名/联系人/负责人）：剔中文后保留拉丁部分，不够成词则用 fallback。
function safeName(value, lang, fallback = "") {
  const v = String(value || "").trim();
  if (!v) return fallback;
  if (lang === "zh" || !hasCJK(v)) return v;
  const cleaned = stripCJK(v);
  return /[A-Za-zÀ-ɏ]{2,}/.test(cleaned) || cleaned.includes("蒋子文") ? cleaned : fallback;
}

// 描述类（业务类型/产品标签/备注/下一步动作）：含中文整段降级，不拼残句。
function safeDescriptive(value, lang, fallback = "") {
  const v = String(value || "").trim();
  if (lang === "zh" || !hasCJK(v)) return v;
  return fallback;
}

const YOUR_COMPANY = { en: "your company", de: "Ihr Unternehmen", fr: "votre entreprise", es: "su empresa", pt: "sua empresa", ru: "ваша компания", ar: "شركتكم", zh: "贵司" };
const YOUR_TEAM = { en: "your team", de: "Ihr Team", fr: "votre équipe", es: "su equipo", pt: "sua equipe", ru: "ваша команда", ar: "فريقكم", zh: "贵司团队" };

// 中文职位 -> 对应语言职位；认不出则留空，绝不把中文职位填进外语信。
const TITLE_ZH_MAP = [
  [/采购|供应链/, { en: "Purchasing Manager", de: "Einkaufsleiter", fr: "responsable des achats", es: "gerente de compras", pt: "gerente de compras", ru: "менеджер по закупкам", ar: "مدير المشتريات" }],
  [/总经理|董事总经理|老板|创始人|法人/, { en: "Managing Director", de: "Geschäftsführer", fr: "directeur général", es: "director general", pt: "diretor-geral", ru: "генеральный директор", ar: "المدير العام" }],
  [/销售/, { en: "Sales Manager", de: "Vertriebsleiter", fr: "responsable des ventes", es: "gerente de ventas", pt: "gerente de vendas", ru: "менеджер по продажам", ar: "مدير المبيعات" }],
  [/董事/, { en: "Director", de: "Direktor", fr: "directeur", es: "director", pt: "diretor", ru: "директор", ar: "مدير" }],
  [/经理|主管|负责人/, { en: "Manager", de: "Manager", fr: "responsable", es: "gerente", pt: "gerente", ru: "менеджер", ar: "مدير" }]
];
function localizedTitle(value, lang) {
  const v = String(value || "").trim();
  if (lang === "zh" || !hasCJK(v)) return v;
  for (const [re, labels] of TITLE_ZH_MAP) if (re.test(v)) return labels[lang] || labels.en;
  return "";
}

// 全文兜底：非中文信主题/正文若仍有中文（自定义模板手写中文、原始字段漏网），
// 一律剔除（签名人名除外）并清理残留标点。
function guardForeignText(text, lang) {
  if (lang === "zh" || !hasCJK(text)) return String(text || "");
  return stripCJK(text);
}
function guardForeignDraft(draft, lang) {
  if (lang === "zh") return draft;
  return { ...draft, subject: guardForeignText(draft.subject, lang), body: guardForeignText(draft.body, lang) };
}

// 落款 WhatsApp 固定号码（2026-12-10 用户指定）：不随存量设置漂移，
// 所有语言/场景、默认模板与自定义模板、预览与实际发送统一带此号码。
const SIGNATURE_WHATSAPP = "+86 185 5270 9488";
const SIGNATURE_WHATSAPP_DIGITS = "18552709488";
const SIGNATURE_WEBSITE = "https://wildgeeseworkwear.com";

function buildSignature(settings, lang = "en") {
  const rawName = String((settings && settings.sender_name) || "").trim();
  // 定稿落款：蒋子文 · WILD GEESE。存量签名若是公司名/含中文公司名，一律归一到定稿；
  // 其他员工姓名则保留「姓名 · WILD GEESE」。
  let name;
  if (!rawName || rawName.includes("蒋子文") || /wild\s*geese/i.test(rawName)) name = "蒋子文 · WILD GEESE";
  else {
    const cleaned = lang === "zh" ? rawName : stripCJK(rawName);
    name = cleaned ? `${cleaned} · WILD GEESE` : "蒋子文 · WILD GEESE";
  }
  const phone = (settings && settings.phone) || "";
  const contactLine = [
    SIGNATURE_WEBSITE,
    `WhatsApp: ${SIGNATURE_WHATSAPP}`,
    phone && phone.replace(/\D/g, "") !== SIGNATURE_WHATSAPP_DIGITS ? `Tel: ${phone}` : ""
  ].filter(Boolean).join(" | ");
  return `${name}\n${contactLine}`;
}

// 落款兜底：自定义模板可能没写 {signature}、手写了旧落款（如只有
// 「Wild Geese Workwear + 官网」），或发送前被手动编辑删掉联系方式。
// 生成草稿与实际发送前统一检查，缺哪项补哪项（蒋子文 · WILD GEESE /
// 官网 / WhatsApp），已有则不重复添加。
function ensureSignature(body) {
  const text = String(body || "").trimEnd();
  const digits = text.replace(/\D/g, "");
  const hasName = text.includes("蒋子文");
  const hasWebsite = /wildgeeseworkwear\.com/i.test(text);
  const hasWhatsApp = digits.includes(SIGNATURE_WHATSAPP_DIGITS);
  if (hasName && hasWebsite && hasWhatsApp) return text;
  const lines = [];
  if (!hasName) lines.push("蒋子文 · WILD GEESE");
  const contact = [
    hasWebsite ? "" : SIGNATURE_WEBSITE,
    hasWhatsApp ? "" : `WhatsApp: ${SIGNATURE_WHATSAPP}`
  ].filter(Boolean).join(" | ");
  if (contact) lines.push(contact);
  return text ? `${text}\n${lines.join("\n")}` : lines.join("\n");
}

function greetingFor(lead, lang) {
  const contact = safeName(lead.contact, lang, "");
  const company = safeName(lead.company, lang, "");
  if (!contact && !company) {
    return { en: "Hi there,", de: "Hallo zusammen,", fr: "Bonjour,", es: "Hola,", pt: "Olá,", ru: "Здравствуйте!", ar: "مرحباً،", zh: "您好：" }[lang] || "Hi there,";
  }
  const parts = contact.split(/\s+/).filter(Boolean);
  const first = parts[0] || "";
  const last = parts.length > 1 ? parts[parts.length - 1] : first;

  if (lang === "de") return last ? `Hallo Herr/Frau ${last},` : `Hallo ${company}-Team,`;
  if (lang === "fr") return first ? `Bonjour ${first},` : `Bonjour l'équipe ${company},`;
  if (lang === "es") return first ? `Hola ${first},` : `Hola equipo de ${company},`;
  if (lang === "pt") return first ? `Olá ${first},` : `Olá equipe da ${company},`;
  if (lang === "ru") return first ? `Здравствуйте, ${first}!` : `Здравствуйте, команда ${company}!`;
  if (lang === "ar") return first ? `مرحباً ${first}،` : `مرحباً فريق ${company}،`;
  if (lang === "zh") return first ? `您好 ${contact}：` : `您好 ${company || "贵司"} 团队：`;
  return first ? `Hi ${first},` : `Hi ${company} Team,`;
}

function angleContext(lead) {
  const raw = `${lead.business_type || ""} ${lead.notes || ""}`.toLowerCase();
  const country = String(lead.country || "").toLowerCase();
  const isPrivateLabel = /private|own-brand|oem|odm|manufacturer|自有品牌|贴牌/.test(raw);
  const isTender = /tender|procurement|world bank|招标/.test(raw);
  const isEu = /germany|france|spain|italy|uk|netherlands|austria|switzerland|poland|belgium|sweden|europe|德|法|欧/.test(country);
  const isHotRain = /philippines|singapore|malaysia|indonesia|thailand|vietnam|qatar|uae|saudi|oman|kuwait|中东|菲律宾/.test(country);
  return { isPrivateLabel, isTender, isEu, isHotRain };
}


// ---- 按客户信息个性化：客户类型分类、产品识别、个性化开场句、占位符 ----
const PRODUCT_NAMES = {
  en: { hivis: "hi-vis workwear", rain: "waterproof rainwear", fr: "flame-retardant (FR) workwear", workwear: "protective workwear" },
  de: { hivis: "Warnschutzbekleidung", rain: "Regenbekleidung", fr: "flammhemmende Schutzbekleidung (FR)", workwear: "Arbeitsschutzbekleidung" },
  fr: { hivis: "vêtements haute visibilité", rain: "vêtements de pluie", fr: "vêtements ignifugés (FR)", workwear: "vêtements de protection" },
  es: { hivis: "ropa de alta visibilidad", rain: "ropa impermeable", fr: "ropa ignífuga (FR)", workwear: "ropa de protección laboral" },
  pt: { hivis: "vestuário refletivo", rain: "vestuário impermeável", fr: "vestuário antichama (FR)", workwear: "vestuário de proteção" },
  ru: { hivis: "сигнальная спецодежда", rain: "влагозащитная спецодежда", fr: "огнестойкая спецодежда (FR)", workwear: "защитная спецодежда" },
  ar: { hivis: "ملابس عمل عاكسة", rain: "ملابس مطر واقية", fr: "ملابس مقاومة للهب (FR)", workwear: "ملابس عمل وقائية" },
  zh: { hivis: "反光工装", rain: "防水雨衣", fr: "阻燃工装", workwear: "防护工装" }
};
const JOIN_WORD = { en: " and ", de: " und ", fr: " et ", es: " y ", pt: " e ", ru: " и ", ar: " و", zh: "与" };
const COUNTRY_NAMES = {
  en: { Netherlands: "the Netherlands", "United States": "the United States", USA: "the USA", "United Kingdom": "the United Kingdom", UK: "the UK", UAE: "the UAE" },
  de: { Germany: "Deutschland", France: "Frankreich", Spain: "Spanien", Italy: "Italien", Netherlands: "den Niederlanden", Austria: "Österreich", Switzerland: "der Schweiz", Poland: "Polen", "United Kingdom": "Großbritannien", UK: "Großbritannien", "United States": "den USA", USA: "den USA", Canada: "Kanada", Australia: "Australien", Sweden: "Schweden", Belgium: "Belgien" },
  fr: { Germany: "Allemagne", France: "France", Spain: "Espagne", Italy: "Italie", Netherlands: "Pays-Bas", Austria: "Autriche", Switzerland: "Suisse", Poland: "Pologne", "United Kingdom": "Royaume-Uni", UK: "Royaume-Uni", "United States": "États-Unis", USA: "États-Unis", Canada: "Canada", Australia: "Australie", Sweden: "Suède", Belgium: "Belgique" },
  es: { Germany: "Alemania", France: "Francia", Spain: "España", Italy: "Italia", Netherlands: "Países Bajos", Austria: "Austria", Switzerland: "Suiza", Poland: "Polonia", "United Kingdom": "Reino Unido", UK: "Reino Unido", "United States": "Estados Unidos", USA: "Estados Unidos", Canada: "Canadá", Australia: "Australia" },
  pt: { Germany: "Alemanha", France: "França", Spain: "Espanha", Italy: "Itália", Netherlands: "Países Baixos", Austria: "Áustria", Switzerland: "Suíça", Poland: "Polônia", "United Kingdom": "Reino Unido", UK: "Reino Unido", "United States": "Estados Unidos", USA: "Estados Unidos", Canada: "Canadá", Australia: "Austrália" },
  ru: { Germany: "Германии", France: "Франции", Spain: "Испании", Italy: "Италии", Netherlands: "Нидерландах", Austria: "Австрии", Switzerland: "Швейцарии", Poland: "Польше", "United Kingdom": "Великобритании", UK: "Великобритании", "United States": "США", USA: "США", Canada: "Канаде", Australia: "Австралии", UAE: "ОАЭ", Qatar: "Катаре", "Saudi Arabia": "Саудовской Аравии" },
  ar: { Germany: "ألمانيا", France: "فرنسا", Spain: "إسبانيا", Italy: "إيطاليا", Netherlands: "هولندا", Austria: "النمسا", Switzerland: "سويسرا", Poland: "بولندا", "United Kingdom": "المملكة المتحدة", UK: "المملكة المتحدة", "United States": "الولايات المتحدة", USA: "الولايات المتحدة", Canada: "كندا", Australia: "أستراليا", Sweden: "السويد", Belgium: "بلجيكا", UAE: "الإمارات", Qatar: "قطر", "Saudi Arabia": "السعودية" },
  zh: { Germany: "德国", France: "法国", Spain: "西班牙", Italy: "意大利", Netherlands: "荷兰", Austria: "奥地利", Switzerland: "瑞士", Poland: "波兰", Belgium: "比利时", Sweden: "瑞典", "United Kingdom": "英国", UK: "英国", "United States": "美国", USA: "美国", Canada: "加拿大", Australia: "澳大利亚", UAE: "阿联酋", Qatar: "卡塔尔", "Saudi Arabia": "沙特", Philippines: "菲律宾", Singapore: "新加坡", Malaysia: "马来西亚", China: "中国" }
};
const CUSTOMER_TYPE_LABEL = {
  en: { distributor: "PPE distributor", brand: "workwear brand", enduser: "end-user procurement team", rental: "workwear rental service provider", alliance: "purchasing alliance", importer: "importer-wholesaler", ecommerce: "online workwear retailer", chain: "retail chain with own-brand workwear", generic: "protective workwear buyer" },
  de: { distributor: "Arbeitsschutz-Fachhändler", brand: "Workwear-Marke", enduser: "Einkaufsteam eines Endkunden", rental: "Textil-Service / Berufskleidungs-Vermieter", alliance: "Einkaufsverbund", importer: "Importeur und Großhändler", ecommerce: "Online-Händler für Arbeitskleidung", chain: "Handelskette mit Eigenmarke", generic: "Einkäufer für Schutzbekleidung" },
  fr: { distributor: "distributeur EPI", brand: "marque de vêtements de travail", enduser: "service achats utilisateur final", rental: "prestataire de location de vêtements de travail", alliance: "groupement d'achats", importer: "importateur-grossiste", ecommerce: "vendeur en ligne de vêtements de travail", chain: "chaîne de magasins avec marque propre", generic: "acheteur de vêtements de protection" },
  es: { distributor: "distribuidor de EPP", brand: "marca de ropa laboral", enduser: "equipo de compras de usuario final", rental: "empresa de alquiler de ropa laboral", alliance: "central de compras", importer: "importador-mayorista", ecommerce: "tienda online de ropa laboral", chain: "cadena minorista con marca propia", generic: "comprador de ropa de protección" },
  pt: { distributor: "distribuidor de EPIs", brand: "marca de vestuário de trabalho", enduser: "equipe de compras de usuário final", rental: "empresa de aluguel de vestuário de trabalho", alliance: "central de compras", importer: "importador-atacadista", ecommerce: "loja online de vestuário de trabalho", chain: "rede varejista com marca própria", generic: "comprador de vestuário de proteção" },
  ru: { distributor: "дистрибьютор СИЗ", brand: "бренд спецодежды", enduser: "закупочная команда конечного заказчика", rental: "сервис аренды спецодежды", alliance: "закупочный союз", importer: "импортёр-оптовик", ecommerce: "онлайн-продавец спецодежды", chain: "розничная сеть с собственной маркой", generic: "покупатель защитной спецодежды" },
  ar: { distributor: "موزع معدات سلامة", brand: "علامة ملابس عمل", enduser: "فريق مشتريات مستخدم نهائي", rental: "مزود خدمة تأجير ملابس العمل", alliance: "تحالف شراء", importer: "مستورد وتاجر جملة", ecommerce: "بائع ملابس عمل عبر الإنترنت", chain: "سلسلة متاجر بعلامة خاصة", generic: "مشتري ملابس عمل وقائية" },
  zh: { distributor: "劳保分销商", brand: "品牌商", enduser: "终端采购", rental: "工装租赁服务商", alliance: "采购联盟", importer: "进口批发商", ecommerce: "电商零售商", chain: "连锁零售自有品牌", generic: "防护工装采购方" }
};

function classifyCustomerType(lead) {
  const biz = String(lead.business_type || "");
  const verdict = String(lead.channel_verdict || "");
  if (verdict === "rental_service" || /工装租赁|租赁服务商|textil[-\s]?service|workwear rental|berufskleidung.*(miete|leasing)/i.test(biz)) return "rental";
  if (verdict === "purchasing_alliance" || /采购联盟|采购合作社|einkaufsverbund|einkaufsgenossenschaft|buying group|purchasing alliance/i.test(biz)) return "alliance";
  if (verdict === "ecommerce_retailer" || /电商零售商|在线零售|网店卖家|online[-\s]?(shop|store|retail)|e-?commerce|amazon|ebay/i.test(biz)) return "ecommerce";
  if (verdict === "chain_private_label" || /连锁零售|建材连锁|baumarkt|diy (chain|retail)|retail chain/i.test(biz)) return "chain";
  if (verdict === "importer_wholesaler" || /进口批发商|进口商|importer/i.test(biz)) return "importer";
  if (/终端采购|end[\s-]?user/i.test(biz)) return "enduser";
  if (/品牌商|private[\s-]?label|own[\s-]?brand|eigenmarke/i.test(biz)) return "brand";
  if (/分销|经销|distribut|wholesal|importer|fachhandel|großhandel|grosshandel|händler|haendler|dealer|reseller/i.test(biz)) return "distributor";
  const raw = `${biz} ${lead.product_tags || ""} ${lead.notes || ""}`.toLowerCase();
  if (/private|own-brand|oem|odm|贴牌|自有品牌/.test(raw)) return "brand";
  if (/tender|procurement|招标|终端/.test(raw)) return "enduser";
  if (/distributor|importer|wholesaler|wholesale|fachhandel|经销|进口|批发|贸易商/.test(raw)) return "distributor";
  return "generic";
}

function leadProductKeys(lead) {
  const raw = `${lead.business_type || ""} ${lead.product_tags || ""} ${lead.notes || ""}`.toLowerCase();
  const keys = [];
  if (/20471|hi-?vis|high[\s-]?vis|warnschutz|reflective|反光/.test(raw)) keys.push("hivis");
  if (/343|rain|waterproof|regen|雨衣|防水/.test(raw)) keys.push("rain");
  if (/\bfr\b|flame|fire[\s-]?retardant|阻燃|1149|13034/.test(raw)) keys.push("fr");
  return keys.length ? keys.slice(0, 3) : ["workwear"];
}

function localizedProducts(lead, lang) {
  const names = PRODUCT_NAMES[lang] || PRODUCT_NAMES.en;
  const list = leadProductKeys(lead).map((k) => names[k]);
  if (list.length === 1) return list[0];
  const join = JOIN_WORD[lang] || " and ";
  return list.slice(0, -1).join(lang === "zh" ? "、" : ", ") + join + list[list.length - 1];
}

const ZH_COUNTRY_TO_EN = { 德国: "Germany", 法国: "France", 西班牙: "Spain", 意大利: "Italy", 荷兰: "Netherlands", 奥地利: "Austria", 瑞士: "Switzerland", 波兰: "Poland", 比利时: "Belgium", 瑞典: "Sweden", 英国: "United Kingdom", 美国: "United States", 加拿大: "Canada", 澳大利亚: "Australia", 阿联酋: "UAE", 卡塔尔: "Qatar", 沙特: "Saudi Arabia", 沙特阿拉伯: "Saudi Arabia", 菲律宾: "Philippines", 新加坡: "Singapore", 马来西亚: "Malaysia", 印度尼西亚: "Indonesia", 泰国: "Thailand", 越南: "Vietnam", 日本: "Japan", 韩国: "South Korea", 俄罗斯: "Russia", 葡萄牙: "Portugal", 墨西哥: "Mexico", 巴西: "Brazil", 阿曼: "Oman", 科威特: "Kuwait", 中国: "China", 巴林: "Bahrain", 约旦: "Jordan", 埃及: "Egypt", 巴基斯坦: "Pakistan", 孟加拉: "Bangladesh", 孟加拉国: "Bangladesh", 土耳其: "Turkey", 印度: "India", 新西兰: "New Zealand", 伊拉克: "Iraq", 黎巴嫩: "Lebanon", 以色列: "Israel", 南非: "South Africa", 阿根廷: "Argentina", 智利: "Chile", 希腊: "Greece", 丹麦: "Denmark", 挪威: "Norway", 芬兰: "Finland", 爱尔兰: "Ireland", 捷克: "Czech Republic", 匈牙利: "Hungary", 罗马尼亚: "Romania", 乌克兰: "Ukraine", 台湾: "Taiwan", 香港: "Hong Kong" };
function localizedCountry(lead, lang) {
  const raw = String(lead.country || "").trim();
  if (!raw) return "";
  const map = COUNTRY_NAMES[lang] || {};
  if (map[raw]) return map[raw];
  if (hasCJK(raw)) {
    const en = ZH_COUNTRY_TO_EN[raw];
    if (!en) return lang === "zh" ? raw : "";
    return lang === "zh" ? raw : (map[en] || en);
  }
  return raw;
}

function countryClause(lead, lang) {
  const c = localizedCountry(lead, lang);
  if (!c) return "";
  if (lang === "zh") return `（${c}市场）`;
  if (lang === "ru") return ` в ${c}`;
  if (lang === "ar") return ` في ${c}`;
  if (lang === "fr") return ` en ${c}`;
  if (lang === "es" || lang === "pt") return ` en ${c}`.replace(" en ", lang === "pt" ? " na " : " en ");
  return ` in ${c}`;
}

// 个性化开场：观察句（公司+产品+国家）+ 按客户类型的痛点句
const INTRO_TEMPLATES = {
  en: {
    distributor: "I noticed {company} distributes {products}{country}. For distributors, the hard part is usually keeping core styles and sizes available without tying up cash in oversized orders.",
    brand: "I noticed {company} runs its own range including {products}{country}. For brands, flexible small-batch restocks and quick new-style launches make a real difference.",
    enduser: "I understand {company} equips its teams with {products}{country}. For in-house procurement, consistent sizing, reliable protection and dependable replenishment usually matter most.",
    rental: "I noticed {company} provides workwear rental and laundry services{country}, including {products}. For rental providers, steady replenishment, consistent sizing across repeat orders and garments that survive industrial washing matter most.",
    alliance: "I noticed {company} buys centrally for its member stores{country}, including {products}. For a purchasing alliance, one reliable factory source that can serve many members with consistent quality makes a real difference.",
    importer: "I noticed {company} imports and wholesales {products}{country} to local dealers. For importer-wholesalers, stable quality from batch to batch and flexible mixed orders usually matter most.",
    ecommerce: "I noticed {company} sells {products} online{country}. For online sellers, small-batch flexibility, fast restocks of bestsellers and good product photos/samples help keep listings moving.",
    chain: "I noticed {company} carries own-brand workwear{country}, including {products}. For retail chains, private-label customization (your logo, colors and packaging) with dependable replenishment is usually the key.",
    generic: "I came across {company} while looking at {products} suppliers{country}. If you are reviewing factory options for your next restock, a friendly source factory may be worth getting to know."
  },
  de: {
    distributor: "Mir ist aufgefallen, dass {company} {products}{country} vertreibt. Für Fachhändler ist es meist die Herausforderung, Kernartikel und Größen verfügbar zu halten, ohne zu viel Kapital in großen Bestellmengen zu binden.",
    brand: "Mir ist aufgefallen, dass {company} eine eigene Kollektion mit {products}{country} führt. Bei Marken sind flexible kleinere Nachbestellungen und neue Styles oft der entscheidende Punkt.",
    enduser: "Ich habe gesehen, dass {company} seine Teams mit {products}{country} ausstattet. Für den eigenen Einkauf zählen meist gleichbleibende Größen, verlässlicher Schutz und pünktliche Nachlieferung.",
    rental: "Mir ist aufgefallen, dass {company} Berufskleidung im Miet- und Wäscheservice anbietet{country}, darunter {products}. Für Textil-Service-Anbieter zählen vor allem verlässliche Nachlieferung, gleichbleibende Größen bei Wiederholbestellungen und Kleidung, die industrielle Wäsche gut übersteht.",
    alliance: "Mir ist aufgefallen, dass {company} zentral für seine Mitgliedsbetriebe einkauft{country}, darunter {products}. Für einen Einkaufsverbund macht eine verlässliche Bezugsquelle direkt ab Werk, die viele Mitglieder mit gleichbleibender Qualität beliefern kann, einen echten Unterschied.",
    importer: "Mir ist aufgefallen, dass {company} {products}{country} importiert und an lokale Händler weiterverkauft. Für Importeure und Großhändler zählen meist gleichbleibende Qualität von Charge zu Charge und flexible Mischbestellungen.",
    ecommerce: "Mir ist aufgefallen, dass {company} {products} online verkauft{country}. Für Online-Händler helfen kleine Mengen, schnelles Nachbestellen der Bestseller und gute Muster, die Listings am Laufen zu halten.",
    chain: "Mir ist aufgefallen, dass {company} Arbeitskleidung unter eigener Marke führt{country}, darunter {products}. Für Handelsketten ist meist die Eigenmarken-Anpassung (Ihr Logo, Ihre Farben und Verpackung) mit verlässlicher Nachlieferung der Schlüssel.",
    generic: "Bei der Recherche zu Anbietern von {products}{country} bin ich auf {company} gestoßen. Falls Sie für die nächste Nachbestellung eine Bezugsquelle direkt ab Werk kennenlernen möchten, könnte sich ein Blick lohnen."
  },
  fr: {
    distributor: "J'ai remarqué que {company} distribue {products}{country}. Pour les distributeurs, le plus difficile est souvent de garder les modèles et tailles clés disponibles sans immobiliser trop de trésorerie en gros volumes.",
    brand: "J'ai remarqué que {company} développe sa propre gamme, dont {products}{country}. Pour les marques, des réassorts flexibles en petites quantités et des nouveautés rapides font souvent la différence.",
    enduser: "Je comprends que {company} équipe ses équipes en {products}{country}. Pour les achats internes, la régularité des tailles, une protection fiable et un réassort ponctuel comptent généralement le plus.",
    rental: "J'ai remarqué que {company} propose la location et l'entretien de vêtements de travail{country}, dont {products}. Pour ces prestataires, un réassort régulier, des tailles constantes d'une commande à l'autre et des vêtements qui résistent au lavage industriel comptent le plus.",
    alliance: "J'ai remarqué que {company} achète de manière centralisée pour ses magasins membres{country}, dont {products}. Pour un groupement d'achats, une usine source fiable capable de servir de nombreux membres avec une qualité constante fait une vraie différence.",
    importer: "J'ai remarqué que {company} importe et revend en gros {products}{country} aux revendeurs locaux. Pour les importateurs-grossistes, une qualité stable d'un lot à l'autre et des commandes mixtes flexibles comptent généralement le plus.",
    ecommerce: "J'ai remarqué que {company} vend {products} en ligne{country}. Pour les vendeurs en ligne, de petites quantités, un réassort rapide des meilleures ventes et de bons échantillons aident à faire tourner les annonces.",
    chain: "J'ai remarqué que {company} propose des vêtements de travail en marque propre{country}, dont {products}. Pour les chaînes de magasins, la personnalisation en marque propre (votre logo, vos couleurs et emballages) avec un réassort fiable est généralement la clé.",
    generic: "Je suis tombé sur {company} en regardant les fournisseurs de {products}{country}. Si vous comparez des options d'usine pour votre prochain réassort, une usine source à taille humaine peut valoir le coup d'œil."
  },
  es: {
    distributor: "Vi que {company} distribuye {products}{country}. Para los distribuidores, lo difícil suele ser mantener disponibles los modelos y tallas clave sin inmovilizar capital en pedidos grandes.",
    brand: "Vi que {company} tiene su propia línea, incluidos {products}{country}. Para las marcas, las reposiciones flexibles en cantidades pequeñas y los lanzamientos ágiles marcan la diferencia.",
    enduser: "Entiendo que {company} equipa a sus equipos con {products}{country}. Para compras internas, lo que más suele importar es la consistencia de tallas, una protección confiable y una reposición puntual.",
    rental: "Vi que {company} ofrece alquiler y lavado de ropa laboral{country}, incluida {products}. Para estas empresas, lo más importante es una reposición constante, tallas consistentes en pedidos repetidos y prendas que resistan el lavado industrial.",
    alliance: "Vi que {company} compra de forma centralizada para sus tiendas asociadas{country}, incluida {products}. Para una central de compras, una fábrica de origen confiable que pueda atender a muchos socios con calidad constante marca una gran diferencia.",
    importer: "Vi que {company} importa y vende al por mayor {products}{country} a distribuidores locales. Para importadores-mayoristas, la calidad estable entre lotes y los pedidos mixtos flexibles suelen importar más.",
    ecommerce: "Vi que {company} vende {products} en línea{country}. Para vendedores online, cantidades pequeñas, reposición rápida de los más vendidos y buenas muestras ayudan a mantener activas las publicaciones.",
    chain: "Vi que {company} tiene ropa laboral de marca propia{country}, incluida {products}. Para cadenas minoristas, la personalización de marca propia (su logo, colores y empaque) con reposición confiable suele ser la clave.",
    generic: "Encontré a {company} buscando proveedores de {products}{country}. Si está comparando opciones de fábrica para su próxima reposición, una fábrica de origen cercana puede valer la pena conocer."
  },
  pt: {
    distributor: "Notei que a {company} distribui {products}{country}. Para distribuidores, o difícil costuma ser manter modelos e tamanhos-chave disponíveis sem prender capital em pedidos grandes.",
    brand: "Notei que a {company} tem linha própria, incluindo {products}{country}. Para marcas, reposições flexíveis em quantidades menores e lançamentos ágeis fazem a diferença.",
    enduser: "Entendo que a {company} equipa suas equipes com {products}{country}. Para compras internas, o que mais importa costuma ser consistência de tamanhos, proteção confiável e reposição pontual.",
    rental: "Notei que a {company} oferece aluguel e lavagem de vestuário de trabalho{country}, incluindo {products}. Para essas empresas, o mais importante é reposição constante, tamanhos consistentes em pedidos repetidos e peças que resistam à lavagem industrial.",
    alliance: "Notei que a {company} compra de forma centralizada para suas lojas associadas{country}, incluindo {products}. Para uma central de compras, uma fábrica de origem confiável que atenda muitos associados com qualidade constante faz grande diferença.",
    importer: "Notei que a {company} importa e vende no atacado {products}{country} para revendedores locais. Para importadores-atacadistas, qualidade estável entre lotes e pedidos mistos flexíveis costumam importar mais.",
    ecommerce: "Notei que a {company} vende {products} online{country}. Para vendedores online, pequenas quantidades, reposição rápida dos mais vendidos e boas amostras ajudam a manter os anúncios girando.",
    chain: "Notei que a {company} tem vestuário de trabalho de marca própria{country}, incluindo {products}. Para redes varejistas, a personalização de marca própria (seu logo, cores e embalagem) com reposição confiável costuma ser a chave.",
    generic: "Encontrei a {company} pesquisando fornecedores de {products}{country}. Se estiver comparando opções de fábrica para a próxima reposição, uma fábrica de origem próxima pode valer a pena conhecer."
  },
  ru: {
    distributor: "Заметил, что {company} поставляет {products}{country}. Для дистрибьюторов самое сложное — держать ключевые модели и размеры в наличии, не замораживая средства в крупных заказах.",
    brand: "Заметил, что у {company} собственная линейка, включая {products}{country}. У брендов гибкие небольшие дозаказы и быстрый запуск новых моделей дают реальное преимущество.",
    enduser: "Понимаю, что {company} оснащает свои команды: {products}{country}. Для внутренних закупок обычно важнее всего стабильность размеров, надёжная защита и своевременные повторные поставки.",
    rental: "Заметил, что {company} предоставляет аренду и стирку спецодежды{country}, включая {products}. Для таких сервисов важнее всего стабильные повторные поставки, неизменные размеры от заказа к заказу и одежда, выдерживающая промышленную стирку.",
    alliance: "Заметил, что {company} закупает централизованно для своих магазинов-участников{country}, включая {products}. Для закупочного союза надёжная фабрика-производитель, способная снабжать многих участников с неизменным качеством, даёт реальное преимущество.",
    importer: "Заметил, что {company} импортирует и продаёт оптом {products}{country} местным дилерам. Для импортёров-оптовиков обычно важнее всего стабильное качество от партии к партии и гибкие смешанные заказы.",
    ecommerce: "Заметил, что {company} продаёт {products} онлайн{country}. Онлайн-продавцам помогают небольшие партии, быстрый дозаказ хитов продаж и хорошие образцы.",
    chain: "Заметил, что у {company} есть спецодежда собственной марки{country}, включая {products}. Для розничных сетей ключом обычно является персонализация собственной марки (ваш логотип, цвета и упаковка) при надёжных повторных поставках.",
    generic: "Нашёл {company}, изучая поставщиков: {products}{country}. Если вы сравниваете фабричные варианты для следующего заказа, дружелюбная фабрика-производитель может стоить знакомства."
  },
  ar: {
    distributor: "لاحظت أن {company} توزع {products}{country}. بالنسبة للموزعين، التحدي عادة هو إبقاء الموديلات والمقاسات الأساسية متوفرة دون تجميد رأس المال في طلبات كبيرة.",
    brand: "لاحظت أن لدى {company} خطها الخاص، بما فيه {products}{country}. بالنسبة للعلامات، إعادة الطلبات الصغيرة المرنة وإطلاق الموديلات الجديدة بسرعة يصنعان فرقاً حقيقياً.",
    enduser: "أفهم أن {company} تجهز فرقها بـ{products}{country}. بالنسبة للمشتريات الداخلية، الأهم عادة هو ثبات المقاسات وحماية موثوقة وإعادة توريد في وقتها.",
    rental: "لاحظت أن {company} تقدم تأجير وغسيل ملابس العمل{country}، بما فيها {products}. بالنسبة لهذه الشركات، الأهم هو إعادة توريد ثابتة ومقاسات ثابتة في الطلبات المتكررة وملابس تتحمل الغسيل الصناعي.",
    alliance: "لاحظت أن {company} تشتري مركزياً لمتاجرها الأعضاء{country}، بما فيها {products}. بالنسبة لتحالف شراء، مصنع مصدر موثوق يستطيع خدمة أعضاء كثيرين بجودة ثابتة يصنع فرقاً حقيقياً.",
    importer: "لاحظت أن {company} تستورد وتبيع بالجملة {products}{country} للموزعين المحليين. بالنسبة للمستوردين وتجار الجملة، ثبات الجودة من دفعة لأخرى والطلبات المختلطة المرنة هما الأهم عادة.",
    ecommerce: "لاحظت أن {company} تبيع {products} عبر الإنترنت{country}. بالنسبة للبائعين عبر الإنترنت، الكميات الصغيرة وإعادة طلب الأكثر مبيعاً بسرعة وعينات جيدة تساعد على استمرار المبيعات.",
    chain: "لاحظت أن لدى {company} ملابس عمل بعلامتها الخاصة{country}، بما فيها {products}. بالنسبة لسلاسل المتاجر، تخصيص العلامة الخاصة (شعاركم وألوانكم وتغليفكم) مع إعادة توريد موثوقة هو المفتاح عادة.",
    generic: "وجدت {company} أثناء البحث عن موردي {products}{country}. إذا كنتم تقارنون خيارات المصانع لطلبكم القادم، فقد يستحق مصنع مصدر ودود التعرف عليه."
  },
  zh: {
    distributor: "看到贵司{country}在分销{products}。对分销商来说，难的通常是核心款和尺码不断货，又不把资金压在大单库存里。",
    brand: "看到贵司{country}有自有品牌线，包括{products}。品牌商灵活补小单、快速上新款，往往很关键。",
    enduser: "了解到贵司{country}为团队配备{products}。终端采购通常最看重尺码稳定、防护可靠、补货准时。",
    rental: "看到贵司{country}做工装租赁与洗涤服务，包括{products}。对租赁服务商来说，补单稳定、重复订单尺码一致、衣服经得起工业水洗最重要。",
    alliance: "看到贵司{country}为成员店集中采购，包括{products}。对采购联盟来说，一家能稳定供众多成员、品质一致的源头工厂很关键。",
    importer: "看到贵司{country}进口并批发{products}给本地经销商。对进口批发商来说，批批品质稳定、混单灵活通常最重要。",
    ecommerce: "看到贵司{country}在线销售{products}。对电商卖家来说，小批量灵活、爆款快速补货、样品好看能帮链接持续出单。",
    chain: "看到贵司{country}有自有品牌工装，包括{products}。对连锁零售来说，贴牌定制（您的 Logo、颜色、包装）加补货稳定通常是关键。",
    generic: "在看{country}{products}供应商时看到贵司。如果您在为下一轮补货比选工厂，一家随和的源头工厂值得认识一下。"
  }
};

function personalizedIntro(lead, lang) {
  const type = classifyCustomerType(lead);
  const tpl = (INTRO_TEMPLATES[lang] || INTRO_TEMPLATES.en)[type];
  return tpl
    .replaceAll("{company}", safeName(lead.company, lang, YOUR_COMPANY[lang] || YOUR_COMPANY.en))
    .replaceAll("{products}", localizedProducts(lead, lang))
    .replaceAll("{country}", countryClause(lead, lang));
}

function websiteHost(lead) {
  const raw = String(lead.website || "").trim();
  if (!raw) return "";
  try { return new URL(/^https?:\/\//i.test(raw) ? raw : "https://" + raw).hostname.replace(/^www\./i, ""); }
  catch { return raw.replace(/^https?:\/\//i, "").replace(/^www\./i, "").split("/")[0]; }
}

function placeholderValues(lead, lang, settings) {
  const type = classifyCustomerType(lead);
  const typeLabel = (CUSTOMER_TYPE_LABEL[lang] || CUSTOMER_TYPE_LABEL.en)[type];
  const products = localizedProducts(lead, lang);
  return {
    company: safeName(lead.company, lang, YOUR_COMPANY[lang] || YOUR_COMPANY.en),
    contact: safeName(lead.contact, lang, ""),
    contact_title: localizedTitle(lead.contact_title, lang),
    country: localizedCountry(lead, lang),
    customer_type: typeLabel,
    // business_type/product_tags/notes 是中文内部记录：外语信降级为本地化类型/产品表述或留空
    business_type: safeDescriptive(lead.business_type, lang, typeLabel),
    products,
    product_tags: safeDescriptive(lead.product_tags, lang, products),
    website: websiteHost(lead),
    source: safeName(lead.muse_channel || lead.source, lang, ""),
    channel: safeName(lead.muse_channel || lead.source, lang, ""),
    notes: safeDescriptive(String(lead.notes || "").replace(/\s+/g, " ").trim().slice(0, 300), lang, ""),
    owner: safeName(lead.owner, lang, ""),
    email: String(lead.email || "").trim(),
    grade: safeName(lead.quality_grade, lang, ""),
    next_action: safeDescriptive(lead.next_action, lang, ""),
    greeting: greetingFor(lead, lang),
    first_name: firstNameOf(lead, lang),
    short_product: shortProduct(lead, lang),
    opening_line: openingLine(lead, lang),
    observation: observationLine(lead, lang),
    factory_intro: (INTRO_COPY[lang] || INTRO_COPY.en).factory,
    quote_cta: quoteCtaFor(lead, lang),
    followup_cta: follow2For(lead, lang),
    closing_line: (INTRO_COPY[lang] || INTRO_COPY.en).closing,
    warm_greeting: warmGreeting(lead, lang),
    personalized_intro: personalizedIntro(lead, lang),
    sender_name: lang === "zh" ? String((settings && settings.sender_name) || "").trim() : stripCJK((settings && settings.sender_name) || ""),
    signature: buildSignature(settings, lang)
  };
}

function fillTemplate(text, values) {
  const filled = String(text || "").replace(/\{([a-z_]+)\}/gi, (m, key) => {
    const v = values[String(key).toLowerCase()];
    return v == null ? "" : String(v);
  });
  return filled
    .replace(/^[,，、]\s*/, "")
    .replace(/^[a-z]/, (c) => c.toUpperCase())
    .split("\n")
    .map((line) => line.replace(/[ \t]{2,}/g, " ").replace(/\s+([,.;:，。；：])/g, "$1").trimEnd())
    .filter((line, i, arr) => line.trim() !== "" || (arr[i - 1] && arr[i - 1].trim() !== ""))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// ---- 温暖问候：按客户所在国家时区估算当地星期/季节/节日，季节性通用问候，不编造具体天气 ----
const COUNTRY_TIMEZONE = {
  Germany: "Europe/Berlin", Austria: "Europe/Vienna", Switzerland: "Europe/Zurich",
  France: "Europe/Paris", Spain: "Europe/Madrid", Portugal: "Europe/Lisbon",
  Italy: "Europe/Rome", Netherlands: "Europe/Amsterdam", Belgium: "Europe/Brussels",
  Poland: "Europe/Warsaw", Sweden: "Europe/Stockholm", Denmark: "Europe/Copenhagen",
  Norway: "Europe/Oslo", Finland: "Europe/Helsinki", Ireland: "Europe/Dublin",
  "United Kingdom": "Europe/London", UK: "Europe/London", Russia: "Europe/Moscow",
  "United States": "America/New_York", USA: "America/New_York", Canada: "America/Toronto",
  Mexico: "America/Mexico_City", Brazil: "America/Sao_Paulo",
  UAE: "Asia/Dubai", Qatar: "Asia/Qatar", "Saudi Arabia": "Asia/Riyadh",
  Oman: "Asia/Muscat", Kuwait: "Asia/Kuwait", Philippines: "Asia/Manila",
  Singapore: "Asia/Singapore", Malaysia: "Asia/Kuala_Lumpur", Indonesia: "Asia/Jakarta",
  Thailand: "Asia/Bangkok", Vietnam: "Asia/Ho_Chi_Minh", Japan: "Asia/Tokyo",
  "South Korea": "Asia/Seoul", Australia: "Australia/Sydney", "New Zealand": "Pacific/Auckland",
  China: "Asia/Shanghai", Bahrain: "Asia/Bahrain", Jordan: "Asia/Amman",
  Egypt: "Africa/Cairo", Iraq: "Asia/Baghdad", Lebanon: "Asia/Beirut",
  Israel: "Asia/Jerusalem", Pakistan: "Asia/Karachi", Bangladesh: "Asia/Dhaka",
  Turkey: "Europe/Istanbul", India: "Asia/Kolkata", "Czech Republic": "Europe/Prague",
  Hungary: "Europe/Budapest", Romania: "Europe/Bucharest", Greece: "Europe/Athens",
  Ukraine: "Europe/Kyiv", "South Africa": "Africa/Johannesburg",
  Argentina: "America/Argentina/Buenos_Aires", Chile: "America/Santiago",
  Taiwan: "Asia/Taipei", "Hong Kong": "Asia/Hong_Kong"
};
const WARM_GREETINGS = {
  en: { holiday: "I hope you're enjoying the festive season — wishing you and your team a warm and relaxing end to the year.", fri: "Hope your week has gone well — wishing you a relaxing weekend ahead.", weekend: "Hope you're having a restful weekend.", mon: "Hope your week is off to a good start.", newyear: "Happy New Year — wishing you and your team a healthy and successful year ahead.", cold: "Hope you're keeping warm as the weather turns colder.", hot: "Hope you're keeping cool in the summer heat.", morning: "Hope your day is off to a good start.", afternoon: "Hope your day is going well so far.", evening: "Hope you've had a good day.", christmas: "Merry Christmas — wishing you and your team a warm and relaxing festive break.", easter: "Happy Easter — wishing you and your team a restful long weekend.", ramadan: "Ramadan Mubarak — wishing you and your team a blessed and peaceful month.", eid: "Eid Mubarak — wishing you and your team joy, health and prosperity.", cny: "Gong Xi Fa Cai — wishing you and your team health, prosperity and a great year ahead.", deepavali: "Happy Deepavali — wishing you and your team light, health and prosperity." },
  de: { holiday: "Ich hoffe, Sie genießen die festliche Zeit – ich wünsche Ihnen und Ihrem Team einen warmen, erholsamen Jahresausklang.", fri: "Ich hoffe, Ihre Woche lief gut – ich wünsche Ihnen schon jetzt ein erholsames Wochenende.", weekend: "Ich hoffe, Sie genießen ein erholsames Wochenende.", mon: "Ich hoffe, Ihre Woche ist gut gestartet.", newyear: "Frohes neues Jahr – ich wünsche Ihnen und Ihrem Team ein gesundes und erfolgreiches Jahr.", cold: "Ich hoffe, Sie kommen gut und warm durch die kalte Jahreszeit.", hot: "Ich hoffe, Sie kommen gut durch die sommerliche Hitze.", morning: "Ich hoffe, Ihr Tag ist gut gestartet.", afternoon: "Ich hoffe, Ihr Tag läuft bisher gut.", evening: "Ich hoffe, Sie hatten einen guten Tag.", christmas: "Frohe Weihnachten – ich wünsche Ihnen und Ihrem Team erholsame Festtage.", easter: "Frohe Ostern – ich wünsche Ihnen und Ihrem Team ein erholsames langes Wochenende.", ramadan: "Ramadan Mubarak – ich wünsche Ihnen und Ihrem Team einen gesegneten, friedlichen Monat.", eid: "Eid Mubarak – ich wünsche Ihnen und Ihrem Team Freude, Gesundheit und Wohlstand.", cny: "Frohes chinesisches Neujahr – ich wünsche Ihnen und Ihrem Team Gesundheit, Wohlstand und ein gutes Jahr.", deepavali: "Frohes Deepavali-Fest – ich wünsche Ihnen und Ihrem Team Licht, Gesundheit und Wohlstand." },
  fr: { holiday: "J'espère que vous profitez bien de cette période de fêtes — je vous souhaite, à vous et à votre équipe, une fin d'année chaleureuse et reposante.", fri: "J'espère que votre semaine s'est bien passée — je vous souhaite un week-end reposant.", weekend: "J'espère que vous passez un week-end reposant.", mon: "J'espère que votre semaine a bien commencé.", newyear: "Bonne année — je vous souhaite, à vous et à votre équipe, une année pleine de santé et de réussite.", cold: "J'espère que vous restez bien au chaud avec l'arrivée du froid.", hot: "J'espère que vous supportez bien la chaleur estivale.", morning: "J'espère que votre journée a bien commencé.", afternoon: "J'espère que votre journée se passe bien.", evening: "J'espère que vous avez passé une bonne journée.", christmas: "Joyeux Noël — je vous souhaite, à vous et à votre équipe, de belles fêtes reposantes.", easter: "Joyeuses Pâques — je vous souhaite, à vous et à votre équipe, un long week-end reposant.", ramadan: "Ramadan Mubarak — je vous souhaite, à vous et à votre équipe, un mois béni et paisible.", eid: "Eid Mubarak — je vous souhaite, à vous et à votre équipe, joie, santé et prospérité.", cny: "Bonne année lunaire — je vous souhaite, à vous et à votre équipe, santé, prospérité et une belle année.", deepavali: "Joyeux Deepavali — je vous souhaite, à vous et à votre équipe, lumière, santé et prospérité." },
  es: { holiday: "Espero que esté disfrutando de estas fechas — le deseo a usted y a su equipo un cálido y tranquilo fin de año.", fri: "Espero que su semana haya ido bien — le deseo un fin de semana de descanso.", weekend: "Espero que esté disfrutando de un fin de semana tranquilo.", mon: "Espero que su semana haya empezado bien.", newyear: "Feliz Año Nuevo — le deseo a usted y a su equipo un año lleno de salud y éxitos.", cold: "Espero que se mantenga abrigado con la llegada del frío.", hot: "Espero que lleve bien el calor del verano.", morning: "Espero que su día haya empezado bien.", afternoon: "Espero que su día vaya bien hasta ahora.", evening: "Espero que haya tenido un buen día.", christmas: "Feliz Navidad — le deseo a usted y a su equipo unas fiestas cálidas y de descanso.", easter: "Feliz Pascua — le deseo a usted y a su equipo un fin de semana largo de descanso.", ramadan: "Ramadán Mubarak — le deseo a usted y a su equipo un mes bendecido y en paz.", eid: "Eid Mubarak — le deseo a usted y a su equipo alegría, salud y prosperidad.", cny: "Feliz Año Nuevo lunar — le deseo a usted y a su equipo salud, prosperidad y un gran año.", deepavali: "Feliz Deepavali — le deseo a usted y a su equipo luz, salud y prosperidad." },
  pt: { holiday: "Espero que esteja aproveitando bem este período festivo — desejo a você e à sua equipe um fim de ano caloroso e tranquilo.", fri: "Espero que sua semana tenha ido bem — desejo um fim de semana de descanso.", weekend: "Espero que esteja aproveitando um fim de semana tranquilo.", mon: "Espero que sua semana tenha começado bem.", newyear: "Feliz Ano Novo — desejo a você e à sua equipe um ano com saúde e sucesso.", cold: "Espero que esteja se mantendo aquecido com a chegada do frio.", hot: "Espero que esteja levando bem o calor do verão.", morning: "Espero que seu dia tenha começado bem.", afternoon: "Espero que seu dia esteja indo bem.", evening: "Espero que tenha tido um bom dia.", christmas: "Feliz Natal — desejo a você e à sua equipe festas calorosas e de descanso.", easter: "Feliz Páscoa — desejo a você e à sua equipe um fim de semana prolongado de descanso.", ramadan: "Ramadan Mubarak — desejo a você e à sua equipe um mês abençoado e de paz.", eid: "Eid Mubarak — desejo a você e à sua equipe alegria, saúde e prosperidade.", cny: "Feliz Ano Novo lunar — desejo a você e à sua equipe saúde, prosperidade e um ótimo ano.", deepavali: "Feliz Deepavali — desejo a você e à sua equipe luz, saúde e prosperidade." },
  ru: { holiday: "Надеюсь, вы приятно проводите праздничные дни — желаю вам и вашей команде тёплого и спокойного завершения года.", fri: "Надеюсь, неделя прошла хорошо — желаю вам спокойных выходных впереди.", weekend: "Надеюсь, вы хорошо отдыхаете в выходные.", mon: "Надеюсь, ваша неделя началась хорошо.", newyear: "С Новым годом — желаю вам и вашей команде здоровья и успехов в новом году.", cold: "Надеюсь, вы тепло одеваетесь с наступлением холодов.", hot: "Надеюсь, вы легко переносите летнюю жару.", morning: "Надеюсь, ваш день начался хорошо.", afternoon: "Надеюсь, ваш день проходит хорошо.", evening: "Надеюсь, у вас был хороший день.", christmas: "С Рождеством — желаю вам и вашей команде тёплых и спокойных праздничных дней.", easter: "С Пасхой — желаю вам и вашей команде спокойных длинных выходных.", ramadan: "Рамадан Мубарак — желаю вам и вашей команде благословенного и мирного месяца.", eid: "Ид Мубарак — желаю вам и вашей команде радости, здоровья и благополучия.", cny: "С лунным Новым годом — желаю вам и вашей команде здоровья, благополучия и удачного года.", deepavali: "С праздником Дипавали — желаю вам и вашей команде света, здоровья и благополучия." },
  ar: { holiday: "أتمنى أن تستمتعوا بأجواء هذه الفترة الاحتفالية، وأتمنى لكم ولفريقكم نهاية عام دافئة وهادئة.", fri: "أتمنى أن يكون أسبوعكم قد مرّ بشكل جيد، وأتمنى لكم عطلة نهاية أسبوع مريحة.", weekend: "أتمنى أن تستمتعوا بعطلة نهاية أسبوع هادئة.", mon: "أتمنى أن يكون أسبوعكم قد بدأ بشكل جيد.", newyear: "كل عام وأنتم بخير، أتمنى لكم ولفريقكم عاماً مليئاً بالصحة والنجاح.", cold: "أتمنى أن تبقوا دافئين مع قدوم الطقس البارد.", hot: "أتمنى أن تتحملوا حرارة الصيف بشكل جيد.", morning: "أتمنى أن يكون يومكم قد بدأ بشكل جيد.", afternoon: "أتمنى أن يسير يومكم بشكل جيد حتى الآن.", evening: "أتمنى أن يكون يومكم قد مرّ بشكل جيد.", christmas: "عيد ميلاد مجيد، أتمنى لكم ولفريقكم عطلة دافئة ومريحة.", easter: "عيد فصح سعيد، أتمنى لكم ولفريقكم عطلة نهاية أسبوع طويلة ومريحة.", ramadan: "رمضان مبارك، أتمنى لكم ولفريقكم شهراً مباركاً مليئاً بالسلام.", eid: "عيد مبارك، أتمنى لكم ولفريقكم الفرح والصحة والازدهار.", cny: "عام قمري جديد سعيد، أتمنى لكم ولفريقكم الصحة والازدهار وعاماً موفقاً.", deepavali: "ديوالي سعيد، أتمنى لكم ولفريقكم النور والصحة والازدهار." },
  zh: { holiday: "临近节日，祝您和团队节日愉快，年末顺顺利利。", fri: "希望您这一周一切顺利，提前祝周末愉快。", weekend: "祝您周末愉快，好好休息。", mon: "希望您新的一周有个顺利的开始。", newyear: "新年快乐，祝您和团队新的一年健康顺利。", cold: "天气转凉，注意保暖。", hot: "天气炎热，注意防暑、多喝水。", morning: "希望您今天有个顺利的开始。", afternoon: "希望您今天一切顺利。", evening: "希望您今天过得顺利。", christmas: "圣诞快乐，祝您和团队节日愉快、好好休息。", easter: "复活节快乐，祝您和团队长周末愉快。", ramadan: "斋月吉祥（Ramadan Mubarak），祝您和团队这个月平安顺遂。", eid: "开斋节/古尔邦节吉祥（Eid Mubarak），祝您和团队健康喜乐。", cny: "恭喜发财，祝您和团队新春健康顺利、财源广进。", deepavali: "屠妖节快乐，祝您和团队光明健康、事事顺利。" }
};

// ---- 按国家节日规则（2026-12-10 用户确认）----
// 穆斯林国家：斋月/开斋节/古尔邦节祝福，12 月绝不提圣诞/festive season；
// 马来西亚多元：圣诞季 festive、开斋节、春节、屠妖节都可；
// 菲律宾/新加坡/欧美/澳新/拉美：12 月圣诞季、1 月初新年，欧洲另加复活节。
// 伊斯兰节日日期为预估（看月而定），窗口前后放宽几天，措辞只用通用祝福不写死日期。
const MUSLIM_COUNTRIES = new Set(["Saudi Arabia", "Qatar", "UAE", "Kuwait", "Oman", "Bahrain", "Jordan", "Egypt", "Iraq", "Lebanon", "Syria", "Palestine", "Yemen", "Libya", "Algeria", "Morocco", "Tunisia", "Sudan", "Indonesia", "Pakistan", "Bangladesh", "Turkey", "Afghanistan", "Iran", "Kazakhstan", "Uzbekistan", "Azerbaijan", "Brunei", "Maldives"]);
const CHRISTMAS_COUNTRIES = new Set(["Philippines", "Singapore", "Malaysia", "Germany", "Austria", "Switzerland", "France", "Spain", "Portugal", "Italy", "Netherlands", "Belgium", "Poland", "Sweden", "Denmark", "Norway", "Finland", "Ireland", "United Kingdom", "UK", "Czech Republic", "Hungary", "Romania", "Greece", "Ukraine", "Russia", "United States", "USA", "Canada", "Mexico", "Brazil", "Argentina", "Chile", "Australia", "New Zealand", "South Africa", "Japan", "South Korea", "India"]);
const EUROPE_COUNTRIES = new Set(["Germany", "Austria", "Switzerland", "France", "Spain", "Portugal", "Italy", "Netherlands", "Belgium", "Poland", "Sweden", "Denmark", "Norway", "Finland", "Ireland", "United Kingdom", "UK", "Czech Republic", "Hungary", "Romania", "Greece", "Ukraine", "Russia"]);
const CNY_COUNTRIES = new Set(["Malaysia", "Singapore", "China", "Taiwan", "Hong Kong", "Vietnam", "Indonesia"]);
const DEEPAVALI_COUNTRIES = new Set(["Malaysia", "Singapore", "India"]);
// 周末为周五-周六的国家（阿联酋已改周六-周日）
const FRI_SAT_WEEKEND = new Set(["Saudi Arabia", "Qatar", "Kuwait", "Oman", "Bahrain", "Jordan", "Egypt", "Iraq", "Libya", "Algeria", "Palestine"]);
// 节日日期表（2026-2027，伊斯兰历为预估）：[起, 止] 含端点，窗口已放宽
const FESTIVAL_WINDOWS = {
  ramadan: [["2026-02-16", "2026-03-19"], ["2027-02-06", "2027-03-08"]],
  eid: [["2026-03-18", "2026-03-24"], ["2026-05-25", "2026-05-31"], ["2027-03-08", "2027-03-14"], ["2027-05-15", "2027-05-21"]],
  cny: [["2026-02-14", "2026-02-24"], ["2027-02-03", "2027-02-13"]],
  deepavali: [["2026-11-05", "2026-11-11"], ["2027-10-25", "2027-10-31"]],
  easter: [["2026-04-03", "2026-04-06"], ["2027-03-26", "2027-03-29"]]
};
function inWindows(iso, windows) {
  return windows.some(([a, b]) => iso >= a && iso <= b);
}
function normalizedCountry(lead) {
  const raw = String(lead.country || "").trim();
  if (!raw) return "";
  if (ZH_COUNTRY_TO_EN[raw]) return ZH_COUNTRY_TO_EN[raw];
  const alias = { "United Arab Emirates": "UAE", "U.A.E.": "UAE", "Kingdom of Saudi Arabia": "Saudi Arabia", "Türkiye": "Turkey", "Turkiye": "Turkey", "Viet Nam": "Vietnam", "Korea": "South Korea", "Republic of Korea": "South Korea", "Great Britain": "United Kingdom", "England": "United Kingdom", "Holland": "Netherlands", "Czechia": "Czech Republic" };
  return alias[raw] || raw;
}

// ---- 温度气候关怀：按国家气候带+季节的通用关怀，不编造实时温度/具体天气 ----
// cold 添衣别受凉 / hot 防暑多喝水 / rainy 雨季出行注意 / mild 气候温和宜人
const CLIMATE_CARE = {
  en: { cold: "Do wrap up warm and take care not to catch a chill.", hot: "Do take care in the heat — stay cool and drink plenty of water.", rainy: "With the rainy season around, do take care when you're out and about.", mild: "Hope you're enjoying the milder weather." },
  de: { cold: "Ziehen Sie sich warm an und passen Sie auf, sich nicht zu erkälten.", hot: "Passen Sie bei der Hitze gut auf sich auf – bleiben Sie kühl und trinken Sie genug Wasser.", rainy: "In der Regenzeit passen Sie bitte unterwegs gut auf sich auf.", mild: "Ich hoffe, Sie genießen das mildere Wetter." },
  fr: { cold: "Couvrez-vous bien et faites attention à ne pas prendre froid.", hot: "Faites attention à la chaleur — restez au frais et buvez beaucoup d'eau.", rainy: "Avec la saison des pluies, soyez prudent lors de vos déplacements.", mild: "J'espère que vous profitez du temps plus doux." },
  es: { cold: "Abríguese bien y cuide de no resfriarse.", hot: "Cuídese con el calor: manténgase fresco y beba mucha agua.", rainy: "Con la temporada de lluvias, tenga cuidado en sus desplazamientos.", mild: "Espero que esté disfrutando del clima más templado." },
  pt: { cold: "Agasalhe-se bem e cuide para não pegar um resfriado.", hot: "Cuide-se com o calor: mantenha-se fresco e beba bastante água.", rainy: "Com a estação chuvosa, tenha cuidado nos deslocamentos.", mild: "Espero que esteja aproveitando o clima mais ameno." },
  ru: { cold: "Одевайтесь теплее и берегитесь простуды.", hot: "Берегите себя в жару — держитесь в прохладе и пейте больше воды.", rainy: "В сезон дождей будьте осторожны в поездках.", mild: "Надеюсь, вы наслаждаетесь более мягкой погодой." },
  ar: { cold: "احرصوا على ارتداء ملابس دافئة وتجنبوا نزلات البرد.", hot: "انتبهوا لأنفسكم في الحر، وحافظوا على الانتعاش واشربوا الكثير من الماء.", rainy: "مع موسم الأمطار، انتبهوا لأنفسكم أثناء التنقل.", mild: "أتمنى أن تستمتعوا بالأجواء المعتدلة." },
  zh: { cold: "天气转凉，记得添衣，别受凉。", hot: "天气炎热，注意防暑、多喝水。", rainy: "雨季出行注意安全。", mild: "希望您那边气候温和、一切舒适。" }
};
function climateKind(lead, month) {
  const c = normalizedCountry(lead);
  if (!c) return "";
  const inM = (arr) => arr.includes(month);
  // 海湾及中东干热：5-9 月酷热防暑，11-3 月温和宜人
  if (["Saudi Arabia", "UAE", "Qatar", "Kuwait", "Oman", "Bahrain", "Iraq", "Jordan", "Egypt", "Israel", "Lebanon"].includes(c)) {
    if (inM([5, 6, 7, 8, 9])) return "hot";
    if (inM([11, 12, 1, 2, 3])) return "mild";
    return "";
  }
  // 东南亚热带：按各国雨季，雨季外最热月防暑
  if (c === "Singapore" || c === "Malaysia") {
    if (inM([11, 12, 1])) return "rainy";
    if (inM([3, 4, 5])) return "hot";
    return "";
  }
  if (c === "Philippines") {
    if (inM([6, 7, 8, 9, 10, 11])) return "rainy";
    if (inM([3, 4, 5])) return "hot";
    return "";
  }
  if (c === "Indonesia") return inM([11, 12, 1, 2, 3]) ? "rainy" : "";
  if (c === "Thailand" || c === "Vietnam") {
    if (inM([5, 6, 7, 8, 9, 10])) return "rainy";
    if (inM([3, 4])) return "hot";
    return "";
  }
  // 南亚：季风雨季 + 盛夏酷热 + 冬季转凉
  if (["India", "Pakistan", "Bangladesh"].includes(c)) {
    if (inM([6, 7, 8, 9])) return "rainy";
    if (inM([4, 5])) return "hot";
    if (inM([12, 1])) return "cold";
    return "";
  }
  // 南半球季节相反
  if (["Australia", "New Zealand", "South Africa", "Argentina", "Chile"].includes(c)) {
    if (inM([12, 1, 2])) return "hot";
    if (inM([6, 7, 8])) return "cold";
    return "";
  }
  if (c === "Brazil") {
    if (inM([12, 1, 2, 3])) return "rainy";
    if (inM([6, 7])) return "mild";
    return "";
  }
  // 北半球温带（欧洲/北美/东亚/土耳其等）：冬季保暖，盛夏防暑
  if (EUROPE_COUNTRIES.has(c) || ["United States", "USA", "Canada", "Mexico", "Japan", "South Korea", "China", "Taiwan", "Hong Kong", "Turkey"].includes(c)) {
    if (c === "Russia" && inM([10, 11, 12, 1, 2, 3])) return "cold";
    if (inM([11, 12, 1, 2])) return "cold";
    if (inM([7, 8])) return "hot";
    return "";
  }
  return "";
}

function localDateParts(lead, lang, now) {
  const country = normalizedCountry(lead);
  const tz = COUNTRY_TIMEZONE[country] || (lang === "de" ? "Europe/Berlin" : lang === "zh" ? "Asia/Shanghai" : "Europe/London");
  let weekday = "", year = now.getUTCFullYear(), month = 1, day = 1, hour = 10;
  try {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", hourCycle: "h23" }).formatToParts(now);
    const get = (t) => (parts.find((p) => p.type === t) || {}).value || "";
    weekday = get("weekday"); year = Number(get("year")) || year;
    month = Number(get("month")) || 1; day = Number(get("day")) || 1; hour = Number(get("hour")) || 0;
  } catch {}
  const iso = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  return { country, weekday, year, month, day, hour, iso };
}

function warmGreetingKind(lead, lang, now = new Date()) {
  const { country, weekday, month, day, hour, iso } = localDateParts(lead, lang, now);
  const isMuslim = MUSLIM_COUNTRIES.has(country);
  const isMalaysia = country === "Malaysia";
  const celebratesChristmas = CHRISTMAS_COUNTRIES.has(country);
  // 节日优先（按国家）
  if ((isMuslim || isMalaysia || country === "Singapore") && inWindows(iso, FESTIVAL_WINDOWS.eid)) return "eid";
  if (CNY_COUNTRIES.has(country) && inWindows(iso, FESTIVAL_WINDOWS.cny)) return "cny";
  if ((isMuslim || isMalaysia || country === "Singapore") && inWindows(iso, FESTIVAL_WINDOWS.ramadan)) return "ramadan";
  if (DEEPAVALI_COUNTRIES.has(country) && inWindows(iso, FESTIVAL_WINDOWS.deepavali)) return "deepavali";
  if (EUROPE_COUNTRIES.has(country) && inWindows(iso, FESTIVAL_WINDOWS.easter)) return "easter";
  if (celebratesChristmas && month === 12 && day >= 18 && day <= 26) return "christmas";
  if (celebratesChristmas && month === 12 && day < 18) return "holiday";
  if ((celebratesChristmas || isMalaysia) && ((month === 1 && day <= 7) || (month === 12 && day >= 29))) return "newyear";
  // 星期问候（穆斯林多国周末为周五-周六）
  if (FRI_SAT_WEEKEND.has(country)) {
    if (weekday === "Thu") return "fri";
    if (weekday === "Fri" || weekday === "Sat") return "weekend";
    if (weekday === "Sun") return "mon";
  } else {
    if (weekday === "Fri") return "fri";
    if (weekday === "Sat" || weekday === "Sun") return "weekend";
    if (weekday === "Mon") return "mon";
  }
  // 气候关怀作主问候
  const climate = climateKind(lead, month);
  if (climate === "cold" || climate === "hot") return climate;
  if (hour < 12) return "morning";
  if (hour < 18) return "afternoon";
  return "evening";
}

function warmGreeting(lead, lang, now = new Date()) {
  const dict = WARM_GREETINGS[lang] || WARM_GREETINGS.en;
  const kind = warmGreetingKind(lead, lang, now);
  const base = dict[kind] || dict.morning;
  // 气候关怀一句附在问候后（主问候已是冷/热时不重复）
  const { month } = localDateParts(lead, lang, now);
  const climate = climateKind(lead, month);
  if (climate && kind !== climate && !(kind === "cold" || kind === "hot")) {
    const care = (CLIMATE_CARE[lang] || CLIMATE_CARE.en)[climate];
    if (care) return `${base} ${care}`;
  }
  return base;
}

/**
 * 开发信文案（随和温暖版）：温暖问候（时区/星期/节日）+ 个性化开场（客户类型/产品/国家）
 * + 江苏源头工厂 OEM/ODM 介绍 + 官网产品大类与定制/认证要求 + 免费样品 CTA。
 * 不提价格表、不提标准编号。
 */
const DRAFT_COPY = {
  en: {
    subjectIntro: (c) => `Free samples for ${c}: hi-vis, rainwear & FR workwear`,
    subjectFollow: (c) => `A quick hello again, ${c}`,
    subjectSample: (c) => `Free samples for ${c} to check in person`,
    catalog: "Our main ranges are hi-vis vests, jackets and hoodies, waterproof rainwear, flame-retardant (FR) workwear and other protective workwear — you can see the full range on our website.",
    factory: "We're WILD GEESE, a source factory in Jiangsu, China, making protective workwear since 2008. We support OEM/ODM: your logo, colours, sizing and packaging, and we can work to your customisation and certification requirements.",
    cta: "If you're interested, just reply and tell us which styles you'd like to see — we'd be happy to send free samples so you can check the quality and fit in person. No pressure at all.",
    follow1: "Just a friendly hello again — my last note may have got buried in a busy inbox, which I completely understand.",
    follow2: "If protective workwear is on your list this season, we'd gladly send free samples for you to look over. A short reply is all it takes, and if the timing isn't right, no worries at all.",
    sample1: (products, c) => `For ${products} at ${c}, the easiest way to judge us is to hold the garments in your hands — stitching, fabric and reflective tape are hard to show in photos.`,
    sample2: "Tell us the styles and sizes you're most interested in and we'll arrange free samples, customised with your logo if you like. Looking forward to hearing from you.",
    closing: "Warm regards,"
  },
  de: {
    subjectIntro: (c) => `Kostenlose Muster für ${c}: Warnschutz, Regen- & FR-Bekleidung`,
    subjectFollow: (c) => `Ein kurzes Hallo noch einmal, ${c}`,
    subjectSample: (c) => `Kostenlose Muster für ${c} zum Ansehen und Anfassen`,
    catalog: "Unsere Hauptkategorien sind Warnschutzwesten, -jacken und -hoodies, wasserdichte Regenbekleidung, flammhemmende (FR) Schutzbekleidung und weitere Arbeitsschutzbekleidung – die komplette Auswahl finden Sie auf unserer Website.",
    factory: "Wir sind WILD GEESE, eine Herstellerfabrik in Jiangsu, China, und fertigen seit 2008 Schutzbekleidung. Wir unterstützen OEM/ODM – Ihr Logo, Ihre Farben, Größen und Verpackung – und können uns nach Ihren Wünschen zur Individualisierung und zu Zertifizierungsanforderungen richten.",
    cta: "Wenn Sie Interesse haben, antworten Sie einfach kurz und sagen Sie uns, welche Artikel Sie gerne sehen möchten – wir senden Ihnen gerne kostenlose Muster zu, damit Sie Qualität und Passform in Ruhe prüfen können. Ganz unverbindlich.",
    follow1: "Ein freundliches Hallo noch einmal – meine letzte Nachricht ist bei Ihnen vielleicht einfach im vollen Postfach untergegangen, das kenne ich nur zu gut.",
    follow2: "Falls Schutzbekleidung bei Ihnen in dieser Saison ein Thema ist, senden wir Ihnen gerne kostenlose Muster zum Ansehen zu. Eine kurze Antwort genügt – und wenn der Zeitpunkt gerade nicht passt, ist das auch völlig in Ordnung.",
    sample1: (products, c) => `Bei ${products} für ${c} ist der einfachste Weg, uns kennenzulernen: die Kleidungsstücke selbst in der Hand zu halten – Verarbeitung, Stoff und Reflexstreifen lassen sich auf Fotos nur schwer zeigen.`,
    sample2: "Sagen Sie uns einfach, welche Artikel und Größen Sie am meisten interessieren, dann stellen wir kostenlose Muster für Sie zusammen, auf Wunsch auch mit Ihrem Logo. Wir freuen uns auf Ihre Rückmeldung.",
    closing: "Herzliche Grüße"
  },
  fr: {
    subjectIntro: (c) => `Échantillons gratuits pour ${c} : haute visibilité, pluie & FR`,
    subjectFollow: (c) => `Un petit bonjour à nouveau, ${c}`,
    subjectSample: (c) => `Échantillons gratuits pour ${c}, à voir en vrai`,
    catalog: "Nos gammes principales : gilets, vestes et sweats haute visibilité, vêtements de pluie imperméables, vêtements ignifugés (FR) et autres vêtements de protection — toute la gamme est sur notre site.",
    factory: "Nous sommes WILD GEESE, une usine source dans le Jiangsu, en Chine, qui fabrique des vêtements de protection depuis 2008. Nous faisons de l'OEM/ODM : votre logo, vos couleurs, tailles et emballages, en respectant vos exigences de personnalisation et de certification.",
    cta: "Si cela vous intéresse, répondez simplement en nous disant quels modèles vous aimeriez voir — nous serons ravis de vous envoyer des échantillons gratuits pour vérifier la qualité et la coupe en vrai. Sans aucun engagement.",
    follow1: "Un petit bonjour à nouveau — mon dernier message s'est peut-être perdu dans une boîte bien remplie, je comprends tout à fait.",
    follow2: "Si les vêtements de protection sont au programme cette saison, nous vous enverrons volontiers des échantillons gratuits à examiner. Une courte réponse suffit, et si ce n'est pas le bon moment, aucun souci.",
    sample1: (products, c) => `Pour ${products} chez ${c}, le plus simple pour nous juger est de tenir les vêtements en main — les finitions, le tissu et les bandes réfléchissantes se montrent mal en photo.`,
    sample2: "Dites-nous les modèles et tailles qui vous intéressent le plus et nous préparerons des échantillons gratuits, avec votre logo si vous le souhaitez. Au plaisir de vous lire.",
    closing: "Bien cordialement,"
  },
  es: {
    subjectIntro: (c) => `Muestras gratuitas para ${c}: alta visibilidad, lluvia y FR`,
    subjectFollow: (c) => `Un saludo de nuevo, ${c}`,
    subjectSample: (c) => `Muestras gratuitas para ${c}, para verlas en persona`,
    catalog: "Nuestras líneas principales son chalecos, chaquetas y sudaderas de alta visibilidad, ropa impermeable, ropa ignífuga (FR) y otra ropa de protección laboral — puede ver toda la gama en nuestra web.",
    factory: "Somos WILD GEESE, una fábrica de origen en Jiangsu, China, que produce ropa de protección desde 2008. Apoyamos OEM/ODM: su logo, colores, tallas y embalaje, y podemos adaptarnos a sus requisitos de personalización y certificación.",
    cta: "Si le interesa, solo responda y díganos qué modelos le gustaría ver — con gusto le enviamos muestras gratuitas para que compruebe la calidad y el ajuste en persona. Sin ningún compromiso.",
    follow1: "Un saludo amistoso de nuevo — mi correo anterior quizá quedó enterrado en una bandeja llena, lo entiendo perfectamente.",
    follow2: "Si la ropa de protección está en su lista esta temporada, con gusto le enviamos muestras gratuitas para revisar. Basta una respuesta breve, y si no es el momento, no hay problema.",
    sample1: (products, c) => `Para ${products} en ${c}, la mejor manera de conocernos es tener las prendas en la mano: las costuras, el tejido y las cintas reflectantes no se aprecian bien en fotos.`,
    sample2: "Díganos los modelos y tallas que más le interesan y preparamos muestras gratuitas, con su logo si lo desea. Esperamos su respuesta.",
    closing: "Un cordial saludo,"
  },
  pt: {
    subjectIntro: (c) => `Amostras gratuitas para ${c}: refletivos, impermeáveis e FR`,
    subjectFollow: (c) => `Um olá novamente, ${c}`,
    subjectSample: (c) => `Amostras gratuitas para ${c}, para ver de perto`,
    catalog: "Nossas linhas principais são coletes, jaquetas e moletons refletivos, vestuário impermeável, vestuário antichama (FR) e outros uniformes de proteção — a linha completa está no nosso site.",
    factory: "Somos a WILD GEESE, uma fábrica de origem em Jiangsu, na China, que produz vestuário de proteção desde 2008. Trabalhamos com OEM/ODM: seu logo, cores, tamanhos e embalagem, atendendo aos seus requisitos de personalização e certificação.",
    cta: "Se tiver interesse, basta responder dizendo quais modelos gostaria de ver — teremos prazer em enviar amostras gratuitas para você conferir a qualidade e o caimento pessoalmente. Sem compromisso.",
    follow1: "Um olá amigável novamente — meu e-mail anterior pode ter se perdido numa caixa de entrada cheia, eu entendo perfeitamente.",
    follow2: "Se vestuário de proteção estiver nos seus planos nesta temporada, enviamos amostras gratuitas para você avaliar. Basta uma resposta curta, e se não for o momento, sem problema.",
    sample1: (products, c) => `Para ${products} na ${c}, a melhor forma de nos avaliar é ter as peças em mãos — costura, tecido e faixas refletivas não aparecem bem em fotos.`,
    sample2: "Diga-nos os modelos e tamanhos de maior interesse e preparamos amostras gratuitas, com seu logo se quiser. Aguardamos seu retorno.",
    closing: "Atenciosamente,"
  },
  ru: {
    subjectIntro: (c) => `Бесплатные образцы для ${c}: сигнальная, влагозащитная и FR спецодежда`,
    subjectFollow: (c) => `Ещё раз здравствуйте, ${c}`,
    subjectSample: (c) => `Бесплатные образцы для ${c}, чтобы посмотреть вживую`,
    catalog: "Наши основные категории: сигнальные жилеты, куртки и худи, влагозащитная одежда, огнестойкая (FR) спецодежда и другая защитная одежда — весь ассортимент есть на нашем сайте.",
    factory: "Мы — WILD GEESE, фабрика-производитель в провинции Цзянсу, Китай, выпускаем защитную спецодежду с 2008 года. Работаем по OEM/ODM: ваш логотип, цвета, размеры и упаковка, можем выполнить ваши требования по кастомизации и сертификации.",
    cta: "Если вам интересно, просто ответьте и напишите, какие модели хотели бы посмотреть, — с радостью отправим бесплатные образцы, чтобы вы оценили качество и посадку вживую. Никаких обязательств.",
    follow1: "Ещё раз дружески здравствуйте — моё прошлое письмо могло просто затеряться в переполненном ящике, прекрасно понимаю.",
    follow2: "Если защитная спецодежда есть в ваших планах в этом сезоне, с радостью отправим бесплатные образцы для ознакомления. Достаточно короткого ответа, а если сейчас не время — ничего страшного.",
    sample1: (products, c) => `Что касается ${products} для ${c}: проще всего оценить нас, подержав изделия в руках, — швы, ткань и светоотражающие полосы на фото не передать.`,
    sample2: "Напишите, какие модели и размеры интересуют больше всего, и мы подготовим бесплатные образцы, при желании с вашим логотипом. Будем рады вашему ответу.",
    closing: "С тёплыми пожеланиями,"
  },
  ar: {
    subjectIntro: (c) => `عينات مجانية لـ ${c}: ملابس عاكسة ومطر ومقاومة للهب`,
    subjectFollow: (c) => `تحية سريعة من جديد، ${c}`,
    subjectSample: (c) => `عينات مجانية لـ ${c} لمعاينتها شخصياً`,
    catalog: "فئاتنا الرئيسية هي السترات والجاكيتات والهوديز العاكسة، وملابس المطر المقاومة للماء، والملابس المقاومة للهب (FR) وغيرها من ملابس العمل الوقائية — ويمكنكم رؤية التشكيلة كاملة على موقعنا.",
    factory: "نحن WILD GEESE، مصنع مصدر في جيانغسو بالصين، نصنع ملابس العمل الوقائية منذ عام 2008. ندعم OEM/ODM: شعاركم وألوانكم ومقاساتكم وتغليفكم، ويمكننا تلبية متطلباتكم في التخصيص والشهادات.",
    cta: "إذا كان لديكم اهتمام، يكفي أن تردوا وتخبرونا بالموديلات التي تودون رؤيتها — ويسعدنا إرسال عينات مجانية لتتحققوا من الجودة والمقاس بأنفسكم. دون أي التزام.",
    follow1: "تحية ودية من جديد — ربما ضاعت رسالتي السابقة في صندوق بريد مزدحم، وأتفهم ذلك تماماً.",
    follow2: "إذا كانت ملابس العمل الوقائية ضمن خططكم هذا الموسم، يسعدنا إرسال عينات مجانية لمعاينتها. يكفي رد قصير، وإذا لم يكن الوقت مناسباً فلا مشكلة أبداً.",
    sample1: (products, c) => `بخصوص ${products} لدى ${c}، أسهل طريقة لتقييمنا هي إمساك الملابس بأيديكم — فالخياطة والقماش والأشرطة العاكسة لا تظهر جيداً في الصور.`,
    sample2: "أخبرونا بالموديلات والمقاسات الأكثر أهمية لكم وسنجهز عينات مجانية، مع شعاركم إن رغبتم. نتطلع إلى ردكم.",
    closing: "مع أطيب التحيات،"
  },
  zh: {
    subjectIntro: (c) => `给 ${c} 的免费样品：反光服、防雨服与阻燃服`,
    subjectFollow: (c) => `再跟 ${c} 打个招呼`,
    subjectSample: (c) => `给 ${c} 的免费样品，欢迎先看实物`,
    catalog: "我们官网的主要大类有高可视反光背心、反光夹克、反光连帽衫、防雨服、阻燃服等防护工装，完整品类可以在官网看到。",
    factory: "我们是 WILD GEESE，来自中国江苏的源头工厂，2008 年起做防护工装。支持 OEM/ODM，Logo、颜色、尺码、包装都可以按您的要求定制，也能满足您的定制与认证要求。",
    cta: "如果您有兴趣，回复告诉我想看哪几款就行，我们很乐意寄免费样品给您，先看实物质量和版型再说，完全没有压力。",
    follow1: "再跟您打个招呼——上一封信可能被忙碌的收件箱淹没了，完全理解。",
    follow2: "如果这个季节您正好在看防护工装，我们很乐意寄免费样品给您先看看。简单回复一句就行；如果时机不合适，也完全没关系。",
    sample1: (products, c) => `关于贵司的${products}，了解我们最直接的方式就是把衣服拿在手里看——做工、面料和反光条，照片里很难看得真切。`,
    sample2: "告诉我们您最关注的款式和尺码，我们来安排免费样品，也可以按贵司 Logo 定制。期待您的回复。",
    closing: "祝好，"
  }
};

// ---- 首封定稿口径（2026-12-10 用户定稿）：短、主题带名字+产品小问题、温暖问候、
// 一句客户个性化、江苏源头工厂专业安全工作服多款式多功能防护服 OEM/ODM 定制打样、
// 随和报价 CTA。不提免费样品、不提报价表/目录、不提标准编号。 ----
const SHORT_PRODUCT = {
  en: { hivis: "hi-vis workwear", rain: "rainwear", fr: "FR coveralls", workwear: "safety workwear" },
  de: { hivis: "Warnschutzbekleidung", rain: "Regenbekleidung", fr: "FR-Schutzbekleidung", workwear: "Arbeitsschutzbekleidung" },
  fr: { hivis: "vêtements haute visibilité", rain: "vêtements de pluie", fr: "vêtements ignifugés", workwear: "vêtements de sécurité" },
  es: { hivis: "ropa de alta visibilidad", rain: "ropa impermeable", fr: "ropa ignífuga", workwear: "ropa de seguridad" },
  pt: { hivis: "vestuário refletivo", rain: "vestuário impermeável", fr: "vestuário antichama", workwear: "vestuário de segurança" },
  ru: { hivis: "сигнальная спецодежда", rain: "влагозащитная спецодежда", fr: "огнестойкая спецодежда", workwear: "защитная спецодежда" },
  ar: { hivis: "ملابس عاكسة", rain: "ملابس مطر", fr: "ملابس مقاومة للهب", workwear: "ملابس سلامة" },
  zh: { hivis: "反光工装", rain: "防雨服", fr: "阻燃连体服", workwear: "安全工作服" }
};
function shortProduct(lead, lang) {
  const keys = leadProductKeys(lead);
  const key = ["fr", "hivis", "rain", "workwear"].find((k) => keys.includes(k)) || "workwear";
  return (SHORT_PRODUCT[lang] || SHORT_PRODUCT.en)[key];
}
function firstNameOf(lead, lang) {
  const contact = safeName(lead.contact, lang, "");
  if (!contact) return "";
  return lang === "zh" ? contact : (contact.split(/\s+/).filter(Boolean)[0] || "");
}
// 线索表没有城市字段；从业务类型/备注里认常见城市，认不出就不提城市（不编造）。
const KNOWN_CITIES = ["Riyadh", "Jeddah", "Dammam", "Dubai", "Abu Dhabi", "Sharjah", "Doha", "Singapore", "Kuala Lumpur", "Manila", "Cebu", "Berlin", "Munich", "Hamburg", "Frankfurt", "Cologne", "Stuttgart", "Düsseldorf", "Paris", "Madrid", "Barcelona", "Lisbon", "Porto", "Moscow", "Vienna", "Zurich", "Warsaw", "Amsterdam", "Brussels", "Stockholm", "London", "Toronto", "Sydney"];
const CITY_ZH = { Riyadh: "利雅得", Jeddah: "吉达", Dammam: "达曼", Dubai: "迪拜", "Abu Dhabi": "阿布扎比", Sharjah: "沙迦", Doha: "多哈", Singapore: "新加坡", "Kuala Lumpur": "吉隆坡", Manila: "马尼拉", Cebu: "宿务", Berlin: "柏林", Munich: "慕尼黑", Hamburg: "汉堡", Frankfurt: "法兰克福", Cologne: "科隆", Stuttgart: "斯图加特", "Düsseldorf": "杜塞尔多夫", Paris: "巴黎", Madrid: "马德里", Barcelona: "巴塞罗那", Lisbon: "里斯本", Porto: "波尔图", Moscow: "莫斯科", Vienna: "维也纳", Zurich: "苏黎世", Warsaw: "华沙", Amsterdam: "阿姆斯特丹", Brussels: "布鲁塞尔", Stockholm: "斯德哥尔摩", London: "伦敦", Toronto: "多伦多", Sydney: "悉尼" };
function leadCity(lead, lang) {
  const raw = `${lead.business_type || ""} ${lead.notes || ""} ${lead.company || ""}`;
  const hit = KNOWN_CITIES.find((c) => new RegExp(`\\b${c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(raw));
  if (!hit) return "";
  return lang === "zh" ? (CITY_ZH[hit] || hit) : hit;
}
const CITY_WARM = {
  en: (city) => `hope the week's treating you well in ${city}.`,
  de: (city) => `ich hoffe, Ihre Woche in ${city} läuft gut.`,
  fr: (city) => `j'espère que votre semaine se passe bien à ${city}.`,
  es: (city) => `espero que su semana vaya bien en ${city}.`,
  pt: (city) => `espero que sua semana esteja indo bem em ${city}.`,
  ru: (city) => `надеюсь, ваша неделя проходит хорошо.`,
  ar: (city) => `أتمنى أن يسير أسبوعكم بشكل جيد.`,
  zh: (city) => `希望你这周在${city}一切顺利。`
};
function openingLine(lead, lang) {
  const first = firstNameOf(lead, lang);
  const city = leadCity(lead, lang);
  const kind = warmGreetingKind(lead, lang);
  const useCity = city && !["holiday", "christmas", "easter", "ramadan", "eid", "cny", "deepavali", "newyear", "weekend"].includes(kind);
  let warm = useCity ? (CITY_WARM[lang] || CITY_WARM.en)(city) : warmGreeting(lead, lang);
  if (useCity) {
    const climate = climateKind(lead, localDateParts(lead, lang, new Date()).month);
    const care = climate && (CLIMATE_CARE[lang] || CLIMATE_CARE.en)[climate];
    if (care) warm = `${warm} ${care}`;
  }
  if (lang === "zh") return first ? `${first} 你好——${warm}` : `您好——${warm}`;
  const warmLower = warm.replace(/^(Hope|Ich|Espero|Надеюсь)\b/, (w) => w.charAt(0).toLowerCase() + w.slice(1));
  if (lang === "en") return first ? `Hi ${first} — ${warmLower}` : `Hi there — ${warmLower}`;
  const hello = { de: "Hallo", fr: "Bonjour", es: "Hola", pt: "Olá", ru: "Здравствуйте", ar: "مرحباً" }[lang] || "Hi";
  return first ? `${hello} ${first}, ${warmLower}` : `${hello}, ${warmLower}`;
}
// 个性化一句：取客户类型开场的第一句（公司+产品线/场景），不带痛点长句。
function observationLine(lead, lang) {
  const full = personalizedIntro(lead, lang);
  if (lang === "zh") {
    const i = full.indexOf("。");
    return i > 0 ? full.slice(0, i + 1) : full;
  }
  const abbrev = /\b(Co|Ltd|Inc|Corp|GmbH|LLC|S\.A|Sdn|Bhd|Pte|Mr|Mrs|Dr)$/i;
  for (const m of full.matchAll(/\.\s/g)) {
    const before = full.slice(0, m.index);
    if (!abbrev.test(before.trim())) return full.slice(0, m.index + 1).trim();
  }
  return full;
}
const INTRO_COPY = {
  en: {
    subject: "{first_name}, quick question on {short_product}",
    factory: "We're WILD GEESE, a source factory in Jiangsu specialising in professional safety workwear — a wide range of styles, including multifunctional protective clothing, with OEM/ODM and custom sampling supported.",
    ctas: [
      "Whenever it suits you, send me the styles you'd like made and I'll get back to you quickly with a quote and lead time.",
      "If there are styles you're looking at, feel free to send them over — I'll work out a price for you, just for reference.",
      "Send me any styles you need made, anytime — I'll give you a fair, honest price, no pressure at all.",
      "Send over the styles you have on hand and I'll quote them for you to compare — whether it works for you is entirely your call."
    ],
    closing: "Best,"
  },
  de: {
    subject: "{first_name}, kurze Frage: {short_product}",
    factory: "Wir sind WILD GEESE, eine Herstellerfabrik in Jiangsu, spezialisiert auf professionelle Arbeitsschutzkleidung – viele Styles, darunter multifunktionale Schutzkleidung, mit OEM/ODM und individueller Musterfertigung.",
    ctas: [
      "Wann immer es Ihnen passt, senden Sie mir die gewünschten Styles – ich melde mich umgehend mit Angebot und Lieferzeit.",
      "Wenn Sie gerade bestimmte Styles im Blick haben, senden Sie sie mir gern zu – ich rechne Ihnen einen Preis aus, einfach als Referenz.",
      "Senden Sie mir jederzeit die Styles, die Sie fertigen lassen möchten – ich mache Ihnen einen fairen Preis, ganz ohne Druck.",
      "Senden Sie mir die Styles zu, die Sie gerade auf dem Tisch haben – ich erstelle ein Angebot zum Vergleichen, ob es passt, entscheiden allein Sie."
    ],
    closing: "Beste Grüße"
  },
  fr: {
    subject: "{first_name}, petite question sur {short_product}",
    factory: "Nous sommes WILD GEESE, une usine source dans le Jiangsu, spécialisée dans les vêtements de sécurité professionnels — un large choix de modèles, dont des vêtements de protection multifonctions, avec OEM/ODM et échantillonnage sur mesure.",
    ctas: [
      "Quand cela vous convient, envoyez-moi les modèles que vous souhaitez faire fabriquer et je reviendrai vite vers vous avec un devis et un délai.",
      "Si vous avez des modèles en tête, envoyez-les-moi — je vous calculerai un prix, juste à titre de référence.",
      "Envoyez-moi à tout moment les modèles à fabriquer : je vous proposerai un prix juste, sans aucune pression.",
      "Envoyez-moi les modèles que vous avez sous la main, je vous ferai un devis à comparer — à vous de décider si cela vous convient."
    ],
    closing: "Bien cordialement,"
  },
  es: {
    subject: "{first_name}, una pregunta breve sobre {short_product}",
    factory: "Somos WILD GEESE, una fábrica de origen en Jiangsu especializada en ropa de seguridad profesional: una amplia variedad de modelos, incluida ropa de protección multifuncional, con OEM/ODM y muestras personalizadas.",
    ctas: [
      "Cuando le venga bien, envíeme los modelos que quiera fabricar y le respondo enseguida con cotización y plazo de entrega.",
      "Si tiene modelos en mente, envíemelos y le calculo un precio, solo como referencia.",
      "Envíeme en cualquier momento los modelos que necesite fabricar: le daré un precio justo, sin ningún compromiso.",
      "Envíeme los modelos que tenga entre manos y le preparo una cotización para comparar; si le conviene o no, lo decide usted."
    ],
    closing: "Un cordial saludo,"
  },
  pt: {
    subject: "{first_name}, uma pergunta rápida sobre {short_product}",
    factory: "Somos a WILD GEESE, uma fábrica de origem em Jiangsu especializada em vestuário de segurança profissional — ampla variedade de modelos, incluindo vestuário de proteção multifuncional, com OEM/ODM e amostras personalizadas.",
    ctas: [
      "Quando for conveniente, envie-me os modelos que quer produzir e respondo rapidamente com orçamento e prazo.",
      "Se tiver modelos em mente, envie-os para mim — calculo um preço para você, só como referência.",
      "Envie-me a qualquer momento os modelos que precisa produzir: faço um preço justo, sem nenhuma pressão.",
      "Envie os modelos que tiver em mãos e preparo um orçamento para você comparar — se vale a pena, quem decide é você."
    ],
    closing: "Atenciosamente,"
  },
  ru: {
    subject: "{first_name}, короткий вопрос: {short_product}",
    factory: "Мы — WILD GEESE, фабрика-производитель в Цзянсу, специализируемся на профессиональной защитной спецодежде: широкий выбор моделей, включая многофункциональную защитную одежду, OEM/ODM и изготовление образцов по вашим требованиям.",
    ctas: [
      "Когда вам будет удобно, пришлите модели, которые хотите изготовить, — быстро отвечу с ценой и сроком производства.",
      "Если у вас есть модели на примете, пришлите их мне — посчитаю цену, просто для ориентира.",
      "Присылайте в любое время модели, которые нужно изготовить: предложу честную цену, без всякого давления.",
      "Пришлите модели, которые у вас сейчас на руках, — подготовлю предложение для сравнения, а подходит оно вам или нет, решать только вам."
    ],
    closing: "С уважением,"
  },
  ar: {
    subject: "{first_name}، سؤال سريع عن {short_product}",
    factory: "نحن WILD GEESE، مصنع مصدر في جيانغسو متخصص في ملابس السلامة المهنية — تشكيلة واسعة من الموديلات، بما فيها ملابس حماية متعددة الوظائف، مع دعم OEM/ODM والعينات المخصصة.",
    ctas: [
      "في الوقت المناسب لكم، أرسلوا لي الموديلات التي تودون تصنيعها وسأرد عليكم سريعاً بعرض سعر وموعد تسليم.",
      "إذا كانت لديكم موديلات تنظرون فيها، أرسلوها لي وسأحسب لكم سعراً، لمجرد الاطلاع والمقارنة.",
      "أرسلوا لي في أي وقت الموديلات التي تحتاجون تصنيعها، وسأعطيكم سعراً عادلاً دون أي ضغط.",
      "أرسلوا الموديلات الموجودة لديكم حالياً وسأجهز لكم عرض سعر للمقارنة، ويبقى قرار المناسبة لكم وحدكم."
    ],
    closing: "مع أطيب التحيات،"
  },
  zh: {
    subject: "{first_name}，关于{short_product}有个小问题",
    factory: "我们是 WILD GEESE（大雁），一家位于江苏的源头工厂，专业生产安全工作服——多款式、多功能防护服，支持 OEM/ODM，定制打样。",
    ctas: [
      "你方便的时候，把想做的款式发给我，我尽快给你报价和交期。",
      "如果有正在看的款式，发给我看看，我帮你算个价，参考一下也好。",
      "有需要做的款式随时发我，我给你报个实在价，不用有压力。",
      "把你手头要做的款式发过来，我报价给你对比一下，合不合适你说了算。"
    ],
    closing: "此致"
  }
};
// 跟进/样品场景口径与首封一致：工厂介绍用定稿句；跟进不再提免费样品，改随和报价；
// 样品场景保留样品说法（sample1/sample2 不动）。
for (const lang of Object.keys(DRAFT_COPY)) {
  DRAFT_COPY[lang].factory = INTRO_COPY[lang].factory;
  DRAFT_COPY[lang].cta = INTRO_COPY[lang].ctas[0];
}
// ---- 结尾 CTA 四种说法轮换（2026-12-10 用户确认四种都可用）----
// 按线索稳定哈希取模：同一客户预览/发送/中文对照永远同一版，不同客户分散四版，
// 避免每封结尾一模一样。首封与跟进共用同一版号，样品场景不变。
function ctaVariantIndex(lead) {
  const key = String((lead && (lead.id != null ? lead.id : "")) || (lead && lead.email) || (lead && lead.company) || "wildgeese");
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0) % 4;
}
function quoteCtaFor(lead, lang) {
  const copy = INTRO_COPY[lang] || INTRO_COPY.en;
  return copy.ctas[ctaVariantIndex(lead)];
}
const FOLLOW2_FRAME = {
  en: ["If safety workwear is on your list this season, I'd love to help.", "And if the timing isn't right, no worries at all."],
  de: ["Falls Arbeitsschutzkleidung bei Ihnen in dieser Saison ein Thema ist, helfe ich gern weiter.", "Und wenn der Zeitpunkt gerade nicht passt, ist das auch völlig in Ordnung."],
  fr: ["Si les vêtements de sécurité sont au programme cette saison, je serai ravi de vous aider.", "Et si ce n'est pas le bon moment, aucun souci."],
  es: ["Si la ropa de seguridad está en su lista esta temporada, con gusto le ayudo.", "Y si no es el momento, no hay problema."],
  pt: ["Se vestuário de segurança estiver nos seus planos nesta temporada, terei prazer em ajudar.", "E se não for o momento, sem problema."],
  ru: ["Если защитная спецодежда есть в ваших планах в этом сезоне, буду рад помочь.", "А если сейчас не время — ничего страшного."],
  ar: ["إذا كانت ملابس السلامة ضمن خططكم هذا الموسم، يسعدني أن أساعدكم.", "وإذا لم يكن الوقت مناسباً فلا مشكلة أبداً."],
  zh: ["如果这个季节您正好在看安全工作服，也欢迎聊聊。", "如果时机不合适，也完全没关系。"]
};
function follow2For(lead, lang) {
  const frame = FOLLOW2_FRAME[lang] || FOLLOW2_FRAME.en;
  return `${frame[0]} ${quoteCtaFor(lead, lang)} ${frame[1]}`;
}
// 存量自定义模板里写死的旧结尾句（及任一版新说法）：生成/发送前统一换成该客户轮换到的那版，
// 保证实际发出的信真的在轮换，而不是被旧模板盖住。
const LEGACY_CTA = {
  en: ["Whenever it suits you, feel free to send over the styles you have in mind — I'd be glad to put together a quote for you.", "Whenever you're next looking at hi-vis or FR styles, feel free to share the styles and quantities you need and I'll put together a quote with lead time for your reference — no rush at all.", "Whenever you're next looking at hi-vis or FR styles, feel free to share what you need and I'll put together a quote with lead time for your reference — no rush at all."],
  de: ["Wann immer es Ihnen passt, senden Sie mir gern die Styles, die Sie im Sinn haben – ich erstelle Ihnen mit Freude ein Angebot."],
  fr: ["Quand cela vous convient, envoyez-moi les modèles que vous avez en tête — je serai ravi de vous préparer un devis."],
  es: ["Cuando le venga bien, envíeme los modelos que tenga en mente: con gusto le preparo una cotización."],
  pt: ["Quando for conveniente, envie-me os modelos que tiver em mente — terei prazer em preparar um orçamento para você."],
  ru: ["Когда вам будет удобно, пришлите модели, которые вы имеете в виду, — с радостью подготовлю для вас коммерческое предложение."],
  ar: ["في الوقت المناسب لكم، أرسلوا لي الموديلات التي تفكرون فيها — ويسعدني أن أجهز لكم عرض سعر."],
  zh: ["你方便的时候，把想做的款式发给我就好——我很乐意给你报个价。"]
};
const LEGACY_FOLLOW2 = {
  en: "If safety workwear is on your list this season, whenever it suits you, feel free to send over the styles you have in mind — I'd be glad to put together a quote for you. And if the timing isn't right, no worries at all.",
  de: "Falls Arbeitsschutzkleidung bei Ihnen in dieser Saison ein Thema ist: Wann immer es Ihnen passt, senden Sie mir gern die Styles, die Sie im Sinn haben – ich erstelle Ihnen mit Freude ein Angebot. Und wenn der Zeitpunkt gerade nicht passt, ist das auch völlig in Ordnung.",
  fr: "Si les vêtements de sécurité sont au programme cette saison, quand cela vous convient, envoyez-moi les modèles que vous avez en tête — je serai ravi de vous préparer un devis. Et si ce n'est pas le bon moment, aucun souci.",
  es: "Si la ropa de seguridad está en su lista esta temporada, cuando le venga bien, envíeme los modelos que tenga en mente: con gusto le preparo una cotización. Y si no es el momento, no hay problema.",
  pt: "Se vestuário de segurança estiver nos seus planos nesta temporada, quando for conveniente, envie-me os modelos que tiver em mente — terei prazer em preparar um orçamento para você. E se não for o momento, sem problema.",
  ru: "Если защитная спецодежда есть в ваших планах в этом сезоне, когда вам будет удобно, пришлите модели, которые вы имеете в виду, — с радостью подготовлю для вас коммерческое предложение. А если сейчас не время — ничего страшного.",
  ar: "إذا كانت ملابس السلامة ضمن خططكم هذا الموسم، في الوقت المناسب لكم، أرسلوا لي الموديلات التي تفكرون فيها — ويسعدني أن أجهز لكم عرض سعر. وإذا لم يكن الوقت مناسباً فلا مشكلة أبداً.",
  zh: "如果这个季节您正好在看安全工作服，你方便的时候把想做的款式发给我就好——我很乐意给你报个价。如果时机不合适，也完全没关系。"
};
// 存量自定义模板里的旧句可能带标点变体（弯引号 ’、不同破折号、多空格），
// 也可能语言错位（如英文正文存在 ar 模板下、线索语言与模板语言不一致），
// 精确 includes 会漏掉（2026-12-10 Al Rabih 预览仍是旧长句即此因）。
// 因此匹配必须：①跨全部语言找旧句/其他版新句，换成该句语言的轮换版；
// ②标点容错正则；③英文旧句再加句式兜底；④正文里若一版轮换句都没有，
// 在落款前补入本语言轮换版——保证首封/跟进结尾必为四版之一。
function flexibleCtaRegex(text) {
  const esc = String(text).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = esc
    .replace(/['’]/g, "['’]")
    .replace(/[-–—]/g, "[-–—]")
    .replace(/ /g, "\\s+");
  return new RegExp(pattern, "gi");
}
function rotateCtaInBody(body, lead, lang, stage) {
  let out = String(body || "");
  if (!out || stage === "sample") return out;
  const idx = ctaVariantIndex(lead);
  if (stage === "followup") {
    for (const l of Object.keys(LEGACY_FOLLOW2)) {
      out = out.replace(flexibleCtaRegex(LEGACY_FOLLOW2[l]), follow2For(lead, l));
    }
  }
  for (const l of Object.keys(INTRO_COPY)) {
    const targetL = INTRO_COPY[l].ctas[idx];
    const candidates = [...(LEGACY_CTA[l] || []), ...INTRO_COPY[l].ctas].filter((x) => x && x !== targetL);
    for (const c of candidates) out = out.replace(flexibleCtaRegex(c), targetL);
  }
  // 英文旧句句式兜底：措辞再有变体也整句换掉
  const enTarget = INTRO_COPY.en.ctas[idx];
  out = out
    .replace(/Whenever you(?:['’]re| are) next looking[^.!?\n]*[.!?]/gi, enTarget)
    .replace(/[^.!?\n]*\bno rush at all\b[^.!?\n]*[.!?]/gi, enTarget)
    .replace(/[^.!?\n]*\bquote with lead time for your reference\b[^.!?\n]*[.!?]/gi, enTarget);
  // 强制兜底：正文里没有任何一版轮换句（自定义模板自写结尾等）→ 落款前补入
  const hasCta = Object.keys(INTRO_COPY).some((l) =>
    INTRO_COPY[l].ctas.some((c) => flexibleCtaRegex(c).test(out)));
  if (!hasCta) {
    const insert = stage === "followup" ? follow2For(lead, lang) : quoteCtaFor(lead, lang);
    const closings = [...Object.values(INTRO_COPY).map((c) => c.closing),
      "Warm regards,", "Best regards,", "Kind regards,", "Regards,", "Sincerely,", "Many thanks,", "Thanks,"].filter(Boolean);
    const lines = out.split("\n");
    let at = lines.findIndex((line) =>
      closings.some((c) => line.trim() === c) || /蒋子文|WILD GEESE|WhatsApp/i.test(line));
    if (at < 0) at = lines.length;
    lines.splice(at, 0, insert, "");
    out = lines.join("\n").replace(/\n{3,}/g, "\n\n");
  }
  return out;
}

function buildLocalizedDraft(lead, lang, stage = "intro", settings = null) {
  const SIGNATURE = buildSignature(settings, lang);
  const ZH_SIGNATURE = buildSignature(settings, "zh");
  const company = safeName(lead.company, lang, YOUR_COMPANY[lang] || YOUR_COMPANY.en);
  const zhCompany = String(lead.company || "贵司").trim();
  const greet = greetingFor(lead, lang);
  const warm = warmGreeting(lead, lang);
  const copy = DRAFT_COPY[lang] || DRAFT_COPY.en;
  const zhCopy = DRAFT_COPY.zh;
  const products = localizedProducts(lead, lang);

  const zhTpl = buildDefaultTemplate("zh", "intro");
  const zhValues = placeholderValues(lead, "zh", settings);
  const zh = { subject: fillTemplate(zhTpl.subject, zhValues), body: fillTemplate(zhTpl.body, zhValues) };

  if (stage === "followup") {
    return guardForeignDraft({
      lang, stage,
      subject: copy.subjectFollow(company),
      body: [greet, "", warm, "", copy.follow1, "", follow2For(lead, lang), "", copy.closing, SIGNATURE].join("\n"),
      zhSubject: zhCopy.subjectFollow(zhCompany),
      zhBody: [greetingFor(lead, "zh"), "", warmGreeting(lead, "zh"), "", zhCopy.follow1, "", follow2For(lead, "zh"), "", zhCopy.closing, ZH_SIGNATURE].join("\n")
    }, lang);
  }
  if (stage === "sample") {
    return guardForeignDraft({
      lang, stage,
      subject: copy.subjectSample(company),
      body: [greet, "", warm, "", copy.sample1(products, company), "", copy.catalog, "", copy.factory, "", copy.sample2, "", copy.closing, SIGNATURE].join("\n"),
      zhSubject: zhCopy.subjectSample(zhCompany),
      zhBody: [greetingFor(lead, "zh"), "", warmGreeting(lead, "zh"), "", zhCopy.sample1(localizedProducts(lead, "zh"), zhCompany), "", zhCopy.catalog, "", zhCopy.factory, "", zhCopy.sample2, "", zhCopy.closing, ZH_SIGNATURE].join("\n")
    }, lang);
  }
  const introTpl = buildDefaultTemplate(lang, "intro");
  const introValues = placeholderValues(lead, lang, settings);
  return guardForeignDraft({
    lang, stage: "intro",
    subject: fillTemplate(introTpl.subject, introValues),
    body: fillTemplate(introTpl.body, introValues),
    zhSubject: zh.subject, zhBody: zh.body
  }, lang);
}



// 默认模板（带占位符的可读全文）：与 buildLocalizedDraft 同一份文案，前端模板区直接展示，
// 用户改了才算自定义；保存时与默认一致则不存自定义，发送走后端默认。
function buildDefaultTemplate(lang, stage = "intro") {
  const copy = DRAFT_COPY[lang] || DRAFT_COPY.en;
  if (stage === "followup") {
    return {
      subject: copy.subjectFollow("{company}"),
      body: ["{greeting}", "", "{warm_greeting}", "", copy.follow1, "", "{followup_cta}", "", copy.closing, "{signature}"].join("\n")
    };
  }
  if (stage === "sample") {
    return {
      subject: copy.subjectSample("{company}"),
      body: ["{greeting}", "", "{warm_greeting}", "", copy.sample1("{products}", "{company}"), "", copy.catalog, "", copy.factory, "", copy.sample2, "", copy.closing, "{signature}"].join("\n")
    };
  }
  const intro = INTRO_COPY[lang] || INTRO_COPY.en;
  return {
    subject: intro.subject,
    body: ["{opening_line}", "", "{observation}", "", intro.factory, "", "{quote_cta}", "", intro.closing, "{signature}"].join("\n")
  };
}

function allDefaultTemplates() {
  const out = {};
  for (const lang of Object.keys(DRAFT_COPY)) {
    for (const stage of ["intro", "followup", "sample"]) out[stage + "_" + lang] = buildDefaultTemplate(lang, stage);
  }
  return out;
}

export async function onRequestGet(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  if (url.searchParams.get("default_templates")) {
    return jsonResponse({ ok: true, defaultTemplates: allDefaultTemplates() });
  }
  if (url.searchParams.get("quota")) {
    // 每日发送上限与近 24 小时已发数（批量发送弹窗显示用）
    await ensureTrackingSchema(env);
    const fromEmail = normalizeEmail(url.searchParams.get("from") || "sales@mail.wildgeeseworkwear.com");
    const used = await sentInLast24h(env, fromEmail);
    const limit = dailyLimitOf(env);
    return jsonResponse({ ok: true, fromEmail, limit, used, remaining: Math.max(0, limit - used) });
  }
  const leadId = Number(url.searchParams.get("leadId"));
  const userId = (context.data && context.data.user && context.data.user.id) || "jiangziwen";
  const userSettings = await getUserMailSettings(env, userId);
  const fromEmail = (env && env.OUTREACH_FROM_EMAIL) || "sales@mail.wildgeeseworkwear.com";

  await ensureTrackingSchema(env);
  try {
    let logs = [];
    if (leadId && Number.isInteger(leadId)) {
      const res = await env.DB.prepare(
        `SELECT id, lead_id, to_email, from_email, language, subject, body, status, operator, created_at, stage,
                CASE WHEN COALESCE(track_token,'') <> '' THEN 1 ELSE 0 END AS tracked,
                COALESCE(open_count,0) AS open_count, COALESCE(machine_open_count,0) AS machine_open_count,
                first_open_at, last_open_at, COALESCE(click_count,0) AS click_count, first_click_at, last_click_at
         FROM crm_email_logs WHERE lead_id = ? ORDER BY id DESC LIMIT 30`
      ).bind(leadId).all();
      logs = res.results || [];
    }
    return jsonResponse({ ok: true, fromEmail, logs });
  } catch (e) {
    return jsonResponse({ ok: false, error: "server_error", detail: String(e && e.message || e) }, 500);
  }
}

export async function onRequestPost(context) {
  try {
    return await handleOutreachPost(context);
  } catch (e) {
    // 全流程兜底（含查线索、ensureTrackingSchema、台账、buildTrackedHtml 等
    // 原先 try 之外的步骤）：任何异常都返回带 message 的 JSON，
    // 绝不让前端只看到无 message 的 HTTP 502。
    return jsonResponse({ ok: false, error: "send_failed", message: "发送失败：" + String(e && e.message || e) }, 422);
  }
}

async function handleOutreachPost(context) {
  const { request, env } = context;
  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ ok: false, error: "invalid_json", message: "请求格式不正确" }, 400);
  }

  const action = String(body && body.action || "draft");
  const leadId = Number(body && body.leadId);
  if (!leadId || !Number.isInteger(leadId)) {
    return jsonResponse({ ok: false, error: "invalid_lead_id" }, 400);
  }

  const lead = await env.DB.prepare(`SELECT * FROM crm_leads WHERE id = ?`).bind(leadId).first();
  if (!lead) {
    return jsonResponse({ ok: false, error: "lead_not_found" }, 404);
  }

  const lang = inferLanguageFromCountry(lead.country, body.language || lead.language);
  const stage = ["intro", "followup", "sample"].includes(body.stage)
    ? body.stage
    : (lead.email_count > 0 ? "followup" : "intro");

  const userId = (context.data && context.data.user && context.data.user.id) || "jiangziwen";
  const userSettings = await getUserMailSettings(env, userId);

  if (action === "draft") {
    let draft = buildLocalizedDraft(lead, lang, stage, userSettings);
    const override = body.templateOverride && typeof body.templateOverride === "object"
      ? { subject: String(body.templateOverride.subject || "").slice(0, 500), body: String(body.templateOverride.body || "").slice(0, 8000) }
      : null;
    const tpl = override || (userSettings.templates && userSettings.templates[stage + "_" + lang]);
    if (tpl && (tpl.subject || tpl.body)) {
      const values = placeholderValues(lead, lang, userSettings);
      draft = guardForeignDraft({ ...draft, subject: tpl.subject ? fillTemplate(tpl.subject, values) : draft.subject, body: tpl.body ? fillTemplate(tpl.body, values) : draft.body, customTemplate: true }, lang);
    }
    // 预览（写开发信弹窗/模板预览）与批量发送共用此 draft 生成路径：
    // 落款兜底保证两处看到的、发出的都带蒋子文 · WILD GEESE + 官网 + WhatsApp。
    draft = { ...draft, body: ensureSignature(rotateCtaInBody(draft.body, lead, lang, stage)), zhBody: ensureSignature(rotateCtaInBody(draft.zhBody || "", lead, "zh", stage)) };
    await ensureOutreachGuardSchema(env);
    const doNotContact = await isUnsubscribed(env, lead.email, lead).catch(() => false);
    return jsonResponse({ ok: true, draft, to: lead.email || "", fromEmail: "sales@mail.wildgeeseworkwear.com", doNotContact });
  }

  if (action === "log_manual") {
    const toEmail = String(body.to || lead.email || "").trim().toLowerCase();
    const subject = String(body.subject || "").trim().slice(0, 200);
    const emailBody = String(body.body || "").trim().slice(0, 8000);
    if (!toEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(toEmail)) {
      return jsonResponse({ ok: false, error: "invalid_to_email" }, 400);
    }
    if (!subject || !emailBody) {
      return jsonResponse({ ok: false, error: "subject_and_body_required" }, 400);
    }

    const fromAddr = (env && env.OUTREACH_FROM_EMAIL) || "sales@mail.wildgeeseworkwear.com";
    const operator = (context.data && context.data.user && context.data.user.name) || "蒋子文";
    await ensureOutreachGuardSchema(env);
    const unsubscribedWarning = (await isUnsubscribed(env, toEmail, lead).catch(() => false))
      ? `注意：${toEmail} 已退订，以后请不要再给他发开发信` : "";
    const prevCount = Number(lead.email_count || 0);
    const followDays = prevCount === 0 ? 3 : prevCount === 1 ? 7 : 14;
    const nextFollow = new Date(Date.now() + followDays * 86400 * 1000).toISOString().slice(0, 10);

    await ensureColumns(env, [["crm_email_logs","stage","TEXT DEFAULT ''"]]);
    await env.DB.prepare(
      `INSERT INTO crm_email_logs (lead_id, to_email, from_email, language, subject, body, status, operator, stage)
       VALUES (?, ?, ?, ?, ?, ?, 'sent', ?, ?)`
    ).bind(leadId, toEmail, fromAddr, lang, subject, emailBody, operator, stage).run();
    await env.DB.prepare(
      `UPDATE crm_leads SET status = CASE WHEN status = 'new' THEN 'emailed' ELSE status END,
       lead_library = CASE WHEN status IN ('replied','qualified','won') THEN 'key'
                           WHEN channel_verdict = 'competitor' THEN 'scraped' ELSE 'sent' END,
       language = ?, email_count = email_count + 1, last_emailed_at = datetime('now'),
       next_follow_at = ?, updated_at = datetime('now') WHERE id = ?`
    ).bind(lang, nextFollow, leadId).run();
    return jsonResponse({ ok: true, mode: "manual_logged", nextFollow, followDays, ...(unsubscribedWarning ? { warning: unsubscribedWarning } : {}) });
  }

  if (action === "send") {
    // 后台直接发送：用管理员一次性配好的公司发件邮箱由服务端发出，
    // 员工不用再去 Gmail 配别名。成功后才记台账并更新线索状态，失败不改状态。
    const toEmail = String(body.to || lead.email || "").trim().toLowerCase();
    // 发送前最后一道兜底：非中文信主题/正文剔除一切中文（签名人名蒋子文除外）
    const subject = guardForeignText(String(body.subject || "").trim(), lang).slice(0, 200);
    // 实际发送前再兜底一次落款：即使前端传来的是旧草稿/手动编辑删掉联系方式，
    // 发出的信也必带蒋子文 · WILD GEESE + 官网 + WhatsApp。
    const emailBody = ensureSignature(rotateCtaInBody(guardForeignText(String(body.body || "").trim(), lang), lead, lang, stage)).slice(0, 8000);
    const fromAddr = normalizeEmail(body.fromEmail || "sales@mail.wildgeeseworkwear.com");
    if (!toEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(toEmail)) {
      return jsonResponse({ ok: false, error: "invalid_to_email", message: "收件邮箱格式不正确" }, 400);
    }
    if (!subject || !emailBody) {
      return jsonResponse({ ok: false, error: "subject_and_body_required", message: "主题和正文不能为空" }, 400);
    }
    const accounts = await listSenderAccounts(env).catch(() => []);
    const acct = accounts.find((a) => a.sender_email === fromAddr);
    const fromName = (acct && acct.sender_name) || userSettings.sender_name || "WILD GEESE";
    const operator = (context.data && context.data.user && context.data.user.name) || "蒋子文";
    // 合规与防封号：已退订/退信不发、每个发件地址每日上限、同一地址防重复发送（见 _outreach_guard.js）
    await ensureTrackingSchema(env);
    await ensureOutreachGuardSchema(env);
    const blocked = await checkBeforeSend(env, { lead, toEmail, fromEmail: fromAddr, stage, confirmDuplicate: body.confirmDuplicate === true });
    if (blocked) {
      return jsonResponse({ ok: false, error: blocked.error, message: blocked.message }, blocked.status);
    }
    // 打开/点击追踪：先记台账拿 token 再发（对方秒开也不会丢记录），发送失败删台账不改状态。
    // 只对后台直发生效；Gmail 手动发的没有像素，追踪不到。
    let logId = null;
    try {
      const trackToken = newTrackToken();
      const origin = new URL(request.url).origin;
      const unsubUrl = unsubscribeUrl(origin, trackToken);
      const finalBody = withUnsubscribeFooter(emailBody, lang, unsubUrl).slice(0, 8400);
      const ins = await env.DB.prepare(
        `INSERT INTO crm_email_logs (lead_id, to_email, from_email, language, subject, body, status, operator, stage, track_token)
         VALUES (?, ?, ?, ?, ?, ?, 'sending', ?, ?, ?)`
      ).bind(leadId, toEmail, fromAddr, lang, subject, finalBody, operator, stage, trackToken).run();
      logId = ins && ins.meta && ins.meta.last_row_id;
      if (logId && !(await claimSendingSlot(env, logId, toEmail))) {
        await env.DB.prepare(`DELETE FROM crm_email_logs WHERE id = ?`).bind(logId).run();
        logId = null;
        return jsonResponse({ ok: false, error: "duplicate_in_progress", message: `${toEmail} 刚刚已有一封正在发送或刚发出，已拦下这次重复发送` }, 409);
      }
      const html = buildTrackedHtml(finalBody, { origin, token: trackToken });
      await sendViaSmtp(env, {
        fromEmail: fromAddr, fromName, to: toEmail, subject, body: finalBody, html,
        extraHeaders: unsubscribeHeaders(unsubUrl, fromAddr)
      });
    } catch (e) {
      if (logId) { try { await env.DB.prepare(`DELETE FROM crm_email_logs WHERE id = ?`).bind(logId).run(); } catch {} }
      return jsonResponse({ ok: false, error: "send_failed", message: String(e && e.message || e) }, 422);
    }
    // 邮件已真正发出：之后台账/状态更新失败也不能报发送失败，否则会诱发重复发送
    const prevCount = Number(lead.email_count || 0);
    const followDays = prevCount === 0 ? 3 : prevCount === 1 ? 7 : 14;
    const nextFollow = new Date(Date.now() + followDays * 86400 * 1000).toISOString().slice(0, 10);
    let warning = "";
    try {
      if (logId) {
        await env.DB.prepare(`UPDATE crm_email_logs SET status = 'sent' WHERE id = ?`).bind(logId).run();
      }
      await env.DB.prepare(
        `UPDATE crm_leads SET status = CASE WHEN status = 'new' THEN 'emailed' ELSE status END,
         lead_library = CASE WHEN status IN ('replied','qualified','won') THEN 'key'
                             WHEN channel_verdict = 'competitor' THEN 'scraped' ELSE 'sent' END,
         language = ?, email_count = email_count + 1, last_emailed_at = datetime('now'),
         next_follow_at = ?, updated_at = datetime('now') WHERE id = ?`
      ).bind(lang, nextFollow, leadId).run();
    } catch (e) {
      warning = "邮件已发出，但台账/状态更新失败，请勿重复发送：" + String(e && e.message || e);
    }
    return jsonResponse({ ok: true, mode: "direct_sent", from: fromAddr, to: toEmail, nextFollow, followDays, tracked: true, ...(warning ? { warning } : {}) });
  }

  return jsonResponse({ ok: false, error: "unknown_action" }, 400);
}
