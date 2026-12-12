// 线索字段的常量、校验与规范化（渠道、规模、海关、分库状态、语言推断等）
// （从 leads.js 原样搬出，逻辑未改；文件长度规则见仓库根目录 AGENTS.md）
import { SCORE_RULES } from "../../_scoring_rules.js";
import { CRM_USERS } from "../../_auth.js";

export const SR = SCORE_RULES;

export const VALID_STATUS = new Set(["new", "emailed", "replied", "qualified", "won", "bounced", "archived"]);
export const VALID_LANG = new Set(["en", "de", "fr", "es", "pt", "ru", "ar", "zh"]);
export const VALID_OWNERS = new Set(CRM_USERS.map((u) => u.name));
const VALID_CHANNELS = new Set(["google", "expo", "maps", "tender", "customs", "linkedin", "inquiry", "subscriber", "migration", "manual", ""]);

export const FREE_MAIL_RE = /@(gmail|yahoo|hotmail|outlook|live|qq|163|126|icloud|aol|protonmail|mail|gmx|web)\./i;
export const PROCUREMENT_PREFIX_RE = /^(purchasing|procurement|buyer|buying|einkauf|sourcing|supply|supplychain|product|merchandising|orders|order|import|ek|achats|compras)@/i;
// 泛/部门邮箱：含客服、投资者关系、展厅等部门口径与 sales 变体（sales03@、sales.johor@、salesmanager@），
// 这类邮箱够不着决策人，不能按个人直达计分（2026-12-10 搜客检查：ir@/cs@/feedback@ 等被误判直达）
export const GENERIC_PREFIX_RE = /^(info|sales\d*|sales[._-][a-z]+|salesmanager|contact|kontakt|office|admin|service|hello|support|marketing|enquiries|enquiry|inquiry|mail|general|team|export|vertrieb|verkauf|bonjour|hola|ciao|post|reception|hr|jobs|billing|accounts|cs|ir|pr|feedback|customerservice|customer[-_]?service|showroom|connect|corporate|communications|franchising|b2b|customers|customercare|customer[-_]?care|helpdesk|hotline|webmaster|noreply|no-reply)@/i;

const DECISION_TITLE_RE = /(ceo|owner|founder|co-founder|president|director|managing director|\bmd\b|geschäftsführer|geschaeftsfuehrer|inhaber|prokurist|partner|\bvp\b|head of|purchasing|procurement|buyer|einkauf|einkaufsleiter|sourcing|supply chain|product manager|category manager|merchandising|import manager|general manager|gm|采购|老板|总经理|总监|负责人)/i;
const CORE_PRODUCT_RE = /(20471|ansi\s*107|hi-?vis|high[\s-]?vis|warnschutz|en\s*343|rainwear|waterproof|fr\s|flame|fire[\s-]?retardant|1149|13034|workwear|ppe|arbeitsschutz|schutzbekleidung|safety|protective|epi|epp|反光|雨衣|阻燃|防静电|防化|劳保|工装|防护)/i;
export const PRIVATE_LABEL_RE = /(private[\s-]?label|own[\s-]?brand|eigenmarke|oem|odm|manufacturer|brand owner|自有品牌|贴牌|定制品牌)/i;
const B2B_CHANNEL_RE = /(distributor|importer|wholesaler|wholesale|tender|procurement|supplier|fachhandel|großhandel|grosshandel|händler|haendler|b2b|经销|进口|批发|中标|招标|贸易商)/i;
export const HIGH_VALUE_MARKET_RE = /germany|deutschland|france|uk|united kingdom|usa|united states|canada|australia|new zealand|netherlands|switzerland|austria|sweden|norway|denmark|finland|belgium|spain|italy|poland|qatar|uae|emirates|saudi|singapore|kuwait|oman|japan|德|法|英|美|澳|欧|瑞士|奥地利|荷兰|北欧|卡塔尔|沙特|阿联酋|新加坡/i;

