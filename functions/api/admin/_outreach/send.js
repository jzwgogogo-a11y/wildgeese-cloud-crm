// POST /api/admin/leads-outreach 的发信处理（单封与批量首封）
// （从 leads-outreach.js 原样搬出，逻辑未改；文件长度规则见仓库根目录 AGENTS.md）
import { jsonResponse } from "../../_utils.js";
import { inferLanguageFromCountry } from "../leads.js";
import { getUserMailSettings } from "../crm-settings.js";
import { buildLocalizedDraft, rotateCtaInBody } from "./draft.js";
import { placeholderValues, fillTemplate } from "./locale.js";
import { guardForeignDraft, ensureSignature, guardForeignText } from "./text.js";
import { ensureOutreachGuardSchema, isUnsubscribed, checkBeforeSend, unsubscribeUrl, withUnsubscribeFooter, claimSendingSlot, unsubscribeHeaders } from "../../_outreach_guard.js";
import { ensureColumns } from "../../_schema.js";
import { normalizeEmail, listSenderAccounts, sendViaSmtp } from "../../_smtp.js";
import { ensureTrackingSchema, newTrackToken, buildTrackedHtml } from "../../_email_tracking.js";

export async function handleOutreachPost(context) {
  const { request, env } = context;
  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ ok: false, error: "invalid_json", message: "请求格式不正确" }, 400);
  }

  const action = String(body && body.action || "draft");
  const leadId = Number(body && body.leadId);
  if (!leadId || !Number.isInteger(leadId)) {
    return jsonResponse({ ok: false, error: "invalid_lead_id" }, 400);
  }

  const lead = await env.DB.prepare(`SELECT * FROM crm_leads WHERE id = ?`).bind(leadId).first();
  if (!lead) {
    return jsonResponse({ ok: false, error: "lead_not_found" }, 404);
  }

  const lang = inferLanguageFromCountry(lead.country, body.language || lead.language);
  const stage = ["intro", "followup", "sample"].includes(body.stage)
    ? body.stage
    : (lead.email_count > 0 ? "followup" : "intro");

  const userId = (context.data && context.data.user && context.data.user.id) || "jiangziwen";
  const userSettings = await getUserMailSettings(env, userId);

  if (action === "draft") {
    let draft = buildLocalizedDraft(lead, lang, stage, userSettings);
    const override = body.templateOverride && typeof body.templateOverride === "object"
      ? { subject: String(body.templateOverride.subject || "").slice(0, 500), body: String(body.templateOverride.body || "").slice(0, 8000) }
      : null;
    const tpl = override || (userSettings.templates && userSettings.templates[stage + "_" + lang]);
    if (tpl && (tpl.subject || tpl.body)) {
      const values = placeholderValues(lead, lang, userSettings);
      draft = guardForeignDraft({ ...draft, subject: tpl.subject ? fillTemplate(tpl.subject, values) : draft.subject, body: tpl.body ? fillTemplate(tpl.body, values) : draft.body, customTemplate: true }, lang);
    }
    // 预览（写开发信弹窗/模板预览）与批量发送共用此 draft 生成路径：
    // 落款兜底保证两处看到的、发出的都带蒋子文 · WILD GEESE + 官网 + WhatsApp。
    draft = { ...draft, body: ensureSignature(rotateCtaInBody(draft.body, lead, lang, stage)), zhBody: ensureSignature(rotateCtaInBody(draft.zhBody || "", lead, "zh", stage)) };
    await ensureOutreachGuardSchema(env);
    const doNotContact = await isUnsubscribed(env, lead.email, lead).catch(() => false);
    return jsonResponse({ ok: true, draft, to: lead.email || "", fromEmail: "sales@mail.wildgeeseworkwear.com", doNotContact });
  }

  if (action === "log_manual") {
    const toEmail = String(body.to || lead.email || "").trim().toLowerCase();
    const subject = String(body.subject || "").trim().slice(0, 200);
    const emailBody = String(body.body || "").trim().slice(0, 8000);
    if (!toEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(toEmail)) {
      return jsonResponse({ ok: false, error: "invalid_to_email" }, 400);
    }
    if (!subject || !emailBody) {
      return jsonResponse({ ok: false, error: "subject_and_body_required" }, 400);
    }

    const fromAddr = (env && env.OUTREACH_FROM_EMAIL) || "sales@mail.wildgeeseworkwear.com";
    const operator = (context.data && context.data.user && context.data.user.name) || "蒋子文";
    await ensureOutreachGuardSchema(env);
    const unsubscribedWarning = (await isUnsubscribed(env, toEmail, lead).catch(() => false))
      ? `注意：${toEmail} 已退订，以后请不要再给他发开发信` : "";
    const prevCount = Number(lead.email_count || 0);
    const followDays = prevCount === 0 ? 3 : prevCount === 1 ? 7 : 14;
    const nextFollow = new Date(Date.now() + followDays * 86400 * 1000).toISOString().slice(0, 10);

    await ensureColumns(env, [["crm_email_logs","stage","TEXT DEFAULT ''"]]);
    await env.DB.prepare(
      `INSERT INTO crm_email_logs (lead_id, to_email, from_email, language, subject, body, status, operator, stage)
       VALUES (?, ?, ?, ?, ?, ?, 'sent', ?, ?)`
    ).bind(leadId, toEmail, fromAddr, lang, subject, emailBody, operator, stage).run();
    await env.DB.prepare(
      `UPDATE crm_leads SET status = CASE WHEN status = 'new' THEN 'emailed' ELSE status END,
       lead_library = CASE WHEN status IN ('replied','qualified','won') THEN 'key'
                           WHEN channel_verdict = 'competitor' THEN 'scraped' ELSE 'sent' END,
       language = ?, email_count = email_count + 1, last_emailed_at = datetime('now'),
       next_follow_at = ?, updated_at = datetime('now') WHERE id = ?`
    ).bind(lang, nextFollow, leadId).run();
    return jsonResponse({ ok: true, mode: "manual_logged", nextFollow, followDays, ...(unsubscribedWarning ? { warning: unsubscribedWarning } : {}) });
  }

  if (action === "send") {
    // 后台直接发送：用管理员一次性配好的公司发件邮箱由服务端发出，
    // 员工不用再去 Gmail 配别名。成功后才记台账并更新线索状态，失败不改状态。
    const toEmail = String(body.to || lead.email || "").trim().toLowerCase();
    // 发送前最后一道兜底：非中文信主题/正文剔除一切中文（签名人名蒋子文除外）
    const subject = guardForeignText(String(body.subject || "").trim(), lang).slice(0, 200);
    // 实际发送前再兜底一次落款：即使前端传来的是旧草稿/手动编辑删掉联系方式，
    // 发出的信也必带蒋子文 · WILD GEESE + 官网 + WhatsApp。
    const emailBody = ensureSignature(rotateCtaInBody(guardForeignText(String(body.body || "").trim(), lang), lead, lang, stage)).slice(0, 8000);
    const fromAddr = normalizeEmail(body.fromEmail || "sales@mail.wildgeeseworkwear.com");
    if (!toEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(toEmail)) {
      return jsonResponse({ ok: false, error: "invalid_to_email", message: "收件邮箱格式不正确" }, 400);
    }
    if (!subject || !emailBody) {
      return jsonResponse({ ok: false, error: "subject_and_body_required", message: "主题和正文不能为空" }, 400);
    }
    const accounts = await listSenderAccounts(env).catch(() => []);
    const acct = accounts.find((a) => a.sender_email === fromAddr);
    const fromName = (acct && acct.sender_name) || userSettings.sender_name || "WILD GEESE";
    const operator = (context.data && context.data.user && context.data.user.name) || "蒋子文";
    // 合规与防封号：已退订/退信不发、每个发件地址每日上限、同一地址防重复发送（见 _outreach_guard.js）
    await ensureTrackingSchema(env);
    await ensureOutreachGuardSchema(env);
    const blocked = await checkBeforeSend(env, { lead, toEmail, fromEmail: fromAddr, stage, confirmDuplicate: body.confirmDuplicate === true });
    if (blocked) {
      return jsonResponse({ ok: false, error: blocked.error, message: blocked.message }, blocked.status);
    }
    // 打开/点击追踪：先记台账拿 token 再发（对方秒开也不会丢记录），发送失败删台账不改状态。
    // 只对后台直发生效；Gmail 手动发的没有像素，追踪不到。
    let logId = null;
    try {
      const trackToken = newTrackToken();
      const origin = new URL(request.url).origin;
      const unsubUrl = unsubscribeUrl(origin, trackToken);
      const finalBody = withUnsubscribeFooter(emailBody, lang, unsubUrl).slice(0, 8400);
      const ins = await env.DB.prepare(
        `INSERT INTO crm_email_logs (lead_id, to_email, from_email, language, subject, body, status, operator, stage, track_token)
         VALUES (?, ?, ?, ?, ?, ?, 'sending', ?, ?, ?)`
      ).bind(leadId, toEmail, fromAddr, lang, subject, finalBody, operator, stage, trackToken).run();
      logId = ins && ins.meta && ins.meta.last_row_id;
      if (logId && !(await claimSendingSlot(env, logId, toEmail))) {
        await env.DB.prepare(`DELETE FROM crm_email_logs WHERE id = ?`).bind(logId).run();
        logId = null;
        return jsonResponse({ ok: false, error: "duplicate_in_progress", message: `${toEmail} 刚刚已有一封正在发送或刚发出，已拦下这次重复发送` }, 409);
      }
      const html = buildTrackedHtml(finalBody, { origin, token: trackToken });
      await sendViaSmtp(env, {
        fromEmail: fromAddr, fromName, to: toEmail, subject, body: finalBody, html,
        extraHeaders: unsubscribeHeaders(unsubUrl, fromAddr)
      });
    } catch (e) {
      if (logId) { try { await env.DB.prepare(`DELETE FROM crm_email_logs WHERE id = ?`).bind(logId).run(); } catch {} }
      return jsonResponse({ ok: false, error: "send_failed", message: String(e && e.message || e) }, 422);
    }
    // 邮件已真正发出：之后台账/状态更新失败也不能报发送失败，否则会诱发重复发送
    const prevCount = Number(lead.email_count || 0);
    const followDays = prevCount === 0 ? 3 : prevCount === 1 ? 7 : 14;
    const nextFollow = new Date(Date.now() + followDays * 86400 * 1000).toISOString().slice(0, 10);
    let warning = "";
    try {
      if (logId) {
        await env.DB.prepare(`UPDATE crm_email_logs SET status = 'sent' WHERE id = ?`).bind(logId).run();
      }
      await env.DB.prepare(
        `UPDATE crm_leads SET status = CASE WHEN status = 'new' THEN 'emailed' ELSE status END,
         lead_library = CASE WHEN status IN ('replied','qualified','won') THEN 'key'
                             WHEN channel_verdict = 'competitor' THEN 'scraped' ELSE 'sent' END,
         language = ?, email_count = email_count + 1, last_emailed_at = datetime('now'),
         next_follow_at = ?, updated_at = datetime('now') WHERE id = ?`
      ).bind(lang, nextFollow, leadId).run();
    } catch (e) {
      warning = "邮件已发出，但台账/状态更新失败，请勿重复发送：" + String(e && e.message || e);
    }
    return jsonResponse({ ok: true, mode: "direct_sent", from: fromAddr, to: toEmail, nextFollow, followDays, tracked: true, ...(warning ? { warning } : {}) });
  }

  return jsonResponse({ ok: false, error: "unknown_action" }, 400);
}
