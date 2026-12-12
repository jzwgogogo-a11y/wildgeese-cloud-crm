// 开发信打开/点击追踪：只对后台「直接发送」的邮件生效（Gmail 手动发的没有像素，追踪不到）。
// 原理：直发邮件是 multipart（纯文本 + HTML），HTML 里嵌 1x1 透明像素（唯一 token 关联发信台账），
// 官网链接改走点击跳转接口记录。对方打开邮件加载图片 -> 记录打开；点链接 -> 记录点击。
// 准确性边界（页面提示同步）：屏蔽图片则看不到打开；Apple 邮件隐私保护会预加载图片造成
// 「疑似自动打开」；企业邮箱安全扫描也会预取。机器打开单独计数、不进动态评分。
import { ensureColumns } from "./_schema.js";

export const EMAIL_LOG_EXTRA = [
  ["crm_email_logs", "stage", "TEXT DEFAULT ''"],
  // 0017: 打开/点击追踪（token 关联台账；open_count 只数真人打开，机器打开单独计）
  ["crm_email_logs", "track_token", "TEXT DEFAULT ''"],
  ["crm_email_logs", "open_count", "INTEGER DEFAULT 0"],
  ["crm_email_logs", "machine_open_count", "INTEGER DEFAULT 0"],
  ["crm_email_logs", "first_open_at", "TEXT DEFAULT ''"],
  ["crm_email_logs", "last_open_at", "TEXT DEFAULT ''"],
  ["crm_email_logs", "click_count", "INTEGER DEFAULT 0"],
  ["crm_email_logs", "first_click_at", "TEXT DEFAULT ''"],
  ["crm_email_logs", "last_click_at", "TEXT DEFAULT ''"]
];

let schemaReady = false;
export async function ensureTrackingSchema(env) {
  if (schemaReady) return;
  await ensureColumns(env, EMAIL_LOG_EXTRA);
  try {
    await env.DB.prepare(
      `CREATE TABLE IF NOT EXISTS crm_email_events (
         id INTEGER PRIMARY KEY AUTOINCREMENT,
         log_id INTEGER NOT NULL,
         lead_id INTEGER NOT NULL,
         event_type TEXT NOT NULL,
         is_machine INTEGER DEFAULT 0,
         machine_reason TEXT DEFAULT '',
         target_url TEXT DEFAULT '',
         user_agent TEXT DEFAULT '',
         ip_hash TEXT DEFAULT '',
         country TEXT DEFAULT '',
         created_at TEXT DEFAULT (datetime('now'))
       )`
    ).run();
    await env.DB.prepare(`CREATE INDEX IF NOT EXISTS idx_crm_email_events_log ON crm_email_events(log_id, event_type, created_at)`).run();
    await env.DB.prepare(`CREATE UNIQUE INDEX IF NOT EXISTS idx_crm_email_logs_token ON crm_email_logs(track_token) WHERE track_token <> ''`).run();
  } catch {}
  schemaReady = true;
}

