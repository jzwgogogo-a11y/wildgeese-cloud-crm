-- 0016: 渠道判定（确定渠道分销/疑似渠道/品牌商/终端采购/同行制造商/未判定）
-- 接口启动时自动补列（functions/api/_schema.js LEAD_EXTRA），本文件供留档与手动执行。
ALTER TABLE crm_leads ADD COLUMN channel_verdict TEXT DEFAULT 'unknown';
ALTER TABLE crm_leads ADD COLUMN channel_basis TEXT DEFAULT '';
ALTER TABLE crm_leads ADD COLUMN channel_confidence TEXT DEFAULT '';
