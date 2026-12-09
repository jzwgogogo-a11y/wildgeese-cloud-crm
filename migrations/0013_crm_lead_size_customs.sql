-- 0013: 客户规模（大/中/小/未知）+ 海关进口活跃度（搜客必查；接口层亦会自动补列，手动执行可选）
-- customs_import_count_12m: 近12个月提单/进口记录数；-1=未查（存量线索），0=已查无记录或该国不公开（看 customs_status）
-- customs_status: found=已查有记录 / none=已查无记录 / not_public=该国企业级数据不公开 / unchecked=未查
ALTER TABLE crm_leads ADD COLUMN company_size TEXT DEFAULT 'unknown';
ALTER TABLE crm_leads ADD COLUMN employee_range TEXT DEFAULT '';
ALTER TABLE crm_leads ADD COLUMN size_basis TEXT DEFAULT '';
ALTER TABLE crm_leads ADD COLUMN customs_import_count_12m INTEGER DEFAULT -1;
ALTER TABLE crm_leads ADD COLUMN customs_last_import_at TEXT DEFAULT '';
ALTER TABLE crm_leads ADD COLUMN customs_source TEXT DEFAULT '';
ALTER TABLE crm_leads ADD COLUMN customs_status TEXT DEFAULT 'unchecked';
