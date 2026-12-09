import { jsonResponse } from "../_utils.js";
import { CRM_USERS, resolveCrmUser } from "../_auth.js";

const VALID_STATUS = new Set(["new", "emailed", "replied", "qualified", "won", "archived"]);
const VALID_LANG = new Set(["en", "de", "fr", "es", "pt", "ru", "ar", "zh"]);
const VALID_OWNERS = new Set(CRM_USERS.map((u) => u.name));
const FREE_MAIL_RE = /@(gmail|yahoo|hotmail|outlook|live|qq|163|126|icloud|aol|protonmail|mail)\./i;
const HIGH_VALUE_MARKET_RE = /germany|france|uk|united kingdom|usa|united states|canada|australia|netherlands|switzerland|austria|sweden|norway|denmark|belgium|spain|italy|qatar|uae|emirates|saudi|singapore|kuwait|oman|德|法|英|美|澳|欧|卡塔尔|沙特|阿联酋/i;

function evaluateLeadQuality(row) {
  const email = String(row.email || "").trim().toLowerCase();
  const isCorpEmail = Boolean(email) && !FREE_MAIL_RE.test(email);
  const contact = String(row.contact || "").trim();
  const hasContact = Boolean(contact) && !/^(待维护|fax|phone|admin|info|sales|team|-|—)$/i.test(contact);
  const biz = `${row.business_type || ""} ${row.notes || ""}`;
  const isCoreBiz = /distributor|importer|wholesaler|private label|own-brand|oem|odm|workwear|ppe|safety|劳保|工装|经销|进口|贴牌|自有品牌/i.test(biz);
  const isPrivateLabel = /private label|own-brand|oem|odm|manufacturer|自有品牌|贴牌/i.test(biz);
  const hasWebsite = Boolean(String(row.website || "").trim());
  const isHighMarket = HIGH_VALUE_MARKET_RE.test(String(row.country || ""));

  let score = 0;
  if (isCorpEmail) score += 30;
  else if (email) score += 10;
  if (hasContact) score += 25;
  if (isCoreBiz) score += 25;
  if (hasWebsite) score += 10;
  if (isHighMarket) score += 10;

  const autoGrade = score >= 75 ? "A" : score >= 50 ? "B" : "C";
  const manual = String(row.quality_grade || "").trim().toUpperCase();
  const grade = ["A", "B", "C"].includes(manual) ? manual : autoGrade;
  return {
    ...row,
    quality_score: score,
    quality_grade: grade,
    quality_manual: manual,
    is_corp_email: isCorpEmail,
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
  const owner = (url.searchParams.get("owner") || "").trim();
  const quality = (url.searchParams.get("quality") || "").trim().toUpperCase();
  const corpEmailOnly = url.searchParams.get("corpEmail") === "1";
  const hasContactOnly = url.searchParams.get("hasContact") === "1";
  const privateLabelOnly = url.searchParams.get("privateLabel") === "1";
  const sort = (url.searchParams.get("sort") || "quality").trim();
  const q = (url.searchParams.get("q") || "").trim();
  const format = (url.searchParams.get("format") || "").trim();
  const currentUser = (context.data && context.data.user) || CRM_USERS[0];

  let sql = `SELECT id, company, contact, email, phone, whatsapp, website, country, language, business_type, source, owner, status, quality_grade, next_follow_at, last_emailed_at, email_count, notes, created_at, updated_at FROM crm_leads WHERE 1=1`;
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
  if (q) {
    sql += ` AND (company LIKE ? OR contact LIKE ? OR email LIKE ? OR country LIKE ? OR business_type LIKE ? OR notes LIKE ?)`;
    const like = `%${q}%`;
    binds.push(like, like, like, like, like, like);
  }
  sql += ` ORDER BY id DESC LIMIT 1000`;

  try {
    const stmt = env.DB.prepare(sql);
    const { results } = binds.length ? await stmt.bind(...binds).all() : await stmt.all();
    let items = (results || []).map(evaluateLeadQuality);

    if (["A", "B", "C"].includes(quality)) {
      items = items.filter((it) => it.quality_grade === quality);
    }
    if (corpEmailOnly) items = items.filter((it) => it.is_corp_email);
    if (hasContactOnly) items = items.filter((it) => it.has_contact);
    if (privateLabelOnly) items = items.filter((it) => it.is_private_label);

    if (sort === "quality") {
      items.sort((a, b) => (b.quality_score - a.quality_score) || (b.id - a.id));
    }

    if (format === "csv") {
      const headers = ["ID", "公司名称", "联系人", "邮箱", "电话", "WhatsApp", "官网", "国家", "语言", "业务类型", "来源", "负责人", "状态", "已发信数", "下次跟进", "备注", "创建时间"];
      const lines = [headers.map(escapeCsvCell).join(",")];
      for (const r of items) {
        lines.push([
          r.id, r.company, r.contact, r.email, r.phone, r.whatsapp, r.website,
          r.country, r.language, r.business_type, r.source, r.owner || "蒋子文", r.status,
          r.email_count, r.next_follow_at, r.notes, r.created_at
        ].map(escapeCsvCell).join(","));
      }
      return new Response("\uFEFF" + lines.join("\r\n"), {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="wildgeese-leads-${new Date().toISOString().slice(0, 10)}.csv"`,
          "Cache-Control": "no-store"
        }
      });
    }

    // Aggregate summary across all leads
    const allRes = await env.DB.prepare(
      `SELECT status, country, next_follow_at, email, contact, business_type, notes, website, quality_grade FROM crm_leads`
    ).all();
    const allRows = (allRes.results || []).map(evaluateLeadQuality);
    const today = new Date().toISOString().slice(0, 10);
    const stats = { total: allRows.length, newCount: 0, emailedCount: 0, repliedCount: 0, dueFollowCount: 0, qualityACount: 0 };
    const countryMap = {};
    for (const r of allRows) {
      if (r.status === "new") stats.newCount += 1;
      else if (r.status === "emailed") stats.emailedCount += 1;
      else if (r.status === "replied" || r.status === "qualified" || r.status === "won") stats.repliedCount += 1;
      if (r.quality_grade === "A") stats.qualityACount += 1;
      if (r.next_follow_at && r.next_follow_at <= today && r.status !== "won" && r.status !== "archived") {
        stats.dueFollowCount += 1;
      }
      if (r.country) {
        countryMap[r.country] = (countryMap[r.country] || 0) + 1;
      }
    }
    const countries = Object.entries(countryMap)
      .sort((a, b) => b[1] - a[1])
      .map(([name, count]) => ({ name, count }));

    return jsonResponse({ ok: true, items, stats, countries, currentUser, users: CRM_USERS });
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

  // Supports both single lead object and batch { items: [...] } (ideal for Muse & CSV import)
  const rawList = Array.isArray(body && body.items) ? body.items : [body];
  if (!rawList.length || rawList.length > 500) {
    return jsonResponse({ ok: false, error: "invalid_batch_size" }, 400);
  }

  const currentUser = (context.data && context.data.user) || CRM_USERS[0];
  const defaultSource = cleanStr(body && body.source, 60) || "manual";
  const defaultOwner = body && body.owner ? resolveCrmUser(body.owner).name : currentUser.name;
  let inserted = 0;
  let skipped = 0;
  const createdIds = [];

  try {
    for (const raw of rawList) {
      if (!raw || typeof raw !== "object") { skipped += 1; continue; }
      const company = cleanStr(raw.company || raw.companyName || raw.name, 200);
      if (!company) { skipped += 1; continue; }

      const email = normalizeEmail(raw.email);
      const website = normalizeWebsite(raw.website || raw.sourceUrl || raw.url);
      const contact = cleanStr(raw.contact || raw.contactName, 120);
      const phone = cleanStr(raw.phone, 80);
      const whatsapp = cleanStr(raw.whatsapp, 80);
      const country = cleanStr(raw.country, 80);
      const language = inferLanguageFromCountry(country, raw.language || raw.lang);
      const businessType = cleanStr(raw.business_type || raw.businessType || raw.business, 200);
      const source = cleanStr(raw.source, 60) || defaultSource;
      const owner = raw.owner ? resolveCrmUser(raw.owner).name : defaultOwner;
      const status = VALID_STATUS.has(raw.status) ? raw.status : "new";
      const nextFollowAt = cleanStr(raw.next_follow_at || raw.nextFollowAt, 30);
      const notes = cleanStr(raw.notes || raw.remark, 2000);

      // Deduplicate globally across all owners by email (case-insensitive) or exact website
      if (email) {
        const dup = await env.DB.prepare(`SELECT id FROM crm_leads WHERE lower(email) = ? LIMIT 1`).bind(email).first();
        if (dup) { skipped += 1; continue; }
      } else if (website) {
        const dup = await env.DB.prepare(`SELECT id FROM crm_leads WHERE lower(website) = lower(?) LIMIT 1`).bind(website).first();
        if (dup) { skipped += 1; continue; }
      }

      const res = await env.DB.prepare(
        `INSERT INTO crm_leads (company, contact, email, phone, whatsapp, website, country, language, business_type, source, owner, status, next_follow_at, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(company, contact, email, phone, whatsapp, website, country, language, businessType, source, owner, status, nextFollowAt, notes).run();

      inserted += 1;
      if (res && res.meta && res.meta.last_row_id) createdIds.push(res.meta.last_row_id);
    }

    return jsonResponse({ ok: true, inserted, skipped, createdIds });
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
    ["email", (v) => normalizeEmail(v)],
    ["phone", (v) => cleanStr(v, 80)],
    ["whatsapp", (v) => cleanStr(v, 80)],
    ["website", (v) => normalizeWebsite(v)],
    ["country", (v) => cleanStr(v, 80)],
    ["language", (v) => (VALID_LANG.has(String(v || "").toLowerCase()) ? String(v).toLowerCase() : "en")],
    ["business_type", (v) => cleanStr(v, 200)],
    ["owner", (v) => resolveCrmUser(v).name],
    ["quality_grade", (v) => {
      const g = String(v || "").trim().toUpperCase();
      return ["A", "B", "C"].includes(g) ? g : "";
    }],
    ["status", (v) => (VALID_STATUS.has(String(v || "")) ? String(v) : null)],
    ["next_follow_at", (v) => cleanStr(v, 30)],
    ["notes", (v) => cleanStr(v, 2000)]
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
