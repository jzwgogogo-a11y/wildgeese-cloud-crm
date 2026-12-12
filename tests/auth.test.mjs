// 登录与会话：每账号锁定（不再全站熔断）、受信设备、会话吊销（不换密钥）
import { test } from "node:test";
import assert from "node:assert/strict";

const SECRET = "x".repeat(40);
const PASS = "Correct-Horse-2026";

function fakeDb() {
  const rate = []; const revoked = new Map(); const state = new Map();
  const db = {
    rate, revoked, state,
    prepare(sql) {
      const st = {
        args: [],
        bind(...a) { st.args = a; return st; },
        async first() {
          if (sql.startsWith("SELECT COUNT(*) AS cnt FROM rate_limits")) {
            const [key, since] = st.args;
            return { cnt: rate.filter((r) => r.ip === key && r.created_at >= since).length };
          }
          if (sql.includes("FROM crm_revoked_sessions WHERE sig")) {
            const [sig, user] = st.args;
            return { r: revoked.has(sig) ? 1 : null, m: state.has(user) ? state.get(user) : null };
          }
          return null;
        },
        async run() {
          if (sql.startsWith("INSERT INTO rate_limits")) rate.push({ ip: st.args[0], created_at: st.args[1] });
          if (sql.startsWith("INSERT INTO crm_session_state")) state.set(st.args[0], st.args[1]);
          if (sql.startsWith("INSERT INTO crm_revoked_sessions")) revoked.set(st.args[0], st.args[1]);
          return { meta: {} };
        },
        async all() { return { results: [] }; }
      };
      return st;
    },
    async batch(list) { for (const s of list) await s.run(); return []; }
  };
  return db;
}

const auth = await import("../functions/api/_auth.js");

function req(body, { ip = "1.1.1.1", cookie = "" } = {}) {
  return new Request("https://crm.example/api/auth/otp", {
    method: "POST",
    headers: { "Content-Type": "application/json", "CF-Connecting-IP": ip, Cookie: cookie },
    body: JSON.stringify(body)
  });
}
const envOf = (DB) => ({ DB, ADMIN_AUTH_SECRET: SECRET, ADMIN_ALLOWED_EMAIL: "admin@example.com", ADMIN_PASSWORD: PASS, CHENBOHAN_PASSWORD: "Other-Strong-Pass-1" });
const login = (env, body, opt) => auth.handleOtpRequest({ request: req({ action: "password", ...body }, opt), env });
const cookiesOf = (res) => (res.headers.getSetCookie ? res.headers.getSetCookie() : [res.headers.get("Set-Cookie")]).map((c) => c.split(";")[0]).join("; ");

test("别人乱输不存在的账号、或猜另一个账号，不会锁住蒋子文", async () => {
  const DB = fakeDb(); const env = envOf(DB);
  for (let i = 0; i < 40; i++) await login(env, { username: "nobody" + i, password: "x" }, { ip: `9.9.9.${i}` });
  for (let i = 0; i < 12; i++) await login(env, { username: "chenbohan", password: "wrong" }, { ip: `8.8.8.${i}` });
  const ok = await login(env, { username: "jiangziwen", password: PASS }, { ip: "1.2.3.4" });
  assert.equal(ok.status, 200);
  const locked = await login(env, { username: "chenbohan", password: "Other-Strong-Pass-1" }, { ip: "7.7.7.7" });
  assert.equal(locked.status, 429, "被猜错 10 次以上的账号在新设备上暂时锁定");
});

test("受信设备在账号被锁时仍能登录", async () => {
  const DB = fakeDb(); const env = envOf(DB);
  const first = await login(env, { username: "jiangziwen", password: PASS }, { ip: "1.2.3.4" });
  const cookie = cookiesOf(first);
  assert.match(cookie, /__Host-wg_trusted_device=/);
  for (let i = 0; i < 12; i++) await login(env, { username: "jiangziwen", password: "wrong" }, { ip: `6.6.6.${i}` });
  const blocked = await login(env, { username: "jiangziwen", password: PASS }, { ip: "5.5.5.5" });
  assert.equal(blocked.status, 429);
  const viaTrusted = await login(env, { username: "jiangziwen", password: PASS }, { ip: "1.2.3.4", cookie });
  assert.equal(viaTrusted.status, 200);
});

test("退出后旧 cookie 失效；退出所有设备让此前签发的会话全部失效", async () => {
  const DB = fakeDb(); const env = envOf(DB);
  const a = cookiesOf(await login(env, { username: "jiangziwen", password: PASS }, { ip: "1.1.1.1" }));
  const b = cookiesOf(await login(env, { username: "jiangziwen", password: PASS }, { ip: "1.1.1.2" }));
  const check = (cookie) => auth.isAuthorizedRequest(new Request("https://crm.example/", { headers: { Cookie: cookie } }), env);
  assert.equal((await check(a)).ok, true);
  await auth.handleOtpRequest({ request: req({ action: "logout" }, { cookie: a }), env });
  assert.equal((await check(a)).ok, false, "退出的这个会话失效");
  await auth.handleOtpRequest({ request: req({ action: "logout", all: true }, { cookie: b }), env });
  assert.equal((await check(b)).ok, false, "退出所有设备后其他会话也失效");
});

test("旧版三段式令牌仍然有效（升级不踢人）", async () => {
  const DB = fakeDb(); const env = envOf(DB);
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = Array.from(new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(`jiangziwen|${exp}`)))).map((x) => x.toString(16).padStart(2, "0")).join("");
  const token = btoa(`jiangziwen|${exp}|${sig}`);
  const r = await auth.isAuthorizedRequest(new Request("https://crm.example/", { headers: { Cookie: `__Host-wg_admin_session=${token}` } }), env);
  assert.equal(r.ok, true);
  assert.equal(r.email, "jiangziwen");
});

test("保存登录：默认 30 天；不勾选则关浏览器失效", async () => {
  const env = envOf(fakeDb());
  const keep = await login(env, { username: "jiangziwen", password: PASS }, { ip: "3.3.3.1" });
  const all1 = keep.headers.getSetCookie().join("\n");
  assert.match(all1, /__Host-wg_admin_session=[^;]+;[^\n]*Max-Age=2592000/);
  const once = await login(env, { username: "jiangziwen", password: PASS, remember: false }, { ip: "3.3.3.2" });
  const sess = once.headers.getSetCookie().find((c) => c.startsWith("__Host-wg_admin_session="));
  assert.ok(sess && !/Max-Age/.test(sess));
});
