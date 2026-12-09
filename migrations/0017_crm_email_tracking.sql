-- 0017: 开发信打开/点击追踪（只对后台直发的邮件生效；接口自动补列，此文件留档）
ALTER TABLE crm_email_logs ADD COLUMN track_token TEXT DEFAULT '';
ALTER TABLE crm_email_logs ADD COLUMN open_count INTEGER DEFAULT 0;
ALTER TABLE crm_email_logs ADD COLUMN machine_open_count INTEGER DEFAULT 0;
ALTER TABLE crm_email_logs ADD COLUMN first_open_at TEXT DEFAULT '';
ALTER TABLE crm_email_logs ADD COLUMN last_open_at TEXT DEFAULT '';
ALTER TABLE crm_email_logs ADD COLUMN click_count INTEGER DEFAULT 0;
ALTER TABLE crm_email_logs ADD COLUMN first_click_at TEXT DEFAULT '';
ALTER TABLE crm_email_logs ADD COLUMN last_click_at TEXT DEFAULT '';

CREATE TABLE IF NOT EXISTS crm_email_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  log_id INTEGER NOT NULL,
  lead_id INTEGER NOT NULL,
  event_type TEXT NOT NULL,
  is_machine INTEGER DEFAULT 0,
  machine_reason TEXT DEFAULT '',
  target_url TEXT DEFAULT '',
  user_agent TEXT DEFAULT '',
  ip_hash TEXT DEFAULT '',
  country TEXT DEFAULT '',
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_crm_email_events_log ON crm_email_events(log_id, event_type, created_at);
CREATE UNIQUE INDEX IF NOT EXISTS idx_crm_email_logs_token ON crm_email_logs(track_token) WHERE track_token <> '';
