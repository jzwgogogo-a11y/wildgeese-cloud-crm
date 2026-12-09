-- 0010_crm_scoring_and_channels.sql
-- Add contact_title, muse_channel, product_tags to crm_leads + track Muse automated runs.

ALTER TABLE crm_leads ADD COLUMN contact_title TEXT DEFAULT '';
ALTER TABLE crm_leads ADD COLUMN muse_channel TEXT DEFAULT '';
ALTER TABLE crm_leads ADD COLUMN product_tags TEXT DEFAULT '';

CREATE TABLE IF NOT EXISTS crm_muse_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  operator TEXT DEFAULT '蒋子文',
  target_market TEXT DEFAULT '',
  target_count INTEGER DEFAULT 20,
  min_score INTEGER DEFAULT 65,
  inserted INTEGER DEFAULT 0,
  skipped INTEGER DEFAULT 0,
  filtered_low_score INTEGER DEFAULT 0,
  avg_score INTEGER DEFAULT 0,
  channel_breakdown TEXT DEFAULT '{}',
  created_at TEXT DEFAULT (datetime('now'))
);
