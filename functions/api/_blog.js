// T-008 / T-015: Blog article page renderer, HTML sanitizer, and card builder (8 languages)
import { isAuthorizedRequest } from "./_auth.js";

const DOMAIN = "https://wildgeeseworkwear.com";

export const SUPPORTED_LANGS = ["en", "zh", "es", "fr", "de", "pt", "ru", "ar"];
export const SUPPORTED_LANG_SET = new Set(SUPPORTED_LANGS);

export const LANG_META = {
  en: {
    code: "en",
    htmlLang: "en",
    ogLocale: "en_US",
    dir: "ltr",
    fileSuffix: "",
    templatePath: "/BlogSingle.html",
    blogListHref: "/Blog",
    contactHref: "/Contact#quote-form",
    defaultTag: "Buying Guide",
    listDefaultTag: "Buying Guide",
    readMore: "Read article",
    ctaHeading: "Need certified hi-vis or protective workwear for your crews?",
    ctaBody: "Send us your roles and sites, and we will recommend the right specification and quote within 24 hours.",
    ctaBtn: "Get a Quote",
    faqHeading: "Frequently asked questions"
  },
  zh: {
    code: "zh",
    htmlLang: "zh-CN",
    ogLocale: "zh_CN",
    dir: "ltr",
    fileSuffix: "-zh",
    templatePath: "/BlogSingle-zh.html",
    blogListHref: "/Blog-zh",
    contactHref: "/Contact-zh#quote-form",
    defaultTag: "技术指南",
    listDefaultTag: "采购指南",
    readMore: "阅读全文",
    ctaHeading: "需要为团队采购合规高可视或防护工装？",
    ctaBody: "告诉我们岗位和作业场地，我们会推荐合适的等级，并在 24 小时内报价。",
    ctaBtn: "获取报价",
    faqHeading: "常见问题"
  },
  es: {
    code: "es",
    htmlLang: "es",
    ogLocale: "es_ES",
    dir: "ltr",
    fileSuffix: "-es",
    templatePath: "/BlogSingle-es.html",
    blogListHref: "/Blog-es",
    contactHref: "/Contact-es#quote-form",
    defaultTag: "Guía de Compra",
    listDefaultTag: "Guía de Compra",
    readMore: "Leer artículo",
    ctaHeading: "¿Necesita ropa de alta visibilidad o protección certificada para sus equipos?",
    ctaBody: "Envíenos los puestos y emplazamientos y le recomendaremos la especificación adecuada y cotizaremos en 24 horas.",
    ctaBtn: "Solicitar Cotización",
    faqHeading: "Preguntas frecuentes"
  },
  fr: {
    code: "fr",
    htmlLang: "fr",
    ogLocale: "fr_FR",
    dir: "ltr",
    fileSuffix: "-fr",
    templatePath: "/BlogSingle-fr.html",
    blogListHref: "/Blog-fr",
    contactHref: "/Contact-fr#quote-form",
    defaultTag: "Guide d'achat",
    listDefaultTag: "Guide d'achat",
    readMore: "Lire l'article",
    ctaHeading: "Besoin de vêtements haute visibilité ou de protection certifiés pour vos équipes ?",
    ctaBody: "Indiquez-nous vos postes et sites : nous vous recommanderons la bonne spécification avec un devis sous 24 heures.",
    ctaBtn: "Demander un devis",
    faqHeading: "Questions fréquentes"
  },
  de: {
    code: "de",
    htmlLang: "de",
    ogLocale: "de_DE",
    dir: "ltr",
    fileSuffix: "-de",
    templatePath: "/BlogSingle-de.html",
    blogListHref: "/Blog-de",
    contactHref: "/Contact-de#quote-form",
    defaultTag: "Einkaufsratgeber",
    listDefaultTag: "Einkaufsratgeber",
    readMore: "Artikel lesen",
    ctaHeading: "Sie benötigen zertifizierte Warnschutz- oder Schutzkleidung für Ihre Teams?",
    ctaBody: "Nennen Sie uns Tätigkeiten und Einsatzorte – wir empfehlen die passende Spezifikation und erstellen innerhalb von 24 Stunden ein Angebot.",
    ctaBtn: "Angebot anfordern",
    faqHeading: "Häufig gestellte Fragen"
  },
  pt: {
    code: "pt",
    htmlLang: "pt-BR",
    ogLocale: "pt_BR",
    dir: "ltr",
    fileSuffix: "-pt",
    templatePath: "/BlogSingle-pt.html",
    blogListHref: "/Blog-pt",
    contactHref: "/Contact-pt#quote-form",
    defaultTag: "Guia de Compra",
    listDefaultTag: "Guia de Compra",
    readMore: "Ler artigo",
    ctaHeading: "Precisa de roupas de alta visibilidade ou proteção certificadas para suas equipes?",
    ctaBody: "Envie suas funções e locais de trabalho e recomendaremos a especificação certa e o orçamento em até 24 horas.",
    ctaBtn: "Solicitar Orçamento",
    faqHeading: "Perguntas frequentes"
  },
  ru: {
    code: "ru",
    htmlLang: "ru",
    ogLocale: "ru_RU",
    dir: "ltr",
    fileSuffix: "-ru",
    templatePath: "/BlogSingle-ru.html",
    blogListHref: "/Blog-ru",
    contactHref: "/Contact-ru#quote-form",
    defaultTag: "Руководство по выбору",
    listDefaultTag: "Руководство по выбору",
    readMore: "Читать статью",
    ctaHeading: "Нужна сертифицированная сигнальная или защитная спецодежда для ваших бригад?",
    ctaBody: "Сообщите нам должности сотрудников и условия объектов — мы подберём нужную спецификацию и подготовим расчёт за 24 часа.",
    ctaBtn: "Запросить расчёт",
    faqHeading: "Часто задаваемые вопросы"
  },
  ar: {
    code: "ar",
    htmlLang: "ar",
    ogLocale: "ar_AR",
    dir: "rtl",
    fileSuffix: "-ar",
    templatePath: "/BlogSingle-ar.html",
    blogListHref: "/Blog-ar",
    contactHref: "/Contact-ar#quote-form",
    defaultTag: "دليل الشراء",
    listDefaultTag: "دليل الشراء",
    readMore: "اقرأ المقال",
    ctaHeading: "هل تحتاج ملابس عالية الوضوح أو واقية معتمدة لفرق عملك؟",
    ctaBody: "أرسل لنا طبيعة الأدوار والمواقع، وسنوصي بالمواصفة المناسبة ونزودك بعرض سعر خلال 24 ساعة.",
    ctaBtn: "اطلب عرض سعر",
    faqHeading: "الأسئلة الشائعة"
  }
};

