// 开发信发送合规与防封号（2026-12-12 审查整改）：
// 1. 退订：每封直发邮件带退订链接 + List-Unsubscribe / List-Unsubscribe-Post 邮件头（RFC 8058 一键退订）；
//    退订后写 crm_unsubscribes，并把线索标记 do_not_contact=1，之后服务端拒发。
// 2. 每日上限：每个发件地址滚动 24 小时（含「本机 Gmail 发完记台账」的）最多发 OUTREACH_DAILY_LIMIT 封（默认 80，可在 Cloudflare
//    环境变量里改）。Gmail 个人账号官方上限约 500/天，但冷开发信量一大就容易被判垃圾、封号，
//    默认 80（2026-12-12 用户定）。
// 3. 防重复：同一收件地址正在发送中（2 分钟内）拒发；同一收件地址同一阶段 3 天内已发过拒发；
//    首封（intro）该地址以前发过就拒发——单封发送界面可确认后带 confirmDuplicate 强制再发，批量不强制。
import { ensureColumns } from "./_schema.js";

export const DEFAULT_DAILY_LIMIT = 80;
export const DUPLICATE_STAGE_DAYS = 3;
export const SENDING_LOCK_SECONDS = 120;

export function dailyLimitOf(env) {
  const n = Number(env && env.OUTREACH_DAILY_LIMIT);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : DEFAULT_DAILY_LIMIT;
}

let guardSchemaReady = false;
export async function ensureOutreachGuardSchema(env) {
  if (guardSchemaReady) return;
  await ensureColumns(env, [["crm_leads", "do_not_contact", "INTEGER DEFAULT 0"]]);
  await env.DB.prepare(
    `CREATE TABLE IF NOT EXISTS crm_unsubscribes (
       email TEXT PRIMARY KEY,
       lead_id INTEGER DEFAULT 0,
       log_id INTEGER DEFAULT 0,
       source TEXT DEFAULT '',
       created_at TEXT DEFAULT (datetime('now'))
     )`
  ).run();
  guardSchemaReady = true;
}

export function unsubscribeUrl(origin, token) {
  const base = String(origin || "https://crm.wildgeeseworkwear.com").replace(/\/$/, "");
  return `${base}/api/track/unsubscribe?t=${token}`;
}

// 正文末尾的退订说明（按信件语言）。放在签名之后，纯文本与 HTML 两个版本都带。
export const UNSUBSCRIBE_LINE = {
  en: "If you'd prefer not to receive further emails from us, you can unsubscribe here: {url}",
  de: "Wenn Sie keine weiteren E-Mails von uns erhalten möchten, können Sie sich hier abmelden: {url}",
  fr: "Si vous ne souhaitez plus recevoir nos e-mails, vous pouvez vous désinscrire ici : {url}",
  es: "Si prefiere no recibir más correos nuestros, puede darse de baja aquí: {url}",
  pt: "Se preferir não receber mais e-mails nossos, pode cancelar a inscrição aqui: {url}",
  ru: "Если вы не хотите больше получать наши письма, отпишитесь здесь: {url}",
  ar: "إذا كنت تفضل عدم تلقي رسائل أخرى منا، يمكنك إلغاء الاشتراك من هنا: {url}",
  zh: "如不希望再收到我们的邮件，可在此退订：{url}"
};

export function withUnsubscribeFooter(body, lang, url) {
  const line = (UNSUBSCRIBE_LINE[lang] || UNSUBSCRIBE_LINE.en).replace("{url}", url);
  const text = String(body || "").replace(/\s+$/, "");
  if (text.includes(url)) return text;
  return `${text}\n\n--\n${line}`;
}

// RFC 2369 / RFC 8058：HTTPS 一键退订 + mailto 兜底（mailto 发到发件地址本身，人工处理）
export function unsubscribeHeaders(url, fromEmail) {
  const mailto = `mailto:${fromEmail}?subject=unsubscribe`;
  return [
    `List-Unsubscribe: <${url}>, <${mailto}>`,
    "List-Unsubscribe-Post: List-Unsubscribe=One-Click"
  ];
}

