import { jsonResponse } from "../_utils.js";
import { CRM_USERS, resolveCrmUser } from "../_auth.js";
import { ensureColumns, LEAD_EXTRA, runBatched } from "../_schema.js";
import { leadTrackingMap } from "../_email_tracking.js";
import { SCORE_RULES, gradeOf, publicScoreRules } from "../_scoring_rules.js";
const SR = SCORE_RULES;

const VALID_STATUS = new Set(["new", "emailed", "replied", "qualified", "won", "bounced", "archived"]);
const VALID_LANG = new Set(["en", "de", "fr", "es", "pt", "ru", "ar", "zh"]);
const VALID_OWNERS = new Set(CRM_USERS.map((u) => u.name));
const VALID_CHANNELS = new Set(["google", "expo", "maps", "tender", "customs", "linkedin", "inquiry", "subscriber", "migration", "manual", ""]);

const FREE_MAIL_RE = /@(gmail|yahoo|hotmail|outlook|live|qq|163|126|icloud|aol|protonmail|mail|gmx|web)\./i;
const PROCUREMENT_PREFIX_RE = /^(purchasing|procurement|buyer|buying|einkauf|sourcing|supply|supplychain|product|merchandising|orders|order|import|ek|achats|compras)@/i;
// 泛/部门邮箱：含客服、投资者关系、展厅等部门口径与 sales 变体（sales03@、sales.johor@、salesmanager@），
// 这类邮箱够不着决策人，不能按个人直达计分（2026-12-10 搜客检查：ir@/cs@/feedback@ 等被误判直达）
const GENERIC_PREFIX_RE = /^(info|sales\d*|sales[._-][a-z]+|salesmanager|contact|kontakt|office|admin|service|hello|support|marketing|enquiries|enquiry|inquiry|mail|general|team|export|vertrieb|verkauf|bonjour|hola|ciao|post|reception|hr|jobs|billing|accounts|cs|ir|pr|feedback|customerservice|customer[-_]?service|showroom|connect|corporate|communications|franchising|b2b|customers|customercare|customer[-_]?care|helpdesk|hotline|webmaster|noreply|no-reply)@/i;

const DECISION_TITLE_RE = /(ceo|owner|founder|co-founder|president|director|managing director|\bmd\b|geschäftsführer|geschaeftsfuehrer|inhaber|prokurist|partner|\bvp\b|head of|purchasing|procurement|buyer|einkauf|einkaufsleiter|sourcing|supply chain|product manager|category manager|merchandising|import manager|general manager|gm|采购|老板|总经理|总监|负责人)/i;
const CORE_PRODUCT_RE = /(20471|ansi\s*107|hi-?vis|high[\s-]?vis|warnschutz|en\s*343|rainwear|waterproof|fr\s|flame|fire[\s-]?retardant|1149|13034|workwear|ppe|arbeitsschutz|schutzbekleidung|safety|protective|epi|epp|反光|雨衣|阻燃|防静电|防化|劳保|工装|防护)/i;
const PRIVATE_LABEL_RE = /(private[\s-]?label|own[\s-]?brand|eigenmarke|oem|odm|manufacturer|brand owner|自有品牌|贴牌|定制品牌)/i;
const B2B_CHANNEL_RE = /(distributor|importer|wholesaler|wholesale|tender|procurement|supplier|fachhandel|großhandel|grosshandel|händler|haendler|b2b|经销|进口|批发|中标|招标|贸易商)/i;
const HIGH_VALUE_MARKET_RE = /germany|deutschland|france|uk|united kingdom|usa|united states|canada|australia|new zealand|netherlands|switzerland|austria|sweden|norway|denmark|finland|belgium|spain|italy|poland|qatar|uae|emirates|saudi|singapore|kuwait|oman|japan|德|法|英|美|澳|欧|瑞士|奥地利|荷兰|北欧|卡塔尔|沙特|阿联酋|新加坡/i;

