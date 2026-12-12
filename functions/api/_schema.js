// 轻量自动迁移：新字段只加不改。部署后首次请求自动补列，无需手动执行迁移；
// migrations/0023 与此处保持一致，供留档与手动执行。
// 2026-12-12 审查后改为：每张表先用 PRAGMA table_info 读一次现有列，只对缺的列执行 ALTER，
// 不再每个新 isolate 盲跑几十条 ALTER；「列已存在」之外的错误写 console.error，不再静默吞掉。
const done = new Set();
const tableCols = new Map(); // table -> Set(已存在列名)，每 isolate 读一次

function isDuplicateColumnError(e) {
  return /duplicate column|already exists/i.test(String(e && e.message || e));
}

async function existingColumns(env, table) {
  if (tableCols.has(table)) return tableCols.get(table);
  let cols = null;
  try {
    const r = await env.DB.prepare(`PRAGMA table_info(${table})`).all();
    cols = new Set((r.results || []).map((x) => String(x.name)));
  } catch (e) {
    console.error(`[schema] 读取 ${table} 表结构失败`, String(e && e.message || e));
  }
  if (cols && cols.size) tableCols.set(table, cols);
  return cols; // null 或空表示读不到（表不存在或无权限），调用方退回逐条 ALTER
}

export async function ensureColumns(env, specs) {
  const pending = specs.filter(([table, col]) => !done.has(table + "." + col));
  const byTable = new Map();
  for (const spec of pending) {
    if (!byTable.has(spec[0])) byTable.set(spec[0], []);
    byTable.get(spec[0]).push(spec);
  }
  for (const [table, list] of byTable) {
    const cols = await existingColumns(env, table);
    for (const [, col, ddl] of list) {
      const key = table + "." + col;
      if (cols && cols.has(col)) { done.add(key); continue; }
      try {
        await env.DB.prepare(`ALTER TABLE ${table} ADD COLUMN ${col} ${ddl}`).run();
        if (cols) cols.add(col);
        done.add(key);
      } catch (e) {
        if (isDuplicateColumnError(e)) done.add(key);
        else console.error(`[schema] 补列失败 ${key}`, String(e && e.message || e)); // 不标记完成，下次请求再试
      }
    }
  }
  await ensureIndexes(env);
}
// 常用查询索引（2026-12-10 D1 读取量优化）：analytics_events 此前无索引，
// 访客统计/单访客限频/SEO 查询每次全表扫描，是免费额度 500 万行/日的主要消耗。
// 每 isolate 只建一次（IF NOT EXISTS），与 migrations/0020 保持一致供留档。
const INDEX_DDL = [
  "CREATE INDEX IF NOT EXISTS idx_analytics_day_visitor ON analytics_events(day, visitor_hash, event_type)",
  "CREATE INDEX IF NOT EXISTS idx_analytics_day_channel ON analytics_events(day, channel_group)",
  "CREATE INDEX IF NOT EXISTS idx_analytics_day_id ON analytics_events(day, id)",
  "CREATE INDEX IF NOT EXISTS idx_crm_leads_library_status ON crm_leads(lead_library, status)",
  "CREATE INDEX IF NOT EXISTS idx_crm_leads_lower_email ON crm_leads(lower(email))",
  "CREATE INDEX IF NOT EXISTS idx_inquiries_created ON inquiries(created_at)",
  "CREATE INDEX IF NOT EXISTS idx_subscribers_created ON subscribers(created_at)",
  "CREATE INDEX IF NOT EXISTS idx_seo_daily_day ON seo_daily(day)",
  "CREATE INDEX IF NOT EXISTS idx_seo_keywords_day ON seo_keywords(day)",
  "CREATE INDEX IF NOT EXISTS idx_seo_keywords_page ON seo_keywords(page)",
  "CREATE INDEX IF NOT EXISTS idx_posts_slug_lang ON posts(slug, lang)",
  "CREATE INDEX IF NOT EXISTS idx_rate_limits_ip_created ON rate_limits(ip, created_at)"
];
let indexesDone = false;
export async function ensureIndexes(env) {
  if (indexesDone) return;
  indexesDone = true;
  // 一次 batch 建全部索引；batch 失败（例如某张表在这个库里不存在）再逐条建，逐条记录错误
  try {
    await env.DB.batch(INDEX_DDL.map((ddl) => env.DB.prepare(ddl)));
    return;
  } catch (e) {
    console.error("[schema] 批量建索引失败，改逐条", String(e && e.message || e));
  }
  for (const ddl of INDEX_DDL) {
    try { await env.DB.prepare(ddl).run(); }
    catch (e) { console.error("[schema] 建索引失败", ddl, String(e && e.message || e)); }
  }
}

