-- 关键线索库进库标准改为综合分 >=72（综合 = 价值分*60% + 突破分*40%，2026-12-10 用户定）。
-- 手动指定关键线索标记：手动升入=1，综合分重算时不降级；手动移回抓取库清零。
-- 后端 _schema.js LEAD_EXTRA 会自动补列，此文件供留档与手动执行。
ALTER TABLE crm_leads ADD COLUMN lead_library_manual INTEGER DEFAULT 0;
