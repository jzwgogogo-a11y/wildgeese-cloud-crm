-- 2026-12-10 D1 读取量优化：常用查询索引（_schema.js ensureIndexes 自动建，此文件留档）
CREATE INDEX IF NOT EXISTS idx_analytics_day_visitor ON analytics_events(day, visitor_hash, event_type);
CREATE INDEX IF NOT EXISTS idx_analytics_day_channel ON analytics_events(day, channel_group);
CREATE INDEX IF NOT EXISTS idx_analytics_day_id ON analytics_events(day, id);
CREATE INDEX IF NOT EXISTS idx_crm_leads_library_status ON crm_leads(lead_library, status);
CREATE INDEX IF NOT EXISTS idx_crm_leads_lower_email ON crm_leads(lower(email));
CREATE INDEX IF NOT EXISTS idx_inquiries_created ON inquiries(created_at);
CREATE INDEX IF NOT EXISTS idx_subscribers_created ON subscribers(created_at);
CREATE INDEX IF NOT EXISTS idx_seo_daily_day ON seo_daily(day);
CREATE INDEX IF NOT EXISTS idx_seo_keywords_day ON seo_keywords(day);
CREATE INDEX IF NOT EXISTS idx_seo_keywords_page ON seo_keywords(page);
CREATE INDEX IF NOT EXISTS idx_posts_slug_lang ON posts(slug, lang);
CREATE INDEX IF NOT EXISTS idx_rate_limits_ip_created ON rate_limits(ip, created_at);
