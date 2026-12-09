// 轻量自动迁移：新字段只加不改。部署后首次请求自动补列，无需手动执行迁移；
// migrations/0011 与此处保持一致，供留档与手动执行。失败静默（字段已存在等）。
const done = new Set();
export async function ensureColumns(env, specs) {
  for (const [table, col, ddl] of specs) {
    const key = table + "." + col;
    if (done.has(key)) continue;
    try { await env.DB.prepare(`ALTER TABLE ${table} ADD COLUMN ${col} ${ddl}`).run(); } catch {}
    done.add(key);
  }
}
export const LEAD_EXTRA = [
  ["crm_leads", "estimated_amount", "REAL DEFAULT 0"],
  ["crm_leads", "currency", "TEXT DEFAULT 'USD'"],
  ["crm_leads", "next_action", "TEXT DEFAULT ''"],
  ["crm_leads", "lost_reason", "TEXT DEFAULT ''"]
];
