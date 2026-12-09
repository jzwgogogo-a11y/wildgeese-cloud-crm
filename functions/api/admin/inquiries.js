import { jsonResponse } from "../_utils.js";
import { CRM_USERS } from "../_auth.js";
import { ensureColumns, LEAD_EXTRA } from "../_schema.js";
const INQ_EXTRA=[["inquiries","owner","TEXT DEFAULT ''"],["inquiries","first_replied_at","TEXT DEFAULT ''"],["inquiries","lead_id","INTEGER DEFAULT 0"]];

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
  const status = (url.searchParams.get("status") || "").trim();
  const q = (url.searchParams.get("q") || "").trim();
  const format = (url.searchParams.get("format") || "").trim();
  const limit = Math.max(1, Math.min(1000, Number(url.searchParams.get("limit")) || 1000));
  const offset = Math.max(0, Number(url.searchParams.get("offset")) || 0);
  await ensureColumns(env, INQ_EXTRA);

  let sql = `SELECT id, created_at, name, email, phone, message, lang, page, ip_country, user_agent, status, note, owner, first_replied_at, lead_id FROM inquiries WHERE 1=1`;
  const binds = [];

  if (status && ["new", "replied", "spam"].includes(status)) {
    sql += ` AND status = ?`;
    binds.push(status);
  }
  if (q) {
    sql += ` AND (name LIKE ? OR email LIKE ? OR phone LIKE ? OR message LIKE ? OR note LIKE ?)`;
    const like = `%${q}%`;
    binds.push(like, like, like, like, like);
  }
  const countSql = sql.replace(/^SELECT .*? FROM/, "SELECT COUNT(*) AS n FROM");
  sql += ` ORDER BY id DESC LIMIT ${limit} OFFSET ${offset}`;

  try {
    const stmt = env.DB.prepare(sql);
    const { results } = binds.length ? await stmt.bind(...binds).all() : await stmt.all();

    if (format === "csv") {
      const headers = ["ID", "提交时间(UTC)", "姓名", "邮箱", "电话", "留言内容", "语言", "来源页面", "国家/地区", "状态", "备注"];
      const statusMap = { new: "新询价", replied: "已回复", spam: "垃圾" };
      const lines = [headers.map(escapeCsvCell).join(",")];
      for (const r of results || []) {
        lines.push([
          r.id,
          r.created_at,
          r.name,
          r.email,
          r.phone,
          r.message,
          r.lang,
          r.page,
          r.ip_country,
          statusMap[r.status] || r.status,
          r.note
        ].map(escapeCsvCell).join(","));
      }
      const csvContent = "\uFEFF" + lines.join("\r\n");
      return new Response(csvContent, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="wildgeese-inquiries-${new Date().toISOString().slice(0, 10)}.csv"`,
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

export async function onRequestPut(context) {
  const { request, env } = context;
  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ ok: false, error: "invalid_input" }, 400);
  }

  const id = Number(body && body.id);
  if (!id || !Number.isInteger(id)) {
    return jsonResponse({ ok: false, error: "invalid_input" }, 400);
  }

  await ensureColumns(env, INQ_EXTRA);
  const status = body.status;
  const owner = typeof body.owner === "string" ? body.owner.trim().slice(0,40) : undefined;
  const note = typeof body.note === "string" ? body.note.trim().slice(0, 2000) : undefined;

  if (status !== undefined && !["new", "replied", "spam"].includes(status)) {
    return jsonResponse({ ok: false, error: "invalid_input" }, 400);
  }

  try {
    if (owner !== undefined) await env.DB.prepare("UPDATE inquiries SET owner = ? WHERE id = ?").bind(owner, id).run();
    if (status === "replied") await env.DB.prepare("UPDATE inquiries SET first_replied_at = CASE WHEN first_replied_at='' OR first_replied_at IS NULL THEN datetime('now') ELSE first_replied_at END WHERE id = ?").bind(id).run();
    if (status !== undefined && note !== undefined) {
      await env.DB.prepare("UPDATE inquiries SET status = ?, note = ? WHERE id = ?").bind(status, note, id).run();
    } else if (status !== undefined) {
      await env.DB.prepare("UPDATE inquiries SET status = ? WHERE id = ?").bind(status, id).run();
    } else if (note !== undefined) {
      await env.DB.prepare("UPDATE inquiries SET note = ? WHERE id = ?").bind(note, id).run();
    }
    return jsonResponse({ ok: true });
  } catch {
    return jsonResponse({ ok: false, error: "server_error" }, 500);
  }
}

// #10 询盘一键转入线索库（自动去重）
export async function onRequestPost(context) {
  const { request, env } = context;
  let body; try { body = await request.json(); } catch { return jsonResponse({ ok:false, error:"invalid_input" },400); }
  const id = Number(body && body.id);
  if (!id || body.action !== "convert") return jsonResponse({ ok:false, error:"invalid_input" },400);
  await ensureColumns(env, [...INQ_EXTRA, ...LEAD_EXTRA]);
  try {
    const inq = await env.DB.prepare(`SELECT * FROM inquiries WHERE id=?`).bind(id).first();
    if (!inq) return jsonResponse({ ok:false, error:"not_found" },404);
    if (inq.lead_id) return jsonResponse({ ok:true, leadId: inq.lead_id, existed:true });
    const email = String(inq.email||"").trim().toLowerCase();
    let lead = email ? await env.DB.prepare(`SELECT id FROM crm_leads WHERE lower(email)=?`).bind(email).first() : null;
    let existed = !!lead;
    if (!lead) {
      const owner = inq.owner || ((context.data && context.data.user && context.data.user.name) || CRM_USERS[0].name);
      const res = await env.DB.prepare(`INSERT INTO crm_leads (company, contact, email, phone, country, language, business_type, source, muse_channel, owner, status, notes, lead_library) VALUES (?,?,?,?,?,?,?,?,?,?,?,?, 'key')`)
        .bind(String(inq.name||"官网询盘客户").slice(0,200), String(inq.name||"").slice(0,120), email, String(inq.phone||"").slice(0,80), String(inq.ip_country||"").slice(0,80), String(inq.lang||"en").slice(0,8), "官网询盘", "website_inquiry", "inquiry", owner, "replied", String(inq.message||"").slice(0,2000)).run();
      lead = { id: res.meta.last_row_id };
    }
    await env.DB.prepare(`UPDATE inquiries SET lead_id=? WHERE id=?`).bind(lead.id, id).run();
    return jsonResponse({ ok:true, leadId: lead.id, existed });
  } catch { return jsonResponse({ ok:false, error:"server_error" },500); }
}
