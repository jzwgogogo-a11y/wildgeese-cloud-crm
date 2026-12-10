// 自动化搜客「全自动指令」生成接口。
// 完整提示词模板只放在后端，前端只传配置参数、拿回生成好的指令文本用于复制，
// 页面上不展示完整指令。接口位于 /api/admin/* 下，由 functions/_middleware.js
// 统一做登录鉴权（未登录返回 401），并注入 context.data.user。
import { jsonResponse} from "../_utils.js";
import { CRM_USERS} from "../_auth.js";
import { getUserMailSettings, INFO_SENDER} from "./crm-settings.js";

// 目前没有 LinkedIn 账号，搜客流程先跳过 LinkedIn 补决策人这一步，
// 决策人/邮箱改走官网 Impressum/Team/Contact 页、Google 与展会/协会名录补全。
// 以后有账号时把这里改成 true 即可恢复 LinkedIn 步骤（前端流程图文案需同步改回）。
const LINKEDIN_ENABLED = false;

const CUSTOMER_TYPE_OPTIONS = ["劳保分销商", "品牌商", "终端采购", "工装租赁服务商", "采购联盟", "进口批发商", "电商零售商", "连锁零售自有品牌", "重要决策人"];
const DEFAULT_PRODUCT_KEYWORDS = "hi-vis vest, hi-vis jacket, hi-vis hoodie, hi-vis rainwear, FR workwear";
const DEFAULT_INDUSTRY = ""; // 空 = 不限行业

function cleanText(value, maxLen, fallback) {
const text = String(value == null? "": value).trim().slice(0, maxLen);
return text || fallback;
}

function clampInt(value, min, max, fallback) {
const n = Number(value);
if (!Number.isFinite(n)) return fallback;
return Math.max(min, Math.min(max, Math.round(n)));
}

