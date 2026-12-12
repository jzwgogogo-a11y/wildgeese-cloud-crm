// 媒体上传只收图片：按文件头判断真实类型，扩展名跟着改
import { test } from "node:test";
import assert from "node:assert/strict";
const media = await import("../functions/api/admin/media.js");

const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0, 1, 2, 3]);
const webp = new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 xxxx");
const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
const html = new TextEncoder().encode("<!doctype html><html><body>hi</body></html>");

function post(bytes, name, type, key) {
  const fd = new FormData();
  fd.append("file", new Blob([bytes], { type }), name);
  if (key) fd.append("key", key);
  const puts = [];
  const env = { MEDIA_BUCKET: { async put(k, b, o) { puts.push({ k, type: o.httpMetadata.contentType }); } } };
  return media.onRequestPost({ request: new Request("https://x/api/admin/media", { method: "POST", body: fd }), env }).then(async (r) => ({ status: r.status, body: await r.json(), puts }));
}

test("识别图片文件头", () => {
  assert.equal(media.sniffImageType(png), "image/png");
  assert.equal(media.sniffImageType(webp), "image/webp");
  assert.equal(media.sniffImageType(svg), null);
  assert.equal(media.sniffImageType(html), null);
});

test("SVG / HTML 即使冒充图片也拒收", async () => {
  const r1 = await post(svg, "a.svg", "image/svg+xml");
  assert.equal(r1.status, 415); assert.equal(r1.puts.length, 0);
  const r2 = await post(html, "x.png", "image/png", "blog/evil.html");
  assert.equal(r2.status, 415); assert.equal(r2.puts.length, 0);
});

test("真图片照常上传，扩展名和类型按真实格式写", async () => {
  const r = await post(webp, "cover.webp", "image/webp", "blog/2026/cover.webp");
  assert.equal(r.status, 200);
  assert.deepEqual(r.puts, [{ k: "blog/2026/cover.webp", type: "image/webp" }]);
  const r2 = await post(png, "a.html", "text/html", "blog/a.html");
  assert.equal(r2.status, 200);
  assert.deepEqual(r2.puts, [{ k: "blog/a.png", type: "image/png" }]);
});
