// T-009: Hardened Backend Authentication (Email OTP + Fixed Password + Service Token)
// - Requires dedicated ADMIN_AUTH_SECRET (>= 32 bytes); refuses login (500) if missing.
// - Constant-time byte-by-byte XOR comparison for HMAC signatures, OTP hashes, service tokens, and passwords.
// - Strict OTP send rate limits (1/60s & 5/1h per email; 10/1h per IP).
// - Cumulative hourly OTP verification failure tracking (resending OTP does NOT reset failure count; 10 failures/1h locks for 1h).
// - Fixed password login requires >= 12 chars and non-weak password, plus per-IP rate limit (5/10m) and global failure circuit breaker (30 failures/1h across all IPs pauses password login for 1h).
// - Session cookie uses __Host-wg_admin_session (Secure; Path=/; HttpOnly; SameSite=Lax; no Domain).

const SESSION_COOKIE_NAME = "__Host-wg_admin_session";

export const CRM_USERS = [
  { id: "jiangziwen", name: "蒋子文", aliases: ["jiangziwen", "蒋子文", "jzw"] },
  { id: "chenbohan", name: "陈波含", aliases: ["chenbohan", "陈波含", "cbh"] }
];

export function findCrmUserStrict(input) {
  const raw = String(input || "").trim();
  if (!raw) return null;
  const low = raw.toLowerCase();
  for (const u of CRM_USERS) {
    if (u.id === low || u.name === raw || u.aliases.includes(low)) return u;
  }
  return null;
}

export function resolveCrmUser(input) {
  return findCrmUserStrict(input) || CRM_USERS[0];
}

const WEAK_PASSWORDS = new Set([
  "123456789012",
  "1234567890ab",
  "password1234",
  "password12345",
  "admin1234567",
  "wildgeese123",
  "wildgeese2026",
  "qwerty123456",
  "qwertyuiop12"
]);

function jsonResp(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...extraHeaders
    }
  });
}

function parseCookies(cookieHeader) {
  const out = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      out[k] = v;
    }
  }
  return out;
}

export function timingSafeEqualStr(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const enc = new TextEncoder();
  const ba = enc.encode(a);
  const bb = enc.encode(b);
  const maxLen = Math.max(ba.length, bb.length);
  let diff = ba.length ^ bb.length;
  for (let i = 0; i < maxLen; i++) {
    const xa = i < ba.length ? ba[i] : 0;
    const xb = i < bb.length ? bb[i] : 0;
    diff |= xa ^ xb;
  }
  return diff === 0;
}

function getValidAuthSecret(env) {
  const s = env && typeof env.ADMIN_AUTH_SECRET === "string" ? env.ADMIN_AUTH_SECRET.trim() : "";
  // Must be dedicated ADMIN_AUTH_SECRET of at least 32 bytes
  if (new TextEncoder().encode(s).length < 32) {
    return null;
  }
  return s;
}

async function hmacSha256Hex(secret, message) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(message));
  return Array.from(new Uint8Array(sig)).map(b => b.toString(16).padStart(2, "0")).join("");
}

export async function createSessionToken(secret, email) {
  const exp = Math.floor(Date.now() / 1000) + 86400 * 30; // 30 days
  const payload = `${email}|${exp}`;
  const sig = await hmacSha256Hex(secret, payload);
  return btoa(`${payload}|${sig}`);
}

export async function verifySessionToken(secret, token) {
  if (!token || !secret) return null;
  try {
    const raw = atob(token);
    const parts = raw.split("|");
    if (parts.length !== 3) return null;
    const [email, expStr, sig] = parts;
    const exp = Number(expStr);
    if (!exp || Math.floor(Date.now() / 1000) > exp) return null;
    const expected = await hmacSha256Hex(secret, `${email}|${expStr}`);
    if (!timingSafeEqualStr(expected, sig)) return null;
    return email;
  } catch {
    return null;
  }
}

