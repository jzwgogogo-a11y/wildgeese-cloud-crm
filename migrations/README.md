# 数据库迁移说明

本 CRM 与官网共用同一个 D1 数据库 `wg-site-db`。

- **0001–0005 不在本仓库**：这几个编号是官网仓库 `new-wildgeese-website` 建的基础表（如 `posts`、`inquiries`、`subscribers`、`analytics_events`、`seo_*`、`rate_limits`、`media_files`），CRM 拆仓时从 0006 开始。（这一条按表名与 HANDOFF 推断，未逐条核对官网仓库。）
- **0006 起是 CRM 自己的表和字段**。
- **运行时自动补列**：`functions/api/_schema.js` 的 `LEAD_EXTRA` 等清单会在部署后首个请求时只补缺的列（先读表结构，不重复 ALTER），出错写 Cloudflare 日志。新增字段时请**同时**：
  1. 在 `_schema.js` 对应清单里加一行；
  2. 新建下一个编号的迁移文件（ALTER TABLE …）留档。
- 运行时建的表（`crm_email_events`、`crm_unsubscribes`、`crm_revoked_sessions`、`crm_session_state`、`admin_otps`）在 0017 / 0023 里有对应的建表语句。

核对线上实际结构：

```
npx wrangler d1 execute wg-site-db --remote --command "PRAGMA table_info(crm_leads)"
```
