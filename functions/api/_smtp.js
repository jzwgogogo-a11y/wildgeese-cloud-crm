// 公司发件邮箱服务端直发：管理员在后台一次性配置 SMTP 凭据（应用专用密码），
// 加密存 D1，之后任何登录后台的员工选发件地址即可直接发送，不用再去 Gmail 配别名。
// - 密码 AES-GCM 加密存储，密钥由现有 ADMIN_AUTH_SECRET 派生（不新增环境变量）；
// - 接口永不返回密码明文/密文，前端只看到「已配置/未配置」；
// - 发信走 Cloudflare TCP sockets 连 smtp.gmail.com:587 STARTTLS + AUTH LOGIN。
// 注意：Gmail 发件别名必须已在对应 Gmail 账号里验证过（info@/sales@mail 已完成），
// 服务端只是借用同一组凭据发信，收件人看到的发件地址与 Gmail 里发一致。

export const COMPANY_SENDERS = [
  {
    sender_email: "info@wildgeeseworkwear.com",
    sender_name: "WILD GEESE",
    smtp_user: "jzwgogogo@gmail.com",
    label: "info@（默认）"
  },
  {
    sender_email: "sales@mail.wildgeeseworkwear.com",
    sender_name: "Wild Geese Workwear",
    smtp_user: "jswildgeese@gmail.com",
    label: "sales@mail"
  }
];

const SMTP_HOST = "smtp.gmail.com";
const SMTP_PORT = 587;

export function normalizeEmail(email) {
  const e = String(email || "").trim().toLowerCase();
  return e === "sales@wildgeeseworkwear.com" ? "sales@mail.wildgeeseworkwear.com" : e;
}

export async function ensureSenderTable(env) {
  await env.DB.prepare(
    `CREATE TABLE IF NOT EXISTS crm_sender_credentials (
       sender_email TEXT PRIMARY KEY,
       smtp_user TEXT NOT NULL,
       smtp_host TEXT NOT NULL DEFAULT 'smtp.gmail.com',
       smtp_port INTEGER NOT NULL DEFAULT 587,
       password_enc TEXT NOT NULL,
       updated_at TEXT DEFAULT '',
       updated_by TEXT DEFAULT ''
     )`
  ).run();
}

// ---------- 凭据加密（AES-GCM，密钥由 ADMIN_AUTH_SECRET 派生） ----------
async function credKey(env) {
  const secret = env && typeof env.ADMIN_AUTH_SECRET === "string" ? env.ADMIN_AUTH_SECRET.trim() : "";
  if (new TextEncoder().encode(secret).length < 32) {
    throw new Error("服务器未配置 ADMIN_AUTH_SECRET，无法安全保存发件密码");
  }
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(secret + "|crm-smtp-cred-v1")
  );
  return crypto.subtle.importKey("raw", digest, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

function b64encode(bytes) {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}
function b64decode(str) {
  const s = atob(str);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

async function encryptPassword(env, password) {
  const key = await credKey(env);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    new TextEncoder().encode(password)
  );
  return b64encode(iv) + "." + b64encode(new Uint8Array(cipher));
}

async function decryptPassword(env, stored) {
  const [ivB64, cipherB64] = String(stored || "").split(".");
  if (!ivB64 || !cipherB64) throw new Error("发件密码存储损坏，请在设置页重新填写");
  const key = await credKey(env);
  try {
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: b64decode(ivB64) },
      key,
      b64decode(cipherB64)
    );
    return new TextDecoder().decode(plain);
  } catch {
    throw new Error("发件密码解密失败（服务器密钥可能已变更），请在设置页重新填写");
  }
}

// ---------- 凭据读写 ----------
export async function listSenderAccounts(env) {
  await ensureSenderTable(env);
  let rows = [];
  try {
    const res = await env.DB.prepare(
      `SELECT sender_email, smtp_user, updated_at, updated_by FROM crm_sender_credentials`
    ).all();
    rows = res.results || [];
  } catch {}
  const byEmail = new Map(rows.map((r) => [normalizeEmail(r.sender_email), r]));
  const accounts = COMPANY_SENDERS.map((c) => {
    const row = byEmail.get(c.sender_email);
    byEmail.delete(c.sender_email);
    return {
      sender_email: c.sender_email,
      sender_name: c.sender_name,
      label: c.label,
      smtp_user: (row && row.smtp_user) || c.smtp_user,
      configured: Boolean(row),
      updated_at: (row && row.updated_at) || "",
      updated_by: (row && row.updated_by) || ""
    };
  });
  // 管理员另外配置过的其他发件地址也列出来
  for (const row of byEmail.values()) {
    accounts.push({
      sender_email: normalizeEmail(row.sender_email),
      sender_name: "WILD GEESE",
      label: normalizeEmail(row.sender_email),
      smtp_user: row.smtp_user || "",
      configured: true,
      updated_at: row.updated_at || "",
      updated_by: row.updated_by || ""
    });
  }
  return accounts;
}

