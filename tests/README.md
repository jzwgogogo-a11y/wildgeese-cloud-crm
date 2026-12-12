# 测试

```bash
node --test tests/*.test.mjs
```

- `scoring.test.mjs`：评分回归。600 条合成线索的分数、等级、分库、拆解文字要和 `fixtures/scoring-snapshot.json` 完全一致。
  只有「有意改评分规则」时才重新生成快照：`node tests/make-scoring-snapshot.mjs`，并在提交说明里写清改了什么。
- 关键线索固定回归：按 `make-key-fixture.mjs` 顶部说明从正式库导出（只读查询），生成 `fixtures/key-leads.json`（含客户信息，已被 .gitignore 排除，不要提交）。
- `outreach.test.mjs`：退订链接、退订邮件头、每日上限与防重复发送的纯函数测试。
- `auth.test.mjs`：会话令牌（新旧格式）、退出作废、按账号锁定的纯函数测试。
- `schema.test.mjs`：自动补列只补缺的列、批量写入分块与出错记录。
- `media.test.mjs`：媒体上传只收图片。
- `file-size.test.mjs`：文件长度检查（规则见根目录 `AGENTS.md`，也可单独跑 `node scripts/check-file-size.mjs`）。
