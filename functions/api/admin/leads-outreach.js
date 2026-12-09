import { jsonResponse } from "../_utils.js";
import { inferLanguageFromCountry } from "./leads.js";
import { getUserMailSettings } from "./crm-settings.js";
import { ensureColumns } from "../_schema.js";
import { sendViaSmtp, listSenderAccounts, normalizeEmail } from "../_smtp.js";
import { ensureTrackingSchema, newTrackToken, buildTrackedHtml } from "../_email_tracking.js";

function buildSignature(settings) {
  const name = (settings && settings.sender_name) || "WILD GEESE Workwear";
  const wa = (settings && settings.whatsapp) || "+86 18552709488";
  const phone = (settings && settings.phone) || "";
  const contactLine = [
    "https://wildgeeseworkwear.com",
    wa ? `WhatsApp: ${wa}` : "",
    phone && phone !== wa ? `Tel: ${phone}` : ""
  ].filter(Boolean).join(" | ");
  return `${name} (BSCI · OEKO-TEX 100)\n${contactLine}`;
}

function greetingFor(lead, lang) {
  const contact = String(lead.contact || "").trim();
  const company = String(lead.company || "your team").trim();
  const parts = contact.split(/\s+/).filter(Boolean);
  const first = parts[0] || "";
  const last = parts.length > 1 ? parts[parts.length - 1] : first;

  if (lang === "de") return last ? `Hallo Herr/Frau ${last},` : `Hallo ${company}-Team,`;
  if (lang === "fr") return first ? `Bonjour ${first},` : `Bonjour l'équipe ${company},`;
  if (lang === "es") return first ? `Hola ${first},` : `Hola equipo de ${company},`;
  if (lang === "pt") return first ? `Olá ${first},` : `Olá equipe da ${company},`;
  if (lang === "ru") return first ? `Здравствуйте, ${first}!` : `Здравствуйте, команда ${company}!`;
  if (lang === "ar") return first ? `مرحباً ${first}،` : `مرحباً فريق ${company}،`;
  if (lang === "zh") return first ? `您好 ${contact}：` : `您好 ${company} 团队：`;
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
  en: { hivis: "EN ISO 20471 hi-vis workwear", rain: "EN 343 waterproof rainwear", fr: "flame-retardant (FR) workwear", workwear: "protective workwear" },
  de: { hivis: "Warnschutzbekleidung nach EN ISO 20471", rain: "Regenbekleidung nach EN 343", fr: "flammhemmende Schutzbekleidung (FR)", workwear: "Arbeitsschutzbekleidung" },
  fr: { hivis: "vêtements haute visibilité EN ISO 20471", rain: "vêtements de pluie EN 343", fr: "vêtements ignifugés (FR)", workwear: "vêtements de protection" },
  es: { hivis: "ropa de alta visibilidad EN ISO 20471", rain: "ropa impermeable EN 343", fr: "ropa ignífuga (FR)", workwear: "ropa de protección laboral" },
  pt: { hivis: "vestuário refletivo EN ISO 20471", rain: "vestuário impermeável EN 343", fr: "vestuário antichama (FR)", workwear: "vestuário de proteção" },
  ru: { hivis: "сигнальная спецодежда EN ISO 20471", rain: "влагозащитная спецодежда EN 343", fr: "огнестойкая спецодежда (FR)", workwear: "защитная спецодежда" },
  ar: { hivis: "ملابس عمل عاكسة EN ISO 20471", rain: "ملابس مطر واقية EN 343", fr: "ملابس مقاومة للهب (FR)", workwear: "ملابس عمل وقائية" },
  zh: { hivis: "EN ISO 20471 反光工装", rain: "EN 343 防水雨衣", fr: "FR 阻燃工装", workwear: "防护工装" }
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
  zh: { Germany: "德国", France: "法国", Spain: "西班牙", Italy: "意大利", Netherlands: "荷兰", Austria: "奥地利", Switzerland: "瑞士", Poland: "波兰", Belgium: "比利时", Sweden: "瑞典", "United Kingdom": "英国", UK: "英国", "United States": "美国", USA: "美国", Canada: "加拿大", Australia: "澳大利亚", UAE: "阿联酋", Qatar: "卡塔尔", "Saudi Arabia": "沙特", Philippines: "菲律宾", Singapore: "新加坡", Malaysia: "马来西亚" }
};
const CUSTOMER_TYPE_LABEL = {
  en: { distributor: "PPE distributor", brand: "workwear brand", enduser: "end-user procurement team", generic: "protective workwear buyer" },
  de: { distributor: "Arbeitsschutz-Fachhändler", brand: "Workwear-Marke", enduser: "Einkaufsteam eines Endkunden", generic: "Einkäufer für Schutzbekleidung" },
  fr: { distributor: "distributeur EPI", brand: "marque de vêtements de travail", enduser: "service achats utilisateur final", generic: "acheteur de vêtements de protection" },
  es: { distributor: "distribuidor de EPP", brand: "marca de ropa laboral", enduser: "equipo de compras de usuario final", generic: "comprador de ropa de protección" },
  pt: { distributor: "distribuidor de EPIs", brand: "marca de vestuário de trabalho", enduser: "equipe de compras de usuário final", generic: "comprador de vestuário de proteção" },
  ru: { distributor: "дистрибьютор СИЗ", brand: "бренд спецодежды", enduser: "закупочная команда конечного заказчика", generic: "покупатель защитной спецодежды" },
  ar: { distributor: "موزع معدات سلامة", brand: "علامة ملابس عمل", enduser: "فريق مشتريات مستخدم نهائي", generic: "مشتري ملابس عمل وقائية" },
  zh: { distributor: "劳保分销商", brand: "品牌商", enduser: "终端采购", generic: "防护工装采购方" }
};