export function normalizeChannel(val, source) {
  const s = String(val || "").trim().toLowerCase();
  if (VALID_CHANNELS.has(s) && s) return s;
  if (/google.*map|maps|地图/.test(s)) return "maps";
  if (/expo|exhibition|fair|a\+a|nsc|intersec|展会/.test(s)) return "expo";
  if (/tender|gov|world.?bank|招标|中标/.test(s)) return "tender";
  if (/customs|import|企业库|海关/.test(s)) return "customs";
  if (/linkedin|决策人/.test(s)) return "linkedin";
  // 搜客实际产出过 web_search / web_search_2026-12-10 / distributor 等值，
  // 以前归一成空、渠道统计整批丢失（2026-12-10 检查：290 家中 17 家渠道为空）
  if (/google|web[_\s-]?search|online[_\s-]?search|搜客|网络搜索|官网搜索/.test(s)) return "google";
  if (/distributor|dealer|经销商名录|分销商名录/.test(s)) return "google";
  if (source === "website_inquiry") return "inquiry";
  if (source === "subscriber") return "subscriber";
  if (source === "goodjob_migration") return "migration";
  return "";
}

// 客户规模：large=大（员工250+或营收€5000万+或海关进口高频）/ medium=中（50–250人）/ small=小（<50人）/ unknown=未知
export function normalizeCompanySize(val) {
  const s = String(val || "").trim().toLowerCase();
  if (["large", "big", "大", "大客户"].includes(s)) return "large";
  if (["medium", "mid", "中", "中客户", "中等"].includes(s)) return "medium";
  if (["small", "小", "小客户"].includes(s)) return "small";
  return "unknown";
}
// 海关核查状态：found=已查有记录 / none=已查无记录 / not_public=该国企业级不公开 / unchecked=未查
export function normalizeCustomsStatus(val, count) {
  const s = String(val || "").trim().toLowerCase();
  if (["found", "has_records", "有记录", "已查有记录"].includes(s)) return "found";
  if (["none", "no_records", "无记录", "已查无记录"].includes(s)) return "none";
  if (["not_public", "notpublic", "unavailable", "不公开", "该国不公开"].includes(s)) return "not_public";
  if (Number(count) > 0) return "found";
  if (Number(count) === 0) return "none";
  return "unchecked";
}
// 近12个月海关进口记录数：-1=未查，0=已查无/不公开，>0=有记录
export function normalizeCustomsCount(val, status) {
  if (val === undefined || val === null || String(val).trim() === "") {
    return ["none", "not_public"].includes(String(status || "").trim().toLowerCase()) ? 0 : -1;
  }
  const n = Math.round(Number(val));
  if (!Number.isFinite(n)) return -1;
  return Math.max(-1, Math.min(100000, n));
}

