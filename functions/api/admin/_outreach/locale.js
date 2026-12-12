// 开发信本地化：产品名、国家名、客户类型、首段介绍模板与占位符填充
// （从 leads-outreach.js 原样搬出，逻辑未改；文件长度规则见仓库根目录 AGENTS.md）
import { hasCJK, safeName, YOUR_COMPANY, localizedTitle, safeDescriptive, greetingFor, stripCJK, buildSignature } from "./text.js";
import { firstNameOf, shortProduct, openingLine, observationLine, INTRO_COPY } from "./copy.js";
import { quoteCtaFor, follow2For } from "./draft.js";
import { warmGreeting } from "./greetings.js";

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

export function leadProductKeys(lead) {
  const raw = `${lead.business_type || ""} ${lead.product_tags || ""} ${lead.notes || ""}`.toLowerCase();
  const keys = [];
  if (/20471|hi-?vis|high[\s-]?vis|warnschutz|reflective|反光/.test(raw)) keys.push("hivis");
  if (/343|rain|waterproof|regen|雨衣|防水/.test(raw)) keys.push("rain");
  if (/\bfr\b|flame|fire[\s-]?retardant|阻燃|1149|13034/.test(raw)) keys.push("fr");
  return keys.length ? keys.slice(0, 3) : ["workwear"];
}

export function localizedProducts(lead, lang) {
  const names = PRODUCT_NAMES[lang] || PRODUCT_NAMES.en;
  const list = leadProductKeys(lead).map((k) => names[k]);
  if (list.length === 1) return list[0];
  const join = JOIN_WORD[lang] || " and ";
  return list.slice(0, -1).join(lang === "zh" ? "、" : ", ") + join + list[list.length - 1];
}

export const ZH_COUNTRY_TO_EN = { 德国: "Germany", 法国: "France", 西班牙: "Spain", 意大利: "Italy", 荷兰: "Netherlands", 奥地利: "Austria", 瑞士: "Switzerland", 波兰: "Poland", 比利时: "Belgium", 瑞典: "Sweden", 英国: "United Kingdom", 美国: "United States", 加拿大: "Canada", 澳大利亚: "Australia", 阿联酋: "UAE", 卡塔尔: "Qatar", 沙特: "Saudi Arabia", 沙特阿拉伯: "Saudi Arabia", 菲律宾: "Philippines", 新加坡: "Singapore", 马来西亚: "Malaysia", 印度尼西亚: "Indonesia", 泰国: "Thailand", 越南: "Vietnam", 日本: "Japan", 韩国: "South Korea", 俄罗斯: "Russia", 葡萄牙: "Portugal", 墨西哥: "Mexico", 巴西: "Brazil", 阿曼: "Oman", 科威特: "Kuwait", 中国: "China", 巴林: "Bahrain", 约旦: "Jordan", 埃及: "Egypt", 巴基斯坦: "Pakistan", 孟加拉: "Bangladesh", 孟加拉国: "Bangladesh", 土耳其: "Turkey", 印度: "India", 新西兰: "New Zealand", 伊拉克: "Iraq", 黎巴嫩: "Lebanon", 以色列: "Israel", 南非: "South Africa", 阿根廷: "Argentina", 智利: "Chile", 希腊: "Greece", 丹麦: "Denmark", 挪威: "Norway", 芬兰: "Finland", 爱尔兰: "Ireland", 捷克: "Czech Republic", 匈牙利: "Hungary", 罗马尼亚: "Romania", 乌克兰: "Ukraine", 台湾: "Taiwan", 香港: "Hong Kong" };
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

export function personalizedIntro(lead, lang) {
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

export function placeholderValues(lead, lang, settings) {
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

export function fillTemplate(text, values) {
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
