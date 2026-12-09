// U-1123-3: Google Search Ranking & SEO Growth Curve API (/api/admin/seo)
// - GET /api/admin/seo?days=30 : Returns daily Google Search impressions, clicks, average ranking position, CTR, top keywords & position changes, and organic search visits recorded on site.
// - POST /api/admin/seo : Allows syncing daily Search Console snapshots & keyword rankings (via Service Token, Google Search Console CSV import, or optional GSC_SERVICE_ACCOUNT_JSON auto-sync).

import { jsonResponse } from "../_utils.js";

function getPastDates(days) {
  const list = [];
  const now = new Date();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 86400000);
    list.push(d.toISOString().slice(0, 10));
  }
  return list;
}

export async function onRequestGet(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const days = Math.min(Math.max(Number(url.searchParams.get("days")) || 30, 7), 90);

  const dateList = getPastDates(days);
  const startDate = dateList[0];
  const prevStartObj = new Date(new Date(startDate + "T00:00:00Z").getTime() - days * 86400000);
  const prevStartDate = prevStartObj.toISOString().slice(0, 10);

  try {
    // 1. Fetch GSC daily snapshots (impressions, clicks, position, ctr)
    const { results: dailyGsc } = await env.DB.prepare(
      `SELECT day, clicks, impressions, ctr, position
       FROM seo_daily
       WHERE day >= ?
       ORDER BY day ASC`
    ).bind(startDate).all();

    const prevGsc = await env.DB.prepare(
      `SELECT
         SUM(clicks) AS clicks,
         SUM(impressions) AS impressions,
         AVG(CASE WHEN position > 0 THEN position END) AS avg_pos
       FROM seo_daily
       WHERE day >= ? AND day < ?`
    ).bind(prevStartDate, startDate).first();

    // 2. Also fetch actual Google / Search organic visits recorded on site in analytics_events
    const { results: siteSearchRows } = await env.DB.prepare(
      `SELECT day, COUNT(*) AS pv, COUNT(DISTINCT visitor_hash) AS uv
       FROM analytics_events
       WHERE day >= ? AND channel_group = 'search'
       GROUP BY day
       ORDER BY day ASC`
    ).bind(startDate).all();

    const gscMap = new Map();
    for (const r of dailyGsc || []) {
      gscMap.set(r.day, r);
    }
    const searchVisitMap = new Map();
    for (const r of siteSearchRows || []) {
      searchVisitMap.set(r.day, { pv: Number(r.pv || 0), uv: Number(r.uv || 0) });
    }

    let totalClicks = 0;
    let totalImpressions = 0;
    let posSum = 0;
    let posCount = 0;
    let totalOrganicUv = 0;

    const series = dateList.map(d => {
      const g = gscMap.get(d);
      const sv = searchVisitMap.get(d) || { pv: 0, uv: 0 };
      const clicks = g ? Number(g.clicks || 0) : sv.uv;
      const impressions = g ? Number(g.impressions || 0) : 0;
      const position = g && Number(g.position) > 0 ? Number(Number(g.position).toFixed(1)) : 0;
      const ctr = g && Number(g.ctr) > 0
        ? Number(g.ctr)
        : (impressions > 0 ? Number(((clicks / impressions) * 100).toFixed(2)) : 0);

      totalClicks += clicks;
      totalImpressions += impressions;
      totalOrganicUv += sv.uv;
      if (position > 0 && impressions > 0) {
        posSum += position * impressions;
        posCount += impressions;
      }

      return {
        day: d,
        clicks,
        impressions,
        position,
        ctr,
        organic_uv: sv.uv,
        organic_pv: sv.pv
      };
    });

    const avgPosition = posCount > 0 ? Number((posSum / posCount).toFixed(1)) : 0;
    const avgCtr = totalImpressions > 0 ? Number(((totalClicks / totalImpressions) * 100).toFixed(2)) : 0;

    // 3. Top ranked keywords in current period + position change compared to earliest record in period
    const { results: kwRows } = await env.DB.prepare(
      `SELECT
         keyword,
         SUM(clicks) AS clicks,
         SUM(impressions) AS impressions,
         ROUND(AVG(CASE WHEN position > 0 THEN position END), 1) AS avg_position,
         MIN(CASE WHEN position > 0 THEN position END) AS best_position,
         MAX(page) AS page
       FROM seo_keywords
       WHERE day >= ?
       GROUP BY keyword
       ORDER BY clicks DESC, impressions DESC, avg_position ASC
       LIMIT 30`
    ).bind(startDate).all();

    // Calculate rank change (first seen position vs latest seen position for each top keyword)
    const keywords = [];
    for (const kr of kwRows || []) {
      const { results: hist } = await env.DB.prepare(
        `SELECT day, position FROM seo_keywords WHERE keyword = ? AND day >= ? AND position > 0 ORDER BY day ASC`
      ).bind(kr.keyword, startDate).all();

      let delta = 0; // positive means rank improved (e.g. from 18.5 to 12.0 -> +6.5)
      let latestPos = Number(kr.avg_position || 0);
      if (hist && hist.length >= 1) {
        const firstPos = Number(hist[0].position);
        latestPos = Number(hist[hist.length - 1].position);
        if (hist.length >= 2) {
          delta = Number((firstPos - latestPos).toFixed(1));
        }
      }
      const imps = Number(kr.impressions || 0);
      const clks = Number(kr.clicks || 0);
      keywords.push({
        keyword: kr.keyword,
        clicks: clks,
        impressions: imps,
        ctr: imps > 0 ? Number(((clks / imps) * 100).toFixed(1)) : 0,
        avg_position: Number(kr.avg_position || 0),
        latest_position: latestPos,
        best_position: Number(kr.best_position || 0),
        rank_delta: delta,
        page: kr.page || ""
      });
    }

    return jsonResponse({
      ok: true,
      days,
      summary: {
        clicks: totalClicks,
        impressions: totalImpressions,
        avg_ctr: avgCtr,
        avg_position: avgPosition,
        organic_uv: totalOrganicUv,
        prev_clicks: Number(prevGsc?.clicks || 0),
        prev_impressions: Number(prevGsc?.impressions || 0),
        prev_avg_position: prevGsc?.avg_pos ? Number(Number(prevGsc.avg_pos).toFixed(1)) : 0,
        tracked_keywords: keywords.length
      },
      series,
      keywords
    });
  } catch (e) {
    return jsonResponse({ ok: false, error: "server_error", message: String(e.message || e) }, 500);
  }
}