export function newTrackToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(18));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function escHtml(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// 只允许跳转到自家域名，防止追踪接口被当开放重定向滥用
export function safeClickTarget(raw) {
  try {
    const u = new URL(String(raw || ""));
    if (u.protocol !== "https:" && u.protocol !== "http:") return "";
    const host = u.hostname.toLowerCase();
    if (host === "wildgeeseworkwear.com" || host.endsWith(".wildgeeseworkwear.com")) return u.toString();
    return "";
  } catch { return ""; }
}

// 纯文本正文 -> HTML：转义、链接改走点击追踪、保留换行、末尾嵌打开像素
export function buildTrackedHtml(bodyText, { origin, token }) {
  const base = String(origin || "https://crm.wildgeeseworkwear.com").replace(/\/$/, "");
  const escaped = escHtml(bodyText);
  const linked = escaped.replace(/https?:\/\/[^\s<>"']+/g, (url) => {
    const clean = url.replace(/[.,;:!?)]+$/, "");
    const tail = url.slice(clean.length);
    const target = safeClickTarget(clean.replace(/&amp;/g, "&"));
    if (!target) return url;
    // 退订等自家追踪接口链接原样保留，不包一层点击追踪（退订不能算「真人点击」互动）
    if (/\/api\/track\//.test(new URL(target).pathname)) return `<a href="${escHtml(target)}">${escHtml(clean)}</a>${tail}`;
    const href = `${base}/api/track/click?t=${token}&u=${encodeURIComponent(target)}`;
    return `<a href="${escHtml(href)}">${escHtml(clean)}</a>${tail}`;
  });
  const paragraphs = linked.split(/\n{2,}/).map((p) =>
    `<p style="margin:0 0 14px 0">${p.replace(/\n/g, "<br>")}</p>`).join("");
  return `<!DOCTYPE html><html><body style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.6;color:#222222">${paragraphs}` +
    `<img src="${base}/api/track/open?t=${token}" width="1" height="1" alt="" style="display:none;width:1px;height:1px;border:0"></body></html>`;
}

// 机器打开识别：安全扫描/预取类 UA 直接判机器；Apple/Gmail 图片代理本身是真人读信的常见通道，
// 不单独判机器，但「发送后 60 秒内 + 代理/扫描特征」标疑似自动打开（Apple 隐私预取典型形态）。
const SCANNER_UA_RE = /(proofpoint|mimecast|barracuda|safelinks|microsoft.*atp|defender|symantec|messagelabs|trendmicro|fortinet|fireeye|urlscan|headless|phantomjs|python-requests|curl\/|wget|bot|crawler|spider|scanner|prefetch|preview)/i;
const PROXY_UA_RE = /(googleimageproxy|ggpht|apple.*proxy|icloud.*proxy|yahoomailproxy|outlook.*proxy)/i;

export function classifyOpen(userAgent, secondsSinceSent) {
  const ua = String(userAgent || "");
  if (!ua) return { machine: true, reason: "无浏览器标识，疑似自动打开" };
  if (SCANNER_UA_RE.test(ua)) return { machine: true, reason: "邮箱安全扫描/自动预取" };
  if (PROXY_UA_RE.test(ua) && secondsSinceSent != null && secondsSinceSent < 60) {
    return { machine: true, reason: "疑似自动打开（邮件隐私预加载，如 Apple 邮件隐私保护）" };
  }
  return { machine: false, reason: "" };
}

async function ipHash(request) {
  const ip = request.headers.get("cf-connecting-ip") || "";
  if (!ip) return "";
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(ip + "|wg-track"));
  return Array.from(new Uint8Array(digest).slice(0, 8), (b) => b.toString(16).padStart(2, "0")).join("");
}

function parseDbTime(s) {
  // D1 datetime('now') 是 UTC "YYYY-MM-DD HH:MM:SS"
  const t = Date.parse(String(s || "").replace(" ", "T") + "Z");
  return Number.isFinite(t) ? t : null;
}

async function findLog(env, token) {
  if (!/^[a-f0-9]{24,64}$/.test(String(token || ""))) return null;
  await ensureTrackingSchema(env);
  return env.DB.prepare(
    `SELECT id, lead_id, status, created_at, open_count, machine_open_count, click_count FROM crm_email_logs WHERE track_token = ?`
  ).bind(token).first();
}

// 记录一次打开。返回 {found, machine, deduped}；同 token 同访客 2 分钟内重复打开合并只计一次。
export async function recordOpen(env, token, request) {
  const log = await findLog(env, token);
  if (!log) return { found: false };
  const ua = (request.headers.get("user-agent") || "").slice(0, 300);
  const hash = await ipHash(request);
  const sentAt = parseDbTime(log.created_at);
  const secs = sentAt ? Math.max(0, Math.round((Date.now() - sentAt) / 1000)) : null;
  const { machine, reason } = classifyOpen(ua, secs);
  try {
    const recent = await env.DB.prepare(
      `SELECT id FROM crm_email_events WHERE log_id = ? AND event_type = 'open' AND ip_hash = ? AND user_agent = ?
       AND created_at >= datetime('now', '-120 seconds') ORDER BY id DESC LIMIT 1`
    ).bind(log.id, hash, ua).first();
    if (recent) return { found: true, machine, deduped: true };
    await env.DB.prepare(
      `INSERT INTO crm_email_events (log_id, lead_id, event_type, is_machine, machine_reason, user_agent, ip_hash, country)
       VALUES (?, ?, 'open', ?, ?, ?, ?, ?)`
    ).bind(log.id, log.lead_id, machine ? 1 : 0, reason, ua, hash,
      (request.cf && request.cf.country) || request.headers.get("cf-ipcountry") || "").run();
    if (machine) {
      await env.DB.prepare(
        `UPDATE crm_email_logs SET machine_open_count = COALESCE(machine_open_count,0) + 1 WHERE id = ?`
      ).bind(log.id).run();
    } else {
      await env.DB.prepare(
        `UPDATE crm_email_logs SET open_count = COALESCE(open_count,0) + 1,
         first_open_at = CASE WHEN COALESCE(first_open_at,'') = '' THEN datetime('now') ELSE first_open_at END,
         last_open_at = datetime('now') WHERE id = ?`
      ).bind(log.id).run();
    }
  } catch {}
  return { found: true, machine, deduped: false };
}

