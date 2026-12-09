import { jsonResponse } from "../_utils.js";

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

  let sql = `SELECT id, created_at, name, email, phone, message, lang, page, ip_country, user_agent, status, note FROM inquiries WHERE 1=1`;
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
  sql += ` ORDER BY id DESC LIMIT 1000`;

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

    return jsonResponse({ ok: true, items: results || [] });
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

  const status = body.status;
  const note = typeof body.note === "string" ? body.note.trim().slice(0, 2000) : undefined;

  if (status !== undefined && !["new", "replied", "spam"].includes(status)) {
    return jsonResponse({ ok: false, error: "invalid_input" }, 400);
  }

  try {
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
