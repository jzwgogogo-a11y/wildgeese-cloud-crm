// 自动补列与批量写入：只对缺的列 ALTER；非「列已存在」错误要记录而不是吞掉；batch 分块。
import { test } from "node:test";
import assert from "node:assert/strict";

function fakeEnv({ cols = {}, failAlter = null, failBatch = false } = {}) {
  const calls = [];
  const DB = {
    prepare(sql) {
      const stmt = {
        sql, args: [],
        bind(...a) { stmt.args = a; return stmt; },
        async all() {
          calls.push(sql);
          const m = sql.match(/PRAGMA table_info\((\w+)\)/);
          if (m) return { results: (cols[m[1]] || []).map((name) => ({ name })) };
          return { results: [] };
        },
        async run() {
          calls.push(sql);
          if (failAlter && sql.includes(failAlter)) throw new Error("D1_ERROR: disk I/O");
          return { meta: { changes: 1 } };
        }
      };
      return stmt;
    },
    async batch(stmts) {
      calls.push(`BATCH(${stmts.length})`);
      if (failBatch) throw new Error("batch failed");
      return stmts.map(() => ({ meta: { changes: 1 } }));
    }
  };
  return { env: { DB }, calls };
}

test("ensureColumns 只对缺的列执行 ALTER，索引一次 batch 建完", async () => {
  const { ensureColumns } = await import(`../functions/api/_schema.js?t=${Date.now()}`);
  const { env, calls } = fakeEnv({ cols: { t1: ["a", "b"] } });
  await ensureColumns(env, [["t1", "a", "TEXT"], ["t1", "b", "TEXT"], ["t1", "c", "TEXT"]]);
  const alters = calls.filter((c) => c.startsWith("ALTER"));
  assert.deepEqual(alters, ["ALTER TABLE t1 ADD COLUMN c TEXT"]);
  assert.equal(calls.filter((c) => c.startsWith("PRAGMA")).length, 1);
  assert.ok(calls.some((c) => c.startsWith("BATCH(")), "索引应该用 batch 建");
  // 第二次调用不再读表结构、不再 ALTER
  const before = calls.length;
  await ensureColumns(env, [["t1", "a", "TEXT"], ["t1", "c", "TEXT"]]);
  assert.equal(calls.length, before);
});

test("补列遇到非「列已存在」错误会记录日志，并在下次请求重试", async () => {
  const { ensureColumns } = await import(`../functions/api/_schema.js?t=${Date.now()}x`);
  const { env, calls } = fakeEnv({ cols: { t2: ["a"] }, failAlter: "ADD COLUMN z" });
  const errors = [];
  const orig = console.error; console.error = (...a) => errors.push(a.join(" "));
  try {
    await ensureColumns(env, [["t2", "z", "TEXT"]]);
    await ensureColumns(env, [["t2", "z", "TEXT"]]);
  } finally { console.error = orig; }
  assert.equal(calls.filter((c) => c.includes("ADD COLUMN z")).length, 2);
  assert.ok(errors.some((e) => e.includes("补列失败 t2.z")));
});

test("runBatched 按 50 条分块，失败的块计数并记录", async () => {
  const { runBatched } = await import("../functions/api/_schema.js");
  const { env, calls } = fakeEnv();
  const stmts = Array.from({ length: 120 }, (_, i) => env.DB.prepare("UPDATE x SET a=? WHERE id=?").bind(1, i));
  const r = await runBatched(env, stmts, "t");
  assert.deepEqual(r, { ok: 120, failed: 0 });
  assert.deepEqual(calls, ["BATCH(50)", "BATCH(50)", "BATCH(20)"]);
  const bad = fakeEnv({ failBatch: true });
  const orig = console.error; console.error = () => {};
  try {
    const r2 = await runBatched(bad.env, stmts.slice(0, 10), "t");
    assert.deepEqual(r2, { ok: 0, failed: 10 });
  } finally { console.error = orig; }
});
