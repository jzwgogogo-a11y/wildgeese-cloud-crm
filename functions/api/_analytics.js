// Zero-latency Edge Analytics & Multi-Channel Attribution (Podcast / Social / AI GEO / Search / External Links / UTM)
// U-1127-4 & U-1127-5:
// 1. Official AI & Search Engine Crawler Radar (GPTBot, OAI-SearchBot, PerplexityBot, ClaudeBot, Googlebot, Bingbot, etc.)
// 2. Micro-Conversion Action Tracking (WhatsApp / Email / Phone / Social Clicks / Form Start)
// 3. Cloudflare City & ASN Organization enrichment for B2B Buyer Intent Scoring
// 4. Enhanced Vulnerability Scanner & Flood Bot Filtering

const OFFICIAL_AI_OR_SEARCH_BOTS = [
  { re: /OAI-SearchBot/i, name: "ChatGPT Search (OAI-SearchBot)", group: "ai_crawler" },
  { re: /GPTBot|ChatGPT-User/i, name: "OpenAI (GPTBot)", group: "ai_crawler" },
  { re: /PerplexityBot|Perplexity-User/i, name: "Perplexity AI (PerplexityBot)", group: "ai_crawler" },
  { re: /ClaudeBot|Claude-Web|anthropic-ai/i, name: "Claude AI (ClaudeBot)", group: "ai_crawler" },
  { re: /Google-Extended|GoogleOther/i, name: "Google Gemini AI (Google-Extended)", group: "ai_crawler" },
  { re: /Applebot-Extended/i, name: "Apple Intelligence (Applebot)", group: "ai_crawler" },
  { re: /meta-externalagent|FacebookBot/i, name: "Meta AI (MetaAgent)", group: "ai_crawler" },
  { re: /DeepSeek|Bytespider/i, name: "AI 索引爬虫 (Byte/DeepSeek)", group: "ai_crawler" },
  { re: /Googlebot|AdsBot-Google|Mediapartners-Google/i, name: "Google 搜索爬虫 (Googlebot)", group: "search_crawler" },
  { re: /bingbot|msnbot|BingPreview/i, name: "必应搜索爬虫 (Bingbot)", group: "search_crawler" },
  { re: /YandexBot/i, name: "Yandex 搜索爬虫 (YandexBot)", group: "search_crawler" },
  { re: /DuckDuckBot/i, name: "DuckDuckGo 爬虫", group: "search_crawler" },
  { re: /Applebot/i, name: "Apple 搜索爬虫 (Applebot)", group: "search_crawler" }
];

export function detectOfficialCrawler(ua) {
  if (!ua) return null;
  for (const item of OFFICIAL_AI_OR_SEARCH_BOTS) {
    if (item.re.test(ua)) return item;
  }
  return null;
}

const BOT_RE = /bot|crawl|spider|slurp|lighthouse|pagespeed|headless|gtmetrix|pingdom|uptimerobot|facebookexternalhit|whatsapp|telegrambot|twitterbot|linkedinbot|python-urllib|python-requests|aiohttp|httpx|go-http-client|java\/|libwww-perl|curl|wget|scrapy|phantomjs|puppeteer|playwright|selenium|cypress|zgrab|masscan|nmap|nikto|nuclei|sqlmap|dirbuster|gobuster|feroxbuster|ffuf|wfuzz|acunetix|nessus|qualys|censys|shodan|semrush|ahrefs|mj12bot|dotbot|petalbot|bytespider|dataforseo|claude-web|gptbot|oai-searchbot|ccbot|perplexitybot|applebot|amazonbot|meta-externalagent|wg-test|wg-e2e|wg-t008|wg-seo/i;