export async function saveSenderCredential(env, { senderEmail, smtpUser, password, operator }) {
  const email = normalizeEmail(senderEmail);
  const user = String(smtpUser || "").trim().toLowerCase();
  // 应用专用密码是 16 位字母，常带空格分组显示；粘贴时可能混入零宽字符/引号等，
  // 只保留字母数字，避免隐藏字符导致 SMTP 登录被拒（535）。
  const pass = String(password || "").replace(/[^a-zA-Z0-9]/g, "");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("发件邮箱格式不正确");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(user)) throw new Error("SMTP 用户名（Gmail 账号）格式不正确");
  if (pass.length !== 16) throw new Error(`应用专用密码应为 16 位，你填的去掉空格后是 ${pass.length} 位，请重新完整复制 Google 生成的 16 位密码再保存`);
  await ensureSenderTable(env);
  const enc = await encryptPassword(env, pass);
  await env.DB.prepare(
    `INSERT INTO crm_sender_credentials (sender_email, smtp_user, smtp_host, smtp_port, password_enc, updated_at, updated_by)
     VALUES (?, ?, ?, ?, ?, datetime('now'), ?)
     ON CONFLICT(sender_email) DO UPDATE SET
       smtp_user = excluded.smtp_user,
       smtp_host = excluded.smtp_host,
       smtp_port = excluded.smtp_port,
       password_enc = excluded.password_enc,
       updated_at = datetime('now'),
       updated_by = excluded.updated_by`
  ).bind(email, user, SMTP_HOST, SMTP_PORT, enc, String(operator || "")).run();
  return { sender_email: email, smtp_user: user, configured: true };
}

export async function deleteSenderCredential(env, senderEmail) {
  await ensureSenderTable(env);
  await env.DB.prepare(`DELETE FROM crm_sender_credentials WHERE sender_email = ?`)
    .bind(normalizeEmail(senderEmail)).run();
}

async function getSenderCredential(env, senderEmail) {
  await ensureSenderTable(env);
  const row = await env.DB.prepare(
    `SELECT sender_email, smtp_user, smtp_host, smtp_port, password_enc
     FROM crm_sender_credentials WHERE sender_email = ?`
  ).bind(normalizeEmail(senderEmail)).first();
  if (!row) return null;
  return {
    sender_email: normalizeEmail(row.sender_email),
    smtp_user: row.smtp_user,
    smtp_host: row.smtp_host || SMTP_HOST,
    smtp_port: Number(row.smtp_port) || SMTP_PORT,
    // 读取时再净化一次：旧记录若混入空格/零宽字符，发送前去掉
    password: String(await decryptPassword(env, row.password_enc)).replace(/[^a-zA-Z0-9]/g, "")
  };
}

// ---------- SMTP 发送（587 STARTTLS + AUTH LOGIN） ----------
function headerSafe(v) {
  return String(v || "").replace(/[\r\n]+/g, " ").trim();
}
function encodeHeader(v) {
  const s = headerSafe(v);
  if (/^[\x20-\x7e]*$/.test(s)) return s;
  return "=?UTF-8?B?" + b64encode(new TextEncoder().encode(s)) + "?=";
}
function wrap76(s) {
  return s.replace(/(.{76})/g, "$1\r\n");
}