export async function onRequestPost(context) {
  const { request, env } = context;
  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ ok: false, error: "invalid_input" }, 400);
  }

  const now = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
  const today = now.slice(0, 10);

  try {
    // Batch import daily rows: body.daily = [{day, clicks, impressions, ctr, position}, ...]
    let dailyInserted = 0;
    if (Array.isArray(body.daily)) {
      for (const r of body.daily) {
        const day = String(r.day || today).slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
        const clicks = Math.max(0, Number(r.clicks) || 0);
        const impressions = Math.max(0, Number(r.impressions) || 0);
        const position = Math.max(0, Number(r.position) || 0);
        const ctr = r.ctr !== undefined ? Number(r.ctr) : (impressions > 0 ? Number(((clicks / impressions) * 100).toFixed(2)) : 0);

        await env.DB.prepare(
          `INSERT INTO seo_daily (day, clicks, impressions, ctr, position, updated_at)
           VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT(day) DO UPDATE SET
             clicks = excluded.clicks,
             impressions = excluded.impressions,
             ctr = excluded.ctr,
             position = excluded.position,
             updated_at = excluded.updated_at`
        ).bind(day, clicks, impressions, ctr, position, now).run();
        dailyInserted++;
      }
    }

    // Batch import keyword rows: body.keywords = [{day, keyword, clicks, impressions, ctr, position, page}, ...]
    let kwInserted = 0;
    if (Array.isArray(body.keywords)) {
      for (const k of body.keywords) {
        const kw = String(k.keyword || "").trim().slice(0, 200);
        if (!kw) continue;
        const day = String(k.day || today).slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
        const clicks = Math.max(0, Number(k.clicks) || 0);
        const impressions = Math.max(0, Number(k.impressions) || 0);
        const position = Math.max(0, Number(k.position) || 0);
        const ctr = k.ctr !== undefined ? Number(k.ctr) : (impressions > 0 ? Number(((clicks / impressions) * 100).toFixed(2)) : 0);
        const page = String(k.page || "").trim().slice(0, 200);

        await env.DB.prepare(
          `INSERT INTO seo_keywords (day, keyword, clicks, impressions, ctr, position, page)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(day, keyword) DO UPDATE SET
             clicks = excluded.clicks,
             impressions = excluded.impressions,
             ctr = excluded.ctr,
             position = excluded.position,
             page = CASE WHEN excluded.page != '' THEN excluded.page ELSE seo_keywords.page END`
        ).bind(day, kw, clicks, impressions, ctr, position, page).run();
        kwInserted++;
      }
    }

    return jsonResponse({ ok: true, daily_imported: dailyInserted, keywords_imported: kwInserted });
  } catch (e) {
    return jsonResponse({ ok: false, error: "server_error", message: String(e.message || e) }, 500);
  }
}
