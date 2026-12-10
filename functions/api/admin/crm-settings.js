import { jsonResponse } from "../_utils.js";
import { CRM_USERS } from "../_auth.js";
import { ensureColumns } from "../_schema.js";
import { listSenderAccounts, saveSenderCredential, deleteSenderCredential, sendViaSmtp } from "../_smtp.js";
// 开发信模板版本：2026-12-10 用户定稿新口径（短信/温暖问候/随和报价）后升为 2。
// 此前保存的自定义模板没有版本标记（旧口径，如结尾要款式报价+发目录），
// 读出时一律忽略、自动回落系统默认新模板，用户无需手动清理；
// 之后在模板区新保存的自定义会带上当前版本，正常生效。
export const TEMPLATE_VERSION = 2;
const TPL_EXTRA=[["crm_user_settings","templates_json","TEXT DEFAULT '{}'"]];

// 公司默认发件邮箱：开发信默认从 sales@mail 发出（info@ 仍可切换）；页面已去掉个人发信配置，
// 发件选项只剩公司邮箱（sales@mail / info@）。个人设置表仅保留签名与模板数据。
// 导出名 INFO_SENDER 为历史命名，保留以免改动各处 import。
export const INFO_SENDER = {
  user_id: "sales",
  name: "WILD GEESE",
  sender_email: "sales@mail.wildgeeseworkwear.com",
  sender_name: "WILD GEESE"
};

// sales 发件地址以带 mail 子域名的为准；数据库里若还存着旧地址，读出/保存时自动更正。
export function normalizeSenderEmail(email) {
  const e = String(email || "").trim().toLowerCase();
  return e === "sales@wildgeeseworkwear.com" ? "sales@mail.wildgeeseworkwear.com" : e;
}

const DEFAULTS = {
  sender_email: "sales@mail.wildgeeseworkwear.com",
  sender_name: "Wild Geese Workwear",
  whatsapp: "+86 185 5270 9488",
  phone: "+86 15050511528"
};

export async function getUserMailSettings(env, userId) {
  await ensureColumns(env, TPL_EXTRA);
  try {
    const row = await env.DB.prepare(
      `SELECT user_id, sender_email, sender_name, whatsapp, phone, templates_json, updated_at FROM crm_user_settings WHERE user_id = ?`
    ).bind(userId).first();
    if (row) {
      return {
        user_id: userId,
        sender_email: normalizeSenderEmail(row.sender_email) || DEFAULTS.sender_email,
        sender_name: row.sender_name || DEFAULTS.sender_name,
        whatsapp: row.whatsapp || DEFAULTS.whatsapp,
        phone: row.phone || DEFAULTS.phone,
        templates: (() => {
          try {
            const raw = JSON.parse(row.templates_json || "{}");
            const out = {};
            for (const [k, v] of Object.entries(raw || {})) {
              if (v && v.v === TEMPLATE_VERSION && (v.subject || v.body)) out[k] = { subject: v.subject || "", body: v.body || "", v: TEMPLATE_VERSION };
            }
            return out;
          } catch { return {}; }
        })(),
        updated_at: row.updated_at || ""
      };
    }
  } catch {
    // Table may not exist yet in edge case; fall back to defaults
  }
  return { user_id: userId, ...DEFAULTS, templates: {}, updated_at: "" };
}

export async function onRequestGet(context) {
  const { env } = context;
  const currentUser = (context.data && context.data.user) || CRM_USERS[0];
  const settings = await getUserMailSettings(env, currentUser.id);
  // 公司发件邮箱一次性配置状态（已配置/未配置，不含任何密码信息）
  let senderAccounts = [];
  try { senderAccounts = await listSenderAccounts(env); } catch {}
  // 自动化搜客「发件邮箱」选择只用公司邮箱：sales@mail 为默认并置顶，其次 info@
  // 及其他已配置的公司地址；不再提供个人账号发件选项。
  const senders = senderAccounts.map((a) => ({
    user_id: a.sender_email,
    name: a.sender_name || "WILD GEESE",
    sender_email: a.sender_email,
    sender_name: a.sender_name || "WILD GEESE",
    is_default: a.sender_email === INFO_SENDER.sender_email,
    direct_send: Boolean(a.configured)
  }));
  senders.sort((a, b) => Number(b.is_default) - Number(a.is_default));
  if (!senders.length) senders.push({ ...INFO_SENDER, user_id: INFO_SENDER.sender_email, is_default: true, direct_send: false });
  return jsonResponse({ ok: true, user: currentUser, settings, senders, senderAccounts });
}