function buildMessage({ fromEmail, fromName, to, subject, body, html, extraHeaders }) {
  const domain = fromEmail.split("@")[1] || "wildgeeseworkwear.com";
  const msgId = `<${Date.now()}.${Math.random().toString(36).slice(2, 10)}@${domain}>`;
  const headers = [
    `From: ${encodeHeader(fromName || "WILD GEESE")} <${fromEmail}>`,
    `To: <${to}>`,
    `Subject: ${encodeHeader(subject)}`,
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: ${msgId}`,
    "MIME-Version: 1.0"
  ];
  // 额外邮件头（如 List-Unsubscribe）：只收单行、无换行注入的 "Name: value"
  for (const h of extraHeaders || []) {
    if (typeof h === "string" && /^[A-Za-z][A-Za-z0-9-]*: [^\r\n]+$/.test(h)) headers.push(h);
  }
  const textB64 = wrap76(b64encode(new TextEncoder().encode(String(body || "").replace(/\r?\n/g, "\r\n"))));
  if (!html) {
    headers.push("Content-Type: text/plain; charset=utf-8", "Content-Transfer-Encoding: base64");
    return headers.join("\r\n") + "\r\n\r\n" + textB64 + "\r\n";
  }
  // multipart/alternative：纯文本兜底 + HTML 版（带打开像素/点击追踪链接）
  const boundary = "wg_" + Math.random().toString(36).slice(2, 14) + Date.now().toString(36);
  const htmlB64 = wrap76(b64encode(new TextEncoder().encode(String(html).replace(/\r?\n/g, "\r\n"))));
  headers.push(`Content-Type: multipart/alternative; boundary="${boundary}"`);
  return headers.join("\r\n") + "\r\n\r\n" +
    `--${boundary}\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${textB64}\r\n` +
    `--${boundary}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${htmlB64}\r\n` +
    `--${boundary}--\r\n`;
}

class SmtpConn {
  constructor(socket, ctx) {
    this.ctx = ctx || null;
    this.socket = socket;
    // socket.opened/closed 的拒绝若无人处理会变成 unhandled rejection，
    // 在 Workers 里可能直接把整个请求打成无 message 的 502；先挂空 catch 兜底，
    // 真正的连接错误仍会从 reader.read()/writer.write() 正常抛出。
    try { if (socket.opened) socket.opened.catch(() => {}); } catch {}
    try { if (socket.closed) socket.closed.catch(() => {}); } catch {}
    this.reader = socket.readable.getReader();
    this.writer = socket.writable.getWriter();
    this.decoder = new TextDecoder();
    this.buf = "";
  }
  // STARTTLS 升级：startTls() 前必须先释放 reader/writer 的锁，
  // 否则运行时会抛错（旧 socket 的 reader/writer 升级后也不能再用）。
  upgradeTls() {
    try { this.reader.releaseLock(); } catch {}
    try { this.writer.releaseLock(); } catch {}
    const tlsSocket = this.socket.startTls();
    try { if (tlsSocket.opened) tlsSocket.opened.catch(() => {}); } catch {}
    try { if (tlsSocket.closed) tlsSocket.closed.catch(() => {}); } catch {}
    this.socket = tlsSocket;
    this.reader = tlsSocket.readable.getReader();
    this.writer = tlsSocket.writable.getWriter();
    this.decoder = new TextDecoder();
    // STARTTLS 应答已读完，buf 理应为空；万一有残留也保留，避免丢字节
  }
  async readReply() {
    // 读到一行 "250 "（空格）结尾为止；"250-" 为多行续行
    for (;;) {
      const lines = this.buf.split("\r\n");
      // 最后一段可能不完整，留作缓冲
      for (let i = 0; i < lines.length - 1; i++) {
        const m = lines[i].match(/^(\d{3})([ -])/);
        if (m && m[2] === " ") {
          const code = Number(m[1]);
          const text = lines.slice(0, i + 1).join("\n");
          this.buf = lines.slice(i + 1).join("\r\n");
          return { code, text };
        }
      }
      const { value, done } = await this.reader.read();
      if (done) throw new Error("SMTP 连接被服务器关闭" + (this.ctx ? `（发件 ${this.ctx.from}，Gmail 账号 ${this.ctx.smtpUser}，多为凭据被拒后服务器断开，请检查应用专用密码）` : ""));
      if (!value || !value.length) continue;
      if (this.buf.length > 65536) throw new Error("SMTP 服务器应答异常（数据过长）");
      this.buf += this.decoder.decode(value, { stream: true });
    }
  }
  async cmd(line, expect) {
    try {
      await this.writer.write(new TextEncoder().encode(line + "\r\n"));
    } catch (e) {
      throw new Error("SMTP 连接写入失败" + (this.ctx ? `（发件 ${this.ctx.from}）` : "") + "：" + String(e && e.message || e));
    }
    const reply = await this.readReply();
    if (expect && !expect.includes(reply.code)) {
      const err = new Error(smtpErrorText(reply, this.ctx));
      err.smtpCode = reply.code;
      throw err;
    }
    return reply;
  }
  async close() {
    // 不要无限等 writer.close()：连接异常时它可能迟迟不 resolve，
    // finally 里挂住会让整个请求超时变成无 message 的 502。
    // 释放锁后直接关 socket，并给关闭动作设短超时兜底。
    try { this.reader.releaseLock(); } catch {}
    try { this.writer.releaseLock(); } catch {}
    try {
      const p = this.socket.close();
      if (p && typeof p.catch === "function") {
        await Promise.race([p.catch(() => {}), new Promise((r) => setTimeout(r, 2000))]);
      }
    } catch {}
  }
}

function smtpErrorText(reply, ctx) {
  const who = ctx ? `（发件 ${ctx.from}，Gmail 账号 ${ctx.smtpUser}）` : "";
  if (reply.code === 535 || reply.code === 534) return `SMTP 登录失败${who}：该 Gmail 账号的应用专用密码不对或已失效，请在「发信设置」里重新填入 ${ctx ? ctx.smtpUser : "对应 Gmail 账号"} 的应用专用密码（不要填普通登录密码）`;
  if (reply.code === 550 || reply.code === 553) return `服务器拒绝发送（${reply.code}）${who}：发件地址可能未在该 Gmail 账号里验证为别名，或收件地址无效；请确认别名已在 ${ctx ? ctx.smtpUser : "对应 Gmail 账号"} 里验证通过`;
  if (reply.code === 421 || reply.code === 450 || reply.code === 454) return `邮件服务器暂时不可用（${reply.code}），请稍后再试`;
  return `SMTP 错误 ${reply.code}：${String(reply.text || "").slice(0, 200)}`;
}

export async function sendViaSmtp(env, { fromEmail, fromName, to, subject, body, html, extraHeaders }) {
  const from = normalizeEmail(fromEmail);
  const rcpt = String(to || "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rcpt)) throw new Error("收件邮箱格式不正确");
  if (!headerSafe(subject) || !String(body || "").trim()) throw new Error("主题和正文不能为空");
  const cred = await getSenderCredential(env, from);
  if (!cred) {
    throw new Error(`发件邮箱 ${from} 还没在后台配置密码，请先到「发信设置」页一次性填好应用专用密码`);
  }
  const expected = COMPANY_SENDERS.find((c) => c.sender_email === from);
  if (expected && normalizeEmail(cred.smtp_user) !== expected.smtp_user) {
    throw new Error(`发件邮箱 ${from} 的后台凭据配错了 Gmail 账号：当前存的是 ${cred.smtp_user || "（空）"}，应为 ${expected.smtp_user}。请在「发信设置」里用 ${expected.smtp_user} 的应用专用密码重新保存 ${from}`);
  }
  if (!cred.password || cred.password.length < 8) {
    throw new Error(`发件邮箱 ${from} 的后台密码为空或太短，请在「发信设置」里重新填入 ${cred.smtp_user} 的应用专用密码`);
  }
  cred.smtp_host = SMTP_HOST;
  cred.smtp_port = SMTP_PORT;

  let connect;
  try {
    ({ connect } = await import("cloudflare:sockets"));
  } catch (e) {
    throw new Error("当前运行环境不支持 TCP sockets（cloudflare:sockets 加载失败）：" + String(e && e.message || e));
  }
  let socket;
  try {
    socket = connect(
      { hostname: cred.smtp_host, port: cred.smtp_port },
      { secureTransport: "starttls", allowHalfOpen: false }
    );
  } catch (e) {
    throw new Error(`连接邮件服务器 ${cred.smtp_host}:${cred.smtp_port} 失败：` + String(e && e.message || e));
  }
  const conn = new SmtpConn(socket, { from, smtpUser: cred.smtp_user });
  const work = (async () => {
    let reply = await conn.readReply();
    if (reply.code !== 220) throw new Error(smtpErrorText(reply, conn.ctx));
    await conn.cmd("EHLO wildgeeseworkwear.com", [250]);
    await conn.cmd("STARTTLS", [220]);
    // 释放旧 reader/writer 锁后升级 TLS，再从新 socket 重新获取
    conn.upgradeTls();
    await conn.cmd("EHLO wildgeeseworkwear.com", [250]);
    await conn.cmd("AUTH LOGIN", [334]);
    await conn.cmd(b64encode(new TextEncoder().encode(cred.smtp_user)), [334]);
    await conn.cmd(b64encode(new TextEncoder().encode(cred.password)), [235]);
    await conn.cmd(`MAIL FROM:<${from}>`, [250]);
    await conn.cmd(`RCPT TO:<${rcpt}>`, [250, 251]);
    await conn.cmd("DATA", [354]);
    await conn.writer.write(new TextEncoder().encode(buildMessage({ fromEmail: from, fromName, to: rcpt, subject, body, html, extraHeaders }) + ".\r\n"));
    reply = await conn.readReply();
    if (reply.code !== 250) throw new Error(smtpErrorText(reply, conn.ctx));
    try { await conn.cmd("QUIT", [221]); } catch {}
    return { ok: true, from, to: rcpt };
  })();
  // 超时后 work 还会继续并最终拒绝；提前挂 catch，避免 unhandled rejection 打崩请求
  work.catch(() => {});
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error("SMTP 发送超时（25 秒无响应），请稍后再试")), 25000);
  });
  try {
    return await Promise.race([work, timeout]);
  } catch (e) {
    // 保证抛出的错误一定带可读 message（含 535 等 SMTP 具体原因），上层原样透传给前端
    if (e && e.message) throw e;
    throw new Error("SMTP 发送失败：" + String(e || "未知错误"));
  } finally {
    clearTimeout(timer);
    await conn.close();
  }
}
