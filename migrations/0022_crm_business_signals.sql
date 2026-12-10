-- 0022: 经营信号评分字段（2026-12-10 晚价值分大改新增维度，满分5，无证据中性基线2.5）
-- 与 functions/api/_schema.js LEAD_EXTRA 保持一致，部署后自动补列，此文件供留档。
ALTER TABLE crm_leads ADD COLUMN founded_year INTEGER DEFAULT 0;
ALTER TABLE crm_leads ADD COLUMN branch_count INTEGER DEFAULT 0;
ALTER TABLE crm_leads ADD COLUMN has_ecommerce TEXT DEFAULT 'unknown';
ALTER TABLE crm_leads ADD COLUMN expansion_signals TEXT DEFAULT '';
