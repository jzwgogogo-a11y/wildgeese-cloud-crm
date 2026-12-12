// T-009: Hardened Backend Authentication (Email OTP + Fixed Password + Service Token)
// - Requires dedicated ADMIN_AUTH_SECRET (>= 32 bytes); refuses login (500) if missing.
// - Constant-time byte-by-byte XOR comparison for HMAC signatures, OTP hashes, service tokens, and passwords.
// - Strict OTP send rate limits (1/60s & 5/1h per email; 10/1h per IP).
// - Cumulative hourly OTP verification failure tracking (resending OTP does NOT reset failure count; 10 failures/1h locks for 1h).
// - Fixed password login requires >= 10 chars and non-weak password, plus per-IP rate limit (5/10m) and
//   per-ACCOUNT failure lockout (10 failures/1h locks that account's password login for 1h).
//   2026-12-12 审查后改：以前是全站 30 次失败就暂停所有人的密码登录（任何人乱输就能把大家锁在外面）；
//   现在只锁被猜的那个账号，输错不存在的账号不锁任何人；在本设备登录成功过的浏览器带「受信设备」cookie，
//   账号被锁时仍可在本设备登录（仍受每 IP 限速）。
// - Sessions can be revoked without rotating ADMIN_AUTH_SECRET (rotating it would also break the
//   encrypted Gmail app passwords): logout revokes this session; "退出所有设备" bumps a per-user
//   min-issued-at. Tables: crm_revoked_sessions, crm_session_state.
// - Session cookie uses __Host-wg_admin_session (Secure; Path=/; HttpOnly; SameSite=Lax; no Domain).

const SESSION_COOKIE_NAME = "__Host-wg_admin_session";
const TRUSTED_COOKIE_NAME = "__Host-wg_trusted_device";
const SESSION_TTL_SEC = 86400 * 30;
const TRUSTED_TTL_SEC = 86400 * 180;
export const PASSWORD_ACCOUNT_MAX_FAILS = 10; // 每账号每小时
export const PASSWORD_IP_MAX_TRIES = 5;      // 每 IP 每 10 分钟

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

// 会话令牌：btoa("email|exp|iat|sig")，sig = HMAC(email|exp|iat)。
// 旧版三段式 "email|exp|sig" 仍然认（iat 按 exp−30 天推算），升级不会把在线的人踢下线。
export async function createSessionToken(secret, email, nowSec = Math.floor(Date.now() / 1000)) {
  const exp = nowSec + SESSION_TTL_SEC;
  const payload = `${email}|${exp}|${nowSec}`;
  const sig = await hmacSha256Hex(secret, payload);
  return btoa(`${payload}|${sig}`);
}

// 只验签名与有效期（不查吊销表）；返回 { email, exp, iat, sig } 或 null
export async function parseSessionToken(secret, token) {
  if (!token || !secret) return null;
  try {
    const raw = atob(token);
    const parts = raw.split("|");
    let email, expStr, iatStr, sig, payload;
    if (parts.length === 3) {
      [email, expStr, sig] = parts;
      payload = `${email}|${expStr}`;
      iatStr = String(Number(expStr) - SESSION_TTL_SEC);
    } else if (parts.length === 4) {
      [email, expStr, iatStr, sig] = parts;
      payload = `${email}|${expStr}|${iatStr}`;
    } else return null;
    const exp = Number(expStr), iat = Number(iatStr);
    if (!exp || !Number.isFinite(iat) || Math.floor(Date.now() / 1000) > exp) return null;
    const expected = await hmacSha256Hex(secret, payload);
    if (!timingSafeEqualStr(expected, sig)) return null;
    return { email, exp, iat, sig };
  } catch {
    return null;
  }
}

export async function verifySessionToken(secret, token) {
  const t = await parseSessionToken(secret, token);
  return t ? t.email : null;
}

// ---- 会话吊销（不换 ADMIN_AUTH_SECRET） ----
let sessionTablesReady = false;
async function ensureSessionTables(db) {
  if (sessionTablesReady || !db) return;
  await db.batch([
    db.prepare("CREATE TABLE IF NOT EXISTS crm_revoked_sessions (sig TEXT PRIMARY KEY, exp INTEGER NOT NULL)"),
    db.prepare("CREATE TABLE IF NOT EXISTS crm_session_state (user_key TEXT PRIMARY KEY, min_iat INTEGER NOT NULL DEFAULT 0)")
  ]);
  sessionTablesReady = true;
}
const revocationCache = new Map(); // sig -> { revoked, at }，每 isolate 缓存 30 秒，省 D1 读取
const REVOCATION_CACHE_MS = 30000;

