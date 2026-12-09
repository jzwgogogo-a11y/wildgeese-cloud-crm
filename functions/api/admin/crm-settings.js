import { jsonResponse } from "../_utils.js";
import { CRM_USERS } from "../_auth.js";
import { ensureColumns } from "../_schema.js";
const TPL_EXTRA=[["crm_user_settings","templates_json","TEXT DEFAULT '{}'"]];

// 公司统一发件邮箱：开发信默认从 info@ 发出，作为独立选项出现在发件邮箱选择里；
// 各账号在「发信邮箱与签名」页保存的邮箱仍保留为可选项，不受影响。
export const INFO_SENDER = {
  user_id: "info",
  name: "WILD GEESE",
  sender_email: "info@wildgeeseworkwear.com",
  sender_name: "WILD GEESE"
};

// sales 发件地址以带 mail 子域名的为准；数据库里若还存着旧地址，读出/保存时自动更正。
export function normalizeSenderEmail(email) {
  const e = String(email || "").trim().toLowerCase();
  return e === "sales@wildgeeseworkwear.com" ? "sales@mail.wildgeeseworkwear.com" : e;
}

const DEFAULTS = {
  sender_email: "info@wildgeeseworkwear.com",
  sender_name: "Wild Geese Workwear",
  whatsapp: "+86 18552709488",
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
        templates: (() => { try { return JSON.parse(row.templates_json || "{}"); } catch { return {}; } })(),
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
  // 全部已配置账号的发件邮箱，供自动化搜客「发件邮箱」选择使用；
  // 数据源与本页发信设置一致，某个账号改了发件邮箱后选项自动更新。
  const senders = [];
  for (const u of CRM_USERS) {
    const s = u.id === currentUser.id ? settings : await getUserMailSettings(env, u.id);
    senders.push({
      user_id: u.id,
      name: u.name,
      sender_email: s.sender_email,
      sender_name: s.sender_name
    });
  }
  // info@ 作为默认发件选项置顶；若某账号已把发件邮箱设为 info@，不重复添加。
  if (!senders.some((x) => x.sender_email === INFO_SENDER.sender_email)) {
    senders.unshift({ ...INFO_SENDER, is_default: true });
  }
  return jsonResponse({ ok: true, user: currentUser, settings, senders });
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
      if (subject || tplBody) templates[k] = { subject, body: tplBody };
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
