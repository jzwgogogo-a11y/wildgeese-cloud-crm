// GET /media/<key> -> serves uploaded blog images with long cache
// Supports R2 bucket binding (env.MEDIA_BUCKET) or D1 media_files fallback seamlessly.

export async function onRequestGet(context) {
  const { params, env } = context;
  const keyParts = params.key;
  const key = Array.isArray(keyParts) ? keyParts.join("/") : String(keyParts || "");
  if (!key) {
    return new Response("Not Found", { status: 404 });
  }

  try {
    if (env.MEDIA_BUCKET) {
      const obj = await env.MEDIA_BUCKET.get(key);
      if (obj) {
        const headers = new Headers();
        obj.writeHttpMetadata(headers);
        if (!headers.get("Content-Type")) headers.set("Content-Type", "image/webp");
        headers.set("Cache-Control", "public, max-age=31536000, immutable");
        headers.set("ETag", obj.httpEtag);
        return new Response(obj.body, { status: 200, headers });
      }
    }

    const row = await env.DB.prepare("SELECT content_type, data FROM media_files WHERE key = ?").bind(key).first();
    if (!row || !row.data) {
      return new Response("Not Found", { status: 404 });
    }

    const bytes = row.data instanceof ArrayBuffer ? new Uint8Array(row.data) : new Uint8Array(row.data);
    return new Response(bytes, {
      status: 200,
      headers: {
        "Content-Type": row.content_type || "image/webp",
        "Cache-Control": "public, max-age=31536000, immutable"
      }
    });
  } catch {
    return new Response("Internal Server Error", { status: 500 });
  }
}