function classifyCustomerType(lead) {
  const biz = String(lead.business_type || "");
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

function localizedCountry(lead, lang) {
  const raw = String(lead.country || "").trim();
  if (!raw) return "";
  const map = COUNTRY_NAMES[lang] || {};
  return map[raw] || raw;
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
    brand: "I noticed {company} runs its own range including {products}{country}. For brands, smaller restocks and new-style launches often get slowed down by factory MOQs of 500–1,000 pieces.",
    enduser: "I understand {company} equips its teams with {products}{country}. For in-house procurement, consistent sizing, certified protection and dependable replenishment usually matter most.",
    generic: "I came across {company} while looking at {products} suppliers{country}. If you are reviewing factory options for your next restock, a flexible low-MOQ source may be worth comparing."
  },
  de: {
    distributor: "Mir ist aufgefallen, dass {company} {products}{country} vertreibt. Für Fachhändler ist es meist die Herausforderung, Kernartikel und Größen verfügbar zu halten, ohne zu viel Kapital in großen Bestellmengen zu binden.",
    brand: "Mir ist aufgefallen, dass {company} eine eigene Kollektion mit {products}{country} führt. Bei Marken bremsen hohe Fabrik-MOQs von 500–1.000 Stück oft kleinere Nachbestellungen und neue Styles aus.",
    enduser: "Ich habe gesehen, dass {company} seine Teams mit {products}{country} ausstattet. Für den eigenen Einkauf zählen meist gleichbleibende Größen, zertifizierter Schutz und verlässliche Nachlieferung.",
    generic: "Bei der Recherche zu Anbietern von {products}{country} bin ich auf {company} gestoßen. Falls Sie für die nächste Nachbestellung eine flexible Bezugsquelle direkt ab Werk vergleichen möchten, könnte sich ein Blick lohnen."
  },
  fr: {
    distributor: "J'ai remarqué que {company} distribue {products}{country}. Pour les distributeurs, le plus difficile est souvent de garder les modèles et tailles clés disponibles sans immobiliser trop de trésorerie en gros volumes.",
    brand: "J'ai remarqué que {company} développe sa propre gamme, dont {products}{country}. Pour les marques, les réassorts en petites quantités et les nouveaux modèles sont souvent freinés par des MOQ usine de 500 à 1 000 pièces.",
    enduser: "Je comprends que {company} équipe ses équipes en {products}{country}. Pour les achats internes, la régularité des tailles, la protection certifiée et un réassort fiable comptent généralement le plus.",
    generic: "Je suis tombé sur {company} en regardant les fournisseurs de {products}{country}. Si vous comparez des options d'usine pour votre prochain réassort, une source flexible en petites quantités peut valoir le coup d'œil."
  },
  es: {
    distributor: "Vi que {company} distribuye {products}{country}. Para los distribuidores, lo difícil suele ser mantener disponibles los modelos y tallas clave sin inmovilizar capital en pedidos grandes.",
    brand: "Vi que {company} tiene su propia línea, incluidos {products}{country}. Para las marcas, las reposiciones pequeñas y los lanzamientos nuevos suelen frenarse por MOQ de fábrica de 500–1.000 unidades.",
    enduser: "Entiendo que {company} equipa a sus equipos con {products}{country}. Para compras internas, lo que más suele importar es la consistencia de tallas, la protección certificada y una reposición confiable.",
    generic: "Encontré a {company} buscando proveedores de {products}{country}. Si está comparando opciones de fábrica para su próxima reposición, una fuente flexible con MOQ bajo puede valer la pena."
  },
  pt: {
    distributor: "Notei que a {company} distribui {products}{country}. Para distribuidores, o difícil costuma ser manter modelos e tamanhos-chave disponíveis sem prender capital em pedidos grandes.",
    brand: "Notei que a {company} tem linha própria, incluindo {products}{country}. Para marcas, reposições menores e novos modelos costumam travar em MOQs de fábrica de 500–1.000 peças.",
    enduser: "Entendo que a {company} equipa suas equipes com {products}{country}. Para compras internas, o que mais importa costuma ser consistência de tamanhos, proteção certificada e reposição confiável.",
    generic: "Encontrei a {company} pesquisando fornecedores de {products}{country}. Se estiver comparando opções de fábrica para a próxima reposição, uma fonte flexível com MOQ baixo pode valer a comparação."
  },
  ru: {
    distributor: "Заметил, что {company} поставляет {products}{country}. Для дистрибьюторов самое сложное — держать ключевые модели и размеры в наличии, не замораживая средства в крупных заказах.",
    brand: "Заметил, что у {company} собственная линейка, включая {products}{country}. У брендов небольшие дозаказы и запуск новых моделей часто тормозят фабричные MOQ от 500–1 000 штук.",
    enduser: "Понимаю, что {company} оснащает свои команды: {products}{country}. Для внутренних закупок обычно важнее всего стабильность размеров, сертифицированная защита и надёжные повторные поставки.",
    generic: "Нашёл {company}, изучая поставщиков: {products}{country}. Если вы сравниваете фабричные варианты для следующего заказа, гибкий источник с низким MOQ может стоить внимания."
  },
  ar: {
    distributor: "لاحظت أن {company} توزع {products}{country}. بالنسبة للموزعين، التحدي عادة هو إبقاء الموديلات والمقاسات الأساسية متوفرة دون تجميد رأس المال في طلبات كبيرة.",
    brand: "لاحظت أن لدى {company} خطها الخاص، بما فيه {products}{country}. بالنسبة للعلامات، غالباً ما تتباطأ إعادة الطلبات الصغيرة وإطلاق الموديلات الجديدة بسبب حد أدنى للمصنع بين 500 و1000 قطعة.",
    enduser: "أفهم أن {company} تجهز فرقها بـ{products}{country}. بالنسبة للمشتريات الداخلية، الأهم عادة هو ثبات المقاسات والحماية المعتمدة وإعادة توريد موثوقة.",
    generic: "وجدت {company} أثناء البحث عن موردي {products}{country}. إذا كنتم تقارنون خيارات المصانع لطلبكم القادم، فقد يستحق مصدر مرن بحد أدنى منخفض المقارنة."
  },
  zh: {
    distributor: "看到贵司{country}在分销{products}。对分销商来说，难的通常是核心款和尺码不断货，又不把资金压在大单库存里。",
    brand: "看到贵司{country}有自有品牌线，包括{products}。品牌商补小单、上新款时，常常被工厂 500–1000 件的起订量卡住。",
    enduser: "了解到贵司{country}为团队配备{products}。终端采购通常最看重尺码稳定、防护认证齐全、补货可靠。",
    generic: "在看{country}{products}供应商时看到贵司。如果您在为下一轮补货比选工厂，一个起订量灵活的源头工厂值得对比一下。"
  }
};

