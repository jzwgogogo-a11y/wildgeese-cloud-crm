// 线索分库：按规则重算关键/已发信/抓取库，清理抓取库
// （从 leads.js 原样搬出，逻辑未改；文件长度规则见仓库根目录 AGENTS.md）
import { normalizeChannelVerdict, KEY_STATUSES, hasSentEmail, KEY_VALUE_SCORE_THRESHOLD, normalizeLeadLibrary } from "./rules.js";
import { evaluateLeadQuality } from "./quality.js";
import { ensureColumns, LEAD_EXTRA, runBatched } from "../../_schema.js";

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