export function buildMusePrompt(cfg) {
const {
target, count, minScore, productKeywords, industry,
customerTypes, userId, senderEmail, senderName
} = cfg;
const targets = (Array.isArray(cfg.targets) && cfg.targets.length ? cfg.targets : [target]).filter(Boolean);
const multiMarketNote = targets.length > 1 ? `
【多目标市场——本次共 ${targets.length} 个市场：${targets.join("、")}】
- 每个市场分别搜、分别核查，不要只搜其中一个凑数；${count} 家是净新增上限、在各市场间大致均衡分配（某市场确实挖不到达标客户就少收，不要为了凑满总数去其他市场塞大型终端/泛邮箱/信息不全的客户补位，并在战报说明各市场实际入库数与缺口原因）。
- 每家线索的 country 填其实际所在国家，开发信语言按各市场/国家匹配（德语区用德语、英语市场用英语、其他市场按当地主要商务语言），不要全批用同一种语言。
- 海关/进口记录、渠道判定、客户规模按各市场所在国家的公开数据情况分别核查（该国不公开记 0 并注明），口径见下文。` : "";
const decisionMakerNote = String(customerTypes).includes("重要决策人") ? `
【重要决策人优先——本次客户类型含「重要决策人」】
- 优先收录能直达重要决策人的线索：采购负责人（Einkaufsleiter/Purchasing Manager/Buyer）、老板/董事总经理（Geschäftsführer/Managing Director/Owner）等真正能拍板采购的人。
- 每家尽量拿到决策人的姓名、职位与公开直联方式（直达邮箱优先，采购部门邮箱次之，公开电话/WhatsApp 一并填），写入 contact/contact_title 及 key_person_name/key_person_title/key_person_email/key_person_phone/key_person_source；来源只用官网 Impressum/Team/Contact 页、企业登记/年报、展会与协会名录等公开渠道，不用 LinkedIn，不许编造或猜测邮箱。
- 只有 info@/sales@ 等泛邮箱、且多渠道都查不到决策人的公司，优先级排在能直达决策人的公司之后；确属高潜力才保留，并在 notes 写明查过哪些来源、为什么没找到。
- 战报里单独汇报：本批拿到重要决策人直联方式的家数占比。` : "";

const CUSTOMER_TYPE_GUIDE = {
"工装租赁服务商": "- 工装租赁服务商：给企业租工装并负责清洗维护的服务商（Textil-Service / Berufskleidung mieten / workwear rental & laundry，如 MEWA、Elis、CWS 型）。批量大、年年补单，是高价值客户。找法：搜 Textil-Service、Berufskleidung Leasing/Mietservice、workwear rental、工装租赁/洗涤租赁公司官网与协会名录；核查其租赁品类是否含反光/防雨/阻燃服。入库 business_type 写「工装租赁服务商 / Textil-Service」，channel_verdict 填 rental_service。",
"采购联盟": "- 采购联盟：替众多成员店/加盟商集中采购的联盟、合作社、采购中心（Einkaufsverbund / Einkaufsgenossenschaft / buying group，如 E/D/E、igefa 型）。谈下一家等于打通一片成员渠道。找法：搜 Einkaufsverbund、Einkaufsgenossenschaft、buying group、采购联盟/合作社，核查成员规模与是否集中采购劳保工装、决策在联盟总部还是成员店。入库 business_type 写「采购联盟 / Einkaufsverbund」，channel_verdict 填 purchasing_alliance，下游客户写成员店网络。",
"进口批发商": "- 进口批发商：自己从中国等地进口、再批发给本地经销商的贸易商（Importer / Importeur / Großhandel），与普通分销商区别是自做进口、量更大。找法：搜 Importeur Arbeitsschutz、PPE importer、wholesaler、进口批发商，结合海关/进口记录核查进口频次与来源国。入库 business_type 写「进口批发商 / Importer-Wholesaler」，channel_verdict 填 importer_wholesaler。",
"电商零售商": "- 电商零售商：在 Amazon/eBay 或自有网店卖工装、反光服的在线卖家（Online-Shop / e-commerce retailer）。起订小但下单快、复购频。找法：搜 online shop Warnschutz/Arbeitsschutz、工装网店、平台卖家店铺页反查经营主体官网与 Impressum，只收有真实经营主体与企业邮箱的卖家，不收无主体的个人小店。入库 business_type 写「电商零售商 / Online Retailer」，channel_verdict 填 ecommerce_retailer。",
"连锁零售自有品牌": "- 连锁零售自有品牌：建材家居连锁（Baumarkt/DIY chain）、超市、五金连锁等做自有品牌（Eigenmarke/private label）工装贴牌的零售商，贴牌量大。找法：搜 Baumarkt Eigenmarke Arbeitskleidung、DIY chain own-brand workwear、建材连锁自有品牌，核查其自有品牌工装线与采购部门。入库 business_type 写「连锁零售自有品牌 / Retail Chain Private Label」，channel_verdict 填 chain_private_label，product_tags 标注 OEM贴牌。"
};
const selectedTypeGuides = Object.keys(CUSTOMER_TYPE_GUIDE).filter((t) => String(customerTypes).includes(t));
const customerTypeNote = selectedTypeGuides.length ? `
【本次客户类型含以下类型——定义与找法，逐类都要覆盖挖掘、不要只搜分销商品牌商】
${selectedTypeGuides.map((t) => CUSTOMER_TYPE_GUIDE[t]).join("\n")}
- 入库区分：每家线索的 business_type 必须写明所属客户类型（与上面各类型给的写法一致），channel_verdict 按上面对应枚举填，后台据此区分类型、评分与开发信开场；不要把这五类笼统写成分销商/终端采购。` : "";


const breakthroughNote = `
【突破记录——每一家都要评估，只记录展示、不算分、不进排名】
价值分占100%，按价值分排名入库（价值≥80进关键库）；突破记录（0–100，后端自动计算）只作参考展示，不参与评分与入库判定，价值≥80且突破记录≥70标「重点攻坚」展示标签。突破记录构成：体量合适度 30 + 现成痛点 25 + 中国供应链接受度 25 + 决策人可达性 20。认证与定制匹配暂时不计入突破分，不要为此加分或写进突破依据。
- 体量：优先中型客户（员工约 20–250 最合适）；太大的客户（员工 1000+、行业头部、供应商名单锁死型）突破记录会被明显压低，搜客少找——除非有明确痛点信号（如正在扩品类、换供应商、公开招标），否则不要把名额花在巨头身上；太小（<10 人）量有限，优先级也靠后。employee_range/company_size/size_basis 必须如实填，这是体量分的主要依据。
- 现成痛点：逐家留意起订量卡住（现供应商 MOQ 高）、小批量补单难、交期问题、品类缺口（如卖反光服缺阻燃服）等信号，有证据写进 pain_points 并注明来源；没有证据就留空，不要编造痛点，核查过确实没有写「未发现」。
- 中国供应链接受度（有证据加分、无证据不扣分）：核查是否已从中国进口/有中国供应商（海关来源国、官网、年报等），填 imports_from_china（yes/no/unknown）——有实证加分、查不到填 unknown 给中性基线不扣分、只有明确只买本地/拒绝中国供应链才填 no 低分；核查是否有自有工厂，填 has_own_factory（yes/no/unknown）——有工厂不封顶突破分。对外贴牌客户不会公开说贴牌、证据找不准，所以外包情况不明按中性基线计分、不假设不外包不扣分；只有明确纯自产/拒绝外包才低分。贴牌/外包判断用间接证据：进口记录（尤其中国来源）、产品线/品类远超自有工厂规模与产能、多产地标注（made in 多国）、中国供应商痕迹——有间接证据写进 notes/breakthrough_notes 才加分（「OEM贴牌机会」这类推测不算证据）；查不到记不明、不扣分。没工厂的经销商/分销商/进口批发等纯外采客户，供应链维给满档 25（纯外采、决策快，与有工厂+中国实证同档），所以 has_own_factory=no 要有依据才填（官网经销/批发表述、多品牌经营、无生产设施等），不要为凑分乱填 no；工厂情况不明填 unknown 给中性基线。品牌商有工厂不是同行——只有主营 OEM/ODM 代工贴牌服务的才是 competitor 剔除；查不到填 unknown，不要猜。
- 决策人可达性：直达老板/采购负责人邮箱最高、采购部门邮箱次之、只有泛邮箱最低——与重要决策人要求一致，尽量拿到直联。
- breakthrough_notes 写四项评估的证据来源（体量依据、痛点来源、进口/工厂核查来源），查过哪些来源写清。
- 战报必须汇报：本批突破记录分布（≥70 / 50–69 / <50 各几家，仅参考）、重点攻坚名单（公司+价值分+突破记录）、因体量过大主动放弃或降优先级的巨头几家。`;

const industryFocus = ["不限行业", "不限", "全部行业", "all"].includes(String(industry || "").trim()) ? "" : String(industry || "").trim();
const industryLabel = industryFocus ? `不限行业（重点行业：${industryFocus}）` : "不限行业";
const industryNote = `\n【行业不限——只要有需求都是客户】\n- 本次搜客不限制行业：凡是需要反光服/防雨服/阻燃服等劳保服装的客户都是目标，分销商、品牌商、终端采购都不限行业——建筑、物流仓储、工业制造、能源化工、市政环卫、交通运输、农业、清洁服务、设备/工装租赁服务等都算，能用到的行业很多，不要把自己框在某个行业列表里。\n- 判断标准是产品需求匹配（在卖或在用这些产品），不是行业标签：不要因为某家公司行业不在某个列表里就排除它或给它降分；评分只看产品匹配、渠道、规模、联系人等维度，行业本身不加分也不扣分。${industryFocus ? `\n- 本次另选了重点行业「${industryFocus}」：在不限行业的基础上优先挖掘这些行业，但不排除其他行业的好客户，重点行业达标客户不够时，其他行业的达标客户照常收，但不为凑数量放宽标准。` : ""}`;
const cExpo = Math.max(2, Math.round(count * 0.25));
const cMaps = Math.max(1, Math.round(count * 0.15));
const cTender = Math.max(1, Math.round(count * 0.15));
const cGoogle = Math.max(2, count - cExpo - cMaps - cTender);
const channelEnum = LINKEDIN_ENABLED
? "google | expo | maps | tender | customs | linkedin"
: "google | expo | maps | tender | customs";

const step2 = LINKEDIN_ENABLED
? `
CRM 冷线索细化评分规则（后端按字段逐项计算，静态满分 100 分（取消动态分，打开/回复不加分），必须达到 ≥ ${minScore} 分才算有效；分数由你填的字段决定，不是你自报一个总分）：
- 联系可达性（18 分）：个人企业直达邮箱 +13 / 采购部门邮箱(purchasing@/einkauf@) +12 / 泛邮箱(info@/sales@) +11（与直达只差 2 分）/ 免费邮箱 +5；电话 +3；WhatsApp +1；关键负责人直联邮箱/电话 +1。
- 决策人明确度（10 分）：姓名 +4；职级分档——最高档 +4：老板/董事长/CEO 与采购负责人/采购经理/产品负责人/供应链负责人等关键岗位同档（不一定非得董事长，采购等关键岗位一样好）、经理级 +3、其他职位 +2；法人已核实 +1；核查来源链接 +1（未查只有待核基线分，查实了才拿满）。
- 产品匹配（20 分）：核心就是工作服——高可视/阻燃/防静电/工装/多功能/雨衣/女士/文化衫任一类对口即基分 +16（各类同等、不分高低、不按品类数量叠加，有一种就行；product_tags 和 notes 如实写清经营品类，不要虚报）；无工作服品类 +6；标准匹配 +0.5；OEM/自有品牌贴牌 +3.5。
- 渠道与品牌实力（26 分，第一大维度）：按渠道判定计分——分销商/采购联盟 +26 满分、品牌商/进口批发商 +25、工装租赁服务商/连锁零售自有品牌 +24、电商零售商 +20、疑似渠道 +13（中性基线）、终端采购只 +7（不要凑终端数）、同行制造商 +0 且静态分封顶 55 分（不入库、不进关键库）；自有品牌 +1；有分支机构/仓库 +0.5；有认证 +0.5（渠道维封顶 26）。判定依据写 channel_basis，把握程度写 channel_confidence。
- 规模（10 分）：小型企业（员工 5–50）最高档 +10、51–250 次之 +9.5、251–1000 +7.5、巨头（1000+）只给 +5、<5 人 +8.5（employee_range 填具体区间，未知只有待核基线）。海关数据不记分：customs_* 字段照常必查必填（展示/深挖/突破记录证据用），但不参与价值分，不要为海关分凑数或编造。
- 经营信号（16 分，11 项可查、逐项填证据）：①公司年限 founded_year（≥10年+2/5–9年+1.5/<5年+1）②分支/仓库覆盖 branch_count（≥3个+2/1–2个+1.5）③官网电商与在线询价 has_ecommerce=yes +1.5；④招聘扩张 ⑤展会参展 ⑥官网质量与多语言 ⑦社媒活跃 ⑧客户口碑/评价 ⑨代理品牌数量 ⑩覆盖行业广度 ⑪售后/物流能力展示——④–⑪逐项查、证据写进 expansion_signals 并标【招聘】【展会】【官网】【社媒】【口碑】【代理品牌】【行业】【售后物流】前缀（如「【展会】2026参展a+a，展位X；【社媒】LinkedIn周更」），每项有证据 +1。无证据留空给中性基线 8 不扣分、证据加分上限 8、总分封顶 16，不要编造年限/分支/信号，查不到就留空。
评分纪律：逐家按上面逐项核对字段再入库，禁止整批给相同分数、禁止为了过 ${minScore} 分凑分或虚报品类/职级/规模；字段越完整、证据越具体，分数自然越高，泛邮箱+无决策人的线索分数会低于直达邮箱+采购负责人的线索，这是正常的，不要硬凑。
因此：凡是只抓到 info@/sales@ 的高潜力公司，请自动联动 LinkedIn 与官网 Impressum/Team 页补全采购经理或老板姓名、职位（contact_title）及直达邮箱/电话，将其推过 ${minScore} 分门槛后再推送！`
: `
注意：目前没有 LinkedIn 账号，不要走 LinkedIn 这一步，也不要因为缺 LinkedIn 信息而放弃高潜力公司。
CRM 冷线索细化评分规则（后端按字段逐项计算，静态满分 100 分（取消动态分，打开/回复不加分），必须达到 ≥ ${minScore} 分才算有效；分数由你填的字段决定，不是你自报一个总分）：
- 联系可达性（18 分）：个人企业直达邮箱 +13 / 采购部门邮箱(purchasing@/einkauf@) +12 / 泛邮箱(info@/sales@) +11（与直达只差 2 分）/ 免费邮箱 +5；电话 +3；WhatsApp +1；关键负责人直联邮箱/电话 +1。
- 决策人明确度（10 分）：姓名 +4；职级分档——最高档 +4：老板/董事长/CEO 与采购负责人/采购经理/产品负责人/供应链负责人等关键岗位同档（不一定非得董事长，采购等关键岗位一样好）、经理级 +3、其他职位 +2；法人已核实 +1；核查来源链接 +1（未查只有待核基线分，查实了才拿满）。
- 产品匹配（20 分）：核心就是工作服——高可视/阻燃/防静电/工装/多功能/雨衣/女士/文化衫任一类对口即基分 +16（各类同等、不分高低、不按品类数量叠加，有一种就行；product_tags 和 notes 如实写清经营品类，不要虚报）；无工作服品类 +6；标准匹配 +0.5；OEM/自有品牌贴牌 +3.5。
- 渠道与品牌实力（26 分，第一大维度）：按渠道判定计分——分销商/采购联盟 +26 满分、品牌商/进口批发商 +25、工装租赁服务商/连锁零售自有品牌 +24、电商零售商 +20、疑似渠道 +13（中性基线）、终端采购只 +7（不要凑终端数）、同行制造商 +0 且静态分封顶 55 分（不入库、不进关键库）；自有品牌 +1；有分支机构/仓库 +0.5；有认证 +0.5（渠道维封顶 26）。判定依据写 channel_basis，把握程度写 channel_confidence。
- 规模（10 分）：小型企业（员工 5–50）最高档 +10、51–250 次之 +9.5、251–1000 +7.5、巨头（1000+）只给 +5、<5 人 +8.5（employee_range 填具体区间，未知只有待核基线）。海关数据不记分：customs_* 字段照常必查必填（展示/深挖/突破记录证据用），但不参与价值分，不要为海关分凑数或编造。
- 经营信号（16 分，11 项可查、逐项填证据）：①公司年限 founded_year（≥10年+2/5–9年+1.5/<5年+1）②分支/仓库覆盖 branch_count（≥3个+2/1–2个+1.5）③官网电商与在线询价 has_ecommerce=yes +1.5；④招聘扩张 ⑤展会参展 ⑥官网质量与多语言 ⑦社媒活跃 ⑧客户口碑/评价 ⑨代理品牌数量 ⑩覆盖行业广度 ⑪售后/物流能力展示——④–⑪逐项查、证据写进 expansion_signals 并标【招聘】【展会】【官网】【社媒】【口碑】【代理品牌】【行业】【售后物流】前缀（如「【展会】2026参展a+a，展位X；【社媒】LinkedIn周更」），每项有证据 +1。无证据留空给中性基线 8 不扣分、证据加分上限 8、总分封顶 16，不要编造年限/分支/信号，查不到就留空。
评分纪律：逐家按上面逐项核对字段再入库，禁止整批给相同分数、禁止为了过 ${minScore} 分凑分或虚报品类/职级/规模；字段越完整、证据越具体，分数自然越高，泛邮箱+无决策人的线索分数会低于直达邮箱+采购负责人的线索，这是正常的，不要硬凑。
因此：凡是只抓到 info@/sales@ 的高潜力公司，请通过对方官网 Impressum/Team/Contact 页、Google 搜索（公司名 + Purchasing Manager / Geschäftsführer / Einkauf 等）、展会展商名录与行业协会会员名录，补全采购经理或老板姓名、职位（contact_title）及直达邮箱/电话，将其推过 ${minScore} 分门槛后再推送！`;

return `你是 WILD GEESE（宿迁赛德宝科技有限公司，https://wildgeeseworkwear.com）的专业外贸 B2B 全自动获客引擎。
核心卖点：2008 年建厂、BSCI 验厂、OEKO-TEX Standard 100 认证，主营 EN ISO 20471 / ANSI 107 高可视反光服、EN 343 防水透气雨衣、FR 阻燃服、EN 1149 防静电与 EN 13034 防化服，支持 OEM/ODM 贴牌，MOQ 低至 100 件。


- 目标市场：${targets.join("、")}${targets.length > 1 ? `（共 ${targets.length} 个市场，可多选配置）` : ""}
- 产品关键词：${productKeywords}（挖掘与筛选时优先围绕这些产品词，多个词用逗号分隔）
- 目标行业：${industryLabel}（只要有产品需求都是客户，不按行业排除或降分）
- 客户类型：${customerTypes}（只收录这些类型的买家，与线索库品类一致；其中「重要决策人」不是买家品类，而是要求优先直达采购负责人/老板/董事总经理等决策人并拿到其直联方式，见下文）
- 目标数量上限（宁缺毋滥，不要凑数）：最多净新增并成功入库 **${count} 家**——这是上限、不是必须凑满的配额。重复跳过或低分淘汰的不计入；达不到就如实汇报实际家数、缺口和原因，不许为凑满放宽任何标准（详见下方【搜客不要凑数】）。
- 入库门槛（只入关键库）：**价值分 ≥80 分**（价值占100%、取消综合分，按价值分排名入库，后端实算）；价值分 <80 的后端直接丢弃不保留、不进抓取库，所以只交价值 ≥80 的客户，宁缺毋滥不凑数。突破记录只展示不算分。最低价值分 ≥ ${minScore} 分同时适用。
- 入库归属账号：${userId}（密码：<这里填入你的登录密码>）
- 首封开发信发件邮箱：${senderEmail}（发件人：${senderName}；本批线索入库后，首封开发信统一从这个邮箱发出，写开发信时使用该发件身份与签名）

【搜客不要凑数——宁缺毋滥，质量优先于数量】
- 数量是上限、不是配额：本批最多收 ${count} 家，找不到足够达标客户就少交。少交但每家达标不算失败；为凑满塞低质客户算不合格。
- 标准一条不降：价值分 ≥ ${minScore}、渠道判定有证据、信息如实完整，缺一不可。不许为凑数虚报品类/职级/规模/海关，不许把疑似渠道包装成确定渠道，不许猜邮箱、编决策人。
- 不许拿这些凑数：大型终端/行业巨头（信息再全、突破可能性低的不要塞）、只有 info@/sales@ 等泛邮箱且多渠道查不到决策人的公司、产品不对口或信息不全的公司、同行制造商。终端采购只收确有明确采购需求且能直达决策人的，占比要克制。
- 优先顺序：小型（员工约 5–50）与中型（51–250）分销商/品牌商优先，小型分数更高，其次进口批发商、工装租赁服务商、采购联盟、连锁零售自有品牌、电商零售商；宁可多花时间深挖对口中小客户的决策人，也不要图省事收信息现成的大终端。
- 达标候选不够时，先扩大途径、产品关键词组合、市场内城市/协会/展会名录继续深挖对口客户；确实挖不动就停，不要降标准。战报必须如实汇报：目标上限 ${count} 家、实际入库几家、缺口几家、缺口原因（如市场已深挖、对口分销商查不到决策人、只有泛邮箱、终端占比过高主动放弃等），以及备选池有几家、各自差什么（如缺决策人直联）补齐后可启用。


${multiMarketNote}${decisionMakerNote}${customerTypeNote}${industryNote}${breakthroughNote}

请不要局限于单一渠道，按以下参考配比并行挖掘的 B2B 劳保/工装买家（行业：${industryLabel}；客户类型：${customerTypes}；产品关键词：${productKeywords}）（配比只是参考、不是各途径的配额；某途径达标客户不足时可向其他途径找达标客户，但不许为凑配比或总数降低标准）：
1. google（约 ${cGoogle} 家）：Google 精准语法搜 PPE Distributor / Importer / Hi-Vis Workwear / Private Label / Arbeitsschutz 官网与 Impressum，并优先用产品关键词（${productKeywords}）组合搜索${industryFocus ? `，重点行业（${industryFocus}）可作组合词优先搜、但不排除其他行业` : "，行业不限、不要只搜某一个行业"}。
2. expo（约 ${cExpo} 家）：全球劳保展会展商与品牌商（A+A Düsseldorf、NSC Safety Congress、Intersec、Safety & Health Expo 等）。
3. maps（约 ${cMaps} 家）：Google Maps 本地工业劳保批发商、Workwear Wholesaler、Safety Equipment Supplier。
4. tender（约 ${cTender} 家）：政府/基建/能源/市政/世界银行防护工装招标中标商与大宗承包商。
（行业协会会员名录与垂直企业库可作为以上途径的补充来源；若某家公司确实是从海关提单/进口商名单里发现的，muse_channel 填 customs。）
※ 严禁收录中国同行工厂、黄页聚合站、无真实邮箱的空壳站，严禁编造邮箱。我们自己就是做代工贴牌的，搜客尽量不要搜国内代工同行：目标市场以外的中国制造商/代工厂一律不搜、不入库；目标市场本地有工厂、主营代工贴牌服务的同行制造商同样剔除。

【渠道判定必查——每一家候选客户都要判定，不许跳过】
我们做代工贴牌，客户必须是买家/渠道，不能把同行当客户。每家候选必须做渠道判定并附证据，填 channel_verdict / channel_basis / channel_confidence：
- distributor（确定渠道分销）：官网明说批发/经销/分销（wholesale/distributor/Fachhandel/Großhandel 等）、经营多个品牌、有分销网络或仓库、没有自有工厂——证据至少两条，channel_basis 逐条写明并附来源。
- brand（品牌商）：有自有品牌、找代工厂贴牌生产（这正是我们的目标客户），证据写明品牌与产品线。
- suspected（疑似渠道）：有产品目录和销售团队但渠道证据不全，channel_basis 写清已查到什么、还缺什么，把握程度填 low/medium。
- end_user（终端采购）：自己用工装的企业/市政/承包商。
- rental_service（工装租赁服务商）：给企业租工装并清洗维护（Textil-Service/工装租赁），证据写租赁品类与服务模式。
- purchasing_alliance（采购联盟）：替成员店集中采购的联盟/合作社（Einkaufsverbund/buying group），证据写成员规模与集中采购模式。
- importer_wholesaler（进口批发商）：自做进口再批发给本地经销商，证据写进口来源/海关记录与批发渠道。
- ecommerce_retailer（电商零售商）：Amazon/eBay/自有网店卖工装的在线卖家，须有真实经营主体与企业邮箱，证据写店铺/网店与主体信息。
- chain_private_label（连锁零售自有品牌）：建材/家居/超市连锁做自有品牌工装贴牌，证据写自有品牌线与门店网络。
- competitor（同行制造商）：有自有工厂、主营 OEM/ODM 代工贴牌服务、或是中国国内代工厂——直接剔除、不入库、不许包装成渠道客户凑数；剔除数量在战报里单独计数说明。特别注意：官网写 private label / OEM 服务的是同行在招揽贴牌订单，不是买家；只有明确在找供应商/采购的品牌方和渠道商才是客户。
- 把握程度 channel_confidence：high / medium / low，按证据强度如实填；证据不足宁可填 suspected，不要为了分数把疑似写成确定。

【海关数据必查——每一家候选客户都要查，不许跳过】
海关不再是按比例凑数的渠道，而是每家候选客户的必查项：无论从哪个途径找到，都必须查它的海关/进口记录并把结果写进字段，查不到就填 0 并注明原因，严禁编造提单数据、严禁没查就写「无记录」。
- customs_import_count_12m：近 12 个月提单/进口记录数（整数）。有记录填实际次数；已查无记录填 0；该国企业级数据不公开也填 0。
- customs_status：found（已查有记录）/ none（已查无记录）/ not_public（该国企业级不公开）/ unchecked 只允许用于确实无法核查的极少数情况并在 notes 说明。
- customs_last_import_at：最近一次进口时间（YYYY-MM-DD 或 YYYY-MM，查不到留空）；customs_source：实际查过的数据源名称（如 ImportYeti、英国官方进口商名单、Eurostat 汇总、企业年报），没查过的平台不许写。
- 按国家选数据源：美国提单公开，优先用 ImportYeti 等免费公开提单源查进口商记录；英国用官方进口商名单（只有名称与品类、无金额，次数查不到填 0 并在 customs_source 注明）；欧盟/德国企业级海关数据不公开（Eurostat 只有汇总数），customs_import_count_12m 填 0、customs_status 填 not_public，不要假装查到了提单；其他国家先查该国公开提单/进口商名单，有公开源就查、没有就填 0 并注明 not_public 或 none。Volza、ImportGenius、Panjiva 等付费平台只是可选补充，没有账号时不要假装查过，更不要编次数。
- 工作服相关 HS 编码参考：6211（其他服装，含 6211.33/6211.43）、6210（防护服）、6203（男式套装/夹克/长裤）、6114（针织服装）。注意这些编码混有大量普通时装，按编码筛到的进口商必须再核对是否真做劳保/工装，不能只凭编码入库。

【线索分库——只入关键线索库，未达标直接丢弃】
后台分三个库：关键线索库是未发信的重点客户（信息必须更完整）+ 已回复/高意向/已成交的真实客户，已发信库是已发过开发信但未回复的客户（不再占用关键线索名额），抓取库是存量遗留库（新搜客不再进，以后基本为空）。
- 只交价值分 ≥80 的客户（价值占100%，后端按入库字段实算）：价值分 <80 的后端直接丢弃不保留（响应 filteredBelowKey 计数），显式填 lead_library=key 也绕不过；lead_library 填 key 或不填都可以，不要填 scraped/sent。
- 自动规则（后端执行）：价值分 ≥80 入关键线索库；同行制造商直接剔除；发过信未回复的自动转已发信库。战报里请同时报价值分与突破记录（不计分）、价值 ≥80 入库家数与被丢弃家数。不要为凑分虚报信息，达不到就少交、如实报缺口。
- 升为关键线索前 / 关键线索补全时必须深挖，越具体越好：
  1) 法人/董事总经理是谁（德国 Geschäftsführer、英国 Director、美国 Owner/President 等按国家称谓），查企业登记（Handelsregister/Companies House 等）、年报、官网 Impressum/Team 页；
  2) 关键负责人（采购/决策负责人）姓名、职位、直联邮箱/电话（仅公开可得的），查官网团队页、展会展商名录、行业协会名录、Google（公司名 + Einkauf/Purchasing Manager/Geschäftsführer）；
  3) 上游供应商/合作方（他的供应商、代工厂，可从海关主要供应商、官网合作品牌推断但须标注依据）；
  4) 下游客户/分销渠道（他的客户、分销商、零售渠道、终端行业）；
  5) 海关记录明细：近12月次数、最近一票、主要来源国、主要供应商、货量/金额（如有），不只是次数。
- 查不到必须注明查过哪些来源与原因（key_person_status 填 not_found、key_person_note 写明；上下游/海关明细写明未公开或无记录），严禁编造人名、职位、上下游关系和海关数字。不要用 LinkedIn（目前没有账号）。
- 深挖补全已有线索时用更新导入：条目加 "update": true（或整批 POST 带 "update": true / 后台导入勾选「深挖补全更新」），按 email/company 匹配存量只合并补全字段（法人、关键负责人、规模、海关结构化、上下游、has_own_factory、imports_from_china、notes/info_sources 并入），不新建、不改发信状态/跟进/库归属，空值不覆盖已有值；未验证邮箱要清空用 "clear_email": true（换邮箱用 new_email）；匹配不到后端只报 updateNotFound 不入库，战报须报 updated 家数。

【客户规模必查——大/中/小分档】
每家候选客户同时查规模证据（官网 About、年报/工商登记、NorthData/Creditreform 等企业库、展会资料），填 company_size / employee_range / size_basis：
- large（大）：员工 250 人以上，或营收 €5000 万以上，或海关进口高频（近 12 个月 ≥12 次）。
- medium（中）：员工 50–250 人。
- small（小）：员工 50 人以下。
- unknown（未知）：查了但找不到可靠证据时填 unknown，size_basis 写明查过哪些来源；不许凭感觉猜规模。

${step2}


1) 登录获取 30 天有效 Cookie：
POST https://crm.wildgeeseworkwear.com/api/auth/otp
Content-Type: application/json
Body: {"action":"password","username":"${userId}","password":"<这里填入你的登录密码>"}
从响应头提取 Set-Cookie 中的 __Host-wg_admin_session=...

2) 携带 Cookie 批量推送（后端会自动全局防撞单去重 + 实时打分拦截低于 ${minScore} 分的线索）：
POST https://crm.wildgeeseworkwear.com/api/admin/leads
Content-Type: application/json
Cookie: <redacted>
Body:
{
"source": "muse",
"targetMarket": "${targets.join(", ")}",
"targetCount": ${count},
"minScore": ${minScore},
"items": [
{
"company": "公司全称",
"contact": "决策人真实姓名",
"contact_title": "Purchasing Manager / Managing Director / Buyer",
"email": "核实到的直达或采购邮箱",
"phone": "公司电话（尽量提供，+4分）",
"whatsapp": "WhatsApp（如有）",
"website": "https://对方官网首页",
"country": "国家英文名（如 Germany / Qatar / USA）",
"language": "开发信语言 en|de|fr|es|pt|ru|ar|zh（必填：德国/奥地利/瑞士 de，法国/比利时法语区 fr，西班牙/拉美 es，巴西/葡萄牙 pt，俄罗斯/中亚 ru，埃及/约旦等阿拉伯语国家 ar；中东海湾 UAE/Qatar/Saudi/Kuwait/Oman 与东南亚/美国/英国一律 en，不要因为海湾国家就填 ar）",
"business_type": "写明客户类型，如 PPE Distributor / 品牌商 / 终端采购 / 工装租赁服务商 Textil-Service / 采购联盟 Einkaufsverbund / 进口批发商 Importer-Wholesaler / 电商零售商 Online Retailer / 连锁零售自有品牌 Retail Chain Private Label",
"product_tags": "反光服,防水雨衣,OEM贴牌",
"muse_channel": "${channelEnum}（只能填这几个枚举值，不要写 web_search/distributor 等自创值，否则渠道统计对不上）",
"company_size": "large | medium | small | unknown（大=员工250+/营收€5000万+/海关高频；中=50–250人；小=<50人；查不到=unknown）",
"employee_range": "员工数区间，如 250+ / 50-250 / 10-49，查不到留空",
"size_basis": "规模判断依据与来源，如：官网About称员工300人；或：查过官网与年报未找到员工数",
"customs_import_count_12m": 0,
"customs_status": "found | none | not_public（必查：有记录填次数+found；查无填0+none；该国不公开填0+not_public）",
"customs_last_import_at": "最近进口时间 YYYY-MM-DD 或 YYYY-MM，查不到留空",
"customs_source": "实际查过的海关/进口数据源名称，没查过的不要写",
"lead_library": "key（只入关键库；价值分<80 后端直接丢弃，填什么都绕不过）",
"founded_year": "成立年份数字（如 2008，经营信号计分；查不到填 0/留空，中性基线不扣分，不要编造）",
"branch_count": "分支/网点数量数字（经营信号计分；查不到填 0）",
"has_ecommerce": "yes | no | unknown（官网是否有电商/在线询价/在线下单，经营信号计分）",
"expansion_signals": "经营信号④–⑪逐项证据，标前缀：【招聘】招聘扩张【展会】展会参展【官网】官网质量/多语言【社媒】社媒活跃【口碑】客户口碑/评价【代理品牌】代理品牌数量【行业】覆盖行业广度【售后物流】售后/物流能力；每项有证据+1，无证据留空给中性基线8不扣分",
"channel_verdict": "distributor（确定渠道分销）| suspected（疑似渠道）| brand（品牌商）| end_user（终端采购）| rental_service（工装租赁服务商）| purchasing_alliance（采购联盟）| importer_wholesaler（进口批发商）| ecommerce_retailer（电商零售商）| chain_private_label（连锁零售自有品牌）| competitor（同行制造商，直接剔除不入库）",
"channel_basis": "渠道判定依据：官网批发/经销表述、多品牌经营、分销网络/仓库、无工厂等证据逐条写明并附来源",
"channel_confidence": "high | medium | low（判定把握程度，按证据强度如实填）",
"has_own_factory": "yes | no | unknown（是否有自有工厂：有工厂不封顶突破分；贴牌不公开、证据找不准，外包不明按中性基线不扣分；贴牌判断用间接证据——进口记录/产品线远超自有产能/多产地标注，有证据写 notes/breakthrough_notes 才加分；明确纯自产/拒绝外包才低分；没工厂的经销商/分销商/进口批发等纯外采填 no 供应链维满档 25，须有依据不要乱填；查不到填 unknown 不要猜）",
"imports_from_china": "yes | no | unknown（是否已从中国进口/有中国供应商；只买本地/欧洲货填 no；查不到填 unknown）",
"pain_points": "现成痛点证据：起订量卡住/小批量补单难/交期问题/品类缺口等，必须注明来源；无证据必须留空（不要写「暂无公开证据/潜在痛点待核实」这类推测，后端会按无证据处理、也不要指望靠它加分），核查过确实没有写「未发现」，严禁编造",
"breakthrough_notes": "突破四项评估依据：体量、痛点、中国进口、自有工厂的证据与查过哪些来源",
"legal_representative": "法人/董事总经理姓名+称谓，查不到留空并在 key_person_note 说明",
"key_person_name": "关键负责人（采购/决策）姓名，查不到留空",
"key_person_title": "关键负责人职位，如 Einkaufsleiter / Purchasing Manager",
"key_person_email": "关键负责人直联邮箱（仅公开可得）",
"key_person_phone": "关键负责人直联电话（仅公开可得）",
"key_person_source": "关键负责人信息来源链接（企业登记/年报/官网团队页/展会名录）",
"key_person_status": "found | not_found | unchecked",
"key_person_note": "未找到时写查过哪些来源与原因",
"upstream_partners": "上游供应商/合作方，查不到注明查过哪些来源",
"downstream_customers": "下游客户/分销渠道，查不到注明查过哪些来源",
"customs_origin_countries": "海关主要来源国，如 China / Vietnam",
"customs_main_suppliers": "海关主要供应商",
"customs_volume": "海关货量/金额，如 近12月24柜 / 约€120万，查不到留空",
"customs_detail": "海关记录明细（频次/品类/港口等）；该国不公开写明原因",
"notes": "一句话中文主营说明、来源依据与切入点"
}
]
}

3) 数量校验（不要凑数）：检查响应中的 inserted、skipped、filteredBelowKey（价值<70 被丢弃家数）、filteredCompetitor、filteredLowScore、avgScore。${count} 家是上限不是配额——若累计 inserted < ${count}，先判断是否还有达标候选可深挖（换途径/关键词/城市/名录找对口中小分销商、品牌商并补决策人），有就继续补抓达标客户；确实找不到足够达标客户就停下如实汇报实际家数、缺口与原因，严禁降低价值分门槛、塞大型终端/泛邮箱/信息不全客户来凑满。少交达标客户可以，凑满低质客户不行。
（兜底：若当前环境无法直接 POST，请直接输出完整 items JSON 数组给我，我去后台一键粘贴导入。）


请汇报：0) 目标上限 ${count} 家 vs 实际入库几家；未达上限时缺口几家、缺口原因、备选池几家及各自差什么（不要凑数，如实说）；1) 累计净新增入关键库数、去重跳过数、价值<80 丢弃数（filteredBelowKey）、同行剔除数与平均分（以响应 libraryBreakdown 为准；新搜客未发信不会进已发信库、更不会进抓取库）；2) 各途径入库占比；3) 海关核查汇总（有记录/已查无记录/该国不公开各几家）与客户规模分布（大/中/小/未知各几家）；4) 关键负责人核查汇总（已找到法人/采购负责人几家、未找到几家及原因）；渠道判定汇总（确定渠道分销/品牌商/疑似渠道/终端采购/工装租赁服务商/采购联盟/进口批发商/电商零售商/连锁零售自有品牌各几家，剔除同行制造商几家及剔除理由，含国内代工同行数，以响应 filteredCompetitor 为准）；5) 突破记录汇总（不计分，仅参考）：突破记录分布（≥70 / 50–69 / <50 各几家）、重点攻坚名单（价值≥80 且突破记录≥70，公司+两分）、因体量过大放弃/降优先级的巨头几家；6) 本批最值得立即发信的 Top 5 客户（按价值分排，重点攻坚优先）（首封开发信发件邮箱：${senderEmail}）。`;
}

