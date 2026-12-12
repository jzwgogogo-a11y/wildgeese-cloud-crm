// 评分回归测试：node --test tests/*.test.mjs
// 1) 合成线索快照：评分规则代码重构后，600 条合成线索的分数/等级/分库/拆解文字必须与快照完全一致。
// 2) 关键 22 家固定回归：tests/fixtures/key-leads.json 存在时（从正式库导出，见 tests/README.md），
//    每家的价值分与分库必须等于文件里记录的 expected 值。文件含客户信息，已在 .gitignore 里排除。
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { syntheticLeads, snapshotOf } from "./_scoring_harness.mjs";
const { evaluateLeadQuality } = await import("../functions/api/admin/leads.js");
const { SCORE_RULES } = await import("../functions/api/_scoring_rules.js").catch(() => ({ SCORE_RULES: null }));

test("合成线索评分与快照一致", () => {
  const expected = JSON.parse(readFileSync(new URL("./fixtures/scoring-snapshot.json", import.meta.url), "utf8"));
  const actual = syntheticLeads().map((row) => snapshotOf(evaluateLeadQuality(row)));
  assert.equal(actual.length, expected.length);
  for (let i = 0; i < expected.length; i++) assert.deepEqual(actual[i], expected[i], `第 ${i + 1} 条合成线索评分变了`);
});

const keyFile = new URL("./fixtures/key-leads.json", import.meta.url);
test("关键线索固定回归（需本机导出 key-leads.json）", { skip: !existsSync(keyFile) && "没有 tests/fixtures/key-leads.json，跳过" }, () => {
  const rows = JSON.parse(readFileSync(keyFile, "utf8"));
  for (const row of rows) {
    const ev = evaluateLeadQuality(row);
    if (row.expected_quality_score != null) assert.equal(ev.quality_score, Number(row.expected_quality_score), `${row.company} 价值分变了`);
    if (row.expected_lead_library) assert.equal(ev.lead_library, row.expected_lead_library, `${row.company} 分库变了`);
  }
});

test("评分规则表各维满分合计 100", { skip: !SCORE_RULES && "评分规则表还没建" }, () => {
  const total = Object.values(SCORE_RULES.dims).reduce((s, d) => s + d.max, 0);
  assert.equal(total, 100);
});

test("Muse 指令里的评分细则来自评分表（不再手抄）", async () => {
  const { buildMusePrompt } = await import("../functions/api/admin/muse-prompt.js");
  const { museScoringLines, SCORE_RULES } = await import("../functions/api/_scoring_rules.js");
  const prompt = buildMusePrompt({ target: "Germany", count: 10, minScore: 80, productKeywords: "x", industry: "", customerTypes: "分销商", userId: "u", senderEmail: "a@b.c", senderName: "n" });
  assert.ok(prompt.includes(museScoringLines()), "Muse 指令应包含评分表生成的细则");
  assert.ok(prompt.includes(`价值分 ≥${SCORE_RULES.keyThreshold} 分`));
});
