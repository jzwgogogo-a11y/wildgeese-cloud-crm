-- 0009_crm_settings_and_quality.sql
-- Per-user sender email/signature settings + optional manual quality grade override on leads.

CREATE TABLE IF NOT EXISTS crm_user_settings (
  user_id TEXT PRIMARY KEY,
  sender_email TEXT DEFAULT 'sales@mail.wildgeeseworkwear.com',
  sender_name TEXT DEFAULT 'Wild Geese Workwear',
  whatsapp TEXT DEFAULT '+86 18552709488',
  phone TEXT DEFAULT '+86 15050511528',
  updated_at TEXT DEFAULT (datetime('now'))
);

ALTER TABLE crm_leads ADD COLUMN quality_grade TEXT DEFAULT '';