function personalizedIntro(lead, lang) {
  const type = classifyCustomerType(lead);
  const tpl = (INTRO_TEMPLATES[lang] || INTRO_TEMPLATES.en)[type];
  return tpl
    .replaceAll("{company}", String(lead.company || "").trim() || (lang === "zh" ? "贵司" : "your company"))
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
  return {
    company: String(lead.company || "").trim(),
    contact: String(lead.contact || "").trim(),
    contact_title: String(lead.contact_title || "").trim(),
    country: localizedCountry(lead, lang),
    customer_type: (CUSTOMER_TYPE_LABEL[lang] || CUSTOMER_TYPE_LABEL.en)[type],
    business_type: String(lead.business_type || "").trim(),
    products: localizedProducts(lead, lang),
    product_tags: String(lead.product_tags || "").trim(),
    website: websiteHost(lead),
    source: String(lead.muse_channel || lead.source || "").trim(),
    channel: String(lead.muse_channel || lead.source || "").trim(),
    notes: String(lead.notes || "").replace(/\s+/g, " ").trim().slice(0, 300),
    owner: String(lead.owner || "").trim(),
    email: String(lead.email || "").trim(),
    grade: String(lead.quality_grade || "").trim(),
    next_action: String(lead.next_action || "").trim(),
    greeting: greetingFor(lead, lang),
    personalized_intro: personalizedIntro(lead, lang),
    sender_name: String((settings && settings.sender_name) || "").trim()
  };
}

