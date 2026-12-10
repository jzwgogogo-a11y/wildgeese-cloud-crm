import { jsonResponse } from "../_utils.js";
import { inferLanguageFromCountry, ensureLeadLibraries } from "./leads.js";

const EMAIL_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
const IGNORE_EMAIL_RE = /(@example\.|@sentry\.|@wixpress\.|@wordpress\.|\.png$|\.jpg$|\.svg$|\.webp$|noreply@|no-reply@)/i;

function extractEmailsFromHtml(html) {
  if (!html) return [];
  const raw = String(html).match(EMAIL_RE) || [];
  const seen = new Set();
  const out = [];
  for (const e of raw) {
    const low = e.toLowerCase();
    if (IGNORE_EMAIL_RE.test(low) || seen.has(low)) continue;
    seen.add(low);
    out.push(low);
  }
  return out.slice(0, 6);
}

function extractTitle(html) {
  const m = String(html || "").match(/<title[^>]*>([^<]{2,120})<\/title>/i);
  return m ? m[1].replace(/\s+/g, " ").trim() : "";
}

async function fetchTextSafe(url, timeoutMs = 6000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      redirect: "follow",
      headers: { "User-Agent": "Mozilla/5.0 (compatible; WildGeeseLeadBot/1.0)" }
    });
    if (!res.ok) return "";
    const text = await res.text();
    return text.slice(0, 150000);
  } catch {
    return "";
  } finally {
    clearTimeout(timer);
  }
}

