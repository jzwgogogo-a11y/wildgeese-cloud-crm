-- 0007_seed_goodjob_leads.sql
-- Idempotent migration of the 12 existing GoodJob CRM leads (5 Germany + 7 Philippines).

INSERT INTO crm_leads (company, contact, email, website, country, language, business_type, source, status, next_follow_at, last_emailed_at, email_count, notes)
SELECT 'Günther Fachhandel GmbH & Co. KG', 'Stefan Günther', 'sg@guentherfachhandel.de', 'https://www.guentherfachhandel.de/', 'Germany', 'de', 'PPE / Hi-Vis Workwear Distributor', 'goodjob_migration', 'emailed', '2026-12-07', '2026-12-04 10:15:25', 1, '德国劳保/高可视工作服经销商（已于 2026-12-04 发出德语首封开发信）'
WHERE NOT EXISTS (SELECT 1 FROM crm_leads WHERE lower(email) = 'sg@guentherfachhandel.de');

INSERT INTO crm_leads (company, contact, email, website, country, language, business_type, source, status, next_follow_at, last_emailed_at, email_count, notes)
SELECT 'BIG Arbeitsschutz GmbH', 'Dennis Ammann', 'ammann@big-arbeitsschutz.de', 'https://www.big-arbeitsschutz.de/', 'Germany', 'de', 'PPE / Hi-Vis Workwear Distributor', 'goodjob_migration', 'emailed', '2026-12-07', '2026-12-04 10:15:28', 1, '德国劳保/高可视工作服经销商（已于 2026-12-04 发出德语首封开发信）'
WHERE NOT EXISTS (SELECT 1 FROM crm_leads WHERE lower(email) = 'ammann@big-arbeitsschutz.de');

INSERT INTO crm_leads (company, contact, email, website, country, language, business_type, source, status, next_follow_at, last_emailed_at, email_count, notes)
SELECT 'Schubert Tacke GmbH & Co. KG', 'Kai Rubin', 'rubin@schubert-tacke.de', 'https://www.schubert-tacke.de/', 'Germany', 'de', 'PPE / Hi-Vis Workwear Distributor', 'goodjob_migration', 'emailed', '2026-12-07', '2026-12-04 10:15:35', 1, '德国劳保/高可视工作服经销商（已于 2026-12-04 发出德语首封开发信）'
WHERE NOT EXISTS (SELECT 1 FROM crm_leads WHERE lower(email) = 'rubin@schubert-tacke.de');

INSERT INTO crm_leads (company, contact, email, website, country, language, business_type, source, status, next_follow_at, last_emailed_at, email_count, notes)
SELECT 'MÖWIUS GmbH', 'Stephan Pries', 'pries@moewius.de', 'https://www.moewius.de/', 'Germany', 'de', 'PPE / Hi-Vis Workwear Distributor', 'goodjob_migration', 'emailed', '2026-12-07', '2026-12-04 10:15:40', 1, '德国劳保/高可视工作服经销商（已于 2026-12-04 发出德语首封开发信）'
WHERE NOT EXISTS (SELECT 1 FROM crm_leads WHERE lower(email) = 'pries@moewius.de');

INSERT INTO crm_leads (company, contact, email, website, country, language, business_type, source, status, next_follow_at, last_emailed_at, email_count, notes)
SELECT 'Hugo Roth GmbH', 'Torsten Schmitt', 't.schmitt@hugo-roth.de', 'https://www.hugo-roth.de/', 'Germany', 'de', 'PPE Distributor', 'goodjob_migration', 'emailed', '2026-12-07', '2026-12-04 10:15:45', 1, '德国劳保经销商（已于 2026-12-04 发出德语首封开发信）'
WHERE NOT EXISTS (SELECT 1 FROM crm_leads WHERE lower(email) = 't.schmitt@hugo-roth.de');

INSERT INTO crm_leads (company, contact, email, website, country, language, business_type, source, status, next_follow_at, last_emailed_at, email_count, notes)
SELECT 'Safety Hub Marketing Corp.', '', 'inquiry@safetyhub.com.ph', 'https://safetyhub.com.ph/', 'Philippines', 'en', 'PPE Distributor / Wholesaler', 'goodjob_migration', 'emailed', '2026-12-07', '2026-12-04 10:15:52', 1, '菲律宾 PPE 经销商/批发商（已于 2026-12-04 发出英语首封开发信）'
WHERE NOT EXISTS (SELECT 1 FROM crm_leads WHERE lower(email) = 'inquiry@safetyhub.com.ph');