export function normalizeLang(lang, fallback = "en") {
  const s = typeof lang === "string" ? lang.trim().toLowerCase() : "";
  return SUPPORTED_LANG_SET.has(s) ? s : fallback;
}

export function articlePath(slug, lang) {
  const code = normalizeLang(lang, "en");
  const encoded = encodeURIComponent(slug);
  return code === "en" ? `/blog/${encoded}` : `/${code}/blog/${encoded}`;
}

export function articleUrl(slug, lang) {
  return `${DOMAIN}${articlePath(slug, lang)}`;
}

export function escHtml(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const ALLOWED_TAGS = new Set([
  "p", "br", "hr",
  "h2", "h3", "h4", "h5", "h6",
  "strong", "b", "em", "i", "u", "s", "small", "sub", "sup", "mark", "code", "pre", "bdi",
  "blockquote",
  "ul", "ol", "li",
  "table", "thead", "tbody", "tfoot", "tr", "th", "td",
  "div", "span", "figure", "figcaption",
  "a", "img"
]);

// Article bodies sometimes jump a level (an <h4> box title right after an <h2>). Search engines and screen
// readers read headings as an outline, so each heading is moved to one level below the nearest shallower
// heading before it. A moved heading keeps the look of its original level through class wg-hN
// (web/public/assets: every hN rule has a matching wg-hN copy). 2026-12-07, user: "你来修".
export function relevelHeadings(html) {
  const stack = []; // [originalLevel, newLevel], page H1 is level 1
  const open = [];
  return String(html || "").replace(/<(\/?)h([1-6])\b([^>]*)>/gi, (full, close, lv, attrs) => {
    if (close) {
      const n = open.pop();
      return n ? `</h${n}>` : full;
    }
    const orig = Number(lv);
    while (stack.length && stack[stack.length - 1][0] >= orig) stack.pop();
    const n = Math.min(6, stack.length ? stack[stack.length - 1][1] + 1 : 2);
    stack.push([orig, n]);
    open.push(n);
    if (n === orig) return full;
    const extra = `wg-h${orig}`;
    const withClass = /\sclass="/i.test(attrs)
      ? attrs.replace(/\sclass="([^"]*)"/i, (m, c) => ` class="${extra} ${c}"`)
      : ` class="${extra}"${attrs}`;
    return `<h${n}${withClass}>`;
  });
}

