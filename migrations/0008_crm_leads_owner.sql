-- 0008_crm_leads_owner.sql
-- Multi-user ownership & operator attribution (蒋子文 / 陈波含)

ALTER TABLE crm_leads ADD COLUMN owner TEXT DEFAULT '蒋子文';
CREATE INDEX IF NOT EXISTS idx_crm_leads_owner ON crm_leads(owner);

ALTER TABLE crm_email_logs ADD COLUMN operator TEXT DEFAULT '蒋子文';
