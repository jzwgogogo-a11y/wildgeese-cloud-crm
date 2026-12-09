import { jsonResponse } from "../_utils.js";
import { CRM_USERS, resolveCrmUser } from "../_auth.js";
import { ensureColumns, LEAD_EXTRA } from "../_schema.js";

const VALID_STATUS = new Set(["new", "emailed", "replied", "qualified", "won", "bounced", "archived"]);
const VALID_LANG = new Set(["en", "de", "fr", "es", "pt", "ru", "ar", "zh"]);
const VALID_OWNERS = new Set(CRM_USERS.map((u) => u.name));
const VALID_CHANNELS = new Set(["google", "expo", "maps", "tender", "customs", "linkedin", "inquiry", "subscriber", "migration", "manual", ""]);

const FREE_MAIL_RE = /@(gmail|yahoo|hotmail|outlook|live|qq|163|126|icloud|aol|protonmail|mail|gmx|web)\./i;
const PROCUREMENT_PREFIX_RE = /^(purchasing|procurement|buyer|buying|einkauf|sourcing|supply|supplychain|product|merchandising|orders|order|import|ek|achats|compras)@/i;
const GENERIC_PREFIX_RE = /^(info|sales|contact|kontakt|office|admin|service|hello|support|marketing|enquiries|enquiry|inquiry|mail|general|team|export|vertrieb|verkauf|bonjour|hola|ciao|post|reception|hr|jobs|billing|accounts)@/i;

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
  if (/google|搜客/.test(s)) return "google";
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
 * 外贸 B2B 科学评分模型（0–100 分）：
 * - 静态画像最高 80 分（冷线索天花板 80 分，绝不虚高至 100）：
 *   1. 联系可达性（25 分）：个人企业直达邮箱 18 / 采购部门邮箱 14 / 企业泛邮箱 8 / 免费邮箱 3 + 电话/WhatsApp 7
 *   2. 决策人明确度（20 分）：姓名+决策职级 20 / 仅有姓名 12 / 无 0
 *   3. 业务与产品匹配（25 分）：核心劳保品类 12 + OEM/贴牌 8 + B2B 渠道身份 5
 *   4. 市场、规模与海关背书（10 分）：高价值市场 2 + 官网/渠道背书 2 + 规模与采购潜力 6
 *      （大客户/海关进口高频 6 / 中客户或进口较活跃 5 / 小客户或有进口记录 3 / 规模未知或海关已查为 0 给 2 分待核基线，
 *        存量线索不因未补规模/海关数据被重罚，65 分门槛口径保持不变）
 * - 动态互动加分最高 20 分：
 *   已发信无退信 +2 / 已回复 +10 / 高意向推进 +18 / 已成交 +20
 */
