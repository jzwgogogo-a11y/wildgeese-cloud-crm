import { jsonResponse } from "../_utils.js";
import { CRM_USERS } from "../_auth.js";
import { ensureColumns, LEAD_EXTRA } from "../_schema.js";
const SUB_EXTRA=[["subscribers","lead_id","INTEGER DEFAULT 0"]];

function escapeCsvCell(val) {
  const s = val == null ? "" : String(val);
  if (/[",\r\n]/.test(s)) {
    return '"' + s.replace(/"/g, '""') + '"';
  }
  return s;
}

export async function onRequestGet(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const q = (url.searchParams.get("q") || "").trim();
  const format = (url.searchParams.get("format") || "").trim();
  const statusF = (url.searchParams.get("status") || "").trim();
  const limit = Math.max(1, Math.min(2000, Number(url.searchParams.get("limit")) || 2000));
  const offset = Math.max(0, Number(url.searchParams.get("offset")) || 0);
  await ensureColumns(env, SUB_EXTRA);

  let sql = `SELECT id, created_at, email, lang, page, status, lead_id FROM subscribers WHERE 1=1`;
  const binds = [];

  if (statusF) { sql += ` AND status = ?`; binds.push(statusF); }
  if (q) {
    sql += ` AND (email LIKE ? OR page LIKE ?)`;
    const like = `%${q}%`;
    binds.push(like, like);
  }
  const countSql = sql.replace(/^SELECT .*? FROM/, "SELECT COUNT(*) AS n FROM");
  sql += ` ORDER BY id DESC LIMIT ${limit} OFFSET ${offset}`;

  try {
    const stmt = env.DB.prepare(sql);
    const { results } = binds.length ? await stmt.bind(...binds).all() : await stmt.all();

    if (format === "csv") {
      const headers = ["ID", "订阅时间(UTC)", "邮箱", "语言", "来源页面", "状态", "是否已转线索"];
      const lines = [headers.map(escapeCsvCell).join(",")];
      for (const r of results || []) {
        lines.push([
          r.id,
          r.created_at,
          r.email,
          r.lang,
          r.page,
          r.status,
          r.lead_id ? "已转线索" : "未转"
        ].map(escapeCsvCell).join(","));
      }
      const csvContent = "\uFEFF" + lines.join("\r\n");
      return new Response(csvContent, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="wildgeese-subscribers-${new Date().toISOString().slice(0, 10)}.csv"`,
          "Cache-Control": "no-store"
        }
      });
    }

    let totalFiltered=null; try{const c=binds.length?await env.DB.prepare(countSql).bind(...binds).first():await env.DB.prepare(countSql).first(); totalFiltered=Number(c&&c.n||0);}catch{}
    const items=results||[];
    return jsonResponse({ ok: true, items, pagination:{limit,offset,returned:items.length,totalFiltered,truncated:totalFiltered!==null&&offset+items.length<totalFiltered} });
  } catch {
    return jsonResponse({ ok: false, error: "server_error" }, 500);
  }
}

// #11 订阅转线索 / 状态流转
export async function onRequestPut(context) {
  const { request, env } = context;
  let body; try { body = await request.json(); } catch { return jsonResponse({ ok:false, error:"invalid_input" },400); }
  const id = Number(body && body.id);
  if (!id) return jsonResponse({ ok:false, error:"invalid_input" },400);
  await ensureColumns(env, [...SUB_EXTRA, ...LEAD_EXTRA]);
  try {
    if (body.action === "convert") {
      const sub = await env.DB.prepare(`SELECT * FROM subscribers WHERE id=?`).bind(id).first();
      if (!sub) return jsonResponse({ ok:false, error:"not_found" },404);
      if (sub.lead_id) return jsonResponse({ ok:true, leadId: sub.lead_id, existed:true });
      const email = String(sub.email||"").trim().toLowerCase();
      let lead = email ? await env.DB.prepare(`SELECT id FROM crm_leads WHERE lower(email)=?`).bind(email).first() : null;
      const existed = !!lead;
      if (!lead) {
        const owner = (context.data && context.data.user && context.data.user.name) || CRM_USERS[0].name;
        const domain = email.split("@")[1] || "";
        const res = await env.DB.prepare(`INSERT INTO crm_leads (company, email, website, language, business_type, source, muse_channel, owner, status, notes, lead_library) VALUES (?,?,?,?,?,?,?,?,?,?, 'scraped')`)
          .bind(domain || "订阅客户", email, domain ? "https://"+domain : "", String(sub.lang||"en").slice(0,8), "官网订阅", "subscriber", "subscriber", owner, "new", "由订阅名单转入，来源页面：" + String(sub.page||"")).run();
        lead = { id: res.meta.last_row_id };
      }
      await env.DB.prepare(`UPDATE subscribers SET lead_id=? WHERE id=?`).bind(lead.id, id).run();
      return jsonResponse({ ok:true, leadId: lead.id, existed });
    }
    if (typeof body.status === "string" && ["active","unsubscribed","subscribed"].includes(body.status)) {
      await env.DB.prepare(`UPDATE subscribers SET status=? WHERE id=?`).bind(body.status, id).run();
      return jsonResponse({ ok:true });
    }
    return jsonResponse({ ok:false, error:"invalid_input" },400);
  } catch { return jsonResponse({ ok:false, error:"server_error" },500); }
}
