// 开发信文字工具：去中文残留、称呼、署名、问候语
// （从 leads-outreach.js 原样搬出，逻辑未改；文件长度规则见仓库根目录 AGENTS.md）

// ---- 外语信防中文混入 ----
// 线索的 business_type / product_tags / notes 等内部字段是中文记录（搜客入库口径），
// 绝不能原样填进外语开发信。规则：非中文信里，描述类字段含中文就整段降级为
// 对应语言的通用表述（客户类型/产品大类本地化标签），名称类字段剔除中文后
// 保留拉丁部分、无可保留内容则用通用称呼；签名人名「蒋子文」例外保留。
// 最后还有一道全文兜底清洗（主题+正文），自定义模板也一样。
const CJK_RE = /[㐀-䶿一-鿿豈-﫿]/;
export const hasCJK = (v) => CJK_RE.test(String(v || ""));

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
export function stripCJK(text) {
  const KEEP = "\uE000KEEPNAME\uE001";
  const protectedText = String(text || "").split("蒋子文").join(KEEP);
  const stripped = protectedText.replace(/[㐀-䶿一-鿿豈-﫿　-〿＀-￯]/g, " ");
  return cleanupForeignText(stripped.split(KEEP).join("蒋子文"));
}

// 名称类（公司名/联系人/负责人）：剔中文后保留拉丁部分，不够成词则用 fallback。
export function safeName(value, lang, fallback = "") {
  const v = String(value || "").trim();
  if (!v) return fallback;
  if (lang === "zh" || !hasCJK(v)) return v;
  const cleaned = stripCJK(v);
  return /[A-Za-zÀ-ɏ]{2,}/.test(cleaned) || cleaned.includes("蒋子文") ? cleaned : fallback;
}

// 描述类（业务类型/产品标签/备注/下一步动作）：含中文整段降级，不拼残句。
export function safeDescriptive(value, lang, fallback = "") {
  const v = String(value || "").trim();
  if (lang === "zh" || !hasCJK(v)) return v;
  return fallback;
}

export const YOUR_COMPANY = { en: "your company", de: "Ihr Unternehmen", fr: "votre entreprise", es: "su empresa", pt: "sua empresa", ru: "ваша компания", ar: "شركتكم", zh: "贵司" };
const YOUR_TEAM = { en: "your team", de: "Ihr Team", fr: "votre équipe", es: "su equipo", pt: "sua equipe", ru: "ваша команда", ar: "فريقكم", zh: "贵司团队" };

// 中文职位 -> 对应语言职位；认不出则留空，绝不把中文职位填进外语信。
const TITLE_ZH_MAP = [
  [/采购|供应链/, { en: "Purchasing Manager", de: "Einkaufsleiter", fr: "responsable des achats", es: "gerente de compras", pt: "gerente de compras", ru: "менеджер по закупкам", ar: "مدير المشتريات" }],
  [/总经理|董事总经理|老板|创始人|法人/, { en: "Managing Director", de: "Geschäftsführer", fr: "directeur général", es: "director general", pt: "diretor-geral", ru: "генеральный директор", ar: "المدير العام" }],
  [/销售/, { en: "Sales Manager", de: "Vertriebsleiter", fr: "responsable des ventes", es: "gerente de ventas", pt: "gerente de vendas", ru: "менеджер по продажам", ar: "مدير المبيعات" }],
  [/董事/, { en: "Director", de: "Direktor", fr: "directeur", es: "director", pt: "diretor", ru: "директор", ar: "مدير" }],
  [/经理|主管|负责人/, { en: "Manager", de: "Manager", fr: "responsable", es: "gerente", pt: "gerente", ru: "менеджер", ar: "مدير" }]
];
export function localizedTitle(value, lang) {
  const v = String(value || "").trim();
  if (lang === "zh" || !hasCJK(v)) return v;
  for (const [re, labels] of TITLE_ZH_MAP) if (re.test(v)) return labels[lang] || labels.en;
  return "";
}

// 全文兜底：非中文信主题/正文若仍有中文（自定义模板手写中文、原始字段漏网），
// 一律剔除（签名人名除外）并清理残留标点。
export function guardForeignText(text, lang) {
  if (lang === "zh" || !hasCJK(text)) return String(text || "");
  return stripCJK(text);
}
export function guardForeignDraft(draft, lang) {
  if (lang === "zh") return draft;
  return { ...draft, subject: guardForeignText(draft.subject, lang), body: guardForeignText(draft.body, lang) };
}

// 落款 WhatsApp 固定号码（2026-12-10 用户指定）：不随存量设置漂移，
// 所有语言/场景、默认模板与自定义模板、预览与实际发送统一带此号码。
const SIGNATURE_WHATSAPP = "+86 185 5270 9488";
const SIGNATURE_WHATSAPP_DIGITS = "18552709488";
const SIGNATURE_WEBSITE = "https://wildgeeseworkwear.com";

export function buildSignature(settings, lang = "en") {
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
export function ensureSignature(body) {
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

export function greetingFor(lead, lang) {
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
