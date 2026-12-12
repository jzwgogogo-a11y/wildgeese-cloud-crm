# WILD GEESE 云端经营与获客后台 · 对话交接（2026-12-09 初版，2026-12-12 审查后更新）

> 适用：新对话直接续接 `wildgeese-cloud-crm` 的后续迭代、维护与发布。  
> 安全声明：本文档**不含任何密码、Secret 或凭据**。

---

## 一、核心项目与线上状态

- **线上正式地址**：`https://crm.wildgeeseworkwear.com`（备用 `https://wildgeese-cloud-crm.pages.dev`）
- **本地仓库**：`F:\大雁跨境\wildgeese-cloud-crm`
- **GitHub 私有仓库**：`https://github.com/jzwgogogo-a11y/wildgeese-cloud-crm`（分支 `main`；最新提交和线上部署版本以 `git log` 与 Cloudflare Pages 后台为准，本文不再写死提交号）
- **架构定位**：与官网仓库 `F:\大雁跨境\website-new\new-wildgeese-website` **彻底解耦**，独立 Cloudflare Pages 部署（2 秒发布）；与官网共用 D1 数据库 `wg-site-db`、`MAILER`（`wg-mail-sender`）、R2 媒体桶 `wg-postiz-media`。
- **完整 6 大板块**：首页、询盘、获客线索（CRM）、网站数据、博客、订阅。

---

## 二、已上线功能清单

1. **双账号独立登录（权限一致，互不顶号）**：
   - `jiangziwen` / `蒋子文` / `jzw` → 校验 Cloudflare Secret `ADMIN_PASSWORD`
   - `chenbohan` / `陈波含` / `cbh` → 校验 Cloudflare Secret `CHENBOHAN_PASSWORD`
   - 两个 Secret 均已在 Cloudflare 配置生效，Session Cookie（`__Host-wg_admin_session`）有效期 30 天。
   - 密码输错按**账号**锁定（1 小时 10 次只锁该账号，输错不存在的账号不锁人）；登录成功过的浏览器有 180 天「受信设备」cookie，被锁时仍可在该设备登录。
   - 「切换账号」会作废当前会话；「退出所有设备」让该账号所有会话失效（表 `crm_revoked_sessions` / `crm_session_state`）。
   - **不要轮换 `ADMIN_AUTH_SECRET`**：Gmail 应用密码用它加密存储，换了会全部失效；作废会话用上面的「退出所有设备」。
2. **D1 数据与迁移（均已在远端 `wg-site-db` 执行完成）**：
   - `0006_crm_leads_and_outreach.sql`：`crm_leads`、`crm_email_logs`
   - `0007_seed_goodjob_leads.sql`：迁入原 GoodJob CRM 的 **12 条线索**（德国 5 家 + 菲律宾 7 家，均已于 2026-12-04 按客户语言发过首封开发信，默认归属 `蒋子文`）
   - `0008_crm_leads_owner.sql`：`crm_leads.owner`、`crm_email_logs.operator`
   - `0009_crm_settings_and_quality.sql`：`crm_user_settings`（各账号独立发件邮箱与签名）、`crm_leads.quality_grade`
   - 之后到 `0023`：评分、分库、追踪、退订、会话吊销等字段与表。0001–0005 在官网仓库。详见 `migrations/README.md`。
3. **线索库 & 优质客户筛选**：
   - 价值分 0–100，6 个维度（渠道与品牌 26 / 产品匹配 20 / 联系可达性 18 / 决策人 10 / 规模 10 / 经营信号 16），≥85 S、70–84 A、50–69 B、其余 C；价值 ≥80 进关键线索库。
   - **所有分值只写在 `functions/api/_scoring_rules.js` 一处**：后端打分、Muse 搜客指令、设置页说明、前端阈值提示都从这里读。改分值后跑 `node --test tests/*.test.mjs`，快照测试会提示分数变化，确认无误后用 `node tests/make-scoring-snapshot.mjs` 重新生成快照。
   - 一键筛选：`★ 只看 A 级优质`、`仅企业域名邮箱`、`仅含决策人姓名`、`仅自有品牌/贴牌`、负责人筛选、国家筛选、按优质度/最新排序。
   - 全局按邮箱/官网自动去重，防止蒋子文与陈波含撞单。
4. **3 场景 × 8 语种精炼开发信**：
   - 场景：首封破冰（痛点直击）/ 3 天跟进（超短提醒）/ 样品与报价推进。
   - 语言：EN / DE / FR / ES / PT / RU / AR / ZH 一键切换 + 右侧中文对照。
   - 现已支持**云端直接发信**（Gmail SMTP + 应用密码，单封与批量首封），也保留「复制 / 用本机邮箱打开 / 已发完 · 记入台账」。
   - 发信合规（2026-12-12）：每封自动加退订链接和 `List-Unsubscribe` 一键退订头；退订后线索标记不再联系、服务端拒发；每个发件地址 24 小时最多 80 封（环境变量 `OUTREACH_DAILY_LIMIT` 可改）；同一地址 3 天内同阶段、首封重复发送会被拦下。批量发送仍在浏览器页面里逐封发，发送中不要关页面。
   - 各账号可在「发信邮箱与签名」页签独立设置发件邮箱、英文落款署名、WhatsApp 与电话。
5. **Muse 日常获客 6 大途径全自动对接**：
   - 后台内置 6 大渠道一键复制提示词（自动带入当前登录账号与直推接口）：Google 精准搜客、全球劳保展会展商、Google Maps 本地批发商、政府与工程中标商、海关进口商与企业库、LinkedIn 补全决策人。
   - Muse 调 `POST /api/auth/otp` + `POST /api/admin/leads` 即可 1 秒自动入库去重。

---

## 三、开发与发布纪律（必须遵守）

- **文件长度与代码放置规则见 `AGENTS.md`**：`.js`/`.css` 单文件不超过 500 行、`.html` 不超过 900 行且不内嵌大段脚本/样式；超限先拆再加。2026-12-12 已把 `leads.js`、`leads-outreach.js`、`crm.js`、`index.html` 按功能拆成小文件（后端在 `functions/api/admin/_leads/`、`_outreach/`，前端在 `public/js/app/`、`public/js/crm/`、`public/css/`）。
- 改完 JS 后先 `node --check` 全部 `.js` 文件，再跑 `node --test tests/*.test.mjs`（说明见 `tests/README.md`，含文件长度检查）；改前端文件时同步递增 `public/index.html` 里入口脚本和样式链接的 `?v=...` 版本号防缓存。
- 官网和后台共用 R2 桶，媒体上传只收 JPG/PNG/GIF/WebP/AVIF 图片。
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
