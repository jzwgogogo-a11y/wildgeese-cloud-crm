import { jsonResponse } from "../../../_utils.js";

export async function onRequestPost(context) {
  const { params, request, env } = context;
  const id = Number(params.id);
  if (!id || !Number.isInteger(id)) {
    return jsonResponse({ ok: false, error: "invalid_input" }, 400);
  }

  let targetStatus = "published";
  try {
    const body = await request.json();
    if (body && body.status === "draft") targetStatus = "draft";
    if (body && body.unpublish === true) targetStatus = "draft";
  } catch {}

  try {
    const existing = await env.DB.prepare("SELECT * FROM posts WHERE id = ?").bind(id).first();
    if (!existing) {
      return jsonResponse({ ok: false, error: "not_found" }, 404);
    }

    const now = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
    const publishedAt = targetStatus === "published" ? (existing.published_at || now) : existing.published_at;

    await env.DB.prepare("UPDATE posts SET status = ?, published_at = ?, updated_at = ? WHERE id = ?")
      .bind(targetStatus, publishedAt, now, id)
      .run();

    const updated = await env.DB.prepare("SELECT * FROM posts WHERE id = ?").bind(id).first();
    return jsonResponse({ ok: true, post: updated });
  } catch (e) {
    return jsonResponse({ ok: false, error: "server_error", message: String(e.message || e) }, 500);
  }
}
