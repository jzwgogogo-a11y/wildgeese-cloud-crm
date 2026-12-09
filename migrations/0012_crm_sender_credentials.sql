-- 0012: 公司发件邮箱一次性配置（管理员填一次，全员共用后台直发）
-- password_enc 为 AES-GCM 加密后的应用专用密码，密钥由 ADMIN_AUTH_SECRET 派生，永不回显前端。
-- 接口里有 CREATE TABLE IF NOT EXISTS 自动建表，本文件供留档与手动执行。
CREATE TABLE IF NOT EXISTS crm_sender_credentials (
  sender_email TEXT PRIMARY KEY,
  smtp_user TEXT NOT NULL,
  smtp_host TEXT NOT NULL DEFAULT 'smtp.gmail.com',
  smtp_port INTEGER NOT NULL DEFAULT 587,
  password_enc TEXT NOT NULL,
  updated_at TEXT DEFAULT '',
  updated_by TEXT DEFAULT ''
);
