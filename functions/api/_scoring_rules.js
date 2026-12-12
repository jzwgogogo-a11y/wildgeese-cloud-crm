// 价值分评分规则 · 唯一来源（2026-12-12 审查整改：以前同一套分数写在 5 处，互相对不上）。
// 后端计算（admin/leads.js evaluateLeadQuality）、Muse 搜客指令（admin/muse-prompt.js）、
// 设置页「评分规则」说明与列表/详情里的门槛提示（前端从 /api/admin/leads 返回的 scoreRules 读取）
// 全部从这张表取数。改分数只改这里，然后：
//   1) node tests/make-scoring-snapshot.mjs 重新生成快照，并在提交说明里写清改了什么；
//   2) 用 tests/fixtures/key-leads.json（关键线索固定回归）核对关键客户分数变化；
//   3) 递增 admin/leads.js 的 LIBRARY_RULE_VERSION，让存量分库重算。
// 突破记录（evaluateBreakthrough）只展示不算分，不在这张表里。

export const SCORE_RULES = {
  version: "2026-12-10-final",
  keyThreshold: 80,               // 价值分 ≥80 进关键线索库；<80 搜客/导入直接丢弃
  grades: { S: 85, A: 70, B: 50 }, // ≥85 S 级 · 70–84 A 级 · 50–69 B 级 · <50 或退信 C 级
  doubleHigh: { value: 80, breakthrough: 70 }, // 「重点攻坚」展示标签
  competitorCap: 55,              // 同行制造商静态分封顶
  batchSendMinScore: 60,          // 批量发首封的最低价值分（只影响存量抓取库里 <80 的老线索）
  dims: {
    reach: { label: "联系可达性", max: 18 },
    decision: { label: "决策人明确度", max: 10 },
    product: { label: "产品匹配", max: 20 },
    channel: { label: "渠道与品牌实力", max: 26 },
    scale: { label: "规模", max: 10 },
    signal: { label: "经营信号", max: 16 }
  },
  reach: {
    email: { direct: 13, procurement: 12, generic: 9, free: 3 },
    phone: 3, whatsapp: 1, keyDirect: 1
  },
  decision: { name: 4, titleSenior: 4, titleMid: 3, titleOther: 2, legal: 1, source: 1, sourceFoundNoLink: 0.25 },
  product: { matched: 14, unmatched: 6, standard: 0.5, privateLabel: 3.5 },
  channel: {
    // 渠道判定字段（channel_verdict）明确时用这档
    verdict: {
      distributor: 26, purchasing_alliance: 26, brand: 25, importer_wholesaler: 25,
      rental_service: 24, chain_private_label: 24, ecommerce_retailer: 20,
      suspected: 10, end_user: 7, competitor: 0
    },
    // 未判定时按 business_type / notes 文本推断
    inferred: {
      rental_service: 24, purchasing_alliance: 26, importer_wholesaler: 25, ecommerce_retailer: 20,
      chain_private_label: 24, distributor: 26, wholesaler: 22, brand: 25, retailer: 17, end_user: 7,
      unknown: 10
    },
    ownBrand: 1, branch: 0.5, cert: 0.5
  },
  scale: {
    // 员工数（区间按上界归档）：小型 5–50 人最高
    count: { over1000: 5, over250: 7.5, over50: 9.5, from5: 10, under5: 8.5 },
    // 只有规模档位、没有员工数时
    bySize: { large: 5.5, medium: 9, small: 9.75, unknown: 6 }
  },
  signal: {
    baseline: 3, evidenceCap: 13,
    age: { y10: 2, y5: 1.5, under5: 1 },
    branch: { n3: 2, n1: 1.5 },
    ecommerce: 1.5, perSignal: 1
  }
};

const R = SCORE_RULES;

export function gradeOf(score, isBounced) {
  if (isBounced) return "C";
  return score >= R.grades.S ? "S" : score >= R.grades.A ? "A" : score >= R.grades.B ? "B" : "C";
}

