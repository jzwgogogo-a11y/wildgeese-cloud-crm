// 把正式库导出的关键线索变成固定回归文件（含客户信息，只放本机，不提交）。
// 用法（只读查询，不改数据）：
//   npx wrangler d1 execute wg-site-db --remote --json --command "SELECT * FROM crm_leads WHERE lead_library='key'" > key-raw.json
//   node tests/make-key-fixture.mjs key-raw.json
// 生成 tests/fixtures/key-leads.json：每家记下「当前代码」算出的价值分与分库作为 expected。
// 请在改评分规则之前、用当前 main 代码跑一次；之后每次改评分都跑 node --test tests/*.test.mjs 对照。
import { readFileSync, writeFileSync } from "node:fs";
import "./_scoring_harness.mjs";
const { evaluateLeadQuality } = await import("../functions/api/admin/leads.js");
const raw = JSON.parse(readFileSync(process.argv[2], "utf8"));
const rows = (Array.isArray(raw) ? raw : [raw]).flatMap((r) => r.results || r);
const out = rows.map((row) => {
  const ev = evaluateLeadQuality({ ...row, email_tracking: {} });
  return { ...row, expected_quality_score: ev.quality_score, expected_lead_library: ev.lead_library };
});
writeFileSync(new URL("./fixtures/key-leads.json", import.meta.url), JSON.stringify(out, null, 1));
console.log("写入", out.length, "家关键线索");
