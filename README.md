# WILD GEESE Cloud CRM（独立仓库）

大雁防护工装（WILD GEESE）独立云端获客与多语言开发信 CRM，与官网 `new-wildgeese-website` 彻底解耦，部署在独立 Cloudflare Pages 项目 `wildgeese-cloud-crm`（推荐绑子域名 `crm.wildgeeseworkwear.com`），共用 D1 数据库 `wg-site-db`（可直接读写 `crm_leads`、`crm_email_logs` 并一键同步官网 `inquiries` 询盘）。

## 核心功能
- **线索库**：筛选、去重导入（支持 Muse 导出 JSON / CSV）、一键同步官网询盘、导出 CSV。
- **云端搜客 & 抓邮箱**：官网批量抓 `Contact / Impressum` 邮箱（免 Key）、世界银行公开招标（免 Key）、可选 Serper Google 搜客。
- **Muse 日常获客对接**：内置标准搜客指令与 Service Token 直推接口 `POST /api/admin/leads`。
- **多语言精炼开发信**：3 种场景（首封破冰 / 3 天跟进 / 样品与报价）× 8 种语言一键切换 + 中文对照，支持复制/本机邮箱打开 + 记入台账，也支持云端直接发信（Gmail SMTP，带退订链接、每日上限与防重复发送）。
- **评分规则**：唯一来源 `functions/api/_scoring_rules.js`。
- **测试**：`node --test tests/*.test.mjs`（见 `tests/README.md`）。
- **代码规则**：文件长度上限与新功能放哪，见 `AGENTS.md`（所有 AI 改代码前先读）。

## 首次部署环境变量（在 Cloudflare Pages 后台配置，勿写入代码）
- `ADMIN_AUTH_SECRET`（必填，至少 32 字符随机字符串）
- `ADMIN_ALLOWED_EMAIL`（必填，允许登录的管理员邮箱）
- `ADMIN_PASSWORD`（必填，蒋子文登录密码，至少 10 位强密码；账号支持 `jiangziwen` / `蒋子文`）
- `CHENBOHAN_PASSWORD`（必填，陈波含独立登录密码，至少 10 位强密码；账号支持 `chenbohan` / `陈波含`）
- 可选：`SERVICE_TOKEN_ID` / `SERVICE_TOKEN_SECRET`（供 Muse 通过 `CF-Access-Client-Id` / `CF-Access-Client-Secret` 直推线索）
- 可选：`SERPER_API_KEY`（启用 Google 云端搜客）
- 可选：`OUTREACH_DAILY_LIMIT`（每个发件地址 24 小时最多发多少封，默认 80）
- 注意：`ADMIN_AUTH_SECRET` 设好后不要轮换，Gmail 应用密码用它加密存储。

## 发布命令
```bash
npx wrangler pages deploy public --project-name=wildgeese-cloud-crm --branch=main
```