function fillTemplate(text, values) {
  const filled = String(text || "").replace(/\{([a-z_]+)\}/gi, (m, key) => {
    const v = values[String(key).toLowerCase()];
    return v == null ? "" : String(v);
  });
  return filled
    .split("\n")
    .map((line) => line.replace(/[ \t]{2,}/g, " ").replace(/\s+([,.;:，。；：])/g, "$1").trimEnd())
    .filter((line, i, arr) => line.trim() !== "" || (arr[i - 1] && arr[i - 1].trim() !== ""))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * 精炼深度开发信（告别冗长模板，控制在 60-90 词内，3 种场景一键切换）：
 * - intro: 首封破冰（按客户类型/市场直击 1 个核心痛点 + 低阻力提问）
 * - followup: 3 天跟进（超短 3 句，不重复自我介绍）
 * - sample: 样品与报价推进（适合高意向/已回复，直给 MOQ 100 + 打样）
 */
function buildLocalizedDraft(lead, lang, stage = "intro", settings = null) {
  const SIGNATURE = buildSignature(settings);
  const company = String(lead.company || "your company").trim();
  const greet = greetingFor(lead, lang);
  const ctx = angleContext(lead);

  // 中文对照（按场景动态对应）
  const zhMap = {
    intro: {
      subject: ctx.isPrivateLabel
        ? `给 ${company} 的贴牌补单方案：EN 20471 反光工装 100 件起订`
        : ctx.isTender
          ? `关于 ${company} 防护工装采购：EN ISO 20471 / EN 343 工厂直供`
          : `关于 ${company} 的反光/防护工装供应（MOQ 100 件）`,
      body: [
        `您好 ${lead.contact || company + " 团队"}：`,
        "",
        personalizedIntro(lead, "zh"),
        "",
        `WILD GEESE（2008 年建厂，BSCI + OEKO-TEX 100）专做 EN ISO 20471 反光服、EN 343 防水雨衣与 FR 阻燃工装，支持 100 件起订 OEM/ODM 贴牌，帮您降低库存压力。`,
        "",
        `方便发一份 2026 热销款 FOB 报价表给您比一下成本吗？`,
        "",
        SIGNATURE
      ].join("\n")
    },
    followup: {
      subject: `跟进：${company} 反光/防护工装 2026 FOB 报价表`,
      body: [
        `您好 ${lead.contact || company + " 团队"}：`,
        "",
        `简单跟进一下前几天的邮件——怕被淹没在收件箱里。`,
        "",
        `我们刚更新了 2026 欧标反光马甲、EN 343 透气雨衣和阻燃工装的出厂价（100 件起订，可贴贵司 Logo）。如果您近期有补货或比价计划，回复「目录」我直接发您一份精简 PDF，不打扰您太多时间。`,
        "",
        SIGNATURE
      ].join("\n")
    },
    sample: {
      subject: `${company} 防护工装样品与定制打样确认`,
      body: [
        `您好 ${lead.contact || company + " 团队"}：`,
        "",
        `针对贵司的${localizedProducts(lead, "zh")}，如果您想先看实物做工与反光条亮度，我们可以直接安排 1–2 款主力样衣（EN ISO 20471 反光夹克/马甲或 EN 343 防水雨衣）寄给贵司实测。`,
        "",
        `支持按贵司尺码表和 Logo 打样，大货 MOQ 100 件起，附完整检测报告。您目前最关注哪几个款式？`,
        "",
        SIGNATURE
      ].join("\n")
    }
  };

  const zh = zhMap[stage] || zhMap.intro;
  if (lang === "zh") {
    return { lang: "zh", stage, subject: zh.subject, body: zh.body, zhSubject: zh.subject, zhBody: zh.body };
  }

  // 德语（精炼商务风格，直接切痛点）
  if (lang === "de") {
    if (stage === "followup") {
      return {
        lang: "de", stage,
        subject: `Kurze Rückfrage: EN ISO 20471 Warnschutz-FOB-Liste für ${company}`,
        body: [
          greet, "",
          "ich wollte meine letzte E-Mail kurz nach oben holen, falls sie untergegangen ist.",
          "",
          "Unsere aktualisierte 2026er FOB-Preisliste für EN ISO 20471 Warnschutz- und EN 343 Regenbekleidung (BSCI-Werk, ab MOQ 100 Stück, Eigenmarke möglich) liegt bereit. Ein kurzes „Ja“ genügt und ich sende sie Ihnen unverbindlich zu.",
          "", "Viele Grüße", SIGNATURE
        ].join("\n"),
        zhSubject: zh.subject, zhBody: zh.body
      };
    }
    if (stage === "sample") {
      return {
        lang: "de", stage,
        subject: `Musterprüfung EN ISO 20471 / EN 343 für ${company}`,
        body: [
          greet, "",
          `bezüglich ${localizedProducts(lead, "de")} für ${company}: damit Sie Verarbeitung, Reflexstreifen und Stoffe direkt prüfen können, senden wir Ihnen gerne 1–2 Referenzmuster (Warnschutzjacke EN ISO 20471 oder Regenbekleidung EN 343) samt Prüfberichten zu.`,
          "",
          "Individuelles Branding & Größenspiegel sind ab MOQ 100 Stück möglich. Welche Artikel stehen bei Ihnen als Nächstes an?",
          "", "Beste Grüße", SIGNATURE
        ].join("\n"),
        zhSubject: zh.subject, zhBody: zh.body
      };
    }
    return {
      lang: "de", stage: "intro",
      subject: `Warnschutz EN ISO 20471 ab 100 Stück – Direktlieferant für ${company}`,
      body: [
        greet, "",
        personalizedIntro(lead, "de"),
        "",
        "WILD GEESE (BSCI-geprüft, OEKO-TEX 100, seit 2008) fertigt zertifizierte EN ISO 20471 Warnschutz-, EN 343 Regen- und FR-Schutzbekleidung bereits ab MOQ 100 Stück.",
        "",
        "Darf ich Ihnen unsere kompakte 2026er FOB-Preisliste zum unverbindlichen Vergleich senden?",
        "", "Beste Grüße", SIGNATURE
      ].join("\n"),
      zhSubject: zh.subject, zhBody: zh.body
    };
  }

  // 法语
  if (lang === "fr") {
    if (stage === "followup") {
      return {
        lang: "fr", stage,
        subject: `Suivi rapide : tarif usine EN ISO 20471 pour ${company}`,
        body: [
          greet, "",
          "Je me permets une courte relance au cas où mon précédent message se serait perdu.",
          "",
          "Notre tarif FOB 2026 (haute visibilité EN ISO 20471 & pluie EN 343, usine BSCI, dès 100 pièces en marque propre) est prêt. Répondez simplement « Oui » si vous souhaitez le recevoir.",
          "", "Cordialement,", SIGNATURE
        ].join("\n"),
        zhSubject: zh.subject, zhBody: zh.body
      };
    }
    if (stage === "sample") {
      return {
        lang: "fr", stage,
        subject: `Échantillons EN ISO 20471 / EN 343 pour ${company}`,
        body: [
          greet, "",
          `Concernant ${localizedProducts(lead, "fr")} pour ${company} : pour évaluer directement nos tissus et bandes réfléchissantes, nous pouvons expédier 1 à 2 échantillons avec certificats EN ISO 20471 / EN 343.`,
          "",
          "Personnalisation logo et marque propre dès 100 pièces. Quels modèles recherchez-vous en priorité ?",
          "", "Cordialement,", SIGNATURE
        ].join("\n"),
        zhSubject: zh.subject, zhBody: zh.body
      };
    }
    return {
      lang: "fr", stage: "intro",
      subject: `Haute visibilité EN ISO 20471 dès 100 pièces – ${company}`,
      body: [
        greet, "",
        personalizedIntro(lead, "fr"),
        "",
        "WILD GEESE (usine auditée BSCI & OEKO-TEX 100 depuis 2008) produit des vêtements EN ISO 20471, EN 343 et FR en OEM/ODM dès 100 pièces seulement — idéal pour tester de nouveaux modèles sans surstock.",
        "",
        "Puis-je vous envoyer notre grille FOB 2026 pour comparaison ?",
        "", "Cordialement,", SIGNATURE
      ].join("\n"),
      zhSubject: zh.subject, zhBody: zh.body
    };
  }

  // 西语
  if (lang === "es") {
    if (stage === "followup") {
      return {
        lang: "es", stage,
        subject: `Seguimiento breve: lista FOB 2026 de alta visibilidad para ${company}`,
        body: [
          greet, "",
          "Solo paso a retomar mi correo anterior por si quedó enterrado.",
          "",
          "Tengo lista nuestra tarifa FOB 2026 de ropa alta visibilidad (EN ISO 20471 / ANSI 107) y lluvia EN 343 desde 100 unidades con su marca. ¿Se la comparto?",
          "", "Saludos,", SIGNATURE
        ].join("\n"),
        zhSubject: zh.subject, zhBody: zh.body
      };
    }
    if (stage === "sample") {
      return {
        lang: "es", stage,
        subject: `Muestras de ropa laboral certificada para ${company}`,
        body: [
          greet, "",
          `Sobre ${localizedProducts(lead, "es")} para ${company}: podemos enviar 1 o 2 muestras físicas (chaleco/chaqueta reflectante EN 20471 o impermeable EN 343) con certificados para que valide la calidad directamente.`,
          "",
          "OEM/marca propia desde 100 uds. ¿Qué modelos le interesan primero?",
          "", "Saludos,", SIGNATURE
        ].join("\n"),
        zhSubject: zh.subject, zhBody: zh.body
      };
    }
    return {
      lang: "es", stage: "intro",
      subject: `Ropa alta visibilidad directo de fábrica (MOQ 100) – ${company}`,
      body: [
        greet, "",
        personalizedIntro(lead, "es"),
        "",
        "WILD GEESE (fábrica BSCI & OEKO-TEX 100 desde 2008) produce alta visibilidad EN 20471, impermeables EN 343 y ropa FR desde solo 100 unidades.",
        "",
        "¿Le envío nuestra lista FOB 2026 para comparar costos?",
        "", "Saludos cordiales,", SIGNATURE
      ].join("\n"),
      zhSubject: zh.subject, zhBody: zh.body
    };
  }

  // 葡语
  if (lang === "pt") {
    return {
      lang: "pt", stage,
      subject: stage === "followup"
        ? `Retomando: tabela FOB 2026 de EPIs para ${company}`
        : `Uniformes refletivos direto da fábrica (MOQ 100) – ${company}`,
      body: [
        greet, "",
        stage === "followup"
          ? "Passando rapidamente para retomar meu e-mail anterior. Nossa tabela FOB 2026 (EN ISO 20471, EN 343, marca própria a partir de 100 peças) está pronta — posso enviar?"
          : `${personalizedIntro(lead, "pt")}\n\nA WILD GEESE (fábrica BSCI & OEKO-TEX 100 desde 2008) produz vestuário refletivo EN 20471, impermeável EN 343 e FR com MOQ a partir de 100 peças para reduzir estoque parado.\n\nPosso enviar nossa tabela FOB 2026 para comparação?`,
        "", "Atenciosamente,", SIGNATURE
      ].join("\n"),
      zhSubject: zh.subject, zhBody: zh.body
    };
  }

  // 俄语
  if (lang === "ru") {
    return {
      lang: "ru", stage,
      subject: stage === "followup"
        ? `Повторно: прайс FOB 2026 на спецодежду для ${company}`
        : `Сигнальная спецодежда EN 20471 напрямую с фабрики (от 100 шт.) – ${company}`,
      body: [
        greet, "",
        stage === "followup"
          ? "Коротко напоминаю о прошлом письме. Актуальный прайс FOB 2026 на сигнальную (EN 20471) и влагозащитную (EN 343) спецодежду от 100 шт. готов — направить вам?"
          : `${personalizedIntro(lead, "ru")}\n\nФабрика WILD GEESE (BSCI, OEKO-TEX 100, с 2008 г.) отшивает сигнальную одежду EN 20471, влагозащиту EN 343 и огнестойкую спецодежду под вашим брендом от 100 штук.\n\nПрислать краткий прайс-лист FOB 2026 для сравнения?`,
        "", "С уважением,", SIGNATURE
      ].join("\n"),
      zhSubject: zh.subject, zhBody: zh.body
    };
  }

  // 阿语
  if (lang === "ar") {
    return {
      lang: "ar", stage,
      subject: stage === "followup"
        ? `متابعة سريعة: قائمة أسعار المصنع 2026 لـ ${company}`
        : `ملابس عمل عاكسة EN 20471 مباشرة من المصنع (الحد الأدنى 100 قطعة) – ${company}`,
      body: [
        greet, "",
        stage === "followup"
          ? "متابعة سريعة لرسالتي السابقة: قائمة أسعار المصنع FOB 2026 للملابس العاكسة والوقائية (بداية من 100 قطعة مع شعاركم) جاهزة. هل أرسلها لكم؟"
          : `${personalizedIntro(lead, "ar")}\n\nفي مصنع WILD GEESE (معتمد BSCI و OEKO-TEX 100 منذ 2008)، ننتج ملابس عاكسة EN 20471 ومضادة للحريق والمطر بحد أدنى مرن يبدأ من 100 قطعة فقط مع تخصيص الشعار.\n\nهل أرسل لكم قائمة أسعار FOB 2026 للمقارنة؟`,
        "", "مع التحية،", SIGNATURE
      ].join("\n"),
      zhSubject: zh.subject, zhBody: zh.body
    };
  }

  // 英语（默认：精炼、切痛点、高回复率）
  if (stage === "followup") {
    return {
      lang: "en", stage,
      subject: `Quick follow-up: 2026 FOB price list for ${company}`,
      body: [
        greet, "",
        "Just floating this back to the top in case it got buried.",
        "",
        "Our 2026 FOB sheet for EN ISO 20471 / ANSI 107 hi-vis gear and EN 343 breathable rainwear (BSCI factory, MOQ 100 pcs, custom branding) is ready. Reply \"yes\" and I'll send the 1-page PDF right over.",
        "", "Best,", SIGNATURE
      ].join("\n"),
      zhSubject: zh.subject, zhBody: zh.body
    };
  }
  if (stage === "sample") {
    return {
      lang: "en", stage,
      subject: `Workwear sample check for ${company} (MOQ 100 pcs)`,
      body: [
        greet, "",
        `For ${localizedProducts(lead, "en")} at ${company} — if you'd like to check stitching, fabric weight, and reflective tape brightness firsthand, we can ship 1–2 reference samples (EN ISO 20471 hi-vis or EN 343 rainwear) along with test reports.`,
        "",
        "Custom logo & private-label runs start at just 100 pcs. Which style is most relevant for your next restock?",
        "", "Best regards,", SIGNATURE
      ].join("\n"),
      zhSubject: zh.subject, zhBody: zh.body
    };
  }

  const hook = personalizedIntro(lead, "en");

  return {
    lang: "en", stage: "intro",
    subject: `Hi-Vis & Protective Workwear (MOQ 100 pcs) for ${company}`,
    body: [
      greet, "",
      hook, "",
      "At WILD GEESE (BSCI & OEKO-TEX 100 factory since 2008), we manufacture certified EN ISO 20471 / ANSI 107 hi-vis, EN 343 rainwear, and FR apparel starting at just 100 pcs with full custom branding.",
      "",
      "Would you like our 2026 FOB price sheet to compare landed cost?",
      "", "Best regards,", SIGNATURE
    ].join("\n"),
    zhSubject: zh.subject, zhBody: zh.body
  };
}

export async function onRequestGet(context) {
  const { request, env } = context;
  const url = new URL(request.url);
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
    return jsonResponse({ ok: false, error: "send_failed", message: "发送失败：" + String(e && e.message || e) }, 502);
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
      draft = { ...draft, subject: tpl.subject ? fillTemplate(tpl.subject, values) : draft.subject, body: tpl.body ? fillTemplate(tpl.body, values) : draft.body, customTemplate: true };
    }
    return jsonResponse({ ok: true, draft, to: lead.email || "", fromEmail: "sales@mail.wildgeeseworkwear.com" });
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
       language = ?, email_count = email_count + 1, last_emailed_at = datetime('now'),
       next_follow_at = ?, updated_at = datetime('now') WHERE id = ?`
    ).bind(lang, nextFollow, leadId).run();
    return jsonResponse({ ok: true, mode: "manual_logged", nextFollow, followDays });
  }

  if (action === "send") {
    // 后台直接发送：用管理员一次性配好的公司发件邮箱由服务端发出，
    // 员工不用再去 Gmail 配别名。成功后才记台账并更新线索状态，失败不改状态。
    const toEmail = String(body.to || lead.email || "").trim().toLowerCase();
    const subject = String(body.subject || "").trim().slice(0, 200);
    const emailBody = String(body.body || "").trim().slice(0, 8000);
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
    // 打开/点击追踪：先记台账拿 token 再发（对方秒开也不会丢记录），发送失败删台账不改状态。
    // 只对后台直发生效；Gmail 手动发的没有像素，追踪不到。
    let logId = null;
    try {
      await ensureTrackingSchema(env);
      const trackToken = newTrackToken();
      const ins = await env.DB.prepare(
        `INSERT INTO crm_email_logs (lead_id, to_email, from_email, language, subject, body, status, operator, stage, track_token)
         VALUES (?, ?, ?, ?, ?, ?, 'sending', ?, ?, ?)`
      ).bind(leadId, toEmail, fromAddr, lang, subject, emailBody, operator, stage, trackToken).run();
      logId = ins && ins.meta && ins.meta.last_row_id;
      const origin = new URL(request.url).origin;
      const html = buildTrackedHtml(emailBody, { origin, token: trackToken });
      await sendViaSmtp(env, { fromEmail: fromAddr, fromName, to: toEmail, subject, body: emailBody, html });
    } catch (e) {
      if (logId) { try { await env.DB.prepare(`DELETE FROM crm_email_logs WHERE id = ?`).bind(logId).run(); } catch {} }
      return jsonResponse({ ok: false, error: "send_failed", message: String(e && e.message || e) }, 502);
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
