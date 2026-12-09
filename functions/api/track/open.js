// 开发信打开追踪像素（公开接口，收件人邮件客户端加载图片时触发，无需登录）。
// 永远返回 1x1 透明图，token 无效也返回图，不向外暴露任何信息。
import { recordOpen } from "../_email_tracking.js";

// 1x1 透明 GIF
const PIXEL = Uint8Array.from(atob("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"), (c) => c.charCodeAt(0));

export async function onRequestGet(context) {
  const { request, env } = context;
  const token = new URL(request.url).searchParams.get("t") || "";
  try { await recordOpen(env, token, request); } catch {}
  return new Response(PIXEL, {
    status: 200,
    headers: {
      "Content-Type": "image/gif",
      "Content-Length": String(PIXEL.length),
      "Cache-Control": "no-store, no-cache, must-revalidate, private",
      "Pragma": "no-cache",
      "Expires": "0"
    }
  });
}