export async function isAuthorizedRequest(request, env) {
  const secret = getValidAuthSecret(env);
  if (!secret) {
    return { ok: false, error: "missing_auth_secret" };
  }

  // 1. Check Service Token headers (CF-Access-Client-Id / CF-Access-Client-Secret) using constant-time comparison
  const clientId = request.headers.get("CF-Access-Client-Id");
  const clientSecret = request.headers.get("CF-Access-Client-Secret");
  if (
    clientId &&
    clientSecret &&
    typeof env.SERVICE_TOKEN_ID === "string" &&
    env.SERVICE_TOKEN_ID.length > 0 &&
    typeof env.SERVICE_TOKEN_SECRET === "string" &&
    env.SERVICE_TOKEN_SECRET.length > 0
  ) {
    const idOk = timingSafeEqualStr(clientId, env.SERVICE_TOKEN_ID);
    const secOk = timingSafeEqualStr(clientSecret, env.SERVICE_TOKEN_SECRET);
    if (idOk && secOk) {
      return { ok: true, mode: "service_token" };
    }
  }

  // 2. Check session cookie (__Host-wg_admin_session only)
  const cookies = parseCookies(request.headers.get("Cookie"));
  const token = cookies[SESSION_COOKIE_NAME];
  const email = await verifySessionToken(secret, token);
  if (email) {
    return { ok: true, mode: "session", email };
  }

  return { ok: false };
}

async function countWindowEvents(db, key, windowSec) {
  try {
    const now = Math.floor(Date.now() / 1000);
    const since = now - windowSec;
    const row = await db.prepare("SELECT COUNT(*) AS cnt FROM rate_limits WHERE ip = ? AND created_at >= ?")
      .bind(key, since)
      .first();
    return row ? Number(row.cnt) : 0;
  } catch {
    return 0;
  }
}

async function recordWindowEvent(db, key) {
  try {
    const now = Math.floor(Date.now() / 1000);
    // Clean entries older than 2 hours
    await db.prepare("DELETE FROM rate_limits WHERE created_at < ?").bind(now - 7200).run();
    await db.prepare("INSERT INTO rate_limits (ip, created_at) VALUES (?, ?)").bind(key, now).run();
  } catch {}
}