export function evaluateLeadQuality(row) {
  const status = String(row.status || "new").trim();
  const isBounced = status === "bounced";
  const email = String(row.email || "").trim().toLowerCase();
  const isFreeMail = Boolean(email) && FREE_MAIL_RE.test(email);
  const isCorpEmail = Boolean(email) && !isFreeMail;
  const isProcurementEmail = isCorpEmail && PROCUREMENT_PREFIX_RE.test(email);
  const isGenericEmail = isCorpEmail && !isProcurementEmail && GENERIC_PREFIX_RE.test(email);
  const isDirectEmail = isCorpEmail && !isProcurementEmail && !isGenericEmail;

  const hasPhoneOrWa = Boolean(String(row.phone || "").trim() || String(row.whatsapp || "").trim());

  const contact = String(row.contact || "").trim();
  const hasContact = Boolean(contact) && !/^(待维护|fax|phone|admin|info|sales|team|-|—)$/i.test(contact);
  const titleText = `${row.contact_title || ""} ${contact} ${row.notes || ""}`;
  const hasDecisionTitle = hasContact && DECISION_TITLE_RE.test(titleText);

  const bizText = `${row.business_type || ""} ${row.product_tags || ""} ${row.notes || ""}`;
  const isCoreProduct = CORE_PRODUCT_RE.test(bizText);
  const isPrivateLabel = PRIVATE_LABEL_RE.test(bizText);
  const isB2BChannel = B2B_CHANNEL_RE.test(bizText);

  const hasWebsite = Boolean(String(row.website || "").trim());
  const channel = normalizeChannel(row.muse_channel, row.source);
  const hasChannelProof = ["expo", "tender", "customs", "inquiry"].includes(channel);
  const isHighMarket = HIGH_VALUE_MARKET_RE.test(String(row.country || ""));

  // 1. 联系可达性 (25)
  let emailPts = 0;
  let emailLabel = "缺邮箱";
  if (isBounced) {
    emailPts = 0;
    emailLabel = "邮箱退信/无效";
  } else if (isDirectEmail) {
    emailPts = 18;
    emailLabel = "个人企业直达邮箱";
  } else if (isProcurementEmail) {
    emailPts = 14;
    emailLabel = "采购/部门邮箱";
  } else if (isGenericEmail) {
    emailPts = 8;
    emailLabel = "企业泛邮箱（可补决策人）";
  } else if (email) {
    emailPts = 3;
    emailLabel = "免费邮箱";
  }
  const directContactPts = hasPhoneOrWa ? 7 : 0;
  const reachPts = emailPts + directContactPts;

  // 2. 决策人明确度 (20)
  let decisionPts = 0;
  let decisionLabel = "缺少决策人";
  if (hasDecisionTitle) {
    decisionPts = 20;
    decisionLabel = "明确决策人及职级";
  } else if (hasContact) {
    decisionPts = 12;
    decisionLabel = "有联系人姓名（待补职级）";
  }

  // 3. 业务与产品匹配 (25)
  const prodPts = isCoreProduct ? 12 : 0;
  const plPts = isPrivateLabel ? 8 : 0;
  const chBizPts = isB2BChannel ? 5 : 0;
  const bizPts = prodPts + plPts + chBizPts;

  // 4. 市场、规模与海关背书 (10)：市场 2 + 官网/渠道 2 + 规模与采购潜力 6
  const companySize = normalizeCompanySize(row.company_size);
  const customsCount = normalizeCustomsCount(row.customs_import_count_12m, row.customs_status);
  const customsStatus = normalizeCustomsStatus(row.customs_status, customsCount);
  const sizePts = companySize === "large" ? 6 : companySize === "medium" ? 5 : companySize === "small" ? 3 : 2;
  const customsPts = customsCount >= 12 ? 6 : customsCount >= 4 ? 5 : customsCount >= 1 ? 3 : 2;
  const scalePts = Math.max(sizePts, customsPts);
  const sizeLabel = { large: "大客户", medium: "中客户", small: "小客户", unknown: "规模未知" }[companySize];
  const customsLabel = customsStatus === "found" ? `海关近12月进口 ${customsCount} 次`
    : customsStatus === "none" ? "海关已查无记录（0）"
    : customsStatus === "not_public" ? "海关该国不公开（0）" : "海关未查";
  const marketPts = isHighMarket ? 2 : 0;
  const webProofPts = (hasWebsite || hasChannelProof) ? 2 : 0;
  const backPts = marketPts + webProofPts + scalePts;

  const staticScore = reachPts + decisionPts + bizPts + backPts;

  // 5. 动态互动加分 (20)
  let engagePts = 0;
  let engageLabel = "冷线索（尚未互动）";
  if (status === "won") {
    engagePts = 20;
    engageLabel = "已成交客户";
  } else if (status === "qualified") {
    engagePts = 18;
    engageLabel = "高意向（样衣/报价推进）";
  } else if (status === "replied") {
    engagePts = 10;
    engageLabel = "客户已回复";
  } else if (!isBounced && (status === "emailed" || Number(row.email_count || 0) > 0)) {
    engagePts = 2;
    engageLabel = "已发信无退信";
  } else if (isBounced) {
    engagePts = 0;
    engageLabel = "退信降权";
  }

  const score = Math.min(100, staticScore + engagePts);
  const autoGrade = isBounced ? "C" : (score >= 85 ? "S" : score >= 65 ? "A" : score >= 45 ? "B" : "C");
  const manual = String(row.quality_grade || "").trim().toUpperCase();
  const grade = ["S", "A", "B", "C"].includes(manual) ? manual : autoGrade;

  const breakdown = [
    {
      dim: "联系可达性",
      pts: reachPts,
      max: 25,
      detail: `${emailLabel} (+${emailPts})${hasPhoneOrWa ? "，含电话/WhatsApp (+7)" : "，缺电话/WhatsApp (+0)"}`
    },
    {
      dim: "决策人明确度",
      pts: decisionPts,
      max: 20,
      detail: `${decisionLabel} (+${decisionPts})`
    },
    {
      dim: "业务与产品匹配",
      pts: bizPts,
      max: 25,
      detail: [
        isCoreProduct ? "核心劳保品 (+12)" : "未标核心品 (+0)",
        isPrivateLabel ? "OEM/贴牌 (+8)" : "非贴牌/未标 (+0)",
        isB2BChannel ? "B2B渠道商 (+5)" : "渠道身份待核 (+0)"
      ].join(" · ")
    },
    {
      dim: "市场、规模与海关背书",
      pts: backPts,
      max: 10,
      detail: `${isHighMarket ? "高价值市场 (+2)" : "常规市场 (+0)"} · ${(hasWebsite || hasChannelProof) ? "有官网/渠道背书 (+2)" : "无官网 (+0)"} · 规模与采购潜力：${sizeLabel}${row.employee_range ? `（员工 ${row.employee_range}）` : ""} / ${customsLabel} (+${scalePts})`
    },
    {
      dim: "动态互动加分",
      pts: engagePts,
      max: 20,
      detail: `${engageLabel} (+${engagePts})`
    }
  ];

  return {
    ...row,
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
    has_contact: hasContact,
    is_private_label: isPrivateLabel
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
  if (/saudi|uae|emirates|qatar|kuwait|oman|bahrain|egypt|jordan|沙特|阿联酋|卡塔尔|科威特|阿曼|中东/.test(c)) return "ar";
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
  const dueOnly = url.searchParams.get("dueOnly") === "1";
  const sort = (url.searchParams.get("sort") || "quality").trim();
  const q = (url.searchParams.get("q") || "").trim();
  const format = (url.searchParams.get("format") || "").trim();
  const limit = Math.max(1, Math.min(1000, Number(url.searchParams.get("limit")) || 1000));
  const offset = Math.max(0, Number(url.searchParams.get("offset")) || 0);
  await ensureColumns(env, LEAD_EXTRA);
  const currentUser = (context.data && context.data.user) || CRM_USERS[0];
  const today = new Date().toISOString().slice(0, 10);

  let sql = `SELECT id, company, contact, contact_title, email, phone, whatsapp, website, country, language, business_type, product_tags, source, muse_channel, owner, status, quality_grade, estimated_amount, currency, next_action, lost_reason, company_size, employee_range, size_basis, customs_import_count_12m, customs_last_import_at, customs_source, customs_status, next_follow_at, last_emailed_at, email_count, notes, created_at, updated_at FROM crm_leads WHERE 1=1`;
  const binds = [];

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
    sql += ` AND (company LIKE ? OR contact LIKE ? OR contact_title LIKE ? OR email LIKE ? OR country LIKE ? OR business_type LIKE ? OR product_tags LIKE ? OR notes LIKE ? OR size_basis LIKE ? OR customs_source LIKE ?)`;
    const like = `%${q}%`;
    binds.push(like, like, like, like, like, like, like, like, like, like);
  }
  const countSql = sql.replace(/^SELECT .*? FROM/, "SELECT COUNT(*) AS n FROM");
  sql += ` ORDER BY id DESC LIMIT ${limit} OFFSET ${offset}`;

  try {
    let totalFiltered = null;
    try { const c = binds.length ? await env.DB.prepare(countSql).bind(...binds).first() : await env.DB.prepare(countSql).first(); totalFiltered = Number(c && c.n || 0); } catch {}
    const stmt = env.DB.prepare(sql);
    const { results } = binds.length ? await stmt.bind(...binds).all() : await stmt.all();
    let items = (results || []).map(evaluateLeadQuality);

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
    if (dueOnly) {
      items = items.filter((it) => it.next_follow_at && it.next_follow_at <= today && !["won", "archived", "bounced"].includes(it.status));
    }

    if (sort === "quality") {
      items.sort((a, b) => (b.quality_score - a.quality_score) || (b.id - a.id));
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
      const headers = ["ID", "公司名称", "联系人", "职位", "邮箱", "电话", "WhatsApp", "官网", "国家", "语言", "业务类型", "品类标签", "来源", "获客途径", "负责人", "等级", "综合分", "状态", "预计金额", "币种", "下一步动作", "丢单/搁置原因", "客户规模", "员工数区间", "规模判断依据", "海关近12月进口次数", "最近进口时间", "海关数据来源", "海关核查状态", "已发信数", "下次跟进", "备注", "创建时间"];
      const lines = [headers.map(escapeCsvCell).join(",")];
      for (const r of items) {
        lines.push([
          r.id, r.company, r.contact, r.contact_title || "", r.email, r.phone, r.whatsapp, r.website,
          r.country, r.language, r.business_type, r.product_tags || "", r.source, r.muse_channel || "",
          r.owner || "蒋子文", r.quality_grade, r.quality_score, r.status, r.estimated_amount || 0, r.currency || "USD", r.next_action || "", r.lost_reason || "",
          { large: "大", medium: "中", small: "小", unknown: "未知" }[r.company_size] || "未知", r.employee_range || "", r.size_basis || "",
          r.customs_import_count_12m, r.customs_last_import_at || "", r.customs_source || "",
          { found: "已查有记录", none: "已查无记录", not_public: "该国不公开", unchecked: "未查" }[r.customs_status] || "未查",
          r.email_count, r.next_follow_at, r.notes, r.created_at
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

    const allRes = await env.DB.prepare(
      `SELECT status, country, next_follow_at, email, contact, contact_title, phone, whatsapp, business_type, product_tags, source, muse_channel, email_count, notes, website, quality_grade, company_size, employee_range, customs_import_count_12m, customs_status FROM crm_leads`
    ).all();
    const allRows = (allRes.results || []).map(evaluateLeadQuality);
    const stats = {
      total: allRows.length,
      newCount: 0,
      emailedCount: 0,
      repliedCount: 0,
      bouncedCount: 0,
      dueFollowCount: 0,
      qualitySCount: 0,
      qualityACount: 0,
      qualitySACount: 0
    };
    const countryMap = {};
    const channelMap = {};
    for (const r of allRows) {
      if (r.status === "new") stats.newCount += 1;
      else if (r.status === "emailed") stats.emailedCount += 1;
      else if (r.status === "bounced") stats.bouncedCount += 1;
      else if (r.status === "replied" || r.status === "qualified" || r.status === "won") stats.repliedCount += 1;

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

    // #7 高意向管道金额（按币种）+ #8 渠道效果 + #15 场景回复率：SQL 聚合
    let pipeline = [], channelEffectiveness = [], templateStats = [];
    try {
      const pr = await env.DB.prepare(`SELECT COALESCE(NULLIF(currency,''),'USD') AS currency, COUNT(*) AS n, COALESCE(SUM(estimated_amount),0) AS amount FROM crm_leads WHERE status='qualified' GROUP BY currency`).all();
      pipeline = pr.results || [];
    } catch {}
    try {
      const cr = await env.DB.prepare(`SELECT muse_channel, source, status, COUNT(*) AS n, SUM(CASE WHEN email_count>0 THEN 1 ELSE 0 END) AS emailed FROM crm_leads GROUP BY muse_channel, source, status`).all();
      const map = {};
      for (const r of cr.results || []) {
        const ch = normalizeChannel(r.muse_channel, r.source) || "manual";
        const m = map[ch] = map[ch] || { channel: ch, total: 0, emailed: 0, replied: 0, qualified: 0, won: 0 };
        m.total += r.n; m.emailed += Number(r.emailed || 0);
        if (["replied","qualified","won"].includes(r.status)) m.replied += r.n;
        if (r.status === "qualified") m.qualified += r.n;
        if (r.status === "won") m.won += r.n;
      }
      channelEffectiveness = Object.values(map).sort((a,b)=>b.total-a.total).map(m=>({...m,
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
      users: CRM_USERS
    });
  } catch (e) {
    return jsonResponse({ ok: false, error: "server_error", detail: String(e && e.message || e) }, 500);
  }
}

export async function onRequestPost(context) {
  const { request, env } = context;
  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ ok: false, error: "invalid_json" }, 400);
  }

  const rawList = Array.isArray(body && body.items) ? body.items : [body];
  if (!rawList.length || rawList.length > 500) {
    return jsonResponse({ ok: false, error: "invalid_batch_size" }, 400);
  }

  await ensureColumns(env, LEAD_EXTRA);
  const currentUser = (context.data && context.data.user) || CRM_USERS[0];
  const defaultSource = cleanStr(body && body.source, 60) || "manual";
  const defaultOwner = body && body.owner ? resolveCrmUser(body.owner).name : currentUser.name;
  const minScore = Math.max(0, Math.min(80, Number(body && body.minScore) || 0));
  const targetMarket = cleanStr(body && body.targetMarket, 120);
  const targetCount = Number(body && body.targetCount) || 0;

  let inserted = 0;
  let skipped = 0;
  let filteredLowScore = 0;
  let scoreSum = 0;
  const createdIds = [];
  const channelCounts = {};

  try {
    // Load existing emails & hosts once for fast, accurate global dedupe
    const existingRes = await env.DB.prepare(`SELECT lower(email) AS email, website FROM crm_leads`).all();
    const existingEmails = new Set();
    const existingHosts = new Set();
    for (const row of existingRes.results || []) {
      if (row.email) existingEmails.add(row.email);
      if (row.website) {
        const h = extractHost(row.website);
        if (h) existingHosts.add(h);
      }
    }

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

      // Deduplicate globally across all owners by email or normalized website host (if no email or same host with generic email)
      if (email && existingEmails.has(email)) {
        skipped += 1;
        continue;
      }
      if (host && existingHosts.has(host) && (!email || GENERIC_PREFIX_RE.test(email))) {
        skipped += 1;
        continue;
      }

      // Evaluate quality score before insertion when minScore threshold is enforced
      const evaluated = evaluateLeadQuality({
        company, contact, contact_title: contactTitle, email, phone, whatsapp,
        website, country, language, business_type: businessType, product_tags: productTags,
        source, muse_channel: museChannel, status, email_count: 0, notes,
        company_size: companySize, employee_range: employeeRange,
        customs_import_count_12m: customsCount, customs_status: customsStatus
      });

      if (minScore > 0 && evaluated.quality_score < minScore) {
        filteredLowScore += 1;
        continue;
      }

      const res = await env.DB.prepare(
        `INSERT INTO crm_leads (company, contact, contact_title, email, phone, whatsapp, website, country, language, business_type, product_tags, source, muse_channel, owner, status, next_follow_at, notes, estimated_amount, currency, next_action, lost_reason, company_size, employee_range, size_basis, customs_import_count_12m, customs_last_import_at, customs_source, customs_status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(
        company, contact, contactTitle, email, phone, whatsapp, website, country, language,
        businessType, evaluated.product_tags, source, museChannel, owner, status, nextFollowAt, notes, estAmount, currency, nextAction, lostReason,
        companySize, employeeRange, sizeBasis, customsCount, customsLastImportAt, customsSource, customsStatus
      ).run();

      inserted += 1;
      scoreSum += evaluated.quality_score;
      if (email) existingEmails.add(email);
      if (host) existingHosts.add(host);
      const chKey = museChannel || "google";
      channelCounts[chKey] = (channelCounts[chKey] || 0) + 1;
      if (res && res.meta && res.meta.last_row_id) createdIds.push(res.meta.last_row_id);
    }

    const avgScore = inserted > 0 ? Math.round(scoreSum / inserted) : 0;

    if (defaultSource === "muse" && (inserted > 0 || skipped > 0 || filteredLowScore > 0)) {
      try {
        await env.DB.prepare(
          `INSERT INTO crm_muse_runs (operator, target_market, target_count, min_score, inserted, skipped, filtered_low_score, avg_score, channel_breakdown)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).bind(
          defaultOwner, targetMarket || cleanStr(rawList[0] && rawList[0].country, 80),
          targetCount || rawList.length, minScore, inserted, skipped, filteredLowScore, avgScore,
          JSON.stringify(channelCounts)
        ).run();
      } catch {}
    }

    return jsonResponse({
      ok: true,
      inserted,
      skipped,
      filteredLowScore,
      avgScore,
      channelBreakdown: channelCounts,
      createdIds
    });
  } catch (e) {
    return jsonResponse({ ok: false, error: "server_error", detail: String(e && e.message || e) }, 500);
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
    ["customs_status", (v) => normalizeCustomsStatus(v, body.customs_import_count_12m)]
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

  await ensureColumns(env, LEAD_EXTRA);
  if (!sets.length) return jsonResponse({ ok: true });
  sets.push(`updated_at = datetime('now')`);
  binds.push(id);

  try {
    await env.DB.prepare(`UPDATE crm_leads SET ${sets.join(", ")} WHERE id = ?`).bind(...binds).run();
    return jsonResponse({ ok: true });
  } catch (e) {
    return jsonResponse({ ok: false, error: "server_error", detail: String(e && e.message || e) }, 500);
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
    return jsonResponse({ ok: false, error: "server_error", detail: String(e && e.message || e) }, 500);
  }
}
