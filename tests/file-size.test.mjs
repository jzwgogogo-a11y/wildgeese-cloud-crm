import test from "node:test";
import assert from "node:assert/strict";
const { checkFileSizes } = await import("../scripts/check-file-size.mjs");

test("文件长度不超过 AGENTS.md 规定的上限", () => {
  const problems = checkFileSizes();
  assert.deepEqual(problems, [], "\n" + problems.join("\n"));
});
