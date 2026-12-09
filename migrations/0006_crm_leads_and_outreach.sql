-- 0006_crm_leads_and_outreach.sql
-- Lightweight cloud CRM & lead acquisition tables for WILD GEESE admin panel.

CREATE TABLE IF NOT EXISTS crm_leads (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  company TEXT NOT NULL,
  contact TEXT DEFAULT '',
  email TEXT DEFAULT '',
  phone TEXT DEFAULT '',
  whatsapp TEXT DEFAULT '',
  website TEXT DEFAULT '',
  country TEXT DEFAULT '',
  language TEXT DEFAULT 'en',
  business_type TEXT DEFAULT '',
  source TEXT DEFAULT 'manual',
  status TEXT DEFAULT 'new',
  next_follow_at TEXT DEFAULT '',
  last_emailed_at TEXT DEFAULT '',
  email_count INTEGER DEFAULT 0,
  notes TEXT DEFAULT '',
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_crm_leads_status ON crm_leads(status);
CREATE INDEX IF NOT EXISTS idx_crm_leads_country ON crm_leads(country);
CREATE INDEX IF NOT EXISTS idx_crm_leads_email ON crm_leads(email);
CREATE INDEX IF NOT EXISTS idx_crm_leads_next_follow ON crm_leads(next_follow_at);

CREATE TABLE IF NOT EXISTS crm_email_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  lead_id INTEGER NOT NULL,
  to_email TEXT NOT NULL,
  from_email TEXT DEFAULT '',
  language TEXT DEFAULT 'en',
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  status TEXT DEFAULT 'draft',
  provider_message_id TEXT DEFAULT '',
  error TEXT DEFAULT '',
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_crm_email_logs_lead_id ON crm_email_logs(lead_id);
CREATE INDEX IF NOT EXISTS idx_crm_email_logs_created ON crm_email_logs(created_at);
