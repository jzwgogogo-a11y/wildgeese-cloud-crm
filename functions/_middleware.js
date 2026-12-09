import { isAuthorizedRequest, renderLoginPage } from "./api/_auth.js";

export async function onRequest(context) {
  const { request, env, next } = context;
  const url = new URL(request.url);
  const path = url.pathname;

  // Allow login / OTP endpoint without session
  if (path === "/api/auth/otp" || path.startsWith("/api/auth/")) {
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

  return next();
}
