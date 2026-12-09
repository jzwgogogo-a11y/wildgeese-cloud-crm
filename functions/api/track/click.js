// 开发信链接点击追踪（公开接口）：记录点击后 302 跳转到官网。
// 只允许跳自家域名，防开放重定向滥用；目标不合法时跳官网首页。
import { recordClick, safeClickTarget } from "../_email_tracking.js";

export async function onRequestGet(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const token = url.searchParams.get("t") || "";
  const target = safeClickTarget(url.searchParams.get("u") || "");
  if (target) {
    try { await recordClick(env, token, target, request); } catch {}
  }
  return new Response(null, {
    status: 302,
    headers: {
      "Location": target || "https://wildgeeseworkwear.com",
      "Cache-Control": "no-store, private"
    }
  });
}