// Vulnerability scanner / probe paths that should NEVER be recorded as pageviews
export const SCANNER_PATH_RE = /^\/(?:(?:register|login|signin|signup|user\/login|account\/login|wp|cms|config|setup|install|env|shell|cmd|eval|remote|sdk|debug|console)(?:\/|$|\.)|wp-[a-z0-9_-]*|xmlrpc\.php|wordpress|blog\/wp-|site\/wp-|test\/wp-|phpmyadmin|pma|myadmin|mysql|admin\.php|login\.php|vendor\/|phpunit|laravel|symfony|actuator|\.env|\.git|\.svn|\.ssh|\.DS_Store|\.well-known\/(?:security|acme-challenge|pki-validation|traffic-advice)|cgi-bin|autodiscover|owa|ecp|boaform|HNAP1|evox|nmap|weaver|solr|jenkins|confluence|jira|bitbucket|gitlab|grafana|prometheus|kibana|elastic|server-status|server-info|telescope|horizon|nova|ignition|_ignition|api\/v\d|graphql|rest\/)|(?:\.(?:php\d?|phtml|asp|aspx|ashx|asmx|jsp|jspx|do|action|cgi|pl|py|rb|sh|bat|cmd|exe|dll|ini|cfg|conf|bak|old|orig|swp|sql|tar|gz|zip|rar|7z|pem|key|crt|log|yml|yaml|toml))$/i;

// Cloud / datacenter ASN organization classification (T-030, narrowed 2026-12-09).
// Two tiers, because a single word list was excluding real buyers:
// - "hard": pure cloud/hosting/scanner orgs with no residential or office users
//   (Hetzner, OVH, Alibaba/Tencent cloud, ...). Directly excluded from stats.
// - "mixed": orgs that carry BOTH bots and real people — corporate VPN / cloud
//   egress (Microsoft, Amazon/AWS, Google LLC) and Apple Private Relay egress
//   (Akamai, Cloudflare, Fastly). Only excluded when the visit also looks like a
//   bot (single page, zero interaction); see admin/analytics.js.
// Generic words (cloud / server / hosting / vps) were REMOVED: they matched
// ordinary company names and were a false-positive source.
// Includes "Collyer Quay" (APNIC registered street address for Tencent Cloud / Aceville AS132203 & AS139341 in Singapore).
export const HARD_DATACENTER_ORG_RE = /\b(?:alibaba|aliyun|tencent|aceville|collyer\s+quay|digitalocean|ovh|hetzner|linode|vultr|choopa|oracle\s*cloud|google\s*cloud|scaleway|contabo|upcloud|rackspace|softlayer|m247|rapidseedbox|quantumbeam|nuba\s+ip|pilo\s+ip|hostgator|altushost|rixhost|datacenter|data\s*center|colocation|seedbox)\b|managed\s+ip\s+space|pv-sl-hosted/i;
export const MIXED_ORG_RE = /\b(?:microsoft|azure|amazon|aws|google\s*llc|akamai|cloudflare|fastly)\b/i;
// Back-compat alias: now means hard datacenter only.
export const DATACENTER_ORG_RE = HARD_DATACENTER_ORG_RE;

// Returns "hard" | "mixed" | null for a stored ASN org string ("org:..." or plain).
export function classifyDatacenterOrg(rawOrg) {
  if (!rawOrg || typeof rawOrg !== "string") return null;
  const clean = rawOrg.replace(/^org:/i, "").trim();
  if (!clean) return null;
  if (HARD_DATACENTER_ORG_RE.test(clean)) return "hard";
  if (MIXED_ORG_RE.test(clean)) return "mixed";
  return null;
}

export function isDatacenterOrg(rawOrg) {
  return classifyDatacenterOrg(rawOrg) === "hard";
}

export function isScannerPath(path) {
  if (!path || typeof path !== "string") return true;
  if (SCANNER_PATH_RE.test(path)) return true;
  if (path.includes("..") || path.includes("//") || path.includes("\\") || path.includes("%00")) return true;
  return false;
}

const OWN_HOSTS = new Set([
  "wildgeeseworkwear.com",
  "www.wildgeeseworkwear.com",
  "wild-geese-workwear-site.pages.dev",
  "preview.wild-geese-workwear-site.pages.dev",
  "localhost",
  "127.0.0.1"
]);

function isOwnHost(host) {
  if (!host) return false;
  const h = host.toLowerCase();
  if (OWN_HOSTS.has(h)) return true;
  if (h.endsWith(".wild-geese-workwear-site.pages.dev")) return true;
  return false;
}

