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

const CUSTOMER_TYPE_OPTIONS = ["劳保分销商", "品牌商", "终端采购"];
const DEFAULT_PRODUCT_KEYWORDS = "hi-vis vest, hi-vis jacket, hi-vis hoodie, hi-vis rainwear, FR workwear";
const DEFAULT_INDUSTRY = "劳保用品";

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

const cGoogle = Math.max(2, Math.round(count * 0.35));
const cExpo = Math.max(2, Math.round(count * 0.25));
const cMaps = Math.max(1, Math.round(count * 0.15));
const cTender = Math.max(1, Math.round(count * 0.15));
const cCustoms = Math.max(1, count - cGoogle - cExpo - cMaps - cTender);
const channelEnum = LINKEDIN_ENABLED
? "google | expo | maps | tender | customs | linkedin"
: "google | expo | maps | tender | customs";

const step2 = LINKEDIN_ENABLED
? `
CRM 冷线索评分规则（静态满分 80 分，必须达到 ≥ ${minScore} 分才算有效）：
- 联系可达性（25 分）：个人企业直达邮箱 +18 / 采购部门邮箱(purchasing@/einkauf@) +14 / 泛邮箱(info@/sales@) +8 / 免费邮箱 +3；有电话或 WhatsApp +7。
- 决策人明确度（20 分）：有姓名+决策职级(Buyer/Purchasing Manager/MD/Owner/Geschäftsführer) +20；仅有姓名 +12。
- 业务与产品匹配（25 分）：核心劳保品类 +12；OEM/自有品牌贴牌 +8；B2B 经销商/进口商/中标商身份 +5。
- 市场与企业背书（10 分）：高价值市场 +5；有效独立官网/展会或招标背书 +5。
因此：凡是只抓到 info@/sales@ 的高潜力公司，请自动联动 LinkedIn 与官网 Impressum/Team 页补全采购经理或老板姓名、职位（contact_title）及直达邮箱/电话，将其推过 ${minScore} 分门槛后再推送！`
: `
注意：目前没有 LinkedIn 账号，不要走 LinkedIn 这一步，也不要因为缺 LinkedIn 信息而放弃高潜力公司。
CRM 冷线索评分规则（静态满分 80 分，必须达到 ≥ ${minScore} 分才算有效）：
- 联系可达性（25 分）：个人企业直达邮箱 +18 / 采购部门邮箱(purchasing@/einkauf@) +14 / 泛邮箱(info@/sales@) +8 / 免费邮箱 +3；有电话或 WhatsApp +7。
- 决策人明确度（20 分）：有姓名+决策职级(Buyer/Purchasing Manager/MD/Owner/Geschäftsführer) +20；仅有姓名 +12。
- 业务与产品匹配（25 分）：核心劳保品类 +12；OEM/自有品牌贴牌 +8；B2B 经销商/进口商/中标商身份 +5。
- 市场与企业背书（10 分）：高价值市场 +5；有效独立官网/展会或招标背书 +5。
因此：凡是只抓到 info@/sales@ 的高潜力公司，请通过对方官网 Impressum/Team/Contact 页、Google 搜索（公司名 + Purchasing Manager / Geschäftsführer / Einkauf 等）、展会展商名录与行业协会会员名录，补全采购经理或老板姓名、职位（contact_title）及直达邮箱/电话，将其推过 ${minScore} 分门槛后再推送！`;

