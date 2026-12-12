# 仓库规则（所有 AI 和人都要遵守：Claude、Codex、Muse、agy 等）

这份规则是为了不让文件再写成几千行：大文件里大家同时改，容易互相覆盖、也难找问题。
每次动手前先读这份文件；交接和发布纪律另见 `HANDOFF.md`。

## 一、文件长度上限

| 文件类型 | 单文件上限 | 说明 |
| --- | --- | --- |
| `.js` / `.mjs` / `.css` | **500 行** | 建议控制在 300 行以内 |
| `.html` | **900 行** | 只放页面结构 |
| HTML 里内嵌的 `<script>`（无 `src`）或 `<style>` | **30 行** | 脚本放 `public/js/`，样式放 `public/css/` |

- **超限先拆再加**：如果这次改动会让文件超过上限，先按功能把它拆成几个小文件（单独一次提交，只搬移不改逻辑，跑完测试），然后再在拆好的文件里加新功能。不要为了塞进上限去压缩代码、删注释或把多行挤成一行。
- **历史超长文件**（暂时豁免，但不许再变长）：`functions/api/_auth.js`（701 行）、`functions/api/_blog.js`（721 行）、`functions/api/admin/analytics.js`（623 行）。要往里加功能，先拆小；拆完把 `scripts/check-file-size.mjs` 里 `LEGACY_MAX` 对应那行删掉。不要往 `LEGACY_MAX` 里加新文件，也不要调高上限来绕过检查。
- **检查**：`node scripts/check-file-size.mjs`；它也包含在 `node --test tests/*.test.mjs` 里（`tests/file-size.test.mjs`），超限测试直接失败。
- 不检查：`tests/fixtures/`、`node_modules/`、`.wrangler/`、`migrations/*.sql`。

## 二、新功能放哪

### 后端（Cloudflare Pages Functions，`functions/`）

- `functions/` 下**导出了 `onRequest*` 的文件就是一个接口路由**（路径 = 文件路径）。辅助代码放在以 `_` 开头的文件或文件夹里，并且**不要导出 `onRequest*`**，否则会多出一个公开路由。
- 路由文件保持很薄：只做请求分发，具体处理放到同名的 `_xxx/` 文件夹里。
- 线索 `/api/admin/leads`：入口 `functions/api/admin/leads.js`（只做转接，并继续导出原来的名字），具体在 `functions/api/admin/_leads/`：
  - `rules.js` 字段常量、校验、规范化、语言推断
  - `quality.js` 价值分 / 突破分计算（分值本身只写在 `functions/api/_scoring_rules.js`）
  - `library.js` 线索分库重算、清理抓取库
  - `get.js` 列表/筛选/导出，`post.js` 导入/新增/批量操作，`put.js` 修改单条
- 开发信 `/api/admin/leads-outreach`：入口 `functions/api/admin/leads-outreach.js`，具体在 `functions/api/admin/_outreach/`：
  - `text.js` 去中文残留、称呼、署名
  - `locale.js` 产品/国家本地化、首段模板与占位符
  - `greetings.js` 时区、节日、气候问候
  - `copy.js` 8 种语言正文文案（改话术主要在这里；文案继续变多就按语言拆成 `copy/<语言>.js`）
  - `draft.js` CTA 轮换与整封草稿组装，`send.js` 发信处理
- 多个接口共用的工具放 `functions/api/_*.js`（如 `_utils.js`、`_schema.js`、`_smtp.js`）。
- 新接口：新建一个路由文件；代码多就同时建 `_新接口名/` 文件夹放具体处理。

### 前端（`public/`）

- `public/index.html` 只放页面结构，通过两个 ES 模块入口加载脚本：
  - `public/js/app/main.js`：首页、询盘、网站数据、博客、订阅（`base.js` 放常量与通用函数，其余按页面一个文件）
  - `public/js/crm/main.js`：获客线索（`constants.js`、`state.js`、`ui.js` 是公共部分，其余按页签/弹窗一个文件）
- 样式在 `public/css/admin-base.css`、`public/css/admin-pages.css`；获客线索模块自己的样式在 `public/js/crm/styles.js`。新样式加到对应文件，文件满了就按页面新建一个 css 并在 `index.html` 里按顺序引入。
- 模块之间用 `import` / `export`，不要往 `window` 上挂新的全局变量（现有的只有 `window.WG_ADMIN_CRM`）。
- 新页面或新弹窗：新建一个模块文件，在用到它的文件里 `import`；如果它只有事件绑定、没有被别的文件引用，就在对应的 `main.js` 里按顺序加一行 `import "./新文件.js";`。
- 改了前端文件后，递增 `index.html` 里两个入口和样式链接上的 `?v=...` 版本号。子模块之间的 `import` 不带版本号，Cloudflare Pages 对静态文件默认要求浏览器每次重新校验，所以会拿到新版本。

## 三、多人 / 多个 AI 一起改时

- 改之前先 `git pull`，改完尽快提交；一个功能尽量只动它自己的文件，避免几个人同时改同一个文件。
- 拆文件和改功能分开提交：拆分提交只搬移代码，便于对比和回退。
- 改完 JS 先 `node --check`，再跑 `node --test tests/*.test.mjs`（含评分快照、文件长度检查等）。
- `main` 分支连着 Cloudflare 自动部署，合并到 `main` 就等于上线 `crm.wildgeeseworkwear.com`，未经蒋子文同意不要合并或发布。
