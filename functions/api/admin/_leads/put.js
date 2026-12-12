// PUT /api/admin/leads：修改单条线索
// （从 leads.js 原样搬出，逻辑未改；文件长度规则见仓库根目录 AGENTS.md）
import { jsonResponse } from "../../_utils.js";
import { ensureLeadLibraries, resolveLeadLibrary } from "./library.js";
import { normalizeLeadLibrary, cleanStr, normalizeEmail, normalizeWebsite, VALID_LANG, normalizeChannel, VALID_STATUS, normalizeCompanySize, normalizeCustomsCount, normalizeCustomsStatus, normalizeKeyPersonStatus, normalizeChannelVerdict, normalizeChannelConfidence, KEY_STATUSES } from "./rules.js";
import { resolveCrmUser } from "../../_auth.js";
import { normalizeTriState, evaluateLeadQuality } from "./quality.js";

export async function handleLeadsPut(context) {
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
