import { jsonResponse } from "../_utils.js";

// 2026-12-12 审查后：这个 R2 桶和官网共用，只收图片。按文件头字节判断真实类型（不信浏览器报的类型和扩展名），
// 不收 SVG（可内嵌脚本）、HTML、PDF、可执行文件等；对象的 Content-Type 与扩展名一律按识别出的图片类型写。
const IMAGE_TYPES = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/gif": ".gif",
  "image/webp": ".webp",
  "image/avif": ".avif"
};
const EXT_ALIASES = { ".jpeg": ".jpg" };

export function sniffImageType(bytes) {
  if (!bytes || bytes.length < 12) return null;
  const b = bytes;
  const ascii = (from, to) => String.fromCharCode(...b.slice(from, to));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x89 && ascii(1, 4) === "PNG" && b[4] === 0x0d && b[5] === 0x0a) return "image/png";
  if (ascii(0, 6) === "GIF87a" || ascii(0, 6) === "GIF89a") return "image/gif";
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "image/webp";
  if (ascii(4, 8) === "ftyp" && /^(avif|avis)$/.test(ascii(8, 12))) return "image/avif";
  return null;
}

// 让 key 的扩展名与真实类型一致（防止用 .html/.svg 之类扩展名把图片以外的东西放进官网桶）
export function keyWithImageExt(key, type) {
  const want = IMAGE_TYPES[type];
  const m = key.match(/\.[a-z0-9]{1,5}$/);
  if (m) {
    const ext = EXT_ALIASES[m[0]] || m[0];
    if (ext === want) return key;
    return key.slice(0, -m[0].length) + want;
  }
  return key + want;
}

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

    const sniffed = sniffImageType(bytes);
    if (!sniffed) {
      return jsonResponse({ ok: false, error: "unsupported_type", message: "只能上传图片（JPG / PNG / GIF / WebP / AVIF），其他文件不允许放进官网图片库" }, 415);
    }
    contentType = sniffed;
    key = keyWithImageExt(key, sniffed);
    if (!key || key.startsWith(".")) {
      return jsonResponse({ ok: false, error: "invalid_input", message: "文件名无效" }, 400);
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
