// 生成评分快照（只在评分规则「有意改动」后重跑并提交）：node tests/make-scoring-snapshot.mjs
import { writeFileSync } from "node:fs";
import { syntheticLeads, snapshotOf } from "./_scoring_harness.mjs";
const { evaluateLeadQuality } = await import("../functions/api/admin/leads.js");
const snap = syntheticLeads().map((row) => snapshotOf(evaluateLeadQuality(row)));
writeFileSync(new URL("./fixtures/scoring-snapshot.json", import.meta.url), JSON.stringify(snap, null, 0) + "\n");
console.log("wrote", snap.length, "rows");
