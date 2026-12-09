import { jsonResponse } from "../_utils.js";
import { CRM_USERS } from "../_auth.js";

const DEFAULTS = {
  sender_email: "sales@mail.wildgeeseworkwear.com",
  sender_name: "Wild Geese Workwear",
  whatsapp: "+86 18552709488",
  phone: "+86 15050511528"
};

export async function getUserMailSettings(env, userId) {
  try {
    const row = await env.DB.prepare(
      `SELECT user_id, sender_email, sender_name, whatsapp, phone, updated_at FROM crm_user_settings WHERE user_id = ?`
    ).bind(userId).first();
    if (row) {
      return {
        user_id: userId,
        sender_email: row.sender_email || DEFAULTS.sender_email,
        sender_name: row.sender_name || DEFAULTS.sender_name,
        whatsapp: row.whatsapp || DEFAULTS.whatsapp,
        phone: row.phone || DEFAULTS.phone,
        updated_at: row.updated_at || ""
      };
    }
  } catch {
    // Table may not exist yet in edge case; fall back to defaults
  }
  return { user_id: userId, ...DEFAULTS, updated_at: "" };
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

  const senderEmail = String(body.sender_email || "").trim().toLowerCase().slice(0, 180);
  const senderName = String(body.sender_name || "").trim().slice(0, 120) || DEFAULTS.sender_name;
  const whatsapp = String(body.whatsapp || "").trim().slice(0, 80);
  const phone = String(body.phone || "").trim().slice(0, 80);

  if (senderEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(senderEmail)) {
    return jsonResponse({ ok: false, error: "invalid_email", message: "发件邮箱格式不正确" }, 400);
  }

  try {
    await env.DB.prepare(
      `INSERT INTO crm_user_settings (user_id, sender_email, sender_name, whatsapp, phone, updated_at)
       VALUES (?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(user_id) DO UPDATE SET
         sender_email = excluded.sender_email,
         sender_name = excluded.sender_name,
         whatsapp = excluded.whatsapp,
         phone = excluded.phone,
         updated_at = datetime('now')`
    ).bind(currentUser.id, senderEmail || DEFAULTS.sender_email, senderName, whatsapp, phone).run();

    const settings = await getUserMailSettings(env, currentUser.id);
    return jsonResponse({ ok: true, settings });
  } catch (e) {
    return jsonResponse({ ok: false, error: "server_error", message: String(e && e.message || e) }, 500);
  }
}