// 前端需要的部分（门槛、等级线、各维满分），随线索列表一起下发
export function publicScoreRules() {
  return {
    version: R.version,
    keyThreshold: R.keyThreshold,
    grades: { ...R.grades },
    doubleHigh: { ...R.doubleHigh },
    competitorCap: R.competitorCap,
    batchSendMinScore: R.batchSendMinScore,
    dims: Object.fromEntries(Object.entries(R.dims).map(([k, v]) => [k, { ...v }])),
    summary: settingsSummaryText()
  };
}

// Muse 搜客指令里的 6 条评分规则（两种指令版本共用）
export function museScoringLines() {
  const e = R.reach.email, d = R.decision, p = R.product, c = R.channel.verdict, ch = R.channel, s = R.scale.count, sg = R.signal;
  return [
    `- 联系可达性（${R.dims.reach.max} 分）：个人企业直达邮箱 +${e.direct} / 采购部门邮箱(purchasing@/einkauf@) +${e.procurement} / 泛邮箱(info@/sales@) +${e.generic} / 免费邮箱 +${e.free}；电话 +${R.reach.phone}；WhatsApp +${R.reach.whatsapp}；关键负责人直联邮箱/电话 +${R.reach.keyDirect}。`,
    `- 决策人明确度（${R.dims.decision.max} 分）：姓名 +${d.name}；职级分档——最高档 +${d.titleSenior}：老板/董事长/CEO 与采购负责人/采购经理/产品负责人/供应链负责人等关键岗位同档（不一定非得董事长，采购等关键岗位一样好）、经理级 +${d.titleMid}、其他职位 +${d.titleOther}；法人已核实 +${d.legal}（未查 0）；核查来源链接 +${d.source}（未查 0、有负责人无来源 +${d.sourceFoundNoLink}）。`,
    `- 产品匹配（${R.dims.product.max} 分）：核心就是工作服——高可视/阻燃/防静电/工装/多功能/雨衣/女士/文化衫任一类对口即基分 +${p.matched}（各类同等、不分高低、不按品类数量叠加，有一种就行；product_tags 和 notes 如实写清经营品类，不要虚报）；无工作服品类 +${p.unmatched}；标准匹配 +${p.standard}；OEM/自有品牌贴牌 +${p.privateLabel}。`,
    `- 渠道与品牌实力（${R.dims.channel.max} 分，第一大维度）：按渠道判定计分——分销商/采购联盟 +${c.distributor} 满分、品牌商/进口批发商 +${c.brand}、工装租赁服务商/连锁零售自有品牌 +${c.rental_service}、电商零售商 +${c.ecommerce_retailer}、疑似渠道 +${c.suspected}、终端采购只 +${c.end_user}（不要凑终端数）、同行制造商 +${c.competitor} 且静态分封顶 ${R.competitorCap} 分（不入库、不进关键库）；自有品牌 +${ch.ownBrand}；有分支机构/仓库 +${ch.branch}；有认证 +${ch.cert}（渠道维封顶 ${R.dims.channel.max}）。判定依据写 channel_basis，把握程度写 channel_confidence。`,
    `- 规模（${R.dims.scale.max} 分）：小型企业（员工 5–50）最高档 +${s.from5}、51–250 次之 +${s.over50}、251–1000 +${s.over250}、巨头（1000+）只给 +${s.over1000}、<5 人 +${s.under5}（employee_range 填具体区间，未知只有待核基线 +${R.scale.bySize.unknown}）。海关数据不记分：customs_* 字段照常必查必填（展示/深挖/突破记录证据用），但不参与价值分，不要为海关分凑数或编造。`,
    `- 经营信号（${R.dims.signal.max} 分，11 项可查、逐项填证据）：①公司年限 founded_year（≥10年+${sg.age.y10}/5–9年+${sg.age.y5}/<5年+${sg.age.under5}）②分支/仓库覆盖 branch_count（≥3个+${sg.branch.n3}/1–2个+${sg.branch.n1}）③官网电商与在线询价 has_ecommerce=yes +${sg.ecommerce}；④招聘扩张 ⑤展会参展 ⑥官网质量与多语言 ⑦社媒活跃 ⑧客户口碑/评价 ⑨代理品牌数量 ⑩覆盖行业广度 ⑪售后/物流能力展示——④–⑪逐项查、证据写进 expansion_signals 并标【招聘】【展会】【官网】【社媒】【口碑】【代理品牌】【行业】【售后物流】前缀（如「【展会】2026参展a+a，展位X；【社媒】LinkedIn周更」），每项有证据 +${sg.perSignal}。无证据留空只给基线 ${sg.baseline}、证据加分上限 ${sg.evidenceCap}、总分封顶 ${R.dims.signal.max}，不要编造年限/分支/信号，查不到就留空。`
  ].join("\n");
}

