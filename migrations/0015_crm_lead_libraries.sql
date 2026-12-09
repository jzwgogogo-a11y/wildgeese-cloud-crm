-- 0015: 线索分库（抓取库 scraped / 关键线索库 key）+ 关键线索信息完善字段
-- lead_library 空值表示尚未归类：接口首次读取时按状态自动归类
-- （已回复/高意向/已成交 -> key，其余 -> scraped），手动升降后不再被自动归类覆盖。
-- 接口会自动补列（functions/api/_schema.js LEAD_EXTRA），此文件供留档与手动执行。
ALTER TABLE crm_leads ADD COLUMN lead_library TEXT DEFAULT '';
ALTER TABLE crm_leads ADD COLUMN upstream_partners TEXT DEFAULT '';
ALTER TABLE crm_leads ADD COLUMN downstream_customers TEXT DEFAULT '';
ALTER TABLE crm_leads ADD COLUMN customs_origin_countries TEXT DEFAULT '';
ALTER TABLE crm_leads ADD COLUMN customs_main_suppliers TEXT DEFAULT '';
ALTER TABLE crm_leads ADD COLUMN customs_volume TEXT DEFAULT '';
ALTER TABLE crm_leads ADD COLUMN customs_detail TEXT DEFAULT '';
ALTER TABLE crm_leads ADD COLUMN legal_representative TEXT DEFAULT '';
ALTER TABLE crm_leads ADD COLUMN key_person_name TEXT DEFAULT '';
ALTER TABLE crm_leads ADD COLUMN key_person_title TEXT DEFAULT '';
ALTER TABLE crm_leads ADD COLUMN key_person_email TEXT DEFAULT '';
ALTER TABLE crm_leads ADD COLUMN key_person_phone TEXT DEFAULT '';
ALTER TABLE crm_leads ADD COLUMN key_person_source TEXT DEFAULT '';
-- key_person_status: found=已找到 / not_found=未找到（原因写 key_person_note）/ unchecked=未查
ALTER TABLE crm_leads ADD COLUMN key_person_status TEXT DEFAULT 'unchecked';
ALTER TABLE crm_leads ADD COLUMN key_person_note TEXT DEFAULT '';
UPDATE crm_leads SET lead_library = 'key'
 WHERE (lead_library IS NULL OR lead_library = '') AND status IN ('replied','qualified','won');
UPDATE crm_leads SET lead_library = 'scraped'
 WHERE lead_library IS NULL OR lead_library = '';
