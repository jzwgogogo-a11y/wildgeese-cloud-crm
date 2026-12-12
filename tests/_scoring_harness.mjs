// 评分回归测试公用工具：固定「今天」、生成确定性的合成线索、提取需要比对的字段。
// 不连数据库、不发网络请求，只在本机 node 下跑纯函数。
const FIXED_NOW = Date.UTC(2026, 11, 12, 8, 0, 0);
const RealDate = Date;
class FixedDate extends RealDate {
  constructor(...args) { if (args.length) super(...args); else super(FIXED_NOW); }
  static now() { return FIXED_NOW; }
}
globalThis.Date = FixedDate;

function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}
const pick = (r, arr) => arr[Math.floor(r() * arr.length)];

const POOLS = {
  email: ["", "max.mueller@schutz-handel.de", "einkauf@arbeitsschutz-nord.de", "purchasing@safetyco.com", "info@workwear-pro.fr", "sales@hivis.co.uk", "buyer123@gmail.com", "kontakt@berufsmode.at", "contact@ppe-distrib.es"],
  phone: ["", "+49 30 123456"], whatsapp: ["", "+49 151 222"],
  contact: ["", "Max Müller", "待维护", "Anna Schmidt"],
  contact_title: ["", "Geschäftsführer", "Purchasing Manager", "Sales Assistant", "Einkaufsleiter", "Team Lead"],
  key_person_name: ["", "Jean Dupont"], key_person_title: ["", "Head of Procurement", "CEO"],
  key_person_email: ["", "j.dupont@ppe-distrib.es", "info@ppe-distrib.es"], key_person_phone: ["", "+33 1 222"],
  key_person_source: ["", "https://example.com/team"], key_person_status: ["", "found", "not_found", "unchecked"],
  legal_representative: ["", "Hans Meier"],
  business_type: ["", "Distributor of hi-vis workwear EN ISO 20471", "Großhandel Arbeitsschutz", "Importer of rainwear", "Online shop e-commerce safety", "Workwear rental textile service", "Brand owner private label uniforms", "End user contractor", "Retail chain DIY", "Manufacturer with own factory", "采购联盟 buying group", "批发 wholesale fleece winter"],
  product_tags: ["", "反光服", "阻燃,防水雨衣", "polo", "防静电"],
  notes: ["", "OEM private label, ISO 9001, 3 warehouses", "从中国进口，起订量 MOQ 压力，交期问题", "纯自产 不外包", "imports from china; multiple countries of origin", "暂无公开证据；潜在痛点，待核实"],
  website: ["", "https://example.com"], country: ["Germany", "France", "Philippines", "Qatar", "Brazil", ""],
  status: ["new", "new", "emailed", "replied", "bounced", "won", "qualified", "archived"],
  quality_grade: ["", "", "", "A", "S", "c"],
  company_size: ["unknown", "small", "medium", "large", "", "weird"],
  employee_range: ["", "5-50", "51-250", "251-1000", "1000+", "3", "10-19", "500-999"],
  customs_import_count_12m: [-1, 0, 12], customs_status: ["unchecked", "found", "none", "not_public"],
  channel_verdict: ["unknown", "distributor", "brand", "suspected", "end_user", "rental_service", "purchasing_alliance", "importer_wholesaler", "ecommerce_retailer", "chain_private_label", "competitor", ""],
  channel_confidence: ["", "high", "medium", "low"], channel_basis: ["", "官网写明经销多品牌"],
  has_own_factory: ["unknown", "yes", "no", ""], imports_from_china: ["unknown", "yes", "no"],
  pain_points: ["", "起订量高 补单慢", "无", "暂无公开证据；可能有交期问题", "交期"],
  breakthrough_notes: ["", "备注：补单困难"], customs_origin_countries: ["", "China, Vietnam"], customs_main_suppliers: [""],
  upstream_partners: ["", "3M"], downstream_customers: ["", "DHL"], customs_detail: [""],
  founded_year: [0, 1990, 2019, 2023, 1800], branch_count: [0, 1, 4],
  has_ecommerce: ["unknown", "yes", "no"],
  expansion_signals: ["", "【展会】2026参展a+a；【社媒】LinkedIn周更", "无", "hiring; reviews 4.8; logistics network; authorized distributor; industries served; multilingual website"],
  source: ["muse", "manual", "website_inquiry"], muse_channel: ["google", "expo", "inquiry", ""],
  lead_library: ["", "key", "scraped", "sent"], lead_library_manual: [0, 1], email_count: [0, 0, 1, 3]
};

export function syntheticLeads(n = 600, seed = 20261212) {
  const r = rng(seed);
  const out = [];
  for (let i = 1; i <= n; i++) {
    const row = { id: i, company: "Co " + i };
    for (const [k, pool] of Object.entries(POOLS)) row[k] = pick(r, pool);
    row.email_tracking = r() < 0.2 ? { open_count: 2, click_count: r() < 0.5 ? 1 : 0, tracked_sent: 1 } : {};
    out.push(row);
  }
  return out;
}

export function snapshotOf(evaluated) {
  return {
    id: evaluated.id,
    quality_score: evaluated.quality_score,
    static_score: evaluated.static_score,
    quality_grade: evaluated.quality_grade,
    breakthrough_score: evaluated.breakthrough_score,
    is_double_high: evaluated.is_double_high,
    lead_library: evaluated.lead_library,
    is_competitor: evaluated.is_competitor,
    breakdown: (evaluated.score_breakdown || []).map((b) => [b.dim, b.pts, b.max, b.detail]),
    breakthrough_breakdown: (evaluated.breakthrough_breakdown || []).map((b) => [b.dim, b.pts, b.max, b.detail])
  };
}
