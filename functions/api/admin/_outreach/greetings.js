// 开发信应景问候：时区、节日窗口、气候关怀
// （从 leads-outreach.js 原样搬出，逻辑未改；文件长度规则见仓库根目录 AGENTS.md）
import { ZH_COUNTRY_TO_EN } from "./locale.js";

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
export const CLIMATE_CARE = {
  en: { cold: "Do wrap up warm and take care not to catch a chill.", hot: "Do take care in the heat — stay cool and drink plenty of water.", rainy: "With the rainy season around, do take care when you're out and about.", mild: "Hope you're enjoying the milder weather." },
  de: { cold: "Ziehen Sie sich warm an und passen Sie auf, sich nicht zu erkälten.", hot: "Passen Sie bei der Hitze gut auf sich auf – bleiben Sie kühl und trinken Sie genug Wasser.", rainy: "In der Regenzeit passen Sie bitte unterwegs gut auf sich auf.", mild: "Ich hoffe, Sie genießen das mildere Wetter." },
  fr: { cold: "Couvrez-vous bien et faites attention à ne pas prendre froid.", hot: "Faites attention à la chaleur — restez au frais et buvez beaucoup d'eau.", rainy: "Avec la saison des pluies, soyez prudent lors de vos déplacements.", mild: "J'espère que vous profitez du temps plus doux." },
  es: { cold: "Abríguese bien y cuide de no resfriarse.", hot: "Cuídese con el calor: manténgase fresco y beba mucha agua.", rainy: "Con la temporada de lluvias, tenga cuidado en sus desplazamientos.", mild: "Espero que esté disfrutando del clima más templado." },
  pt: { cold: "Agasalhe-se bem e cuide para não pegar um resfriado.", hot: "Cuide-se com o calor: mantenha-se fresco e beba bastante água.", rainy: "Com a estação chuvosa, tenha cuidado nos deslocamentos.", mild: "Espero que esteja aproveitando o clima mais ameno." },
  ru: { cold: "Одевайтесь теплее и берегитесь простуды.", hot: "Берегите себя в жару — держитесь в прохладе и пейте больше воды.", rainy: "В сезон дождей будьте осторожны в поездках.", mild: "Надеюсь, вы наслаждаетесь более мягкой погодой." },
  ar: { cold: "احرصوا على ارتداء ملابس دافئة وتجنبوا نزلات البرد.", hot: "انتبهوا لأنفسكم في الحر، وحافظوا على الانتعاش واشربوا الكثير من الماء.", rainy: "مع موسم الأمطار، انتبهوا لأنفسكم أثناء التنقل.", mild: "أتمنى أن تستمتعوا بالأجواء المعتدلة." },
  zh: { cold: "天气转凉，记得添衣，别受凉。", hot: "天气炎热，注意防暑、多喝水。", rainy: "雨季出行注意安全。", mild: "希望您那边气候温和、一切舒适。" }
};
export function climateKind(lead, month) {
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

export function localDateParts(lead, lang, now) {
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

export function warmGreetingKind(lead, lang, now = new Date()) {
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

export function warmGreeting(lead, lang, now = new Date()) {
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
