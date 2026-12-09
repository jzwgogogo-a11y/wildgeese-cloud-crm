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
  const q = (url.searchParams.get("q") || "").trim();
  const format = (url.searchParams.get("format") || "").trim();

  let sql = `SELECT id, created_at, email, lang, page, status FROM subscribers WHERE 1=1`;
  const binds = [];

  if (q) {
    sql += ` AND (email LIKE ? OR page LIKE ?)`;
    const like = `%${q}%`;
    binds.push(like, like);
  }
  sql += ` ORDER BY id DESC LIMIT 2000`;

  try {
    const stmt = env.DB.prepare(sql);
    const { results } = binds.length ? await stmt.bind(...binds).all() : await stmt.all();

    if (format === "csv") {
      const headers = ["ID", "订阅时间(UTC)", "邮箱", "语言", "来源页面", "状态"];
      const lines = [headers.map(escapeCsvCell).join(",")];
      for (const r of results || []) {
        lines.push([
          r.id,
          r.created_at,
          r.email,
          r.lang,
          r.page,
          r.status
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

    return jsonResponse({ ok: true, items: results || [] });
  } catch {
    return jsonResponse({ ok: false, error: "server_error" }, 500);
  }
}