async function probeWebsite(rawUrl) {
  let u = String(rawUrl || "").trim();
  if (!u) return null;
  if (!/^https?:\/\//i.test(u)) u = "https://" + u;
  let parsed;
  try {
    parsed = new URL(u);
  } catch {
    return null;
  }
  if (!["http:", "https:"].includes(parsed.protocol)) return null;
  // Block private/local IPs
  if (/^(localhost|127\.|10\.|192\.168\.|169\.254\.|\[::1\])/i.test(parsed.hostname)) return null;

  const origin = parsed.origin;
  const homeHtml = await fetchTextSafe(u);
  const emails = new Set(extractEmailsFromHtml(homeHtml));
  const title = extractTitle(homeHtml);

  // If homepage has no email, check common contact/impressum pages
  if (emails.size === 0) {
    for (const sub of ["/contact", "/contact-us", "/impressum", "/kontakt"]) {
      const subHtml = await fetchTextSafe(origin + sub, 4500);
      extractEmailsFromHtml(subHtml).forEach((e) => emails.add(e));
      if (emails.size > 0) break;
    }
  }

  return {
    company: title ? title.split(/\s*[|\-–—]\s*/)[0].slice(0, 120) : parsed.hostname.replace(/^www\./, ""),
    website: origin + "/",
    email: Array.from(emails)[0] || "",
    allEmails: Array.from(emails),
    source: "website_probe"
  };
}

async function searchWorldBank(keyword) {
  const q = encodeURIComponent(keyword || "protective clothing workwear");
  const url = `https://search.worldbank.org/api/v2/procnotices?format=json&qterm=${q}&rows=15`;
  const res = await fetch(url, { headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error(`WorldBank HTTP ${res.status}`);
  const data = await res.json();
  const notices = data && data.procnotices ? Object.values(data.procnotices) : [];
  return notices.slice(0, 15).map((n) => ({
    company: String(n.project_name || n.notice_text || "World Bank Procurement").slice(0, 160),
    country: String(n.countryname || "").trim(),
    language: inferLanguageFromCountry(n.countryname || "", ""),
    website: n.url || (n.id ? `https://projects.worldbank.org/en/projects-operations/procurement-detail/${n.id}` : ""),
    email: "",
    business_type: "World Bank Tender / Procurement",
    source: "world_bank",
    notes: `${n.notice_type || "Tender"} · 截止/发布: ${n.submission_date || n.noticedate || "--"}`
  }));
}

async function searchSerper(apiKey, country, keyword) {
  const query = `${keyword} ${country} email OR contact`;
  const res = await fetch("https://google.serper.dev/search", {
    method: "POST",
    headers: {
      "X-API-KEY": apiKey,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ q: query, num: 10 })
  });
  if (!res.ok) throw new Error(`Serper HTTP ${res.status}`);
  const data = await res.json();
  const organic = Array.isArray(data && data.organic) ? data.organic : [];
  const results = [];
  for (const item of organic.slice(0, 8)) {
    const probed = await probeWebsite(item.link);
    results.push({
      company: (probed && probed.company) || String(item.title || "").slice(0, 120),
      website: (probed && probed.website) || item.link || "",
      email: (probed && probed.email) || "",
      country,
      language: inferLanguageFromCountry(country, ""),
      business_type: keyword,
      source: "cloud_search",
      notes: String(item.snippet || "").slice(0, 300)
    });
  }
  return results;
}

export async function onRequestPost(context) {
  const { request, env } = context;
  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ ok: false, error: "invalid_json" }, 400);
  }

  const mode = String(body && body.mode || "");

  try {
    // 1. Sync passive website inquiries into crm_leads (deduped)
    if (mode === "sync_inquiries") {
      await ensureLeadLibraries(env);
      const { results } = await env.DB.prepare(
        `SELECT id, name, email, phone, message, lang, ip_country, status FROM inquiries WHERE status != 'spam' ORDER BY id DESC LIMIT 200`
      ).all();
      let inserted = 0;
      let skipped = 0;
      for (const r of results || []) {
        const email = String(r.email || "").trim().toLowerCase();
        if (!email) { skipped += 1; continue; }
        const dup = await env.DB.prepare(`SELECT id FROM crm_leads WHERE lower(email) = ? LIMIT 1`).bind(email).first();
        if (dup) { skipped += 1; continue; }
        const country = String(r.ip_country || "").trim();
        const lang = inferLanguageFromCountry(country, r.lang);
        await env.DB.prepare(
          `INSERT INTO crm_leads (company, contact, email, phone, country, language, business_type, source, status, notes, lead_library)
           VALUES (?, ?, ?, ?, ?, ?, 'Website Inquiry', 'website_inquiry', ?, ?, ?)`
        ).bind(
          r.name || email.split("@")[0],
          r.name || "",
          email,
          r.phone || "",
          country,
          lang,
          r.status === "replied" ? "replied" : "new",
          String(r.message || "").slice(0, 1000),
          // 官网询盘是真实客户，不受综合≥75 入库门槛限制，直接进关键线索库
          "key"
        ).run();
        inserted += 1;
      }
      return jsonResponse({ ok: true, inserted, skipped });
    }

    // 2. Probe one or more websites to extract emails
    if (mode === "probe_urls") {
      const urls = Array.isArray(body.urls)
        ? body.urls.slice(0, 10)
        : String(body.urls || "").split(/[\r\n,]+/).map((s) => s.trim()).filter(Boolean).slice(0, 10);
      const country = String(body.country || "").trim();
      const lang = inferLanguageFromCountry(country, body.language);
      const items = [];
      for (const u of urls) {
        const r = await probeWebsite(u);
        if (r) {
          items.push({ ...r, country, language: lang, business_type: "PPE / Workwear Prospect" });
        }
      }
      return jsonResponse({ ok: true, items });
    }

    // 3. Free World Bank public procurement search
    if (mode === "world_bank") {
      const keyword = String(body.keyword || "protective workwear safety vest").trim();
      const items = await searchWorldBank(keyword);
      return jsonResponse({ ok: true, items });
    }

    // 4. Google search via Serper (if SERPER_API_KEY configured)
    if (mode === "serper") {
      const apiKey = env && typeof env.SERPER_API_KEY === "string" ? env.SERPER_API_KEY.trim() : "";
      if (!apiKey) {
        return jsonResponse({
          ok: false,
          error: "serper_not_configured",
          message: "尚未配置 SERPER_API_KEY（免费版可查 2500 次 Google）。在 Cloudflare Pages 环境变量填入 SERPER_API_KEY 后即可一键搜客；现在可以直接用「官网批量抓邮箱」「世界银行公开招标」或「Muse 推入/导入」。"
        }, 400);
      }
      const country = String(body.country || "Germany").trim();
      const keyword = String(body.keyword || "hi-vis workwear distributor").trim();
      const items = await searchSerper(apiKey, country, keyword);
      return jsonResponse({ ok: true, items });
    }

    return jsonResponse({ ok: false, error: "unknown_mode" }, 400);
  } catch (e) {
    return jsonResponse({ ok: false, error: "discover_error", message: String(e && e.message || e) }, 422);
  }
}
