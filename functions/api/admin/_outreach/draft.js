// 开发信结尾 CTA 轮换与整封草稿组装
// （从 leads-outreach.js 原样搬出，逻辑未改；文件长度规则见仓库根目录 AGENTS.md）
import { INTRO_COPY, DRAFT_COPY } from "./copy.js";
import { buildSignature, safeName, YOUR_COMPANY, greetingFor, guardForeignDraft } from "./text.js";
import { warmGreeting } from "./greetings.js";
import { localizedProducts, placeholderValues, fillTemplate } from "./locale.js";

// ---- 结尾 CTA 四种说法轮换（2026-12-10 用户确认四种都可用）----
// 按线索稳定哈希取模：同一客户预览/发送/中文对照永远同一版，不同客户分散四版，
// 避免每封结尾一模一样。首封与跟进共用同一版号，样品场景不变。
function ctaVariantIndex(lead) {
  const key = String((lead && (lead.id != null ? lead.id : "")) || (lead && lead.email) || (lead && lead.company) || "wildgeese");
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0) % 4;
}
export function quoteCtaFor(lead, lang) {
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
export function follow2For(lead, lang) {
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
export function rotateCtaInBody(body, lead, lang, stage) {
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

export function buildLocalizedDraft(lead, lang, stage = "intro", settings = null) {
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

export function allDefaultTemplates() {
  const out = {};
  for (const lang of Object.keys(DRAFT_COPY)) {
    for (const stage of ["intro", "followup", "sample"]) out[stage + "_" + lang] = buildDefaultTemplate(lang, stage);
  }
  return out;
}
