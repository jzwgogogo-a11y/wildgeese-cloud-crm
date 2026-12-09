# WILD GEESE 云端经营与获客后台 · 对话交接（2026-12-09）

> 适用：新对话直接续接 `wildgeese-cloud-crm` 的后续迭代、维护与发布。  
> 安全声明：本文档**不含任何密码、Secret 或凭据**。

---

## 一、核心项目与线上状态

- **线上正式地址**：`https://crm.wildgeeseworkwear.com`（备用 `https://wildgeese-cloud-crm.pages.dev`）
- **本地仓库**：`F:\大雁跨境\wildgeese-cloud-crm`
- **GitHub 私有仓库**：`https://github.com/jzwgogogo-a11y/wildgeese-cloud-crm`（分支 `main`，最新提交 `8cfb276`，最新部署 `1fca7f69`）
- **架构定位**：与官网仓库 `F:\大雁跨境\website-new\new-wildgeese-website` **彻底解耦**，独立 Cloudflare Pages 部署（2 秒发布）；与官网共用 D1 数据库 `wg-site-db`、`MAILER`（`wg-mail-sender`）、R2 媒体桶 `wg-postiz-media`。
- **完整 6 大板块**：首页、询盘、获客线索（CRM）、网站数据、博客、订阅。

---

## 二、已上线功能清单

1. **双账号独立登录（权限一致，互不顶号）**：
   - `jiangziwen` / `蒋子文` / `jzw` → 校验 Cloudflare Secret `ADMIN_PASSWORD`
   - `chenbohan` / `陈波含` / `cbh` → 校验 Cloudflare Secret `CHENBOHAN_PASSWORD`
   - 两个 Secret 均已在 Cloudflare 配置生效，Session Cookie（`__Host-wg_admin_session`）有效期 30 天。
2. **D1 数据与迁移（均已在远端 `wg-site-db` 执行完成）**：
   - `0006_crm_leads_and_outreach.sql`：`crm_leads`、`crm_email_logs`
   - `0007_seed_goodjob_leads.sql`：迁入原 GoodJob CRM 的 **12 条线索**（德国 5 家 + 菲律宾 7 家，均已于 2026-12-04 按客户语言发过首封开发信，默认归属 `蒋子文`）
   - `0008_crm_leads_owner.sql`：`crm_leads.owner`、`crm_email_logs.operator`
   - `0009_crm_settings_and_quality.sql`：`crm_user_settings`（各账号独立发件邮箱与签名）、`crm_leads.quality_grade`
3. **线索库 & 优质客户筛选**：
   - 自动评分 0–100（企业域名邮箱 +30、决策人姓名 +25、核心劳保/贴牌业务 +25、官网 +10、高价值市场 +10），自动分 `A/B/C` 级（支持手动覆盖）。
   - 一键筛选：`★ 只看 A 级优质`、`仅企业域名邮箱`、`仅含决策人姓名`、`仅自有品牌/贴牌`、负责人筛选、国家筛选、按优质度/最新排序。
   - 全局按邮箱/官网自动去重，防止蒋子文与陈波含撞单。
4. **3 场景 × 8 语种精炼开发信**：
   - 场景：首封破冰（痛点直击）/ 3 天跟进（超短提醒）/ 样品与报价推进。
   - 语言：EN / DE / FR / ES / PT / RU / AR / ZH 一键切换 + 右侧中文对照。
   - 用户明确要求：**不要云端一键发送**，仅保留「复制主题与正文 / 用本机邮箱打开 / 已发完 · 记入台账」。
   - 各账号可在「发信邮箱与签名」页签独立设置发件邮箱、英文落款署名、WhatsApp 与电话。
5. **Muse 日常获客 6 大途径全自动对接**：
   - 后台内置 6 大渠道一键复制提示词（自动带入当前登录账号与直推接口）：Google 精准搜客、全球劳保展会展商、Google Maps 本地批发商、政府与工程中标商、海关进口商与企业库、LinkedIn 补全决策人。
   - Muse 调 `POST /api/auth/otp` + `POST /api/admin/leads` 即可 1 秒自动入库去重。

---

## 三、开发与发布纪律（必须遵守）

- 改完 JS 后先 `node --check` 全部 `.js` 文件；改 `public/crm.js` 时同步递增 `public/index.html` 的 `?v=...` 版本号防缓存。
- **正式站发布前防回退检查**：任何仓库发布正式站前，必须先 `git fetch origin` 并确认 `git merge-base --is-ancestor origin/main HEAD`，不包含就禁止发布。
- 发布命令：
  ```powershell
  cd F:\大雁跨境\wildgeese-cloud-crm
  $sha = (git rev-parse HEAD).Trim()
  npx wrangler pages deploy public --project-name=wildgeese-cloud-crm --branch=main --commit-hash=$sha
  ```
- 绝对不要把 `wildgeese-cloud-crm` 的改动混进官网仓库 `F:\大雁跨境\website-new\new-wildgeese-website`。

---

## 四、后续可选演进方向（按需推进）
- 视日常使用反馈微调 6 大 Muse 搜客指令或开发信话术。
- 如需在网页里直接点按钮跑 Google 搜客，在 Cloudflare 配一个免费 `SERPER_API_KEY` 即可直接启用（后端已预留）。
- 后续如有需要，可将本地 GoodJob CRM 里的「FOB 报价计算器」「3D 包装方案」迁入此独立云端后台。
