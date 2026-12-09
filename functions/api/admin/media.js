import { jsonResponse } from "../_utils.js";

function sanitizeKey(name) {
  return String(name || "")
    .toLowerCase()
    .replace(/[^a-z0-9._\/-]/g, "-")
    .replace(/\/+/g, "/")
    .replace(/^\/|\/$/g, "");
}

export async function onRequestPost(context) {
  const { request, env } = context;
  const ct = request.headers.get("Content-Type") || "";

  let key = "";
  let contentType = "image/webp";
  let bytes = null;

  try {
    if (ct.includes("multipart/form-data")) {
      const form = await request.formData();
      const file = form.get("file");
      if (!file || typeof file.arrayBuffer !== "function") {
        return jsonResponse({ ok: false, error: "invalid_input", message: "Missing file field" }, 400);
      }
      const customKey = form.get("key");
      const ext = (file.name && file.name.includes(".")) ? file.name.slice(file.name.lastIndexOf(".")).toLowerCase() : ".webp";
      const baseKey = customKey ? sanitizeKey(customKey) : `${new Date().toISOString().slice(0, 10)}/${crypto.randomUUID().slice(0, 12)}${ext}`;
      key = baseKey;
      contentType = file.type || "image/webp";
      bytes = new Uint8Array(await file.arrayBuffer());
    } else if (ct.includes("application/json")) {
      const body = await request.json();
      if (!body || !body.data_base64) {
        return jsonResponse({ ok: false, error: "invalid_input", message: "Missing data_base64" }, 400);
      }
      contentType = body.content_type || "image/webp";
      const ext = contentType.includes("jpeg") || contentType.includes("jpg") ? ".jpg" : contentType.includes("png") ? ".png" : ".webp";
      key = body.key ? sanitizeKey(body.key) : `${new Date().toISOString().slice(0, 10)}/${crypto.randomUUID().slice(0, 12)}${ext}`;
      const b64 = String(body.data_base64).replace(/^data:[^;]+;base64,/, "");
      const bin = atob(b64);
      bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    } else {
      const url = new URL(request.url);
      key = sanitizeKey(url.searchParams.get("key") || `${new Date().toISOString().slice(0, 10)}/${crypto.randomUUID().slice(0, 12)}.webp`);
      contentType = ct || "image/webp";
      bytes = new Uint8Array(await request.arrayBuffer());
    }

    if (!bytes || bytes.byteLength === 0 || bytes.byteLength > 8 * 1024 * 1024) {
      return jsonResponse({ ok: false, error: "invalid_input", message: "File empty or exceeds 8MB" }, 400);
    }

    if (env.MEDIA_BUCKET) {
      await env.MEDIA_BUCKET.put(key, bytes, { httpMetadata: { contentType } });
    } else {
      await env.DB.prepare(
        `INSERT INTO media_files (key, content_type, data, size, created_at)
         VALUES (?, ?, ?, ?, strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
         ON CONFLICT(key) DO UPDATE SET content_type = excluded.content_type, data = excluded.data, size = excluded.size, created_at = excluded.created_at`
      ).bind(key, contentType, bytes, bytes.byteLength).run();
    }

    return jsonResponse({
      ok: true,
      key,
      url: `/media/${key}`,
      size: bytes.byteLength,
      content_type: contentType
    });
  } catch (e) {
    return jsonResponse({ ok: false, error: "server_error", message: String(e.message || e) }, 500);
  }
}
