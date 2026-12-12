import { jsonResponse } from "../_utils.js";
import { getUserMailSettings } from "./crm-settings.js";
import { normalizeEmail } from "../_smtp.js";
import { ensureTrackingSchema } from "../_email_tracking.js";
import { dailyLimitOf, sentInLast24h } from "../_outreach_guard.js";
import { allDefaultTemplates } from "./_outreach/draft.js";
import { handleOutreachPost } from "./_outreach/send.js";

export async function onRequestGet(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  if (url.searchParams.get("default_templates")) {
    return jsonResponse({ ok: true, defaultTemplates: allDefaultTemplates() });
  }
  if (url.searchParams.get("quota")) {
    // 每日发送上限与近 24 小时已发数（批量发送弹窗显示用）
    await ensureTrackingSchema(env);
    const fromEmail = normalizeEmail(url.searchParams.get("from") || "sales@mail.wildgeeseworkwear.com");
    const used = await sentInLast24h(env, fromEmail);
    const limit = dailyLimitOf(env);
    return jsonResponse({ ok: true, fromEmail, limit, used, remaining: Math.max(0, limit - used) });
  }
  const leadId = Number(url.searchParams.get("leadId"));
  const userId = (context.data && context.data.user && context.data.user.id) || "jiangziwen";
  const userSettings = await getUserMailSettings(env, userId);
  const fromEmail = (env && env.OUTREACH_FROM_EMAIL) || "sales@mail.wildgeeseworkwear.com";

  await ensureTrackingSchema(env);
  try {
    let logs = [];
    if (leadId && Number.isInteger(leadId)) {
      const res = await env.DB.prepare(
        `SELECT id, lead_id, to_email, from_email, language, subject, body, status, operator, created_at, stage,
                CASE WHEN COALESCE(track_token,'') <> '' THEN 1 ELSE 0 END AS tracked,
                COALESCE(open_count,0) AS open_count, COALESCE(machine_open_count,0) AS machine_open_count,
                first_open_at, last_open_at, COALESCE(click_count,0) AS click_count, first_click_at, last_click_at
         FROM crm_email_logs WHERE lead_id = ? ORDER BY id DESC LIMIT 30`
      ).bind(leadId).all();
      logs = res.results || [];
    }
    return jsonResponse({ ok: true, fromEmail, logs });
  } catch (e) {
    return jsonResponse({ ok: false, error: "server_error", detail: String(e && e.message || e) }, 500);
  }
}

export async function onRequestPost(context) {
  try {
    return await handleOutreachPost(context);
  } catch (e) {
    // 全流程兜底（含查线索、ensureTrackingSchema、台账、buildTrackedHtml 等
    // 原先 try 之外的步骤）：任何异常都返回带 message 的 JSON，
    // 绝不让前端只看到无 message 的 HTTP 502。
    return jsonResponse({ ok: false, error: "send_failed", message: "发送失败：" + String(e && e.message || e) }, 422);
  }
}