export function classifyTrafficChannel(urlObj, refererHeader) {
  const sp = urlObj.searchParams;
  const rawSource = (sp.get("utm_source") || sp.get("ref") || sp.get("source") || sp.get("from") || "").trim();
  const rawMedium = (sp.get("utm_medium") || sp.get("medium") || "").trim();
  const rawCampaign = (sp.get("utm_campaign") || sp.get("campaign") || "").trim();

  let refHost = "";
  if (refererHeader) {
    try {
      const ru = new URL(refererHeader);
      if (!isOwnHost(ru.hostname)) {
        refHost = ru.hostname.toLowerCase().replace(/^www\./, "");
      }
    } catch {}
  }

  const sLow = rawSource.toLowerCase();
  const mLow = rawMedium.toLowerCase();
  const combined = `${sLow} ${mLow} ${refHost}`;

  // 1. Podcast / Audio Channels (播客与音频平台)
  if (
    /podcast|spotify|apple_podcast|apple-podcast|podcasts\.apple|xiaoyuzhou|ximalaya|喜马拉雅|小宇宙|overcast|pocketcasts|castbox|audible|buzzsprout|anchor\.fm|transistor\.fm|Simplecast|megaphone|youtube_podcast|audio/i.test(combined)
  ) {
    let name = "Podcast (播客)";
    if (combined.includes("spotify")) name = "Spotify Podcast";
    else if (combined.includes("apple")) name = "Apple Podcasts";
    else if (combined.includes("xiaoyuzhou") || combined.includes("小宇宙")) name = "小宇宙播客";
    else if (combined.includes("ximalaya") || combined.includes("喜马拉雅")) name = "喜马拉雅";
    else if (combined.includes("youtube")) name = "YouTube Podcast";
    else if (rawSource) name = `播客: ${rawSource}`;
    else if (refHost) name = `播客: ${refHost}`;
    return { channel_group: "podcast", source_name: name, ref_host: refHost, utm_source: rawSource, utm_medium: rawMedium, utm_campaign: rawCampaign };
  }

  // 2. AI / GEO (生成式引擎优化 / AI 搜索引用)
  if (
    /chatgpt|openai|perplexity|claude\.ai|anthropic|gemini\.google|bard\.google|copilot\.microsoft|deepseek|kimi\.moonshot|doubao|yuanbao|poe\.com|you\.com|phind|genspark|geo/i.test(combined)
  ) {
    let name = "AI / GEO 引擎";
    if (combined.includes("chatgpt") || combined.includes("openai")) name = "ChatGPT (OpenAI)";
    else if (combined.includes("perplexity")) name = "Perplexity AI";
    else if (combined.includes("claude")) name = "Claude AI";
    else if (combined.includes("gemini") || combined.includes("bard")) name = "Google Gemini";
    else if (combined.includes("copilot")) name = "Microsoft Copilot";
    else if (combined.includes("deepseek")) name = "DeepSeek";
    else if (combined.includes("kimi")) name = "Kimi AI";
    else if (combined.includes("doubao")) name = "豆包 AI";
    else if (rawSource) name = `GEO: ${rawSource}`;
    else if (refHost) name = `GEO: ${refHost}`;
    return { channel_group: "geo_ai", source_name: name, ref_host: refHost, utm_source: rawSource, utm_medium: rawMedium, utm_campaign: rawCampaign };
  }

  // 3. Social Media (海外与国内社媒矩阵)
  if (
    /linkedin|lnkd\.in|facebook|fb\.com|fb\.me|instagram|instagr\.am|twitter|t\.co|x\.com|youtube|youtu\.be|pinterest|pin\.it|vk\.com|vkontakte|tiktok|whatsapp|wa\.me|reddit|quora|telegram|t\.me|wechat|weixin|xiaohongshu|social/i.test(combined)
  ) {
    let name = "Social Media";
    if (combined.includes("linkedin") || combined.includes("lnkd.in")) name = "LinkedIn (领英)";
    else if (combined.includes("facebook") || combined.includes("fb.")) name = "Facebook";
    else if (combined.includes("instagram") || combined.includes("instagr.am")) name = "Instagram";
    else if (combined.includes("twitter") || combined.includes("t.co") || combined.includes("x.com")) name = "X / Twitter";
    else if (combined.includes("youtube") || combined.includes("youtu.be")) name = "YouTube";
    else if (combined.includes("pinterest") || combined.includes("pin.it")) name = "Pinterest";
    else if (combined.includes("vk.com") || combined.includes("vkontakte")) name = "VK (俄罗斯)";
    else if (combined.includes("tiktok")) name = "TikTok";
    else if (combined.includes("whatsapp") || combined.includes("wa.me")) name = "WhatsApp";
    else if (combined.includes("reddit")) name = "Reddit";
    else if (rawSource) name = `社媒: ${rawSource}`;
    else if (refHost) name = `社媒: ${refHost}`;
    return { channel_group: "social", source_name: name, ref_host: refHost, utm_source: rawSource, utm_medium: rawMedium, utm_campaign: rawCampaign };
  }

  // 4. Search Engines (搜索引擎 SEO)
  if (
    /google\.|bing\.|yandex\.|baidu\.|duckduckgo\.|yahoo\.|ecosia\.|sogou\.|so\.com/i.test(refHost) ||
    /^(google|bing|yandex|baidu|duckduckgo|yahoo|organic|seo)$/i.test(sLow) ||
    mLow === "organic"
  ) {
    let name = "Google 搜索";
    if (combined.includes("bing")) name = "Bing 搜索";
    else if (combined.includes("yandex")) name = "Yandex 搜索";
    else if (combined.includes("baidu")) name = "百度搜索";
    else if (combined.includes("duckduckgo")) name = "DuckDuckGo";
    else if (combined.includes("yahoo")) name = "Yahoo 搜索";
    else if (rawSource && !combined.includes("google")) name = `搜索: ${rawSource}`;
    return { channel_group: "search", source_name: name, ref_host: refHost, utm_source: rawSource, utm_medium: rawMedium, utm_campaign: rawCampaign };
  }

  // 5. Custom UTM / External Referral Links
  if (rawSource || rawMedium || rawCampaign) {
    const label = rawSource
      ? (rawMedium ? `${rawSource} (${rawMedium})` : rawSource)
      : (rawCampaign ? `活动: ${rawCampaign}` : "自定义推广链接");
    return { channel_group: "referral", source_name: label, ref_host: refHost, utm_source: rawSource, utm_medium: rawMedium, utm_campaign: rawCampaign };
  }

  if (refHost) {
    return { channel_group: "referral", source_name: refHost, ref_host: refHost, utm_source: "", utm_medium: "referral", utm_campaign: "" };
  }

  // 6. Direct traffic
  return { channel_group: "direct", source_name: "直接访问 (Direct)", ref_host: "", utm_source: "", utm_medium: "", utm_campaign: "" };
}