return `你是 WILD GEESE（宿迁赛德宝科技有限公司，https://wildgeeseworkwear.com）的专业外贸 B2B 全自动获客引擎。
核心卖点：2008 年建厂、BSCI 验厂、OEKO-TEX Standard 100 认证，主营 EN ISO 20471 / ANSI 107 高可视反光服、EN 343 防水透气雨衣、FR 阻燃服、EN 1149 防静电与 EN 13034 防化服，支持 OEM/ODM 贴牌，MOQ 低至 100 件。


- 目标市场：${target}
- 产品关键词：${productKeywords}（挖掘与筛选时优先围绕这些产品词，多个词用逗号分隔）
- 目标行业：${industry}
- 客户类型：${customerTypes}（只收录这些类型的买家，与线索库品类一致）
- 达标数量（核心硬指标）：净新增并成功入库 **${count} 家**（重复跳过或低分淘汰的不计入达标数，若不够必须自动补抓！）
- 最低线索价值门槛：**≥ ${minScore} 分**（后端按 80 分冷线索画像自动质检，低于 ${minScore} 分会被拦截不入库）
- 入库归属账号：${userId}（密码：<这里填入你的登录密码>）
- 首封开发信发件邮箱：${senderEmail}（发件人：${senderName}；本批线索入库后，首封开发信统一从这个邮箱发出，写开发信时使用该发件身份与签名）


请不要局限于单一渠道，按以下参考配比并行挖掘的 B2B 劳保/工装买家（行业：${industry}；客户类型：${customerTypes}；产品关键词：${productKeywords}）（某途径不足时自动向其他途径补位）：
1. google（约 ${cGoogle} 家）：Google 精准语法搜 PPE Distributor / Importer / Hi-Vis Workwear / Private Label / Arbeitsschutz 官网与 Impressum，并优先用产品关键词（${productKeywords}）与目标行业（${industry}）组合搜索。
2. expo（约 ${cExpo} 家）：全球劳保展会展商与品牌商（A+A Düsseldorf、NSC Safety Congress、Intersec、Safety & Health Expo 等）。
3. maps（约 ${cMaps} 家）：Google Maps 本地工业劳保批发商、Workwear Wholesaler、Safety Equipment Supplier。
4. tender（约 ${cTender} 家）：政府/基建/能源/市政/世界银行防护工装招标中标商与大宗承包商。
5. customs（约 ${cCustoms} 家）：海关提单进口商、行业协会会员名录与垂直企业库。
※ 严禁收录中国同行工厂、黄页聚合站、无真实邮箱的空壳站，严禁编造邮箱。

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
"targetMarket": "${target}",
"targetCount": ${count},
"minScore": ${minScore},
"items": [
{
"company": "公司全称",
"contact": "决策人真实姓名",
"contact_title": "Purchasing Manager / Managing Director / Buyer",
"email": "核实到的直达或采购邮箱",
"phone": "公司电话（尽量提供，+7分）",
"whatsapp": "WhatsApp（如有）",
"website": "https://对方官网首页",
"country": "国家英文名（如 Germany / Qatar / USA）",
"business_type": "PPE Distributor / Importer / Private Label / Tender Winner",
"product_tags": "反光服,防水雨衣,OEM贴牌",
"muse_channel": "${channelEnum}",
"notes": "一句话中文主营说明、来源依据与切入点"
}
]
}

3) 达标校验：检查响应中的 inserted、skipped、filteredLowScore、avgScore。若累计 inserted < ${count}，请继续补抓并推送下一批，直到累计净新增达标数 ≥ ${count} 家才算完成任务！
（兜底：若当前环境无法直接 POST，请直接输出完整 items JSON 数组给我，我去后台一键粘贴导入。）


请汇报：1) 累计净新增入库数、去重跳过数、低分过滤数与平均分；2) 各途径入库占比；3) 本批最值得立即发信的 Top 5 A 级客户（首封开发信发件邮箱：${senderEmail}）。`;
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

// 发件邮箱默认用公司统一邮箱 info@wildgeeseworkwear.com（前端传 senderUserId="info"
// 或不传时都走 info@）；传具体账号 id 时改用该账号在「发信邮箱与签名」页保存的邮箱，
// 原有账号邮箱保留为可选项。传了不存在的账号时回落到 info@ 默认。
const requestedSenderId = String(body.senderUserId || "");
const senderUser = CRM_USERS.find((u) => u.id === requestedSenderId) || null;
const currentSettings = await getUserMailSettings(env, currentUser.id);
const senderSettings = senderUser
? await getUserMailSettings(env, senderUser.id)
: { sender_email: INFO_SENDER.sender_email, sender_name: currentSettings.sender_name || INFO_SENDER.sender_name };

const customerTypes = (Array.isArray(body.customerTypes)
? body.customerTypes.filter((t) => CUSTOMER_TYPE_OPTIONS.includes(t))
: []);
const cfg = {
target: cleanText(body.target, 80, "Germany"),
count: clampInt(body.count, 5, 300, 20),
minScore: clampInt(body.minScore, 30, 80, 65),
productKeywords: cleanText(body.productKeywords, 300, DEFAULT_PRODUCT_KEYWORDS),
industry: cleanText(body.industry, 80, DEFAULT_INDUSTRY),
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
count: cfg.count,
minScore: cfg.minScore,
productKeywords: cfg.productKeywords,
industry: cfg.industry,
customerTypes: cfg.customerTypes,
senderUserId: senderUser ? senderUser.id : INFO_SENDER.user_id,
senderName: cfg.senderName,
senderEmail: cfg.senderEmail,
linkedinEnabled: LINKEDIN_ENABLED
}
});
}
