-- 已发信库（2026-12-10 用户定）：已发信（email_count>0）且未回复/非高意向/未成交的线索
-- 自动转入已发信库（lead_library='sent'），不再占用关键线索名额；
-- 已回复/高意向/已成交回关键线索库（key）；同行制造商规则不变（非真实客户留抓取库）。
-- 无新列：复用 lead_library 文本列。运行时由后端 resolveLeadLibrary + 分库规则版本标记
-- 在部署后首个列表请求强制存量重算，此文件供留档与手动执行（与运行时口径一致）。
UPDATE crm_leads SET lead_library = 'key'
 WHERE status IN ('replied', 'qualified', 'won');
UPDATE crm_leads SET lead_library = 'scraped'
 WHERE channel_verdict = 'competitor' AND status NOT IN ('replied', 'qualified', 'won');
UPDATE crm_leads SET lead_library = 'sent'
 WHERE channel_verdict <> 'competitor'
   AND status NOT IN ('replied', 'qualified', 'won')
   AND (COALESCE(email_count, 0) > 0 OR status = 'emailed' OR COALESCE(last_emailed_at, '') <> '');
