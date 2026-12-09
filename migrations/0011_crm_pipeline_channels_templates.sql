-- 0011: 其次事项 #7/#10/#11/#15 轻字段（只加不改；接口层亦会自动补列，手动执行可选）
ALTER TABLE crm_leads ADD COLUMN estimated_amount REAL DEFAULT 0;
ALTER TABLE crm_leads ADD COLUMN currency TEXT DEFAULT 'USD';
ALTER TABLE crm_leads ADD COLUMN next_action TEXT DEFAULT '';
ALTER TABLE crm_leads ADD COLUMN lost_reason TEXT DEFAULT '';
ALTER TABLE inquiries ADD COLUMN owner TEXT DEFAULT '';
ALTER TABLE inquiries ADD COLUMN first_replied_at TEXT DEFAULT '';
ALTER TABLE inquiries ADD COLUMN lead_id INTEGER DEFAULT 0;
ALTER TABLE subscribers ADD COLUMN lead_id INTEGER DEFAULT 0;
ALTER TABLE crm_email_logs ADD COLUMN stage TEXT DEFAULT '';
ALTER TABLE crm_user_settings ADD COLUMN templates_json TEXT DEFAULT '{}';
