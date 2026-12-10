-- 0018: 突破可能性评分（独立于价值分的第二个分，0–100，双高优先）
-- 构成：体量合适度30（中型最高、太大压低）+ 现成痛点25 + 中国供应链接受度25（自有工厂大幅压低）+ 决策人可达性20
-- 接口启动时自动补列（functions/api/_schema.js LEAD_EXTRA），存量打开列表自动回算落库；本文件供留档与手动执行。
ALTER TABLE crm_leads ADD COLUMN breakthrough_score INTEGER DEFAULT -1;
ALTER TABLE crm_leads ADD COLUMN has_own_factory TEXT DEFAULT 'unknown';
ALTER TABLE crm_leads ADD COLUMN imports_from_china TEXT DEFAULT 'unknown';
ALTER TABLE crm_leads ADD COLUMN pain_points TEXT DEFAULT '';
ALTER TABLE crm_leads ADD COLUMN breakthrough_notes TEXT DEFAULT '';