// 线索分库：scraped=抓取库（存量遗留，2026-12-10 起新导入不再进）/ key=关键线索库 / sent=已发信库
// 入库规则（用户 2026-12-10 定）：搜客/手动导入只入关键库——价值分 <80 直接丢弃不保留，
// 已回复/高意向/已成交/官网询盘转入等真实客户不受此限；抓取库只剩存量与手动移回的，待清理。
// 自动规则（页面同步说明，用户 2026-12-10 定）：未发信且价值分 ≥80 分自动流入关键线索库
// （价值占100%、取消综合分，突破分只记录展示不算分；取消动态分，静态满分100即价值分；
//  不再设信息完整度门槛）；已发信（email_count>0）且未回复/非高意向/未成交的自动转
// 已发信库，不再占用关键线索名额；已回复/高意向/已成交回关键线索库（真实客户优先）；
// 其余进抓取库。手动升/移回只对未发信线索有效，与发信状态冲突时以发信状态为准
// （已发未回复手动升关键/移抓取都会被重算回已发信库；价值 ≥80 手动移回后刷新再升入；
// 手动升入的打 lead_library_manual 标记，价值分重算时不降级，但发信后仍转已发信库）。
export const KEY_VALUE_SCORE_THRESHOLD = SCORE_RULES.keyThreshold; // 唯一来源见 _scoring_rules.js
export const KEY_STATUSES = new Set(["replied", "qualified", "won"]);
export function normalizeLeadLibrary(val, status) {
  const s = String(val || "").trim().toLowerCase();
  if (["key", "critical", "关键", "关键线索库"].includes(s)) return "key";
  if (["sent", "emailed_library", "已发信", "已发信库", "已发"].includes(s)) return "sent";
  if (["scraped", "scrape", "抓取", "抓取库"].includes(s)) return "scraped";
  if (KEY_STATUSES.has(String(status || ""))) return "key";
  return String(status || "") === "emailed" ? "sent" : "scraped";
}
// 是否已发过信：以 email_count>0 为准，status/last_emailed_at 作存量兜底证据
export function hasSentEmail(row) {
  return Number(row.email_count || 0) > 0
    || String(row.status || "") === "emailed"
    || Boolean(String(row.last_emailed_at || "").trim());
}
// 渠道判定：distributor=确定渠道分销 / suspected=疑似渠道 / brand=品牌商 /
export function normalizeChannelVerdict(val) {
  const s = String(val || "").trim().toLowerCase();
  if (["distributor", "confirmed_distributor", "channel", "确定渠道分销", "渠道分销", "分销商", "经销商"].includes(s)) return "distributor";
  if (["suspected", "suspected_channel", "疑似渠道", "疑似"].includes(s)) return "suspected";
  if (["brand", "brand_owner", "品牌商", "自有品牌"].includes(s)) return "brand";
  if (["end_user", "enduser", "terminal", "终端采购", "终端"].includes(s)) return "end_user";
  if (["rental_service", "textil_service", "workwear_rental", "工装租赁服务商", "工装租赁", "租赁服务商", "洗涤租赁"].includes(s)) return "rental_service";
  if (["purchasing_alliance", "buying_group", "einkaufsverbund", "采购联盟", "采购合作社", "联盟采购"].includes(s)) return "purchasing_alliance";
  if (["importer_wholesaler", "importer", "wholesaler", "进口批发商", "进口商", "批发商"].includes(s)) return "importer_wholesaler";
  if (["ecommerce_retailer", "e_commerce", "online_retailer", "电商零售商", "电商", "在线零售商", "网店卖家"].includes(s)) return "ecommerce_retailer";
  if (["chain_private_label", "retail_chain", "连锁零售自有品牌", "连锁零售", "零售自有品牌"].includes(s)) return "chain_private_label";
  if (["competitor", "manufacturer", "oem_factory", "同行制造商", "同行", "代工厂", "制造商"].includes(s)) return "competitor";
  return "unknown";
}
export function normalizeChannelConfidence(val) {
  const s = String(val || "").trim().toLowerCase();
  if (["high", "高"].includes(s)) return "high";
  if (["medium", "mid", "中"].includes(s)) return "medium";
  if (["low", "低"].includes(s)) return "low";
  return "";
}
export const CHANNEL_VERDICT_LABEL = { distributor: "确定渠道分销", suspected: "疑似渠道", brand: "品牌商", end_user: "终端采购", rental_service: "工装租赁服务商", purchasing_alliance: "采购联盟", importer_wholesaler: "进口批发商", ecommerce_retailer: "电商零售商", chain_private_label: "连锁零售自有品牌", competitor: "同行制造商", unknown: "未判定" };
export function normalizeKeyPersonStatus(val, name) {
  const s = String(val || "").trim().toLowerCase();
  if (["found", "已找到", "找到"].includes(s)) return "found";
  if (["not_found", "notfound", "未找到", "没找到"].includes(s)) return "not_found";
  if (String(name || "").trim()) return "found";
  return "unchecked";
}
// 关键信息完整度：关键线索库重点看这张清单，缺什么一目了然
export function leadCompleteness(row) {
  const has = (v) => Boolean(String(v || "").trim());
  const customsChecked = ["found", "none", "not_public"].includes(String(row.customs_status || ""));
  // 海关核查与海关明细分开计：已查无/不公开只算「核查」完成，
  // 来源国/供应商/货量没有实际值就仍是缺失，不能凑满 100%
  const checks = [
    ["决策人姓名", has(row.key_person_name) || has(row.contact)],
    ["决策人职位", has(row.key_person_title) || has(row.contact_title)],
    ["法人/负责人", has(row.legal_representative)],
    ["关键负责人核查", normalizeKeyPersonStatus(row.key_person_status, row.key_person_name) !== "unchecked"],
    ["邮箱", has(row.email)],
    ["电话/WhatsApp", has(row.phone) || has(row.whatsapp) || has(row.key_person_phone)],
    ["官网", has(row.website)],
    ["国家/业务类型", has(row.country) && has(row.business_type)],
    ["渠道判定", normalizeChannelVerdict(row.channel_verdict) !== "unknown"],
    ["客户规模", normalizeCompanySize(row.company_size) !== "unknown"],
    ["海关核查", customsChecked],
    ["海关主要来源国", has(row.customs_origin_countries)],
    ["海关主要供应商", has(row.customs_main_suppliers)],
    ["海关货量/金额", has(row.customs_volume)],
    ["上游供应商", has(row.upstream_partners)],
    ["下游客户/渠道", has(row.downstream_customers)]
  ];
  const done = checks.filter(([, ok]) => ok).length;
  return {
    percent: Math.round(done / checks.length * 100),
    done, total: checks.length,
    missing: checks.filter(([, ok]) => !ok).map(([label]) => label)
  };
}
export function inferTags(row) {
  const explicit = String(row.product_tags || "").trim();
  if (explicit) return explicit;
  const raw = `${row.business_type || ""} ${row.notes || ""}`.toLowerCase();
  const tags = [];
  if (/20471|hi-?vis|high[\s-]?vis|warnschutz|反光/.test(raw)) tags.push("反光服");
  if (/343|rain|waterproof|regen|雨衣|防水/.test(raw)) tags.push("防水雨衣");
  if (/\bfr\b|flame|阻燃|1149|13034|防静电|防化/.test(raw)) tags.push("阻燃/特种");
  if (PRIVATE_LABEL_RE.test(raw)) tags.push("OEM贴牌");
  if (/tender|招标|中标/.test(raw)) tags.push("招标项目");
  return tags.join(",");
}
export function inferLanguageFromCountry(country, explicitLang) {
  const lang = String(explicitLang || "").trim().toLowerCase();
  if (VALID_LANG.has(lang)) return lang;
  const c = String(country || "").trim().toLowerCase();
  if (!c) return "en";
  if (/germany|deutschland|austria|österreich|switzerland|schweiz|德国|奥地利|瑞士/.test(c)) return "de";
  if (/france|belgium|belgique|morocco|maroc|algeria|法国|比利时/.test(c)) return "fr";
  if (/spain|españa|mexico|méxico|chile|colombia|peru|argentina|ecuador|西班牙|墨西哥|智利|哥伦比亚|秘鲁|阿根廷/.test(c)) return "es";
  if (/brazil|brasil|portugal|巴西|葡萄牙/.test(c)) return "pt";
  if (/russia|kazakhstan|belarus|俄罗斯|哈萨克斯坦/.test(c)) return "ru";
  // 海湾国家商务沟通以英语为主（实际开发信均发英语），缺省语言给 en；
  // 以前推断成 ar，搜客 payload 没填 language 时整批会误发阿拉伯语（2026-12-10 检查）
  if (/saudi|uae|emirates|qatar|kuwait|oman|bahrain|沙特|阿联酋|卡塔尔|科威特|阿曼|巴林/.test(c)) return "en";
  if (/egypt|jordan|iraq|lebanon|morocco|algeria|tunisia|埃及|约旦|伊拉克|黎巴嫩|中东/.test(c)) return "ar";
  if (/china|taiwan|hong kong|中国/.test(c)) return "zh";
  return "en";
}

export function cleanStr(val, max = 300) {
  return String(val ?? "").trim().slice(0, max);
}

export function normalizeEmail(val) {
  const s = String(val ?? "").trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) ? s.slice(0, 180) : "";
}

export function normalizeWebsite(val) {
  const s = String(val ?? "").trim();
  if (!s) return "";
  if (/^https?:\/\//i.test(s)) return s.slice(0, 300);
  if (/^[a-z0-9.-]+\.[a-z]{2,}/i.test(s)) return ("https://" + s).slice(0, 300);
  return "";
}

export function extractHost(urlStr) {
  try {
    return new URL(urlStr).hostname.replace(/^www\./i, "").toLowerCase();
  } catch {
    return "";
  }
}

export function escapeCsvCell(val) {
  const s = val == null ? "" : String(val);
  if (/[",\r\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
  return s;
}