// 设置页「评分规则」说明（纯文本，前端原样显示）
export function settingsSummaryText() {
  const e = R.reach.email, p = R.product, c = R.channel.verdict, s = R.scale.count, sg = R.signal, g = R.grades;
  return [
    `价值分占 100%（取消综合分与动态分，按价值排名入库，≥${R.keyThreshold} 进关键库；突破记录只展示不算分）。6 个维度逐项算，静态满分 100，打开/点击/回复不加分：`,
    `· 渠道与品牌实力 ${R.dims.channel.max}：分销商/采购联盟 ${c.distributor} 满分、品牌/进口批发 ${c.brand}、租赁/连锁 ${c.rental_service}、电商 ${c.ecommerce_retailer}、疑似 ${c.suspected}、终端 ${c.end_user}、同行 ${c.competitor}（同行静态分封顶 ${R.competitorCap}）；自有品牌 +${R.channel.ownBrand}、分支/仓库 +${R.channel.branch}、认证 +${R.channel.cert}`,
    `· 产品匹配 ${R.dims.product.max}：工作服任一类对口基分 ${p.matched}（各类同等、不按品类叠加），无对口品类 ${p.unmatched}；贴牌 +${p.privateLabel}、标准 +${p.standard}`,
    `· 联系可达性 ${R.dims.reach.max}：直达邮箱 ${e.direct} / 采购邮箱 ${e.procurement} / 泛邮箱 ${e.generic} / 免费邮箱 ${e.free}；电话 +${R.reach.phone}、WhatsApp +${R.reach.whatsapp}、关键负责人直联 +${R.reach.keyDirect}`,
    `· 决策人明确度 ${R.dims.decision.max}：姓名 ${R.decision.name}、职级最高档 ${R.decision.titleSenior}（老板/董事长与采购、产品、供应链等关键岗位同档）/ 经理级 ${R.decision.titleMid} / 其他 ${R.decision.titleOther}、法人已核实 ${R.decision.legal}、核查来源 ${R.decision.source}`,
    `· 规模 ${R.dims.scale.max}：5–50 人 ${s.from5}、51–250 人 ${s.over50}、251–1000 人 ${s.over250}、1000+ 人 ${s.over1000}、<5 人 ${s.under5}、未知 ${R.scale.bySize.unknown}（海关数据不记分，仅展示深挖）`,
    `· 经营信号 ${R.dims.signal.max}（11 项）：年限、分支仓库、官网电商与在线询价、招聘扩张、展会、官网质量与多语言、社媒、口碑、代理品牌、覆盖行业、售后物流；有证据逐项加分，无证据基线 ${sg.baseline}、证据加分上限 ${sg.evidenceCap}、封顶 ${R.dims.signal.max}`,
    `等级：≥${g.S} S 级 · ${g.A}–${g.S - 1} A 级 · ${g.B}–${g.A - 1} B 级 · <${g.B} 或退信 C 级；价值 ≥${R.keyThreshold} 进关键线索库，<${R.keyThreshold} 搜客/导入直接丢弃（已回复/高意向/已成交/官网询盘除外）。点分数看拆解。`
  ].join("\n");
}

