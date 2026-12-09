// Shared helpers for Inquiry & Subscribe endpoints (T-007)

export function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}

export async function verifyTurnstile(token, secret, remoteip) {
  if (!token || typeof token !== "string") return false;
  if (!secret) return false;
  try {
    const form = new URLSearchParams();
    form.set("secret", secret);
    form.set("response", token);
    if (remoteip) form.set("remoteip", remoteip);
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form.toString()
    });
    const out = await res.json();
    return Boolean(out && out.success);
  } catch {
    return false;
  }
}

export async function checkRateLimit(db, ip) {
  const now = Math.floor(Date.now() / 1000);
  const windowStart = now - 600; // 10 minutes
  // Clean old rows occasionally
  await db.prepare("DELETE FROM rate_limits WHERE created_at < ?").bind(windowStart).run();
  const row = await db.prepare("SELECT COUNT(*) AS cnt FROM rate_limits WHERE ip = ? AND created_at >= ?")
    .bind(ip, windowStart)
    .first();
  const count = row ? Number(row.cnt) : 0;
  if (count >= 5) {
    return false;
  }
  await db.prepare("INSERT INTO rate_limits (ip, created_at) VALUES (?, ?)").bind(ip, now).run();
  return true;
}

export function isValidEmail(email) {
  if (!email || typeof email !== "string" || email.length > 200) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}