function normalizeChannel(val, source) {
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
// 存量归属重算（列表/编辑/导入前都会跑），优先级：
// 已回复/高意向/已成交 → 关键库（真实客户优先）；同行制造商（非上述状态）→ 抓取库（规则不变）；
// 已发信未回复 → 已发信库（不占关键名额，手动指定/价值达标也压不住）；
// 未发信价值 ≥80 → 关键库；未发信手动指定关键/官网询盘转入且当前在关键库 → 保留关键；其余抓取库。
export function resolveLeadLibrary(row, evaluated) {
  const status = String(row.status || "");
  const isCompetitor = normalizeChannelVerdict(row.channel_verdict) === "competitor";
  if (KEY_STATUSES.has(status)) return "key";
  // 官网询盘转入是真实客户，不受价值分门槛限制，常驻关键库
  if (String(row.source || "") === "website_inquiry" || String(row.muse_channel || "") === "inquiry") return "key";
  if (isCompetitor) return "scraped";
  if (hasSentEmail(row)) return "sent";
  const value = evaluated ? evaluated.quality_score : evaluateLeadQuality(row).quality_score;
  if (value >= KEY_VALUE_SCORE_THRESHOLD) return "key";
  const current = normalizeLeadLibrary(row.lead_library, status);
  const protectedKey = Number(row.lead_library_manual || 0) === 1
    || String(row.source || "") === "website_inquiry"
    || String(row.muse_channel || "") === "inquiry";
  return current === "key" && protectedKey ? "key" : "scraped";
}
// 分库规则版本：规则变更时递增，部署后首个列表请求强制存量重算（不受 10 分钟节流影响），
// 保证已发信存量立即转入已发信库、关键库家数立即按新口径显示。
export const LIBRARY_RULE_VERSION = 6; // 价值分口径变更，部署后强制存量重算
let lastLibraryRecalcAt = 0;
let lastLibraryRecalcVersion = 0;
export async function ensureLeadLibraries(env, force = false) {
  await ensureColumns(env, LEAD_EXTRA);
  // D1 读取量优化：存量分库重算要全表读一遍，列表刷新不必每次都跑。
  // 每 isolate 最多 10 分钟跑一次（冷启动首跑，部署新阈值后立即生效）；
  // 导入/编辑走 force 立即重算，保证刚改的数据马上归位。
  const nowMs = Date.now();
  if (!force && lastLibraryRecalcVersion === LIBRARY_RULE_VERSION && nowMs - lastLibraryRecalcAt < 600000) return;
  lastLibraryRecalcAt = nowMs;
  try {
    const { results } = await env.DB.prepare(
      `SELECT id, company, contact, contact_title, email, phone, whatsapp, website, country, business_type, product_tags, source, muse_channel, status, quality_grade, company_size, employee_range, customs_import_count_12m, customs_status, lead_library, lead_library_manual, upstream_partners, downstream_customers, legal_representative, key_person_name, key_person_title, key_person_email, key_person_phone, key_person_source, key_person_status, channel_verdict, channel_basis, channel_confidence, has_own_factory, imports_from_china, pain_points, breakthrough_notes, founded_year, branch_count, has_ecommerce, expansion_signals, email_count, last_emailed_at, notes FROM crm_leads`
    ).all();
    const updates = [];
    for (const row of results || []) {
      const target = resolveLeadLibrary(row);
      if (normalizeLeadLibrary(row.lead_library, row.status) !== target || !String(row.lead_library || "").trim()) {
        updates.push(env.DB.prepare(`UPDATE crm_leads SET lead_library=? WHERE id=?`).bind(target, row.id));
      }
    }
    // 以前逐条 await UPDATE；改为分块 DB.batch，失败写日志而不是静默吞掉
    const { failed } = await runBatched(env, updates, "lead-library");
    if (!failed) lastLibraryRecalcVersion = LIBRARY_RULE_VERSION;
  } catch (e) {
    console.error("[lead-library] 分库重算失败", String(e && e.message || e));
  }
}
function inferTags(row) {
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

/**
 * 外贸 B2B 细化评分模型（0–100 分，2026-12-09 细化版）：
 * 旧版只有 4 个粗维度、二值给分（核心品 +12 / 决策人 +20 / 电话 +7…），
 * 分数必然扎堆在 66/70/76 几个固定组合上。新版拆成 6 个维度、20+ 个小项，
 * 多档位 + 半分粒度，总分自然拉开。2026-12-10 晚大改：取消综合分与动态分，静态满分 100
 * 即价值分（价值占100%），价值 ≥80 进关键库，85 分 S 级。
 * 静态 100 分构成（最终版）：联系 18 / 决策人 10 / 产品 20 / 渠道 26 / 规模 10 / 经营信号 16。
 *   旧权重联系+决策人占 45/80，「信息全」压过「客户对口」：对口分销商因泛邮箱被压线下、
 *   大型终端靠信息全过线。2026-12-10 晚用户再定：海关数据不记分（字段保留展示/深挖，
 *   不参与价值分——各国公开程度不同，记分对东南亚/欧洲不公平），腾出的分给产品与渠道；
 *   决策人级别改：不一定非得董事长，采购/产品/供应链等关键岗位与老板同为最高档。
 *   2026-12-10 晚公平性调整（用户确认）：突破分中国供应链改「有证据加分、无证据不扣分」；
 *   产品分改品类对口度而非数量；取消市场完整 3 分并入产品；泛邮箱与直达差距再缩到 2 分。
 *   自有工厂改革（2026-12-10 晚用户定）：取消突破分 40 硬封顶（占比太多）。对外贴牌客户
 *   不会公开说贴牌、证据找不准——有工厂但外包情况不明按中性基线计分，不假设不外包、
 *   不扣分；只有明确纯自产/拒绝外包才低分；有中国采购/进口/产品线远超自有产能等间接
 *   证据才加分。品牌商有工厂 ≠ 同行，同行判定才封顶。
 *   分销商/采购联盟渠道拿满分 26；经营信号含年限/分支/电商/招聘扩张/展会/社媒口碑等（见下）；海关 0。
 *   1. 联系可达性（18）：邮箱分档（直达 13 / 采购 12 / 泛邮箱 9 / 免费 3——
 *      欧洲/东南亚习惯用 info@，不因邮箱习惯重罚对口客户）
 *      + 电话 3 + WhatsApp 1 + 关键负责人直联 1
 *   2. 决策人明确度（10）：姓名 4 + 职级（最高档 4：老板/董事长/CEO/采购负责人/采购经理/
 *      产品负责人/供应链负责人等关键岗位同档 / 经理级 3 / 其他 2）
 *      + 法人已核实 1（未查 0）+ 核查来源 1（未查 0、有负责人无来源 0.25）
 *   3. 产品匹配（20）：核心就是工作服——高可视/阻燃/防静电/工装/多功能/雨衣/女士/文化衫
      任一类对口即基分 14（各类同等、不分高低、不按品类数量叠加，有一种就行），
      无工作服品类低分 6 + 标准匹配 0.5 + OEM/自有品牌贴牌 3.5
 *   4. 渠道与品牌实力（26）：渠道判定（分销商/采购联盟 26 满分 / 品牌商/进口批发 25 / 租赁/连锁自有 24 /
      电商零售 20 / 疑似渠道 10 / 终端采购 7 / 同行制造商 0；未判定按文本推断、10 基线）
 *      + 自有品牌 1 + 分支/仓库 0.5 + 认证 0.5。
 *      同行制造商额外封顶：静态分最高 55 分（到不了 80 关键库门槛），
 *      搜客入库时直接剔除、不自动升关键线索库——我们自己做代工贴牌，不搜同行。
 *   5. 规模（10）：员工数分档（小型 5–50 人最高 10、51–250 次之 9.5、251–1000 中 7.5、
 *      1000+ 低 5、<5 略低 8.5，未知待核基线 6）。海关字段保留展示/深挖，价值分记 0；
 *      突破分「中国供应链接受度」仍用 imports_from_china/海关来源国等证据（那是突破维度）。
 *   6. 经营信号（16）：11 项可查——公司年限/分支仓库覆盖/官网电商与在线询价/招聘扩张/展会参展/
      官网质量与多语言/社媒活跃/客户口碑评价/代理品牌数量/覆盖行业广度/售后物流能力展示。
      有证据逐项加分（年限·分支各最高2、电商1.5、其余8项各1），无证据基线 3，证据加分上限 13、封顶 16。
 * 待核基线说明：字段没补全不等于差，未查项给中性基线、已查无结果给低分、
 * 已核实好给满分——存量线索不因未补全被全打低分，补全后分数继续拉开。
 * 动态分已取消：打开/点击/回复不加分，只作展示与分库依据。
 */
// 决策人职级（2026-12-10 晚用户定）：不一定非得董事长——老板/董事长/CEO 与采购、产品、
// 供应链等关键岗位负责人同为最高档（他们才是真正下单/选品的人）；普通经理级次之。
const SENIOR_TITLE_RE = /(chairman|chairwoman|chairperson|董事长|董事总经理|ceo|chief (executive|operating|procurement|supply|commercial) officer|\bcoo\b|\bcpo\b|owner|founder|co-founder|president|managing director|\bmd\b|geschäftsführer|geschaeftsfuehrer|inhaber|prokurist|general manager|总经理|老板|(?:purchasing|procurement|sourcing|supply[\s-]?chain|product|category|merchandising|import|einkauf|produkt|beschaffung)[\s-]*(manager|director|head|lead|officer|leiter|managerin)|(?:head|director|vp|vice president|leiter)[\s-]*(of\s+)?(purchasing|procurement|sourcing|supply[\s-]?chain|product|category|merchandising|import|einkauf|produkt|beschaffung)|einkaufsleiter|leiter einkauf|produktmanager|category manager|director|head of|buyer|采购负责人|采购经理|采购总监|采购主管|产品负责人|产品经理|产品总监|供应链负责人|供应链经理|供应链总监|品类负责人|品类经理|进口负责人|董事(?!会)|总监)/i;
const MID_TITLE_RE = /(manager|supervisor|team lead|purchasing|procurement|einkauf|sourcing|supply chain|product|category|merchandising|import|partner|\bvp\b|经理|主管|负责人)/i;
// 产品品类对口度（2026-12-10 晚公平性调整）：按与我方大类的对口程度分档，不按数量堆分。
// core=我方核心大类（hi-vis/FR/雨衣/女士/文化衫polo），基分最高；mid=冬季防寒；
// generic=通用工装/PPE（对口但宽泛）；adjacent=防静电/防化（官网已下架，邻近品类）。
const PRODUCT_CATEGORIES = [
  ["高可视反光", /(20471|ansi\s*107|hi-?vis|high[\s-]?vis|warnschutz|en\s*343|反光)/i, "core"],
  ["防水雨衣", /(rainwear|waterproof|regenbekleidung|雨衣|防水)/i, "core"],
  ["阻燃FR", /(\bfr\b|flame|fire[\s-]?retardant|schwer entflammbar|阻燃)/i, "core"],
  ["女士工装", /(women'?s|ladies|female|damen|女士|女款|女性)/i, "core"],
  ["文化衫/Polo", /(t-?shirt|polo|文化衫|polo衫)/i, "core"],
  ["冬季防寒", /(winter|thermal|insulated|softshell|fleece|冬季|防寒|保暖)/i, "mid"],
  ["防静电/防化", /(1149|13034|antistatic|anti-static|chemical|防静电|防化)/i, "adjacent"],
  ["通用工作服/PPE", /(workwear|uniform|coverall|overall|multi[\s-]?functional|ppe|arbeitsschutz|schutzbekleidung|berufsbekleidung|safety|protective|epi|epp|劳保|工装|工作服|多功能|连体服|防护服|职业装)/i, "generic"]
];
const STANDARD_RE = /(20471|ansi\s*107|en\s*343|1149|13034|en\s*iso|iso\s*20471)/i;
const BRANCH_RE = /(branch|niederlassung|locations|warehouse|distribution center|分公司|分支|仓库|仓储|多仓|网点)/i;
const CERT_RE = /(oeko|iso\s*9001|bsci|sedex|ce[-\s]?cert|认证|验厂)/i;
const OWN_BRAND_RE = /(private[\s-]?label|own[\s-]?brand|eigenmarke|brand owner|自有品牌|自主品牌)/i;

function parseEmployeeCount(rangeText) {
  const nums = String(rangeText || "").replace(/,/g, "").match(/\d+/g);
  if (!nums || !nums.length) return null;
  // 区间取上界（如 50-250 按 250 档、250+ 按 250），单值取本身
  return Math.max(...nums.map(Number).filter((n) => n > 0 && n < 1000000));
}
function employeePts(count, sizeLabel) {
  // 规模分（满分 10，分值见 _scoring_rules.js scale）：小型 5–50 人最高、巨头低分；
  // 未知给待核基线，不因未补全全打低分。区间按上界归档（parseEmployeeCount）。
  const c = SR.scale.count;
  if (count != null) {
    if (count >= 1000) return c.over1000;
    if (count > 250) return c.over250;
    if (count > 50) return c.over50;
    if (count >= 5) return c.from5;
    return c.under5;
  }
  return SR.scale.bySize[sizeLabel]; // unknown=待核基线
}
// 海关数据不记分（2026-12-10 晚用户定）：customs_* 字段保留展示与深挖补全，
// 不参与价值分（各国公开程度不同，记分对海关不公开国家不公平）。
// 突破分「中国供应链接受度」仍可引用 imports_from_china 与海关来源国/供应商作证据。
const roundHalf = (n) => Math.round(n * 2) / 2;
const fmtPts = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0$/, ""));


// ===== 突破可能性评分（0–100，独立于价值分，2026-12-10 用户定版）=====
// 价值分回答「客户值多少钱」，突破分回答「我们能不能拿下他」，两个分一起看、双高优先。
// 构成：体量合适度 30（中型最高、太大明显压低——优先不找太大客户）
//     + 现成痛点 25（起订量/补单/交期/品类缺口，有证据才加分，无证据给基线、不编造）
//     + 中国供应链接受度 25（有证据加分、无证据不扣分：实证从中国进口 25、无证据中性基线 18、
//       明确只买本地/拒绝中国供应链才低分 6；自有工厂不封顶总分：贴牌客户不公开说贴牌、
//       证据找不准，有工厂但外包不明按中性基线 18 不扣分；中国进口实证 25、外包/间接证据
//       （产品线远超自有产能、多产地标注等）20；只有明确纯自产/拒绝外包才最低 2。
//       没工厂的经销商/分销商/进口批发等纯外采客户 25（2026-12-10 晚用户定：纯外采、
//       决策快，本就是最好突破的，与有工厂+中国实证同档，不因没工厂吃不到这档分）。
//       品牌商有工厂不是同行，同行判定才封顶）
//     + 决策人可达性 20（直达老板/采购负责人最高，只有泛邮箱最低）。
// 认证与定制匹配暂时不计入（用户明确）。证据不足时按已有字段估算并标 estimated，待核实。
export function normalizeTriState(val) {
  if (val === true) return "yes";
  if (val === false) return "no";
  const s = String(val ?? "").trim().toLowerCase();
  if (["yes", "true", "1", "y", "有", "是", "已确认"].includes(s)) return "yes";
  if (["no", "false", "0", "n", "无", "否", "没有", "未发现"].includes(s)) return "no";
  return "unknown";
}
const OWN_FACTORY_YES_RE = /(自有工厂|own (factory|production|manufacturing)|production (facility|plant|site)|manufacturing (facility|plant)|工厂生产|自建工厂|生产基地|own_factory)/i;
const OWN_FACTORY_NO_RE = /(无工厂|没有工厂|no (own )?factory|without (own )?factory|无自有工厂|不设工厂)/i;
const IMPORTS_CHINA_YES_RE = /(从中国进口|中国进口|进口自中国|imports? from china|imported from china|china supplier|中国供应商|中国代工|made in china 采购|源头工厂采购)/i;
const IMPORTS_CHINA_NO_RE = /(只买本地|仅本地采购|只采购本地|local sourcing only|european sourcing only|只买欧洲|仅欧洲采购|不从中国进口)/i;
// 自有工厂改革（2026-12-10 晚用户定）：有工厂不等于不外采。对外贴牌客户不会公开说贴牌，
// 证据找不准——外包情况不明按中性基线、不假设不外包不扣分；只有明确纯自产/拒绝外包才
// 低分；加分认实证与间接证据（外包生产/委托制造/贴牌采购/中国采购/进口记录/产品线远超
// 自有产能/多产地标注），「OEM贴牌机会」这类推测措辞不算证据、不加分。
const OUTSOURCE_YES_RE = /(外包生产|外包制造|部分外包|委托生产|委托制造|代工生产|贴牌采购|贴牌生产|外协生产|outsourc\w*\s+(production|manufacturing)|contract\s+manufactur\w*|private[\s-]?label\s+(sourc\w*|production|manufactur\w*)|sourc\w*\s+from\s+(china|asia)|中国采购|采购自中国|中国供应商|china\s+supplier|从中国进口|中国进口|进口自中国|中国代工|中国工厂生产|产品线远超|品类远超|产能不匹配|产能不足以|多产地|多个产地|产地标注|made\s+in\s+(multiple|several)|multiple\s+(countries\s+of\s+)?origin)/i;
// 纯自产、明确不外包/拒绝外包：该维最低（但仍不封顶突破总分）
const NO_OUTSOURCE_RE = /(纯自产|全部自产|全自产|自产自销|不外包|无外包|从不外包|明确不外包|拒绝外包|in-?house\s+only|all\s+(production|manufacturing)\s+in-?house|100%\s*(in-?house|own\s+production))/i;
const PAIN_RE = /(起订量|moq|最小起订|补单|小批量|交期|lead time|品类缺口|缺(阻燃|反光|防雨|fr)|没有(阻燃|反光|防雨)|断货|缺货|供应商(问题|不稳定|涨价)|成本压力|价格压力)/i;

function employeeRangeBounds(rangeText) {
  const t = String(rangeText || "").replace(/,/g, "").trim();
  const nums = (t.match(/\d+/g) || []).map(Number).filter((n) => n > 0 && n < 1000000);
  if (!nums.length) return null;
  if (/\+|以上|over|more than/i.test(t)) return { min: nums[0], max: Infinity };
  return { min: Math.min(...nums), max: Math.max(...nums) };
}

export function evaluateBreakthrough(row, ctx = {}) {
  const evidenceText = `${row.business_type || ""} ${row.notes || ""} ${row.channel_basis || ""} ${row.upstream_partners || ""} ${row.customs_detail || ""} ${row.breakthrough_notes || ""}`;
  const verdict = normalizeChannelVerdict(row.channel_verdict);

  // 证据字段：显式填写优先，未填时从已有字段推断并标估算
  let hasOwnFactory = normalizeTriState(row.has_own_factory);
  let ownFactoryBasis = hasOwnFactory === "yes" ? "已确认有自有工厂" : hasOwnFactory === "no" ? "已确认无自有工厂" : "";
  if (hasOwnFactory === "unknown") {
    if (verdict === "competitor") { hasOwnFactory = "yes"; ownFactoryBasis = "渠道判定为同行制造商（有工厂做代工）"; }
    else if (OWN_FACTORY_NO_RE.test(evidenceText)) { hasOwnFactory = "no"; ownFactoryBasis = "依据记录推断无自有工厂"; }
    else if (OWN_FACTORY_YES_RE.test(evidenceText)) { hasOwnFactory = "yes"; ownFactoryBasis = "记录提到自有工厂/生产基地"; }
  }
  let importsFromChina = normalizeTriState(row.imports_from_china);
  let importsBasis = importsFromChina === "yes" ? "已确认从中国进口/有中国供应商" : importsFromChina === "no" ? "已确认只买本地/欧洲货" : "";
  const originText = `${row.customs_origin_countries || ""} ${row.customs_main_suppliers || ""}`;
  if (importsFromChina === "unknown") {
    if (/china|中国/i.test(originText) || IMPORTS_CHINA_YES_RE.test(evidenceText)) {
      importsFromChina = "yes"; importsBasis = "海关来源国/记录显示与中国供应链有关";
    } else if (IMPORTS_CHINA_NO_RE.test(evidenceText)) {
      importsFromChina = "no"; importsBasis = "记录显示只买本地/欧洲货";
    }
  }
  const painPoints = String(row.pain_points || "").trim();
  const painExplicitNone = /^(无|没有|未发现|none|no)$/i.test(painPoints);
  // 「暂无公开证据；……潜在痛点，待核实」是无证据的推测，不是已记录痛点：
  // 以前按已记录痛点给 22/25 分，突破分整批虚高（2026-12-10 检查：41 家偏差、最高 +12）。
  // 这类写法按无证据基线处理；有实证的痛点请写清来源、不要以「暂无」开头。
  const painNoEvidence = !painExplicitNone && /^(暂无|无公开证据|未查到|没有公开|no (public )?evidence)/i.test(painPoints);
  const painInferred = (!painPoints || painNoEvidence) && PAIN_RE.test(`${row.notes || ""} ${row.breakthrough_notes || ""}`) && !painNoEvidence;

  // 1. 体量合适度 (30)：中型最高，太大明显压低（优先不找太大客户）
  const bounds = employeeRangeBounds(row.employee_range);
  const sizeLabel = normalizeCompanySize(row.company_size);
  let sizePts, sizeBasis;
  if (bounds) {
    const ref = bounds.max === Infinity ? bounds.min : bounds.max;
    if (bounds.min >= 1000) { sizePts = 6; sizeBasis = `员工 ${row.employee_range}，体量过大、供应商名单多已锁死，突破难`; }
    else if (bounds.min >= 500) { sizePts = 14; sizeBasis = `员工 ${row.employee_range}，偏大客户，采购流程长`; }
    else if (ref > 250) { sizePts = 22; sizeBasis = `员工 ${row.employee_range}，中大型，仍可攻坚`; }
    else if (bounds.max >= 20) { sizePts = 30; sizeBasis = `员工 ${row.employee_range}，中型客户，体量最合适`; }
    else if (bounds.max >= 10) { sizePts = 24; sizeBasis = `员工 ${row.employee_range}，小型偏中，决策快但量偏小`; }
    else { sizePts = 16; sizeBasis = `员工 ${row.employee_range}，体量偏小，订单量有限`; }
  } else if (sizeLabel === "medium") { sizePts = 27; sizeBasis = "中型客户（规模分档），体量合适"; }
  else if (sizeLabel === "small") { sizePts = 20; sizeBasis = "小型客户，决策快但量偏小"; }
  else if (sizeLabel === "large") { sizePts = 10; sizeBasis = "大型客户，供应商名单多已锁死，突破难（优先不找太大客户）"; }
  else { sizePts = 18; sizeBasis = "规模未知，给中间分，待核实"; }

  // 2. 现成痛点 (25)：有证据才加分
  let painPts, painBasis;
  if (painPoints && !painExplicitNone && !painNoEvidence) {
    const kinds = ["起订", "补单", "交期", "缺口", "断货", "成本", "价格"].filter((k) => painPoints.includes(k)).length;
    painPts = kinds >= 2 ? 25 : 22;
    painBasis = `已记录痛点：${painPoints.slice(0, 120)}`;
  } else if (painExplicitNone) { painPts = 6; painBasis = "已核查，未发现明显痛点"; }
  else if (painInferred) { painPts = 18; painBasis = "备注中提到起订/补单/交期/品类缺口等线索，待核实确认"; }
  else { painPts = 10; painBasis = "暂无痛点证据，给基线分（不编造），搜客/跟进时留意起订量、补单、交期、品类缺口"; }

  // 3. 中国供应链接受度 (25)：自有工厂不再封顶突破总分（2026-12-10 晚用户定，原 40 硬封顶
  // 占比太多）；外包不明中性基线不扣分，明确纯自产/拒绝外包才低分，间接证据才加分。
  // 品牌商有工厂 ≠ 同行制造商——同行靠渠道判定封顶（价值见 SCORE_RULES.competitorCap，突破 25）。
  const hasOutsourceTrace = OUTSOURCE_YES_RE.test(evidenceText) || /china|中国/i.test(originText);
  const noOutsource = NO_OUTSOURCE_RE.test(evidenceText);
  let chinaPts, chinaBasis;
  if (importsFromChina === "no") { chinaPts = 6; chinaBasis = `${importsBasis}，明确拒绝/只买本地，切换到中国供应难度大`; }
  else if (hasOwnFactory === "yes" && noOutsource && !hasOutsourceTrace && importsFromChina !== "yes") {
    chinaPts = 2; chinaBasis = `${ownFactoryBasis}，且记录为纯自产/明确不外包，本维最低（不封顶突破总分）`;
  }
  else if (importsFromChina === "yes") {
    chinaPts = 25;
    chinaBasis = hasOwnFactory === "yes"
      ? `${ownFactoryBasis}，但${importsBasis}——有工厂也外采/贴牌，按证据正常计分、不封顶`
      : `${importsBasis}，接受中国供应链，切换成本低`;
  }
  else if (hasOwnFactory === "yes" && hasOutsourceTrace) {
    chinaPts = 20; chinaBasis = `${ownFactoryBasis}，但有外包/贴牌/中国采购或间接证据（产品线远超自有产能/多产地标注等），按证据档加分、不封顶（中国进口实证补齐可到 25）`;
  }
  else if (hasOwnFactory === "yes") {
    // 贴牌客户不公开说贴牌、证据找不准：外包不明按中性基线，不假设不外包、不扣分
    chinaPts = 18; chinaBasis = `${ownFactoryBasis}，外包情况不明（贴牌客户不公开说贴牌、证据找不准），按中性基线计分、不扣分不封顶；只有明确纯自产/拒绝外包才低分`;
  }
  else if (hasOwnFactory === "no" && ["distributor", "importer_wholesaler", "brand", "rental_service", "purchasing_alliance", "ecommerce_retailer", "chain_private_label"].includes(verdict)) {
    // 没工厂的经销商/分销商/进口批发等纯外采客户（2026-12-10 晚用户定）：纯外采、
    // 决策快，本就是最好突破的，供应链维给满档 25，与有工厂+中国实证同档；
    // 不因没工厂、没中国进口实证就吃不到这档分。工厂情况不明/终端/疑似渠道不套用。
    chinaPts = 25; chinaBasis = `${ownFactoryBasis}，${CHANNEL_VERDICT_LABEL[verdict]}纯外采、决策快，供应链维满档（与有工厂+中国实证同档）`;
  }
  else if (verdict === "importer_wholesaler" || Number(row.customs_import_count_12m) > 0) {
    chinaPts = 20; chinaBasis = "进口商/有进口记录，来源国待确认，大概率接受进口供应链";
  } else if (hasOwnFactory === "no") { chinaPts = 20; chinaBasis = "无自有工厂、靠外采；无中国进口证据不扣分，给中性偏高基线"; }
  else { chinaPts = 18; chinaBasis = "无中国供应链证据不扣分，给中性基线（有实证再加分，明确拒绝才低分）"; }

  // 4. 决策人可达性 (20)
  const email = String(ctx.email ?? row.email ?? "").trim().toLowerCase();
  const isBounced = String(row.status || "") === "bounced";
  const keyEmail = String(row.key_person_email || "").trim().toLowerCase();
  const keyDirect = Boolean(keyEmail) && !GENERIC_PREFIX_RE.test(keyEmail) && !FREE_MAIL_RE.test(keyEmail);
  let reachPts, reachBasis;
  if (isBounced) { reachPts = 2; reachBasis = "邮箱已退信，暂时够不着"; }
  else if (keyDirect || (ctx.isDirectEmail && ctx.titleTier === 2)) { reachPts = 20; reachBasis = "能直达老板/采购负责人邮箱"; }
  else if (ctx.isDirectEmail) { reachPts = 17; reachBasis = "有个人企业直达邮箱"; }
  else if (ctx.isProcurementEmail) { reachPts = 15; reachBasis = "有采购部门邮箱（purchasing@/einkauf@ 等）"; }
  else if (keyEmail || String(row.key_person_phone || "").trim() || String(row.whatsapp || "").trim()) {
    reachPts = 12; reachBasis = "有关键负责人直联/WhatsApp，但主邮箱是泛邮箱";
  }
  else if (ctx.isGenericEmail) { reachPts = 6; reachBasis = "只有 info@/sales@ 泛邮箱，够不着决策人"; }
  else if (email) { reachPts = 8; reachBasis = "只有免费邮箱，可达性一般"; }
  else { reachPts = 2; reachBasis = "缺邮箱，暂时够不着"; }

  let total = Math.round(sizePts + painPts + chinaPts + reachPts);
  // 自有工厂不再封顶突破总分（2026-12-10 晚用户定）：只在中国供应链维度内扣分（见上）。
  if (verdict === "competitor") total = Math.min(total, 25); // 同行制造商不是客户（渠道判定封顶，与品牌商有工厂区分）
  const estimated = hasOwnFactory === "unknown" || importsFromChina === "unknown" || ((!painPoints || painNoEvidence) && !painInferred) || (!bounds && sizeLabel === "unknown");
  return {
    breakthrough_score: total,
    breakthrough_estimated: estimated,
    has_own_factory: hasOwnFactory,
    imports_from_china: importsFromChina,
    pain_points: painPoints,
    breakthrough_notes: String(row.breakthrough_notes || "").trim(),
    breakthrough_breakdown: [
      { dim: "体量合适度", pts: sizePts, max: 30, detail: sizeBasis },
      { dim: "现成痛点", pts: painPts, max: 25, detail: painBasis },
      { dim: "中国供应链接受度", pts: chinaPts, max: 25, detail: chinaBasis },
      { dim: "决策人可达性", pts: reachPts, max: 20, detail: reachBasis }
    ]
  };
}

export function evaluateLeadQuality(row) {
  const status = String(row.status || "new").trim();
  const isBounced = status === "bounced";
  const email = String(row.email || "").trim().toLowerCase();
  const isFreeMail = Boolean(email) && FREE_MAIL_RE.test(email);
  const isCorpEmail = Boolean(email) && !isFreeMail;
  const isProcurementEmail = isCorpEmail && PROCUREMENT_PREFIX_RE.test(email);
  const isGenericEmail = isCorpEmail && !isProcurementEmail && GENERIC_PREFIX_RE.test(email);
  const isDirectEmail = isCorpEmail && !isProcurementEmail && !isGenericEmail;
  const hasPhone = Boolean(String(row.phone || "").trim());
  const hasWhatsapp = Boolean(String(row.whatsapp || "").trim());
  const hasKeyDirect = Boolean(String(row.key_person_email || "").trim() || String(row.key_person_phone || "").trim());

  const contact = String(row.contact || "").trim();
  const keyPersonName = String(row.key_person_name || "").trim();
  const hasContact = Boolean(contact) && !/^(待维护|fax|phone|admin|info|sales|team|-|—)$/i.test(contact);
  const hasName = hasContact || Boolean(keyPersonName);
  const titleText = `${row.contact_title || ""} ${row.key_person_title || ""}`.trim();
  const hasTitle = Boolean(titleText);
  const titleTier = !hasTitle ? 0 : SENIOR_TITLE_RE.test(titleText) ? 2 : MID_TITLE_RE.test(titleText) ? 1 : 0;
  const keyStatus = normalizeKeyPersonStatus(row.key_person_status, keyPersonName);
  const hasLegal = Boolean(String(row.legal_representative || "").trim());
  const hasKeySource = Boolean(String(row.key_person_source || "").trim());

  const bizText = `${row.business_type || ""} ${row.product_tags || ""} ${row.notes || ""}`;
  const matchedCatObjs = PRODUCT_CATEGORIES.filter(([, re]) => re.test(bizText)).map(([label, , tier]) => ({ label, tier }));
  const matchedCats = matchedCatObjs.map((c) => c.label);
  const coreCats = matchedCatObjs.filter((c) => c.tier === "core");
  const isCoreProduct = matchedCats.length > 0;
  const isPrivateLabel = PRIVATE_LABEL_RE.test(bizText);
  const isOwnBrand = OWN_BRAND_RE.test(bizText);
  const hasStandard = STANDARD_RE.test(bizText);
  const hasBranch = BRANCH_RE.test(bizText);
  const hasCert = CERT_RE.test(bizText);
  const identityText = `${row.business_type || ""} ${row.notes || ""}`;
  const INF = SR.channel.inferred, VER = SR.channel.verdict;
  let identityPts = INF.unknown, identityLabel = "渠道身份待核";
  if (/(textil[-\s]?service|workwear rental|berufskleidung.*(miete|leasing)|工装租赁|租赁服务商|洗涤租赁)/i.test(identityText)) { identityPts = INF.rental_service; identityLabel = "工装租赁服务商"; }
  else if (/(einkaufsverbund|einkaufsgenossenschaft|buying group|purchasing alliance|采购联盟|采购合作社)/i.test(identityText)) { identityPts = INF.purchasing_alliance; identityLabel = "采购联盟"; }
  else if (/(importer|进口批发商|进口商)/i.test(identityText)) { identityPts = INF.importer_wholesaler; identityLabel = "进口批发商"; }
  else if (/(online[-\s]?(shop|store|retail)|e-?commerce|amazon|ebay|电商零售商|在线零售|网店卖家)/i.test(identityText)) { identityPts = INF.ecommerce_retailer; identityLabel = "电商零售商"; }
  else if (/(baumarkt|diy (chain|retail)|retail chain|连锁零售|建材连锁|超市.*自有品牌)/i.test(identityText)) { identityPts = INF.chain_private_label; identityLabel = "连锁零售自有品牌"; }
  else if (/(distributor|fachhandel|großhandel|grosshandel|händler|haendler|经销商|分销商)/i.test(identityText)) { identityPts = INF.distributor; identityLabel = "分销商"; }
  else if (/(wholesaler|wholesale|批发)/i.test(identityText)) { identityPts = INF.wholesaler; identityLabel = "批发商"; }
  else if (/(brand|品牌商|品牌)/i.test(identityText)) { identityPts = INF.brand; identityLabel = "品牌商"; }
  else if (/(retailer|retail|零售|连锁)/i.test(identityText)) { identityPts = INF.retailer; identityLabel = "零售渠道"; }
  else if (/(end[-\s]?user|终端|工厂自用|市政|承包商|contractor)/i.test(identityText)) { identityPts = INF.end_user; identityLabel = "终端采购"; }
  // 渠道判定（显式字段优先于文本推断）：确定渠道/品牌高分、疑似中性基线、同行 0 分并封顶
  const channelVerdict = normalizeChannelVerdict(row.channel_verdict);
  const channelConfidence = normalizeChannelConfidence(row.channel_confidence);
  const isCompetitor = channelVerdict === "competitor";
  if (channelVerdict === "distributor") { identityPts = VER.distributor; identityLabel = "确定渠道分销"; }
  else if (channelVerdict === "brand") { identityPts = VER.brand; identityLabel = "品牌商"; }
  else if (channelVerdict === "suspected") { identityPts = VER.suspected; identityLabel = "疑似渠道（证据不全）"; }
  else if (channelVerdict === "end_user") { identityPts = VER.end_user; identityLabel = "终端采购"; }
  else if (channelVerdict === "rental_service") { identityPts = VER.rental_service; identityLabel = "工装租赁服务商"; }
  else if (channelVerdict === "purchasing_alliance") { identityPts = VER.purchasing_alliance; identityLabel = "采购联盟"; }
  else if (channelVerdict === "importer_wholesaler") { identityPts = VER.importer_wholesaler; identityLabel = "进口批发商"; }
  else if (channelVerdict === "ecommerce_retailer") { identityPts = VER.ecommerce_retailer; identityLabel = "电商零售商"; }
  else if (channelVerdict === "chain_private_label") { identityPts = VER.chain_private_label; identityLabel = "连锁零售自有品牌"; }
  else if (isCompetitor) { identityPts = VER.competitor; identityLabel = "同行制造商（排除）"; }

  const hasWebsite = Boolean(String(row.website || "").trim());
  const channel = normalizeChannel(row.muse_channel, row.source);
  const isHighMarket = HIGH_VALUE_MARKET_RE.test(String(row.country || ""));
  const hasCountry = Boolean(String(row.country || "").trim());
  const hasUpstream = Boolean(String(row.upstream_partners || "").trim());
  const hasDownstream = Boolean(String(row.downstream_customers || "").trim());

  // 1. 联系可达性 (18)：2026-12-10 权重再平衡——邮箱只证明「能联系上」，
  // 个人直达与泛邮箱差距 8→3→2 分，不再让「信息全」/邮箱习惯压过「客户对口」
  const RE_ = SR.reach;
  let emailPts = 0, emailLabel = "缺邮箱";
  if (isBounced) { emailLabel = "邮箱退信/无效"; }
  else if (isDirectEmail) { emailPts = RE_.email.direct; emailLabel = "个人企业直达邮箱"; }
  else if (isProcurementEmail) { emailPts = RE_.email.procurement; emailLabel = "采购/部门邮箱"; }
  else if (isGenericEmail) { emailPts = RE_.email.generic; emailLabel = "企业泛邮箱（可补决策人）"; }
  else if (email) { emailPts = RE_.email.free; emailLabel = "免费邮箱"; }
  const phonePts = hasPhone ? RE_.phone : 0;
  const waPts = hasWhatsapp ? RE_.whatsapp : 0;
  const keyDirectPts = hasKeyDirect ? RE_.keyDirect : 0;
  const reachPts = Math.min(SR.dims.reach.max, emailPts + phonePts + waPts + keyDirectPts);

  // 2. 决策人明确度 (10)：2026-12-10 晚用户定再降——具名负责人仍加分，但不再压过客户对口与规模
  const DE = SR.decision;
  const namePts = hasName ? DE.name : 0;
  const titlePts = titleTier === 2 ? DE.titleSenior : titleTier === 1 ? DE.titleMid : hasTitle ? DE.titleOther : 0;
  const titleLabel = titleTier === 2 ? "老板/董事长/采购·产品·供应链关键岗位级" : titleTier === 1 ? "经理级" : hasTitle ? "其他职位" : "职位未查";
  const legalPts = hasLegal ? DE.legal : 0; // 法人未查不给基线分（收紧）
  const sourcePts = hasKeySource ? DE.source : keyStatus === "found" ? DE.sourceFoundNoLink : 0;
  const decisionPts = namePts + titlePts + legalPts + sourcePts;

  // 3. 产品匹配 (20)：核心就是工作服——高可视/阻燃/防静电/工装/多功能等任一类对口
  // 即基分 14，各类同等、不按品类数量叠加（有一种就行）；无工作服品类低分 6。
  const PR = SR.product;
  const catPts = matchedCats.length ? PR.matched : PR.unmatched;
  const stdPts = hasStandard ? PR.standard : 0;
  const plPts = isPrivateLabel ? PR.privateLabel : 0;
  const productPts = Math.min(SR.dims.product.max, catPts + stdPts + plPts);

  // 4. 渠道与品牌实力 (26)：分销商/采购联盟满分 26，品牌/进口批发 25，终端只 7 分，同行 0 分并封顶
  const CH = SR.channel;
  const channelPts = Math.min(SR.dims.channel.max, identityPts + (isOwnBrand ? CH.ownBrand : 0) + (hasBranch ? CH.branch : 0) + (hasCert ? CH.cert : 0));

  // 5. 规模 (10)：小型（5–50 人）最高档、巨头低分。海关数据不记分（字段保留展示/深挖）
  const companySize = normalizeCompanySize(row.company_size);
  const customsCount = normalizeCustomsCount(row.customs_import_count_12m, row.customs_status);
  const customsStatus = normalizeCustomsStatus(row.customs_status, customsCount);
  const empCount = parseEmployeeCount(row.employee_range);
  const scalePts = employeePts(empCount, companySize);
  const customsPts = 0; // 海关不记分
  const sizeLabel = { large: "大客户", medium: "中客户", small: "小客户", unknown: "规模未知（待核）" }[companySize];
  const customsLabel = customsStatus === "found" ? `海关近12月进口 ${customsCount} 次（不记分，仅展示/深挖）`
    : customsStatus === "none" ? "海关已查无记录（不记分）"
    : customsStatus === "not_public" ? "海关该国不公开（不记分）" : "海关未查（不记分）";

  // 6. 经营信号 (16)（2026-12-10 晚收紧版）：无证据基线 3，
  // 有证据逐项加分、证据加分上限 13、总分封顶 16。11 项：
  // ①公司年限 founded_year（≥10年+2/5–9年+1.5/<5年+1）②分支/仓库覆盖 branch_count（≥3个+2/1–2个+1.5）
  // ③官网电商与在线询价 has_ecommerce=yes +1.5；其余 8 项写 expansion_signals 证据文本、逐项识别各 +1：
  // ④招聘扩张 ⑤展会参展 ⑥官网质量与多语言 ⑦社媒活跃 ⑧客户口碑/评价
  // ⑨代理品牌数量 ⑩覆盖行业广度 ⑪售后/物流能力展示。查不到留空只拿基线 3，不编造。
  const foundedYear = Number(row.founded_year) || 0;
  const companyAge = foundedYear >= 1900 && foundedYear <= new Date().getFullYear()
    ? new Date().getFullYear() - foundedYear : null;
  const SG = SR.signal;
  const agePts = companyAge == null ? 0 : companyAge >= 10 ? SG.age.y10 : companyAge >= 5 ? SG.age.y5 : SG.age.under5;
  const branchCount = Math.max(0, Number(row.branch_count) || 0);
  const branchPts = branchCount >= 3 ? SG.branch.n3 : branchCount >= 1 ? SG.branch.n1 : 0;
  const hasEcommerce = normalizeTriState(row.has_ecommerce) === "yes";
  const ecommercePts = hasEcommerce ? SG.ecommerce : 0;
  const expansionText = String(row.expansion_signals || "").trim();
  const SIGNAL_ITEMS = [
    ["招聘扩张", /(招聘|扩招|招人|hiring|recruit|vacanc|careers?|stellenangebote|jobs?\s+(open|posting))/i],
    ["展会参展", /(展会|参展|exhibition|trade\s?show|expo|messe|a\+a|intersec|nsc\s)/i],
    ["官网质量/多语言", /(多语言|官网质量|官网完善|multilingual|multi-language|website.{0,12}(languages|quality)|网站.{0,8}(多语言|完善))/i],
    ["社媒活跃", /(社媒|社交媒体|linkedin|facebook|instagram|youtube|tiktok|social\s?media)/i],
    ["客户口碑/评价", /(口碑|评价|好评|reviews?|rating|testimonial|客户案例|case\s?stud)/i],
    ["代理品牌数量", /(代理品牌|代理.{0,6}品牌|经销品牌|brands?\s+(carried|represented|portfolio)|authorized\s+(dealer|distributor)|授权经销)/i],
    ["覆盖行业广度", /(覆盖行业|服务行业|industries\s+(served|covered)|sectors?\s+served|行业覆盖|多行业)/i],
    ["售后/物流能力", /(售后|物流|配送|仓储配送|after[- ]?sales|logistics|delivery\s+(network|service)|service\s+center|维修服务)/i]
  ];
  const signalHits = /^(无|没有|未发现|none|no)$/i.test(expansionText) ? []
    : SIGNAL_ITEMS.filter(([, re]) => re.test(expansionText)).map(([label]) => label);
  const expansionPts = signalHits.length * SG.perSignal;
  const signalPts = Math.min(SR.dims.signal.max, SG.baseline + Math.min(SG.evidenceCap, agePts + branchPts + ecommercePts + expansionPts));
  const signalDetail = [
    companyAge == null ? "年限未查" : `成立 ${foundedYear} 年（约 ${companyAge} 年）+${fmtPts(agePts)}`,
    branchCount ? `分支/仓库 ${branchCount} 个 +${fmtPts(branchPts)}` : "分支未查",
    hasEcommerce ? `官网电商/在线询价 +${fmtPts(SG.ecommerce)}` : "电商未查",
    signalHits.length ? `${signalHits.join("、")} 各+${fmtPts(SG.perSignal)}（共+${fmtPts(expansionPts)}）` : "招聘/展会/官网/社媒/口碑/代理品牌/行业/售后物流未查"
  ].join(" · ") + ` · 无证据基线 ${SG.baseline}，证据加分上限 ${SG.evidenceCap}，封顶 ${SR.dims.signal.max}`;

  let staticScore = roundHalf(Math.min(100,
    reachPts + decisionPts + productPts + channelPts + scalePts + signalPts + customsPts));
  if (isCompetitor) staticScore = Math.min(staticScore, SR.competitorCap); // 同行封顶：不入库、不进关键库

  const tracking = row.email_tracking || {};
  const humanOpens = Number(tracking.open_count || 0);
  const humanClicks = Number(tracking.click_count || 0);
  // 动态分已取消（2026-12-10 晚用户定）：打开/点击/回复不再加分，静态满分 100 即价值分；
  // 互动状态只作展示与分库依据（已回复等回关键库），不进分数。
  const engagePts = 0;
  const engageLabel = status === "won" ? "已成交（不加分）" : status === "qualified" ? "高意向（不加分）"
    : status === "replied" ? "已回复（不加分）" : humanClicks > 0 ? `已点击 ${humanClicks} 次（不加分）`
    : humanOpens > 0 ? `已打开 ${humanOpens} 次（不加分）` : isBounced ? "退信" : "冷线索";
  const score = staticScore;
  const autoGrade = gradeOf(score, isBounced);
  const manual = String(row.quality_grade || "").trim().toUpperCase();
  const grade = ["S", "A", "B", "C"].includes(manual) ? manual : autoGrade;

  const breakdown = [
    { dim: SR.dims.reach.label, pts: reachPts, max: SR.dims.reach.max,
      detail: `${emailLabel} (+${fmtPts(emailPts)}) · 电话 ${hasPhone ? "+" + fmtPts(phonePts) : "+0"} · WhatsApp ${hasWhatsapp ? "+" + fmtPts(waPts) : "+0"} · 关键负责人直联 ${hasKeyDirect ? "+" + fmtPts(keyDirectPts) : "+0"}` },
    { dim: SR.dims.decision.label, pts: decisionPts, max: SR.dims.decision.max,
      detail: `${hasName ? `有姓名 (+${fmtPts(DE.name)})` : "缺姓名 (+0)"} · 职级：${titleLabel} (+${fmtPts(titlePts)}) · 法人${hasLegal ? "已核实" : "待核"} (+${fmtPts(legalPts)}) · 核查来源 (+${fmtPts(sourcePts)})` },
    { dim: SR.dims.product.label, pts: productPts, max: SR.dims.product.max,
      detail: `${matchedCats.length ? `对口品类：${matchedCats.join("、")}（工作服任一类对口即基分${fmtPts(PR.matched)}，不按品类叠加）` : "未标对口品类"} (+${fmtPts(catPts)}) · 标准匹配 ${hasStandard ? "+" + fmtPts(PR.standard) : "+0"} · OEM/贴牌 ${isPrivateLabel ? "+" + fmtPts(PR.privateLabel) : "+0"}` },
    { dim: SR.dims.channel.label, pts: channelPts, max: SR.dims.channel.max,
      detail: `渠道判定：${CHANNEL_VERDICT_LABEL[channelVerdict]}${channelConfidence ? "（把握" + { high: "高", medium: "中", low: "低" }[channelConfidence] + "）" : ""} ${identityLabel} (+${fmtPts(identityPts)}) · 自有品牌 ${isOwnBrand ? "+" + fmtPts(CH.ownBrand) : "+0"} · 分支/仓库 ${hasBranch ? "+" + fmtPts(CH.branch) : "+0"} · 认证 ${hasCert ? "+" + fmtPts(CH.cert) : "+0"}${isCompetitor ? ` · 同行制造商静态分封顶 ${SR.competitorCap}，不入库/不进关键库` : ""}${row.channel_basis ? " · 依据：" + String(row.channel_basis).slice(0, 120) : ""}` },
    { dim: SR.dims.scale.label, pts: roundHalf(scalePts), max: SR.dims.scale.max,
      detail: `${sizeLabel}${row.employee_range ? `（员工 ${row.employee_range}）` : ""} (+${fmtPts(scalePts)}) · ${customsLabel}` },
    { dim: SR.dims.signal.label, pts: signalPts, max: SR.dims.signal.max, detail: signalDetail }
  ];

  const breakthrough = evaluateBreakthrough(row, { email, isDirectEmail, isProcurementEmail, isGenericEmail, titleTier });
  // 价值占 100%（2026-12-10 晚用户定）：取消综合分，按价值分排名入库，价值 ≥80 进关键库；
  // 突破分只记录展示、不算分、不进排名（is_double_high 仅作展示标签）。
  return {
    ...row,
    ...breakthrough,
    priority_score: score,
    is_double_high: score >= SR.doubleHigh.value && breakthrough.breakthrough_score >= SR.doubleHigh.breakthrough,
    muse_channel: channel,
    company_size: companySize,
    customs_import_count_12m: customsCount,
    customs_status: customsStatus,
    product_tags: inferTags(row),
    quality_score: score,
    static_score: staticScore,
    engage_score: engagePts,
    quality_grade: grade,
    quality_manual: manual,
    score_breakdown: breakdown,
    is_corp_email: isCorpEmail,
    is_direct_email: isDirectEmail || isProcurementEmail,
    has_contact: hasName,
    is_private_label: !isCompetitor && (isPrivateLabel || channelVerdict === "brand"),
    channel_verdict: channelVerdict,
    channel_confidence: channelConfidence,
    is_competitor: isCompetitor,
    // 归属按规则现算（与存量重算同口径）：DB 旧值未刷新时列表/统计也立即按新规则显示
    lead_library: resolveLeadLibrary(row, { quality_score: score }),
    email_tracking: {
      tracked_sent: Number(tracking.tracked_sent || 0),
      open_count: humanOpens,
      machine_open_count: Number(tracking.machine_open_count || 0),
      click_count: humanClicks,
      first_open_at: tracking.first_open_at || "",
      last_open_at: tracking.last_open_at || "",
      last_click_at: tracking.last_click_at || ""
    },
    opened_no_reply: humanOpens > 0 && !["replied", "qualified", "won", "bounced", "archived"].includes(status),
    key_person_status: keyStatus,
    completeness: leadCompleteness(row)
  };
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

function cleanStr(val, max = 300) {
  return String(val ?? "").trim().slice(0, max);
}

function normalizeEmail(val) {
  const s = String(val ?? "").trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) ? s.slice(0, 180) : "";
}

function normalizeWebsite(val) {
  const s = String(val ?? "").trim();
  if (!s) return "";
  if (/^https?:\/\//i.test(s)) return s.slice(0, 300);
  if (/^[a-z0-9.-]+\.[a-z]{2,}/i.test(s)) return ("https://" + s).slice(0, 300);
  return "";
}

function extractHost(urlStr) {
  try {
    return new URL(urlStr).hostname.replace(/^www\./i, "").toLowerCase();
  } catch {
    return "";
  }
}

function escapeCsvCell(val) {
  const s = val == null ? "" : String(val);
  if (/[",\r\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
  return s;
}

export async function onRequestGet(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const status = (url.searchParams.get("status") || "").trim();
  const country = (url.searchParams.get("country") || "").trim();
  const source = (url.searchParams.get("source") || "").trim();
  const channel = (url.searchParams.get("channel") || "").trim().toLowerCase();
  const owner = (url.searchParams.get("owner") || "").trim();
  const quality = (url.searchParams.get("quality") || "").trim().toUpperCase();
  const sizeFilter = normalizeCompanySize(url.searchParams.get("size") || "");
  const hasSizeFilter = Boolean((url.searchParams.get("size") || "").trim());
  const corpEmailOnly = url.searchParams.get("corpEmail") === "1";
  const directEmailOnly = url.searchParams.get("directEmail") === "1";
  const hasContactOnly = url.searchParams.get("hasContact") === "1";
  const privateLabelOnly = url.searchParams.get("privateLabel") === "1";
  const verdictParam = (url.searchParams.get("channelVerdict") || "").trim();
  const verdictFilter = verdictParam ? normalizeChannelVerdict(verdictParam) : "";
  const excludeCompetitor = url.searchParams.get("excludeCompetitor") === "1";
  const openedNoReplyOnly = url.searchParams.get("openedNoReply") === "1";
  const dueOnly = url.searchParams.get("dueOnly") === "1";
  const sort = (url.searchParams.get("sort") || "quality").trim();
  const q = (url.searchParams.get("q") || "").trim();
  const format = (url.searchParams.get("format") || "").trim();
  const libraryParam = (url.searchParams.get("library") || "").trim().toLowerCase();
  const libraryFilter = ["scraped", "key", "sent"].includes(libraryParam) ? libraryParam : "";
  const limit = Math.max(1, Math.min(1000, Number(url.searchParams.get("limit")) || 1000));
  const offset = Math.max(0, Number(url.searchParams.get("offset")) || 0);
  await ensureLeadLibraries(env);
  const currentUser = (context.data && context.data.user) || CRM_USERS[0];
  const today = new Date().toISOString().slice(0, 10);

  let sql = `SELECT id, company, contact, contact_title, email, phone, whatsapp, website, country, language, business_type, product_tags, source, muse_channel, owner, status, quality_grade, estimated_amount, currency, next_action, lost_reason, company_size, employee_range, size_basis, customs_import_count_12m, customs_last_import_at, customs_source, customs_status, lead_library, lead_library_manual, upstream_partners, downstream_customers, customs_origin_countries, customs_main_suppliers, customs_volume, customs_detail, legal_representative, key_person_name, key_person_title, key_person_email, key_person_phone, key_person_source, key_person_status, key_person_note, channel_verdict, channel_basis, channel_confidence, breakthrough_score, has_own_factory, imports_from_china, pain_points, breakthrough_notes, founded_year, branch_count, has_ecommerce, expansion_signals, next_follow_at, last_emailed_at, email_count, do_not_contact, notes, created_at, updated_at FROM crm_leads WHERE 1=1`;
  const binds = [];

  if (libraryFilter) {
    sql += ` AND lead_library = ?`;
    binds.push(libraryFilter);
  }
  if (status && VALID_STATUS.has(status)) {
    sql += ` AND status = ?`;
    binds.push(status);
  }
  if (country) {
    sql += ` AND lower(country) = lower(?)`;
    binds.push(country);
  }
  if (source) {
    sql += ` AND source = ?`;
    binds.push(source);
  }
  if (owner && VALID_OWNERS.has(owner)) {
    sql += ` AND owner = ?`;
    binds.push(owner);
  }
  if (hasSizeFilter) {
    sql += ` AND COALESCE(NULLIF(company_size,''),'unknown') = ?`;
    binds.push(sizeFilter);
  }
  if (q) {
    sql += ` AND (company LIKE ? OR contact LIKE ? OR contact_title LIKE ? OR email LIKE ? OR country LIKE ? OR business_type LIKE ? OR product_tags LIKE ? OR notes LIKE ? OR size_basis LIKE ? OR customs_source LIKE ? OR upstream_partners LIKE ? OR downstream_customers LIKE ? OR customs_detail LIKE ? OR customs_main_suppliers LIKE ? OR legal_representative LIKE ? OR key_person_name LIKE ? OR key_person_title LIKE ? OR channel_basis LIKE ?)`;
    const like = `%${q}%`;
    binds.push(...Array(18).fill(like));
  }
  const countSql = sql.replace(/^SELECT .*? FROM/, "SELECT COUNT(*) AS n FROM");
  sql += ` ORDER BY id DESC LIMIT ${limit} OFFSET ${offset}`;

  try {
    const stmt = env.DB.prepare(sql);
    const { results } = binds.length ? await stmt.bind(...binds).all() : await stmt.all();
    let totalFiltered = null;
    if (offset === 0 && (results || []).length < limit) {
      totalFiltered = (results || []).length;
    } else {
      try { const c = binds.length ? await env.DB.prepare(countSql).bind(...binds).first() : await env.DB.prepare(countSql).first(); totalFiltered = Number(c && c.n || 0); } catch {}
    }
    const trackMap = await leadTrackingMap(env, (results || []).map((r) => r.id));
    let items = (results || []).map((r) => evaluateLeadQuality({ ...r, email_tracking: trackMap.get(r.id) || {} }));

    if (quality === "SA") {
      items = items.filter((it) => it.quality_grade === "S" || it.quality_grade === "A");
    } else if (["S", "A", "B", "C"].includes(quality)) {
      items = items.filter((it) => it.quality_grade === quality);
    }
    if (channel) items = items.filter((it) => it.muse_channel === channel);
    if (corpEmailOnly) items = items.filter((it) => it.is_corp_email);
    if (directEmailOnly) items = items.filter((it) => it.is_direct_email);
    if (hasContactOnly) items = items.filter((it) => it.has_contact);
    if (privateLabelOnly) items = items.filter((it) => it.is_private_label);
    if (verdictFilter) items = items.filter((it) => it.channel_verdict === verdictFilter);
    if (excludeCompetitor) items = items.filter((it) => !it.is_competitor);
    if (openedNoReplyOnly) items = items.filter((it) => it.opened_no_reply);
    if (dueOnly) {
      items = items.filter((it) => it.next_follow_at && it.next_follow_at <= today && !["won", "archived", "bounced"].includes(it.status));
    }

    if (sort === "quality" || sort === "composite" || !sort) {
      // 按价值分（默认，价值占100%；composite 为旧参数兼容，按价值排）
      items.sort((a, b) => (b.quality_score - a.quality_score) || (Number(b.is_double_high) - Number(a.is_double_high)) || (b.id - a.id));
    } else if (sort === "priority") {
      // 重点攻坚展示标签优先（价值≥SCORE_RULES.doubleHigh.value 且突破记录≥doubleHigh.breakthrough），同组内按价值分
      items.sort((a, b) => (Number(b.is_double_high) - Number(a.is_double_high)) || (b.quality_score - a.quality_score) || (b.id - a.id));
    } else if (sort === "breakthrough") {
      items.sort((a, b) => (b.breakthrough_score - a.breakthrough_score) || (b.quality_score - a.quality_score) || (b.id - a.id));
    } else if (sort === "urgent") {
      items.sort((a, b) => {
        const aDue = a.next_follow_at && a.next_follow_at <= today && !["won", "archived", "bounced"].includes(a.status) ? 1 : 0;
        const bDue = b.next_follow_at && b.next_follow_at <= today && !["won", "archived", "bounced"].includes(b.status) ? 1 : 0;
        if (bDue !== aDue) return bDue - aDue;
        if (a.next_follow_at && b.next_follow_at && a.next_follow_at !== b.next_follow_at) {
          return a.next_follow_at < b.next_follow_at ? -1 : 1;
        }
        return (b.quality_score - a.quality_score) || (b.id - a.id);
      });
    }

    if (format === "csv") {
      const headers = ["ID", "公司名称", "联系人", "职位", "邮箱", "电话", "WhatsApp", "官网", "国家", "语言", "业务类型", "品类标签", "来源", "获客途径", "负责人", "等级", "价值分", "状态", "预计金额", "币种", "下一步动作", "丢单/搁置原因", "客户规模", "员工数区间", "规模判断依据", "海关近12月进口次数", "最近进口时间", "海关数据来源", "海关核查状态", "所属库", "信息完整度", "缺失信息", "法人/董事总经理", "关键负责人", "关键负责人职位", "关键负责人邮箱", "关键负责人电话", "关键负责人来源", "关键负责人核查状态", "关键负责人备注", "渠道判定", "判定依据", "把握程度", "突破记录分(不计分)", "重点攻坚(展示)", "现成痛点", "是否从中国进口", "是否有自有工厂", "突破依据备注", "上游供应商/合作方", "下游客户/渠道", "海关主要来源国", "海关主要供应商", "海关货量/金额", "海关记录明细", "已发信数", "开发信打开次数(真人)", "开发信点击次数", "最近打开时间", "下次跟进", "备注", "创建时间"];
      const lines = [headers.map(escapeCsvCell).join(",")];
      for (const r of items) {
        lines.push([
          r.id, r.company, r.contact, r.contact_title || "", r.email, r.phone, r.whatsapp, r.website,
          r.country, r.language, r.business_type, r.product_tags || "", r.source, r.muse_channel || "",
          r.owner || "蒋子文", r.quality_grade, r.quality_score, r.status, r.estimated_amount || 0, r.currency || "USD", r.next_action || "", r.lost_reason || "",
          { large: "大", medium: "中", small: "小", unknown: "未知" }[r.company_size] || "未知", r.employee_range || "", r.size_basis || "",
          r.customs_import_count_12m, r.customs_last_import_at || "", r.customs_source || "",
          { found: "已查有记录", none: "已查无记录", not_public: "该国不公开", unchecked: "未查" }[r.customs_status] || "未查",
          r.lead_library === "key" ? "关键线索库" : r.lead_library === "sent" ? "已发信" : "抓取库",
          (r.completeness ? r.completeness.percent : 0) + "%",
          r.completeness ? r.completeness.missing.join("、") : "",
          r.legal_representative || "", r.key_person_name || "", r.key_person_title || "", r.key_person_email || "", r.key_person_phone || "", r.key_person_source || "",
          { found: "已找到", not_found: "未找到", unchecked: "未查" }[r.key_person_status] || "未查", r.key_person_note || "",
          CHANNEL_VERDICT_LABEL[r.channel_verdict] || "未判定", r.channel_basis || "", { high: "高", medium: "中", low: "低" }[r.channel_confidence] || "",
          r.breakthrough_score, r.is_double_high ? "重点攻坚" : "", r.pain_points || "", { yes: "是", no: "否", unknown: "未知" }[r.imports_from_china] || "未知", { yes: "有", no: "无", unknown: "未知" }[r.has_own_factory] || "未知", r.breakthrough_notes || "",
          r.upstream_partners || "", r.downstream_customers || "", r.customs_origin_countries || "", r.customs_main_suppliers || "", r.customs_volume || "", r.customs_detail || "",
          r.email_count, r.email_tracking ? r.email_tracking.open_count : 0, r.email_tracking ? r.email_tracking.click_count : 0,
          r.email_tracking ? r.email_tracking.last_open_at : "", r.next_follow_at, r.notes, r.created_at
        ].map(escapeCsvCell).join(","));
      }
      return new Response("\uFEFF" + lines.join("\r\n"), {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="wildgeese-leads-${today}.csv"`,
          "Cache-Control": "no-store"
        }
      });
    }

    // D1 读取量优化：无筛选且列表已拉回整表时，统计直接复用列表结果，
    // 不再全表扫第二遍 + 第二次查追踪表。
    const reuseAll = !binds.length && offset === 0 && (results || []).length < limit
      && !quality && !channel && !corpEmailOnly && !directEmailOnly && !hasContactOnly
      && !privateLabelOnly && !verdictFilter && !excludeCompetitor && !openedNoReplyOnly && !dueOnly;
    let allRawRows;
    let allRows;
    if (reuseAll) {
      allRawRows = results || [];
      allRows = items;
    } else {
      const allRes = await env.DB.prepare(
        `SELECT id, status, country, next_follow_at, email, contact, contact_title, phone, whatsapp, business_type, product_tags, source, muse_channel, email_count, notes, website, quality_grade, company_size, employee_range, customs_import_count_12m, customs_status, lead_library, lead_library_manual, upstream_partners, downstream_customers, customs_origin_countries, customs_main_suppliers, customs_volume, customs_detail, legal_representative, key_person_name, key_person_title, key_person_email, key_person_phone, key_person_source, key_person_status, channel_verdict, channel_basis, channel_confidence, breakthrough_score, has_own_factory, imports_from_china, pain_points, breakthrough_notes, founded_year, branch_count, has_ecommerce, expansion_signals, estimated_amount, currency FROM crm_leads`
      ).all();
      allRawRows = allRes.results || [];
      const allTrackMap = await leadTrackingMap(env, allRawRows.map((r) => r.id));
      allRows = allRawRows.map((r) => evaluateLeadQuality({ ...r, email_tracking: allTrackMap.get(r.id) || {} }));
    }
    // 存量回算：突破分落库（与现算不一致才更新，首次打开列表自动补齐 102 家存量）
    try {
      const storedById = new Map(allRawRows.map((r) => [r.id, Number(r.breakthrough_score)]));
      const updates = allRows
        .filter((r) => storedById.get(r.id) !== r.breakthrough_score)
        .map((r) => env.DB.prepare(`UPDATE crm_leads SET breakthrough_score = ? WHERE id = ?`).bind(r.breakthrough_score, r.id));
      await runBatched(env, updates, "breakthrough-writeback");
    } catch (e) {
      console.error("[breakthrough-writeback] 突破分回写失败", String(e && e.message || e));
    }
    const stats = {
      total: allRows.length,
      newCount: 0,
      emailedCount: 0,
      sentCount: 0,
      repliedCount: 0,
      bouncedCount: 0,
      dueFollowCount: 0,
      qualitySCount: 0,
      qualityACount: 0,
      qualitySACount: 0, scrapedCount: 0, keyCount: 0, sentLibraryCount: 0, competitorCount: 0, openedNoReplyCount: 0, doubleHighCount: 0
    };
    const countryMap = {};
    const channelMap = {};
    for (const r of allRows) {
      if (Number(r.email_count) > 0) stats.sentCount += 1;
      if (r.status === "new") stats.newCount += 1;
      else if (r.status === "emailed") stats.emailedCount += 1;
      else if (r.status === "bounced") stats.bouncedCount += 1;
      else if (r.status === "replied" || r.status === "qualified" || r.status === "won") stats.repliedCount += 1;

      // 关键线索只算关键库内（未发关键 + 已回复等真实客户）；已发未回复在已发信库单独计
      if (r.lead_library === "key") stats.keyCount += 1;
      else if (r.lead_library === "sent") stats.sentLibraryCount += 1;
      else stats.scrapedCount += 1;
      if (r.is_competitor) stats.competitorCount += 1;
      if (r.opened_no_reply) stats.openedNoReplyCount += 1;
      if (r.is_double_high) stats.doubleHighCount += 1;
      if (r.quality_grade === "S") stats.qualitySCount += 1;
      if (r.quality_grade === "A") stats.qualityACount += 1;
      if (r.quality_grade === "S" || r.quality_grade === "A") stats.qualitySACount += 1;

      if (r.next_follow_at && r.next_follow_at <= today && !["won", "archived", "bounced"].includes(r.status)) {
        stats.dueFollowCount += 1;
      }
      if (r.country) {
        countryMap[r.country] = (countryMap[r.country] || 0) + 1;
      }
      if (r.muse_channel) {
        channelMap[r.muse_channel] = (channelMap[r.muse_channel] || 0) + 1;
      }
    }
    const countries = Object.entries(countryMap)
      .sort((a, b) => b[1] - a[1])
      .map(([name, count]) => ({ name, count }));

    let recentRuns = [];
    try {
      const runsRes = await env.DB.prepare(
        `SELECT id, operator, target_market, target_count, min_score, inserted, skipped, filtered_low_score, avg_score, channel_breakdown, created_at
         FROM crm_muse_runs ORDER BY id DESC LIMIT 6`
      ).all();
      recentRuns = (runsRes.results || []).map((run) => {
        let channels = {};
        try { channels = JSON.parse(run.channel_breakdown || "{}"); } catch {}
        return { ...run, channels };
      });
    } catch {}

    // #7 高意向管道金额（按币种）+ #8 渠道效果：由已拉回的 allRows 内存聚合，
    // 不再各扫一遍 crm_leads（D1 读取量优化）；#15 场景回复率仍 SQL 聚合。
    let pipeline = [], channelEffectiveness = [], templateStats = [];
    try {
      const pipeMap = {};
      const chanMap = {};
      for (const r of allRows) {
        if (r.status === "qualified") {
          const cur = String(r.currency || "").trim() || "USD";
          const m = pipeMap[cur] = pipeMap[cur] || { currency: cur, n: 0, amount: 0 };
          m.n += 1; m.amount += Number(r.estimated_amount || 0);
        }
        const ch = normalizeChannel(r.muse_channel, r.source) || "manual";
        const m = chanMap[ch] = chanMap[ch] || { channel: ch, total: 0, emailed: 0, replied: 0, qualified: 0, won: 0 };
        m.total += 1;
        if (Number(r.email_count) > 0) m.emailed += 1;
        if (["replied","qualified","won"].includes(r.status)) m.replied += 1;
        if (r.status === "qualified") m.qualified += 1;
        if (r.status === "won") m.won += 1;
      }
      pipeline = Object.values(pipeMap);
      channelEffectiveness = Object.values(chanMap).sort((a,b)=>b.total-a.total).map(m=>({...m,
        replyRate: m.emailed ? Math.round(m.replied/m.emailed*100) : 0,
        qualifiedRate: m.total ? Math.round(m.qualified/m.total*100) : 0,
        wonRate: m.total ? Math.round(m.won/m.total*100) : 0 }));
    } catch {}
    try {
      await ensureColumns(env, [["crm_email_logs","stage","TEXT DEFAULT ''"]]);
      const tr = await env.DB.prepare(`SELECT COALESCE(NULLIF(l.stage,''),'intro') AS stage, COUNT(*) AS sent, COUNT(DISTINCT CASE WHEN ld.status IN ('replied','qualified','won') THEN l.lead_id END) AS replied_leads FROM crm_email_logs l LEFT JOIN crm_leads ld ON ld.id=l.lead_id GROUP BY stage`).all();
      templateStats = (tr.results || []).map(r=>({...r, replyRate: r.sent ? Math.round(r.replied_leads/r.sent*100) : 0}));
    } catch {}

    return jsonResponse({
      ok: true,
      items,
      pagination: { limit, offset, returned: items.length, totalFiltered, truncated: totalFiltered !== null && offset + items.length < totalFiltered },
      pipeline, channelEffectiveness, templateStats,
      stats,
      countries,
      channelStats: channelMap,
      recentRuns,
      currentUser,
      users: CRM_USERS,
      scoreRules: publicScoreRules()
    });
  } catch (e) {
    return jsonResponse({ ok: false, error: "server_error", message: "服务器处理失败：" + String(e && e.message || e), detail: String(e && e.message || e) }, 500);
  }
}

// 抓取库存量清理（用户 2026-12-10 确认清理 283 家）：只删仍在抓取库、未发信、
// 未回复/非高意向/未成交/非退信、非官网询盘转入的线索。执行前先强制分库重算，
// 价值 ≥80 的先升关键库、已发信的先转已发信库，绝不误删关键/已发信客户。
const CLEANUP_SCRAPED_WHERE = `lead_library = 'scraped'
  AND COALESCE(email_count, 0) = 0
  AND COALESCE(last_emailed_at, '') = ''
  AND status NOT IN ('emailed', 'replied', 'qualified', 'won', 'bounced')
  AND COALESCE(source, '') NOT IN ('website_inquiry', 'subscriber')
  AND COALESCE(muse_channel, '') NOT IN ('inquiry', 'subscriber')`;
export async function cleanupScrapedLeads(env, dryRun, extraProtectedIds = []) {
  // 先快照当前关键/已发信库的 id：即使重算时分数变化把某家暂时降到抓取库，
  // 本次清理也绝不删它（只删清理前就在抓取库的存量）。
  await ensureColumns(env, LEAD_EXTRA);
  let protectedIds = [];
  try {
    const prot = await env.DB.prepare(
      `SELECT id FROM crm_leads WHERE lead_library IN ('key', 'sent')`).all();
    protectedIds = (prot.results || []).map((r) => Number(r.id)).filter((n) => Number.isInteger(n) && n > 0);
    // 预览时快照的关键/已发信 id 由前端带回执行请求：预览触发的重算即使把某家
    // 暂时降到抓取库，执行时也仍受保护，不会被顺手删掉。
    for (const n of extraProtectedIds) if (Number.isInteger(n) && n > 0 && !protectedIds.includes(n)) protectedIds.push(n);
  } catch (e) {
    // 快照失败时不能继续删：否则关键/已发信客户失去保护。以前这里静默吞掉。
    console.error("[cleanup-scraped] 保护名单快照失败，中止清理", String(e && e.message || e));
    throw new Error("保护名单读取失败，已中止清理：" + String(e && e.message || e));
  }
  await ensureLeadLibraries(env, true);
  const where = CLEANUP_SCRAPED_WHERE
    + (protectedIds.length ? ` AND id NOT IN (${protectedIds.join(",")})` : "");
  const countRow = await env.DB.prepare(
    `SELECT COUNT(*) AS n FROM crm_leads WHERE ${where}`).first();
  const deletable = Number(countRow && countRow.n || 0);
  let deleted = 0;
  if (!dryRun && deletable > 0) {
    // 两条删除放进一个 batch（同一事务），避免只删了发信记录、线索没删的半截状态
    const res = await env.DB.batch([
      env.DB.prepare(`DELETE FROM crm_email_logs WHERE lead_id IN (SELECT id FROM crm_leads WHERE ${where})`),
      env.DB.prepare(`DELETE FROM crm_leads WHERE ${where}`)
    ]);
    const last = res && res[1];
    deleted = (last && last.meta && last.meta.changes) || 0;
  }
  const libs = await env.DB.prepare(
    `SELECT lead_library, COUNT(*) AS n FROM crm_leads GROUP BY lead_library`).all();
  const libraryCounts = { scraped: 0, key: 0, sent: 0 };
  for (const r of libs.results || []) {
    const lib = normalizeLeadLibrary(r.lead_library, "");
    libraryCounts[lib] = (libraryCounts[lib] || 0) + Number(r.n || 0);
  }
  return { deletable, deleted, libraryCounts, protectedIds };
}

export async function onRequestPost(context) {
  const { request, env } = context;
  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ ok: false, error: "invalid_json" }, 400);
  }

  // 抓取库清理：{ action: "cleanup_scraped", dryRun: true } 先报可删家数；
  // 真删必须带 confirm: "cleanup_scraped"，防误触。只删抓取库未发信存量（见 cleanupScrapedLeads）。
  if (body && body.action === "cleanup_scraped") {
    try {
      const dryRun = body.dryRun !== false;
      if (!dryRun && body.confirm !== "cleanup_scraped") {
        return jsonResponse({ ok: false, error: "confirm_required", message: "清理抓取库需要确认" }, 400);
      }
      const extraProtected = Array.isArray(body.protectedIds)
        ? body.protectedIds.map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 2000) : [];
      const result = await cleanupScrapedLeads(env, dryRun, extraProtected);
      return jsonResponse({ ok: true, dryRun, ...result });
    } catch (e) {
      return jsonResponse({ ok: false, error: "server_error", message: "清理抓取库失败：" + String(e && e.message || e) }, 500);
    }
  }

  const rawList = Array.isArray(body && body.items) ? body.items : [body];
  if (!rawList.length || rawList.length > 500) {
    return jsonResponse({ ok: false, error: "invalid_batch_size" }, 400);
  }

  // 深挖更新不改库归属：重算前先快照各线索当前库，更新时按快照保留
  // （补全可能让分数波动、清邮箱降分，不能因此把关键线索降级/已发信挪库）。
  const preUpdateLibraries = new Map();
  const bodyIsUpdate = body && (body.update === true || body.mode === "update" || body.import_mode === "update"
    || (Array.isArray(body.items) && body.items.some((it) => it && (it.update === true || it._update === true || it.mode === "update"))));
  if (bodyIsUpdate) {
    try {
      await ensureColumns(env, LEAD_EXTRA);
      const snap = await env.DB.prepare(`SELECT id, lead_library FROM crm_leads`).all();
      for (const r of snap.results || []) preUpdateLibraries.set(r.id, String(r.lead_library || ""));
    } catch {}
  }
  await ensureLeadLibraries(env, true);
  const currentUser = (context.data && context.data.user) || CRM_USERS[0];
  const defaultSource = cleanStr(body && body.source, 60) || "manual";
  const defaultOwner = body && body.owner ? resolveCrmUser(body.owner).name : currentUser.name;
  const minScore = Math.max(0, Math.min(100, Number(body && body.minScore) || 0));
  const targetMarket = cleanStr(body && body.targetMarket, 120);
  const targetCount = Number(body && body.targetCount) || 0;

  let inserted = 0;
  let updated = 0;
  let updateNotFound = 0;
  const updatedIds = [];
  const updateNotFoundCompanies = [];
  let skipped = 0;
  let filteredLowScore = 0;
  let filteredBelowKey = 0;
  let filteredCompetitor = 0;
  let scoreSum = 0;
  const createdIds = [];
  const channelCounts = {};
  const libraryCounts = { scraped: 0, key: 0, sent: 0 };

  try {
    // Load existing emails & hosts once for fast, accurate global dedupe
    // 深挖补全更新要按 email/company 匹配存量并合并字段，一并把可补全列读出来
    const existingRes = await env.DB.prepare(
      `SELECT id, company, contact, contact_title, email, phone, whatsapp, website, country, language, business_type, product_tags, source, muse_channel, status, quality_grade, company_size, employee_range, size_basis, customs_import_count_12m, customs_last_import_at, customs_source, customs_status, lead_library, lead_library_manual, upstream_partners, downstream_customers, customs_origin_countries, customs_main_suppliers, customs_volume, customs_detail, legal_representative, key_person_name, key_person_title, key_person_email, key_person_phone, key_person_source, key_person_status, key_person_note, channel_verdict, channel_basis, channel_confidence, breakthrough_score, has_own_factory, imports_from_china, pain_points, breakthrough_notes, founded_year, branch_count, has_ecommerce, expansion_signals, email_count, last_emailed_at, notes FROM crm_leads`
    ).all();
    const existingEmails = new Set();
    const existingHosts = new Set();
    const existingCompanyCountry = new Set();
    const companyKey = (company, country) => `${String(company || "").trim().toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]+/g, "")}|${String(country || "").trim().toLowerCase()}`;
    const existingByEmail = new Map();
    const existingByCompany = new Map();
    for (const row of existingRes.results || []) {
      const rowEmail = String(row.email || "").trim().toLowerCase();
      if (rowEmail) { existingEmails.add(rowEmail); existingByEmail.set(rowEmail, row); }
      if (row.website) {
        const h = extractHost(row.website);
        if (h) existingHosts.add(h);
      }
      if (row.company) {
        existingCompanyCountry.add(companyKey(row.company, row.country));
        const ck = companyKey(row.company, "");
        if (!existingByCompany.has(ck)) existingByCompany.set(ck, []);
        existingByCompany.get(ck).push(row);
      }
    }
    const bodyUpdateMode = body && (body.update === true || body.mode === "update" || body.import_mode === "update");

    for (const raw of rawList) {
      if (!raw || typeof raw !== "object") { skipped += 1; continue; }
      const company = cleanStr(raw.company || raw.companyName || raw.name, 200);
      if (!company) { skipped += 1; continue; }

      const email = normalizeEmail(raw.email);
      const website = normalizeWebsite(raw.website || raw.sourceUrl || raw.url);
      const host = website ? extractHost(website) : "";
      const contact = cleanStr(raw.contact || raw.contactName, 120);
      const contactTitle = cleanStr(raw.contact_title || raw.contactTitle || raw.title, 120);
      const phone = cleanStr(raw.phone, 80);
      const whatsapp = cleanStr(raw.whatsapp, 80);
      const country = cleanStr(raw.country, 80);
      const language = inferLanguageFromCountry(country, raw.language || raw.lang);
      const businessType = cleanStr(raw.business_type || raw.businessType || raw.business, 200);
      const productTags = cleanStr(raw.product_tags || raw.productTags || raw.tags, 200);
      const source = cleanStr(raw.source, 60) || defaultSource;
      const museChannel = normalizeChannel(raw.muse_channel || raw.channel || body.channel, source);
      const owner = raw.owner ? resolveCrmUser(raw.owner).name : defaultOwner;
      const status = VALID_STATUS.has(raw.status) ? raw.status : "new";
      const nextFollowAt = cleanStr(raw.next_follow_at || raw.nextFollowAt, 30);
      const notes = cleanStr(raw.notes || raw.remark, 2000);
      const estAmount = Math.max(0, Number(raw.estimated_amount ?? raw.estimatedAmount) || 0);
      const currency = cleanStr(raw.currency, 8).toUpperCase() || "USD";
      const nextAction = cleanStr(raw.next_action || raw.nextAction, 200);
      const lostReason = cleanStr(raw.lost_reason || raw.lostReason, 200);
      const companySize = normalizeCompanySize(raw.company_size || raw.companySize || raw.size);
      const employeeRange = cleanStr(raw.employee_range || raw.employeeRange, 60);
      const sizeBasis = cleanStr(raw.size_basis || raw.sizeBasis, 500);
      const customsCount = normalizeCustomsCount(raw.customs_import_count_12m ?? raw.customsImportCount12m ?? raw.customs_count, raw.customs_status || raw.customsStatus);
      const customsStatus = normalizeCustomsStatus(raw.customs_status || raw.customsStatus, customsCount);
      const customsLastImportAt = cleanStr(raw.customs_last_import_at || raw.customsLastImportAt, 30);
      const customsSource = cleanStr(raw.customs_source || raw.customsSource, 300);
      const upstreamPartners = cleanStr(raw.upstream_partners || raw.upstreamPartners || raw.upstream, 1000);
      const downstreamCustomers = cleanStr(raw.downstream_customers || raw.downstreamCustomers || raw.downstream, 1000);
      const customsOriginCountries = cleanStr(raw.customs_origin_countries || raw.customsOriginCountries, 300);
      const customsMainSuppliers = cleanStr(raw.customs_main_suppliers || raw.customsMainSuppliers, 500);
      const customsVolume = cleanStr(raw.customs_volume || raw.customsVolume, 300);
      const customsDetail = cleanStr(raw.customs_detail || raw.customsDetail, 2000);
      const legalRepresentative = cleanStr(raw.legal_representative || raw.legalRepresentative, 200);
      const keyPersonName = cleanStr(raw.key_person_name || raw.keyPersonName, 120);
      const keyPersonTitle = cleanStr(raw.key_person_title || raw.keyPersonTitle, 160);
      const keyPersonEmail = normalizeEmail(raw.key_person_email || raw.keyPersonEmail);
      const keyPersonPhone = cleanStr(raw.key_person_phone || raw.keyPersonPhone, 80);
      const keyPersonSource = cleanStr(raw.key_person_source || raw.keyPersonSource, 500);
      const keyPersonStatus = normalizeKeyPersonStatus(raw.key_person_status || raw.keyPersonStatus, keyPersonName);
      const keyPersonNote = cleanStr(raw.key_person_note || raw.keyPersonNote, 500);
      const channelVerdict = normalizeChannelVerdict(raw.channel_verdict || raw.channelVerdict);
      const channelBasis = cleanStr(raw.channel_basis || raw.channelBasis, 1000);
      const channelConfidence = normalizeChannelConfidence(raw.channel_confidence || raw.channelConfidence);
      const hasOwnFactory = normalizeTriState(raw.has_own_factory ?? raw.hasOwnFactory);
      const importsFromChina = normalizeTriState(raw.imports_from_china ?? raw.importsFromChina);
      const painPoints = cleanStr(raw.pain_points || raw.painPoints, 1000);
      const breakthroughNotes = cleanStr(raw.breakthrough_notes || raw.breakthroughNotes, 1000);
      const foundedYear = Math.max(0, Math.min(2100, Math.round(Number(raw.founded_year ?? raw.foundedYear) || 0)));
      const branchCount = Math.max(0, Math.min(10000, Math.round(Number(raw.branch_count ?? raw.branchCount) || 0)));
      const hasEcommerce = normalizeTriState(raw.has_ecommerce ?? raw.hasEcommerce);
      const expansionSignals = cleanStr(raw.expansion_signals || raw.expansionSignals, 500);

      // 深挖补全更新（2026-12-10 用户定）：条目带 update 标记（或整批 update/mode=update）时，
      // 按 email 优先、company（+country，如提供）次之匹配存量，只合并补全字段：
      // 不新建、不改发信状态/跟进/负责人/库归属，空值不覆盖已有值，notes/info_sources 并入去重；
      // 显式修正用 clear_email / clear_key_person_email / clear_fields:["email",...]，或 new_email 换邮箱。
      // 匹配不到只计数汇报，绝不顺手新建（避免深挖文件把已清理客户又塞回来）。
      const isUpdateItem = bodyUpdateMode || raw.update === true || raw._update === true
        || raw.mode === "update" || raw.import_mode === "update";
      if (isUpdateItem) {
        let target = email ? existingByEmail.get(email) : null;
        if (!target) {
          const cands = existingByCompany.get(companyKey(company, "")) || [];
          const filtered = country
            ? cands.filter((r) => String(r.country || "").trim().toLowerCase() === country.toLowerCase())
            : cands;
          if (filtered.length === 1) target = filtered[0];
        }
        if (!target) {
          updateNotFound += 1;
          updateNotFoundCompanies.push(company);
          continue;
        }
        const merged = { ...target };
        const putText = (col, val) => { if (String(val || "").trim()) merged[col] = val; };
        putText("contact", contact); putText("contact_title", contactTitle);
        putText("phone", phone); putText("whatsapp", whatsapp);
        putText("website", website); putText("country", country);
        putText("business_type", businessType); putText("product_tags", productTags);
        putText("employee_range", employeeRange); putText("size_basis", sizeBasis);
        putText("customs_last_import_at", customsLastImportAt);
        putText("customs_source", customsSource);
        putText("upstream_partners", upstreamPartners);
        putText("downstream_customers", downstreamCustomers);
        putText("customs_origin_countries", customsOriginCountries);
        putText("customs_main_suppliers", customsMainSuppliers);
        putText("customs_volume", customsVolume);
        putText("customs_detail", customsDetail);
        putText("legal_representative", legalRepresentative);
        putText("key_person_name", keyPersonName);
        putText("key_person_title", keyPersonTitle);
        putText("key_person_email", keyPersonEmail);
        putText("key_person_phone", keyPersonPhone);
        putText("key_person_note", keyPersonNote);
        putText("channel_basis", channelBasis);
        putText("pain_points", painPoints);
        putText("breakthrough_notes", breakthroughNotes);
        putText("expansion_signals", expansionSignals);
        if (foundedYear) merged.founded_year = foundedYear;
        if (branchCount) merged.branch_count = branchCount;
        if (hasEcommerce !== "unknown") merged.has_ecommerce = hasEcommerce;
        // 枚举/三态：只有明确结论才覆盖，unknown/unchecked 不冲掉已核实值
        if (companySize !== "unknown") merged.company_size = companySize;
        if (customsStatus !== "unchecked") merged.customs_status = customsStatus;
        if (raw.customs_import_count_12m !== undefined || raw.customsImportCount12m !== undefined || raw.customs_count !== undefined) {
          if (customsCount >= 0) merged.customs_import_count_12m = customsCount;
        }
        if (channelVerdict !== "unknown") merged.channel_verdict = channelVerdict;
        if (channelConfidence) merged.channel_confidence = channelConfidence;
        if (hasOwnFactory !== "unknown") merged.has_own_factory = hasOwnFactory;
        if (importsFromChina !== "unknown") merged.imports_from_china = importsFromChina;
        if (keyPersonStatus !== "unchecked") merged.key_person_status = keyPersonStatus;
        if (merged.key_person_name) merged.key_person_status = "found";
        // notes / info_sources 并入去重（信息来源统一并到 key_person_source，前端折叠展示）
        const mergeAppend = (existing, addition, sep, max) => {
          const cur = String(existing || "").trim();
          const add = String(addition || "").trim();
          if (!add) return cur;
          if (!cur) return add.slice(0, max);
          const parts = cur.split(sep).map((x) => x.trim()).filter(Boolean);
          for (const piece of add.split(sep).map((x) => x.trim()).filter(Boolean)) {
            if (!parts.includes(piece) && !cur.includes(piece)) parts.push(piece);
          }
          return parts.join(sep).slice(0, max);
        };
        merged.notes = mergeAppend(target.notes, notes, "；", 2000);
        merged.key_person_source = mergeAppend(
          mergeAppend(target.key_person_source, keyPersonSource, " ; ", 2000),
          cleanStr(raw.info_sources || raw.infoSources, 2000), " ; ", 2000);
        // 邮箱显式修正：clear_email 清空未验证邮箱（如聚合站猜的）；new_email 换新邮箱；
        // 按公司匹配且条目邮箱与存量不同、又不与别家冲突时，视为补全到的正确邮箱一并更新。
        const clearFields = new Set(Array.isArray(raw.clear_fields) ? raw.clear_fields.map(String) : []);
        if (raw.clear_email === true) clearFields.add("email");
        if (raw.clear_key_person_email === true) clearFields.add("key_person_email");
        const CLEARABLE = ["email", "key_person_email", "key_person_phone", "phone", "whatsapp", "website", "contact", "contact_title", "key_person_name", "key_person_title"];
        for (const col of CLEARABLE) if (clearFields.has(col)) merged[col] = "";
        const newEmail = normalizeEmail(raw.new_email || raw.newEmail);
        const candidateEmail = newEmail || (email && email !== String(target.email || "").toLowerCase() ? email : "");
        if (candidateEmail && !clearFields.has("email")) {
          const holder = existingByEmail.get(candidateEmail);
          if (!holder || holder.id === target.id) merged.email = candidateEmail;
        }
        // 重算分数落库（突破分）；库归属不改：关键库的打手动标记防补全后分数波动被降级，
        // 已发信库靠发信状态天然保留，status/next_follow_at/owner 一律不动。
        const reEvaluated = evaluateLeadQuality(merged);
        merged.breakthrough_score = reEvaluated.breakthrough_score;
        const snapshotLibrary = preUpdateLibraries.get(target.id);
        const keepLibrary = snapshotLibrary !== undefined && snapshotLibrary !== ""
          ? normalizeLeadLibrary(snapshotLibrary, target.status)
          : normalizeLeadLibrary(target.lead_library, target.status);
        const keepKeyManual = keepLibrary === "key"
          ? 1 : Number(target.lead_library_manual || 0);
        await env.DB.prepare(
          `UPDATE crm_leads SET contact=?, contact_title=?, email=?, phone=?, whatsapp=?, website=?, country=?, business_type=?, product_tags=?, company_size=?, employee_range=?, size_basis=?, customs_import_count_12m=?, customs_last_import_at=?, customs_source=?, customs_status=?, lead_library=?, lead_library_manual=?, upstream_partners=?, downstream_customers=?, customs_origin_countries=?, customs_main_suppliers=?, customs_volume=?, customs_detail=?, legal_representative=?, key_person_name=?, key_person_title=?, key_person_email=?, key_person_phone=?, key_person_source=?, key_person_status=?, key_person_note=?, channel_verdict=?, channel_basis=?, channel_confidence=?, breakthrough_score=?, has_own_factory=?, imports_from_china=?, pain_points=?, breakthrough_notes=?, founded_year=?, branch_count=?, has_ecommerce=?, expansion_signals=?, notes=?, updated_at=datetime('now') WHERE id=?`
        ).bind(
          merged.contact || "", merged.contact_title || "", merged.email || "", merged.phone || "", merged.whatsapp || "",
          merged.website || "", merged.country || "", merged.business_type || "", merged.product_tags || "",
          merged.company_size || "unknown", merged.employee_range || "", merged.size_basis || "",
          Number(merged.customs_import_count_12m ?? -1), merged.customs_last_import_at || "", merged.customs_source || "",
          merged.customs_status || "unchecked", keepLibrary, keepKeyManual,
          merged.upstream_partners || "", merged.downstream_customers || "", merged.customs_origin_countries || "",
          merged.customs_main_suppliers || "", merged.customs_volume || "", merged.customs_detail || "",
          merged.legal_representative || "", merged.key_person_name || "", merged.key_person_title || "",
          merged.key_person_email || "", merged.key_person_phone || "", merged.key_person_source || "",
          merged.key_person_status || "unchecked", merged.key_person_note || "",
          merged.channel_verdict || "unknown", merged.channel_basis || "", merged.channel_confidence || "",
          merged.breakthrough_score, merged.has_own_factory || "unknown", merged.imports_from_china || "unknown",
          merged.pain_points || "", merged.breakthrough_notes || "", Number(merged.founded_year || 0), Number(merged.branch_count || 0), merged.has_ecommerce || "unknown", merged.expansion_signals || "", merged.notes || "", target.id
        ).run();
        updated += 1;
        updatedIds.push(target.id);
        // 同步内存索引，后续条目匹配/去重用最新值
        const oldEmail = String(target.email || "").toLowerCase();
        if (oldEmail && oldEmail !== String(merged.email || "").toLowerCase()) {
          existingByEmail.delete(oldEmail); existingEmails.delete(oldEmail);
        }
        if (merged.email) {
          existingByEmail.set(String(merged.email).toLowerCase(), merged);
          existingEmails.add(String(merged.email).toLowerCase());
        }
        Object.assign(target, merged);
        continue;
      }

      // Deduplicate globally across all owners by email or normalized website host (if no email or same host with generic email)
      if (email && existingEmails.has(email)) {
        skipped += 1;
        continue;
      }
      if (host && existingHosts.has(host) && (!email || GENERIC_PREFIX_RE.test(email))) {
        skipped += 1;
        continue;
      }
      // 同公司同国家重复（换联系人邮箱/域名写法绕过上面两道时）：按公司+国家去重；
      // 同集团不同国家子公司（country 不同）不误杀
      if (existingCompanyCountry.has(companyKey(company, country))) {
        skipped += 1;
        continue;
      }

      // Evaluate quality score before insertion when minScore threshold is enforced
      const evaluated = evaluateLeadQuality({
        company, contact, contact_title: contactTitle, email, phone, whatsapp,
        website, country, language, business_type: businessType, product_tags: productTags,
        source, muse_channel: museChannel, status, email_count: 0, notes,
        company_size: companySize, employee_range: employeeRange,
        customs_import_count_12m: customsCount, customs_status: customsStatus,
        upstream_partners: upstreamPartners, downstream_customers: downstreamCustomers,
        customs_origin_countries: customsOriginCountries, customs_main_suppliers: customsMainSuppliers,
        customs_volume: customsVolume, customs_detail: customsDetail,
        legal_representative: legalRepresentative, key_person_name: keyPersonName,
        key_person_title: keyPersonTitle, key_person_email: keyPersonEmail, key_person_phone: keyPersonPhone, key_person_status: keyPersonStatus,
        channel_verdict: channelVerdict, channel_basis: channelBasis, channel_confidence: channelConfidence,
        has_own_factory: hasOwnFactory, imports_from_china: importsFromChina,
        pain_points: painPoints, breakthrough_notes: breakthroughNotes,
        founded_year: foundedYear, branch_count: branchCount, has_ecommerce: hasEcommerce, expansion_signals: expansionSignals
      });
      // 同行制造商不入库：我们自己做代工贴牌，不搜国内/目标市场代工同行；
      // 搜客与手动导入同一规则（手动单条新增也走这里，同样丢弃并计数）。
      if (channelVerdict === "competitor" && !KEY_STATUSES.has(status)) {
        filteredCompetitor += 1;
        continue;
      }
      // 只入关键库（用户 2026-12-10 定）：价值分 <80 直接丢弃不保留，不再进抓取库；
      // 显式填 key 也不能绕过。例外只有真实客户：已回复/高意向/已成交、
      // 官网询盘转入（source=website_inquiry 或 muse_channel=inquiry）。
      const isRealCustomer = KEY_STATUSES.has(status)
        || source === "website_inquiry" || museChannel === "inquiry";
      if (!isRealCustomer && evaluated.quality_score < KEY_VALUE_SCORE_THRESHOLD) {
        filteredBelowKey += 1;
        continue;
      }
      // 分库归属：已回复/高意向/成交/询盘转入自动关键库；已发信未回复（价值≥80）自动已发信库；
      // 未发信价值分≥80 自动流入关键线索库。显式填 scraped/sent 无效——
      // 未达标已在上面丢弃，达标一律关键库，发信状态为准。
      const leadLibrary = isRealCustomer ? "key"
        : status === "emailed" ? "sent"
        : "key";
      const leadLibraryManual = 0;

      if (!isRealCustomer && minScore > 0 && evaluated.quality_score < minScore) {
        filteredLowScore += 1;
        continue;
      }

      const res = await env.DB.prepare(
        `INSERT INTO crm_leads (company, contact, contact_title, email, phone, whatsapp, website, country, language, business_type, product_tags, source, muse_channel, owner, status, next_follow_at, notes, estimated_amount, currency, next_action, lost_reason, company_size, employee_range, size_basis, customs_import_count_12m, customs_last_import_at, customs_source, customs_status, lead_library, lead_library_manual, upstream_partners, downstream_customers, customs_origin_countries, customs_main_suppliers, customs_volume, customs_detail, legal_representative, key_person_name, key_person_title, key_person_email, key_person_phone, key_person_source, key_person_status, key_person_note, channel_verdict, channel_basis, channel_confidence, breakthrough_score, has_own_factory, imports_from_china, pain_points, breakthrough_notes, founded_year, branch_count, has_ecommerce, expansion_signals)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(
        company, contact, contactTitle, email, phone, whatsapp, website, country, language,
        businessType, evaluated.product_tags, source, museChannel, owner, status, nextFollowAt, notes, estAmount, currency, nextAction, lostReason,
        companySize, employeeRange, sizeBasis, customsCount, customsLastImportAt, customsSource, customsStatus,
        leadLibrary, leadLibraryManual, upstreamPartners, downstreamCustomers, customsOriginCountries, customsMainSuppliers, customsVolume, customsDetail,
        legalRepresentative, keyPersonName, keyPersonTitle, keyPersonEmail, keyPersonPhone, keyPersonSource, keyPersonStatus, keyPersonNote, channelVerdict, channelBasis, channelConfidence,
        // 落库保存搜客填写的原始三态（unknown 就存 unknown），不要把后端推断值写成已确认事实，
        // 否则「估算待核实」标记会丢失、后续重算口径漂移
        evaluated.breakthrough_score, hasOwnFactory, importsFromChina, painPoints, breakthroughNotes, foundedYear, branchCount, hasEcommerce, expansionSignals
      ).run();

      inserted += 1;
      scoreSum += evaluated.quality_score;
      if (email) existingEmails.add(email);
      if (host) existingHosts.add(host);
      existingCompanyCountry.add(companyKey(company, country));
      const chKey = museChannel || "google";
      channelCounts[chKey] = (channelCounts[chKey] || 0) + 1;
      libraryCounts[leadLibrary] += 1;
      if (res && res.meta && res.meta.last_row_id) createdIds.push(res.meta.last_row_id);
    }

    const avgScore = inserted > 0 ? Math.round(scoreSum / inserted) : 0;

    if (defaultSource === "muse" && (inserted > 0 || updated > 0 || skipped > 0 || filteredLowScore > 0 || filteredBelowKey > 0 || filteredCompetitor > 0)) {
      try {
        await env.DB.prepare(
          `INSERT INTO crm_muse_runs (operator, target_market, target_count, min_score, inserted, skipped, filtered_low_score, avg_score, channel_breakdown)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).bind(
          defaultOwner, targetMarket || cleanStr(rawList[0] && rawList[0].country, 80),
          targetCount || rawList.length, minScore, inserted, skipped, filteredLowScore + filteredBelowKey, avgScore,
          JSON.stringify(channelCounts)
        ).run();
      } catch (e) { console.error("[muse-run] 搜客战报写入失败", String(e && e.message || e)); }
    }

    return jsonResponse({
      ok: true,
      inserted,
      updated,
      updateNotFound,
      updatedIds,
      updateNotFoundCompanies,
      skipped,
      filteredLowScore,
      filteredBelowKey,
      discardedBelowKey: filteredBelowKey,
      filteredCompetitor,
      avgScore,
      channelBreakdown: channelCounts,
      libraryBreakdown: libraryCounts,
      createdIds
    });
  } catch (e) {
    return jsonResponse({ ok: false, error: "server_error", message: "服务器处理失败：" + String(e && e.message || e), detail: String(e && e.message || e) }, 500);
  }
}

export async function onRequestPut(context) {
  const { request, env } = context;
  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ ok: false, error: "invalid_json" }, 400);
  }

  await ensureLeadLibraries(env, true);
  // 批量升/移库：{ ids: [...], lead_library: "key" | "scraped" }（已发信库由发信状态自动归属，不手动批量移）
  if (Array.isArray(body && body.ids) && body.lead_library !== undefined) {
    const lib = normalizeLeadLibrary(body.lead_library, "");
    const ids = [...new Set(body.ids.map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 500);
    if (!ids.length) return jsonResponse({ ok: false, error: "invalid_ids" }, 400);
    try {
      const marks = ids.map(() => "?").join(",");
      // 手动移动与发信状态冲突时以发信状态为准：已发未回复的留在已发信库，批量升/移不动；
      // 同行制造商不进关键线索库（已回复/高意向/成交的真实客户除外）；已回复等真实客户不被批量移出关键库。
      const sentGuard = ` AND NOT ((COALESCE(email_count,0) > 0 OR status = 'emailed' OR COALESCE(last_emailed_at,'') <> '') AND status NOT IN ('replied','qualified','won'))`;
      const guard = lib === "sent"
        ? ` AND (COALESCE(email_count,0) > 0 OR status = 'emailed' OR COALESCE(last_emailed_at,'') <> '') AND status NOT IN ('replied','qualified','won') AND channel_verdict <> 'competitor'`
        : sentGuard
          + (lib === "key" ? ` AND NOT (channel_verdict='competitor' AND status NOT IN ('replied','qualified','won'))` : "")
          + (lib === "scraped" ? ` AND status NOT IN ('replied','qualified','won')` : "");
      // 手动升入打标记（价值分重算不降级）；手动移回清标记（价值≥80 的刷新后仍会自动升入）
      const res = await env.DB.prepare(`UPDATE crm_leads SET lead_library = ?, lead_library_manual = ?, updated_at = datetime('now') WHERE id IN (${marks})${guard}`).bind(lib, lib === "key" ? 1 : 0, ...ids).run();
      const updated = (res && res.meta && res.meta.changes) || 0;
      return jsonResponse({ ok: true, updated, blocked: ids.length - updated, blockedCompetitor: lib === "key" ? ids.length - updated : 0, lead_library: lib });
    } catch (e) {
      return jsonResponse({ ok: false, error: "server_error", message: "服务器处理失败：" + String(e && e.message || e), detail: String(e && e.message || e) }, 500);
    }
  }
  const id = Number(body && body.id);
  if (!id || !Number.isInteger(id)) {
    return jsonResponse({ ok: false, error: "invalid_id" }, 400);
  }

  const sets = [];
  const binds = [];
  const fields = [
    ["company", (v) => cleanStr(v, 200)],
    ["contact", (v) => cleanStr(v, 120)],
    ["contact_title", (v) => cleanStr(v, 120)],
    ["email", (v) => normalizeEmail(v)],
    ["phone", (v) => cleanStr(v, 80)],
    ["whatsapp", (v) => cleanStr(v, 80)],
    ["website", (v) => normalizeWebsite(v)],
    ["country", (v) => cleanStr(v, 80)],
    ["language", (v) => (VALID_LANG.has(String(v || "").toLowerCase()) ? String(v).toLowerCase() : "en")],
    ["business_type", (v) => cleanStr(v, 200)],
    ["product_tags", (v) => cleanStr(v, 200)],
    ["muse_channel", (v) => normalizeChannel(v, "")],
    ["owner", (v) => resolveCrmUser(v).name],
    ["quality_grade", (v) => {
      const g = String(v || "").trim().toUpperCase();
      return ["S", "A", "B", "C"].includes(g) ? g : "";
    }],
    ["status", (v) => (VALID_STATUS.has(String(v || "")) ? String(v) : null)],
    ["next_follow_at", (v) => cleanStr(v, 30)],
    ["notes", (v) => cleanStr(v, 2000)],
    ["estimated_amount", (v) => Math.max(0, Number(v) || 0)],
    ["currency", (v) => cleanStr(v, 8).toUpperCase() || "USD"],
    ["next_action", (v) => cleanStr(v, 200)],
    ["lost_reason", (v) => cleanStr(v, 200)],
    ["company_size", (v) => normalizeCompanySize(v)],
    ["employee_range", (v) => cleanStr(v, 60)],
    ["size_basis", (v) => cleanStr(v, 500)],
    ["customs_import_count_12m", (v) => normalizeCustomsCount(v, body.customs_status)],
    ["customs_last_import_at", (v) => cleanStr(v, 30)],
    ["customs_source", (v) => cleanStr(v, 300)],
    ["customs_status", (v) => normalizeCustomsStatus(v, body.customs_import_count_12m)],
    ["lead_library", (v) => normalizeLeadLibrary(v, body.status)],
    ["upstream_partners", (v) => cleanStr(v, 1000)],
    ["downstream_customers", (v) => cleanStr(v, 1000)],
    ["customs_origin_countries", (v) => cleanStr(v, 300)],
    ["customs_main_suppliers", (v) => cleanStr(v, 500)],
    ["customs_volume", (v) => cleanStr(v, 300)],
    ["customs_detail", (v) => cleanStr(v, 2000)],
    ["legal_representative", (v) => cleanStr(v, 200)],
    ["key_person_name", (v) => cleanStr(v, 120)],
    ["key_person_title", (v) => cleanStr(v, 160)],
    ["key_person_email", (v) => normalizeEmail(v)],
    ["key_person_phone", (v) => cleanStr(v, 80)],
    ["key_person_source", (v) => cleanStr(v, 500)],
    ["key_person_status", (v) => normalizeKeyPersonStatus(v, body.key_person_name)],
    ["key_person_note", (v) => cleanStr(v, 500)],
    ["channel_verdict", (v) => normalizeChannelVerdict(v)],
    ["channel_basis", (v) => cleanStr(v, 1000)],
    ["channel_confidence", (v) => normalizeChannelConfidence(v)],
    ["has_own_factory", (v) => normalizeTriState(v)],
    ["imports_from_china", (v) => normalizeTriState(v)],
    ["pain_points", (v) => cleanStr(v, 1000)],
    ["breakthrough_notes", (v) => cleanStr(v, 1000)],
    ["founded_year", (v) => Math.max(0, Math.min(2100, Math.round(Number(v) || 0)))],
    ["branch_count", (v) => Math.max(0, Math.min(10000, Math.round(Number(v) || 0)))],
    ["has_ecommerce", (v) => normalizeTriState(v)],
    ["expansion_signals", (v) => cleanStr(v, 500)]
  ];

  for (const [col, fn] of fields) {
    if (body[col] !== undefined) {
      const val = fn(body[col]);
      if (col === "status" && val === null) {
        return jsonResponse({ ok: false, error: "invalid_status" }, 400);
      }
      sets.push(`${col} = ?`);
      binds.push(val);
    }
  }

  // 手动改库标记：与原归属不同才算手动指定（编辑表单每次都带 lead_library，不能误标）
  if (body.lead_library !== undefined) {
    try {
      const prev = await env.DB.prepare(`SELECT lead_library FROM crm_leads WHERE id = ?`).bind(id).first();
      const prevLib = prev ? normalizeLeadLibrary(prev.lead_library, "") : "";
      const nextLib = normalizeLeadLibrary(body.lead_library, body.status);
      if (prevLib && prevLib !== nextLib) {
        sets.push(`lead_library_manual = ?`);
        binds.push(nextLib === "key" ? 1 : 0);
      }
    } catch {}
  }
  // 自动升级：状态变为已回复/高意向/已成交且未显式指定所属库时，自动进关键线索库
  if (body.status !== undefined && KEY_STATUSES.has(String(body.status)) && body.lead_library === undefined
      && normalizeChannelVerdict(body.channel_verdict) !== "competitor") {
    sets.push(`lead_library = ?`);
    binds.push("key");
  }
  if (!sets.length) return jsonResponse({ ok: true });
  sets.push(`updated_at = datetime('now')`);
  binds.push(id);

  try {
    await env.DB.prepare(`UPDATE crm_leads SET ${sets.join(", ")} WHERE id = ?`).bind(...binds).run();
    // 编辑后重算突破分并落库
    try {
      const fresh = await env.DB.prepare(`SELECT * FROM crm_leads WHERE id = ?`).bind(id).first();
      if (fresh) {
        const bt = evaluateLeadQuality(fresh).breakthrough_score;
        await env.DB.prepare(`UPDATE crm_leads SET breakthrough_score = ? WHERE id = ?`).bind(bt, id).run();
      }
    } catch (e) { console.error("[lead-put] 突破分重算失败", id, String(e && e.message || e)); }
    // 判定明确为同行制造商：移出关键线索库（已回复/高意向/成交的真实客户除外）
    if (body.channel_verdict !== undefined && normalizeChannelVerdict(body.channel_verdict) === "competitor") {
      try {
        await env.DB.prepare(`UPDATE crm_leads SET lead_library='scraped' WHERE id = ? AND status NOT IN ('replied','qualified','won')`).bind(id).run();
      } catch (e) { console.error("[lead-put] 同行移出关键库失败", id, String(e && e.message || e)); }
    }
    // 自动分库：编辑后一律按规则重算归属。手动指定与发信状态冲突时以发信状态为准
    // （已发未回复 → 已发信库；已回复/高意向/成交 → 关键库；未发价值≥80 → 关键库；
    // 未发手动升入靠 lead_library_manual 标记保留）。表单每次都带 lead_library 也不能绕过。
    try {
      const row = await env.DB.prepare(`SELECT * FROM crm_leads WHERE id = ?`).bind(id).first();
      if (row) {
        const target = resolveLeadLibrary(row);
        if (normalizeLeadLibrary(row.lead_library, row.status) !== target) {
          await env.DB.prepare(`UPDATE crm_leads SET lead_library=? WHERE id = ?`).bind(target, id).run();
        }
      }
    } catch (e) { console.error("[lead-put] 分库重算失败", id, String(e && e.message || e)); }
    return jsonResponse({ ok: true });
  } catch (e) {
    return jsonResponse({ ok: false, error: "server_error", message: "服务器处理失败：" + String(e && e.message || e), detail: String(e && e.message || e) }, 500);
  }
}

export async function onRequestDelete(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const id = Number(url.searchParams.get("id"));
  if (!id || !Number.isInteger(id)) {
    return jsonResponse({ ok: false, error: "invalid_id" }, 400);
  }
  try {
    await env.DB.prepare(`DELETE FROM crm_leads WHERE id = ?`).bind(id).run();
    await env.DB.prepare(`DELETE FROM crm_email_logs WHERE lead_id = ?`).bind(id).run();
    return jsonResponse({ ok: true });
  } catch (e) {
    return jsonResponse({ ok: false, error: "server_error", message: "服务器处理失败：" + String(e && e.message || e), detail: String(e && e.message || e) }, 500);
  }
}
