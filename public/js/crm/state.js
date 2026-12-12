// 获客线索：页面状态、评分门槛、Muse 搜客配置的保存与读取
// （从 crm.js 原样搬出，逻辑未改；文件长度规则见仓库根目录 AGENTS.md）
import { DEFAULT_PRODUCT_KEYWORDS, DEFAULT_INDUSTRY, CUSTOMER_TYPE_OPTIONS } from "./constants.js";

  export const crmState = {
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
  export const scoreRules = { keyThreshold: 80, grades: { S: 85, A: 70, B: 50 }, doubleHigh: { value: 80, breakthrough: 70 }, competitorCap: 55, batchSendMinScore: 60, summary: "" };
  export const KEY_TH = () => scoreRules.keyThreshold;

  // 搜客配置持久化：刷新页面不丢失（以前只存内存，刷新回默认 Germany/20家/65分）
  const MUSE_CFG_KEY = "wg_muse_search_config_v1";
  export function saveMuseConfig() {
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

  export function getMuseTargetCount() {
    return crmState.museCountPreset === "custom"
      ? Math.max(5, Math.min(300, Number(crmState.museCustomCount) || 20))
      : Number(crmState.museCountPreset) || 20;
  }

  export function getMuseMinScore() {
    // 门槛不能低于关键线：低于关键线的线索后端一律丢弃，设得再低也收不进来
    return crmState.museMinScorePreset === "custom"
      ? Math.max(KEY_TH(), Math.min(95, Number(crmState.museCustomMinScore) || KEY_TH()))
      : Math.max(KEY_TH(), Number(crmState.museMinScorePreset) || KEY_TH());
  }

  export function getMuseProductKeywords() {
    return String(crmState.museProductKeywords || "").trim() || DEFAULT_PRODUCT_KEYWORDS;
  }

  // 行业默认不限：空或「不限行业」都表示不限；选了重点行业才返回重点行业（逗号分隔）
  export function getMuseIndustry() {
    const v = String(crmState.museIndustry || "").trim();
    return (v === "不限行业" || v === "不限" || v === "全部行业") ? "" : v;
  }

  export function getMuseIndustries() {
    return getMuseIndustry().split(/[,，、;；]/).map((t) => t.trim()).filter(Boolean);
  }

  export function getMuseCustomerTypes() {
    const list = Array.isArray(crmState.museCustomerTypes)
      ? crmState.museCustomerTypes.filter((t) => CUSTOMER_TYPE_OPTIONS.includes(t))
      : [];
    return list.length ? list : [...CUSTOMER_TYPE_OPTIONS];
  }

  // 目标市场可多选：museTarget 存逗号分隔字符串，兼容旧的单选值
  export function getMuseTargets() {
    const list = String(crmState.museTarget || "").split(/[,，、;；]/).map((t) => t.trim()).filter(Boolean);
    return list.length ? [...new Set(list)] : ["Germany"];
  }
