import { jsonResponse } from "../_utils.js";
import { isScannerPath, classifyDatacenterOrg } from "../_analytics.js";

// Single-pass in-memory analytics aggregator:
// Reads `analytics_events` ONCE per dashboard load (~1k-5k rows instead of millions via nested subqueries),
// keeping Cloudflare D1 free-tier row reads under 0.1% of the 5M daily limit.

const CONTACT_ACTION_TYPES = new Set([
  "click_whatsapp",
  "click_email",
  "copy_email",
  "click_phone"
]);

// High-intent human signals: once a visitor-day does any of these, it is NEVER
// excluded from stats / buyer list, whatever its IP org or page count says.
// (Inquiry submissions live in the inquiries table without a visitor_hash, so
// form_start is the closest stored signal; it fires before submit.)
const HIGH_INTENT_ACTION_TYPES = new Set([
  ...CONTACT_ACTION_TYPES,
  "form_start",
  "form_submit",
  "inquiry_submit"
]);

// Behaviour thresholds (per visitor-day). Ingest caps recording at 60 pv/day,
// so >55 pv or >=40 distinct pages is flood/crawler territory, while a buyer
// comparing products across languages stays well under both.
const FLOOD_PV_PER_DAY = 55;
const FLOOD_UNIQUE_PAGES_PER_DAY = 40;
// A scanner-path hit excludes only that pageview; >=3 in a day = pure scanner.
const SCANNER_PATHS_PER_DAY = 3;

function isProductPath(p) {
  return /^\/(?:Project|FR-Workwear|hi-vis-|casual-workwear|classic-hi-vis|two-tone-hi-vis|camo-raglan|denim-reflective|khaki-twill|canvas-work|hooded-canvas|canvas-chore)/i.test(p || "");
}

function computeBuyerIntentScore(v) {
  let score = 10;
  const reasons = [];
  const uniquePages = v.uniquePages;

  if (v.channel_group === "search" || v.channel_group === "geo_ai") {
    score += 20;
    reasons.push(v.channel_group === "geo_ai" ? "AI 搜索精准引流" : "Google 搜索进站");
  } else if (v.channel_group === "social" || v.channel_group === "podcast" || v.channel_group === "referral") {
    score += 15;
    reasons.push("外部渠道引流");
  }

  let sawProduct = false;
  let sawBlog = false;
  let sawContact = false;
  let sawAbout = false;
  for (const p of uniquePages) {
    if (isProductPath(p)) sawProduct = true;
    if (p.includes("/blog/") || /^\/(Article|BlogSingle)/i.test(p)) sawBlog = true;
    if (/^\/Contact/i.test(p)) sawContact = true;
    if (/^\/About/i.test(p)) sawAbout = true;
  }

  if (sawProduct) {
    score += 15;
    reasons.push("浏览产品或品类页");
  }
  if (sawBlog) {
    score += 15;
    reasons.push("阅读技术标准文章");
  }
  if (sawContact) {
    score += 30;
    reasons.push("进入联系询盘页");
  } else if (sawAbout) {
    score += 10;
    reasons.push("查看工厂简介页");
  }

  if (uniquePages.size >= 3) {
    score += 15;
    reasons.push(`深度浏览 ${uniquePages.size} 个不同页面`);
  } else if (v.page_count >= 2) {
    score += 8;
  }

  if (v.action_count > 0) {
    score += 45;
    reasons.push(`触发 ${v.action_count} 次联系动作 (${v.actionsList.join(",") || "点击咨询"})`);
  }

  const finalScore = Math.min(99, score);
  let tier = "low";
  let tierLabel = "初步了解";
  if (finalScore >= 55) {
    tier = "hot";
    tierLabel = "高意向潜客";
  } else if (finalScore >= 30) {
    tier = "warm";
    tierLabel = "中意向买家";
  }

  return {
    intent_score: finalScore,
    intent_tier: tier,
    intent_label: tierLabel,
    intent_reasons: reasons
  };
}

