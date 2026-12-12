// GET /api/admin/leads：列表、筛选、统计、导出
// （从 leads.js 原样搬出，逻辑未改；文件长度规则见仓库根目录 AGENTS.md）
import { normalizeCompanySize, normalizeChannelVerdict, VALID_STATUS, VALID_OWNERS, escapeCsvCell, CHANNEL_VERDICT_LABEL, normalizeChannel } from "./rules.js";
import { ensureLeadLibraries } from "./library.js";
import { CRM_USERS } from "../../_auth.js";
import { leadTrackingMap } from "../../_email_tracking.js";
import { evaluateLeadQuality } from "./quality.js";
import { runBatched, ensureColumns } from "../../_schema.js";
import { jsonResponse } from "../../_utils.js";
import { publicScoreRules } from "../../_scoring_rules.js";

export async function handleLeadsGet(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const status = (url.searchParams.get("status") || "").trim();
  const country = (url.searchParams.get("country") || "").trim();
  const source = (url.searchParams.get("source") || "").trim();
  const channel = (url.searchParams.get("channel") || "").trim().toLowerCase();
  const owner = (url.searchParams.get("owner") || "").trim();
  const quality = (url.searchParams.get("quality") || "").trim().toUpperCase();
  const sizeFilter = normalizeCompanySize(url.searchParams.get("size") || "");
  const hasSizeFilter = Boolean((url.searchParams.get("size") || "").trim());
  const corpEmailOnly = url.searchParams.get("corpEmail") === "1";
  const directEmailOnly = url.searchParams.get("directEmail") === "1";
  const hasContactOnly = url.searchParams.get("hasContact") === "1";
  const privateLabelOnly = url.searchParams.get("privateLabel") === "1";
  const verdictParam = (url.searchParams.get("channelVerdict") || "").trim();
  const verdictFilter = verdictParam ? normalizeChannelVerdict(verdictParam) : "";
  const excludeCompetitor = url.searchParams.get("excludeCompetitor") === "1";
  const openedNoReplyOnly = url.searchParams.get("openedNoReply") === "1";
  const dueOnly = url.searchParams.get("dueOnly") === "1";
  const sort = (url.searchParams.get("sort") || "quality").trim();
  const q = (url.searchParams.get("q") || "").trim();
  const format = (url.searchParams.get("format") || "").trim();
  const libraryParam = (url.searchParams.get("library") || "").trim().toLowerCase();
  const libraryFilter = ["scraped", "key", "sent"].includes(libraryParam) ? libraryParam : "";
  const limit = Math.max(1, Math.min(1000, Number(url.searchParams.get("limit")) || 1000));
  const offset = Math.max(0, Number(url.searchParams.get("offset")) || 0);
  await ensureLeadLibraries(env);
  const currentUser = (context.data && context.data.user) || CRM_USERS[0];
  const today = new Date().toISOString().slice(0, 10);

  let sql = `SELECT id, company, contact, contact_title, email, phone, whatsapp, website, country, language, business_type, product_tags, source, muse_channel, owner, status, quality_grade, estimated_amount, currency, next_action, lost_reason, company_size, employee_range, size_basis, customs_import_count_12m, customs_last_import_at, customs_source, customs_status, lead_library, lead_library_manual, upstream_partners, downstream_customers, customs_origin_countries, customs_main_suppliers, customs_volume, customs_detail, legal_representative, key_person_name, key_person_title, key_person_email, key_person_phone, key_person_source, key_person_status, key_person_note, channel_verdict, channel_basis, channel_confidence, breakthrough_score, has_own_factory, imports_from_china, pain_points, breakthrough_notes, founded_year, branch_count, has_ecommerce, expansion_signals, next_follow_at, last_emailed_at, email_count, do_not_contact, notes, created_at, updated_at FROM crm_leads WHERE 1=1`;
  const binds = [];

  if (libraryFilter) {
    sql += ` AND lead_library = ?`;
    binds.push(libraryFilter);
  }
  if (status && VALID_STATUS.has(status)) {
    sql += ` AND status = ?`;
    binds.push(status);
  }
  if (country) {
    sql += ` AND lower(country) = lower(?)`;
    binds.push(country);
  }
  if (source) {
    sql += ` AND source = ?`;
    binds.push(source);
  }
  if (owner && VALID_OWNERS.has(owner)) {
    sql += ` AND owner = ?`;
    binds.push(owner);
  }
  if (hasSizeFilter) {
    sql += ` AND COALESCE(NULLIF(company_size,''),'unknown') = ?`;
    binds.push(sizeFilter);
  }
  if (q) {
    sql += ` AND (company LIKE ? OR contact LIKE ? OR contact_title LIKE ? OR email LIKE ? OR country LIKE ? OR business_type LIKE ? OR product_tags LIKE ? OR notes LIKE ? OR size_basis LIKE ? OR customs_source LIKE ? OR upstream_partners LIKE ? OR downstream_customers LIKE ? OR customs_detail LIKE ? OR customs_main_suppliers LIKE ? OR legal_representative LIKE ? OR key_person_name LIKE ? OR key_person_title LIKE ? OR channel_basis LIKE ?)`;
    const like = `%${q}%`;
    binds.push(...Array(18).fill(like));
  }
  const countSql = sql.replace(/^SELECT .*? FROM/, "SELECT COUNT(*) AS n FROM");
  sql += ` ORDER BY id DESC LIMIT ${limit} OFFSET ${offset}`;

  try {
    const stmt = env.DB.prepare(sql);
    const { results } = binds.length ? await stmt.bind(...binds).all() : await stmt.all();
    let totalFiltered = null;
    if (offset === 0 && (results || []).length < limit) {
      totalFiltered = (results || []).length;
    } else {
      try { const c = binds.length ? await env.DB.prepare(countSql).bind(...binds).first() : await env.DB.prepare(countSql).first(); totalFiltered = Number(c && c.n || 0); } catch {}
    }
    const trackMap = await leadTrackingMap(env, (results || []).map((r) => r.id));
    let items = (results || []).map((r) => evaluateLeadQuality({ ...r, email_tracking: trackMap.get(r.id) || {} }));

    if (quality === "SA") {
      items = items.filter((it) => it.quality_grade === "S" || it.quality_grade === "A");
    } else if (["S", "A", "B", "C"].includes(quality)) {
      items = items.filter((it) => it.quality_grade === quality);
    }
    if (channel) items = items.filter((it) => it.muse_channel === channel);
    if (corpEmailOnly) items = items.filter((it) => it.is_corp_email);
    if (directEmailOnly) items = items.filter((it) => it.is_direct_email);
    if (hasContactOnly) items = items.filter((it) => it.has_contact);
    if (privateLabelOnly) items = items.filter((it) => it.is_private_label);
    if (verdictFilter) items = items.filter((it) => it.channel_verdict === verdictFilter);
    if (excludeCompetitor) items = items.filter((it) => !it.is_competitor);
    if (openedNoReplyOnly) items = items.filter((it) => it.opened_no_reply);
    if (dueOnly) {
      items = items.filter((it) => it.next_follow_at && it.next_follow_at <= today && !["won", "archived", "bounced"].includes(it.status));
    }

    if (sort === "quality" || sort === "composite" || !sort) {
      // 按价值分（默认，价值占100%；composite 为旧参数兼容，按价值排）
      items.sort((a, b) => (b.quality_score - a.quality_score) || (Number(b.is_double_high) - Number(a.is_double_high)) || (b.id - a.id));
    } else if (sort === "priority") {
      // 重点攻坚展示标签优先（价值≥SCORE_RULES.doubleHigh.value 且突破记录≥doubleHigh.breakthrough），同组内按价值分
      items.sort((a, b) => (Number(b.is_double_high) - Number(a.is_double_high)) || (b.quality_score - a.quality_score) || (b.id - a.id));
    } else if (sort === "breakthrough") {
      items.sort((a, b) => (b.breakthrough_score - a.breakthrough_score) || (b.quality_score - a.quality_score) || (b.id - a.id));
    } else if (sort === "urgent") {
      items.sort((a, b) => {
        const aDue = a.next_follow_at && a.next_follow_at <= today && !["won", "archived", "bounced"].includes(a.status) ? 1 : 0;
        const bDue = b.next_follow_at && b.next_follow_at <= today && !["won", "archived", "bounced"].includes(b.status) ? 1 : 0;
        if (bDue !== aDue) return bDue - aDue;
        if (a.next_follow_at && b.next_follow_at && a.next_follow_at !== b.next_follow_at) {
          return a.next_follow_at < b.next_follow_at ? -1 : 1;
        }
        return (b.quality_score - a.quality_score) || (b.id - a.id);
      });
    }

    if (format === "csv") {
      const headers = ["ID", "公司名称", "联系人", "职位", "邮箱", "电话", "WhatsApp", "官网", "国家", "语言", "业务类型", "品类标签", "来源", "获客途径", "负责人", "等级", "价值分", "状态", "预计金额", "币种", "下一步动作", "丢单/搁置原因", "客户规模", "员工数区间", "规模判断依据", "海关近12月进口次数", "最近进口时间", "海关数据来源", "海关核查状态", "所属库", "信息完整度", "缺失信息", "法人/董事总经理", "关键负责人", "关键负责人职位", "关键负责人邮箱", "关键负责人电话", "关键负责人来源", "关键负责人核查状态", "关键负责人备注", "渠道判定", "判定依据", "把握程度", "突破记录分(不计分)", "重点攻坚(展示)", "现成痛点", "是否从中国进口", "是否有自有工厂", "突破依据备注", "上游供应商/合作方", "下游客户/渠道", "海关主要来源国", "海关主要供应商", "海关货量/金额", "海关记录明细", "已发信数", "开发信打开次数(真人)", "开发信点击次数", "最近打开时间", "下次跟进", "备注", "创建时间"];
      const lines = [headers.map(escapeCsvCell).join(",")];
      for (const r of items) {
        lines.push([
          r.id, r.company, r.contact, r.contact_title || "", r.email, r.phone, r.whatsapp, r.website,
          r.country, r.language, r.business_type, r.product_tags || "", r.source, r.muse_channel || "",
          r.owner || "蒋子文", r.quality_grade, r.quality_score, r.status, r.estimated_amount || 0, r.currency || "USD", r.next_action || "", r.lost_reason || "",
          { large: "大", medium: "中", small: "小", unknown: "未知" }[r.company_size] || "未知", r.employee_range || "", r.size_basis || "",
          r.customs_import_count_12m, r.customs_last_import_at || "", r.customs_source || "",
          { found: "已查有记录", none: "已查无记录", not_public: "该国不公开", unchecked: "未查" }[r.customs_status] || "未查",
          r.lead_library === "key" ? "关键线索库" : r.lead_library === "sent" ? "已发信" : "抓取库",
          (r.completeness ? r.completeness.percent : 0) + "%",
          r.completeness ? r.completeness.missing.join("、") : "",
          r.legal_representative || "", r.key_person_name || "", r.key_person_title || "", r.key_person_email || "", r.key_person_phone || "", r.key_person_source || "",
          { found: "已找到", not_found: "未找到", unchecked: "未查" }[r.key_person_status] || "未查", r.key_person_note || "",
          CHANNEL_VERDICT_LABEL[r.channel_verdict] || "未判定", r.channel_basis || "", { high: "高", medium: "中", low: "低" }[r.channel_confidence] || "",
          r.breakthrough_score, r.is_double_high ? "重点攻坚" : "", r.pain_points || "", { yes: "是", no: "否", unknown: "未知" }[r.imports_from_china] || "未知", { yes: "有", no: "无", unknown: "未知" }[r.has_own_factory] || "未知", r.breakthrough_notes || "",
          r.upstream_partners || "", r.downstream_customers || "", r.customs_origin_countries || "", r.customs_main_suppliers || "", r.customs_volume || "", r.customs_detail || "",
          r.email_count, r.email_tracking ? r.email_tracking.open_count : 0, r.email_tracking ? r.email_tracking.click_count : 0,
          r.email_tracking ? r.email_tracking.last_open_at : "", r.next_follow_at, r.notes, r.created_at
        ].map(escapeCsvCell).join(","));
      }
      return new Response("\uFEFF" + lines.join("\r\n"), {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="wildgeese-leads-${today}.csv"`,
          "Cache-Control": "no-store"
        }
      });
    }

    // D1 读取量优化：无筛选且列表已拉回整表时，统计直接复用列表结果，
    // 不再全表扫第二遍 + 第二次查追踪表。
    const reuseAll = !binds.length && offset === 0 && (results || []).length < limit
      && !quality && !channel && !corpEmailOnly && !directEmailOnly && !hasContactOnly
      && !privateLabelOnly && !verdictFilter && !excludeCompetitor && !openedNoReplyOnly && !dueOnly;
    let allRawRows;
    let allRows;
    if (reuseAll) {
      allRawRows = results || [];
      allRows = items;
    } else {
      const allRes = await env.DB.prepare(
        `SELECT id, status, country, next_follow_at, email, contact, contact_title, phone, whatsapp, business_type, product_tags, source, muse_channel, email_count, notes, website, quality_grade, company_size, employee_range, customs_import_count_12m, customs_status, lead_library, lead_library_manual, upstream_partners, downstream_customers, customs_origin_countries, customs_main_suppliers, customs_volume, customs_detail, legal_representative, key_person_name, key_person_title, key_person_email, key_person_phone, key_person_source, key_person_status, channel_verdict, channel_basis, channel_confidence, breakthrough_score, has_own_factory, imports_from_china, pain_points, breakthrough_notes, founded_year, branch_count, has_ecommerce, expansion_signals, estimated_amount, currency FROM crm_leads`
      ).all();
      allRawRows = allRes.results || [];
      const allTrackMap = await leadTrackingMap(env, allRawRows.map((r) => r.id));
      allRows = allRawRows.map((r) => evaluateLeadQuality({ ...r, email_tracking: allTrackMap.get(r.id) || {} }));
    }
    // 存量回算：突破分落库（与现算不一致才更新，首次打开列表自动补齐 102 家存量）
    try {
      const storedById = new Map(allRawRows.map((r) => [r.id, Number(r.breakthrough_score)]));
      const updates = allRows
        .filter((r) => storedById.get(r.id) !== r.breakthrough_score)
        .map((r) => env.DB.prepare(`UPDATE crm_leads SET breakthrough_score = ? WHERE id = ?`).bind(r.breakthrough_score, r.id));
      await runBatched(env, updates, "breakthrough-writeback");
    } catch (e) {
      console.error("[breakthrough-writeback] 突破分回写失败", String(e && e.message || e));
    }
    const stats = {
      total: allRows.length,
      newCount: 0,
      emailedCount: 0,
      sentCount: 0,
      repliedCount: 0,
      bouncedCount: 0,
      dueFollowCount: 0,
      qualitySCount: 0,
      qualityACount: 0,
      qualitySACount: 0, scrapedCount: 0, keyCount: 0, sentLibraryCount: 0, competitorCount: 0, openedNoReplyCount: 0, doubleHighCount: 0
    };
    const countryMap = {};
    const channelMap = {};
    for (const r of allRows) {
      if (Number(r.email_count) > 0) stats.sentCount += 1;
      if (r.status === "new") stats.newCount += 1;
      else if (r.status === "emailed") stats.emailedCount += 1;
      else if (r.status === "bounced") stats.bouncedCount += 1;
      else if (r.status === "replied" || r.status === "qualified" || r.status === "won") stats.repliedCount += 1;

      // 关键线索只算关键库内（未发关键 + 已回复等真实客户）；已发未回复在已发信库单独计
      if (r.lead_library === "key") stats.keyCount += 1;
      else if (r.lead_library === "sent") stats.sentLibraryCount += 1;
      else stats.scrapedCount += 1;
      if (r.is_competitor) stats.competitorCount += 1;
      if (r.opened_no_reply) stats.openedNoReplyCount += 1;
      if (r.is_double_high) stats.doubleHighCount += 1;
      if (r.quality_grade === "S") stats.qualitySCount += 1;
      if (r.quality_grade === "A") stats.qualityACount += 1;
      if (r.quality_grade === "S" || r.quality_grade === "A") stats.qualitySACount += 1;

      if (r.next_follow_at && r.next_follow_at <= today && !["won", "archived", "bounced"].includes(r.status)) {
        stats.dueFollowCount += 1;
      }
      if (r.country) {
        countryMap[r.country] = (countryMap[r.country] || 0) + 1;
      }
      if (r.muse_channel) {
        channelMap[r.muse_channel] = (channelMap[r.muse_channel] || 0) + 1;
      }
    }
    const countries = Object.entries(countryMap)
      .sort((a, b) => b[1] - a[1])
      .map(([name, count]) => ({ name, count }));

    let recentRuns = [];
    try {
      const runsRes = await env.DB.prepare(
        `SELECT id, operator, target_market, target_count, min_score, inserted, skipped, filtered_low_score, avg_score, channel_breakdown, created_at
         FROM crm_muse_runs ORDER BY id DESC LIMIT 6`
      ).all();
      recentRuns = (runsRes.results || []).map((run) => {
        let channels = {};
        try { channels = JSON.parse(run.channel_breakdown || "{}"); } catch {}
        return { ...run, channels };
      });
    } catch {}

    // #7 高意向管道金额（按币种）+ #8 渠道效果：由已拉回的 allRows 内存聚合，
    // 不再各扫一遍 crm_leads（D1 读取量优化）；#15 场景回复率仍 SQL 聚合。
    let pipeline = [], channelEffectiveness = [], templateStats = [];
    try {
      const pipeMap = {};
      const chanMap = {};
      for (const r of allRows) {
        if (r.status === "qualified") {
          const cur = String(r.currency || "").trim() || "USD";
          const m = pipeMap[cur] = pipeMap[cur] || { currency: cur, n: 0, amount: 0 };
          m.n += 1; m.amount += Number(r.estimated_amount || 0);
        }
        const ch = normalizeChannel(r.muse_channel, r.source) || "manual";
        const m = chanMap[ch] = chanMap[ch] || { channel: ch, total: 0, emailed: 0, replied: 0, qualified: 0, won: 0 };
        m.total += 1;
        if (Number(r.email_count) > 0) m.emailed += 1;
        if (["replied","qualified","won"].includes(r.status)) m.replied += 1;
        if (r.status === "qualified") m.qualified += 1;
        if (r.status === "won") m.won += 1;
      }
      pipeline = Object.values(pipeMap);
      channelEffectiveness = Object.values(chanMap).sort((a,b)=>b.total-a.total).map(m=>({...m,
        replyRate: m.emailed ? Math.round(m.replied/m.emailed*100) : 0,
        qualifiedRate: m.total ? Math.round(m.qualified/m.total*100) : 0,
        wonRate: m.total ? Math.round(m.won/m.total*100) : 0 }));
    } catch {}
    try {
      await ensureColumns(env, [["crm_email_logs","stage","TEXT DEFAULT ''"]]);
      const tr = await env.DB.prepare(`SELECT COALESCE(NULLIF(l.stage,''),'intro') AS stage, COUNT(*) AS sent, COUNT(DISTINCT CASE WHEN ld.status IN ('replied','qualified','won') THEN l.lead_id END) AS replied_leads FROM crm_email_logs l LEFT JOIN crm_leads ld ON ld.id=l.lead_id GROUP BY stage`).all();
      templateStats = (tr.results || []).map(r=>({...r, replyRate: r.sent ? Math.round(r.replied_leads/r.sent*100) : 0}));
    } catch {}

    return jsonResponse({
      ok: true,
      items,
      pagination: { limit, offset, returned: items.length, totalFiltered, truncated: totalFiltered !== null && offset + items.length < totalFiltered },
      pipeline, channelEffectiveness, templateStats,
      stats,
      countries,
      channelStats: channelMap,
      recentRuns,
      currentUser,
      users: CRM_USERS,
      scoreRules: publicScoreRules()
    });
  } catch (e) {
    return jsonResponse({ ok: false, error: "server_error", message: "服务器处理失败：" + String(e && e.message || e), detail: String(e && e.message || e) }, 500);
  }
}
