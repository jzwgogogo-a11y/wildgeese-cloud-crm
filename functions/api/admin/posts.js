import { jsonResponse } from "../_utils.js";
import { SUPPORTED_LANG_SET } from "../_blog.js";
import { aggregateBlogViews, parseBlogPath } from "../_analytics.js";
import { ensureColumns, POST_EXTRA } from "../_schema.js";

let recentEventsCache = null;
async function loadRecentEventsCached(env) {
  if (recentEventsCache && Date.now() - recentEventsCache.at < 600000) return recentEventsCache.rows;
  const CAP = 50000;
  const { results } = await env.DB.prepare(
    `SELECT day, visitor_hash, path, utm_medium, event_type, source_name
     FROM analytics_events ORDER BY id DESC LIMIT ?`
  ).bind(CAP).all();
  const rows = results || [];
  recentEventsCache = { at: Date.now(), rows };
  return rows;
}

function cleanSlug(s) {
  return String(s || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

function parseLangInput(rawLang, fallback = "en") {
  if (rawLang === undefined || rawLang === null || String(rawLang).trim() === "") {
    return { ok: true, lang: fallback };
  }
  const s = String(rawLang).trim().toLowerCase();
  if (!SUPPORTED_LANG_SET.has(s)) {
    return { ok: false, lang: "" };
  }
  return { ok: true, lang: s };
}

export async function onRequestGet(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const id = url.searchParams.get("id");
  const slug = url.searchParams.get("slug");
  const rawLang = url.searchParams.get("lang");
  const lang = typeof rawLang === "string" ? rawLang.trim().toLowerCase() : "";
  const status = url.searchParams.get("status");

  try {
    await ensureColumns(env, POST_EXTRA);
    if (id) {
      const row = await env.DB.prepare("SELECT * FROM posts WHERE id = ?").bind(Number(id)).first();
      if (!row) return jsonResponse({ ok: false, error: "not_found" }, 404);
      return jsonResponse({ ok: true, post: row });
    }
    if (slug && lang) {
      if (!SUPPORTED_LANG_SET.has(lang)) {
        return jsonResponse({ ok: false, error: "invalid_input", message: "unsupported lang" }, 400);
      }
      const row = await env.DB.prepare("SELECT * FROM posts WHERE slug = ? AND lang = ?").bind(slug, lang).first();
      if (!row) return jsonResponse({ ok: false, error: "not_found" }, 404);
      return jsonResponse({ ok: true, post: row });
    }

    let sql = "SELECT id, slug, lang, title, title_zh, description, excerpt, cover_key, cover_alt, tags, status, published_at, updated_at FROM posts WHERE 1=1";
    const binds = [];
    if (lang && SUPPORTED_LANG_SET.has(lang)) {
      sql += " AND lang = ?";
      binds.push(lang);
    }
    if (status && ["draft", "published"].includes(status)) {
      sql += " AND status = ?";
      binds.push(status);
    }
    sql += " ORDER BY COALESCE(NULLIF(published_at, ''), updated_at) DESC, id DESC LIMIT 500";
    const stmt = env.DB.prepare(sql);
    const { results } = binds.length ? await stmt.bind(...binds).all() : await stmt.all();
    const items = results || [];

    // Per-article views from analytics_events (pageview path is stored),
    // same exclusion口径 as 网站数据: official crawlers (bot_crawl) never
    // counted, datacenter/flood/scanner visitor-days excluded, high-intent
    // actions whitelisted. UV = visitor-days (hash rotates daily).
    let viewsMeta = null;
    try {
      // D1 读取量优化：博客点击量要扫最近 5 万条事件，模块级缓存 10 分钟，
      // 避免每次打开博客页都重复扫（数据新鲜度足够后台查看）。
      const rows = await loadRecentEventsCached(env);
      const today = new Date().toISOString().slice(0, 10);
      const agg = aggregateBlogViews(rows, today);
      // Google Search Console 展现数据（seo_keywords.page 维度）：有展现 =
      // 谷歌已收录并在搜索结果里展示过。表不存在/无数据时 gsc=null，
      // 前端只显示抓取状态并说明区别，不假装有收录数据。
      let gscBySlug = null;
      try {
        const { results: kwRows } = await env.DB.prepare(
          `SELECT page, SUM(impressions) AS impressions, SUM(clicks) AS clicks,
                  SUM(position * impressions) AS pos_weighted, MAX(day) AS last_day
           FROM seo_keywords WHERE page != '' GROUP BY page`
        ).all();
        gscBySlug = new Map();
        for (const r of kwRows || []) {
          let pathname = String(r.page || "");
          try { pathname = new URL(pathname).pathname; } catch {}
          const blog = parseBlogPath(pathname);
          if (!blog) continue;
          let g = gscBySlug.get(blog.slug);
          if (!g) { g = { impressions: 0, clicks: 0, pos_weighted: 0, last_day: "" }; gscBySlug.set(blog.slug, g); }
          g.impressions += Number(r.impressions || 0);
          g.clicks += Number(r.clicks || 0);
          g.pos_weighted += Number(r.pos_weighted || 0);
          if (String(r.last_day || "") > g.last_day) g.last_day = String(r.last_day || "");
        }
      } catch { gscBySlug = null; }
      for (const item of items) {
        const slug = String(item.slug || "").toLowerCase();
        item.views = agg.bySlugLang.get(`${slug}|${item.lang || "en"}`)
          || { pv_30d: 0, uv_30d: 0, pv_total: 0, uv_total: 0 };
        // 主题级（8 语言合并）数据，前端按 slug 合并一行时直接用
        item.views_slug = agg.bySlug.get(slug)
          || { pv_30d: 0, uv_30d: 0, pv_total: 0, uv_total: 0 };
        item.google_crawl = agg.googleBySlug.get(slug) || { count: 0, last_day: "" };
        item.intent_actions = agg.actionsBySlug.get(slug) || { count: 0, last_day: "" };
        const g = gscBySlug ? gscBySlug.get(slug) : null;
        item.gsc = gscBySlug
          ? (g && g.impressions > 0
              ? { impressions: g.impressions, clicks: g.clicks,
                  avg_position: Number((g.pos_weighted / g.impressions).toFixed(1)),
                  last_day: g.last_day }
              : { impressions: 0, clicks: 0, avg_position: 0, last_day: "" })
          : null;
      }
      viewsMeta = { since: agg.since, truncated: rows.length >= CAP, gsc_available: !!gscBySlug };
    } catch {
      for (const item of items) { item.views = null; item.views_slug = null; item.google_crawl = null; item.intent_actions = null; item.gsc = null; }
    }
    return jsonResponse({ ok: true, items, views_meta: viewsMeta });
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

  const parsedLang = parseLangInput(body.lang, "en");
  if (!parsedLang.ok) {
    return jsonResponse({ ok: false, error: "invalid_input", message: "unsupported lang" }, 400);
  }

  const slug = cleanSlug(body.slug);
  const lang = parsedLang.lang;
  const title = typeof body.title === "string" ? body.title.trim() : "";
  const titleZh = typeof body.title_zh === "string" ? body.title_zh.trim().slice(0, 200) : "";
  const description = typeof body.description === "string" ? body.description.trim().slice(0, 160) : "";
  const excerpt = typeof body.excerpt === "string" ? body.excerpt.trim() : "";
  const bodyHtml = typeof body.body_html === "string" ? body.body_html : "";
  const coverKey = typeof body.cover_key === "string" ? body.cover_key.trim() : "";
  const coverAlt = typeof body.cover_alt === "string" ? body.cover_alt.trim() : "";
  const tags = typeof body.tags === "string" ? body.tags.trim() : "";
  const status = body.status === "published" ? "published" : "draft";

  if (!slug || !title) {
    return jsonResponse({ ok: false, error: "invalid_input", message: "slug and title are required" }, 400);
  }

  const now = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
  const publishedAt = status === "published" ? (body.published_at || now) : (body.published_at || "");

  try {
    await ensureColumns(env, POST_EXTRA);
    const res = await env.DB.prepare(
      `INSERT INTO posts (slug, lang, title, title_zh, description, excerpt, body_html, cover_key, cover_alt, tags, status, published_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(slug, lang) DO UPDATE SET
         title = excluded.title,
         title_zh = CASE WHEN excluded.title_zh != '' THEN excluded.title_zh ELSE posts.title_zh END,
         description = excluded.description,
         excerpt = excluded.excerpt,
         body_html = excluded.body_html,
         cover_key = excluded.cover_key,
         cover_alt = excluded.cover_alt,
         tags = excluded.tags,
         status = excluded.status,
         published_at = CASE WHEN excluded.status = 'published' AND (posts.published_at = '' OR posts.published_at IS NULL) THEN excluded.published_at ELSE COALESCE(NULLIF(excluded.published_at, ''), posts.published_at) END,
         updated_at = excluded.updated_at`
    ).bind(slug, lang, title, titleZh, description, excerpt, bodyHtml, coverKey, coverAlt, tags, status, publishedAt, now).run();

    const row = await env.DB.prepare("SELECT * FROM posts WHERE slug = ? AND lang = ?").bind(slug, lang).first();
    return jsonResponse({ ok: true, post: row, meta: { last_row_id: res.meta?.last_row_id } });
  } catch (e) {
    return jsonResponse({ ok: false, error: "server_error", message: String(e.message || e) }, 500);
  }
}

export async function onRequestPut(context) {
  const { request, env } = context;
  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ ok: false, error: "invalid_input" }, 400);
  }

  const id = Number(body.id);
  if (!id || !Number.isInteger(id)) {
    return jsonResponse({ ok: false, error: "invalid_input", message: "id is required" }, 400);
  }

  const existing = await env.DB.prepare("SELECT * FROM posts WHERE id = ?").bind(id).first();
  if (!existing) {
    return jsonResponse({ ok: false, error: "not_found" }, 404);
  }

  let lang = existing.lang;
  if (body.lang !== undefined) {
    const parsedLang = parseLangInput(body.lang, existing.lang);
    if (!parsedLang.ok) {
      return jsonResponse({ ok: false, error: "invalid_input", message: "unsupported lang" }, 400);
    }
    lang = parsedLang.lang;
  }

  const slug = body.slug !== undefined ? cleanSlug(body.slug) : existing.slug;
  const title = body.title !== undefined ? String(body.title).trim() : existing.title;
  const titleZh = body.title_zh !== undefined ? String(body.title_zh).trim().slice(0, 200) : (existing.title_zh || "");
  const description = body.description !== undefined ? String(body.description).trim().slice(0, 160) : existing.description;
  const excerpt = body.excerpt !== undefined ? String(body.excerpt).trim() : existing.excerpt;
  const bodyHtml = body.body_html !== undefined ? String(body.body_html) : existing.body_html;
  const coverKey = body.cover_key !== undefined ? String(body.cover_key).trim() : existing.cover_key;
  const coverAlt = body.cover_alt !== undefined ? String(body.cover_alt).trim() : existing.cover_alt;
  const tags = body.tags !== undefined ? String(body.tags).trim() : existing.tags;
  const status = body.status !== undefined ? (body.status === "published" ? "published" : "draft") : existing.status;

  if (!slug || !title) {
    return jsonResponse({ ok: false, error: "invalid_input", message: "slug and title cannot be empty" }, 400);
  }

  const now = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
  let publishedAt = existing.published_at || "";
  if (status === "published" && !publishedAt) {
    publishedAt = now;
  }
  if (body.published_at !== undefined) {
    publishedAt = String(body.published_at);
  }

  try {
    await ensureColumns(env, POST_EXTRA);
    await env.DB.prepare(
      `UPDATE posts SET slug = ?, lang = ?, title = ?, title_zh = ?, description = ?, excerpt = ?, body_html = ?, cover_key = ?, cover_alt = ?, tags = ?, status = ?, published_at = ?, updated_at = ?
       WHERE id = ?`
    ).bind(slug, lang, title, titleZh, description, excerpt, bodyHtml, coverKey, coverAlt, tags, status, publishedAt, now, id).run();

    const updated = await env.DB.prepare("SELECT * FROM posts WHERE id = ?").bind(id).first();
    return jsonResponse({ ok: true, post: updated });
  } catch (e) {
    return jsonResponse({ ok: false, error: "server_error", message: String(e.message || e) }, 500);
  }
}

export async function onRequestDelete(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  let id = Number(url.searchParams.get("id"));
  if (!id) {
    try {
      const b = await request.json();
      id = Number(b.id);
    } catch {}
  }
  if (!id || !Number.isInteger(id)) {
    return jsonResponse({ ok: false, error: "invalid_input" }, 400);
  }

  try {
    await env.DB.prepare("DELETE FROM posts WHERE id = ?").bind(id).run();
    return jsonResponse({ ok: true });
  } catch (e) {
    return jsonResponse({ ok: false, error: "server_error", message: String(e.message || e) }, 500);
  }
}
