// 开发信 8 种语言正文文案（DRAFT_COPY / INTRO_COPY）与开头、观察句
// （从 leads-outreach.js 原样搬出，逻辑未改；文件长度规则见仓库根目录 AGENTS.md）
import { leadProductKeys, personalizedIntro } from "./locale.js";
import { safeName } from "./text.js";
import { warmGreetingKind, warmGreeting, climateKind, localDateParts, CLIMATE_CARE } from "./greetings.js";

/**
 * 开发信文案（随和温暖版）：温暖问候（时区/星期/节日）+ 个性化开场（客户类型/产品/国家）
 * + 江苏源头工厂 OEM/ODM 介绍 + 官网产品大类与定制/认证要求 + 免费样品 CTA。
 * 不提价格表、不提标准编号。
 */
export const DRAFT_COPY = {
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
export function shortProduct(lead, lang) {
  const keys = leadProductKeys(lead);
  const key = ["fr", "hivis", "rain", "workwear"].find((k) => keys.includes(k)) || "workwear";
  return (SHORT_PRODUCT[lang] || SHORT_PRODUCT.en)[key];
}
export function firstNameOf(lead, lang) {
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
export function openingLine(lead, lang) {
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
export function observationLine(lead, lang) {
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
export const INTRO_COPY = {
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