// 分块批量执行写语句（D1 batch 是一个事务；单批过大易超时，按 size 分块）。
// 返回 { ok, failed }，失败写 console.error，不吞掉。
export async function runBatched(env, statements, label = "batch", size = 50) {
  let ok = 0, failed = 0;
  for (let i = 0; i < statements.length; i += size) {
    const chunk = statements.slice(i, i + size);
    try {
      await env.DB.batch(chunk);
      ok += chunk.length;
    } catch (e) {
      failed += chunk.length;
      console.error(`[${label}] 批量写入失败（${chunk.length} 条）`, String(e && e.message || e));
    }
  }
  return { ok, failed };
}
export const LEAD_EXTRA = [
  ["crm_leads", "estimated_amount", "REAL DEFAULT 0"],
  ["crm_leads", "currency", "TEXT DEFAULT 'USD'"],
  ["crm_leads", "next_action", "TEXT DEFAULT ''"],
  ["crm_leads", "lost_reason", "TEXT DEFAULT ''"],
  // 0013: 客户规模 + 海关进口活跃度（搜客必查项；查不到记 0 并用 customs_status 区分原因）
  ["crm_leads", "company_size", "TEXT DEFAULT 'unknown'"],
  ["crm_leads", "employee_range", "TEXT DEFAULT ''"],
  ["crm_leads", "size_basis", "TEXT DEFAULT ''"],
  ["crm_leads", "customs_import_count_12m", "INTEGER DEFAULT -1"],
  ["crm_leads", "customs_last_import_at", "TEXT DEFAULT ''"],
  ["crm_leads", "customs_source", "TEXT DEFAULT ''"],
  ["crm_leads", "customs_status", "TEXT DEFAULT 'unchecked'"],
  // 0015/0021: 线索分库（抓取库 scraped / 关键线索库 key / 已发信库 sent；空值由接口按发信状态自动归类）+ 关键信息完善
  ["crm_leads", "lead_library", "TEXT DEFAULT ''"],
  // 0019: 手动指定关键线索标记（手动升入=1，价值分重算不降级；移回抓取库清零）
  ["crm_leads", "lead_library_manual", "INTEGER DEFAULT 0"],
  ["crm_leads", "upstream_partners", "TEXT DEFAULT ''"],
  ["crm_leads", "downstream_customers", "TEXT DEFAULT ''"],
  ["crm_leads", "customs_origin_countries", "TEXT DEFAULT ''"],
  ["crm_leads", "customs_main_suppliers", "TEXT DEFAULT ''"],
  ["crm_leads", "customs_volume", "TEXT DEFAULT ''"],
  ["crm_leads", "customs_detail", "TEXT DEFAULT ''"],
  // 0015 续：关键负责人（法人/董事总经理 + 采购/决策负责人，公开来源核查）
  ["crm_leads", "legal_representative", "TEXT DEFAULT ''"],
  ["crm_leads", "key_person_name", "TEXT DEFAULT ''"],
  ["crm_leads", "key_person_title", "TEXT DEFAULT ''"],
  ["crm_leads", "key_person_email", "TEXT DEFAULT ''"],
  ["crm_leads", "key_person_phone", "TEXT DEFAULT ''"],
  ["crm_leads", "key_person_source", "TEXT DEFAULT ''"],
  ["crm_leads", "key_person_status", "TEXT DEFAULT 'unchecked'"],
  ["crm_leads", "key_person_note", "TEXT DEFAULT ''"],
  // 0016: 渠道判定（确定渠道分销/疑似渠道/品牌商/终端采购/同行制造商/未判定 + 依据 + 把握程度）
  // 同行制造商评分封顶、不入库（搜客批次）、不自动升关键线索库
  ["crm_leads", "channel_verdict", "TEXT DEFAULT 'unknown'"],
  ["crm_leads", "channel_basis", "TEXT DEFAULT ''"],
  ["crm_leads", "channel_confidence", "TEXT DEFAULT ''"],
  // 0018: 突破可能性评分（独立于价值分，0–100；体量/痛点/中国供应链/决策人可达性四项）
  ["crm_leads", "breakthrough_score", "INTEGER DEFAULT -1"],
  ["crm_leads", "has_own_factory", "TEXT DEFAULT 'unknown'"],
  ["crm_leads", "imports_from_china", "TEXT DEFAULT 'unknown'"],
  ["crm_leads", "pain_points", "TEXT DEFAULT ''"],
  ["crm_leads", "breakthrough_notes", "TEXT DEFAULT ''"],
  // 0022: 经营信号评分字段（年限/分支/电商/扩张信号；无证据中性基线不扣分）
  ["crm_leads", "founded_year", "INTEGER DEFAULT 0"],
  ["crm_leads", "branch_count", "INTEGER DEFAULT 0"],
  ["crm_leads", "has_ecommerce", "TEXT DEFAULT 'unknown'"],
  ["crm_leads", "expansion_signals", "TEXT DEFAULT ''"],
  // 0023: 退订/勿再联系（对方点了退订链接或邮箱客户端一键退订；服务端据此拒发）
  ["crm_leads", "do_not_contact", "INTEGER DEFAULT 0"]
];
// 0014: 博客中文标题（后台列表显示用；没有中文版文章时手动填，不影响前台）
export const POST_EXTRA = [
  ["posts", "title_zh", "TEXT DEFAULT ''"]
];