function isHighValueTarget(ev) {
  if (ev.event_type !== "pageview" && ev.event_type !== "bot_crawl") return true;
  return isProductPath(ev.path) || /^\/Contact/i.test(ev.path || "");
}

export async function onRequestGet(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const daysParam = parseInt(url.searchParams.get("days") || "30", 10);
  const days = [7, 14, 30, 90].includes(daysParam) ? daysParam : 30;
  const filterBots = url.searchParams.get("filter_bots") !== "0";

  const now = new Date();
  const today = now.toISOString().slice(0, 10);

  const dateList = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 86400000);
    dateList.push(d.toISOString().slice(0, 10));
  }
  const startDate = dateList[0];
  const prevStartDate = new Date(now.getTime() - (days * 2 - 1) * 86400000).toISOString().slice(0, 10);

  try {
    // 1. Single scan of analytics_events for current + previous window (capped at 15,000 most recent rows)
    const { results: allEvents } = await env.DB.prepare(
      `SELECT id, created_at, day, visitor_hash, path, lang, country, device,
              channel_group, source_name, ref_host, utm_source, utm_medium, utm_campaign, event_type
       FROM analytics_events
       WHERE day >= ?
       ORDER BY id DESC
       LIMIT 15000`
    ).bind(prevStartDate).all();

    // 2. Small metadata queries for inquiries & subscribers (tiny tables)
    const inqTotals = await env.DB.prepare(
      `SELECT
         COUNT(*) AS total,
         SUM(CASE WHEN substr(created_at, 1, 10) >= ? THEN 1 ELSE 0 END) AS period_count,
         SUM(CASE WHEN substr(created_at, 1, 10) >= ? AND substr(created_at, 1, 10) < ? THEN 1 ELSE 0 END) AS prev_count
       FROM inquiries`
    ).bind(startDate, prevStartDate, startDate).first();

    const subTotals = await env.DB.prepare(
      `SELECT
         COUNT(*) AS total,
         SUM(CASE WHEN substr(created_at, 1, 10) >= ? THEN 1 ELSE 0 END) AS period_count
       FROM subscribers`
    ).bind(startDate).first();

    const { results: dailyInqRows } = await env.DB.prepare(
      `SELECT substr(created_at, 1, 10) AS day, COUNT(*) AS cnt
       FROM inquiries
       WHERE substr(created_at, 1, 10) >= ?
       GROUP BY day`
    ).bind(startDate).all();

    const rows = allEvents || [];

    // Pass A: Decide excluded visitor-days (stats / buyer list only; nothing is
    // blocked on the site and inquiries never pass through here).
    // Classification runs at read time over stored events, so the narrowed
    // rules apply retroactively to history already in D1 — except UTM visits
    // whose utm_medium held campaign data instead of "org:...", which carry no
    // org signal either way (unchanged from before).
    // A visitor-day is excluded only when ALL of these hold:
    //   - no high-intent action (WhatsApp/email/phone click, form start) — whitelist;
    //   - and one of: hard datacenter org; mixed org (Microsoft/AWS/Akamai/
    //     Cloudflare/Fastly/Google LLC — corporate egress & Apple Private
    //     Relay) with a single pageview and zero interaction; flood volume
    //     (>55 pv or >=40 distinct pages in a day); >=3 scanner-path hits.
    // A lone scanner-path pageview is dropped by itself in Pass B, without
    // taking the visitor's whole day with it.
    const vdStats = new Map(); // key -> aggregate
    for (const r of rows) {
      if (r.event_type === "bot_crawl") continue;
      const key = `${r.day}|${r.visitor_hash}`;
      let s = vdStats.get(key);
      if (!s) {
        s = { day: r.day, pv: 0, pages: new Set(), scannerPv: 0, actions: 0, highIntent: false, org: null };
        vdStats.set(key, s);
      }
      const orgClass = classifyDatacenterOrg(r.utm_medium);
      if (orgClass === "hard" || (orgClass === "mixed" && !s.org)) s.org = orgClass;
      if (r.event_type === "pageview") {
        if (isScannerPath(r.path)) {
          s.scannerPv += 1;
        } else {
          s.pv += 1;
          s.pages.add(r.path);
        }
      } else {
        s.actions += 1;
        if (HIGH_INTENT_ACTION_TYPES.has(r.event_type)) s.highIntent = true;
      }
    }
    const badVisitorDays = new Set();
    const dcVisitorDays = new Set(); // current-period sessions excluded for org reasons
    for (const [key, s] of vdStats.entries()) {
      if (s.highIntent) continue; // human signal beats IP/behaviour judgement
      let bad = false;
      let orgBad = false;
      if (s.org === "hard") { bad = true; orgBad = true; }
      else if (s.org === "mixed" && s.pv <= 1 && s.actions === 0) { bad = true; orgBad = true; }
      if (s.pv > FLOOD_PV_PER_DAY || s.pages.size >= FLOOD_UNIQUE_PAGES_PER_DAY) bad = true;
      if (s.scannerPv >= SCANNER_PATHS_PER_DAY) bad = true;
      if (bad) {
        badVisitorDays.add(key);
        if (orgBad && s.day >= startDate) dcVisitorDays.add(key);
      }
    }

    // Pass B: Aggregate everything in a single O(N) pass
    let rawPv = 0;
    const rawUvSet = new Set();

    let cleanPv = 0;
    const cleanUvSet = new Set();
    let todayPv = 0;
    const todayUvSet = new Set();
    let extPv = 0;
    const extUvSet = new Set();
    let todayExtPv = 0;
    const todayExtUvSet = new Set();

    let prevPv = 0;
    const prevUvSet = new Set();
    let prevExtPv = 0;
    const prevExtUvSet = new Set();
    let prevMicroActions = 0;
    let prevContactActions = 0;
    let contactActionsTotal = 0;

    const dailyPvMap = new Map();
    const dailyUvMap = new Map();
    const dailyExtUvMap = new Map();

    const channelMap = new Map();
    const sourceMap = new Map();
    const countryMap = new Map();
    const pageMap = new Map();
    const deviceMap = new Map();
    const langMap = new Map();

    const visitorSessions = new Map(); // key = day|visitor_hash
    const visitorDayActions = new Map(); // key = day|visitor_hash -> { count, list }
    const visitorDayHasHighValue = new Map(); // key = day|visitor_hash -> Set of high-value paths/actions

    const microSummaryMap = new Map();
    const recentActionEvents = [];

    const crawlerBotMap = new Map();
    const crawlerPageMap = new Map();

    const funnelStep2Set = new Set();
    const funnelStep3Set = new Set();
    const funnelDirectContactSet = new Set();

    for (const r of rows) {
      const inCurr = r.day >= startDate;
      const evType = r.event_type || "pageview";

      // Official AI & Search Engine Crawler Radar (always tracked separately)
      if (evType === "bot_crawl") {
        if (!inCurr) continue;
        const bKey = `${r.source_name}|${r.channel_group}`;
        let b = crawlerBotMap.get(bKey);
        if (!b) {
          b = { bot_name: r.source_name, bot_group: r.channel_group, crawl_count: 0, pages: new Set(), last_crawled: r.created_at };
          crawlerBotMap.set(bKey, b);
        }
        b.crawl_count += 1;
        b.pages.add(r.path);
        if (r.created_at > b.last_crawled) b.last_crawled = r.created_at;

        const pKey = `${r.path}|${r.source_name}|${r.channel_group}`;
        let cp = crawlerPageMap.get(pKey);
        if (!cp) {
          cp = { path: r.path, bot_name: r.source_name, bot_group: r.channel_group, crawl_count: 0, last_crawled: r.created_at };
          crawlerPageMap.set(pKey, cp);
        }
        cp.crawl_count += 1;
        if (r.created_at > cp.last_crawled) cp.last_crawled = r.created_at;
        continue;
      }

      const vdKey = `${r.day}|${r.visitor_hash}`;

      if (evType === "pageview" && inCurr) {
        rawPv += 1;
        rawUvSet.add(r.visitor_hash);
      }

      if (filterBots && (badVisitorDays.has(vdKey) || (evType === "pageview" && isScannerPath(r.path)))) {
        continue;
      }

      // Previous period comparison
      if (!inCurr) {
        if (evType === "pageview") {
          prevPv += 1;
          prevUvSet.add(r.visitor_hash);
          if (r.channel_group !== "direct") {
            prevExtPv += 1;
            prevExtUvSet.add(r.visitor_hash);
          }
        } else {
          prevMicroActions += 1;
          if (CONTACT_ACTION_TYPES.has(evType)) {
            prevContactActions += 1;
          }
        }
        continue;
      }

      // Record high-value touchpoints for assisted conversion calculation
      if (isHighValueTarget(r)) {
        let hv = visitorDayHasHighValue.get(vdKey);
        if (!hv) { hv = new Set(); visitorDayHasHighValue.set(vdKey, hv); }
        hv.add(evType === "pageview" ? r.path : `__act:${evType}`);
      }

      // Micro-conversion actions
      if (evType !== "pageview") {
        let m = microSummaryMap.get(evType);
        if (!m) {
          m = { action: evType, total_clicks: 0, users: new Set(), last_triggered: r.created_at };
          microSummaryMap.set(evType, m);
        }
        m.total_clicks += 1;
        m.users.add(r.visitor_hash);
        if (r.created_at > m.last_triggered) m.last_triggered = r.created_at;

        if (CONTACT_ACTION_TYPES.has(evType)) {
          contactActionsTotal += 1;
        }

        if (recentActionEvents.length < 25) {
          recentActionEvents.push({
            created_at: r.created_at,
            action: evType,
            path: r.path,
            lang: r.lang,
            country: r.country,
            device: r.device,
            channel_group: r.channel_group,
            source_name: r.source_name,
            city: String(r.utm_source || "").startsWith("city:") ? String(r.utm_source).slice(5) : "",
            target_label: r.utm_campaign || ""
          });
        }

        if (["click_whatsapp", "click_email", "copy_email", "click_phone", "form_start"].includes(evType)) {
          funnelStep3Set.add(r.visitor_hash);
        }
        if (CONTACT_ACTION_TYPES.has(evType)) {
          funnelDirectContactSet.add(r.visitor_hash);
        }

        // Track actions per visitor-day (rows are id DESC so session may be created later in this pass)
        let vda = visitorDayActions.get(vdKey);
        if (!vda) {
          vda = { count: 0, list: [] };
          visitorDayActions.set(vdKey, vda);
        }
        vda.count += 1;
        vda.list.push(evType);
        continue;
      }

      // Current period human pageview
      cleanPv += 1;
      cleanUvSet.add(r.visitor_hash);
      if (r.day === today) {
        todayPv += 1;
        todayUvSet.add(r.visitor_hash);
      }
      if (r.channel_group !== "direct") {
        extPv += 1;
        extUvSet.add(r.visitor_hash);
        if (r.day === today) {
          todayExtPv += 1;
          todayExtUvSet.add(r.visitor_hash);
        }
      }

      // Daily series
      dailyPvMap.set(r.day, (dailyPvMap.get(r.day) || 0) + 1);
      if (!dailyUvMap.has(r.day)) dailyUvMap.set(r.day, new Set());
      dailyUvMap.get(r.day).add(r.visitor_hash);
      if (r.channel_group !== "direct") {
        if (!dailyExtUvMap.has(r.day)) dailyExtUvMap.set(r.day, new Set());
        dailyExtUvMap.get(r.day).add(r.visitor_hash);
      }

      // Funnel steps
      if (isProductPath(r.path) || /^\/(Article|BlogSingle)/i.test(r.path) || r.path.includes("/blog/")) {
        funnelStep2Set.add(r.visitor_hash);
      }
      if (/^\/(Contact|About)/i.test(r.path)) {
        funnelStep3Set.add(r.visitor_hash);
      }

      // Channel Groups
      let cg = channelMap.get(r.channel_group);
      if (!cg) { cg = { channel_group: r.channel_group, pv: 0, uvSet: new Set() }; channelMap.set(r.channel_group, cg); }
      cg.pv += 1;
      cg.uvSet.add(r.visitor_hash);

      // Top Sources
      const campClean = (r.utm_campaign && !r.utm_campaign.startsWith("city:") && !r.utm_campaign.startsWith("org:")) ? r.utm_campaign : "";
      const sKey = `${r.source_name}|${r.channel_group}|${campClean}`;
      let src = sourceMap.get(sKey);
      if (!src) { src = { source_name: r.source_name, channel_group: r.channel_group, utm_campaign: campClean, pv: 0, uvSet: new Set() }; sourceMap.set(sKey, src); }
      src.pv += 1;
      src.uvSet.add(r.visitor_hash);

      // Countries
      let co = countryMap.get(r.country);
      if (!co) { co = { country: r.country, pv: 0, uvSet: new Set() }; countryMap.set(r.country, co); }
      co.pv += 1;
      co.uvSet.add(r.visitor_hash);

      // Pages & Content ROI
      const pKey = `${r.path}|${r.lang}`;
      let pg = pageMap.get(pKey);
      if (!pg) { pg = { path: r.path, lang: r.lang, pv: 0, uvSet: new Set(), extUvSet: new Set(), vdKeys: new Set() }; pageMap.set(pKey, pg); }
      pg.pv += 1;
      pg.uvSet.add(r.visitor_hash);
      if (r.channel_group !== "direct") pg.extUvSet.add(r.visitor_hash);
      pg.vdKeys.add(vdKey);

      // Devices & Languages
      deviceMap.set(r.device, (deviceMap.get(r.device) || 0) + 1);
      let lg = langMap.get(r.lang);
      if (!lg) { lg = { lang: r.lang, pv: 0, uvSet: new Set() }; langMap.set(r.lang, lg); }
      lg.pv += 1;
      lg.uvSet.add(r.visitor_hash);

      // Visitor Session (remember rows are ordered id DESC so first seen here is latest)
      let vs = visitorSessions.get(vdKey);
      if (!vs) {
        vs = {
          visitor_hash: r.visitor_hash,
          day: r.day,
          first_seen: r.created_at,
          last_seen: r.created_at,
          country: r.country,
          device: r.device,
          channel_group: r.channel_group,
          source_name: r.source_name,
          ref_host: r.ref_host || "",
          city: String(r.utm_source || "").startsWith("city:") ? String(r.utm_source).slice(5) : "",
          asn_org: String(r.utm_medium || "").startsWith("org:") ? String(r.utm_medium).slice(4) : "",
          utm_campaign: campClean,
          page_count: 0,
          action_count: 0,
          actionsList: [],
          journeyArr: [],
          uniquePages: new Set()
        };
        visitorSessions.set(vdKey, vs);
      }
      vs.first_seen = r.created_at;
      vs.page_count += 1;
      vs.journeyArr.push(r.path);
      vs.uniquePages.add(r.path);
      if (vs.channel_group === "direct" && r.channel_group !== "direct") {
        vs.channel_group = r.channel_group;
        vs.source_name = r.source_name;
        vs.ref_host = r.ref_host || vs.ref_host;
      }
      if (!vs.city && String(r.utm_source || "").startsWith("city:")) vs.city = String(r.utm_source).slice(5);
      if (!vs.asn_org && String(r.utm_medium || "").startsWith("org:")) vs.asn_org = String(r.utm_medium).slice(4);
    }

    // Attach deferred micro-conversion actions to their matching visitor sessions
    for (const [vdKey, vs] of visitorSessions.entries()) {
      const vda = visitorDayActions.get(vdKey);
      if (vda) {
        vs.action_count = vda.count;
        vs.actionsList = vda.list;
      }
    }

    const inqMap = new Map();
    for (const r of dailyInqRows || []) {
      inqMap.set(r.day, Number(r.cnt));
    }

    const series = dateList.map(d => ({
      day: d,
      pv: dailyPvMap.get(d) || 0,
      uv: dailyUvMap.has(d) ? dailyUvMap.get(d).size : 0,
      ext_uv: dailyExtUvMap.has(d) ? dailyExtUvMap.get(d).size : 0,
      inquiries: inqMap.get(d) || 0
    }));

    const channelGroups = [...channelMap.values()]
      .map(x => ({ channel_group: x.channel_group, pv: x.pv, uv: x.uvSet.size }))
      .sort((a, b) => (b.uv - a.uv) || (b.pv - a.pv));

    const topSources = [...sourceMap.values()]
      .map(x => ({ source_name: x.source_name, channel_group: x.channel_group, utm_campaign: x.utm_campaign, pv: x.pv, uv: x.uvSet.size }))
      .sort((a, b) => (b.uv - a.uv) || (b.pv - a.pv))
      .slice(0, 15);

    const topCountries = [...countryMap.values()]
      .map(x => ({ country: x.country, pv: x.pv, uv: x.uvSet.size }))
      .sort((a, b) => (b.uv - a.uv) || (b.pv - a.pv))
      .slice(0, 12);

    const allPageItems = [...pageMap.values()].map(x => {
      let assistedUv = 0;
      for (const vdKey of x.vdKeys) {
        const hv = visitorDayHasHighValue.get(vdKey);
        if (hv && (hv.size > 1 || (hv.size === 1 && !hv.has(x.path)))) {
          assistedUv += 1;
        }
      }
      return {
        path: x.path,
        lang: x.lang,
        pv: x.pv,
        uv: x.uvSet.size,
        ext_uv: x.extUvSet.size,
        assisted_uv: assistedUv
      };
    });

    const topPages = [...allPageItems]
      .sort((a, b) => (b.uv - a.uv) || (b.pv - a.pv))
      .slice(0, 15)
      .map(({ path, lang, pv, uv }) => ({ path, lang, pv, uv }));

    const contentRoi = [...allPageItems]
      .sort((a, b) => (b.ext_uv - a.ext_uv) || (b.assisted_uv - a.assisted_uv) || (b.pv - a.pv))
      .slice(0, 15);

    const devices = [...deviceMap.entries()]
      .map(([device, pv]) => ({ device, pv }))
      .sort((a, b) => b.pv - a.pv);

    const langs = [...langMap.values()]
      .map(x => ({ lang: x.lang, pv: x.pv, uv: x.uvSet.size }))
      .sort((a, b) => (b.uv - a.uv) || (b.pv - a.pv));

    const allScoredVisitors = [...visitorSessions.values()]
      .sort((a, b) => (b.last_seen > a.last_seen ? 1 : -1))
      .map(v => {
        const intent = computeBuyerIntentScore(v);
        return {
          visitor_hash: v.visitor_hash,
          day: v.day,
          first_seen: v.first_seen,
          last_seen: v.last_seen,
          country: v.country,
          device: v.device,
          channel_group: v.channel_group,
          source_name: v.source_name,
          ref_host: v.ref_host,
          city: v.city,
          asn_org: v.asn_org,
          utm_campaign: v.utm_campaign,
          page_count: v.page_count,
          action_count: v.action_count,
          journey: v.journeyArr.join(" → "),
          ...intent
        };
      });

    const recentVisitors = allScoredVisitors.slice(0, 120);
    const hotLeads = allScoredVisitors
      .filter(v => v.intent_tier === "hot" || v.intent_tier === "warm")
      .sort((a, b) => (b.intent_score - a.intent_score) || (b.last_seen > a.last_seen ? 1 : -1))
      .slice(0, 80);

    const microActionsSummary = [...microSummaryMap.values()]
      .map(x => ({ action: x.action, total_clicks: x.total_clicks, unique_users: x.users.size, last_triggered: x.last_triggered }))
      .sort((a, b) => b.total_clicks - a.total_clicks);

    const crawlerBots = [...crawlerBotMap.values()]
      .map(x => ({ bot_name: x.bot_name, bot_group: x.bot_group, crawl_count: x.crawl_count, unique_pages: x.pages.size, last_crawled: x.last_crawled }))
      .sort((a, b) => b.crawl_count - a.crawl_count);

    const crawlerPages = [...crawlerPageMap.values()]
      .sort((a, b) => b.crawl_count - a.crawl_count)
      .slice(0, 15);

    const hotBuyersCount = allScoredVisitors.filter(v => v.intent_tier === "hot" || v.intent_tier === "warm").length;
    const hotOnlyCount = allScoredVisitors.filter(v => v.intent_tier === "hot").length;
    const totalMicroActions = microActionsSummary.reduce((acc, x) => acc + x.total_clicks, 0);

    return jsonResponse({
      ok: true,
      days,
      filter_bots: filterBots,
      summary: {
        pv: cleanPv,
        uv: cleanUvSet.size,
        today_pv: todayPv,
        today_uv: todayUvSet.size,
        prev_pv: prevPv,
        prev_uv: prevUvSet.size,
        ext_pv: extPv,
        ext_uv: extUvSet.size,
        today_ext_pv: todayExtPv,
        today_ext_uv: todayExtUvSet.size,
        prev_ext_pv: prevExtPv,
        prev_ext_uv: prevExtUvSet.size,
        filtered_out_pv: Math.max(0, rawPv - cleanPv),
        filtered_out_uv: Math.max(0, rawUvSet.size - cleanUvSet.size),
        filtered_out_dc_sessions: dcVisitorDays.size,
        hot_buyers_count: hotBuyersCount,
        hot_only_count: hotOnlyCount,
        micro_actions_total: totalMicroActions,
        prev_micro_actions_total: prevMicroActions,
        contact_actions_total: contactActionsTotal,
        prev_contact_actions_total: prevContactActions,
        inquiries_period: Number(inqTotals?.period_count || 0),
        inquiries_prev: Number(inqTotals?.prev_count || 0),
        inquiries_total: Number(inqTotals?.total || 0),
        subscribers_period: Number(subTotals?.period_count || 0),
        subscribers_total: Number(subTotals?.total || 0)
      },
      series,
      channel_groups: channelGroups,
      top_sources: topSources,
      top_countries: topCountries,
      top_pages: topPages,
      devices,
      languages: langs,
      recent_visitors: recentVisitors,
      hot_leads: hotLeads,
      micro_actions: {
        summary: microActionsSummary,
        recent: recentActionEvents
      },
      crawler_radar: {
        bots: crawlerBots,
        pages: crawlerPages
      },
      funnel: {
        step1_visitors: cleanUvSet.size,
        step2_engaged: funnelStep2Set.size,
        step3_intent: funnelStep3Set.size,
        step4_conversions: Number(inqTotals?.period_count || 0) + funnelDirectContactSet.size
      },
      content_roi: contentRoi
    });
  } catch (e) {
    return jsonResponse({ ok: false, error: "server_error", message: String(e.message || e) }, 500);
  }
}