export function sanitizeBodyHtml(html) {
  if (!html) return "";
  let s = String(html);

  // 1. Strip dangerous container blocks completely
  s = s.replace(/<(script|style|iframe|object|embed|applet|form|input|button|textarea|select|meta|link|base)\b[^>]*>[\s\S]*?<\/\1>/gi, "");
  s = s.replace(/<(script|style|iframe|object|embed|applet|form|input|button|textarea|select|meta|link|base)\b[^>]*\/?>/gi, "");

  // 2. Sanitize every remaining tag and its attributes
  s = s.replace(/<\/?([a-zA-Z0-9-]+)([^>]*)>/g, (full, rawTag, rawAttrs) => {
    const tag = rawTag.toLowerCase();
    // Convert h1 inside body to h2 so the article page keeps a unique H1
    const outTag = tag === "h1" ? "h2" : tag;
    if (!ALLOWED_TAGS.has(outTag)) {
      return "";
    }
    if (full.startsWith("</")) {
      return `</${outTag}>`;
    }

    const cleanAttrs = [];
    const attrRegex = /([a-zA-Z0-9_-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
    let m;
    while ((m = attrRegex.exec(rawAttrs)) !== null) {
      const attrName = m[1].toLowerCase();
      const attrVal = (m[2] ?? m[3] ?? m[4] ?? "").trim();

      // Drop all event handlers (onclick, onerror, etc.)
      if (attrName.startsWith("on")) continue;

      if (outTag === "a" && (attrName === "href" || attrName === "title" || attrName === "target" || attrName === "rel")) {
        if (attrName === "href") {
          if (/^(javascript|data|vbscript):/i.test(attrVal)) continue;
          cleanAttrs.push(`href="${escHtml(attrVal)}"`);
        } else if (attrName === "target" && attrVal === "_blank") {
          cleanAttrs.push(`target="_blank" rel="noopener"`);
        } else if (attrName === "title") {
          cleanAttrs.push(`title="${escHtml(attrVal)}"`);
        }
      } else if (outTag === "img" && ["src", "alt", "title", "width", "height", "loading", "decoding", "srcset", "sizes"].includes(attrName)) {
        if (attrName === "src") {
          if (/^(javascript|vbscript):/i.test(attrVal)) continue;
          cleanAttrs.push(`src="${escHtml(attrVal)}"`);
        } else {
          cleanAttrs.push(`${attrName}="${escHtml(attrVal)}"`);
        }
      } else if (["class", "colspan", "rowspan"].includes(attrName)) {
        cleanAttrs.push(`${attrName}="${escHtml(attrVal)}"`);
      } else if (attrName === "dir") {
        const dirVal = attrVal.toLowerCase();
        if (dirVal === "ltr" || dirVal === "rtl" || dirVal === "auto") {
          cleanAttrs.push(`dir="${dirVal}"`);
        }
      } else if (attrName === "style") {
        // Reject styles with expression(), url(), or javascript:
        if (!/expression|url\s*\(|javascript:/i.test(attrVal)) {
          cleanAttrs.push(`style="${escHtml(attrVal)}"`);
        }
      }
    }

    if (outTag === "img" && !cleanAttrs.some(a => a.startsWith("class="))) {
      cleanAttrs.push(`class="img-fluid rounded-3 my-3"`);
    }
    if (outTag === "img" && !cleanAttrs.some(a => a.startsWith("loading="))) {
      cleanAttrs.push(`loading="lazy" decoding="async"`);
    }

    const attrStr = cleanAttrs.length ? " " + cleanAttrs.join(" ") : "";
    return `<${outTag}${attrStr}>`;
  });

  return s;
}

// --- FAQPage structured data (2026-11-24, extended for 8 languages in T-015) ---
const NAMED_ENTITIES = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", le: "≤", ge: "≥", sup2: "²", sup3: "³",
  middot: "·", deg: "°", times: "×", ndash: "–", mdash: "—", hellip: "…", plusmn: "±", micro: "µ",
  lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", reg: "®", trade: "™", copy: "©", rarr: "→",
  aacute: "á", Aacute: "Á", eacute: "é", Eacute: "É", iacute: "í", Iacute: "Í", oacute: "ó", Oacute: "Ó",
  uacute: "ú", Uacute: "Ú", ntilde: "ñ", Ntilde: "Ñ", auml: "ä", Auml: "Ä", ouml: "ö", Ouml: "Ö",
  uuml: "ü", Uuml: "Ü", szlig: "ß", ccedil: "ç", Ccedil: "Ç", agrave: "à", Agrave: "À",
  egrave: "è", Egrave: "È", ecirc: "ê", Ecirc: "Ê", atilde: "ã", Atilde: "Ã", otilde: "õ", Otilde: "Õ",
  iquest: "¿", iexcl: "¡", laquo: "«", raquo: "»", euro: "€", pound: "£"
};
function decodeEntities(s) {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z0-9]+);/gi, (m, name) => (name in NAMED_ENTITIES ? NAMED_ENTITIES[name] : m));
}
function htmlToText(html) {
  return decodeEntities(String(html || "").replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim();
}

const FAQ_HEADING_RE = /^(?:Frequently asked questions|FAQs?\b|常见问题|Preguntas frecuentes|Questions fr[ée]quentes|H[äa]ufig gestellte Fragen|Perguntas frequentes|Часто задаваемые вопросы|الأسئلة الشائعة)/i;

export function extractFaq(bodyHtml) {
  const html = String(bodyHtml || "");
  const h2Re = /<h2[^>]*>([\s\S]*?)<\/h2>/gi;
  let headMatch = null;
  let m;
  while ((m = h2Re.exec(html))) {
    if (FAQ_HEADING_RE.test(htmlToText(m[1]))) {
      headMatch = m;
      break;
    }
  }
  if (!headMatch) return null;

  const rest = html.slice(headMatch.index + headMatch[0].length);
  const next = rest.search(/<h2[\s>]/i);
  const section = next === -1 ? rest : rest.slice(0, next);

  const items = [];
  const qRe = /<h([34])[^>]*>([\s\S]*?)<\/h\1>([\s\S]*?)(?=<h[34][\s>]|$)/gi;
  while ((m = qRe.exec(section))) {
    const question = htmlToText(m[2]).replace(/^(?:Q\s*)?\d+[.、)]\s*/i, "");
    const answers = [...m[3].matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)].map((a) => htmlToText(a[1])).filter(Boolean);
    if (question && answers.length) items.push({ question, answer: answers.join(" ") });
  }
  if (!items.length) return null;
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    "mainEntity": items.map((it) => ({
      "@type": "Question",
      "name": it.question,
      "acceptedAnswer": { "@type": "Answer", "text": it.answer }
    }))
  };
}