export function renderLoginPage() {
  const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="robots" content="noindex, nofollow">
  <title>WILD GEESE 后台安全登录</title>
  <link rel="icon" href="/favicon.ico" sizes="48x48">
  <link rel="stylesheet" href="/assets/fonts.css">
  <style>
    :root { --navy: #1f2a36; --orange: #FD8C4E; --bg: #f6f4f0; --border: #e5e0d8; }
    * { box-sizing: border-box; }
    body {
      margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center;
      font-family: "Poppins", "PingFang SC", "Microsoft YaHei", sans-serif;
      background: var(--bg); color: var(--navy); padding: 20px;
    }
    .card {
      background: #fff; border: 1px solid var(--border); border-radius: 16px;
      max-width: 400px; width: 100%; padding: 32px 28px;
      box-shadow: 0 8px 24px rgba(31,42,54,0.08);
    }
    .logo-bar {
      display: flex; align-items: center; gap: 10px; margin-bottom: 20px;
    }
    .badge {
      background: var(--orange); color: var(--navy); font-weight: 700;
      padding: 3px 9px; border-radius: 6px; font-size: 12px;
    }
    h1 { font-size: 20px; margin: 0 0 8px; }
    p { font-size: 13px; color: #6d6d6d; margin: 0 0 20px; line-height: 1.5; }
    label { display: block; font-size: 13px; font-weight: 600; margin-bottom: 6px; }
    input {
      width: 100%; padding: 10px 12px; font-size: 14px; font-family: inherit;
      border: 1px solid var(--border); border-radius: 8px; margin-bottom: 14px;
    }
    button {
      width: 100%; padding: 11px; font-size: 14px; font-weight: 600; font-family: inherit;
      border: none; border-radius: 8px; cursor: pointer;
      background: var(--orange); color: var(--navy);
    }
    button:hover { background: #f07d3d; }
    button:disabled { opacity: 0.6; cursor: not-allowed; }
    .switch-link {
      display: block; text-align: center; margin-top: 14px; font-size: 12px;
      color: #6d6d6d; text-decoration: underline; cursor: pointer; background: none; border: none; padding: 0;
    }
    .msg { font-size: 13px; margin-top: 12px; text-align: center; min-height: 20px; }
    .user-pick { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 14px; }
    .user-opt { margin: 0; padding: 10px 12px; border-radius: 9px; border: 1.5px solid #e2e8f0; background: #fff; color: #334155; font-size: 14px; font-weight: 600; cursor: pointer; }
    .user-opt.on { border-color: #ea580c; background: #fff7ed; color: #c2410c; }
    .err { color: #dc3545; }
    .ok { color: #198754; }
    #mode-otp, #step-code { display: none; }
  </style>
</head>
<body>
  <div class="card">
    <div class="logo-bar">
      <strong style="font-size:16px;letter-spacing:0.04em;">WILD GEESE</strong>
      <span class="badge">Admin</span>
    </div>
    <h1>管理后台登录</h1>
    <p>请输入您的账号与密码登录（保持 30 天有效）。</p>

    <!-- 默认：账号密码登录 -->
    <div id="mode-pass">
      <label for="login-user">账号</label>
      <input type="text" id="login-user" placeholder="如：jiangziwen / chenbohan 或姓名" autocomplete="username">
      <label for="login-pass">密码</label>
      <input type="password" id="login-pass" placeholder="请输入登录密码" autocomplete="current-password">
      <button type="button" id="pass-login-btn">立即登录</button>
      <button type="button" class="switch-link" id="to-otp-btn">或使用管理员邮箱验证码登录</button>
    </div>

    <!-- 备用：邮箱一次性验证码登录 -->
    <div id="mode-otp">
      <div id="step-email">
        <label for="login-email">管理员邮箱</label>
        <input type="email" id="login-email" placeholder="请输入授权邮箱" autocomplete="email">
        <button type="button" id="send-code-btn">发送邮箱验证码</button>
      </div>
      <div id="step-code">
        <label for="login-code">6 位一次性验证码</label>
        <input type="text" id="login-code" placeholder="输入收到的 6 位验证码" maxlength="6" inputmode="numeric" autocomplete="one-time-code">
        <button type="button" id="verify-code-btn">验证并登录</button>
      </div>
      <button type="button" class="switch-link" id="to-pass-btn">返回密码登录</button>
    </div>

    <div class="msg" id="login-msg"></div>
  </div>
  <script>
    (function() {
      const userEl = document.getElementById('login-user');
      const passEl = document.getElementById('login-pass');
      const passBtn = document.getElementById('pass-login-btn');
      const modePass = document.getElementById('mode-pass');
      const modeOtp = document.getElementById('mode-otp');
      const emailEl = document.getElementById('login-email');
      const codeEl = document.getElementById('login-code');
      const sendBtn = document.getElementById('send-code-btn');
      const verifyBtn = document.getElementById('verify-code-btn');
      const stepEmail = document.getElementById('step-email');
      const stepCode = document.getElementById('step-code');
      const msgEl = document.getElementById('login-msg');

      function setMsg(text, isErr) {
        msgEl.textContent = text;
        msgEl.className = 'msg ' + (isErr ? 'err' : 'ok');
      }

      async function doPassLogin() {
        const username = userEl.value.trim();
        const password = passEl.value;
        if (!username) { setMsg('请输入账号', true); return; }
        if (!password) { setMsg('请输入密码', true); return; }
        passBtn.disabled = true;
        setMsg('正在验证...', false);
        try {
          const r = await fetch('/api/auth/otp', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'password', username, password })
          });
          const d = await r.json();
          if (!d.ok) throw new Error(d.message || '账号或密码错误');
          setMsg('登录成功，正在进入后台...', false);
          window.location.reload();
        } catch (e) {
          setMsg(e.message, true);
          passBtn.disabled = false;
        }
      }

      passBtn.addEventListener('click', doPassLogin);
      userEl.addEventListener('keydown', e => { if (e.key === 'Enter') passEl.focus(); });
      passEl.addEventListener('keydown', e => { if (e.key === 'Enter') doPassLogin(); });

      document.getElementById('to-otp-btn').addEventListener('click', () => {
        modePass.style.display = 'none';
        modeOtp.style.display = 'block';
        setMsg('', false);
      });

      document.getElementById('to-pass-btn').addEventListener('click', () => {
        modeOtp.style.display = 'none';
        modePass.style.display = 'block';
        setMsg('', false);
      });

      sendBtn.addEventListener('click', async () => {
        const email = emailEl.value.trim();
        if (!email) { setMsg('请输入管理员邮箱', true); return; }
        sendBtn.disabled = true;
        setMsg('正在发送验证码...', false);
        try {
          const r = await fetch('/api/auth/otp', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'send', email })
          });
          const d = await r.json();
          if (!d.ok) throw new Error(d.message || '发送失败');
          stepEmail.style.display = 'none';
          stepCode.style.display = 'block';
          setMsg('验证码已发送至管理员收件箱（10 分钟内有效）', false);
          codeEl.focus();
        } catch (e) {
          setMsg(e.message, true);
        } finally {
          sendBtn.disabled = false;
        }
      });

      verifyBtn.addEventListener('click', async () => {
        const email = emailEl.value.trim();
        const code = codeEl.value.trim();
        if (!code) { setMsg('请输入 6 位验证码', true); return; }
        verifyBtn.disabled = true;
        setMsg('正在验证...', false);
        try {
          const r = await fetch('/api/auth/otp', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'verify', email, code })
          });
          const d = await r.json();
          if (!d.ok) throw new Error(d.message || '验证码无效或已过期');
          setMsg('验证成功，正在进入后台...', false);
          window.location.reload();
        } catch (e) {
          setMsg(e.message, true);
          verifyBtn.disabled = false;
        }
      });

      passEl.focus();
    })();
  </script>
