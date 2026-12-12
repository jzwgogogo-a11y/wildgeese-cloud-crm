// 获客线索：状态、语言、渠道、规模等显示用常量
// （从 crm.js 原样搬出，逻辑未改；文件长度规则见仓库根目录 AGENTS.md）

  export const STATUS_LABEL = {
    new: { text: "待发信", cls: "warn" },
    emailed: { text: "已发信", cls: "info" },
    replied: { text: "已回复", cls: "done" },
    qualified: { text: "高意向", cls: "done" },
    won: { text: "已成交", cls: "done" },
    bounced: { text: "退信无效", cls: "danger" },
    archived: { text: "已归档", cls: "muted" }
  };

  export const LANG_LABEL = {
    en: "英语 EN",
    de: "德语 DE",
    fr: "法语 FR",
    es: "西语 ES",
    pt: "葡语 PT",
    ru: "俄语 RU",
    ar: "阿语 AR",
    zh: "中文 ZH"
  };

  export const CHANNEL_LABEL = {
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

  export const SIZE_LABEL = { large: "大客户", medium: "中客户", small: "小客户", unknown: "规模未知" };
  export const CUSTOMS_LABEL = { found: "已查有记录", none: "已查无记录", not_public: "该国不公开", unchecked: "未查" };
  export function sizeCustomsLine(item) {
    const size = SIZE_LABEL[item.company_size] || "规模未知";
    const emp = item.employee_range ? ` · 员工 ${item.employee_range}` : "";
    const cnt = Number(item.customs_import_count_12m);
    const customs = item.customs_status === "found" ? `海关近12月进口 ${cnt} 次${item.customs_last_import_at ? "（最近 " + item.customs_last_import_at + "）" : ""}`
      : item.customs_status === "none" ? "海关已查无记录（0）"
      : item.customs_status === "not_public" ? "海关该国不公开（0）" : "海关未查";
    return `${size}${emp} · ${customs}`;
  }

  export const SOURCE_LABEL = {
    muse: "Muse 自动搜客",
    website_inquiry: "官网询盘",
    goodjob_migration: "原 CRM 迁移",
    csv_import: "表格导入",
    manual: "手动录入"
  };

  export const MARKET_PRESETS = ["Germany", "欧盟德语区 (DE/AT/CH)", "USA & Canada", "中东海湾 (UAE/Qatar/Saudi)", "东南亚 (PH/SG/MY)"];
  // value 为实际填入输入框/传给搜客指令的英文关键词；label 仅作中文对照显示，不进入搜索词
  export const PRODUCT_KEYWORD_PRESETS = [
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
  export const INDUSTRY_PRESETS = ["劳保用品", "工业制造", "建筑施工", "物流仓储", "能源化工", "市政环卫"];
  export const CUSTOMER_TYPE_OPTIONS = ["劳保分销商", "品牌商", "终端采购", "工装租赁服务商", "采购联盟", "进口批发商", "电商零售商", "连锁零售自有品牌", "重要决策人"];
  export const DEFAULT_PRODUCT_KEYWORDS = "hi-vis vest, hi-vis jacket, hi-vis hoodie, hi-vis rainwear, FR workwear";
  export const DEFAULT_INDUSTRY = ""; // 空 = 不限行业；选了重点行业才存重点行业名（逗号分隔可多选）

  export const LIBRARY_LABEL = { scraped: "抓取库", key: "关键线索库", sent: "已发信" };
  export const KEY_PERSON_LABEL = { found: "已找到", not_found: "未找到", unchecked: "未查" };
  export const VERDICT_LABEL = { distributor: "确定渠道分销", suspected: "疑似渠道", brand: "品牌商", end_user: "终端采购", rental_service: "工装租赁服务商", purchasing_alliance: "采购联盟", importer_wholesaler: "进口批发商", ecommerce_retailer: "电商零售商", chain_private_label: "连锁零售自有品牌", competitor: "同行制造商", unknown: "未判定" };
  export const CONFIDENCE_LABEL = { high: "高", medium: "中", low: "低" };