function RewriteRootLinks(html) {
  // Rewrite relative ./assets/, ./favicon.ico, and top-level page links across all 8 language suffixes to root-relative paths.
  return html
    .replace(/(href|src|poster)="\.\/assets\//g, '$1="/assets/')
    .replace(/href="\.\/favicon\.ico"/g, 'href="/favicon.ico"')
    .replace(/url\(\.\/assets\//g, 'url(/assets/')
    .replace(/\.\/assets\/([0-9a-zA-Z_-]+(?:-\d+)?\.(?:webp|jpg))/g, '/assets/$1')
    .replace(/href="([a-zA-Z0-9_-]+)\.html((?:\?[^"]*)?(?:#[^"]*)?)"/g, (m, name, rest) => `href="${name === "index" ? "/" : "/" + name}${rest}"`);
}

export async function renderBlogArticlePage(context, slug, rawLang) {
  const { request, env } = context;
  const lang = normalizeLang(rawLang, "");
  if (!lang) {
    return return404Page(context);
  }

  const meta = LANG_META[lang];
  const url = new URL(request.url);
  const isPreview = url.searchParams.get("preview") === "1";

  const post = await env.DB.prepare("SELECT * FROM posts WHERE slug = ? AND lang = ?").bind(slug, lang).first();
  if (!post) {
    return return404Page(context);
  }

  if (post.status !== "published") {
    if (!isPreview) {
      return return404Page(context);
    }
    const auth = await isAuthorizedRequest(request, env);
    if (!auth.ok) {
      return return404Page(context);
    }
  }

  // Check available language versions for this slug
  const { results: siblings } = await env.DB.prepare(
    "SELECT lang, status FROM posts WHERE slug = ?"
  ).bind(slug).all();

  const siblingByLang = new Map();
  const availableLangs = new Set([lang]);
  for (const r of (siblings || [])) {
    const code = normalizeLang(r.lang, "");
    if (!code) continue;
    siblingByLang.set(code, r);
    if (r.status === "published" || isPreview) {
      availableLangs.add(code);
    }
  }

  const canonicalUrl = articleUrl(slug, lang);

  const tplRes = await env.ASSETS.fetch(new URL(meta.templatePath, request.url));
  let tpl = await tplRes.text();
  tpl = RewriteRootLinks(tpl);

  const coverUrl = post.cover_key
    ? (post.cover_key.startsWith("http") || post.cover_key.startsWith("/") ? post.cover_key : `/media/${post.cover_key}`)
    : "/assets/9fe845c903e39230c48c52f8b512ab11.webp";
  const ogImageUrl = coverUrl.startsWith("http") ? coverUrl : `${DOMAIN}${coverUrl}`;
  const coverAlt = post.cover_alt || post.title;
  const desc = post.description || post.excerpt || post.title;
  const pubDate = (post.published_at || post.updated_at || new Date().toISOString()).slice(0, 10);

  // Build hreflang links for all available language versions of this slug
  const hreflangs = [];
  for (const code of SUPPORTED_LANGS) {
    if (availableLangs.has(code)) {
      hreflangs.push(`<link rel="alternate" hreflang="${LANG_META[code].htmlLang}" href="${articleUrl(slug, code)}">`);
    }
  }
  const xDefaultLang = availableLangs.has("en")
    ? "en"
    : (SUPPORTED_LANGS.find(c => availableLangs.has(c)) || lang);
  hreflangs.push(`<link rel="alternate" hreflang="x-default" href="${articleUrl(slug, xDefaultLang)}">`);

  // Build JSON-LD BlogPosting
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    "headline": post.title,
    "description": desc,
    "image": ogImageUrl,
    "url": canonicalUrl,
    "datePublished": post.published_at || post.updated_at,
    "dateModified": post.updated_at || post.published_at,
    "inLanguage": meta.htmlLang,
    "author": {
      "@type": "Organization",
      "name": "WILD GEESE",
      "url": DOMAIN + "/"
    },
    "publisher": {
      "@type": "Organization",
      "name": "Suqian Saidebao Technology Co., Ltd.",
      "legalName": "Suqian Saidebao Technology Co., Ltd.",
      "url": DOMAIN + "/",
      "logo": {
        "@type": "ImageObject",
        "url": `${DOMAIN}/assets/91a27ee6521faa7a1c7323c762ca4601.svg`
      }
    }
  };

  let faqLd = null;
  try {
    faqLd = extractFaq(sanitizeBodyHtml(post.body_html));
  } catch {
    faqLd = null; // never break the article page because of FAQ parsing
  }

  const seoBlock = [
    "<!-- SEO:start -->",
    `<link rel="canonical" href="${canonicalUrl}">`,
    ...hreflangs,
    `<link rel="icon" href="/favicon.ico" sizes="48x48">`,
    `<link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">`,
    `<link rel="icon" href="/assets/favicon-32.png" type="image/png" sizes="32x32">`,
    `<link rel="apple-touch-icon" href="/assets/apple-touch-icon.png">`,
    `<meta name="theme-color" content="#073A61">`,
    `<meta name="description" content="${escHtml(desc)}">`,
    `<meta name="robots" content="${post.status === "published" && !isPreview ? "index, follow" : "noindex, nofollow"}">`,
    `<meta property="og:site_name" content="WILD GEESE">`,
    `<meta property="og:type" content="article">`,
    `<meta property="og:locale" content="${meta.ogLocale}">`,
    `<meta property="og:url" content="${canonicalUrl}">`,
    `<meta property="og:title" content="${escHtml(post.title)}">`,
    `<meta property="og:description" content="${escHtml(desc)}">`,
    `<meta property="og:image" content="${escHtml(ogImageUrl)}">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    `<script type="application/ld+json">${JSON.stringify(jsonLd).replace(/<\//g, "<\\/")}</script>`,
    ...(faqLd ? [`<script type="application/ld+json">${JSON.stringify(faqLd).replace(/</g, "\\u003c")}</script>`] : []),
    "<!-- SEO:end -->"
  ].join("\n");

  // Replace <title> and <!-- SEO:start -->...<!-- SEO:end -->
  tpl = tpl.replace(/<title>[\s\S]*?<\/title>/, `<title>${escHtml(post.title)} | WILD GEESE</title>`);
  tpl = tpl.replace(/<!-- SEO:start -->[\s\S]*?<!-- SEO:end -->/, seoBlock);

  // Update language switcher links strictly inside <!-- LANG:start -->...<!-- LANG:end -->
  tpl = tpl.replace(/<!-- LANG:start[\s\S]*?<!-- LANG:end -->/, (langBlock) => {
    let out = langBlock;
    for (const code of SUPPORTED_LANGS) {
      const m = LANG_META[code];
      let targetHref;
      if (availableLangs.has(code)) {
        const sib = siblingByLang.get(code);
        const needsPreview = isPreview && (!sib || sib.status !== "published");
        targetHref = articlePath(slug, code) + (needsPreview ? "?preview=1" : "");
      } else {
        targetHref = m.blogListHref;
      }
      const re = new RegExp(`href="\\/?BlogSingle${m.fileSuffix}(?:\\.html)?"`, "g");
      out = out.replace(re, `href="${targetHref}"`);
    }
    return out;
  });

  // Build tags list and category subtitle
  const tagList = (post.tags || "")
    .split(",")
    .map(t => t.trim())
    .filter(Boolean);
  const firstTag = tagList[0] || meta.defaultTag;
  const subtitle = `${escHtml(firstTag)} · ${escHtml(pubDate)}`;

  // Article bodies written before 2026-12-05 link /Project.html etc.: serve the clean URL (no 308 hop).
  const cleanBody = relevelHeadings(sanitizeBodyHtml(post.body_html))
    .replace(/href="\/([A-Za-z0-9_-]+)\.html((?:\?[^"]*)?(?:#[^"]*)?)"/g, (m, name, rest) => `href="${name === "index" ? "/" : "/" + name}${rest}"`);
  const ctaBlock = `<div class="bg-primary text-white rounded-4 p-4 p-md-5 mt-5 d-md-flex align-items-center justify-content-between">
         <div class="mb-3 mb-md-0"><h2 class="wg-h4 text-white mb-1">${escHtml(meta.ctaHeading)}</h2><p class="mb-0 text-white" style="opacity:.9;">${escHtml(meta.ctaBody)}</p></div>
         <a href="${meta.contactHref}" class="btn btn-light fw-semibold" style="white-space:nowrap;">${escHtml(meta.ctaBtn)}</a>
       </div>`;

  const blogListHref = meta.blogListHref;
  const tagsHtml = tagList.length
    ? `<div class="post-bottom-link d-md-flex justify-content-between my-5">
         <div class="block-tag">
           <ul class="list-unstyled text-decoration-underline d-flex flex-wrap">
             ${tagList.map(t => `<li class="me-3"><a href="${blogListHref}">${escHtml(t)}</a></li>`).join("")}
           </ul>
         </div>
       </div>`
    : "";

  const articleHtml = `<article class="post-item">
            <div class="wg-h6 text-primary">${subtitle}</div>
            <h1 class="blog-title mb-4">${escHtml(post.title)}</h1>
            <div class="hero-image">
              <img src="${escHtml(coverUrl)}" alt="${escHtml(coverAlt)}" class="img-fluid" style="aspect-ratio:16/9;object-fit:cover;width:100%;" width="1200" height="675">
            </div>
            <div class="post-content py-5">
              <div class="post-description">
                ${cleanBody}
                ${ctaBlock}
                ${tagsHtml}
              </div>
            </div>
          </article>`;

  tpl = tpl.replace(/<article class="post-item">[\s\S]*?<\/article>/, articleHtml);

  return new Response(tpl, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "public, max-age=0, must-revalidate"
    }
  });
}

async function return404Page(context) {
  try {
    const res404 = await context.env.ASSETS.fetch(new URL("/404.html", context.request.url));
    const html = await res404.text();
    return new Response(html, {
      status: 404,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store"
      }
    });
  } catch {
    return new Response("404 Not Found", { status: 404 });
  }
}

export function buildBlogListCards(posts, pageLang) {
  const uiLang = normalizeLang(pageLang, "en");
  const uiMeta = LANG_META[uiLang];
  const readMore = uiMeta.readMore;
  return (posts || []).map(p => {
    const postLang = normalizeLang(p.lang, uiLang);
    const href = articlePath(p.slug, postLang);
    const fullImgSrc = p.cover_key
      ? (p.cover_key.startsWith("http") || p.cover_key.startsWith("/") ? p.cover_key : `/media/${p.cover_key}`)
      : "./assets/9fe845c903e39230c48c52f8b512ab11.webp";
    const thumbSrc = p.cover_key && !p.cover_key.startsWith("http") && !p.cover_key.startsWith("/") && !p.cover_key.includes("-800.")
      ? `/media/${p.cover_key.replace(/(\.[a-z0-9]+)$/i, "-800$1")}`
      : fullImgSrc;
    const firstTag = (p.tags || "").split(",")[0]?.trim() || uiMeta.listDefaultTag;
    const alt = p.cover_alt || p.title;
    const excerpt = p.excerpt || p.description || "";
    return `              <div class="col-md-4 mb-5" data-dynamic-post="${escHtml(p.slug)}">
                <a href="${href}"><img src="${escHtml(thumbSrc)}" alt="${escHtml(alt)}" class="img-fluid" style="aspect-ratio: 4/3; object-fit: cover; width: 100%;" width="800" height="600" loading="lazy" decoding="async" onerror="if(this.dataset.fb)return;this.dataset.fb=1;this.src='${escHtml(fullImgSrc)}'"></a>
                <div class="wg-h6 text-primary mt-3">${escHtml(firstTag)}</div>
                <h3><a href="${href}">${escHtml(p.title)}</a></h3>
                <p>${escHtml(excerpt)}</p>
                <a href="${href}" class="text-decoration-underline fw-semibold" style="font-size:14px;">${escHtml(readMore)}</a>
              </div>`;
  }).join("\n");
}

export function buildHomeCards(posts, pageLang) {
  const uiLang = normalizeLang(pageLang, "en");
  const uiMeta = LANG_META[uiLang];
  const topPosts = (posts || []).slice(0, 4);
  const cards = topPosts.map(p => {
    const postLang = normalizeLang(p.lang, uiLang);
    const href = articlePath(p.slug, postLang);
    const fullImgSrc = p.cover_key
      ? (p.cover_key.startsWith("http") || p.cover_key.startsWith("/") ? p.cover_key : `/media/${p.cover_key}`)
      : "./assets/9fe845c903e39230c48c52f8b512ab11.webp";
    const thumbSrc = p.cover_key && !p.cover_key.startsWith("http") && !p.cover_key.startsWith("/") && !p.cover_key.includes("-800.")
      ? `/media/${p.cover_key.replace(/(\.[a-z0-9]+)$/i, "-800$1")}`
      : fullImgSrc;
    const firstTag = (p.tags || "").split(",")[0]?.trim() || uiMeta.listDefaultTag;
    const alt = p.cover_alt || p.title;
    return `        <div class="col-md-3 mb-4" data-dynamic-post="${escHtml(p.slug)}">
          <a href="${href}"><img src="${escHtml(thumbSrc)}" alt="${escHtml(alt)}" class="img-fluid" style="aspect-ratio: 4/3; object-fit: cover; width: 100%;" width="800" height="600" loading="lazy" decoding="async" onerror="if(this.dataset.fb)return;this.dataset.fb=1;this.src='${escHtml(fullImgSrc)}'"></a>
          <div class="wg-h6 text-primary mt-3">${escHtml(firstTag)}</div>
          <h3 style="font-size:22px;"><a href="${href}">${escHtml(p.title)}</a></h3>
        </div>`;
  });

  // Hide excess static cards on homepage so total stays 4 (col-md-3 in one row)
  const n = topPosts.length;
  let hideCss = "";
  if (n > 0) {
    const selectors = [];
    for (let i = 5; i <= 4 + n; i++) {
      selectors.push(`#blogs .row > .col-md-3:nth-of-type(${i})`);
    }
    hideCss = `\n<style>${selectors.join(", ")} { display: none !important; }</style>`;
  }

  return cards.join("\n") + hideCss;
}

// Blog list pagination (2026-12-02 user: two rows per page, the rest on the next page).
export const BLOG_PAGE_SIZE = 8;
export const PAGER_LABELS = {
  en: { prev: "Previous", next: "Next", page: (n) => `Page ${n}`, nav: "Blog pages" },
  zh: { prev: "上一页", next: "下一页", page: (n) => `第 ${n} 页`, nav: "博客分页" },
  es: { prev: "Anterior", next: "Siguiente", page: (n) => `Página ${n}`, nav: "Páginas del blog" },
  fr: { prev: "Précédent", next: "Suivant", page: (n) => `Page ${n}`, nav: "Pages du blog" },
  de: { prev: "Zurück", next: "Weiter", page: (n) => `Seite ${n}`, nav: "Blogseiten" },
  pt: { prev: "Anterior", next: "Próxima", page: (n) => `Página ${n}`, nav: "Páginas do blog" },
  ru: { prev: "Назад", next: "Далее", page: (n) => `Страница ${n}`, nav: "Страницы блога" },
  ar: { prev: "السابق", next: "التالي", page: (n) => `الصفحة ${n}`, nav: "صفحات المدونة" }
};

export function blogPageHref(basePath, n) {
  return n <= 1 ? basePath : `${basePath}?page=${n}`;
}

export function buildBlogPager(basePath, page, totalPages, pageLang) {
  if (totalPages <= 1) return "";
  const L = PAGER_LABELS[normalizeLang(pageLang, "en")] || PAGER_LABELS.en;
  const items = [];
  if (page > 1) items.push(`<a class="wg-pager-step" rel="prev" href="${blogPageHref(basePath, page - 1)}">${escHtml(L.prev)}</a>`);
  for (let n = 1; n <= totalPages; n++) {
    items.push(n === page
      ? `<span class="wg-pager-num is-current" aria-current="page" aria-label="${escHtml(L.page(n))}">${n}</span>`
      : `<a class="wg-pager-num" href="${blogPageHref(basePath, n)}" aria-label="${escHtml(L.page(n))}">${n}</a>`);
  }
  if (page < totalPages) items.push(`<a class="wg-pager-step" rel="next" href="${blogPageHref(basePath, page + 1)}">${escHtml(L.next)}</a>`);
  return `<nav class="wg-pager" aria-label="${escHtml(L.nav)}">${items.join("")}</nav>`;
}

// --- Related posts on category pages (2026-12-06) ---
// Category page -> the pages a post may link to for it to count as related (the category itself + its products).
// Keep in sync with web/src/data/products.ts (PRODUCTS[].category).
export const CATEGORY_LINK_TARGETS = {
  "hi-vis-vests": ["hi-vis-vests", "classic-hi-vis-safety-vest", "hi-vis-surveyor-vest", "two-tone-hi-vis-vest", "hi-vis-breakaway-vest", "hi-vis-adjustable-vest", "hi-vis-value-vest"],
  "hi-vis-sweatshirts-hoodies": ["hi-vis-sweatshirts-hoodies", "two-tone-hi-vis-hoodie", "hi-vis-crew-neck-sweatshirt", "hi-vis-quarter-zip-fleece"],
  "hi-vis-jackets": ["hi-vis-jackets", "hi-vis-bomber-jacket", "hi-vis-insulated-jacket"],
  "hi-vis-rainwear": ["hi-vis-rainwear", "hi-vis-rain-jacket", "hi-vis-rain-suit"],
  "hi-vis-work-suits": ["hi-vis-work-suits", "hi-vis-work-suit"],
  "hi-vis-polo-t-shirts": ["hi-vis-polo-t-shirts", "hi-vis-polo-shirt", "hi-vis-t-shirt"],
  "casual-workwear": ["casual-workwear", "camo-raglan-work-tee", "hi-vis-plaid-work-shirt", "denim-reflective-work-shirt", "khaki-twill-work-shirt", "canvas-work-jacket", "hooded-canvas-work-jacket", "canvas-chore-coat"],
};

const LANG_SUFFIX_RE = /-(zh|es|fr|de|pt|ru|ar)$/;

// "/hi-vis-rainwear-es" or "/hi-vis-rainwear-es.html" -> { category: "hi-vis-rainwear", lang: "es" }; null for other paths.
export function categoryPageTarget(pathname) {
  const m = /^\/([A-Za-z0-9-]+?)(?:\.html)?$/.exec(pathname || "");
  if (!m) return null;
  let base = m[1];
  let lang = "en";
  const lm = LANG_SUFFIX_RE.exec(base);
  if (lm) {
    lang = lm[1];
    base = base.slice(0, -lm[0].length);
  }
  if (CATEGORY_LINK_TARGETS[base]) return { category: base, lang };
  // Product detail page (2026-12-07): posts linking to this product first, then to its category or siblings.
  for (const [category, targets] of Object.entries(CATEGORY_LINK_TARGETS)) {
    if (targets.indexOf(base) > 0) return { category, product: base, lang };
  }
  return null;
}

function escRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Newest-first posts whose body links to the category page or one of its products in the same language.
// With product set (product detail page), posts linking to that product come first.
export function pickRelatedPosts(posts, category, lang, limit = 3, product = null) {
  const targets = CATEGORY_LINK_TARGETS[category] || [];
  if (!targets.length) return [];
  const sfx = lang === "en" ? "" : `-${lang}`;
  const linkRe = (names) => new RegExp(
    `href=["'](?:https?://(?:www\\.)?wildgeeseworkwear\\.com)?/?(?:${names.map(escRe).join("|")})${escRe(sfx)}(?:\\.html)?(?:[#?][^"']*)?["']`,
    "i"
  );
  const all = posts || [];
  const re = linkRe(targets);
  if (!product) return all.filter(p => re.test(p.body_html || "")).slice(0, limit);
  const own = linkRe([product]);
  const first = all.filter(p => own.test(p.body_html || ""));
  const rest = all.filter(p => !first.includes(p) && re.test(p.body_html || ""));
  return first.concat(rest).slice(0, limit);
}