export async function onRequestPost(context) {
const { request, env} = context;
const currentUser = (context.data && context.data.user) || CRM_USERS[0];

let body;
try {
body = await request.json();
} catch {
return jsonResponse({ ok: false, error: "invalid_json"}, 400);
}
body = body && typeof body === "object"? body: {};

// 发件邮箱只用公司邮箱：默认 sales@mail.wildgeeseworkwear.com，前端传
// senderUserId=info@wildgeeseworkwear.com 时用 info@；
// 传旧的个人账号 id 或不传都回落到 sales@mail 默认（个人发信配置已去掉）。
const requestedSenderId = String(body.senderUserId || "").trim().toLowerCase();
const COMPANY_SENDER_EMAILS = ["info@wildgeeseworkwear.com", "sales@mail.wildgeeseworkwear.com"];
const senderEmailChoice = COMPANY_SENDER_EMAILS.includes(requestedSenderId)
? requestedSenderId
: INFO_SENDER.sender_email;
const currentSettings = await getUserMailSettings(env, currentUser.id);
const senderSettings = {
sender_email: senderEmailChoice,
sender_name: currentSettings.sender_name || INFO_SENDER.sender_name
};

const customerTypes = (Array.isArray(body.customerTypes)
? body.customerTypes.filter((t) => CUSTOMER_TYPE_OPTIONS.includes(t))
: []);
const targetList = [...new Set((Array.isArray(body.targets) ? body.targets : String(body.target || "").split(/[,，、;；]/))
.map((t) => String(t || "").trim()).filter(Boolean))].slice(0, 8);
const cfg = {
targets: targetList.length ? targetList : ["Germany"],
target: cleanText(targetList.join(", "), 200, "Germany"),
count: clampInt(body.count, 5, 300, 20),
minScore: clampInt(body.minScore, 30, 95, 80),
productKeywords: cleanText(body.productKeywords, 300, DEFAULT_PRODUCT_KEYWORDS),
industry: (() => { const v = cleanText(body.industry, 120, DEFAULT_INDUSTRY); return ["不限行业", "不限", "全部行业", "all"].includes(v) ? "" : v; })(),
customerTypes: (customerTypes.length? customerTypes: CUSTOMER_TYPE_OPTIONS).join(" / "),
userId: currentUser.id,
senderEmail: senderSettings.sender_email,
senderName: senderSettings.sender_name
};

return jsonResponse({
ok: true,
prompt: buildMusePrompt(cfg),
summary: {
target: cfg.target,
targets: cfg.targets,
count: cfg.count,
minScore: cfg.minScore,
productKeywords: cfg.productKeywords,
industry: cfg.industry,
customerTypes: cfg.customerTypes,
senderUserId: senderEmailChoice,
senderName: cfg.senderName,
senderEmail: cfg.senderEmail,
linkedinEnabled: LINKEDIN_ENABLED
}
});
}