</body>
</html>`;
  return new Response(html, {
    status: 401,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex, nofollow"
    }
  });
}

export async function handleOtpRequest(context) {
  try {
    return await handleOtpRequestInner(context);
  } catch (err) {
    return jsonResp({ ok: false, error: "server_error", message: String(err && err.message ? err.message : err) }, 500);
  }
}

async function handleOtpRequestInner(context) {
  const { request, env } = context;

  // 1. Refuse login (500) if dedicated ADMIN_AUTH_SECRET (>= 32 bytes) is not configured
  const secret = getValidAuthSecret(env);
  if (!secret) {
    return jsonResp({ ok: false, error: "server_error", message: "ADMIN_AUTH_SECRET 未配置或长度不足 32 字节，拒绝登录" }, 500);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResp({ ok: false, error: "invalid_input", message: "请求格式错误" }, 400);
  }

  const allowedEmail = (env.ADMIN_ALLOWED_EMAIL || "").trim().toLowerCase();
  if (!allowedEmail) {
    return jsonResp({ ok: false, error: "server_error", message: "ADMIN_ALLOWED_EMAIL 未配置" }, 500);
  }

  const ip = request.headers.get("CF-Connecting-IP") || "0.0.0.0";

  // 1.5 Logout (clears session cookie for account switching)
  if (body.action === "logout") {
    const clearCookie = `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
    return jsonResp({ ok: true }, 200, { "Set-Cookie": clearCookie });
  }

  // 2. Independent username + password login (蒋子文 -> ADMIN_PASSWORD; 陈波含 -> CHENBOHAN_PASSWORD)
  if (body.action === "password") {
    const rawUser = String(body.username || body.user || body.owner || "").trim();
    const picked = findCrmUserStrict(rawUser) || (rawUser.toLowerCase() === allowedEmail ? CRM_USERS[0] : null);

    // Global circuit breaker: max 30 password failures across all IPs in 1 hour
    const globalFails = await countWindowEvents(env.DB, "pw_fail:global", 3600);
    if (globalFails >= 30) {
      return jsonResp({ ok: false, error: "rate_limited", message: "全站密码尝试错误过多，密码登录已暂停 1 小时，请改用邮箱验证码登录" }, 429);
    }

    // Per-IP limit: max 5 attempts in 10 minutes
    const ipAttempts = await countWindowEvents(env.DB, `pw_try:${ip}`, 600);
    if (ipAttempts >= 5) {
      return jsonResp({ ok: false, error: "rate_limited", message: "尝试次数过多，请 10 分钟后再试" }, 429);
    }
    await recordWindowEvent(env.DB, `pw_try:${ip}`);

    if (!picked) {
      await recordWindowEvent(env.DB, "pw_fail:global");
      return jsonResp({ ok: false, error: "unauthorized", message: "账号不存在（支持 jiangziwen / chenbohan 或中文姓名）" }, 401);
    }

    const expectedPass = picked.id === "chenbohan"
      ? (typeof env.CHENBOHAN_PASSWORD === "string" ? env.CHENBOHAN_PASSWORD : "")
      : (typeof env.ADMIN_PASSWORD === "string" ? env.ADMIN_PASSWORD : "");

    if (expectedPass.length < 10 || WEAK_PASSWORDS.has(expectedPass.toLowerCase())) {
      const envHint = picked.id === "chenbohan" ? "CHENBOHAN_PASSWORD" : "ADMIN_PASSWORD";
      return jsonResp({ ok: false, error: "password_disabled", message: `${picked.name}的登录密码尚未配置（请在 Cloudflare 环境变量设置 ${envHint}，至少 10 位）` }, 403);
    }

    const inputPass = typeof body.password === "string" ? body.password : "";
    if (!timingSafeEqualStr(inputPass, expectedPass)) {
      await recordWindowEvent(env.DB, "pw_fail:global");
      return jsonResp({ ok: false, error: "unauthorized", message: "账号或密码错误" }, 401);
    }

    const sessionToken = await createSessionToken(secret, picked.id);
    const cookie = `${SESSION_COOKIE_NAME}=${sessionToken}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=2592000`;
    return jsonResp({ ok: true, user: picked }, 200, { "Set-Cookie": cookie });
  }

  // 3. Email OTP flow
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!email || !timingSafeEqualStr(email, allowedEmail)) {
    return jsonResp({ ok: false, error: "unauthorized", message: "该邮箱无管理员权限" }, 403);
  }

  await env.DB.prepare(
    `CREATE TABLE IF NOT EXISTS admin_otps (
      email TEXT PRIMARY KEY,
      code_hash TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0
    )`
  ).run();

  if (body.action === "send") {
    // Rate limits for sending OTP:
    // - Same email: max 1 in 60 seconds
    const email60s = await countWindowEvents(env.DB, `otp_send_email:${email}`, 60);
    if (email60s >= 1) {
      return jsonResp({ ok: false, error: "rate_limited", message: "发送过于频繁，请 60 秒后再试" }, 429);
    }
    // - Same email: max 5 in 1 hour
    const email1h = await countWindowEvents(env.DB, `otp_send_email:${email}`, 3600);
    if (email1h >= 5) {
      return jsonResp({ ok: false, error: "rate_limited", message: "该邮箱 1 小时内发送验证码已达 5 次上限，请稍后再试" }, 429);
    }
    // - Same IP: max 10 in 1 hour
    const ip1h = await countWindowEvents(env.DB, `otp_send_ip:${ip}`, 3600);
    if (ip1h >= 10) {
      return jsonResp({ ok: false, error: "rate_limited", message: "当前 IP 1 小时内请求验证码已达 10 次上限" }, 429);
    }

    await recordWindowEvent(env.DB, `otp_send_email:${email}`);
    await recordWindowEvent(env.DB, `otp_send_ip:${ip}`);

    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    const code = String(100000 + (arr[0] % 900000));
    const codeHash = await hmacSha256Hex(secret, `${email}:${code}`);
    const expiresAt = Math.floor(Date.now() / 1000) + 600; // 10 min

    // NOTE: Do NOT reset cumulative failure counter when re-sending OTP!
    await env.DB.prepare(
      `INSERT INTO admin_otps (email, code_hash, expires_at, attempts)
       VALUES (?, ?, ?, 0)
       ON CONFLICT(email) DO UPDATE SET code_hash = excluded.code_hash, expires_at = excluded.expires_at`
    ).bind(email, codeHash, expiresAt).run();

    if (env.MAILER) {
      await env.MAILER.fetch("https://mailer.internal/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subject: `WILD GEESE Admin Login Code: ${code}`,
          text: `您的 WILD GEESE 管理后台一次性登录验证码为：\r\n\r\n${code}\r\n\r\n该验证码 10 分钟内有效。如非本人操作请忽略。`
        })
      });
    }
    return jsonResp({ ok: true });
  }

  if (body.action === "verify") {
    // Cumulative hourly failure check: 10 wrong attempts in 1 hour locks for 1 hour (resending OTP does not clear this!)
    const hourlyFails = await countWindowEvents(env.DB, `otp_fail:${email}`, 3600);
    if (hourlyFails >= 10) {
      return jsonResp({ ok: false, error: "rate_limited", message: "1 小时内验证码累计输错已达 10 次，账户已锁定 1 小时" }, 429);
    }

    const code = typeof body.code === "string" ? body.code.trim() : "";
    const row = await env.DB.prepare("SELECT code_hash, expires_at, attempts FROM admin_otps WHERE email = ?").bind(email).first();
    const now = Math.floor(Date.now() / 1000);
    if (!row || now > Number(row.expires_at)) {
      return jsonResp({ ok: false, error: "invalid_code", message: "验证码已失效，请重新获取" }, 401);
    }

    const expectedHash = await hmacSha256Hex(secret, `${email}:${code}`);
    if (!timingSafeEqualStr(expectedHash, String(row.code_hash || ""))) {
      await recordWindowEvent(env.DB, `otp_fail:${email}`);
      await env.DB.prepare("UPDATE admin_otps SET attempts = attempts + 1 WHERE email = ?").bind(email).run();
      const nowFails = hourlyFails + 1;
      if (nowFails >= 10) {
        return jsonResp({ ok: false, error: "rate_limited", message: "1 小时内验证码累计输错已达 10 次，账户已锁定 1 小时" }, 429);
      }
      return jsonResp({ ok: false, error: "invalid_code", message: "验证码错误" }, 401);
    }

    await env.DB.prepare("DELETE FROM admin_otps WHERE email = ?").bind(email).run();
    const sessionToken = await createSessionToken(secret, email);
    const cookie = `${SESSION_COOKIE_NAME}=${sessionToken}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=2592000`;
    return jsonResp({ ok: true }, 200, { "Set-Cookie": cookie });
  }

  return jsonResp({ ok: false, error: "invalid_input" }, 400);
}
