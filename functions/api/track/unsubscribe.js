// 开发信退订（公开接口，无需登录，只认邮件里的随机 token）。
// - GET：显示确认页（带一个「确认退订」按钮）。不在 GET 直接退订：企业邮箱安全扫描会预先打开链接，
//   GET 就退订会误退。
// - POST：真正退订。两种来源都走这里：确认页的按钮；邮箱客户端的一键退订
//   （RFC 8058，邮件头 List-Unsubscribe-Post: List-Unsubscribe=One-Click，Gmail/Yahoo 用）。
// token 无效时也返回同样的「已处理」页面，不向外暴露任何信息。
import { ensureTrackingSchema } from "../_email_tracking.js";
import { recordUnsubscribe } from "../_outreach_guard.js";

const COPY = {
  en: { title: "Unsubscribe", ask: "Stop receiving emails from WILD GEESE at {email}?", btn: "Unsubscribe", done: "You have been unsubscribed. We won't email {email} again.", bad: "This link is no longer valid. If you keep receiving emails, just reply with \"unsubscribe\"." },
  de: { title: "Abmelden", ask: "Keine E-Mails mehr von WILD GEESE an {email} erhalten?", btn: "Abmelden", done: "Sie wurden abgemeldet. Wir schreiben {email} nicht mehr an.", bad: "Dieser Link ist nicht mehr gültig. Antworten Sie einfach mit \"unsubscribe\"." },
  fr: { title: "Désinscription", ask: "Ne plus recevoir d'e-mails de WILD GEESE à l'adresse {email} ?", btn: "Me désinscrire", done: "Votre désinscription est confirmée. Nous n'écrirons plus à {email}.", bad: "Ce lien n'est plus valide. Répondez simplement « unsubscribe »." },
  es: { title: "Darse de baja", ask: "¿Dejar de recibir correos de WILD GEESE en {email}?", btn: "Darme de baja", done: "Se ha dado de baja. No volveremos a escribir a {email}.", bad: "Este enlace ya no es válido. Responda con \"unsubscribe\"." },
  pt: { title: "Cancelar inscrição", ask: "Deixar de receber e-mails da WILD GEESE em {email}?", btn: "Cancelar inscrição", done: "Inscrição cancelada. Não voltaremos a escrever para {email}.", bad: "Este link já não é válido. Responda com \"unsubscribe\"." },
  ru: { title: "Отписка", ask: "Больше не получать письма от WILD GEESE на {email}?", btn: "Отписаться", done: "Вы отписаны. Мы больше не будем писать на {email}.", bad: "Ссылка больше не действует. Просто ответьте «unsubscribe»." },
  ar: { title: "إلغاء الاشتراك", ask: "هل تريد التوقف عن تلقي رسائل WILD GEESE على {email}؟", btn: "إلغاء الاشتراك", done: "تم إلغاء اشتراكك. لن نراسل {email} مرة أخرى.", bad: "هذا الرابط لم يعد صالحًا. يمكنك الرد بكلمة unsubscribe." },
  zh: { title: "退订", ask: "确认 {email} 不再接收 WILD GEESE 的邮件？", btn: "确认退订", done: "已退订，我们不会再给 {email} 发邮件。", bad: "该链接已失效。如仍收到邮件，直接回复 unsubscribe 即可。" }
};

function esc(s) {
  return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function maskEmail(email) {
  const [user, domain] = String(email || "").split("@");
  if (!domain) return "";
  return (user.length <= 2 ? user[0] + "*" : user.slice(0, 2) + "***") + "@" + domain;
}

async function findLog(env, token) {
  if (!/^[a-f0-9]{24,64}$/.test(String(token || ""))) return null;
  await ensureTrackingSchema(env);
  return env.DB.prepare(`SELECT id, lead_id, to_email, language FROM crm_email_logs WHERE track_token = ?`).bind(token).first();
}

function page(lang, inner) {
  const dir = lang === "ar" ? "rtl" : "ltr";
  const c = COPY[lang] || COPY.en;
  const html = `<!DOCTYPE html><html lang="${esc(lang)}" dir="${dir}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow">
<title>${esc(c.title)} · WILD GEESE</title>
<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#f6f4f0;font-family:Arial,Helvetica,sans-serif;color:#1f2a36;padding:20px}
.card{background:#fff;border:1px solid #e5e0d8;border-radius:14px;max-width:420px;width:100%;padding:28px;text-align:center}
h1{font-size:18px;margin:0 0 12px}p{font-size:14px;line-height:1.6;margin:0 0 18px}
button{padding:10px 22px;font-size:14px;border:0;border-radius:8px;background:#FD8C4E;color:#1f2a36;font-weight:700;cursor:pointer}</style>
</head><body><div class="card"><h1>WILD GEESE</h1>${inner}</div></body></html>`;
  return new Response(html, {
    status: 200,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store, private", "X-Robots-Tag": "noindex, nofollow" }
  });
}

export async function onRequestGet(context) {
  const { request, env } = context;
  const token = new URL(request.url).searchParams.get("t") || "";
  let log = null;
  try { log = await findLog(env, token); } catch {}
  const lang = (log && COPY[log.language]) ? log.language : "en";
  const c = COPY[lang];
  if (!log) return page(lang, `<p>${esc(c.bad)}</p>`);
  const email = maskEmail(log.to_email);
  return page(lang, `<p>${esc(c.ask.replace("{email}", email))}</p>
<form method="POST" action="/api/track/unsubscribe?t=${esc(token)}"><input type="hidden" name="confirm" value="1"><button type="submit">${esc(c.btn)}</button></form>`);
}

export async function onRequestPost(context) {
  const { request, env } = context;
  const token = new URL(request.url).searchParams.get("t") || "";
  let log = null;
  try { log = await findLog(env, token); } catch {}
  // 一键退订（邮箱客户端发 List-Unsubscribe=One-Click）与确认页按钮都算明确的退订动作
  let source = "confirm_page";
  try {
    const text = await request.text();
    if (/List-Unsubscribe=One-Click/i.test(text)) source = "one_click";
  } catch {}
  const lang = (log && COPY[log.language]) ? log.language : "en";
  const c = COPY[lang];
  if (log) {
    try {
      await recordUnsubscribe(env, { email: log.to_email, leadId: log.lead_id, logId: log.id, source });
    } catch (e) {
      console.error("unsubscribe failed", e && e.message || e);
    }
  }
  if (source === "one_click") return new Response("OK", { status: 200, headers: { "Cache-Control": "no-store" } });
  return page(lang, `<p>${esc((log ? c.done : c.bad).replace("{email}", maskEmail(log && log.to_email)))}</p>`);
}