export async function isSessionRevoked(db, t) {
  if (!db || !t) return false;
  const hit = revocationCache.get(t.sig);
  if (hit && Date.now() - hit.at < REVOCATION_CACHE_MS) return hit.revoked;
  let revoked = false;
  try {
    await ensureSessionTables(db);
    const row = await db.prepare(
      "SELECT (SELECT 1 FROM crm_revoked_sessions WHERE sig = ?) AS r, (SELECT min_iat FROM crm_session_state WHERE user_key = ?) AS m"
    ).bind(t.sig, String(t.email).toLowerCase()).first();
    revoked = !!(row && (Number(row.r) === 1 || (row.m != null && t.iat < Number(row.m))));
  } catch (e) {
    // 查不到吊销表时放行（避免数据库抖动把所有人锁在外面），但记录日志
    console.error("[auth] 会话吊销检查失败，暂按有效处理", String(e && e.message || e));
    return false;
  }
  if (revocationCache.size > 500) revocationCache.clear();
  revocationCache.set(t.sig, { revoked, at: Date.now() });
  return revoked;
}

export async function revokeSession(db, t) {
  if (!db || !t) return;
  await ensureSessionTables(db);
  const now = Math.floor(Date.now() / 1000);
  await db.batch([
    db.prepare("DELETE FROM crm_revoked_sessions WHERE exp < ?").bind(now),
    db.prepare("INSERT INTO crm_revoked_sessions (sig, exp) VALUES (?, ?) ON CONFLICT(sig) DO NOTHING").bind(t.sig, t.exp)
  ]);
  revocationCache.set(t.sig, { revoked: true, at: Date.now() });
}

// 让该账号在此刻之前签发的所有会话失效（退出所有设备）
export async function revokeAllSessionsFor(db, email, nowSec = Math.floor(Date.now() / 1000)) {
  if (!db || !email) return;
  await ensureSessionTables(db);
  await db.prepare(
    "INSERT INTO crm_session_state (user_key, min_iat) VALUES (?, ?) ON CONFLICT(user_key) DO UPDATE SET min_iat = excluded.min_iat"
  ).bind(String(email).toLowerCase(), nowSec + 1).run();
  revocationCache.clear();
}