export function normalizePagePath(pathname) {
  let p = pathname || "/";
  if (p.endsWith(".html")) p = p.slice(0, -5);
  if (p === "/index") p = "/";
  return p || "/";
}

export function detectPageLang(path) {
  const m = path.match(/^\/(zh|es|fr|de|pt|ru|ar)\//) || path.match(/-(zh|es|fr|de|pt|ru|ar)$/);
  return m ? m[1] : "en";
}

export function detectDevice(ua) {
  if (!ua) return "desktop";
  if (/ipad|tablet|kindle|playbook|silk/i.test(ua)) return "tablet";
  if (/mobile|iphone|ipod|android.*mobile|windows phone|blackberry/i.test(ua)) return "mobile";
  return "desktop";
}

export async function computeVisitorHash(ip, ua, day) {
  const raw = `${day}|${ip}|${(ua || "").slice(0, 120)}`;
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw));
  return Array.from(new Uint8Array(buf)).slice(0, 8).map(b => b.toString(16).padStart(2, "0")).join("");
}

export function extractCfGeoMeta(request) {
  const cf = request.cf || {};
  const city = String(cf.city || cf.region || "").trim().slice(0, 45);
  const asnOrg = String(cf.asOrganization || "").trim().slice(0, 55);
  return { city, asnOrg };
}

