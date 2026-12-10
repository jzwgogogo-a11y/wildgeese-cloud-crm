import { isAuthorizedRequest, renderLoginPage, resolveCrmUser } from "./api/_auth.js";

export async function onRequest(context) {
  try {
    return await handleRequest(context);
  } catch (e) {
    // 接口异常兜底：/api/ 一律返回带 message 的 JSON，
    // 避免 Worker 未捕获异常变成前端看不懂的无 message HTTP 502
    const path = new URL(context.request.url).pathname;
    if (path.startsWith("/api/")) {
      return new Response(
        JSON.stringify({ ok: false, error: "server_error", message: String(e && e.message || e) }),
        { status: 500, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } }
      );
    }
    throw e;
  }
}

async function handleRequest(context) {
  const { request, env, next } = context;
  const url = new URL(request.url);
  const path = url.pathname;

  // Allow login / OTP / logout endpoint without session
  if (path === "/api/auth/otp" || path.startsWith("/api/auth/")) {
    return next();
  }

  // 开发信打开/点击追踪：收件人邮件客户端触发，无登录态；接口只认随机 token、
  // 只返回透明图或跳转官网，不暴露任何后台数据
  if (path.startsWith("/api/track/")) {
    return next();
  }

  // Protect everything else (HTML UI + /api/admin/*)
  const auth = await isAuthorizedRequest(request, env);
  if (!auth.ok) {
    if (path.startsWith("/api/")) {
      return new Response(JSON.stringify({ ok: false, error: "unauthorized" }), {
        status: 401,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": "no-store"
        }
      });
    }
    return renderLoginPage();
  }

  context.data = context.data || {};
  context.data.user = resolveCrmUser(auth.email);
  return next();
}