export async function onRequestPut(context) {
  const { request, env } = context;
  const currentUser = (context.data && context.data.user) || CRM_USERS[0];
  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ ok: false, error: "invalid_json" }, 400);
  }

  // 公司发件邮箱凭据一次性配置（管理员填一次，全员共用；密码加密存服务端，永不回显）
  if (body.senderCredential && typeof body.senderCredential === "object") {
    try {
      if (body.senderCredential.clear) {
        await deleteSenderCredential(env, body.senderCredential.sender_email);
      } else {
        await saveSenderCredential(env, {
          senderEmail: body.senderCredential.sender_email,
          smtpUser: body.senderCredential.smtp_user,
          password: body.senderCredential.password,
          operator: currentUser.name
        });
      }
      const senderAccounts = await listSenderAccounts(env);
      return jsonResponse({ ok: true, senderAccounts });
    } catch (e) {
      return jsonResponse({ ok: false, error: "credential_error", message: String(e && e.message || e) }, 400);
    }
  }

  const senderEmail = String(body.sender_email ?? "").trim().toLowerCase().slice(0, 180);
  const senderName = String(body.sender_name || "").trim().slice(0, 120) || DEFAULTS.sender_name;
  const whatsapp = String(body.whatsapp || "").trim().slice(0, 80);
  const phone = String(body.phone || "").trim().slice(0, 80);

  if (senderEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(senderEmail)) {
    return jsonResponse({ ok: false, error: "invalid_email", message: "发件邮箱格式不正确" }, 400);
  }

  await ensureColumns(env, TPL_EXTRA);
  const cur = await getUserMailSettings(env, currentUser.id);
  const effEmail = normalizeSenderEmail(senderEmail || cur.sender_email);
  const effName = body.sender_name ? senderName : cur.sender_name;
  const effWa = body.whatsapp !== undefined ? whatsapp : cur.whatsapp;
  const effPhone = body.phone !== undefined ? phone : cur.phone;
  let templates = cur.templates || {};
  if (body.templates && typeof body.templates === "object") {
    templates = {};
    for (const [k, v] of Object.entries(body.templates).slice(0, 30)) {
      if (!/^(intro|followup|sample)_(en|de|fr|es|pt|ru|ar|zh)$/.test(k) || !v) continue;
      const subject = String(v.subject || "").slice(0, 200), tplBody = String(v.body || "").slice(0, 8000);
      if (subject || tplBody) templates[k] = { subject, body: tplBody, v: TEMPLATE_VERSION };
    }
  }
  try {
    await env.DB.prepare(
      `INSERT INTO crm_user_settings (user_id, sender_email, sender_name, whatsapp, phone, templates_json, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(user_id) DO UPDATE SET
         sender_email = excluded.sender_email,
         sender_name = excluded.sender_name,
         whatsapp = excluded.whatsapp,
         phone = excluded.phone,
         templates_json = excluded.templates_json,
         updated_at = datetime('now')`
    ).bind(currentUser.id, effEmail, effName, effWa, effPhone, JSON.stringify(templates)).run();

    const settings = await getUserMailSettings(env, currentUser.id);
    return jsonResponse({ ok: true, settings });
  } catch (e) {
    return jsonResponse({ ok: false, error: "server_error", message: String(e && e.message || e) }, 500);
  }
}

// 发送测试邮件：验证某个公司发件邮箱的后台直发是否可用
export async function onRequestPost(context) {
  try {
    return await handleTestSend(context);
  } catch (e) {
    // 全流程兜底：任何未预期异常都返回带 message 的 JSON，绝不让前端只看到 HTTP 502
    return jsonResponse({ ok: false, error: "send_failed", message: "测试发送失败：" + String(e && e.message || e) }, 422);
  }
}

async function handleTestSend(context) {
  const { request, env } = context;
  let body;
  try { body = await request.json(); } catch {
    return jsonResponse({ ok: false, error: "invalid_json", message: "请求格式不正确" }, 400);
  }
  if (body.action !== "test_send") {
    return jsonResponse({ ok: false, error: "unknown_action" }, 400);
  }
  const fromEmail = normalizeSenderEmail(body.sender_email || INFO_SENDER.sender_email);
  const to = String(body.to || "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
    return jsonResponse({ ok: false, error: "invalid_to_email", message: "测试收件邮箱格式不正确" }, 400);
  }
  const accounts = await listSenderAccounts(env).catch(() => []);
  const acct = accounts.find((a) => a.sender_email === fromEmail);
  try {
    await sendViaSmtp(env, {
      fromEmail,
      fromName: (acct && acct.sender_name) || "WILD GEESE",
      to,
      subject: "WILD GEESE 后台发信测试",
      body: `这是一封测试邮件，由 WILD GEESE CRM 后台直接通过 ${fromEmail} 发出。\n收到说明该发件邮箱已在后台配好，员工登录后台即可直接发开发信。`
    });
    return jsonResponse({ ok: true, from: fromEmail, to });
  } catch (e) {
    return jsonResponse({ ok: false, error: "send_failed", message: String(e && e.message || e) }, 422);
  }
}