export async function recordPageviewAsync(request, env) {
  try {
    const ua = request.headers.get("User-Agent") || "";
    if (!ua || ua.length < 10) return;

    const urlObj = new URL(request.url);
    const rawPath = urlObj.pathname;

    // Never track admin/api/assets/media or vulnerability scanner paths
    if (
      rawPath.startsWith("/admin") ||
      rawPath.startsWith("/api/") ||
      rawPath.startsWith("/assets/") ||
      rawPath.startsWith("/media/") ||
      /\.(css|js|png|jpg|jpeg|webp|svg|ico|woff2|mp4|webm|json|map)$/i.test(rawPath) ||
      isScannerPath(rawPath)
    ) {
      return;
    }

    const nowIso = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
    const day = nowIso.slice(0, 10);
    const ip = request.headers.get("CF-Connecting-IP") || "0.0.0.0";
    const country = (request.headers.get("CF-IPCountry") || "XX").toUpperCase();
    const cleanPath = normalizePagePath(rawPath);
    const lang = detectPageLang(cleanPath);

    // 1. Check if this is an Official AI Crawler or Search Engine Bot (GPTBot, PerplexityBot, ClaudeBot, Googlebot, Bingbot)
    const officialBot = detectOfficialCrawler(ua);
    if (officialBot) {
      const botHash = await computeVisitorHash(ip, officialBot.name, day);
      await env.DB.prepare(
        `INSERT INTO analytics_events
          (created_at, day, visitor_hash, path, lang, country, device, channel_group, source_name, ref_host, utm_source, utm_medium, utm_campaign, event_type)
         VALUES (?, ?, ?, ?, ?, ?, 'bot', ?, ?, '', '', '', '', 'bot_crawl')`
      ).bind(
        nowIso,
        day,
        botHash,
        cleanPath.slice(0, 200),
        lang,
        country.slice(0, 10),
        officialBot.group,
        officialBot.name.slice(0, 100)
      ).run();
      return;
    }

    // 2. Drop other generic scrapers/bots or non-page files (.xml/.txt for normal users)
    if (BOT_RE.test(ua) || /\.(xml|txt)$/i.test(rawPath)) return;

    // Ignore prefetch / background probes
    const purpose = (request.headers.get("Purpose") || request.headers.get("Sec-Purpose") || "").toLowerCase();
    if (purpose.includes("prefetch") || purpose.includes("preview")) return;

    const visitorHash = await computeVisitorHash(ip, ua, day);

    // Rate-cap single visitor_hash per day: if already >= 60 pageviews today, treat as flood bot and skip
    const cntRow = await env.DB.prepare(
      "SELECT COUNT(*) AS cnt FROM analytics_events WHERE day = ? AND visitor_hash = ? AND event_type = 'pageview'"
    ).bind(day, visitorHash).first();
    if (cntRow && Number(cntRow.cnt) >= 60) {
      return;
    }

    const device = detectDevice(ua);
    const referer = request.headers.get("Referer") || "";
    const ch = classifyTrafficChannel(urlObj, referer);
    const { city, asnOrg } = extractCfGeoMeta(request);
    // Store city and ASN org inside utm_source / utm_medium when empty so we don't need schema migration
    const metaCity = ch.utm_source || (city ? `city:${city}` : "");
    const metaOrg = ch.utm_medium || (asnOrg ? `org:${asnOrg}` : "");

    await env.DB.prepare(
      `INSERT INTO analytics_events
        (created_at, day, visitor_hash, path, lang, country, device, channel_group, source_name, ref_host, utm_source, utm_medium, utm_campaign, event_type)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pageview')`
    ).bind(
      nowIso,
      day,
      visitorHash,
      cleanPath.slice(0, 200),
      lang,
      country.slice(0, 10),
      device,
      ch.channel_group,
      ch.source_name.slice(0, 100),
      ch.ref_host.slice(0, 150),
      metaCity.slice(0, 100),
      metaOrg.slice(0, 100),
      ch.utm_campaign.slice(0, 100)
    ).run();
  } catch {}
}