// ---- 受信设备：本浏览器登录成功过，账号被锁时仍可在这里用密码登录 ----
export async function createTrustedDeviceToken(secret, userId, nowSec = Math.floor(Date.now() / 1000)) {
  const exp = nowSec + TRUSTED_TTL_SEC;
  const payload = `trusted|${userId}|${exp}`;
  return btoa(`${payload}|${await hmacSha256Hex(secret, payload)}`);
}
export async function isTrustedDeviceFor(secret, token, userId) {
  if (!token || !secret) return false;
  try {
    const parts = atob(token).split("|");
    if (parts.length !== 4 || parts[0] !== "trusted" || parts[1] !== userId) return false;
    if (Math.floor(Date.now() / 1000) > Number(parts[2])) return false;
    const expected = await hmacSha256Hex(secret, `trusted|${parts[1]}|${parts[2]}`);
    return timingSafeEqualStr(expected, parts[3]);
  } catch {
    return false;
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
  const t = await parseSessionToken(secret, token);
  if (t && !(await isSessionRevoked(env.DB, t))) {
    return { ok: true, mode: "session", email: t.email };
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
  <title>赛得宝全自动获客 · 安全登录</title>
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
    .remember { display: flex; align-items: center; gap: 8px; font-weight: 400; font-size: 12px; color: #6d6d6d; margin: -4px 0 14px; }
    .remember input { width: auto; margin: 0; }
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
      <strong style="font-size:16px;letter-spacing:0.04em;">赛得宝全自动获客</strong>
      <span class="badge">Admin</span>
    </div>
    <h1>管理后台登录</h1>
    <p>请输入您的账号与密码登录（勾选保存登录可 30 天免登录）。</p>

    <!-- 默认：账号密码登录 -->
    <div id="mode-pass">
      <label for="login-user">账号</label>
      <input type="text" id="login-user" placeholder="如：jiangziwen / chenbohan 或姓名" autocomplete="username">
      <label for="login-pass">密码</label>
      <input type="password" id="login-pass" placeholder="请输入登录密码" autocomplete="current-password">
      <label class="remember"><input type="checkbox" id="login-remember" checked> 保存登录，30 天内打开不用再输密码（点「切换账号」退出后需重新登录）</label>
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
      const rememberEl = document.getElementById('login-remember');
      const LAST_USER_KEY = 'wg_last_login_user';
      try { const last = localStorage.getItem(LAST_USER_KEY); if (last) userEl.value = last; } catch (e) {}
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
            body: JSON.stringify({ action: 'password', username, password, remember: rememberEl.checked })
          });
          const d = await r.json();
          if (!d.ok) throw new Error(d.message || '账号或密码错误');
          try { if (rememberEl.checked) localStorage.setItem(LAST_USER_KEY, username); else localStorage.removeItem(LAST_USER_KEY); } catch (e) {}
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
            body: JSON.stringify({ action: 'verify', email, code, remember: true })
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

      if (userEl.value) passEl.focus(); else userEl.focus();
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
  // 退出：把当前会话令牌记入吊销表（被抄走的 cookie 也随之失效）；all=true 时让该账号所有设备的会话失效
  if (body.action === "logout") {
    const clearCookie = `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
    const t = await parseSessionToken(secret, parseCookies(request.headers.get("Cookie"))[SESSION_COOKIE_NAME]);
    let revoked = false;
    if (t) {
      try {
        if (body.all === true) await revokeAllSessionsFor(env.DB, t.email);
        else await revokeSession(env.DB, t);
        revoked = true;
      } catch (e) {
        console.error("[auth] 退出时吊销会话失败", String(e && e.message || e));
      }
    }
    return jsonResp({ ok: true, revoked, all: body.all === true && revoked }, 200, { "Set-Cookie": clearCookie });
  }

  // 2. Independent username + password login (蒋子文 -> ADMIN_PASSWORD; 陈波含 -> CHENBOHAN_PASSWORD)
  if (body.action === "password") {
    const rawUser = String(body.username || body.user || body.owner || "").trim();
    const picked = findCrmUserStrict(rawUser) || (rawUser.toLowerCase() === allowedEmail ? CRM_USERS[0] : null);

    // Per-IP limit: max 5 attempts in 10 minutes
    const ipAttempts = await countWindowEvents(env.DB, `pw_try:${ip}`, 600);
    if (ipAttempts >= PASSWORD_IP_MAX_TRIES) {
      return jsonResp({ ok: false, error: "rate_limited", message: "尝试次数过多，请 10 分钟后再试" }, 429);
    }
    await recordWindowEvent(env.DB, `pw_try:${ip}`);

    // 账号不存在：只计每 IP 次数，不计入任何账号的失败（以前会算进全站熔断，导致所有人被锁）
    if (!picked) {
      return jsonResp({ ok: false, error: "unauthorized", message: "账号不存在（支持 jiangziwen / chenbohan 或中文姓名）" }, 401);
    }

    // 每账号失败锁定：1 小时内输错 10 次只锁这个账号；本浏览器登录成功过（受信设备）不受此锁
    const trusted = await isTrustedDeviceFor(secret, parseCookies(request.headers.get("Cookie"))[TRUSTED_COOKIE_NAME], picked.id);
    const acctKey = `pw_fail:acct:${picked.id}`;
    if (!trusted) {
      const acctFails = await countWindowEvents(env.DB, acctKey, 3600);
      if (acctFails >= PASSWORD_ACCOUNT_MAX_FAILS) {
        return jsonResp({ ok: false, error: "rate_limited", message: `${picked.name}的账号 1 小时内密码输错过多，已暂时锁定；请在之前登录过的电脑上登录，或改用邮箱验证码登录` }, 429);
      }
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
      await recordWindowEvent(env.DB, acctKey);
      return jsonResp({ ok: false, error: "unauthorized", message: "账号或密码错误" }, 401);
    }

    const sessionToken = await createSessionToken(secret, picked.id);
    const trustedToken = await createTrustedDeviceToken(secret, picked.id);
    const headers = new Headers({ "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
    // 保存登录（默认）：cookie 保留 30 天，关浏览器再开不用重新登录；不勾选：关掉浏览器即失效
    const keep = body.remember !== false;
    headers.append("Set-Cookie", `${SESSION_COOKIE_NAME}=${sessionToken}; Path=/; HttpOnly; Secure; SameSite=Lax${keep ? `; Max-Age=${SESSION_TTL_SEC}` : ""}`);
    headers.append("Set-Cookie", `${TRUSTED_COOKIE_NAME}=${trustedToken}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${TRUSTED_TTL_SEC}`);
    return new Response(JSON.stringify({ ok: true, user: picked }), { status: 200, headers });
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
