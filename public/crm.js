/* 赛得宝全自动获客 · 外贸 B2B 获客线索与自动化搜客模块（纯云端 Cloudflare Pages + D1） */
(function () {
  const STATUS_LABEL = {
    new: { text: "待发信", cls: "warn" },
    emailed: { text: "已发信", cls: "info" },
    replied: { text: "已回复", cls: "done" },
    qualified: { text: "高意向", cls: "done" },
    won: { text: "已成交", cls: "done" },
    bounced: { text: "退信无效", cls: "danger" },
    archived: { text: "已归档", cls: "muted" }
  };

  const LANG_LABEL = {
    en: "英语 EN",
    de: "德语 DE",
    fr: "法语 FR",
    es: "西语 ES",
    pt: "葡语 PT",
    ru: "俄语 RU",
    ar: "阿语 AR",
    zh: "中文 ZH"
  };

  const CHANNEL_LABEL = {
    google: "Google 精准搜客",
    expo: "全球劳保展会",
    maps: "Google Maps 批发商",
    tender: "政府/工程招标",
    customs: "海关与企业库",
    linkedin: "LinkedIn 决策人",
    inquiry: "官网询盘",
    migration: "原 CRM 迁移",
    manual: "手动录入",
    subscriber: "官网订阅"
  };

  const SIZE_LABEL = { large: "大客户", medium: "中客户", small: "小客户", unknown: "规模未知" };
  const CUSTOMS_LABEL = { found: "已查有记录", none: "已查无记录", not_public: "该国不公开", unchecked: "未查" };
  function sizeCustomsLine(item) {
    const size = SIZE_LABEL[item.company_size] || "规模未知";
    const emp = item.employee_range ? ` · 员工 ${item.employee_range}` : "";
    const cnt = Number(item.customs_import_count_12m);
    const customs = item.customs_status === "found" ? `海关近12月进口 ${cnt} 次${item.customs_last_import_at ? "（最近 " + item.customs_last_import_at + "）" : ""}`
      : item.customs_status === "none" ? "海关已查无记录（0）"
      : item.customs_status === "not_public" ? "海关该国不公开（0）" : "海关未查";
    return `${size}${emp} · ${customs}`;
  }

  const SOURCE_LABEL = {
    muse: "Muse 自动搜客",
    website_inquiry: "官网询盘",
    goodjob_migration: "原 CRM 迁移",
    csv_import: "表格导入",
    manual: "手动录入"
  };

  const MARKET_PRESETS = ["Germany", "欧盟德语区 (DE/AT/CH)", "USA & Canada", "中东海湾 (UAE/Qatar/Saudi)", "东南亚 (PH/SG/MY)"];
  // value 为实际填入输入框/传给搜客指令的英文关键词；label 仅作中文对照显示，不进入搜索词
  const PRODUCT_KEYWORD_PRESETS = [
    { value: "hi-vis vest", label: "高可视反光背心" },
    { value: "hi-vis jacket", label: "高可视反光夹克" },
    { value: "hi-vis hoodie", label: "高可视反光连帽衫" },
    { value: "hi-vis polo shirt", label: "高可视反光Polo衫" },
    { value: "hi-vis t-shirt", label: "高可视反光T恤" },
    { value: "hi-vis trousers", label: "高可视反光长裤" },
    { value: "hi-vis rainwear", label: "高可视反光雨衣" },
    { value: "FR workwear", label: "阻燃工作服" },
    { value: "hi-vis winter jacket", label: "高可视冬季防寒夹克" },
    { value: "women's hi-vis workwear", label: "女款高可视工作服" },
    { value: "recycled hi-vis workwear", label: "再生面料高可视工作服" },
    { value: "reflective workwear", label: "反光工作服" }
  ];
  const INDUSTRY_PRESETS = ["劳保用品", "工业制造", "建筑施工", "物流仓储", "能源化工", "市政环卫"];
  const CUSTOMER_TYPE_OPTIONS = ["劳保分销商", "品牌商", "终端采购", "工装租赁服务商", "采购联盟", "进口批发商", "电商零售商", "连锁零售自有品牌", "重要决策人"];
  const DEFAULT_PRODUCT_KEYWORDS = "hi-vis vest, hi-vis jacket, hi-vis hoodie, hi-vis rainwear, FR workwear";
  const DEFAULT_INDUSTRY = ""; // 空 = 不限行业；选了重点行业才存重点行业名（逗号分隔可多选）

  const LIBRARY_LABEL = { scraped: "抓取库", key: "关键线索库", sent: "已发信" };
  const KEY_PERSON_LABEL = { found: "已找到", not_found: "未找到", unchecked: "未查" };
  const VERDICT_LABEL = { distributor: "确定渠道分销", suspected: "疑似渠道", brand: "品牌商", end_user: "终端采购", rental_service: "工装租赁服务商", purchasing_alliance: "采购联盟", importer_wholesaler: "进口批发商", ecommerce_retailer: "电商零售商", chain_private_label: "连锁零售自有品牌", competitor: "同行制造商", unknown: "未判定" };
  const CONFIDENCE_LABEL = { high: "高", medium: "中", low: "低" };
  const crmState = {
    tab: "scraped",
    selectedIds: new Set(),
    statusFilter: "",
    countryFilter: "",
    channelFilter: "",
    sizeFilter: "",
    ownerFilter: "",
    qualityFilter: "",
    directEmailOnly: false,
    hasContactOnly: false,
    privateLabelOnly: false,
    channelVerdictFilter: "",
    excludeCompetitor: false,
    openedNoReplyOnly: false,
    dueOnly: false,
    sortBy: "quality",
    q: "",
    items: [],
    stats: {
      total: 0, newCount: 0, emailedCount: 0, repliedCount: 0,
      bouncedCount: 0, dueFollowCount: 0, qualitySCount: 0, qualityACount: 0, qualitySACount: 0, scrapedCount: 0, keyCount: 0, sentLibraryCount: 0
    },
    countries: [],
    channelStats: {},
    recentRuns: [],
    pipeline: [], channelEffectiveness: [], templateStats: [], pagination: null, offset: 0,
    currentUser: { id: "jiangziwen", name: "蒋子文" },
    users: [{ id: "jiangziwen", name: "蒋子文" }, { id: "chenbohan", name: "陈波含" }],
    // Muse 融合搜客配置
    museTarget: "Germany",
    museCountPreset: 20,
    museCustomCount: 35,
    museMinScorePreset: 80,
    museCustomMinScore: 85,
    museProductKeywords: DEFAULT_PRODUCT_KEYWORDS,
    museIndustry: DEFAULT_INDUSTRY,
    museCustomerTypes: [...CUSTOMER_TYPE_OPTIONS],
    museSenderUserId: "",
    museSenders: null,
    museSendersLoading: false,
    flowOpen: {}, // STEP 流程卡片展开状态（默认全收起，只显示大字标题）
    activeLead: null,
    draftLang: "en",
    draftStage: "intro",
    loadedOnce: false
  };

  // 评分阈值：以后端 /api/admin/leads 返回的 scoreRules 为准（唯一来源 functions/api/_scoring_rules.js），
  // 这里只是接口没返回前的兜底默认值，数值与后端一致。
  const scoreRules = { keyThreshold: 80, grades: { S: 85, A: 70, B: 50 }, doubleHigh: { value: 80, breakthrough: 70 }, competitorCap: 55, batchSendMinScore: 60, summary: "" };
  const KEY_TH = () => scoreRules.keyThreshold;

  // 搜客配置持久化：刷新页面不丢失（以前只存内存，刷新回默认 Germany/20家/65分）
  const MUSE_CFG_KEY = "wg_muse_search_config_v1";
  function saveMuseConfig() {
    try {
      localStorage.setItem(MUSE_CFG_KEY, JSON.stringify({
        museTarget: crmState.museTarget, museCountPreset: crmState.museCountPreset,
        museCustomCount: crmState.museCustomCount, museMinScorePreset: crmState.museMinScorePreset,
        museCustomMinScore: crmState.museCustomMinScore, museProductKeywords: crmState.museProductKeywords,
        museIndustry: crmState.museIndustry, museCustomerTypes: crmState.museCustomerTypes,
        museSenderUserId: crmState.museSenderUserId
      }));
    } catch {}
  }
  function loadMuseConfig() {
    try {
      const cfg = JSON.parse(localStorage.getItem(MUSE_CFG_KEY) || "null");
      if (!cfg || typeof cfg !== "object") return;
      for (const k of ["museTarget","museCountPreset","museCustomCount","museMinScorePreset","museCustomMinScore","museProductKeywords","museIndustry","museSenderUserId"]) {
        if (cfg[k] !== undefined && cfg[k] !== null && cfg[k] !== "") crmState[k] = cfg[k];
      }
      // 旧版保存过 65/50 分档：低于关键线的门槛后端会直接丢弃，统一改回关键线
      if (typeof crmState.museMinScorePreset === "number" && crmState.museMinScorePreset < KEY_TH()) crmState.museMinScorePreset = KEY_TH();
      if (Array.isArray(cfg.museCustomerTypes) && cfg.museCustomerTypes.length) {
        crmState.museCustomerTypes = cfg.museCustomerTypes.filter((t) => CUSTOMER_TYPE_OPTIONS.includes(t));
        if (!crmState.museCustomerTypes.length) crmState.museCustomerTypes = [...CUSTOMER_TYPE_OPTIONS];
      }
    } catch {}
  }
  loadMuseConfig();

  function getMuseTargetCount() {
    return crmState.museCountPreset === "custom"
      ? Math.max(5, Math.min(300, Number(crmState.museCustomCount) || 20))
      : Number(crmState.museCountPreset) || 20;
  }

  function getMuseMinScore() {
    // 门槛不能低于关键线：低于关键线的线索后端一律丢弃，设得再低也收不进来
    return crmState.museMinScorePreset === "custom"
      ? Math.max(KEY_TH(), Math.min(95, Number(crmState.museCustomMinScore) || KEY_TH()))
      : Math.max(KEY_TH(), Number(crmState.museMinScorePreset) || KEY_TH());
  }

  function getMuseProductKeywords() {
    return String(crmState.museProductKeywords || "").trim() || DEFAULT_PRODUCT_KEYWORDS;
  }

  // 行业默认不限：空或「不限行业」都表示不限；选了重点行业才返回重点行业（逗号分隔）
  function getMuseIndustry() {
    const v = String(crmState.museIndustry || "").trim();
    return (v === "不限行业" || v === "不限" || v === "全部行业") ? "" : v;
  }

  function getMuseIndustries() {
    return getMuseIndustry().split(/[,，、;；]/).map((t) => t.trim()).filter(Boolean);
  }

  function getMuseCustomerTypes() {
    const list = Array.isArray(crmState.museCustomerTypes)
      ? crmState.museCustomerTypes.filter((t) => CUSTOMER_TYPE_OPTIONS.includes(t))
      : [];
    return list.length ? list : [...CUSTOMER_TYPE_OPTIONS];
  }

  // 目标市场可多选：museTarget 存逗号分隔字符串，兼容旧的单选值
  function getMuseTargets() {
    const list = String(crmState.museTarget || "").split(/[,，、;；]/).map((t) => t.trim()).filter(Boolean);
    return list.length ? [...new Set(list)] : ["Germany"];
  }

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function toast(msg, isErr) {
    let el = document.getElementById("crm-toast");
    if (!el) {
      el = document.createElement("div");
      el.id = "crm-toast";
      el.style.cssText = "position:fixed;right:24px;bottom:24px;z-index:9999;padding:10px 16px;border-radius:10px;font-size:13px;font-weight:600;box-shadow:0 8px 24px rgba(15,23,42,.18);transition:opacity .2s;";
      document.body.appendChild(el);
    }
    el.style.background = isErr ? "#dc2626" : "#111827";
    el.style.color = "#ffffff";
    el.textContent = msg;
    el.style.opacity = "1";
    clearTimeout(el._t);
    el._t = setTimeout(() => { el.style.opacity = "0"; }, 3400);
  }

  async function apiJson(url, opts) {
    const res = await fetch(url, opts);
    const text = await res.text().catch(() => "");
    let data = {};
    try { data = JSON.parse(text); } catch {}
    if (!res.ok || data.ok === false) {
      const snippet = text && !data.message ? text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 160) : "";
      const err = new Error(data.message || (data.detail ? `${data.error || "error"}：${data.detail}` : data.error) || (snippet ? `HTTP ${res.status}：${snippet}` : `HTTP ${res.status}（服务器未返回具体原因，请重试；若为发信失败请检查发信设置里的应用专用密码）`));
      err.code = data.error || "";
      err.status = res.status;
      throw err;
    }
    return data;
  }

  function injectStyles() {
    if (document.getElementById("crm-inline-css")) return;
    const style = document.createElement("style");
    style.id = "crm-inline-css";
    style.textContent = `
      #crm .crm-stat-click { cursor:pointer; transition:background .15s, box-shadow .15s; border-radius:8px; }
      #crm .crm-stat-click:hover { background:#f9fafb; }
      #crm .crm-stat-click.on { background:#fff7ed; box-shadow:inset 0 0 0 1.5px #ea580c; }
      #crm .crm-tabs { display:flex; gap:8px; margin-bottom:16px; flex-wrap:wrap; }
      #crm .crm-tab { padding:8px 14px; border-radius:9px; border:1px solid #e5e7eb; background:#fff; color:#4b5563; font-size:13px; font-weight:600; cursor:pointer; }
      #crm .crm-tab.on { background:var(--brand,#bd4402); border-color:var(--brand,#bd4402); color:#fff; }
      #crm .crm-bar { display:flex; gap:8px; flex-wrap:wrap; align-items:center; margin-bottom:14px; }
      #crm .crm-bar input, #crm .crm-bar select { height:36px; padding:0 10px; border:1px solid #e5e7eb; border-radius:8px; font-size:13px; background:#fff; }
      #crm .crm-bar input { min-width:200px; flex:1; max-width:300px; }
      #crm .crm-table-wrap { overflow-x:auto; background:#fff; border:1px solid #e5e7eb; border-radius:12px; }
      #crm table { width:100%; border-collapse:collapse; font-size:13px; }
      #crm th { text-align:left; padding:10px 12px; background:#f9fafb; color:#6b7280; font-weight:600; border-bottom:1px solid #e5e7eb; white-space:nowrap; }
      #crm td { padding:10px 12px; border-bottom:1px solid #f3f4f6; vertical-align:top; }
      #crm tr:hover td { background:#fafafa; }
      #crm .crm-pill { display:inline-block; padding:2px 8px; border-radius:999px; font-size:11px; font-weight:600; background:#f3f4f6; color:#374151; }
      #crm .crm-pill.warn { background:#fef3c7; color:#b45309; }
      #crm .crm-pill.info { background:#dbeafe; color:#1d4ed8; }
      #crm .crm-pill.done { background:#dcfce7; color:#15803d; }
      #crm .crm-pill.danger { background:#fee2e2; color:#b91c1c; }
      #crm .crm-pill.muted { background:#f3f4f6; color:#6b7280; }
      #crm .crm-tag { display:inline-block; padding:1px 6px; border-radius:5px; font-size:11px; background:#f1f5f9; color:#475569; margin:3px 4px 0 0; }
      #crm .crm-acts { display:flex; gap:6px; flex-wrap:wrap; }
      #crm .crm-btn { padding:6px 11px; border-radius:8px; border:1px solid #e5e7eb; background:#fff; color:#1f2937; font-size:12px; font-weight:600; cursor:pointer; }
      #crm .crm-btn:hover { background:#f9fafb; }
      #crm .crm-btn.primary { background:var(--brand,#bd4402); border-color:var(--brand,#bd4402); color:#fff; }
      #crm .crm-btn.primary:hover { background:var(--brand-hover,#a13a02); }
      #crm .crm-btn.danger { color:#dc2626; border-color:#fecaca; }
      #crm .crm-grid-2 { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:14px; }
      @media (max-width:920px) { #crm .crm-grid-2 { grid-template-columns:1fr; } }
      #crm .crm-card { background:#fff; border:1px solid #e5e7eb; border-radius:12px; padding:18px; }
      #crm .crm-card h3 { margin:0 0 6px; font-size:15px; color:#111827; }
      #crm .crm-card p.sub { margin:0 0 12px; font-size:12px; color:#6b7280; line-height:1.6; }
      #crm textarea.crm-ta, #crm input.crm-in, #crm select.crm-in { width:100%; box-sizing:border-box; padding:8px 10px; border:1px solid #e5e7eb; border-radius:8px; font-size:13px; font-family:inherit; background:#fff; }
      #crm .crm-modal-bg { position:fixed; inset:0; background:rgba(15,23,42,.45); z-index:9990; display:flex; align-items:center; justify-content:center; padding:16px; }
      #crm .crm-modal { width:min(980px,100%); max-height:92vh; overflow:auto; background:#fff; border-radius:14px; padding:20px; box-shadow:0 20px 60px rgba(15,23,42,.25); }
      #crm .crm-lang-bar { display:flex; gap:6px; flex-wrap:wrap; margin:10px 0 14px; }
      #crm .crm-lang-btn { padding:5px 10px; border-radius:999px; border:1px solid #e5e7eb; background:#fff; font-size:12px; font-weight:600; cursor:pointer; }
      #crm .crm-lang-btn.on { background:#111827; border-color:#111827; color:#fff; }
      #crm .crm-qbar { display:flex; gap:6px; flex-wrap:wrap; align-items:center; margin-bottom:12px; }
      #crm .crm-qchip { padding:5px 11px; border-radius:999px; border:1px solid #e5e7eb; background:#fff; color:#374151; font-size:12px; font-weight:600; cursor:pointer; }
      #crm .crm-qchip.on { background:#fff7ed; border-color:#ea580c; color:#c2410c; }
      #crm .crm-sort-seg { display:inline-flex; gap:4px; flex-wrap:wrap; align-items:center; }
      #crm .crm-sort-seg button { padding:5px 11px; border-radius:999px; border:1px solid #e5e7eb; background:#fff; color:#374151; font-size:12px; font-weight:600; cursor:pointer; }
      #crm .crm-sort-seg button.on { background:#111827; border-color:#111827; color:#fff; }
      #crm details.crm-more { position:relative; display:inline-block; }
      #crm details.crm-more > summary { list-style:none; cursor:pointer; padding:6px 11px; border-radius:8px; border:1px solid #e5e7eb; background:#fff; color:#1f2937; font-size:12px; font-weight:600; }
      #crm details.crm-more > summary::-webkit-details-marker { display:none; }
      #crm details.crm-more .crm-more-menu { position:absolute; right:0; top:calc(100% + 4px); z-index:50; display:flex; flex-direction:column; gap:4px; background:#fff; border:1px solid #e5e7eb; border-radius:10px; padding:6px; box-shadow:0 10px 30px rgba(15,23,42,.15); min-width:130px; }
      #crm details.crm-more .crm-more-menu .crm-btn { text-align:left; white-space:nowrap; }
      #crm details.crm-fold > summary { cursor:pointer; font-size:12px; color:#6b7280; font-weight:600; }
      @media (max-width:640px) { #crm .crm-bar input { min-width:0; max-width:none; } #crm details.crm-more .crm-more-menu { right:auto; left:0; } }
      #crm .crm-score-btn { border:0; cursor:pointer; display:inline-flex; align-items:center; gap:4px; padding:2px 9px; border-radius:999px; font-size:11px; font-weight:700; transition:transform .12s; }
      #crm .crm-score-btn:hover { transform:translateY(-1px); }
      #crm .crm-grade-s { background:#fae8ff; color:#86198f; border:1px solid #e879f9; }
      #crm .crm-grade-a { background:#fef3c7; color:#92400e; border:1px solid #fcd34d; }
      #crm .crm-grade-b { background:#eff6ff; color:#1d4ed8; border:1px solid #bfdbfe; }
      #crm .crm-grade-c { background:#f3f4f6; color:#6b7280; border:1px solid #e5e7eb; }
      #crm .crm-code { background:#f9fafb; border:1px solid #e5e7eb; border-radius:8px; padding:12px; font-size:12px; white-space:pre-wrap; word-break:break-word; font-family:ui-monospace,Consolas,monospace; max-height:320px; overflow:auto; }
      /* 自动化可视化流程图 */
      #crm .crm-flow-wrap { display:grid; grid-template-columns:repeat(5, minmax(0, 1fr)); gap:12px; align-items:stretch; margin:16px 0; position:relative; }
      @media (max-width:1180px) { #crm .crm-flow-wrap { grid-template-columns:repeat(2, minmax(0, 1fr)); } }
      @media (max-width:640px) { #crm .crm-flow-wrap { grid-template-columns:1fr; } }
      #crm .crm-flow-node { position:relative; background:#f8fafc; border:1px solid #e2e8f0; border-radius:12px; padding:14px 13px; display:flex; flex-direction:column; gap:6px; cursor:pointer; }
      #crm .crm-flow-node.highlight { background:#fff7ed; border-color:#fdba74; }
      #crm .crm-flow-step { font-size:11px; font-weight:700; letter-spacing:.04em; color:#bd4402; display:flex; align-items:center; justify-content:space-between; }
      #crm .crm-flow-title { font-size:16px; font-weight:700; color:#0f172a; line-height:1.35; }
      #crm .crm-flow-hint { font-size:11px; font-weight:600; color:#bd4402; }
      #crm .crm-flow-node .crm-flow-desc, #crm .crm-flow-node .crm-flow-badges { display:none; }
      #crm .crm-flow-node.open .crm-flow-desc { display:block; }
      #crm .crm-flow-node.open .crm-flow-badges { display:flex; }
      #crm .crm-flow-desc { font-size:12px; color:#475569; line-height:1.55; }
      #crm .crm-flow-badges { display:flex; flex-wrap:wrap; gap:4px; margin-top:auto; padding-top:6px; }
      #crm .crm-flow-badge { font-size:11px; padding:2px 7px; border-radius:6px; background:#fff; border:1px solid #e2e8f0; color:#334155; font-weight:600; }
      #crm .crm-flow-arrow { position:absolute; right:-11px; top:50%; transform:translateY(-50%); width:20px; height:20px; border-radius:999px; background:#fff; border:1px solid #cbd5e1; color:#bd4402; display:grid; place-items:center; font-size:12px; font-weight:700; z-index:2; }
      @media (max-width:1180px) { #crm .crm-flow-arrow { display:none; } }
      #crm .crm-cfg-row { display:grid; grid-template-columns:repeat(12,minmax(0,1fr)); gap:14px; align-items:start; background:#f8fafc; border:1px solid #e2e8f0; border-radius:12px; padding:14px; }
      #crm .crm-cfg-span-4 { grid-column:span 4; }
      #crm .crm-cfg-span-12 { grid-column:span 12; }
      @media (max-width:920px) { #crm .crm-cfg-span-4 { grid-column:span 12; } }
      #crm .crm-cfg-group { display:flex; flex-direction:column; gap:6px; }
      #crm .crm-cfg-label { font-size:12px; font-weight:700; color:#334155; }
      #crm .crm-seg { display:inline-flex; gap:4px; flex-wrap:wrap; align-items:center; }
      #crm .crm-seg button { padding:6px 10px; border-radius:8px; border:1px solid #cbd5e1; background:#fff; color:#334155; font-size:12px; font-weight:600; cursor:pointer; }
      #crm .crm-seg button.on { background:#111827; border-color:#111827; color:#fff; }
      #crm .crm-bar-meter { height:7px; background:#e5e7eb; border-radius:999px; overflow:hidden; margin-top:4px; }
      #crm .crm-bar-meter > i { display:block; height:100%; background:#bd4402; border-radius:999px; }

      /* ===== 精简版式（2026-12）：统一字号、页签、筛选、线索行 ===== */
      #crm .crm-btn { font-size:13px; font-weight:500; }
      #crm .crm-pill { font-size:12px; font-weight:500; }
      #crm .crm-tag { font-size:12px; padding:1px 7px; margin:0; }
      #crm .crm-link { border:0; background:none; padding:0; color:var(--brand,#bd4402); font-size:inherit; cursor:pointer; }
      #crm .crm-link:hover { text-decoration:underline; }
      #crm .crm-dot-sep { margin:0 6px; color:#c4c9d2; }
      #crm .crm-h-note { margin-left:6px; color:#9ca3af; font-size:12px; font-weight:400; }
      /* 页签：下划线样式，和按钮区分开 */
      #crm .crm-tabs { gap:4px; margin:4px 0 18px; border-bottom:1px solid var(--line,#e1e5ec); }
      #crm .crm-tab { position:relative; padding:10px 14px; border:0; border-radius:0; background:none; color:var(--ink-2,#4a5468); font-size:14px; font-weight:500; }
      #crm .crm-tab b { margin-left:6px; padding:0 7px; border-radius:999px; background:#f1f3f6; color:var(--ink-3,#5b6375); font-size:12px; font-weight:600; line-height:18px; display:inline-block; }
      #crm .crm-tab:hover { color:var(--ink,#17213a); }
      #crm .crm-tab.on { background:none; color:var(--brand,#bd4402); font-weight:600; }
      #crm .crm-tab.on::after { content:""; position:absolute; left:10px; right:10px; bottom:-1px; height:2px; border-radius:2px; background:var(--brand,#bd4402); }
      #crm .crm-tab.on b { background:var(--brand-soft,#fbeee6); color:var(--brand,#bd4402); }
      /* 排序 + 快捷筛选 */
      #crm .crm-qbar { gap:8px; margin-bottom:10px; }
      #crm .crm-sort-seg { gap:0; padding:3px; border:1px solid var(--line,#e1e5ec); border-radius:8px; background:#fff; }
      #crm .crm-sort-seg button { border:0; border-radius:6px; padding:4px 11px; font-size:13px; font-weight:500; color:var(--ink-2,#4a5468); background:none; }
      #crm .crm-sort-seg button.on { background:var(--ink,#17213a); color:#fff; }
      #crm .crm-qchip { font-size:13px; font-weight:500; padding:5px 12px; }
      /* 更多筛选 */
      #crm details.crm-more-filter { position:relative; }
      #crm details.crm-more-filter > summary { list-style:none; height:36px; display:inline-flex; align-items:center; padding:0 12px; border:1px solid #e5e7eb; border-radius:8px; background:#fff; font-size:13px; color:#374151; cursor:pointer; white-space:nowrap; }
      #crm details.crm-more-filter > summary::-webkit-details-marker { display:none; }
      #crm details.crm-more-filter > summary::after { content:""; width:6px; height:6px; margin-left:8px; border-right:1.5px solid currentColor; border-bottom:1.5px solid currentColor; transform:rotate(45deg) translateY(-2px); opacity:.6; }
      #crm details.crm-more-filter.has-value > summary { border-color:var(--brand-line,#f3d6c4); background:var(--brand-soft,#fbeee6); color:var(--brand,#bd4402); }
      #crm .crm-more-filter-menu { position:absolute; left:0; top:calc(100% + 6px); z-index:40; display:grid; gap:10px; min-width:240px; padding:12px; background:#fff; border:1px solid #e5e7eb; border-radius:12px; box-shadow:0 12px 32px rgba(15,23,42,.14); }
      #crm .crm-more-filter-menu label { display:grid; gap:4px; font-size:12px; color:#6b7280; }
      #crm .crm-more-filter-menu select { width:100%; }
      @media (max-width:640px) { #crm .crm-bar > input, #crm .crm-bar > select { flex:1 1 140px; width:auto; min-width:0; } #crm .crm-bar > input[type=search], #crm .crm-bar > input:first-child { flex-basis:100%; } #crm .crm-tabs, #crm .crm-tab-row { overflow-x:auto; } #crm .crm-more-filter-menu { min-width:min(240px, 86vw); } }
      /* 线索行 */
      #crm th { font-size:13px; font-weight:500; padding:10px 14px; }
      #crm td { padding:14px; }
      #crm .lead-row td { border-bottom:1px solid #f1f3f6; }
      #crm .lead-cb { width:36px; }
      #crm .lead-co { min-width:280px; max-width:400px; }
      #crm .lead-co-top { display:flex; align-items:center; gap:8px; flex-wrap:wrap; }
      #crm .lead-name { padding:0; border:0; background:none; color:var(--ink,#17213a); font-size:14px; font-weight:600; text-align:left; cursor:pointer; }
      #crm .lead-name:hover { color:var(--brand,#bd4402); }
      #crm .crm-score-btn { font-size:11.5px; padding:1px 8px; }
      #crm .lead-sub { display:flex; gap:6px; align-items:baseline; margin-top:3px; font-size:12.5px; color:#6b7280; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
      #crm .lead-sub a { color:#6b7280; text-decoration:none; flex:none; }
      #crm .lead-sub a:hover { color:var(--brand,#bd4402); text-decoration:underline; }
      #crm .lead-sub i { font-style:normal; color:#c4c9d2; }
      #crm .lead-sub span { overflow:hidden; text-overflow:ellipsis; }
      #crm .lead-sig { display:flex; align-items:center; gap:6px; flex-wrap:wrap; margin-top:8px; }
      #crm .lead-comp { display:inline-flex; align-items:center; gap:6px; font-size:12px; color:#6b7280; cursor:help; }
      #crm .lead-meter { width:44px; height:5px; border-radius:999px; background:#eef0f3; overflow:hidden; }
      #crm .lead-meter i { display:block; height:100%; border-radius:inherit; background:#9ca3af; }
      #crm .lead-meter.done i { background:#1f7a4d; }
      #crm .lead-meter.warn i { background:#d97706; }
      #crm .lead-meter.danger i { background:#d0703c; }
      #crm .lead-verdict { font-size:12px; padding:0 7px; border-radius:5px; line-height:20px; background:#f3f4f6; color:#6b7280; cursor:help; }
      #crm .lead-verdict.done { background:#e7f3ec; color:#1f7a4d; }
      #crm .lead-verdict.danger { background:#fef3f2; color:#b42318; }
      #crm .lead-ct { min-width:180px; }
      #crm .lead-ct-name { font-weight:600; color:var(--ink,#17213a); }
      #crm .lead-ct-name small { display:block; font-weight:400; font-size:12px; color:#6b7280; }
      #crm .lead-email { margin-top:2px; font-size:12.5px; color:#374151; word-break:break-all; }
      #crm .lead-email.is-bounced { color:#b42318; text-decoration:line-through; }
      #crm .lead-email.is-missing { color:#b42318; }
      #crm .lead-phone { margin-top:2px; font-size:12px; color:#1f7a4d; }
      #crm .lead-mk { min-width:130px; white-space:nowrap; }
      #crm .lead-lang { display:inline-block; margin-left:4px; padding:0 5px; border-radius:4px; background:#f1f3f6; color:#6b7280; font-size:11px; font-weight:600; line-height:17px; vertical-align:1px; }
      #crm .lead-muted { margin-top:2px; font-size:12px; color:#6b7280; }
      #crm .lead-st { min-width:150px; }
      #crm .lead-st-top { display:flex; gap:4px; flex-wrap:wrap; }
      #crm .lead-follow { margin-top:5px; font-size:12px; color:#6b7280; white-space:nowrap; }
      #crm .lead-follow.is-due { color:#b42318; font-weight:600; }
      #crm .lead-amount { margin-top:3px; font-size:12.5px; font-weight:600; color:#1f7a4d; }
      #crm .lead-op { width:1%; white-space:nowrap; }
      #crm .lead-op .crm-acts { flex-wrap:nowrap; align-items:center; }
      #crm .lead-op details.crm-more > summary { width:32px; padding:5px 0; text-align:center; font-size:15px; line-height:1.2; letter-spacing:1px; }
      #crm .lead-empty { text-align:center; padding:40px 20px !important; color:#9ca3af; }
    `;
    document.head.appendChild(style);
  }

  async function loadLeads(append) {
    if (!append) crmState.offset = 0;
    const params = new URLSearchParams();
    params.set("library", ["key", "sent"].includes(crmState.tab) ? crmState.tab : "scraped");
    if (crmState.statusFilter) params.set("status", crmState.statusFilter);
    if (crmState.countryFilter) params.set("country", crmState.countryFilter);
    if (crmState.channelFilter) params.set("channel", crmState.channelFilter);
    if (crmState.sizeFilter) params.set("size", crmState.sizeFilter);
    if (crmState.ownerFilter) params.set("owner", crmState.ownerFilter);
    if (crmState.qualityFilter) params.set("quality", crmState.qualityFilter);
    if (crmState.directEmailOnly) params.set("directEmail", "1");
    if (crmState.hasContactOnly) params.set("hasContact", "1");
    if (crmState.privateLabelOnly) params.set("privateLabel", "1");
    if (crmState.channelVerdictFilter) params.set("channelVerdict", crmState.channelVerdictFilter);
    if (crmState.excludeCompetitor) params.set("excludeCompetitor", "1");
    if (crmState.openedNoReplyOnly) params.set("openedNoReply", "1");
    if (crmState.dueOnly) params.set("dueOnly", "1");
    if (crmState.sortBy) params.set("sort", crmState.sortBy);
    if (crmState.q) params.set("q", crmState.q);
    params.set("limit", "200"); params.set("offset", String(crmState.offset || 0));
    try {
      const data = await apiJson(`/api/admin/leads?${params.toString()}`);
      crmState.items = append ? crmState.items.concat(data.items || []) : (data.items || []);
      crmState.pipeline = data.pipeline || []; crmState.channelEffectiveness = data.channelEffectiveness || [];
      crmState.templateStats = data.templateStats || []; crmState.pagination = data.pagination || null;
      crmState.stats = data.stats || crmState.stats;
      crmState.countries = data.countries || [];
      crmState.channelStats = data.channelStats || {};
      crmState.recentRuns = data.recentRuns || [];
      if (data.currentUser) crmState.currentUser = data.currentUser;
      if (Array.isArray(data.users) && data.users.length) crmState.users = data.users;
      if (data.scoreRules && Number(data.scoreRules.keyThreshold) > 0) Object.assign(scoreRules, data.scoreRules);
      crmState.loadedOnce = true;
      updateNavBadge();
      renderCrm();
    } catch (e) {
      toast("加载线索失败：" + e.message, true);
    }
  }

  function updateNavBadge() {
    // 获客线索入口不显示数字角标（2026-12-10 按要求去掉）
  }

  function clearQuickFilters() {
    crmState.statusFilter = "";
    crmState.qualityFilter = "";
    crmState.dueOnly = false;
    crmState.directEmailOnly = false;
    crmState.hasContactOnly = false;
    crmState.privateLabelOnly = false;
    crmState.channelVerdictFilter = "";
    crmState.excludeCompetitor = false;
    crmState.openedNoReplyOnly = false;
    crmState.channelFilter = "";
    crmState.sizeFilter = "";
  }

  function renderCrm() {
    const root = document.getElementById("crm");
    if (!root) return;
    const s = crmState.stats;
    const isAllActive = !crmState.qualityFilter && !crmState.statusFilter && !crmState.dueOnly;

    root.innerHTML = `
      <div class="head">
        <div>
          <p class="date">当前登录 <b>${esc(crmState.currentUser.name)}</b><span class="crm-dot-sep">·</span><button type="button" class="crm-link" id="crm-switch-user">切换账号</button><span class="crm-dot-sep">·</span><button type="button" class="crm-link" id="crm-logout-all" title="电脑丢了、cookie 可能被别人拿到时用：让这个账号在所有电脑和浏览器上的登录都失效">退出所有设备</button></p>
          <h1>获客线索</h1>
        </div>
        <div class="head-acts" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
          <button type="button" class="crm-btn primary" id="crm-add-btn">+ 新增线索</button>
          <button type="button" class="crm-btn" id="crm-batch-send-btn">批量发送首封</button>
          <details class="crm-more"><summary>更多</summary><div class="crm-more-menu">
            <button type="button" class="crm-btn" id="crm-sync-inq">同步官网询盘</button>
            <button type="button" class="crm-btn" id="crm-import-btn">导入 CSV / JSON</button>
            <button type="button" class="crm-btn" id="crm-export-btn">导出 CSV</button>
          </div></details>
        </div>
      </div>

      <div class="panel stats" style="margin-bottom:16px">
        <div class="stat">
          <div class="stat-l">总线索</div>
          <div class="stat-v"><span>${s.total}</span><small>家</small></div>
        </div>
        <div class="stat">
          <div class="stat-l">关键线索</div>
          <div class="stat-v"><span style="color:#b45309">${s.keyCount || 0}</span><small>家</small></div>
        </div>
        <div class="stat">
          <div class="stat-l">已发线索</div>
          <div class="stat-v"><span style="color:#1d4ed8">${s.sentCount != null ? s.sentCount : ((s.emailedCount || 0) + (s.repliedCount || 0) + (s.bouncedCount || 0))}</span><small>家</small></div>
        </div>
        <div class="stat">
          <div class="stat-l">线索回信</div>
          <div class="stat-v"><span style="color:${s.repliedCount > 0 ? "#15803d" : "#111827"}">${s.repliedCount || 0}</span><small>家</small></div>
        </div>
      </div>

      <div class="crm-tabs">
        <button type="button" class="crm-tab ${crmState.tab === "muse" ? "on" : ""}" data-crm-tab="muse">自动搜客</button>
        <button type="button" class="crm-tab ${crmState.tab === "scraped" ? "on" : ""}" data-crm-tab="scraped">抓取库<b>${s.scrapedCount || 0}</b></button>
        <button type="button" class="crm-tab ${crmState.tab === "key" ? "on" : ""}" data-crm-tab="key">关键线索库<b>${s.keyCount || 0}</b></button>
        <button type="button" class="crm-tab ${crmState.tab === "sent" ? "on" : ""}" data-crm-tab="sent">已发信<b>${s.sentLibraryCount || 0}</b></button>
        <button type="button" class="crm-tab ${crmState.tab === "settings" ? "on" : ""}" data-crm-tab="settings">发信设置</button>
      </div>

      <div id="crm-body"></div>
      <div id="crm-modal-root"></div>
    `;

    root.querySelectorAll("[data-crm-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        crmState.tab = btn.dataset.crmTab;
        crmState.selectedIds.clear();
        if (["scraped", "key", "sent"].includes(crmState.tab)) loadLeads();
        else renderCrm();
      });
    });


    document.getElementById("crm-switch-user").addEventListener("click", async () => {
      await fetch("/api/auth/otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "logout" })
      }).catch(() => {});
      window.location.reload();
    });
    document.getElementById("crm-logout-all").addEventListener("click", async () => {
      if (!(await crmConfirm("让这个账号在所有电脑和浏览器上的登录都失效？之后每台设备都要重新输入密码。"))) return;
      await fetch("/api/auth/otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "logout", all: true })
      }).catch(() => {});
      window.location.reload();
    });
    document.getElementById("crm-add-btn").addEventListener("click", () => openLeadModal(null));
    document.getElementById("crm-batch-send-btn").addEventListener("click", openBatchSendModal);
    document.getElementById("crm-import-btn").addEventListener("click", openImportModal);
    document.getElementById("crm-export-btn").addEventListener("click", () => {
      const lib = ["key", "scraped", "sent"].includes(crmState.tab) ? crmState.tab : "";
      window.location.href = "/api/admin/leads?format=csv" + (lib ? "&library=" + lib : "");
    });
    document.getElementById("crm-sync-inq").addEventListener("click", async () => {
      try {
        const res = await apiJson("/api/admin/leads-discover", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mode: "sync_inquiries" })
        });
        toast(`官网询盘同步完成：新增 ${res.inserted} 条，跳过重复 ${res.skipped} 条`);
        loadLeads();
      } catch (e) {
        toast("同步失败：" + e.message, true);
      }
    });

    const bodyEl = document.getElementById("crm-body");
    if (["scraped", "key", "sent"].includes(crmState.tab)) renderListTab(bodyEl, crmState.tab);
    else if (crmState.tab === "muse") renderMuseTab(bodyEl);
    else renderSettingsTab(bodyEl);
  }

  function renderListTab(container, library) {
    const isKey = library === "key";
    const isSent = library === "sent";
    const today = new Date().toISOString().slice(0, 10);
    const countryOpts = crmState.countries
      .map((c) => `<option value="${esc(c.name)}" ${crmState.countryFilter === c.name ? "selected" : ""}>${esc(c.name)} (${c.count})</option>`)
      .join("");
    const channelOpts = Object.entries(CHANNEL_LABEL)
      .map(([k, v]) => `<option value="${k}" ${crmState.channelFilter === k ? "selected" : ""}>${esc(v)}${crmState.channelStats[k] ? ` (${crmState.channelStats[k]})` : ""}</option>`)
      .join("");

    const rowsHtml = crmState.items.length
      ? crmState.items.map((item) => {
          const st = STATUS_LABEL[item.status] || { text: item.status || "待发信", cls: "" };
          const langText = LANG_LABEL[item.language] || item.language || "EN";
          const chText = CHANNEL_LABEL[item.muse_channel] || SOURCE_LABEL[item.source] || item.source || "手动";
          const qGrade = item.quality_grade || "B";
          const qCls = qGrade === "S" ? "crm-grade-s" : qGrade === "A" ? "crm-grade-a" : qGrade === "B" ? "crm-grade-b" : "crm-grade-c";
          const qPrefix = (qGrade === "S" || qGrade === "A") ? `★ ${qGrade}级` : `${qGrade}级`;
          const isDue = item.next_follow_at && item.next_follow_at <= today && !["won", "archived", "bounced"].includes(item.status);
          const tagsHtml = item.product_tags
            ? `<div>${String(item.product_tags).split(",").map((t) => t.trim()).filter(Boolean).map((t) => `<span class="crm-tag">${esc(t)}</span>`).join("")}</div>`
            : "";

          const comp = item.completeness || { percent: 0, missing: [] };
          const compCls = comp.percent >= 80 ? "done" : comp.percent >= 50 ? "warn" : "danger";
          const verdict = item.channel_verdict || "unknown";
          const verdictCls = verdict === "competitor" ? "danger" : (verdict === "distributor" || verdict === "brand") ? "done" : "muted";
          const sizeLine = sizeCustomsLine(item);
          const tags = String(item.product_tags || "").split(",").map((t) => t.trim()).filter(Boolean);
          const site = item.website ? item.website.replace(/^https?:\/\//, "").replace(/\/$/, "") : "";
          const compTitle = `资料完整度 ${comp.percent}%${comp.missing && comp.missing.length ? "\n缺：" + comp.missing.join("、") : "\n已齐全"}\n${sizeLine}`;
          const tracking = item.email_tracking && item.email_tracking.click_count > 0
            ? `<span class="crm-pill done" title="对方点了开发信里的官网链接（最近 ${esc(item.email_tracking.last_click_at || "")}）。只统计后台直发的邮件">点过链接 ${item.email_tracking.click_count}</span>`
            : item.email_tracking && item.email_tracking.open_count > 0
            ? `<span class="crm-pill info" title="对方打开过开发信（首次 ${esc(item.email_tracking.first_open_at || "")}，最近 ${esc(item.email_tracking.last_open_at || "")}）。打开靠图片加载判断，是参考信号：屏蔽图片看不到，Apple 隐私预加载可能造成疑似打开（已单独标注、不计入）">已打开 ${item.email_tracking.open_count}${item.opened_no_reply ? " · 未回复" : ""}</span>`
            : item.email_tracking && item.email_tracking.machine_open_count > 0
            ? `<span class="crm-pill muted" title="只有邮箱安全扫描/隐私预加载的疑似自动打开，不算真人打开、不加分">疑似自动打开</span>`
            : "";
          return `<tr class="lead-row">
            <td class="lead-cb"><input type="checkbox" data-select-id="${item.id}" ${crmState.selectedIds.has(item.id) ? "checked" : ""} /></td>
            <td class="lead-co">
              <div class="lead-co-top">
                <button type="button" class="lead-name" data-detail-id="${item.id}" title="查看详情">${esc(item.company)}</button>
                <button type="button" class="crm-score-btn ${qCls}" data-score-id="${item.id}" title="价值分（占100%，按价值排名入库，≥${KEY_TH()}进关键库）。点击查看拆解">价值 ${item.quality_score || 0}</button>
                <button type="button" class="crm-score-btn crm-grade-c" data-score-id="${item.id}" title="突破记录（只记录展示、不算分、不进排名）：体量/痛点/中国供应链/决策人可达性。点击看拆解" style="opacity:.65;font-size:11px">突破记录 ${item.breakthrough_score ?? "—"}</button>
                ${item.is_double_high ? `<span class="crm-pill done" title="价值≥${scoreRules.doubleHigh.value}且突破记录≥${scoreRules.doubleHigh.breakthrough}（展示标签，突破不计分）：优先发信、优先跟进">重点攻坚</span>` : ""}
                ${Number(item.do_not_contact || 0) === 1 ? `<span class="crm-pill" style="background:#fee2e2;color:#b91c1c" title="对方已点退订，系统不再给他发开发信">已退订</span>` : ""}
              </div>
              <div class="lead-sub">${site ? `<a href="${esc(item.website)}" target="_blank" rel="noopener">${esc(site)}</a>` : ""}${site && item.business_type ? `<i>·</i>` : ""}${item.business_type ? `<span>${esc(item.business_type)}</span>` : ""}</div>
              <div class="lead-sig">
                <span class="lead-comp" title="${esc(compTitle)}"><span class="lead-meter ${compCls}"><i style="width:${Math.max(4, Math.min(100, comp.percent))}%"></i></span>资料 ${comp.percent}%</span>
                <span class="lead-verdict ${verdictCls}" title="渠道判定依据：${esc(item.channel_basis || "暂无，点详情/编辑补判定")}">${esc(VERDICT_LABEL[verdict] || "未判定")}${item.channel_confidence ? " · " + esc(CONFIDENCE_LABEL[item.channel_confidence] || "") : ""}</span>
                ${tags.slice(0, 2).map((t) => `<span class="crm-tag">${esc(t)}</span>`).join("")}${tags.length > 2 ? `<span class="crm-tag" title="${esc(tags.slice(2).join("、"))}">+${tags.length - 2}</span>` : ""}
              </div>
            </td>
            <td class="lead-ct">
              <div class="lead-ct-name">${esc(item.contact || "—")}${item.contact_title ? `<small>${esc(item.contact_title)}</small>` : ""}</div>
              ${item.email ? `<div class="lead-email${item.status === "bounced" ? " is-bounced" : ""}">${esc(item.email)}</div>` : `<div class="lead-email is-missing">缺邮箱</div>`}
              ${(item.phone || item.whatsapp) ? `<div class="lead-phone">${esc([item.whatsapp ? "WA " + item.whatsapp : "", item.phone ? "Tel " + item.phone : ""].filter(Boolean).join(" · "))}</div>` : ""}
            </td>
            <td class="lead-mk">
              <div>${esc(item.country || "—")} <span class="lead-lang" title="${esc(langText)}">${esc(String(item.language || "en").toUpperCase())}</span></div>
              <div class="lead-muted">${esc(chText)}</div>
              <div class="lead-muted">${esc(item.owner || "蒋子文")}</div>
            </td>
            <td class="lead-st">
              <div class="lead-st-top"><span class="crm-pill ${st.cls}">${esc(st.text)}</span>${tracking}</div>
              <div class="lead-follow${isDue ? " is-due" : ""}">已发 ${item.email_count || 0} 封${item.next_follow_at ? " · " + (isDue ? "待跟进 " : "跟进 ") + esc(item.next_follow_at.slice(5)) : ""}</div>
              ${item.next_action ? `<div class="lead-muted" title="下一步">→ ${esc(item.next_action)}</div>` : ""}
              ${item.lost_reason ? `<div class="lead-muted" title="搁置/丢单原因">搁置：${esc(item.lost_reason)}</div>` : ""}
            </td>
            <td class="lead-op">
              <div class="crm-acts">
                <button type="button" class="crm-btn primary" data-outreach-id="${item.id}">写开发信</button>
                <details class="crm-more"><summary title="更多操作">⋯</summary><div class="crm-more-menu">
                  <button type="button" class="crm-btn" data-detail-id="${item.id}">查看详情</button>
                  ${isSent
                    ? `<button type="button" class="crm-btn" disabled title="已发信未回复自动归已发信库，不占关键名额；客户回复/高意向/成交后自动回关键线索库。手动移动与发信状态冲突时以发信状态为准">已发信自动归库</button>`
                    : isKey
                    ? `<button type="button" class="crm-btn" data-library-id="${item.id}" data-library-to="scraped">移回抓取库</button>`
                    : `<button type="button" class="crm-btn" data-library-id="${item.id}" data-library-to="key" title="升为关键线索，之后重点补全上下游/海关/关键负责人">升为关键线索</button>`}
                  <button type="button" class="crm-btn" data-edit-id="${item.id}">编辑补录</button>
                  ${!["replied","qualified","won"].includes(item.status) ? `<button type="button" class="crm-btn" data-replied-id="${item.id}" title="客户已回复，停止后续跟进节奏">标记已回复</button>` : ""}
                  ${item.status !== "bounced" ? `<button type="button" class="crm-btn" data-bounce-id="${item.id}" title="标记为退信无效并降权">标记退信</button>` : ""}
                  <button type="button" class="crm-btn danger" data-del-id="${item.id}">删除线索</button>
                </div></details>
              </div>
            </td>
          </tr>`;
        }).join("")
      : `<tr><td colspan="6" class="lead-empty">${isSent ? "已发信库暂无符合条件的客户——发过开发信但未回复的客户会自动转到这里，不再占用关键线索名额；回复/高意向/成交后自动回关键线索库" : isKey ? "关键线索库暂无符合条件的客户，可在抓取库点「升为关键线索」，或等客户回复后自动升级" : `抓取库已清空——新搜客/导入只入关键线索库（价值分≥${KEY_TH()}），未达标直接丢弃不保留`}，可清空筛选，或切到「自动化搜客」让 Muse 批量挖掘</td></tr>`;

    const isMine = crmState.ownerFilter === crmState.currentUser.name;
    const hasActiveChip = isMine || crmState.qualityFilter || crmState.hasContactOnly || crmState.openedNoReplyOnly || crmState.channelVerdictFilter || crmState.dueOnly || crmState.statusFilter || crmState.countryFilter || crmState.channelFilter || crmState.sizeFilter;

    container.innerHTML = `
      <div class="crm-qbar">
        <span class="crm-sort-seg" aria-label="排序">
          <button type="button" class="${crmState.sortBy === "quality" ? "on" : ""}" data-sort-by="quality" title="价值分高的排前面（价值占100%，默认）">按价值分</button>
          <button type="button" class="${crmState.sortBy === "priority" ? "on" : ""}" data-sort-by="priority" title="重点攻坚（价值≥${scoreRules.doubleHigh.value}且突破记录≥${scoreRules.doubleHigh.breakthrough}，展示标签）排前面，同组内按价值分">重点攻坚优先</button>
          <button type="button" class="${crmState.sortBy === "breakthrough" ? "on" : ""}" data-sort-by="breakthrough" title="突破记录高的排前面（只记录不算分，仅参考）">按突破记录</button>
          <button type="button" class="${crmState.sortBy === "newest" ? "on" : ""}" data-sort-by="newest" title="最近搜客查到/入库的排前面">最近查找</button>
          <button type="button" class="${crmState.sortBy === "urgent" ? "on" : ""}" data-sort-by="urgent" title="到期跟进的排前面">跟进紧急</button>
        </span>
        <button type="button" class="crm-qchip ${crmState.openedNoReplyOnly ? "on" : ""}" id="q-opened" title="打开过开发信但还没回复的客户，优先跟进。只统计后台「直接发送」的邮件；打开靠图片加载判断，屏蔽图片看不到、Apple 隐私预加载的疑似打开不计入">已打开未回复 ${crmState.stats.openedNoReplyCount || 0}</button>
        ${hasActiveChip ? `<button type="button" class="crm-btn" id="q-reset" style="padding:4px 9px;font-size:11px">清空筛选</button>` : ""}
        ${library === "scraped" && (crmState.stats.scrapedCount || 0) > 0 ? `<button type="button" class="crm-qchip" id="cleanup-scraped-btn" title="删除抓取库里未发信、未回复的存量线索。关键线索库和已发信库不受影响；新搜客只入关键库，抓取库以后基本为空">清理抓取库（${crmState.stats.scrapedCount} 家）</button>` : ""}
        <span id="crm-bulk-bar" style="margin-left:auto;font-size:12px;color:#6b7280;display:${crmState.selectedIds.size ? "inline" : "none"}">已选 <b id="crm-selected-count">${crmState.selectedIds.size}</b> 家
          ${isSent ? "" : `<button type="button" class="crm-qchip" id="bulk-library-btn">${isKey ? "批量移回抓取库" : "批量升为关键线索"}</button>`}
          <button type="button" class="crm-qchip" id="bulk-clear-btn">取消选择</button></span>
      </div>
      <div class="crm-bar">
        <input id="crm-q" placeholder="搜索公司、联系人、职位、邮箱、品类..." value="${esc(crmState.q)}" />
        <select id="crm-status-sel">
          <option value="">全部状态</option>
          <option value="new" ${crmState.statusFilter === "new" ? "selected" : ""}>待发信</option>
          <option value="emailed" ${crmState.statusFilter === "emailed" ? "selected" : ""}>已发信</option>
          <option value="replied" ${crmState.statusFilter === "replied" ? "selected" : ""}>已回复</option>
          <option value="qualified" ${crmState.statusFilter === "qualified" ? "selected" : ""}>高意向</option>
          <option value="won" ${crmState.statusFilter === "won" ? "selected" : ""}>已成交</option>
          <option value="bounced" ${crmState.statusFilter === "bounced" ? "selected" : ""}>退信无效</option>
          <option value="archived" ${crmState.statusFilter === "archived" ? "selected" : ""}>已归档</option>
        </select>
        <select id="crm-owner-sel">
          <option value="">全部负责人</option>
          ${crmState.users.map((u) => `<option value="${esc(u.name)}" ${crmState.ownerFilter === u.name ? "selected" : ""}>${esc(u.name)}</option>`).join("")}
        </select>
        <select id="crm-country-sel">
          <option value="">全部国家</option>
          ${countryOpts}
        </select>
        <details class="crm-more-filter${(crmState.channelFilter || crmState.sizeFilter || crmState.channelVerdictFilter) ? " has-value" : ""}"><summary>更多筛选${[crmState.channelFilter, crmState.sizeFilter, crmState.channelVerdictFilter].filter(Boolean).length ? " · " + [crmState.channelFilter, crmState.sizeFilter, crmState.channelVerdictFilter].filter(Boolean).length : ""}</summary><div class="crm-more-filter-menu">
        <label><span>获客途径</span><select id="crm-channel-sel">
          <option value="">全部途径</option>
          ${channelOpts}
        </select></label>
        <label><span>客户规模</span><select id="crm-size-sel">
          <option value="">全部规模</option>
          ${Object.entries(SIZE_LABEL).map(([k, v]) => `<option value="${k}" ${crmState.sizeFilter === k ? "selected" : ""}>${v}</option>`).join("")}
        </select></label>
        <label><span>渠道判定</span><select id="crm-verdict-sel" title="渠道判定：确定渠道分销=官网明说批发/经销、多品牌、有分销网络、无工厂；疑似渠道=证据不全；同行制造商=有工厂做代工贴牌，评分封顶、不进关键库">
          <option value="">全部渠道判定</option>
          ${Object.entries(VERDICT_LABEL).map(([k, v]) => `<option value="${k}" ${crmState.channelVerdictFilter === k ? "selected" : ""}>${v}</option>`).join("")}
        </select></label>
        </div></details>
        <button type="button" class="crm-btn" id="crm-search-btn">搜索</button>
      </div>
      <div class="crm-table-wrap">
        <table>
          <thead>
            <tr>
              <th style="width:28px"><input type="checkbox" id="crm-select-all" title="全选本页" /></th>
              <th>公司</th>
              <th>联系人</th>
              <th>市场 / 来源</th>
              <th>状态 / 跟进</th>
              <th class="lead-op-h"></th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
      ${crmState.pagination && crmState.pagination.truncated ? `<div style="margin-top:10px;font-size:12px;color:#b45309">已显示 ${crmState.items.length} 条${crmState.pagination.totalFiltered != null ? ` / 共 ${crmState.pagination.totalFiltered} 条` : ""}，还有更多未显示。<button type="button" class="crm-btn" id="crm-load-more" style="margin-left:8px">加载更多</button></div>` : (crmState.pagination && crmState.pagination.totalFiltered != null ? `<div style="margin-top:10px;font-size:12px;color:#6b7280">共 ${crmState.pagination.totalFiltered} 条</div>` : "")}
    `;

    const doFilter = () => {
      crmState.q = document.getElementById("crm-q").value.trim();
      crmState.statusFilter = document.getElementById("crm-status-sel").value;
      crmState.ownerFilter = document.getElementById("crm-owner-sel").value;
      crmState.countryFilter = document.getElementById("crm-country-sel").value;
      crmState.channelFilter = document.getElementById("crm-channel-sel").value;
      crmState.sizeFilter = document.getElementById("crm-size-sel").value;
      crmState.channelVerdictFilter = document.getElementById("crm-verdict-sel").value;
      loadLeads();
    };
    container.querySelectorAll("[data-sort-by]").forEach((b) => {
      b.addEventListener("click", () => { crmState.sortBy = b.dataset.sortBy; loadLeads(); });
    });
    document.getElementById("q-opened").addEventListener("click", () => {
      crmState.openedNoReplyOnly = !crmState.openedNoReplyOnly;
      loadLeads();
    });
    const resetBtn = document.getElementById("q-reset");
    if (resetBtn) {
      resetBtn.addEventListener("click", () => {
        crmState.ownerFilter = "";
        clearQuickFilters();
        loadLeads();
      });
    }
    document.getElementById("crm-search-btn").addEventListener("click", doFilter);
    document.getElementById("crm-status-sel").addEventListener("change", doFilter);
    document.getElementById("crm-owner-sel").addEventListener("change", doFilter);
    document.getElementById("crm-country-sel").addEventListener("change", doFilter);
    document.getElementById("crm-channel-sel").addEventListener("change", doFilter);
    document.getElementById("crm-size-sel").addEventListener("change", doFilter);
    document.getElementById("crm-verdict-sel").addEventListener("change", doFilter);
    document.getElementById("crm-q").addEventListener("keydown", (e) => { if (e.key === "Enter") doFilter(); });

    container.querySelectorAll("[data-score-id]").forEach((b) => {
      b.addEventListener("click", () => {
        const lead = crmState.items.find((x) => x.id === Number(b.dataset.scoreId));
        if (lead) openScoreModal(lead);
      });
    });
    container.querySelectorAll("[data-select-id]").forEach((cb) => {
      cb.addEventListener("change", () => {
        const id = Number(cb.dataset.selectId);
        if (cb.checked) crmState.selectedIds.add(id); else crmState.selectedIds.delete(id);
        const el = document.getElementById("crm-selected-count");
        if (el) el.textContent = String(crmState.selectedIds.size);
        const bar = document.getElementById("crm-bulk-bar");
        if (bar) bar.style.display = crmState.selectedIds.size ? "inline" : "none";
      });
    });
    const selectAll = document.getElementById("crm-select-all");
    if (selectAll) selectAll.addEventListener("change", () => {
      crmState.items.forEach((it) => { if (selectAll.checked) crmState.selectedIds.add(it.id); else crmState.selectedIds.delete(it.id); });
      renderCrm();
    });
    const bulkBtn = document.getElementById("bulk-library-btn");
    if (bulkBtn) bulkBtn.addEventListener("click", async () => {
      const ids = [...crmState.selectedIds];
      if (!ids.length) return toast("先勾选要移动的客户", true);
      try {
        const res = await apiJson("/api/admin/leads", { method: "PUT", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ids, lead_library: isKey ? "scraped" : "key" }) });
        toast(`已移动 ${res.updated ?? ids.length} 家到${isKey ? "抓取库" : "关键线索库"}${res.blocked ? `，${res.blocked} 家因已发信/已回复/同行规则未移动（以发信状态为准）` : ""}`);
        crmState.selectedIds.clear(); loadLeads();
      } catch (e) { toast("批量移动失败：" + e.message, true); }
    });
    const cleanupBtn = document.getElementById("cleanup-scraped-btn");
    if (cleanupBtn) cleanupBtn.addEventListener("click", async () => {
      try {
        const preview = await apiJson("/api/admin/leads", { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "cleanup_scraped", dryRun: true }) });
        if (!preview.deletable) return toast("抓取库没有可清理的存量（已发信/已回复的不会删）");
        const ok = await crmConfirm(`确认清理抓取库 ${preview.deletable} 家？只删未发信、未回复的存量，关键线索库（${preview.libraryCounts.key} 家）和已发信库（${preview.libraryCounts.sent} 家）不受影响。删除后不可恢复。`);
        if (!ok) return;
        const res = await apiJson("/api/admin/leads", { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "cleanup_scraped", dryRun: false, confirm: "cleanup_scraped", protectedIds: preview.protectedIds || [] }) });
        toast(`抓取库清理完成：删除 ${res.deleted} 家，抓取库剩 ${res.libraryCounts.scraped} 家，关键库 ${res.libraryCounts.key} 家，已发信 ${res.libraryCounts.sent} 家`);
        crmState.selectedIds.clear(); loadLeads();
      } catch (e) { toast("清理抓取库失败：" + e.message, true); }
    });
    const bulkClear = document.getElementById("bulk-clear-btn");
    if (bulkClear) bulkClear.addEventListener("click", () => { crmState.selectedIds.clear(); renderCrm(); });
    container.querySelectorAll("[data-library-id]").forEach((b) => {
      b.addEventListener("click", async () => {
        try {
          await apiJson("/api/admin/leads", { method: "PUT", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id: Number(b.dataset.libraryId), lead_library: b.dataset.libraryTo }) });
          toast(b.dataset.libraryTo === "key" ? "已升为关键线索，请在关键线索库补全信息" : "已移回抓取库");
          loadLeads();
        } catch (e) { toast("操作失败：" + e.message, true); }
      });
    });
    container.querySelectorAll("[data-outreach-id]").forEach((b) => {
      b.addEventListener("click", () => {
        const lead = crmState.items.find((x) => x.id === Number(b.dataset.outreachId));
        if (lead) openOutreachModal(lead);
      });
    });
    container.querySelectorAll("[data-detail-id]").forEach((b) => {
      b.addEventListener("click", () => {
        const lead = crmState.items.find((x) => x.id === Number(b.dataset.detailId));
        if (lead) openLeadDetailModal(lead);
      });
    });
    container.querySelectorAll("[data-edit-id]").forEach((b) => {
      b.addEventListener("click", () => {
        const lead = crmState.items.find((x) => x.id === Number(b.dataset.editId));
        if (lead) openLeadModal(lead);
      });
    });
    const moreBtn = document.getElementById("crm-load-more");
    if (moreBtn) moreBtn.addEventListener("click", () => { crmState.offset = crmState.items.length; loadLeads(true); });
    container.querySelectorAll("[data-replied-id]").forEach((b) => {
      b.addEventListener("click", async () => {
        try {
          await apiJson("/api/admin/leads", { method: "PUT", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id: Number(b.dataset.repliedId), status: "replied", next_follow_at: "" }) });
          toast("已标记为已回复，后续跟进节奏已停止，并已自动升入关键线索库"); loadLeads();
        } catch (e) { toast("操作失败：" + e.message, true); }
      });
    });
    container.querySelectorAll("[data-bounce-id]").forEach((b) => {
      b.addEventListener("click", async () => {
        if (!confirm("确认将该线索标记为「退信无效」并自动降权吗？")) return;
        try {
          await apiJson("/api/admin/leads", {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id: Number(b.dataset.bounceId), status: "bounced", next_follow_at: "" })
          });
          toast("已标记为退信无效");
          loadLeads();
        } catch (e) {
          toast("操作失败：" + e.message, true);
        }
      });
    });
    container.querySelectorAll("[data-del-id]").forEach((b) => {
      b.addEventListener("click", async () => {
        if (!confirm("确定删除这条线索及其发信记录吗？")) return;
        try {
          await apiJson(`/api/admin/leads?id=${b.dataset.delId}`, { method: "DELETE" });
          toast("已删除");
          loadLeads();
        } catch (e) {
          toast("删除失败：" + e.message, true);
        }
      });
    });
  }

  function openScoreModal(lead) {
    const modalRoot = document.getElementById("crm-modal-root");
    const list = Array.isArray(lead.score_breakdown) ? lead.score_breakdown : [];
    const btList = Array.isArray(lead.breakthrough_breakdown) ? lead.breakthrough_breakdown : [];
    const btRows = btList.map((b) => {
      const pct = b.max > 0 ? Math.round((b.pts / b.max) * 100) : 0;
      return `
        <div style="margin-bottom:12px">
          <div style="display:flex;justify-content:space-between;font-size:13px;font-weight:600;color:#111827">
            <span>${esc(b.dim)}</span>
            <span>${b.pts} / ${b.max} 分</span>
          </div>
          <div class="crm-bar-meter"><i style="width:${pct}%"></i></div>
          <div style="font-size:12px;color:#6b7280;margin-top:4px">${esc(b.detail)}</div>
        </div>
      `;
    }).join("");
    const rows = list.map((b) => {
      const pct = b.max > 0 ? Math.round((b.pts / b.max) * 100) : 0;
      return `
        <div style="margin-bottom:12px">
          <div style="display:flex;justify-content:space-between;font-size:13px;font-weight:600;color:#111827">
            <span>${esc(b.dim)}</span>
            <span>${b.pts} / ${b.max} 分</span>
          </div>
          <div class="crm-bar-meter"><i style="width:${pct}%"></i></div>
          <div style="font-size:12px;color:#6b7280;margin-top:4px">${esc(b.detail)}</div>
        </div>
      `;
    }).join("");

    modalRoot.innerHTML = `
      <div class="crm-modal-bg" id="score-modal-bg">
        <div class="crm-modal" style="max-width:520px">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">
            <div>
              <h3 style="margin:0">价值分拆解 · ${esc(lead.company)}</h3>
              <div style="font-size:12px;color:#6b7280;margin-top:2px">
                价值分 <b>${lead.quality_score} / 100</b>（占100%，静态满分100、无动态分，${esc(lead.quality_grade)} 级，≥${KEY_TH()}进关键库） · 突破记录 <b>${lead.breakthrough_score ?? "—"} / 100</b>（只记录不算分）${lead.is_double_high ? " · <b>重点攻坚</b>" : ""}${lead.breakthrough_estimated ? " · 突破记录含估算，待核实" : ""}
              </div>
            </div>
            <button type="button" class="crm-btn" id="score-close">关闭</button>
          </div>
          <div style="font-size:13px;font-weight:700;margin-bottom:6px">突破记录 ${lead.breakthrough_score ?? "—"} / 100（只记录展示，不算分、不进排名）</div>
          <div style="background:#fff7ed;border:1px solid #fed7aa;border-radius:10px;padding:14px;margin-bottom:12px">${btRows || "暂无"}</div>
          <div style="font-size:13px;font-weight:700;margin-bottom:6px">价值分 ${lead.quality_score} / 100（客户值多少钱）</div>
          <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:14px">${rows}</div>
          <div style="font-size:12px;color:#6b7280;margin-top:10px;line-height:1.6">
            分级标准：<b>S 级</b> (${scoreRules.grades.S}–100) · <b>A 级</b> (${scoreRules.grades.A}–${scoreRules.grades.S - 1}，≥${KEY_TH()}进关键库) · <b>B 级</b> (${scoreRules.grades.B}–${scoreRules.grades.A - 1}，潜力待补全) · <b>C 级</b> (&lt;${scoreRules.grades.B} 或退信)。静态满分100，无动态分。
          </div>
        </div>
      </div>
    `;
    const close = () => { modalRoot.innerHTML = ""; };
    document.getElementById("score-close").onclick = close;
    document.getElementById("score-modal-bg").addEventListener("click", (e) => {
      if (e.target.id === "score-modal-bg") close();
    });
  }


  // 线索详情：点公司名/「详情」打开，分栏整理，不把所有数据堆在一起
  function openLeadDetailModal(lead) {
    const modalRoot = document.getElementById("crm-modal-root");
    const comp = lead.completeness || { percent: 0, missing: [] };
    const st = STATUS_LABEL[lead.status] || { text: lead.status || "待发信" };
    const has = (v) => Boolean(String(v || "").trim());
    const link = (v) => has(v) && /^https?:\/\//i.test(String(v).trim())
      ? `<a href="${esc(String(v).trim())}" target="_blank" rel="noopener" style="color:#2563eb;word-break:break-all">${esc(String(v).trim())}</a>`
      : esc(v);
    const row = (label, value, missing) => `
      <div style="display:flex;gap:10px;padding:5px 0;border-bottom:1px dashed #eef2f7;font-size:13px;line-height:1.6">
        <div style="width:118px;flex:none;color:#6b7280">${label}</div>
        <div style="flex:1;color:#111827;word-break:break-word">${has(value) ? value : `<span style="color:#b45309">${missing || "暂无"}</span>`}</div>
      </div>`;
    const section = (title, rows) => `
      <div style="margin-bottom:14px">
        <div style="font-size:13px;font-weight:700;color:#111827;background:#f1f5f9;border-radius:8px;padding:6px 10px;margin-bottom:4px">${title}</div>
        ${rows}
      </div>`;
    const breakdownRows = (Array.isArray(lead.score_breakdown) ? lead.score_breakdown : [])
      .map((b) => row(`${esc(b.dim)}（${b.pts}/${b.max}）`, esc(b.detail), "暂无")).join("");
    const TRI_LABEL = { yes: "是", no: "否", unknown: "未知（待核实）" };
    const btRows = (Array.isArray(lead.breakthrough_breakdown) ? lead.breakthrough_breakdown : [])
      .map((b) => row(`${esc(b.dim)}（${b.pts}/${b.max}）`, esc(b.detail), "暂无")).join("");
    const customsCount = Number(lead.customs_import_count_12m);
    const customsCountText = lead.customs_status === "found" ? `近12个月进口 ${customsCount} 次`
      : lead.customs_status === "none" ? "已查无记录（0 次）"
      : lead.customs_status === "not_public" ? "该国企业级不公开（记 0）" : "";
    // 联系人与关键负责人同一个人时合并显示，不重复两处
    const normName = (v) => String(v || "").toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5]/g, "");
    const samePerson = Boolean(
      (normName(lead.contact) && normName(lead.contact) === normName(lead.key_person_name)) ||
      (has(lead.contact) && has(lead.key_person_email) && String(lead.email || "").trim().toLowerCase() === String(lead.key_person_email).trim().toLowerCase())
    );
    // 备注只留结论：网址拆到「信息来源」折叠展示，数据不丢
    const noteUrls = String(lead.notes || "").match(/https?:\/\/[^\s；;，,）)]+/g) || [];
    const cleanNotes = String(lead.notes || "")
      .replace(/https?:\/\/[^\s；;，,）)]+/g, "")
      .replace(/(证据|出处|来源|参考)\s*[:：]?\s*(?=[；;。]|$)/g, "")
      .replace(/[；;]\s*[；;]+/g, "；")
      .replace(/\s{2,}/g, " ")
      .replace(/[；;\s]+$/, "")
      .trim();
    const sourceList = [...new Set([
      ...(has(lead.key_person_source) ? [String(lead.key_person_source).trim()] : []),
      ...noteUrls
    ])];
    const sourcesHtml = sourceList.length
      ? `<details><summary style="cursor:pointer;color:#2563eb">信息来源 ${sourceList.length} 条（点开看）</summary><div style="margin-top:4px;display:flex;flex-direction:column;gap:2px">${sourceList.map((s) => link(s)).join("")}</div></details>`
      : "";
    const phoneWa = [...new Set([
      lead.key_person_phone ? "直联: " + lead.key_person_phone : "",
      lead.phone && lead.phone !== lead.key_person_phone ? "Tel: " + lead.phone : "",
      lead.whatsapp ? "WhatsApp: " + lead.whatsapp : ""
    ].filter(has))].join(" · ");

    modalRoot.innerHTML = `
      <div class="crm-modal-bg" id="detail-modal-bg">
        <div class="crm-modal" style="max-width:680px;max-height:88vh;overflow-y:auto">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;margin-bottom:10px">
            <div>
              <h3 style="margin:0;font-size:17px">${esc(lead.company)}</h3>
              <div style="font-size:12px;color:#6b7280;margin-top:3px">
                ${esc(LIBRARY_LABEL[lead.lead_library] || "抓取库")} · ${esc(st.text)}
              </div>
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:8px">
                <span style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:10px;padding:6px 12px;font-size:13px;color:#1e3a8a" title="价值占100%，≥${KEY_TH()}进关键库">价值 <b style="font-size:20px">${lead.quality_score || 0}</b> 分（${esc(lead.quality_grade || "B")}级）</span>
                <span style="background:#fff7ed;border:1px solid #fed7aa;border-radius:10px;padding:6px 12px;font-size:12px;color:#7c2d12;opacity:.75" title="只记录展示，不算分、不进排名">突破记录 ${lead.breakthrough_score ?? "—"}（不计分）</span>
                ${lead.is_double_high ? `<span style="background:#dc2626;color:#fff;border-radius:999px;padding:5px 12px;font-size:13px;font-weight:700">重点攻坚</span>` : ""}
                ${lead.breakthrough_estimated ? `<span style="font-size:12px;color:#b45309">突破记录含估算，待核实</span>` : ""}
              </div>
              <div style="font-size:12px;margin-top:3px">信息完整度 <b>${comp.percent}%</b>${comp.missing && comp.missing.length ? ` · 还缺：<span style="color:#b45309">${esc(comp.missing.join("、"))}</span>` : " · 已齐全"}</div>
            </div>
            <div style="display:flex;gap:6px;flex:none">
              <button type="button" class="crm-btn" id="detail-edit">编辑补录</button>
              <button type="button" class="crm-btn" id="detail-close">关闭</button>
            </div>
          </div>
                    ${section("① 关键负责人", [
            row("法人/董事总经理", esc(lead.legal_representative), "未查"),
            row(samePerson ? "关键负责人/联系人" : "关键负责人", esc(lead.key_person_name || (samePerson ? lead.contact : "")), lead.key_person_status === "not_found" ? "未找到" : "未查"),
            row("职位", esc(lead.key_person_title || (samePerson ? lead.contact_title : "")), "未查"),
            row("直联邮箱", esc(lead.key_person_email || (samePerson ? lead.email : "")), "暂无"),
            row("电话 / WhatsApp", esc(phoneWa), "暂无"),
            row("核查状态", esc(KEY_PERSON_LABEL[lead.key_person_status] || "未查") + (lead.key_person_note ? "：" + esc(lead.key_person_note) : "")),
            row("信息来源", sourcesHtml, "暂无")
          ].join(""))}
${section("② 公司概况", [
            row("国家 / 语言", [lead.country, LANG_LABEL[lead.language] || lead.language].filter(has).map(esc).join(" · "), "未查"),
            row("客户类型", esc(lead.business_type), "未查"),
            row("渠道判定", esc((VERDICT_LABEL[lead.channel_verdict] || "未判定") + (lead.channel_confidence ? "（把握程度：" + (CONFIDENCE_LABEL[lead.channel_confidence] || lead.channel_confidence) + "）" : "") + (lead.channel_verdict === "competitor" ? "——同行不进关键线索库" : ""))),
            row("判定依据", esc(lead.channel_basis), "未查（官网批发/经销表述、多品牌、分销网络、无工厂等证据）"),
            row("产品品类", esc(String(lead.product_tags || "").split(",").map((t) => t.trim()).filter(Boolean).join("、")), "暂无"),
            row("客户规模", esc([SIZE_LABEL[lead.company_size] || "", lead.employee_range ? "员工 " + lead.employee_range : ""].filter(has).join(" · ")), "规模未知"),
            row("规模判断依据", esc(lead.size_basis), "未查"),
            row("官网", has(lead.website) ? link(lead.website) : "", "暂无"),
            row("获客途径", esc(CHANNEL_LABEL[lead.muse_channel] || SOURCE_LABEL[lead.source] || lead.source), "暂无"),
            row("入库时间", esc(String(lead.created_at || "").slice(0, 16)), "暂无")
          ].join(""))}
${section("③ 海关记录", [
            row("核查状态", esc(CUSTOMS_LABEL[lead.customs_status] || "未查")),
            row("进口次数", esc(customsCountText), "未查"),
            row("最近进口", esc(lead.customs_last_import_at), lead.customs_status === "unchecked" || !lead.customs_status ? "未查" : "暂无记录"),
            row("主要来源国", esc(lead.customs_origin_countries), "未查"),
            row("主要供应商", esc(lead.customs_main_suppliers), "未查"),
            row("货量 / 金额", esc(lead.customs_volume), "未查"),
            row("记录明细", esc(lead.customs_detail), "暂无"),
            row("数据来源", esc(lead.customs_source), "暂无")
          ].join(""))}
${section("④ 上下游", [
            row("上游供应商/合作方", esc(lead.upstream_partners), "未查"),
            row("下游客户/分销渠道", esc(lead.downstream_customers), "未查")
          ].join(""))}
${section("⑤ 联系与跟进", [
            ...(samePerson ? [] : [row("联系人", esc([lead.contact, lead.contact_title ? "（" + lead.contact_title + "）" : ""].filter(has).join("")), "暂无")]),
            row("邮箱", esc(lead.email), "缺邮箱"),
            row("负责人", esc(lead.owner), "暂无"),
            row("开发信", esc(`已发 ${lead.email_count || 0} 封` + (lead.last_emailed_at ? " · 最近 " + String(lead.last_emailed_at).slice(0, 16) : ""))),
            row("邮件打开/点击", esc(lead.email_tracking && lead.email_tracking.tracked_sent > 0
              ? (lead.email_tracking.open_count > 0
                  ? `已打开 ${lead.email_tracking.open_count} 次（首次 ${String(lead.email_tracking.first_open_at || "").slice(0, 16)}，最近 ${String(lead.email_tracking.last_open_at || "").slice(0, 16)}）` +
                    (lead.email_tracking.click_count > 0 ? ` · 已点击链接 ${lead.email_tracking.click_count} 次（最近 ${String(lead.email_tracking.last_click_at || "").slice(0, 16)}）` : " · 未点链接") +
                    (lead.email_tracking.machine_open_count > 0 ? ` · 另有疑似自动打开 ${lead.email_tracking.machine_open_count} 次（不计入）` : "")
                  : `直发 ${lead.email_tracking.tracked_sent} 封，暂未检测到真人打开` +
                    (lead.email_tracking.machine_open_count > 0 ? `（有疑似自动打开 ${lead.email_tracking.machine_open_count} 次，可能是安全扫描/隐私预加载）` : ""))
              : "暂无可追踪的直发邮件（Gmail 手动发的追踪不到）")),
            row("下次跟进", esc(lead.next_follow_at), "未排期"),
            row("下一步动作", esc(lead.next_action), "暂无"),
            row("搁置/丢单原因", esc(lead.lost_reason), "无"),
            row("备注", esc(cleanNotes), sourceList.length ? "见上方信息来源" : "暂无")
          ].join(""))}
${section("⑥ 评分拆解（价值 " + (lead.quality_score || 0) + " 分 · 突破记录 " + (lead.breakthrough_score ?? "—") + " 不计分" + (lead.is_double_high ? " · 重点攻坚" : "") + "）", [
            `<div style="font-size:13px;font-weight:700;color:#7c2d12;background:#fff7ed;border:1px solid #fed7aa;border-radius:8px;padding:6px 10px;margin:4px 0">突破记录 ${lead.breakthrough_score ?? "—"}/100（只记录展示，不算分、不进排名）</div>`,
            row("总分判定", esc(`价值 ${lead.quality_score || 0} 分（占100%，≥${KEY_TH()}进关键库）· 突破记录 ${lead.breakthrough_score ?? "—"}（不计分）` + (lead.is_double_high ? ` · 重点攻坚（价值≥${scoreRules.doubleHigh.value}且突破记录≥${scoreRules.doubleHigh.breakthrough}，展示标签）` : "") + (lead.breakthrough_estimated ? " · 突破记录含估算，证据补齐后自动重算" : ""))),
            btRows,
            row("现成痛点", esc(lead.pain_points), "暂无证据（起订量/补单/交期/品类缺口，查到写进编辑补录）"),
            row("是否从中国进口", esc(TRI_LABEL[lead.imports_from_china] || "未知（待核实）")),
            row("是否有自有工厂", esc(lead.has_own_factory === "yes" ? "有（不封顶突破分；外包不明中性基线不扣分，明确纯自产才低分）" : lead.has_own_factory === "no" ? "无（靠外采；经销/分销/进口批发等纯外采供应链维满档 25）" : "未知（待核实）")),
            row("突破依据备注", esc(lead.breakthrough_notes), "暂无"),
            `<div style="font-size:13px;font-weight:700;color:#1e3a8a;background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;padding:6px 10px;margin:10px 0 4px">价值评分 ${lead.quality_score || 0}/100（客户值多少钱 · 静态满分100，无动态分）</div>`,
            breakdownRows || row("评分", "", "暂无")
          ].join(""))}
          <div style="font-size:12px;color:#6b7280;line-height:1.6">标「未查」的是还没核查、「暂无」的是查过或本就为空，点「编辑补录」可以补。未发信价值分 ≥${KEY_TH()} 进关键线索库（突破记录不计分）；已发信未回复自动转「已发信」库、不占关键名额，已回复/高意向/已成交回关键线索库；手动移动与发信状态冲突时以发信状态为准。</div>
        </div>
      </div>
    `;
    const close = () => { modalRoot.innerHTML = ""; };
    document.getElementById("detail-close").onclick = close;
    document.getElementById("detail-edit").onclick = () => openLeadModal(lead);
    document.getElementById("detail-modal-bg").addEventListener("click", (e) => {
      if (e.target.id === "detail-modal-bg") close();
    });
  }

  function renderMuseTab(container) {
    saveMuseConfig();
    const targets = getMuseTargets();
    const target = targets.join(", ");
    const count = getMuseTargetCount();
    const minScore = getMuseMinScore();
    const productKeywords = getMuseProductKeywords();
    const keywordList = productKeywords.split(/[,，]/).map((k) => k.trim().toLowerCase()).filter(Boolean);
    const industry = getMuseIndustry();
    const industries = getMuseIndustries();
    const industryLabel = industry ? `不限行业（重点：${industries.join("、")}）` : "不限行业";
    const customerTypes = getMuseCustomerTypes();
    const userName = crmState.currentUser.name || "蒋子文";
    // 发件邮箱选项只用公司发件邮箱（info@ 默认 / sales@mail），不再有个人发件配置
    if (crmState.museSenders === null && !crmState.museSendersLoading) {
      crmState.museSendersLoading = true;
      apiJson("/api/admin/crm-settings")
        .then((res) => { crmState.museSenders = Array.isArray(res.senders) ? res.senders : []; })
        .catch(() => { crmState.museSenders = []; })
        .finally(() => {
          crmState.museSendersLoading = false;
          if (crmState.tab === "muse") renderCrm();
        });
    }
    const senders = Array.isArray(crmState.museSenders) ? crmState.museSenders : [];
    // 默认发件邮箱为 sales@mail.wildgeeseworkwear.com，可切换 info@。
    const selectedSender = senders.find((x) => x.user_id === crmState.museSenderUserId)
      || senders.find((x) => x.sender_email === "sales@mail.wildgeeseworkwear.com")
      || senders.find((x) => x.user_id === crmState.currentUser.id)
      || senders[0] || null;

    const chEntries = Object.entries(crmState.channelStats || {}).filter(([k]) => k !== "migration").sort((a, b) => b[1] - a[1]);
    const chTotal = chEntries.reduce((acc, [, v]) => acc + v, 0) || 1;
    const effRows = (crmState.channelEffectiveness || []).filter((m) => m.channel !== "migration");
    const effHtml = effRows.length ? `<table style="margin-bottom:12px"><thead><tr><th>途径</th><th>入库</th><th>已发信</th><th>已回复</th><th>回复率</th><th>高意向</th><th>成交</th></tr></thead><tbody>${effRows.map((m) => `<tr><td>${esc(CHANNEL_LABEL[m.channel] || m.channel)}</td><td>${m.total}</td><td>${m.emailed}</td><td>${m.replied}</td><td><b>${m.replyRate}%</b></td><td>${m.qualified} (${m.qualifiedRate}%)</td><td>${m.won} (${m.wonRate}%)</td></tr>`).join("")}</tbody></table><div style="font-size:11px;color:#6b7280;margin-bottom:10px">历史转化供下次搜客配比参考：回复率高的途径可加大占比。</div>` : "";
    const chBarsHtml = effHtml + (chEntries.length
      ? chEntries.map(([k, v]) => {
          const pct = Math.round((v / chTotal) * 100);
          return `<div style="margin-bottom:10px">
            <div style="display:flex;justify-content:space-between;font-size:12px;color:#334155">
              <span>${esc(CHANNEL_LABEL[k] || k)}</span>
              <b>${v} 家 (${pct}%)</b>
            </div>
            <div class="crm-bar-meter"><i style="width:${pct}%"></i></div>
          </div>`;
        }).join("")
      : `<div style="padding:20px 0;text-align:center;color:#9ca3af;font-size:12px">入库后自动统计各获客途径占比。</div>`);

    container.innerHTML = `
      <div class="crm-card" style="margin-bottom:14px">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;margin-bottom:12px">
          <div>
            <h3>自动搜客</h3>
          </div>
        </div>

        <div class="crm-cfg-row">
          <div class="crm-cfg-group crm-cfg-span-4">
            <span class="crm-cfg-label">1. 目标市场 / 国家（可多选）</span>
            <input class="crm-in" id="muse-target-in" value="${esc(target)}" placeholder="可多选，多个市场用逗号分隔，如：Germany, USA & Canada" />
            <div style="display:flex;gap:4px;flex-wrap:wrap">
              ${MARKET_PRESETS.map((m) => `<button type="button" class="crm-qchip ${targets.includes(m) ? "on" : ""}" style="padding:2px 8px;font-size:11px" data-market-preset="${esc(m)}">${esc(m)}</button>`).join("")}
            </div>
          </div>

          <div class="crm-cfg-group crm-cfg-span-4">
            <span class="crm-cfg-label">2. 净新增数量上限（宁缺毋滥，不凑数）</span>
            <div class="crm-seg">
              ${[20, 50, 100].map((n) => `<button type="button" class="${crmState.museCountPreset === n ? "on" : ""}" data-count-preset="${n}">${n} 家</button>`).join("")}
              <button type="button" class="${crmState.museCountPreset === "custom" ? "on" : ""}" data-count-preset="custom">自定义</button>
              ${crmState.museCountPreset === "custom" ? `<input type="number" min="5" max="300" id="muse-custom-count" value="${esc(crmState.museCustomCount)}" style="width:72px;height:30px;padding:0 8px;border:1px solid #cbd5e1;border-radius:8px;font-size:12px" />` : ""}
            </div>
          </div>

          <div class="crm-cfg-group crm-cfg-span-4">
            <span class="crm-cfg-label">3. 最低价值分门槛（满分 100，关键线 ${KEY_TH()}，不能低于关键线）</span>
            <div class="crm-seg">
              <button type="button" class="${crmState.museMinScorePreset === KEY_TH() ? "on" : ""}" data-score-preset="${KEY_TH()}">≥ ${KEY_TH()} 分 (关键线)</button>
              <button type="button" class="${crmState.museMinScorePreset === scoreRules.grades.S ? "on" : ""}" data-score-preset="${scoreRules.grades.S}">≥ ${scoreRules.grades.S} 分 (S级)</button>
              <button type="button" class="${crmState.museMinScorePreset === "custom" ? "on" : ""}" data-score-preset="custom">自定义</button>
              ${crmState.museMinScorePreset === "custom" ? `<input type="number" min="${KEY_TH()}" max="95" id="muse-custom-score" value="${esc(crmState.museCustomMinScore)}" style="width:68px;height:30px;padding:0 8px;border:1px solid #cbd5e1;border-radius:8px;font-size:12px" />` : ""}
            </div>
          </div>
        </div>

        <div class="crm-cfg-row" style="margin-top:10px">
          <div class="crm-cfg-group crm-cfg-span-12">
            <span class="crm-cfg-label">4. 产品关键词（多个词用逗号分隔）</span>
            <input class="crm-in" id="muse-keywords-in" value="${esc(productKeywords)}" placeholder="例如：hi-vis vest, hi-vis jacket" />
            <div style="display:flex;gap:4px;flex-wrap:wrap">
              ${PRODUCT_KEYWORD_PRESETS.map((k) => `<button type="button" class="crm-qchip ${keywordList.includes(k.value.toLowerCase()) ? "on" : ""}" style="padding:2px 8px;font-size:11px" data-keyword-preset="${esc(k.value)}">${esc(k.value)} / ${esc(k.label)}</button>`).join("")}
            </div>
          </div>

          </div>

        <div class="crm-cfg-row" style="margin-top:10px">
          <div class="crm-cfg-group crm-cfg-span-4">
            <span class="crm-cfg-label">5. 行业（不限，可选重点）</span>
            <input class="crm-in" id="muse-industry-in" value="${esc(industry || "不限行业")}" placeholder="不限行业；想重点找某几个行业可点下面标签（可多选）" />
            <div style="display:flex;gap:4px;flex-wrap:wrap">
              <button type="button" class="crm-qchip ${industries.length ? "" : "on"}" style="padding:2px 8px;font-size:11px" data-industry-all="1">不限行业</button>
              ${INDUSTRY_PRESETS.map((m) => `<button type="button" class="crm-qchip ${industries.includes(m) ? "on" : ""}" style="padding:2px 8px;font-size:11px" data-industry-preset="${esc(m)}">${esc(m)}</button>`).join("")}
            </div>
          </div>

          <div class="crm-cfg-group crm-cfg-span-4">
            <span class="crm-cfg-label">6. 客户类型（可多选）</span>
            <div style="display:flex;gap:4px;flex-wrap:wrap">
              <button type="button" class="crm-qchip ${customerTypes.length === CUSTOMER_TYPE_OPTIONS.length ? "on" : ""}" style="padding:2px 8px;font-size:11px" data-customer-type-all="1">全部</button>
              ${CUSTOMER_TYPE_OPTIONS.map((t) => `<button type="button" class="crm-qchip ${customerTypes.includes(t) ? "on" : ""}" style="padding:2px 8px;font-size:11px" data-customer-type="${esc(t)}">${esc(t)}</button>`).join("")}
            </div>
          </div>

          <div class="crm-cfg-group crm-cfg-span-4">
            <span class="crm-cfg-label">7. 发件邮箱（首封开发信从这个邮箱发）</span>
            <div style="display:flex;gap:4px;flex-wrap:wrap">
              ${senders.length
                ? senders.map((x) => `<button type="button" class="crm-qchip ${selectedSender && selectedSender.user_id === x.user_id ? "on" : ""}" style="padding:2px 8px;font-size:11px" data-sender-user="${esc(x.user_id)}">${esc(x.sender_email)}${x.is_default ? "（默认）" : ""}</button>`).join("")
                : `<span style="font-size:12px;color:#6b7280">${crmState.museSenders === null ? "正在加载已配置的发件邮箱..." : "未加载到发件邮箱，将使用公司默认邮箱 sales@mail.wildgeeseworkwear.com"}</span>`}
            </div>
          </div>
        </div>

        <div class="crm-flow-wrap">
          <div class="crm-flow-node highlight ${crmState.flowOpen[1] ? "open" : ""}" data-flow-step="1" title="点击展开/收起说明">
            <div class="crm-flow-step"><span>STEP 01</span><span>任务启动</span></div>
            <div class="crm-flow-title">锁定目标与双门槛</div>
            <div class="crm-flow-hint">${crmState.flowOpen[1] ? "点击收起 ▾" : "点击查看 ▸"}</div>
            <div class="crm-flow-desc">市场：<b>${esc(target)}</b> · 行业：<b>${esc(industryLabel)}</b><br/>产品词：<b>${esc(productKeywords)}</b><br/>客户类型：<b>${esc(customerTypes.join(" / "))}</b><br/>归属：<b>${esc(userName)}</b><br/>最多净新增 <b>${count} 家</b>（上限不是配额，宁缺毋滥、不凑数；达不到如实汇报缺口）且单条价值 <b>≥ ${minScore} 分</b></div>
            <div class="crm-flow-badges"><span class="crm-flow-badge">宁缺毋滥</span></div>
            <div class="crm-flow-arrow">→</div>
          </div>

          <div class="crm-flow-node ${crmState.flowOpen[2] ? "open" : ""}" data-flow-step="2" title="点击展开/收起说明">
            <div class="crm-flow-step"><span>STEP 02</span><span>多源融合</span></div>
            <div class="crm-flow-title">4 大途径并行掘金 + 海关必查</div>
            <div class="crm-flow-hint">${crmState.flowOpen[2] ? "点击收起 ▾" : "点击查看 ▸"}</div>
            <div class="crm-flow-desc">自动按权重配比轮询挖掘，任一途径不足自动补位，排除同行工厂与黄页。每家候选客户必须查海关/进口记录和客户规模（大/中/小），查不到记 0 并注明已查无记录还是该国不公开，不许跳过、不许编造。</div>
            <div class="crm-flow-badges">
              <span class="crm-flow-badge">Google</span>
              <span class="crm-flow-badge">展会 25%</span>
              <span class="crm-flow-badge">Maps 15%</span>
              <span class="crm-flow-badge">招标 15%</span>
              <span class="crm-flow-badge">海关必查</span>
              <span class="crm-flow-badge">规模分档</span>
            </div>
            <div class="crm-flow-arrow">→</div>
          </div>

          <div class="crm-flow-node ${crmState.flowOpen[3] ? "open" : ""}" data-flow-step="3" title="点击展开/收起说明">
            <div class="crm-flow-step"><span>STEP 03</span><span>深度提纯</span></div>
            <div class="crm-flow-title">官网补决策人</div>
            <div class="crm-flow-hint">${crmState.flowOpen[3] ? "点击收起 ▾" : "点击查看 ▸"}</div>
            <div class="crm-flow-desc">自动拦截仅含 info@/sales@ 的高潜力公司，通过官网 Impressum/Team/Contact 页与展会、协会名录补全采购/老板姓名、职级与直达邮箱（暂不走 LinkedIn）。</div>
            <div class="crm-flow-badges"><span class="crm-flow-badge">泛邮箱升直达</span><span class="crm-flow-badge">补职级+电话</span></div>
            <div class="crm-flow-arrow">→</div>
          </div>

          <div class="crm-flow-node ${crmState.flowOpen[4] ? "open" : ""}" data-flow-step="4" title="点击展开/收起说明">
            <div class="crm-flow-step"><span>STEP 04</span><span>质检防撞</span></div>
            <div class="crm-flow-title">实时打分 & 全局去重</div>
            <div class="crm-flow-hint">${crmState.flowOpen[4] ? "点击收起 ▾" : "点击查看 ▸"}</div>
            <div class="crm-flow-desc">云端接口实时按 100 分静态模型打分，低于 <b>${minScore} 分</b>自动剔除；全库按邮箱+主域名防撞单；未满 <b>${count} 家</b>上限先深挖达标候选，确实不够就如实汇报缺口，不降标准凑数。</div>
            <div class="crm-flow-badges"><span class="crm-flow-badge">低于 ${minScore} 分淘汰</span><span class="crm-flow-badge">全库防撞单</span></div>
            <div class="crm-flow-arrow">→</div>
          </div>

          <div class="crm-flow-node highlight ${crmState.flowOpen[5] ? "open" : ""}" data-flow-step="5" title="点击展开/收起说明">
            <div class="crm-flow-step"><span>STEP 05</span><span>自动入库</span></div>
            <div class="crm-flow-title">直推至「获客线索」</div>
            <div class="crm-flow-hint">${crmState.flowOpen[5] ? "点击收起 ▾" : "点击查看 ▸"}</div>
            <div class="crm-flow-desc">只写入关键线索库（价值分≥${KEY_TH()}，未达标直接丢弃不保留），打上来源途径与品类标签、匹配 8 语种开发信，并生成本次入库战报。</div>
            <div class="crm-flow-badges"><span class="crm-flow-badge">零手动导入</span><span class="crm-flow-badge">自动配语种</span></div>
          </div>
        </div>

      </div>

      <div class="crm-card">
        <h3>当前分库 · 获客途径分布</h3>
        ${chBarsHtml}
      </div>
    `;

    document.getElementById("muse-target-in").addEventListener("change", (e) => {
      const list = e.target.value.split(/[,，、;；]/).map((t) => t.trim()).filter(Boolean);
      crmState.museTarget = [...new Set(list)].join(", ") || "Germany";
      renderCrm();
    });
    container.querySelectorAll("[data-market-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const m = btn.dataset.marketPreset;
        const list = getMuseTargets();
        const next = list.includes(m) ? list.filter((x) => x !== m) : [...list, m];
        crmState.museTarget = next.length ? next.join(", ") : "Germany";
        renderCrm();
      });
    });
    container.querySelectorAll("[data-count-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const v = btn.dataset.countPreset;
        crmState.museCountPreset = v === "custom" ? "custom" : Number(v);
        renderCrm();
      });
    });
    const customCountEl = document.getElementById("muse-custom-count");
    if (customCountEl) {
      customCountEl.addEventListener("change", (e) => {
        crmState.museCustomCount = Math.max(5, Math.min(300, Number(e.target.value) || 20));
        renderCrm();
      });
    }
    container.querySelectorAll("[data-score-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const v = btn.dataset.scorePreset;
        crmState.museMinScorePreset = v === "custom" ? "custom" : Number(v);
        renderCrm();
      });
    });
    const customScoreEl = document.getElementById("muse-custom-score");
    if (customScoreEl) {
      customScoreEl.addEventListener("change", (e) => {
        crmState.museCustomMinScore = Math.max(KEY_TH(), Math.min(95, Number(e.target.value) || KEY_TH()));
        renderCrm();
      });
    }
    document.getElementById("muse-keywords-in").addEventListener("change", (e) => {
      crmState.museProductKeywords = e.target.value.trim() || DEFAULT_PRODUCT_KEYWORDS;
      renderCrm();
    });
    container.querySelectorAll("[data-keyword-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const kw = btn.dataset.keywordPreset;
        const list = getMuseProductKeywords().split(/[,，]/).map((k) => k.trim()).filter(Boolean);
        const idx = list.findIndex((k) => k.toLowerCase() === kw.toLowerCase());
        if (idx >= 0) list.splice(idx, 1); else list.push(kw);
        crmState.museProductKeywords = list.join(", ") || DEFAULT_PRODUCT_KEYWORDS;
        renderCrm();
      });
    });
    document.getElementById("muse-industry-in").addEventListener("change", (e) => {
      const v = e.target.value.trim();
      crmState.museIndustry = (v === "不限行业" || v === "不限" || v === "全部行业") ? "" : v;
      renderCrm();
    });
    container.querySelectorAll("[data-industry-all]").forEach((btn) => {
      btn.addEventListener("click", () => {
        crmState.museIndustry = "";
        renderCrm();
      });
    });
    container.querySelectorAll("[data-industry-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const m = btn.dataset.industryPreset;
        const list = getMuseIndustries();
        const next = list.includes(m) ? list.filter((x) => x !== m) : [...list, m];
        crmState.museIndustry = next.join(", ");
        renderCrm();
      });
    });
    container.querySelectorAll("[data-customer-type]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const t = btn.dataset.customerType;
        const list = getMuseCustomerTypes();
        const next = list.includes(t) ? list.filter((x) => x !== t) : [...list, t];
        crmState.museCustomerTypes = next.length ? next : [...CUSTOMER_TYPE_OPTIONS];
        renderCrm();
      });
    });
    container.querySelectorAll("[data-customer-type-all]").forEach((btn) => {
      btn.addEventListener("click", () => {
        crmState.museCustomerTypes = [...CUSTOMER_TYPE_OPTIONS];
        renderCrm();
      });
    });
    container.querySelectorAll("[data-flow-step]").forEach((card) => {
      card.addEventListener("click", () => {
        const step = card.dataset.flowStep;
        crmState.flowOpen[step] = !crmState.flowOpen[step];
        card.classList.toggle("open", Boolean(crmState.flowOpen[step]));
        const hint = card.querySelector(".crm-flow-hint");
        if (hint) hint.textContent = crmState.flowOpen[step] ? "点击收起 ▾" : "点击查看 ▸";
      });
    });
    container.querySelectorAll("[data-sender-user]").forEach((btn) => {
      btn.addEventListener("click", () => {
        crmState.museSenderUserId = btn.dataset.senderUser;
        renderCrm();
      });
    });
  }

  async function renderSettingsTab(container) {
    container.innerHTML = `<div class="crm-card"><p class="sub">正在加载公司发件邮箱设置...</p></div>`;
    try {
      const res = await apiJson("/api/admin/crm-settings");
      const st = res.settings || {};
      container.innerHTML = `
        <div class="crm-card" style="max-width:620px">
          <h3>公司发件邮箱（一次性配置，全员共用）</h3>
          <div style="display:grid;gap:14px" id="sender-accounts">
            ${(res.senderAccounts || []).map((a) => `
            <div style="border:1px solid #e5e7eb;border-radius:8px;padding:12px" data-sender-row="${esc(a.sender_email)}">
              <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px">
                <b style="font-size:13px">${esc(a.sender_email)}</b>
                <span style="font-size:12px;font-weight:600;color:${a.configured ? "#15803d" : "#dc2626"}">${a.configured ? "已配置，可直接发送" : "未配置"}</span>
              </div>
              ${a.configured ? `<div style="font-size:12px;color:#6b7280;margin-top:2px">上次配置：${esc((a.updated_at || "").slice(0, 16))}${a.updated_by ? " · " + esc(a.updated_by) : ""}</div>` : ""}
              <div class="crm-grid-2" style="margin-top:8px">
                <div>
                  <label style="font-size:12px;color:#6b7280;font-weight:600">对应 Gmail 账号</label>
                  <input class="crm-in" data-smtp-user value="${esc(a.smtp_user || "")}" placeholder="xxx@gmail.com" autocomplete="off" />
                </div>
                <div>
                  <label style="font-size:12px;color:#6b7280;font-weight:600">应用专用密码</label>
                  <input class="crm-in" data-smtp-pass type="password" placeholder="${a.configured ? "已配置，留空不改；填新密码则更新" : "填该 Gmail 账号的应用专用密码（16 位）"}" autocomplete="new-password" />
                </div>
              </div>
              <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:8px;flex-wrap:wrap">
                <input class="crm-in" data-test-to style="width:220px" placeholder="测试收件邮箱" value="info@wildgeeseworkwear.com" />
                <button type="button" class="crm-btn" data-test-send ${a.configured ? "" : "disabled"}>发测试邮件</button>
                <button type="button" class="crm-btn primary" data-save-cred>保存此邮箱配置</button>
              </div>
            </div>`).join("")}
          </div>
          <div style="border-top:1px solid #e5e7eb;margin-top:14px;padding-top:12px">
            <h4 style="margin:0 0 4px;font-size:13px">开发信签名（落款）</h4>
            <div style="display:grid;gap:12px">
              <div>
                <label style="font-size:12px;color:#6b7280;font-weight:600">落款署名（发给客户看的英文/品牌名）</label>
                <input class="crm-in" id="set-name" value="${esc(st.sender_name || "Wild Geese Workwear")}" placeholder="例如：WILD GEESE Workwear" />
              </div>
              <div class="crm-grid-2">
                <div>
                  <label style="font-size:12px;color:#6b7280;font-weight:600">WhatsApp</label>
                  <input class="crm-in" id="set-wa" value="${esc(st.whatsapp || "+86 185 5270 9488")}" placeholder="+86 185 5270 9488" />
                </div>
                <div>
                  <label style="font-size:12px;color:#6b7280;font-weight:600">联系电话（可选）</label>
                  <input class="crm-in" id="set-phone" value="${esc(st.phone || "+86 15050511528")}" placeholder="+86 15050511528" />
                </div>
              </div>
              <div style="display:flex;justify-content:flex-end;margin-top:4px">
                <button type="button" class="crm-btn primary" id="set-save-btn">保存签名</button>
              </div>
            </div>
          </div>
        </div>
        <div class="crm-card" style="max-width:620px;margin-top:14px">
          <h3>开发信模板</h3>
          <p style="font-size:13px;color:#4b5563;line-height:1.7;margin:4px 0 10px">系统会按每个客户自动生成开发信，你不用自己写。下面就是模板的长相：想改措辞就直接改文字；带 { } 的地方不用动，发送时会自动换成那个客户的信息。</p>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px">
            ${["① 选场景和语言","② 看模板，{ } 处自动替换","③ 选一个客户预览效果"].map((t) => `<span style="font-size:12px;font-weight:600;background:#fff7ed;border:1px solid #fed7aa;color:#9a3412;border-radius:999px;padding:5px 10px">${t}</span>`).join("")}
          </div>
          <div id="tpl-warn" style="display:none;background:#fef2f2;border:1px solid #fecaca;color:#b91c1c;border-radius:8px;padding:10px 12px;font-size:13px;line-height:1.6;margin-bottom:12px"></div>
          <div style="display:flex;gap:12px;flex-wrap:wrap;align-items:end;margin-bottom:10px">
            <label style="font-size:12px;color:#6b7280;font-weight:600">发送场景<br><select class="crm-in" id="tpl-stage" style="width:auto;margin-top:4px"><option value="intro">首封破冰（第一次联系）</option><option value="followup">跟进（没回复时再联系）</option><option value="sample">样品推进（聊样品时）</option></select></label>
            <label style="font-size:12px;color:#6b7280;font-weight:600">语言<br><select class="crm-in" id="tpl-lang" style="width:auto;margin-top:4px">${Object.entries(LANG_LABEL).map(([k,v]) => `<option value="${k}">${v}</option>`).join("")}</select></label>
            <span id="tpl-state" style="font-size:12px;font-weight:600;color:#15803d;padding-bottom:8px"></span>
          </div>
          <label style="font-size:12px;color:#6b7280;font-weight:600">邮件主题</label>
          <input class="crm-in" id="tpl-subject" style="margin:4px 0 10px" />
          <label style="font-size:12px;color:#6b7280;font-weight:600">邮件正文（直接改文字即可，{ } 里是自动填入的客户信息）</label>
          <textarea class="crm-ta" id="tpl-body" rows="14" style="margin-top:4px;line-height:1.7"></textarea>
          <div style="font-size:12px;color:#6b7280;margin:10px 0 6px">想在信里自动带上客户信息？点下面的标签，就会插入到光标处：</div>
          <div style="display:flex;gap:6px;flex-wrap:wrap" id="tpl-placeholders">
            ${[["{first_name}","联系人名字"],["{short_product}","产品简称（主题用）"],["{opening_line}","称呼+温暖问候（如 Hi Sam — hope...）"],["{observation}","个性化一句（客户公司+产品线）"],["{quote_cta}","结尾报价句（4种说法自动轮换）"],["{company}","客户公司名"],["{products}","客户经营的产品"],["{sender_name}","你的名字（署名）"]].map(([ph,label]) => `<button type="button" class="crm-btn" data-tpl-ph="${ph}" style="font-size:12px;padding:4px 8px">${label} ${ph}</button>`).join("")}
          </div>
          <details style="margin-top:8px">
            <summary style="font-size:12px;color:#6b7280;cursor:pointer">更多可用信息（一般用不到，点开看）</summary>
            <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px">
              ${[["{contact}","联系人姓名"],["{contact_title}","联系人职位"],["{country}","客户国家"],["{customer_type}","客户类型（分销商/品牌商/租赁服务商等）"],["{website}","客户官网域名"],["{signature}","完整落款（名字+官网+WhatsApp）"]].map(([ph,label]) => `<button type="button" class="crm-btn" data-tpl-ph="${ph}" style="font-size:12px;padding:4px 8px">${label} ${ph}</button>`).join("")}
            </div>
          </details>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:14px">
            <select class="crm-in" id="tpl-preview-lead" style="width:auto;max-width:260px"><option value="">选一家真实客户预览…</option></select>
            <button type="button" class="crm-btn" id="tpl-preview-btn">预览效果</button>
            <span style="flex:1"></span>
            <button type="button" class="crm-btn" id="tpl-reset-btn">恢复默认模板</button>
            <button type="button" class="crm-btn primary" id="tpl-save-btn">保存模板</button>
          </div>
          <div id="tpl-preview" style="display:none;margin-top:12px;background:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;padding:12px">
            <div style="font-size:12px;color:#6b7280;margin-bottom:6px" id="tpl-preview-meta"></div>
            <div style="font-weight:600;margin-bottom:8px" id="tpl-preview-subject"></div>
            <div style="white-space:pre-wrap;font-size:13px;line-height:1.7" id="tpl-preview-body"></div>
          </div>
          ${(crmState.templateStats || []).length ? `<div style="margin-top:14px;font-size:12px;color:#4b5563">发送效果（自动统计）：${crmState.templateStats.map((t) => `${esc({intro:"首封",followup:"跟进",sample:"样品"}[t.stage] || t.stage)}已发 ${t.sent} 封，收到回复 ${t.replied_leads} 家（回复率 ${t.replyRate}%）`).join("；")}</div>` : ""}
        </div>
      `;
      const templates = st.templates || {};
      let defaultTemplates = {};
      const tplKey = () => document.getElementById("tpl-stage").value + "_" + document.getElementById("tpl-lang").value;
      // 防呆：正文几乎全是 { } 占位符拼接、没有正常句子时判定为填错
      const tplLooksBroken = (body) => {
        const text = String(body || "");
        const phCount = (text.match(/\{[a-z_]+\}/gi) || []).length;
        const plain = text.replace(/\{[a-z_]+\}/gi, "").replace(/\s+/g, "");
        return phCount >= 4 && plain.length < 60;
      };
      const fillTpl = () => {
        const custom = templates[tplKey()];
        const def = defaultTemplates[tplKey()] || { subject: "", body: "" };
        const shown = custom && (custom.subject || custom.body) ? custom : def;
        document.getElementById("tpl-subject").value = shown.subject || "";
        document.getElementById("tpl-body").value = shown.body || "";
        const stateEl = document.getElementById("tpl-state");
        const isCustom = Boolean(custom && (custom.subject || custom.body));
        stateEl.textContent = isCustom ? "当前：你改过的模板" : "当前：系统默认模板（不用改也能直接发）";
        stateEl.style.color = isCustom ? "#b45309" : "#15803d";
        const warn = document.getElementById("tpl-warn");
        if (isCustom && tplLooksBroken(custom.body)) {
          warn.style.display = "block";
          warn.innerHTML = "⚠️ 检测到当前保存的模板可能填写有误：正文里几乎全是 { } 占位符、没有正常句子，这样发出去客户看到的会是乱码拼接。建议点下方「恢复默认模板」，系统会自动生成完整的信。";
        } else {
          warn.style.display = "none";
          warn.innerHTML = "";
        }
        document.getElementById("tpl-preview").style.display = "none";
      };
      document.getElementById("tpl-stage").addEventListener("change", fillTpl);
      document.getElementById("tpl-lang").addEventListener("change", fillTpl);
      // 默认模板全文由后端返回（与实际发送文案同一份），打开页面直接显示，不用猜
      (async () => {
        try {
          const res = await apiJson("/api/admin/leads-outreach?default_templates=1");
          defaultTemplates = res.defaultTemplates || {};
        } catch {}
        fillTpl();
      })();
      fillTpl();
      // 占位符点选插入（插入到上次聚焦的主题/正文框光标处）
      let tplFocusEl = document.getElementById("tpl-body");
      ["tpl-subject", "tpl-body"].forEach((id) => {
        document.getElementById(id).addEventListener("focus", (e) => { tplFocusEl = e.target; });
      });
      container.querySelectorAll("[data-tpl-ph]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const el = tplFocusEl || document.getElementById("tpl-body");
          const ph = btn.dataset.tplPh;
          const start = el.selectionStart == null ? el.value.length : el.selectionStart;
          const end = el.selectionEnd == null ? el.value.length : el.selectionEnd;
          el.value = el.value.slice(0, start) + ph + el.value.slice(end);
          el.focus();
          el.setSelectionRange(start + ph.length, start + ph.length);
        });
      });
      const saveTemplates = async () => {
        await apiJson("/api/admin/crm-settings", { method: "PUT", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ templates }) });
      };
      document.getElementById("tpl-reset-btn").addEventListener("click", async () => {
        if (!(await crmConfirm("恢复默认模板？当前场景+语言下你改过的模板会被清掉，之后发送用系统默认模板。"))) return;
        delete templates[tplKey()];
        try {
          await saveTemplates();
          fillTpl();
          toast("已恢复默认模板");
        } catch (e) { toast("恢复失败：" + e.message, true); }
      });
      // 真实客户预览：用当前编辑中的模板（未保存也可）对选中的线索生成一封看效果，不发送、不记台账
      (async () => {
        try {
          const res = await apiJson("/api/admin/leads?limit=50");
          const sel = document.getElementById("tpl-preview-lead");
          (res.items || []).forEach((it) => {
            const opt = document.createElement("option");
            opt.value = it.id;
            opt.textContent = `${it.company || ""}（${it.country || ""}）`;
            sel.appendChild(opt);
          });
          if (sel.options.length > 1) sel.selectedIndex = 1;
        } catch {}
      })();
      document.getElementById("tpl-preview-btn").addEventListener("click", async () => {
        const sel = document.getElementById("tpl-preview-lead");
        const leadId = Number(sel.value);
        if (!leadId) { toast("先选一家客户再预览", true); return; }
        const leadName = (sel.options[sel.selectedIndex] || {}).textContent || "这家客户";
        try {
          const res = await apiJson("/api/admin/leads-outreach", {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "draft", leadId,
              language: document.getElementById("tpl-lang").value,
              stage: document.getElementById("tpl-stage").value,
              templateOverride: {
                subject: document.getElementById("tpl-subject").value.trim(),
                body: document.getElementById("tpl-body").value.trim()
              }
            })
          });
          const box = document.getElementById("tpl-preview");
          box.style.display = "block";
          document.getElementById("tpl-preview-meta").textContent = `预览：以 ${leadName} 为例，实际发送给这家客户时就是这样（只是预览，不会真的发送）：`;
          document.getElementById("tpl-preview-subject").textContent = res.draft.subject || "";
          document.getElementById("tpl-preview-body").textContent = res.draft.body || "";
        } catch (e) { toast("预览失败：" + e.message, true); }
      });
      document.getElementById("tpl-save-btn").addEventListener("click", async () => {
        const subject = document.getElementById("tpl-subject").value.trim();
        const tplBody = document.getElementById("tpl-body").value.trim();
        const def = defaultTemplates[tplKey()] || {};
        // 没改动默认模板就不存自定义，发送继续走后端默认（以后文案升级自动跟上）
        if (!subject && !tplBody || (subject === (def.subject || "").trim() && tplBody === (def.body || "").trim())) {
          delete templates[tplKey()];
          try { await saveTemplates(); fillTpl(); toast("当前是系统默认模板，无需保存"); }
          catch (e) { toast("保存失败：" + e.message, true); }
          return;
        }
        if (tplLooksBroken(tplBody)) {
          const ok = await crmConfirm("这个模板看起来不完整：正文里几乎全是 { } 占位符、没有正常句子，发出去客户看到的会是乱码拼接。确定要这样保存吗？（建议取消，改文字或点「恢复默认模板」）");
          if (!ok) return;
        }
        templates[tplKey()] = { subject, body: tplBody };
        try {
          await saveTemplates();
          fillTpl();
          toast("模板已保存，之后发送就用这个模板");
        } catch (e) { toast("保存失败：" + e.message, true); }
      });
      document.getElementById("set-save-btn").addEventListener("click", async () => {
        try {
          await apiJson("/api/admin/crm-settings", {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              sender_name: document.getElementById("set-name").value.trim(),
              whatsapp: document.getElementById("set-wa").value.trim(),
              phone: document.getElementById("set-phone").value.trim()
            })
          });
          toast("开发信签名已保存");
        } catch (e) {
          toast("保存失败：" + e.message, true);
        }
      });
      container.querySelectorAll("[data-sender-row]").forEach((row) => {
        const senderEmail = row.dataset.senderRow;
        row.querySelector("[data-save-cred]").addEventListener("click", async () => {
          const pass = row.querySelector("[data-smtp-pass]").value.trim();
          if (!pass) { toast("先填应用专用密码再保存（已配置的留空表示不改）", true); return; }
          const passClean = pass.replace(/[^a-zA-Z0-9]/g, "");
          if (passClean.length !== 16) { toast(`应用专用密码应为 16 位，你填的去掉空格后是 ${passClean.length} 位，请重新完整复制再保存`, true); return; }
          try {
            await apiJson("/api/admin/crm-settings", {
              method: "PUT", headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ senderCredential: {
                sender_email: senderEmail,
                smtp_user: row.querySelector("[data-smtp-user]").value.trim(),
                password: pass
              } })
            });
            row.querySelector("[data-smtp-pass]").value = "";
            toast(`${senderEmail} 已配置好，员工登录后台即可直接发送`);
            renderSettingsTab(container);
          } catch (e) { toast("保存失败：" + e.message, true); }
        });
        const testBtn = row.querySelector("[data-test-send]");
        if (testBtn) testBtn.addEventListener("click", async () => {
          const to = row.querySelector("[data-test-to]").value.trim();
          if (!to) { toast("先填测试收件邮箱", true); return; }
          testBtn.disabled = true; testBtn.textContent = "发送中…";
          try {
            await apiJson("/api/admin/crm-settings", {
              method: "POST", headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ action: "test_send", sender_email: senderEmail, to })
            });
            toast(`测试邮件已从 ${senderEmail} 发到 ${to}，去收件箱确认一下`);
          } catch (e) { toast("测试发送失败：" + e.message, true); }
          testBtn.disabled = false; testBtn.textContent = "发测试邮件";
        });
      });
    } catch (e) {
      container.innerHTML = `<div class="crm-card"><p class="sub" style="color:#dc2626">加载失败：${esc(e.message)}</p></div>`;
    }
  }

  function openLeadModal(lead) {
    const modalRoot = document.getElementById("crm-modal-root");
    const isEdit = Boolean(lead);
    const d = lead || {
      company: "", contact: "", contact_title: "", email: "", phone: "", whatsapp: "",
      website: "", country: "", language: "en", business_type: "", product_tags: "",
      muse_channel: "manual", owner: crmState.currentUser.name, status: "new", next_follow_at: "", notes: ""
    };

    modalRoot.innerHTML = `
      <div class="crm-modal-bg" id="crm-modal-bg">
        <div class="crm-modal" style="max-width:860px">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px">
            <h3 style="margin:0">${isEdit ? "编辑线索" : "新增线索"}${d.completeness ? ` <span style="font-size:12px;color:#b45309">信息完整度 ${d.completeness.percent}%${d.completeness.missing.length ? " · 缺 " + esc(d.completeness.missing.join("、")) : " · 已齐全"}</span>` : ""}</h3>
            <button type="button" class="crm-btn" id="crm-modal-close">关闭</button>
          </div>
          <div class="crm-grid-2" style="gap:10px">
            <div><label style="font-size:12px;color:#6b7280">公司名称 *</label><input class="crm-in" id="f-company" value="${esc(d.company)}" /></div>
            <div><label style="font-size:12px;color:#6b7280">联系人姓名</label><input class="crm-in" id="f-contact" value="${esc(d.contact)}" /></div>
            <div><label style="font-size:12px;color:#6b7280">联系人职位</label><input class="crm-in" id="f-title" value="${esc(d.contact_title)}" placeholder="Purchasing Manager / Managing Director" /></div>
            <div><label style="font-size:12px;color:#6b7280">邮箱</label><input class="crm-in" id="f-email" value="${esc(d.email)}" /></div>
            <div><label style="font-size:12px;color:#6b7280">电话</label><input class="crm-in" id="f-phone" value="${esc(d.phone)}" placeholder="+49 ..." /></div>
            <div><label style="font-size:12px;color:#6b7280">WhatsApp</label><input class="crm-in" id="f-wa" value="${esc(d.whatsapp)}" placeholder="+49 ..." /></div>
            <div><label style="font-size:12px;color:#6b7280">官网</label><input class="crm-in" id="f-website" value="${esc(d.website)}" /></div>
            <div><label style="font-size:12px;color:#6b7280">国家</label><input class="crm-in" id="f-country" value="${esc(d.country)}" placeholder="Germany / Philippines / Qatar" /></div>
            <div><label style="font-size:12px;color:#6b7280">开发信语言</label>
              <select class="crm-in" id="f-lang">
                ${Object.entries(LANG_LABEL).map(([k, v]) => `<option value="${k}" ${d.language === k ? "selected" : ""}>${v}</option>`).join("")}
              </select>
            </div>
            <div><label style="font-size:12px;color:#6b7280">获客途径</label>
              <select class="crm-in" id="f-channel">
                ${Object.entries(CHANNEL_LABEL).map(([k, v]) => `<option value="${k}" ${(d.muse_channel || "manual") === k ? "selected" : ""}>${v}</option>`).join("")}
              </select>
            </div>
            <div><label style="font-size:12px;color:#6b7280">业务类型</label><input class="crm-in" id="f-btype" value="${esc(d.business_type)}" placeholder="PPE Distributor / Private Label" /></div>
            <div><label style="font-size:12px;color:#6b7280">匹配品类标签（逗号分隔）</label><input class="crm-in" id="f-tags" value="${esc(d.product_tags)}" placeholder="反光服,防水雨衣,OEM贴牌" /></div>
            <div><label style="font-size:12px;color:#6b7280">负责人</label>
              <select class="crm-in" id="f-owner">
                ${crmState.users.map((u) => `<option value="${esc(u.name)}" ${(d.owner || crmState.currentUser.name) === u.name ? "selected" : ""}>${esc(u.name)}</option>`).join("")}
              </select>
            </div>
            <div><label style="font-size:12px;color:#6b7280">客户质量等级</label>
              <select class="crm-in" id="f-grade">
                <option value="" ${!d.quality_manual ? "selected" : ""}>自动评分（当前 ${esc(d.quality_grade || "B")} 级）</option>
                <option value="S" ${d.quality_manual === "S" ? "selected" : ""}>手动设为 S 级核心热客</option>
                <option value="A" ${d.quality_manual === "A" ? "selected" : ""}>手动设为 A 级优质</option>
                <option value="B" ${d.quality_manual === "B" ? "selected" : ""}>手动设为 B 级潜力</option>
                <option value="C" ${d.quality_manual === "C" ? "selected" : ""}>手动设为 C 级低优先</option>
              </select>
            </div>
            <div><label style="font-size:12px;color:#6b7280">跟进状态</label>
              <select class="crm-in" id="f-status">
                ${Object.entries(STATUS_LABEL).map(([k, v]) => `<option value="${k}" ${d.status === k ? "selected" : ""}>${v.text}</option>`).join("")}
              </select>
            </div>
            <div><label style="font-size:12px;color:#6b7280">下次跟进日期</label><input class="crm-in" id="f-follow" type="date" value="${esc(d.next_follow_at)}" /></div>
            <input id="f-amount" type="hidden" value="${esc(d.estimated_amount || "")}" />
            <div><label style="font-size:12px;color:#6b7280">币种</label><select class="crm-in" id="f-currency">${["USD","EUR","GBP","CNY"].map((c) => `<option value="${c}" ${(d.currency || "USD") === c ? "selected" : ""}>${c}</option>`).join("")}</select></div>
            <div><label style="font-size:12px;color:#6b7280">下一步动作</label><input class="crm-in" id="f-next-action" value="${esc(d.next_action || "")}" placeholder="如：发样品 / 等客户确认规格" /></div>
            <div><label style="font-size:12px;color:#6b7280">丢单/搁置原因</label><input class="crm-in" id="f-lost-reason" value="${esc(d.lost_reason || "")}" placeholder="如：价格高 / 已有供应商 / 暂时无需求" /></div>
            <div><label style="font-size:12px;color:#6b7280">客户规模（大=250人+/€5000万+/海关高频，中=50–250，小=&lt;50）</label>
              <select class="crm-in" id="f-size">${Object.entries(SIZE_LABEL).map(([k, v]) => `<option value="${k}" ${(d.company_size || "unknown") === k ? "selected" : ""}>${v}</option>`).join("")}</select></div>
            <div><label style="font-size:12px;color:#6b7280">员工数区间</label><input class="crm-in" id="f-employee-range" value="${esc(d.employee_range || "")}" placeholder="如 250+ / 50-250 / 10-49" /></div>
            <div><label style="font-size:12px;color:#6b7280">规模判断依据</label><input class="crm-in" id="f-size-basis" value="${esc(d.size_basis || "")}" placeholder="如：官网About称员工300人" /></div>
            <div><label style="font-size:12px;color:#6b7280">海关核查状态</label>
              <select class="crm-in" id="f-customs-status">${Object.entries(CUSTOMS_LABEL).map(([k, v]) => `<option value="${k}" ${(d.customs_status || "unchecked") === k ? "selected" : ""}>${v}</option>`).join("")}</select></div>
            <div><label style="font-size:12px;color:#6b7280">海关近12月进口次数（未查留空，查无填0）</label><input class="crm-in" id="f-customs-count" type="number" min="0" step="1" value="${Number(d.customs_import_count_12m) >= 0 ? esc(d.customs_import_count_12m) : ""}" placeholder="如 12" /></div>
            <div><label style="font-size:12px;color:#6b7280">最近进口时间</label><input class="crm-in" id="f-customs-last" value="${esc(d.customs_last_import_at || "")}" placeholder="2026-11 或 2026-11-20" /></div>
            <div><label style="font-size:12px;color:#6b7280">海关数据来源</label><input class="crm-in" id="f-customs-source" value="${esc(d.customs_source || "")}" placeholder="如 ImportYeti / 英国官方进口商名单" /></div>
            <div><label style="font-size:12px;color:#6b7280">所属库${d.lead_library === "sent" ? "（已发信自动归库，不可手动改；回复后回关键库）" : "（已发信后自动转已发信库）"}</label>
              <select class="crm-in" id="f-library" ${d.lead_library === "sent" ? "disabled" : ""}>${Object.entries(LIBRARY_LABEL).filter(([k]) => k !== "sent" || d.lead_library === "sent").map(([k, v]) => `<option value="${k}" ${(d.lead_library || (crmState.tab === "key" ? "key" : "scraped")) === k ? "selected" : ""}>${v}</option>`).join("")}</select></div>
            <div><label style="font-size:12px;color:#6b7280">渠道判定（同行制造商评分封顶、不进关键库）</label>
              <select class="crm-in" id="f-verdict">${Object.entries(VERDICT_LABEL).map(([k, v]) => `<option value="${k}" ${(d.channel_verdict || "unknown") === k ? "selected" : ""}>${v}</option>`).join("")}</select></div>
            <div><label style="font-size:12px;color:#6b7280">判定把握程度</label>
              <select class="crm-in" id="f-verdict-confidence"><option value="" ${!d.channel_confidence ? "selected" : ""}>未填</option>${Object.entries(CONFIDENCE_LABEL).map(([k, v]) => `<option value="${k}" ${d.channel_confidence === k ? "selected" : ""}>${v}</option>`).join("")}</select></div>
            <div><label style="font-size:12px;color:#6b7280">渠道判定依据</label><input class="crm-in" id="f-verdict-basis" value="${esc(d.channel_basis || "")}" placeholder="官网批发/经销表述、多品牌、分销网络、无工厂等证据" /></div>
          </div>
          <div style="margin-top:14px;background:#fff7ed;border:1px solid #fdba74;border-radius:10px;padding:12px">
            <div style="font-size:13px;font-weight:700;color:#7c2d12;margin-bottom:8px">关键线索信息（越具体越好：法人、关键负责人、上下游、海关明细）</div>
            <div class="crm-grid-2" style="gap:10px">
              <div><label style="font-size:12px;color:#6b7280">法人 / 董事总经理（Geschäftsführer 等）</label><input class="crm-in" id="f-legal-rep" value="${esc(d.legal_representative || "")}" placeholder="如 Max Mustermann（Geschäftsführer）" /></div>
              <div><label style="font-size:12px;color:#6b7280">关键负责人姓名（采购/决策）</label><input class="crm-in" id="f-key-name" value="${esc(d.key_person_name || "")}" placeholder="采购经理 / 老板姓名" /></div>
              <div><label style="font-size:12px;color:#6b7280">关键负责人职位</label><input class="crm-in" id="f-key-title" value="${esc(d.key_person_title || "")}" placeholder="Einkaufsleiter / Purchasing Manager" /></div>
              <div><label style="font-size:12px;color:#6b7280">关键负责人核查状态</label>
                <select class="crm-in" id="f-key-status">${Object.entries(KEY_PERSON_LABEL).map(([k, v]) => `<option value="${k}" ${(d.key_person_status || "unchecked") === k ? "selected" : ""}>${v}</option>`).join("")}</select></div>
              <div><label style="font-size:12px;color:#6b7280">关键负责人直联邮箱（公开可得）</label><input class="crm-in" id="f-key-email" value="${esc(d.key_person_email || "")}" /></div>
              <div><label style="font-size:12px;color:#6b7280">关键负责人直联电话</label><input class="crm-in" id="f-key-phone" value="${esc(d.key_person_phone || "")}" /></div>
              <div><label style="font-size:12px;color:#6b7280">关键负责人信息来源链接</label><input class="crm-in" id="f-key-source" value="${esc(d.key_person_source || "")}" placeholder="企业登记/年报/官网团队页/展会名录链接" /></div>
              <div><label style="font-size:12px;color:#6b7280">关键负责人备注（未找到写查过哪些来源/原因）</label><input class="crm-in" id="f-key-note" value="${esc(d.key_person_note || "")}" /></div>
              <div><label style="font-size:12px;color:#6b7280">海关主要来源国</label><input class="crm-in" id="f-customs-origins" value="${esc(d.customs_origin_countries || "")}" placeholder="如 China / Vietnam" /></div>
              <div><label style="font-size:12px;color:#6b7280">海关主要供应商</label><input class="crm-in" id="f-customs-suppliers" value="${esc(d.customs_main_suppliers || "")}" /></div>
              <div><label style="font-size:12px;color:#6b7280">海关货量/金额</label><input class="crm-in" id="f-customs-volume" value="${esc(d.customs_volume || "")}" placeholder="如 近12月 24 柜 / 约 €120万" /></div>
              <div><label style="font-size:12px;color:#6b7280">海关记录明细</label><input class="crm-in" id="f-customs-detail" value="${esc(d.customs_detail || "")}" placeholder="频次、品类、港口等明细；不公开写明原因" /></div>
            </div>
            <div style="margin-top:10px"><label style="font-size:12px;color:#6b7280">上游供应商 / 合作方</label><textarea class="crm-ta" id="f-upstream" rows="2" placeholder="他的供应商、代工厂、上游合作方（查不到注明查过哪些来源）">${esc(d.upstream_partners || "")}</textarea></div>
            <div style="margin-top:10px"><label style="font-size:12px;color:#6b7280">下游客户 / 分销渠道</label><textarea class="crm-ta" id="f-downstream" rows="2" placeholder="他的客户、分销商、零售渠道、终端行业">${esc(d.downstream_customers || "")}</textarea></div>
            <div style="margin-top:12px;font-size:13px;font-weight:700;color:#7c2d12">突破记录信息（只记录不算分，改完保存自动重算突破记录${d.breakthrough_score != null ? "，当前 " + d.breakthrough_score + " 分" : ""}）</div>
            <div class="crm-grid-2" style="gap:10px;margin-top:8px">
              <div><label style="font-size:12px;color:#6b7280">是否有自有工厂（有工厂不封顶；外包不明不扣分，纯自产才低分）</label>
                <select class="crm-in" id="f-own-factory"><option value="unknown" ${(d.has_own_factory || "unknown") === "unknown" ? "selected" : ""}>未知（待核实）</option><option value="yes" ${d.has_own_factory === "yes" ? "selected" : ""}>有自有工厂</option><option value="no" ${d.has_own_factory === "no" ? "selected" : ""}>无自有工厂（靠外采）</option></select></div>
              <div><label style="font-size:12px;color:#6b7280">是否从中国进口 / 有中国供应商</label>
                <select class="crm-in" id="f-imports-china"><option value="unknown" ${(d.imports_from_china || "unknown") === "unknown" ? "selected" : ""}>未知（待核实）</option><option value="yes" ${d.imports_from_china === "yes" ? "selected" : ""}>是（接受中国供应链）</option><option value="no" ${d.imports_from_china === "no" ? "selected" : ""}>否（只买本地/欧洲货）</option></select></div>
            </div>
            <div style="margin-top:10px"><label style="font-size:12px;color:#6b7280">现成痛点（起订量卡住/小批量补单难/交期问题/品类缺口，有证据才写；核查过没有就填「未发现」）</label><textarea class="crm-ta" id="f-pain-points" rows="2" placeholder="如：现供应商 MOQ 500 件，小批量补单困难；卖反光服但缺阻燃服品类">${esc(d.pain_points || "")}</textarea></div>
            <div style="margin-top:10px"><label style="font-size:12px;color:#6b7280">突破依据备注（体量/痛点/进口/工厂的证据来源）</label><textarea class="crm-ta" id="f-breakthrough-notes" rows="2" placeholder="如：海关来源国含 China；官网称无工厂、全部外采贴牌">${esc(d.breakthrough_notes || "")}</textarea></div>
          </div>
          <div style="margin-top:10px"><label style="font-size:12px;color:#6b7280">备注</label><textarea class="crm-ta" id="f-notes" rows="3">${esc(d.notes)}</textarea></div>
          <div style="margin-top:14px;display:flex;justify-content:flex-end;gap:8px">
            <button type="button" class="crm-btn" id="crm-modal-cancel">取消</button>
            <button type="button" class="crm-btn primary" id="crm-modal-save">保存</button>
          </div>
        </div>
      </div>
    `;

    const close = () => { modalRoot.innerHTML = ""; };
    document.getElementById("crm-modal-close").onclick = close;
    document.getElementById("crm-modal-cancel").onclick = close;
    document.getElementById("crm-modal-save").onclick = async () => {
      const payload = {
        ...(isEdit ? { id: lead.id } : { source: "manual" }),
        company: document.getElementById("f-company").value.trim(),
        contact: document.getElementById("f-contact").value.trim(),
        contact_title: document.getElementById("f-title").value.trim(),
        email: document.getElementById("f-email").value.trim(),
        phone: document.getElementById("f-phone").value.trim(),
        whatsapp: document.getElementById("f-wa").value.trim(),
        website: document.getElementById("f-website").value.trim(),
        country: document.getElementById("f-country").value.trim(),
        language: document.getElementById("f-lang").value,
        muse_channel: document.getElementById("f-channel").value,
        business_type: document.getElementById("f-btype").value.trim(),
        product_tags: document.getElementById("f-tags").value.trim(),
        owner: document.getElementById("f-owner").value,
        quality_grade: document.getElementById("f-grade").value,
        status: document.getElementById("f-status").value,
        next_follow_at: document.getElementById("f-follow").value,
        notes: document.getElementById("f-notes").value.trim(),
        estimated_amount: Number(document.getElementById("f-amount").value) || 0,
        currency: document.getElementById("f-currency").value,
        next_action: document.getElementById("f-next-action").value.trim(),
        lost_reason: document.getElementById("f-lost-reason").value.trim(),
        company_size: document.getElementById("f-size").value,
        employee_range: document.getElementById("f-employee-range").value.trim(),
        size_basis: document.getElementById("f-size-basis").value.trim(),
        customs_status: document.getElementById("f-customs-status").value,
        customs_import_count_12m: document.getElementById("f-customs-count").value === "" ? -1 : Number(document.getElementById("f-customs-count").value),
        customs_last_import_at: document.getElementById("f-customs-last").value.trim(),
        customs_source: document.getElementById("f-customs-source").value.trim(),
        lead_library: document.getElementById("f-library").value,
        channel_verdict: document.getElementById("f-verdict").value,
        channel_confidence: document.getElementById("f-verdict-confidence").value,
        channel_basis: document.getElementById("f-verdict-basis").value.trim(),
        legal_representative: document.getElementById("f-legal-rep").value.trim(),
        key_person_name: document.getElementById("f-key-name").value.trim(),
        key_person_title: document.getElementById("f-key-title").value.trim(),
        key_person_status: document.getElementById("f-key-status").value,
        key_person_email: document.getElementById("f-key-email").value.trim(),
        key_person_phone: document.getElementById("f-key-phone").value.trim(),
        key_person_source: document.getElementById("f-key-source").value.trim(),
        key_person_note: document.getElementById("f-key-note").value.trim(),
        customs_origin_countries: document.getElementById("f-customs-origins").value.trim(),
        customs_main_suppliers: document.getElementById("f-customs-suppliers").value.trim(),
        customs_volume: document.getElementById("f-customs-volume").value.trim(),
        customs_detail: document.getElementById("f-customs-detail").value.trim(),
        upstream_partners: document.getElementById("f-upstream").value.trim(),
        downstream_customers: document.getElementById("f-downstream").value.trim(),
        has_own_factory: document.getElementById("f-own-factory").value,
        imports_from_china: document.getElementById("f-imports-china").value,
        pain_points: document.getElementById("f-pain-points").value.trim(),
        breakthrough_notes: document.getElementById("f-breakthrough-notes").value.trim()
      };
      if (!payload.company) return toast("请填写公司名称", true);
      try {
        const saveRes = await apiJson("/api/admin/leads", {
          method: isEdit ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        });
        if (!isEdit && !saveRes.inserted) {
          return toast(saveRes.filteredCompetitor ? "未保存：判定为同行制造商，不入库" : saveRes.filteredBelowKey ? `未保存：价值分未达 ${KEY_TH()} 分，只入关键库规则下直接丢弃（已回复/高意向/询盘客户除外）` : "未保存：与已有线索重复", true);
        }
        toast(isEdit ? "线索已更新" : "线索已新增到关键线索库");
        close();
        loadLeads();
      } catch (e) {
        toast("保存失败：" + e.message, true);
      }
    };
  }

  function parseCsvText(text) {
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length < 2) return [];
    const splitRow = (line) => {
      const cols = [];
      let cur = "", inQ = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') {
          if (inQ && line[i + 1] === '"') { cur += '"'; i++; }
          else inQ = !inQ;
        } else if (ch === "," && !inQ) {
          cols.push(cur.trim()); cur = "";
        } else cur += ch;
      }
      cols.push(cur.trim());
      return cols;
    };
    const headers = splitRow(lines[0]).map((h) => h.toLowerCase());
    const idx = (...names) => headers.findIndex((h) => names.some((n) => h.includes(n)));
    const iComp = idx("company", "公司", "name");
    const iContact = idx("contact", "联系人");
    const iTitle = idx("title", "职位");
    const iEmail = idx("email", "邮箱");
    const iPhone = idx("phone", "电话");
    const iWeb = idx("website", "url", "官网");
    const iCountry = idx("country", "国家");
    const iType = idx("business", "type", "类型");
    const iChannel = idx("channel", "途径");
    const iNotes = idx("note", "remark", "备注");

    return lines.slice(1).map((line) => {
      const c = splitRow(line);
      return {
        company: iComp >= 0 ? c[iComp] : c[0],
        contact: iContact >= 0 ? c[iContact] : "",
        contact_title: iTitle >= 0 ? c[iTitle] : "",
        email: iEmail >= 0 ? c[iEmail] : "",
        phone: iPhone >= 0 ? c[iPhone] : "",
        website: iWeb >= 0 ? c[iWeb] : "",
        country: iCountry >= 0 ? c[iCountry] : "",
        business_type: iType >= 0 ? c[iType] : "",
        muse_channel: iChannel >= 0 ? c[iChannel] : "",
        notes: iNotes >= 0 ? c[iNotes] : "",
        source: "csv_import"
      };
    }).filter((r) => r.company);
  }

  function openImportModal() {
    const modalRoot = document.getElementById("crm-modal-root");
    modalRoot.innerHTML = `
      <div class="crm-modal-bg">
        <div class="crm-modal" style="max-width:680px">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
            <h3 style="margin:0">批量导入线索（支持 Muse JSON 或 CSV）</h3>
            <button type="button" class="crm-btn" id="imp-close">关闭</button>
          </div>
          <p style="font-size:12px;color:#6b7280;margin:0 0 10px">直接粘贴 Muse 输出的 JSON 数组，或上传/粘贴 CSV 表格，系统自动按邮箱/主域名去重、自动评分并识别开发信语言。只入关键线索库：价值分 &lt;${KEY_TH()} 直接丢弃不保留（已回复/高意向/询盘客户除外；突破记录不计分）。深挖补全文件请勾选下面「深挖补全更新」：按邮箱/公司名匹配已有线索只补字段，不新建、不改发信状态，匹配不到的只报数不入库。</p>
          <label style="display:flex;align-items:center;gap:6px;font-size:12px;color:#374151;margin:0 0 10px;cursor:pointer"><input type="checkbox" id="imp-update" /> 深挖补全更新（只更新已有线索，不新建）</label>
          <input type="file" id="imp-file" accept=".json,.csv,.txt" style="margin-bottom:10px;font-size:12px" />
          <textarea class="crm-ta" id="imp-text" rows="10" placeholder='[{"company":"Example GmbH","contact":"Max Weber","contact_title":"Purchasing Manager","email":"m.weber@example.de","country":"Germany","muse_channel":"google"}]'></textarea>
          <div style="margin-top:12px;display:flex;justify-content:flex-end;gap:8px">
            <button type="button" class="crm-btn" id="imp-cancel">取消</button>
            <button type="button" class="crm-btn primary" id="imp-go">开始导入</button>
          </div>
        </div>
      </div>
    `;
    const close = () => { modalRoot.innerHTML = ""; };
    document.getElementById("imp-close").onclick = close;
    document.getElementById("imp-cancel").onclick = close;
    document.getElementById("imp-file").addEventListener("change", (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      const reader = new FileReader();
      reader.onload = () => { document.getElementById("imp-text").value = String(reader.result || ""); };
      reader.readAsText(f, "utf-8");
    });
    document.getElementById("imp-go").onclick = async () => {
      const raw = document.getElementById("imp-text").value.trim();
      if (!raw) return toast("请先粘贴 JSON 或 CSV 内容", true);
      let items = [];
      let wrapperUpdate = false;
      try {
        if (raw.startsWith("[") || raw.startsWith("{")) {
          const parsed = JSON.parse(raw);
          items = Array.isArray(parsed) ? parsed : (Array.isArray(parsed.items) ? parsed.items : [parsed]);
          wrapperUpdate = !Array.isArray(parsed) && (parsed.update === true || parsed.mode === "update");
        } else {
          items = parseCsvText(raw);
        }
      } catch (e) {
        return toast("解析失败，请检查 JSON / CSV 格式：" + e.message, true);
      }
      if (!items.length) return toast("未解析到有效线索", true);
      try {
        const updateMode = wrapperUpdate || document.getElementById("imp-update").checked;
        const res = await apiJson("/api/admin/leads", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ source: "muse", items, ...(updateMode ? { update: true } : {}) })
        });
        toast(`导入完成：入关键库 ${res.inserted} 条（均分 ${res.avgScore || 0}），深挖更新 ${res.updated || 0} 条${res.updateNotFound ? `（未匹配到 ${res.updateNotFound} 条，未新建）` : ""}，价值分<80 丢弃 ${res.filteredBelowKey || 0} 条，同行剔除 ${res.filteredCompetitor || 0} 条，跳过重复 ${res.skipped} 条`);
        close();
        loadLeads();
      } catch (e) {
        toast("导入失败：" + e.message, true);
      }
    };
  }


  // 自定义确认弹窗（替代原生 confirm，避免被浏览器/自动化静默取消）
  function crmConfirm(message) {
    return new Promise((resolve) => {
      const bg = document.createElement("div");
      bg.className = "crm-modal-bg";
      bg.style.zIndex = "10000";
      bg.innerHTML = `
        <div class="crm-modal" style="max-width:440px">
          <h3 style="margin:0 0 10px">请确认</h3>
          <p style="font-size:13px;color:#374151;line-height:1.7;margin:0">${esc(message)}</p>
          <div style="margin-top:16px;display:flex;justify-content:flex-end;gap:8px">
            <button type="button" class="crm-btn" data-confirm-no>取消</button>
            <button type="button" class="crm-btn primary" data-confirm-yes>确认</button>
          </div>
        </div>`;
      document.getElementById("crm").appendChild(bg);
      const done = (v) => { bg.remove(); resolve(v); };
      bg.querySelector("[data-confirm-no]").onclick = () => done(false);
      bg.querySelector("[data-confirm-yes]").onclick = () => done(true);
      bg.addEventListener("click", (e) => { if (e.target === bg) done(false); });
    });
  }

  const BATCH_SEND_MIN_SCORE = () => scoreRules.batchSendMinScore;
  const BATCH_SEND_FROM = "sales@mail.wildgeeseworkwear.com";
  const sleepMs = (ms) => new Promise((r) => setTimeout(r, ms));

  // 批量发送首封：只发 status=new、email_count=0、有邮箱、价值分(quality_score)≥scoreRules.batchSendMinScore 的线索
  async function openBatchSendModal() {
    if (crmState.batchSending) { toast("批量发送正在进行中", true); return; }
    const modalRoot = document.getElementById("crm-modal-root");
    modalRoot.innerHTML = `<div class="crm-modal-bg"><div class="crm-modal" style="max-width:560px"><p>正在统计待发首封…</p></div></div>`;
    let pending = [];
    try {
      const data = await apiJson("/api/admin/leads?limit=1000");
      pending = (data.items || []).filter((it) => it.status === "new" && Number(it.email_count || 0) === 0);
    } catch (e) {
      modalRoot.innerHTML = "";
      toast("统计待发失败：" + e.message, true);
      return;
    }
    // 发送范围：全部待发 / 只发关键线索（从关键线索库页签打开时默认只发关键线索）
    let batchScope = crmState.tab === "key" ? "key" : "all";
    const scopedPending = () => (batchScope === "key" ? pending.filter((it) => it.lead_library === "key") : pending);
    const eligibleOf = () => scopedPending()
      .filter((it) => (it.email || "").trim() && Number(it.do_not_contact || 0) !== 1 && Number(it.quality_score || 0) >= BATCH_SEND_MIN_SCORE())
      .sort((a, b) => (Number(b.quality_score || 0) - Number(a.quality_score || 0)) || (Number(b.is_double_high) - Number(a.is_double_high)));
    let batchLimit = 20;
    // 每日上限（服务端按发件地址滚动 24 小时计，超了会直接拒发）：本批最多发「今天剩余额度」家
    let quota = null;
    try { quota = await apiJson(`/api/admin/leads-outreach?quota=1&from=${encodeURIComponent(BATCH_SEND_FROM)}`); } catch {}
    const selectedLeads = () => {
      const el = eligibleOf();
      let n = batchLimit > 0 ? batchLimit : el.length;
      if (quota) n = Math.min(n, quota.remaining);
      return el.slice(0, n);
    };

    modalRoot.innerHTML = `
      <div class="crm-modal-bg">
        <div class="crm-modal" style="max-width:560px">
          <h3 style="margin:0 0 10px">批量发送首封开发信</h3>
          <div style="display:flex;align-items:center;gap:8px;margin:0 0 10px;font-size:13px;color:#374151">
            <span>发送范围</span>
            <button type="button" class="crm-qchip ${batchScope === "all" ? "on" : ""}" data-batch-scope="all">全部待发</button>
            <button type="button" class="crm-qchip ${batchScope === "key" ? "on" : ""}" data-batch-scope="key">只发关键线索</button>
          </div>
          <div style="display:flex;align-items:center;gap:8px;margin:0 0 10px;font-size:13px;color:#374151">
            <span>本次发送</span>
            <button type="button" class="crm-qchip on" data-batch-limit="20">20 家</button>
            <button type="button" class="crm-qchip" data-batch-limit="50">50 家</button>
            <button type="button" class="crm-qchip" data-batch-limit="0">全部</button>
          </div>
          <p id="batch-summary" style="font-size:13px;color:#374151;line-height:1.8;margin:0"></p>
          <div id="batch-progress" style="font-size:13px;color:#1d4ed8;margin-top:12px;min-height:20px"></div>
          <div id="batch-result" style="font-size:12px;color:#374151;line-height:1.7;margin-top:6px;max-height:220px;overflow:auto"></div>
          <div style="margin-top:16px;display:flex;justify-content:flex-end;gap:8px">
            <button type="button" class="crm-btn" id="batch-cancel">取消</button>
            <button type="button" class="crm-btn primary" id="batch-start" >开始发送</button>
          </div>
        </div>
      </div>`;

    const close = () => { modalRoot.innerHTML = ""; };
    document.getElementById("batch-cancel").onclick = () => { if (!crmState.batchSending) close(); };

    const renderBatchSummary = () => {
      const sel = selectedLeads();
      const scoped = scopedPending();
      const eligible = eligibleOf();
      const skipLow = scoped.filter((it) => (it.email || "").trim() && Number(it.quality_score || 0) < BATCH_SEND_MIN_SCORE()).length;
      const skipNoEmail = scoped.filter((it) => !(it.email || "").trim()).length;
      const skipUnsub = scoped.filter((it) => (it.email || "").trim() && Number(it.do_not_contact || 0) === 1).length;
      const skipped = scoped.length - eligible.length;
      const remain = eligible.length - sel.length;
      const hi = sel.length ? Number(sel[0].quality_score || 0) : 0;
      const lo = sel.length ? Number(sel[sel.length - 1].quality_score || 0) : 0;
      document.getElementById("batch-summary").innerHTML =
        `发送范围：<b>${batchScope === "key" ? "只发关键线索" : "全部待发"}</b>，将发送 <b>${sel.length} 家</b>（按价值分排序，重点攻坚同分优先${sel.length ? `，最高价值 ${hi} 分、最低价值 ${lo} 分` : ""}）<br>` +
        (remain > 0 ? `剩余待发 ${remain} 家留待下批<br>` : "") +
        `跳过 ${skipped} 家（${BATCH_SEND_MIN_SCORE()} 分以下 ${skipLow} 家、无邮箱 ${skipNoEmail} 家${skipUnsub ? `、已退订 ${skipUnsub} 家` : ""}）<br>` +
        `发件邮箱：${BATCH_SEND_FROM}，每封按客户信息个性化生成、末尾自动带退订链接，间隔约 2.5 秒逐封发送<br>` +
        (quota ? `每日上限：这个发件邮箱近 24 小时已发 <b>${quota.used}</b> 封，上限 ${quota.limit} 封，今天还能发 <b>${quota.remaining}</b> 封${quota.remaining === 0 ? "（今天额度已用完，明天再发）" : ""}<br>` : "") +
        `发送过程中请不要关闭这个页面（关闭会中断，已发的不受影响）`;
      const startBtn = document.getElementById("batch-start");
      startBtn.disabled = !sel.length;
      startBtn.textContent = `开始发送（${sel.length} 家）`;
    };
    modalRoot.querySelectorAll("[data-batch-limit]").forEach((btn) => {
      btn.onclick = () => {
        if (crmState.batchSending) return;
        batchLimit = Number(btn.dataset.batchLimit || 0);
        modalRoot.querySelectorAll("[data-batch-limit]").forEach((b) => b.classList.toggle("on", b === btn));
        renderBatchSummary();
      };
    });
    modalRoot.querySelectorAll("[data-batch-scope]").forEach((btn) => {
      btn.onclick = () => {
        if (crmState.batchSending) return;
        batchScope = btn.dataset.batchScope === "key" ? "key" : "all";
        modalRoot.querySelectorAll("[data-batch-scope]").forEach((b) => b.classList.toggle("on", b === btn));
        renderBatchSummary();
      };
    });
    renderBatchSummary();

    document.getElementById("batch-start").onclick = async () => {
      const startBtn = document.getElementById("batch-start");
      const cancelBtn = document.getElementById("batch-cancel");
      const progressEl = document.getElementById("batch-progress");
      const resultEl = document.getElementById("batch-result");
      crmState.batchSending = true;
      startBtn.disabled = true; cancelBtn.disabled = true;
      const headerBtn = document.getElementById("crm-batch-send-btn");
      if (headerBtn) headerBtn.disabled = true;

      let okCount = 0;
      const failures = [];
      let consecutiveFails = 0;
      let processed = 0;
      let stopped = false;

      const batch = selectedLeads();
      const skippedByServer = [];
      let limitHit = false;
      const warnLeave = (ev) => { ev.preventDefault(); ev.returnValue = ""; };
      window.addEventListener("beforeunload", warnLeave);
      for (const lead of batch) {
        processed += 1;
        progressEl.textContent = `正在发送 ${processed}/${batch.length}：${lead.company}（成功 ${okCount} · 失败 ${failures.length}）`;
        try {
          const lang = lead.language || "de";
          const draftRes = await apiJson("/api/admin/leads-outreach", {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "draft", leadId: lead.id, language: lang, stage: "intro" })
          });
          await apiJson("/api/admin/leads-outreach", {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "send", leadId: lead.id,
              language: (draftRes.draft && draftRes.draft.lang) || lang, stage: "intro",
              fromEmail: BATCH_SEND_FROM, to: lead.email,
              subject: draftRes.draft.subject, body: draftRes.draft.body
            })
          });
          okCount += 1;
          consecutiveFails = 0;
        } catch (e) {
          // 服务端合规拦截不算发送失败：已退订/重复发送跳过；到每日上限立即停
          if (e.code === "daily_limit_reached") { limitHit = true; failures.push({ company: lead.company, error: e.message }); break; }
          if (["unsubscribed", "duplicate_recent", "duplicate_in_progress", "lead_bounced"].includes(e.code)) {
            skippedByServer.push({ company: lead.company, error: e.message });
            if (processed < batch.length) await sleepMs(300);
            continue;
          }
          failures.push({ company: lead.company, error: e.message });
          consecutiveFails += 1;
          if (consecutiveFails >= 3) { stopped = true; break; }
        }
        if (processed < batch.length) await sleepMs(2500);
      }

      window.removeEventListener("beforeunload", warnLeave);
      const unprocessed = batch.length - processed;
      const remainNext = eligibleOf().length - batch.length;
      const skipped = scopedPending().length - eligibleOf().length;
      crmState.batchSending = false;
      progressEl.textContent = limitHit
        ? `已停止：发件邮箱到了每日上限（已处理 ${processed}/${batch.length}），剩下的明天再发`
        : stopped
        ? `已自动停止：连续 3 家发送失败（已处理 ${processed}/${batch.length}）`
        : `发送完成：${processed}/${batch.length}`;
      resultEl.innerHTML =
        `成功 <b>${okCount} 家</b> · 失败 ${failures.length} 家 · 跳过 ${skipped} 家` +
        (unprocessed > 0 ? ` · 未处理 ${unprocessed} 家` : "") +
        (remainNext > 0 ? ` · 剩余待发 ${remainNext} 家留待下批` : "") +
        (skippedByServer.length
          ? `<div style="margin-top:8px;color:#92400e">系统拦下 ${skippedByServer.length} 家（已退订/近期发过）：<br>${skippedByServer.map((f) => `${esc(f.company)}：${esc(f.error)}`).join("<br>")}</div>`
          : "") +
        (failures.length
          ? `<div style="margin-top:8px;color:#b91c1c">${failures.map((f) => `${esc(f.company)}：${esc(f.error)}`).join("<br>")}</div>`
          : "");
      toast(`批量发送完成：成功 ${okCount} 家，失败 ${failures.length} 家`, failures.length > 0);
      cancelBtn.disabled = false;
      cancelBtn.textContent = "关闭并刷新列表";
      cancelBtn.onclick = () => { close(); loadLeads(); };
      startBtn.textContent = "已结束";
    };
  }

  async function openOutreachModal(lead) {
    crmState.activeLead = lead;
    crmState.draftLang = lead.language || "en";
    crmState.draftStage = (lead.email_count || 0) > 0 ? "followup" : "intro";
    const modalRoot = document.getElementById("crm-modal-root");
    modalRoot.innerHTML = `<div class="crm-modal-bg"><div class="crm-modal"><p>正在生成多语言开发信...</p></div></div>`;

    const fetchDraft = async (lang, stage) => {
      const targetLang = lang || crmState.draftLang;
      const targetStage = stage || crmState.draftStage;
      const [draftRes, histRes, settingsRes] = await Promise.all([
        apiJson("/api/admin/leads-outreach", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "draft", leadId: lead.id, language: targetLang, stage: targetStage })
        }),
        apiJson(`/api/admin/leads-outreach?leadId=${lead.id}`),
        apiJson("/api/admin/crm-settings").catch(() => ({}))
      ]);
      draftRes.draft.doNotContact = Boolean(draftRes.doNotContact);
      crmState.draftLang = draftRes.draft.lang;
      crmState.draftStage = draftRes.draft.stage || targetStage;
      renderOutreachModal(lead, draftRes.draft, histRes.logs || [], histRes.fromEmail || "sales@mail.wildgeeseworkwear.com", fetchDraft, settingsRes.senderAccounts || []);
    };

    try {
      await fetchDraft(crmState.draftLang, crmState.draftStage);
    } catch (e) {
      modalRoot.innerHTML = "";
      toast("生成开发信失败：" + e.message, true);
    }
  }

  const STAGE_LABEL = {
    intro: "首封破冰（痛点直击）",
    followup: "3 天跟进（超短提醒）",
    sample: "样品推进"
  };

  function renderOutreachModal(lead, draft, logs, fromEmail, onSwitchDraft, senderAccounts) {
    const modalRoot = document.getElementById("crm-modal-root");
    const stageBtns = Object.entries(STAGE_LABEL)
      .map(([code, label]) => `<button type="button" class="crm-lang-btn ${(draft.stage || "intro") === code ? "on" : ""}" data-switch-stage="${code}">${label}</button>`)
      .join("");
    const langBtns = Object.entries(LANG_LABEL)
      .map(([code, label]) => `<button type="button" class="crm-lang-btn ${draft.lang === code ? "on" : ""}" data-switch-lang="${code}">${label}</button>`)
      .join("");
    const nextDaysHint = (lead.email_count || 0) === 0 ? 3 : (lead.email_count || 0) === 1 ? 7 : 14;

    const logsHtml = logs.length
      ? `<div style="margin-top:14px;border-top:1px solid #f3f4f6;padding-top:10px">
          <div style="font-size:12px;font-weight:600;color:#6b7280;margin-bottom:6px">历史发信记录（${logs.length}）</div>
          ${logs.map((l) => {
            const trackText = !l.tracked ? "手动发送 · 无追踪"
              : l.click_count > 0 ? `已点击链接 ${l.click_count} 次（最近 ${esc(String(l.last_click_at || "").slice(0, 16))}）`
              : l.open_count > 0 ? `已打开 ${l.open_count} 次（首次 ${esc(String(l.first_open_at || "").slice(0, 16))}）`
              : l.machine_open_count > 0 ? `疑似自动打开 ${l.machine_open_count} 次（安全扫描/隐私预加载，不算真人打开）`
              : "未检测到打开";
            const trackCls = l.click_count > 0 ? "#15803d" : l.open_count > 0 ? "#1d4ed8" : "#9ca3af";
            return `<div style="font-size:12px;color:#4b5563;margin-bottom:4px">[${esc(l.created_at)}] (${esc((l.language || "").toUpperCase())}) ${esc(l.status)} · ${esc(l.subject)} · <span style="color:${trackCls};font-weight:600">${trackText}</span></div>`;
          }).join("")}
          <div style="font-size:11px;color:#9ca3af;margin-top:6px;line-height:1.6">打开/点击追踪只对后台「直接发送」的邮件生效，Gmail 手动发的追踪不到。打开靠图片加载判断：对方屏蔽图片看不到，Apple 邮件隐私可能预加载造成疑似打开（已单独标注、不加分）。「已打开」是参考信号，没显示打开不等于没看。</div>
        </div>`
      : "";

    modalRoot.innerHTML = `
      <div class="crm-modal-bg">
        <div class="crm-modal">
          <div style="display:flex;justify-content:space-between;align-items:center">
            <div>
              <h3 style="margin:0">多语言开发信 · ${esc(lead.company)}</h3>
              <div style="font-size:12px;color:#6b7280;margin-top:2px">发送后系统将自动安排 <b>${nextDaysHint} 天后</b>跟进</div>
            </div>
            <button type="button" class="crm-btn" id="out-close">关闭</button>
          </div>

          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:10px 0 2px">
            <span style="font-size:12px;color:#6b7280">发件邮箱：</span>
            <select class="crm-in" id="out-from" style="width:auto">
              ${(senderAccounts && senderAccounts.length ? senderAccounts : [{ sender_email: fromEmail, configured: false }]).map((a) => `<option value="${esc(a.sender_email)}" ${a.sender_email === ((senderAccounts || []).find((x) => x.configured && x.sender_email === "sales@mail.wildgeeseworkwear.com") ? "sales@mail.wildgeeseworkwear.com" : ((senderAccounts || []).find((x) => x.configured) || {}).sender_email || fromEmail) ? "selected" : ""}>${esc(a.sender_email)}${a.configured ? "" : "（未在后台配置密码）"}</option>`).join("")}
            </select>
            <span style="font-size:12px;color:#6b7280">选已配置的即可点「直接发送」，不用打开 Gmail；直发的邮件带打开/点击追踪</span>
          </div>
          <div class="crm-lang-bar" style="margin-bottom:6px">
            <span style="font-size:12px;color:#6b7280;align-self:center">场景切入：</span>
            ${stageBtns}
          </div>
          <div class="crm-lang-bar" style="margin-top:4px">
            <span style="font-size:12px;color:#6b7280;align-self:center">客户语言：</span>
            ${langBtns}
          </div>

          <div class="crm-grid-2">
            <div>
              <div style="font-size:12px;font-weight:600;color:#111827;margin-bottom:6px">实际发出版本（${esc(LANG_LABEL[draft.lang] || draft.lang)}，可编辑）</div>
              <input class="crm-in" id="out-to" value="${esc(lead.email || "")}" placeholder="收件邮箱" style="margin-bottom:8px" />
              <input class="crm-in" id="out-subj" value="${esc(draft.subject)}" placeholder="邮件主题" style="margin-bottom:8px" />
              <textarea class="crm-ta" id="out-body" rows="15">${esc(draft.body)}</textarea>
            </div>
            <div>
              <div style="font-size:12px;font-weight:600;color:#6b7280;margin-bottom:6px">中文对照参考</div>
              <div style="font-size:12px;font-weight:600;background:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;padding:8px 10px;margin-bottom:8px">${esc(draft.zhSubject)}</div>
              <div class="crm-code" style="max-height:315px;font-family:inherit">${esc(draft.zhBody)}</div>
            </div>
          </div>

          ${draft.doNotContact ? `<div style="margin-top:12px;padding:8px 12px;border-radius:8px;background:#fee2e2;color:#b91c1c;font-size:13px">这家已退订（点过邮件里的退订链接），系统不会再直接发送；也请不要用本机邮箱再给他发开发信。</div>` : ""}
          <div style="margin-top:6px;font-size:12px;color:#6b7280;text-align:right">直接发送的信末尾会自动加一行退订链接（按信件语言），并带一键退订邮件头。</div>
          <div style="margin-top:14px;display:flex;justify-content:flex-end;align-items:center;flex-wrap:wrap;gap:8px">
            <button type="button" class="crm-btn" id="out-copy">复制主题与正文</button>
            <button type="button" class="crm-btn" id="out-mailto">用本机邮箱打开</button>
            <button type="button" class="crm-btn" id="out-mark-replied">客户已回复</button>
            <button type="button" class="crm-btn" id="out-mark-bounced">退信</button>
            <button type="button" class="crm-btn" id="out-mark-sent">已用其他方式发完 · 记入台账</button>
            <button type="button" class="crm-btn primary" id="out-send-direct">直接发送</button>
          </div>
          ${logsHtml}
        </div>
      </div>
    `;

    const close = () => { modalRoot.innerHTML = ""; };
    document.getElementById("out-close").onclick = close;

    modalRoot.querySelectorAll("[data-switch-stage]").forEach((btn) => {
      btn.addEventListener("click", () => onSwitchDraft(draft.lang, btn.dataset.switchStage));
    });
    modalRoot.querySelectorAll("[data-switch-lang]").forEach((btn) => {
      btn.addEventListener("click", () => onSwitchDraft(btn.dataset.switchLang, draft.stage || "intro"));
    });

    document.getElementById("out-copy").onclick = async () => {
      const subj = document.getElementById("out-subj").value.trim();
      const body = document.getElementById("out-body").value.trim();
      await navigator.clipboard.writeText(`Subject: ${subj}\n\n${body}`);
      toast("已复制到剪贴板");
    };

    document.getElementById("out-mailto").onclick = () => {
      const to = encodeURIComponent(document.getElementById("out-to").value.trim());
      const subj = encodeURIComponent(document.getElementById("out-subj").value.trim());
      const body = encodeURIComponent(document.getElementById("out-body").value.trim());
      window.open(`mailto:${to}?subject=${subj}&body=${body}`, "_blank");
    };

    const markStatus = async (status, msg) => {
      try {
        await apiJson("/api/admin/leads", { method: "PUT", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: lead.id, status, next_follow_at: "" }) });
        toast(msg); close(); loadLeads();
      } catch (e) { toast("操作失败：" + e.message, true); }
    };
    document.getElementById("out-mark-replied").onclick = () => markStatus("replied", "已标记为已回复，后续跟进节奏已停止");
    document.getElementById("out-mark-bounced").onclick = () => { if (confirm("确认标记为退信无效？")) markStatus("bounced", "已标记为退信无效"); };
    document.getElementById("out-send-direct").onclick = async () => {
      const btn = document.getElementById("out-send-direct");
      const fromSel = document.getElementById("out-from");
      const fromEmailSel = fromSel ? fromSel.value : fromEmail;
      const acct = (senderAccounts || []).find((a) => a.sender_email === fromEmailSel);
      if (!acct || !acct.configured) {
        toast(`发件邮箱 ${fromEmailSel} 还没在后台配置密码，先到「发信邮箱与签名」页一次性填好，或改用「用本机邮箱打开」`, true);
        return;
      }
      const to = document.getElementById("out-to").value.trim();
      if (!(await crmConfirm(`确认用 ${fromEmailSel} 直接发送给 ${to}？`))) return;
      btn.disabled = true; btn.textContent = "发送中…";
      const sendOnce = (confirmDuplicate) => apiJson("/api/admin/leads-outreach", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "send",
          leadId: lead.id,
          language: draft.lang, stage: draft.stage || "intro",
          fromEmail: fromEmailSel,
          to,
          subject: document.getElementById("out-subj").value.trim(),
          body: document.getElementById("out-body").value.trim(),
          ...(confirmDuplicate ? { confirmDuplicate: true } : {})
        })
      });
      try {
        let res;
        try {
          res = await sendOnce(false);
        } catch (e) {
          if (e.code !== "duplicate_recent") throw e;
          if (!(await crmConfirm(`${e.message}。确定还要再发一次吗？`))) {
            btn.disabled = false; btn.textContent = "直接发送";
            return;
          }
          res = await sendOnce(true);
        }
        toast(`已从 ${res.from} 发出，${res.followDays || nextDaysHint} 天后（${res.nextFollow}）提醒跟进`);
        close();
        loadLeads();
      } catch (e) {
        toast("发送失败：" + e.message, true);
        btn.disabled = false; btn.textContent = "直接发送";
      }
    };
    document.getElementById("out-mark-sent").onclick = async () => {
      try {
        const res = await apiJson("/api/admin/leads-outreach", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "log_manual",
            leadId: lead.id,
            language: draft.lang, stage: draft.stage || "intro",
            to: document.getElementById("out-to").value.trim(),
            subject: document.getElementById("out-subj").value.trim(),
            body: document.getElementById("out-body").value.trim()
          })
        });
        toast(res.warning || `已记入发信台账，${res.followDays || nextDaysHint} 天后（${res.nextFollow}）提醒跟进`, Boolean(res.warning));
        close();
        loadLeads();
      } catch (e) {
        toast("记录失败：" + e.message, true);
      }
    };
  }

  injectStyles();
  window.WG_ADMIN_CRM = {
    open() {
      loadLeads();
    }
  };
  loadLeads().catch(() => {});
})();