export async function isUnsubscribed(env, email, lead) {
  if (lead && Number(lead.do_not_contact || 0) === 1) return true;
  const e = String(email || "").trim().toLowerCase();
  if (!e) return false;
  const row = await env.DB.prepare(`SELECT email FROM crm_unsubscribes WHERE email = ?`).bind(e).first();
  return Boolean(row);
}

export async function sentInLast24h(env, fromEmail) {
  const row = await env.DB.prepare(
    `SELECT COUNT(*) AS cnt FROM crm_email_logs
     WHERE from_email = ? AND status IN ('sent','sending')
       AND created_at >= datetime('now', '-24 hours')`
  ).bind(fromEmail).first();
  return Number(row && row.cnt || 0);
}

// 发送前检查（不含并发锁，见 claimSendingSlot）。返回 null 表示可以发；否则返回 {error, message, status}
export async function checkBeforeSend(env, { lead, toEmail, fromEmail, stage, confirmDuplicate }) {
  if (String(lead && lead.status || "") === "bounced") {
    return { status: 409, error: "lead_bounced", message: "这家已标记退信无效，不再发送" };
  }
  if (await isUnsubscribed(env, toEmail, lead)) {
    return { status: 409, error: "unsubscribed", message: `${toEmail} 已退订，按规定不再给他发开发信` };
  }
  const limit = dailyLimitOf(env);
  const used = await sentInLast24h(env, fromEmail);
  if (used >= limit) {
    return { status: 429, error: "daily_limit_reached", message: `发件邮箱 ${fromEmail} 近 24 小时已发 ${used} 封，达到每日上限 ${limit} 封，请明天再发（防止 Gmail 判垃圾/封号）` };
  }
  if (!confirmDuplicate) {
    const recent = await env.DB.prepare(
      `SELECT id, stage, created_at FROM crm_email_logs
       WHERE lower(to_email) = ? AND status IN ('sent','sending')
         AND ((stage = ? AND created_at >= datetime('now', ?)) OR (? = 'intro' AND stage = 'intro'))
       ORDER BY id DESC LIMIT 1`
    ).bind(toEmail, stage, `-${DUPLICATE_STAGE_DAYS} days`, stage).first();
    if (recent) {
      return {
        status: 409, error: "duplicate_recent",
        message: stage === "intro"
          ? `${toEmail} 以前已经发过首封（${recent.created_at} UTC），默认不重复发`
          : `${toEmail} 在 ${DUPLICATE_STAGE_DAYS} 天内已经发过同一阶段的信（${recent.created_at} UTC），默认不重复发`
      };
    }
  }
  return null;
}

// 并发锁：台账先插一条 sending，再看同一收件地址 2 分钟内有没有更早的 sending/sent；
// 有就说明另一请求（双击、两个标签页）抢先了，删掉自己这条并拒发。
export async function claimSendingSlot(env, logId, toEmail) {
  const earlier = await env.DB.prepare(
    `SELECT id FROM crm_email_logs WHERE lower(to_email) = ? AND id < ? AND status IN ('sending','sent')
       AND created_at >= datetime('now', ?) LIMIT 1`
  ).bind(toEmail, logId, `-${SENDING_LOCK_SECONDS} seconds`).first();
  return !earlier;
}

export async function recordUnsubscribe(env, { email, leadId, logId, source }) {
  await ensureOutreachGuardSchema(env);
  const e = String(email || "").trim().toLowerCase();
  if (!e) return;
  const stmts = [
    env.DB.prepare(
      `INSERT INTO crm_unsubscribes (email, lead_id, log_id, source) VALUES (?, ?, ?, ?)
       ON CONFLICT(email) DO NOTHING`
    ).bind(e, Number(leadId || 0), Number(logId || 0), String(source || "").slice(0, 40)),
    env.DB.prepare(
      `UPDATE crm_leads SET do_not_contact = 1, next_follow_at = '', updated_at = datetime('now')
       WHERE lower(email) = ? OR id = ?`
    ).bind(e, Number(leadId || 0))
  ];
  await env.DB.batch(stmts);
}