// 记录一次链接点击（真人信号强；点击同时视为已打开）。同访客同链接 2 分钟内合并。
export async function recordClick(env, token, targetUrl, request) {
  const log = await findLog(env, token);
  if (!log) return { found: false };
  const ua = (request.headers.get("user-agent") || "").slice(0, 300);
  const hash = await ipHash(request);
  const { machine, reason } = classifyOpen(ua, null);
  try {
    const recent = await env.DB.prepare(
      `SELECT id FROM crm_email_events WHERE log_id = ? AND event_type = 'click' AND ip_hash = ? AND target_url = ?
       AND created_at >= datetime('now', '-120 seconds') ORDER BY id DESC LIMIT 1`
    ).bind(log.id, hash, targetUrl).first();
    if (recent) return { found: true, machine, deduped: true };
    await env.DB.prepare(
      `INSERT INTO crm_email_events (log_id, lead_id, event_type, is_machine, machine_reason, target_url, user_agent, ip_hash, country)
       VALUES (?, ?, 'click', ?, ?, ?, ?, ?, ?)`
    ).bind(log.id, log.lead_id, machine ? 1 : 0, reason, targetUrl, ua, hash,
      (request.cf && request.cf.country) || request.headers.get("cf-ipcountry") || "").run();
    if (!machine) {
      await env.DB.prepare(
        `UPDATE crm_email_logs SET click_count = COALESCE(click_count,0) + 1,
         first_click_at = CASE WHEN COALESCE(first_click_at,'') = '' THEN datetime('now') ELSE first_click_at END,
         last_click_at = datetime('now'),
         open_count = CASE WHEN COALESCE(open_count,0) = 0 THEN 1 ELSE open_count END,
         first_open_at = CASE WHEN COALESCE(first_open_at,'') = '' THEN datetime('now') ELSE first_open_at END,
         last_open_at = datetime('now')
         WHERE id = ?`
      ).bind(log.id).run();
    }
  } catch {}
  return { found: true, machine, deduped: false };
}

// 每条线索的追踪汇总（列表/详情/评分用）：真人打开/点击、机器打开、最近一封状态
export async function leadTrackingMap(env, leadIds) {
  const map = new Map();
  const ids = [...new Set((leadIds || []).map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  if (!ids.length) return map;
  await ensureTrackingSchema(env);
  try {
    const ph = ids.map(() => "?").join(",");
    const { results } = await env.DB.prepare(
      `SELECT lead_id,
         SUM(CASE WHEN track_token <> '' THEN 1 ELSE 0 END) AS tracked_sent,
         COALESCE(SUM(open_count),0) AS open_count,
         COALESCE(SUM(machine_open_count),0) AS machine_open_count,
         COALESCE(SUM(click_count),0) AS click_count,
         MIN(NULLIF(first_open_at,'')) AS first_open_at,
         MAX(NULLIF(last_open_at,'')) AS last_open_at,
         MAX(NULLIF(last_click_at,'')) AS last_click_at
       FROM crm_email_logs WHERE lead_id IN (${ph}) GROUP BY lead_id`
    ).bind(...ids).all();
    for (const r of results || []) {
      map.set(r.lead_id, {
        tracked_sent: Number(r.tracked_sent || 0),
        open_count: Number(r.open_count || 0),
        machine_open_count: Number(r.machine_open_count || 0),
        click_count: Number(r.click_count || 0),
        first_open_at: r.first_open_at || "",
        last_open_at: r.last_open_at || "",
        last_click_at: r.last_click_at || ""
      });
    }
  } catch {}
  return map;
}
