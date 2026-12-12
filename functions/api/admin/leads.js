import { jsonResponse } from "../_utils.js";
import { handleLeadsGet } from "./_leads/get.js";
import { handleLeadsPost } from "./_leads/post.js";
import { handleLeadsPut } from "./_leads/put.js";

// 原来从本文件导出的名字继续从这里导出，别的文件的 import 不用改
export { normalizeCompanySize, normalizeCustomsStatus, normalizeCustomsCount, KEY_VALUE_SCORE_THRESHOLD, KEY_STATUSES, normalizeLeadLibrary, hasSentEmail, normalizeChannelVerdict, normalizeChannelConfidence, CHANNEL_VERDICT_LABEL, normalizeKeyPersonStatus, leadCompleteness, inferLanguageFromCountry } from "./_leads/rules.js";
export { resolveLeadLibrary, LIBRARY_RULE_VERSION, ensureLeadLibraries, cleanupScrapedLeads } from "./_leads/library.js";
export { normalizeTriState, evaluateBreakthrough, evaluateLeadQuality } from "./_leads/quality.js";

export async function onRequestGet(context) {
  return handleLeadsGet(context);
}

export async function onRequestPost(context) {
  return handleLeadsPost(context);
}

export async function onRequestPut(context) {
  return handleLeadsPut(context);
}

export async function onRequestDelete(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const id = Number(url.searchParams.get("id"));
  if (!id || !Number.isInteger(id)) {
    return jsonResponse({ ok: false, error: "invalid_id" }, 400);
  }
  try {
    await env.DB.prepare(`DELETE FROM crm_leads WHERE id = ?`).bind(id).run();
    await env.DB.prepare(`DELETE FROM crm_email_logs WHERE lead_id = ?`).bind(id).run();
    return jsonResponse({ ok: true });
  } catch (e) {
    return jsonResponse({ ok: false, error: "server_error", message: "服务器处理失败：" + String(e && e.message || e), detail: String(e && e.message || e) }, 500);
  }
}