INSERT INTO crm_leads (company, contact, email, website, country, language, business_type, source, status, next_follow_at, last_emailed_at, email_count, notes)
SELECT 'RoofSafe (Safetywell)', '', 'sales_ppe@roofsafe.net', 'https://roofsafe.net/', 'Philippines', 'en', 'PPE Distributor', 'goodjob_migration', 'emailed', '2026-12-07', '2026-12-04 10:15:58', 1, '菲律宾 PPE 经销商（已于 2026-12-04 发出英语首封开发信）'
WHERE NOT EXISTS (SELECT 1 FROM crm_leads WHERE lower(email) = 'sales_ppe@roofsafe.net');

INSERT INTO crm_leads (company, contact, email, website, country, language, business_type, source, status, next_follow_at, last_emailed_at, email_count, notes)
SELECT 'Hi-Safety Industrial Supplies, Inc.', '', 'sales@hisafetywear.com', 'https://hisafetywear.com/', 'Philippines', 'en', 'PPE Distributor / Importer', 'goodjob_migration', 'emailed', '2026-12-07', '2026-12-04 10:16:04', 1, '菲律宾 PPE 经销商/进口商（已于 2026-12-04 发出英语首封开发信）'
WHERE NOT EXISTS (SELECT 1 FROM crm_leads WHERE lower(email) = 'sales@hisafetywear.com');

INSERT INTO crm_leads (company, contact, email, website, country, language, business_type, source, status, next_follow_at, last_emailed_at, email_count, notes)
SELECT 'Nupon Technology Phils. Corp. (NuPon PPE Solutions)', '', 'ntpctmsg@gmail.com', 'https://nuponsafety.com/', 'Philippines', 'en', 'PPE Distributor / Importer', 'goodjob_migration', 'emailed', '2026-12-07', '2026-12-04 10:16:10', 1, '菲律宾 PPE 经销商/进口商（已于 2026-12-04 发出英语首封开发信）'
WHERE NOT EXISTS (SELECT 1 FROM crm_leads WHERE lower(email) = 'ntpctmsg@gmail.com');

INSERT INTO crm_leads (company, contact, email, website, country, language, business_type, source, status, next_follow_at, last_emailed_at, email_count, notes)
SELECT 'Safetyfied', '', 'safetyfiedph@gmail.com', 'https://safetyfied.com/', 'Philippines', 'en', 'PPE Supplier / Private Label', 'goodjob_migration', 'emailed', '2026-12-07', '2026-12-04 10:16:16', 1, '菲律宾 PPE 自有品牌/贴牌商（已于 2026-12-04 发出英语首封开发信）'
WHERE NOT EXISTS (SELECT 1 FROM crm_leads WHERE lower(email) = 'safetyfiedph@gmail.com');

INSERT INTO crm_leads (company, contact, email, website, country, language, business_type, source, status, next_follow_at, last_emailed_at, email_count, notes)
SELECT 'LSG Industrial & Office Products, Inc.', 'Aron David', 'info@lsgindustrial.com', 'https://lsgindustrial.com/', 'Philippines', 'en', 'Industrial Safety Importer', 'goodjob_migration', 'emailed', '2026-12-07', '2026-12-04 10:16:22', 1, '菲律宾工业安全用品进口商（已于 2026-12-04 发出英语首封开发信）'
WHERE NOT EXISTS (SELECT 1 FROM crm_leads WHERE lower(email) = 'info@lsgindustrial.com');

INSERT INTO crm_leads (company, contact, email, website, country, language, business_type, source, status, next_follow_at, last_emailed_at, email_count, notes)
SELECT 'Professional Gear Inc. (ProGear)', '', 'marketing@progearphil.com', 'https://progearphil.com/', 'Philippines', 'en', 'Workwear Manufacturer / Private Label', 'goodjob_migration', 'emailed', '2026-12-07', '2026-12-04 10:16:27', 1, '菲律宾工装制造商/自有品牌（已于 2026-12-04 发出英语首封开发信）'
WHERE NOT EXISTS (SELECT 1 FROM crm_leads WHERE lower(email) = 'marketing@progearphil.com');
