-- 0023（2026-12-12 审查修复）：退订/不再联系 + 会话吊销 + 登录验证码表留档。
-- 代码里部署后首次请求会自动补列/建表（_outreach_guard.js、_auth.js），此文件供留档与手动执行。
-- 手动执行前先确认列不存在：ALTER TABLE 对已存在的列会报错（可忽略该条继续）。

-- 退订：收件人点了退订链接或邮箱里的一键退订后，线索标记不再联系，服务端拒发
ALTER TABLE crm_leads ADD COLUMN do_not_contact INTEGER DEFAULT 0;

CREATE TABLE IF NOT EXISTS crm_unsubscribes (
  email TEXT PRIMARY KEY,
  lead_id INTEGER DEFAULT 0,
  log_id INTEGER DEFAULT 0,
  source TEXT DEFAULT '',
  created_at TEXT DEFAULT (datetime('now'))
);

-- 会话吊销（不换 ADMIN_AUTH_SECRET）：退出时记下该会话签名；「退出所有设备」记下该账号的最早有效签发时间
CREATE TABLE IF NOT EXISTS crm_revoked_sessions (
  sig TEXT PRIMARY KEY,
  exp INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS crm_session_state (
  user_key TEXT PRIMARY KEY,
  min_iat INTEGER NOT NULL DEFAULT 0
);

-- 邮箱验证码登录（_auth.js 运行时建表，此前没有迁移留档）
CREATE TABLE IF NOT EXISTS admin_otps (
  email TEXT PRIMARY KEY,
  code_hash TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0
);
