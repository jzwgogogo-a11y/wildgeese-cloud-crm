import { jsonResponse } from "../_utils.js";
import { inferLanguageFromCountry } from "./leads.js";
import { getUserMailSettings } from "./crm-settings.js";
import { ensureColumns } from "../_schema.js";

function buildSignature(settings) {
  const name = (settings && settings.sender_name) || "WILD GEESE Workwear";
  const wa = (settings && settings.whatsapp) || "+86 18552709488";
  const phone = (settings && settings.phone) || "";
  const contactLine = [
    "https://wildgeeseworkwear.com",
    wa ? `WhatsApp: ${wa}` : "",
    phone && phone !== wa ? `Tel: ${phone}` : ""
  ].filter(Boolean).join(" | ");
  return `${name} (BSCI · OEKO-TEX 100)\n${contactLine}`;
}

function greetingFor(lead, lang) {
  const contact = String(lead.contact || "").trim();
  const company = String(lead.company || "your team").trim();
  const parts = contact.split(/\s+/).filter(Boolean);
  const first = parts[0] || "";
  const last = parts.length > 1 ? parts[parts.length - 1] : first;

  if (lang === "de") return last ? `Hallo Herr/Frau ${last},` : `Hallo ${company}-Team,`;
  if (lang === "fr") return first ? `Bonjour ${first},` : `Bonjour l'équipe ${company},`;
  if (lang === "es") return first ? `Hola ${first},` : `Hola equipo de ${company},`;
  if (lang === "pt") return first ? `Olá ${first},` : `Olá equipe da ${company},`;
  if (lang === "ru") return first ? `Здравствуйте, ${first}!` : `Здравствуйте, команда ${company}!`;
  if (lang === "ar") return first ? `مرحباً ${first}،` : `مرحباً فريق ${company}،`;
  if (lang === "zh") return first ? `您好 ${contact}：` : `您好 ${company} 团队：`;
  return first ? `Hi ${first},` : `Hi ${company} Team,`;
}

function angleContext(lead) {
  const raw = `${lead.business_type || ""} ${lead.notes || ""}`.toLowerCase();
  const country = String(lead.country || "").toLowerCase();
  const isPrivateLabel = /private|own-brand|oem|odm|manufacturer|自有品牌|贴牌/.test(raw);
  const isTender = /tender|procurement|world bank|招标/.test(raw);
  const isEu = /germany|france|spain|italy|uk|netherlands|austria|switzerland|poland|belgium|sweden|europe|德|法|欧/.test(country);
  const isHotRain = /philippines|singapore|malaysia|indonesia|thailand|vietnam|qatar|uae|saudi|oman|kuwait|中东|菲律宾/.test(country);
  return { isPrivateLabel, isTender, isEu, isHotRain };
}

/**
 * 精炼深度开发信（告别冗长模板，控制在 60-90 词内，3 种场景一键切换）：
 * - intro: 首封破冰（按客户类型/市场直击 1 个核心痛点 + 低阻力提问）
 * - followup: 3 天跟进（超短 3 句，不重复自我介绍）
 * - sample: 样品与报价推进（适合高意向/已回复，直给 MOQ 100 + 打样）
 */
function buildLocalizedDraft(lead, lang, stage = "intro", settings = null) {
  const SIGNATURE = buildSignature(settings);
  const company = String(lead.company || "your company").trim();
  const greet = greetingFor(lead, lang);
  const ctx = angleContext(lead);

  // 中文对照（按场景动态对应）
  const zhMap = {
    intro: {
      subject: ctx.isPrivateLabel
        ? `给 ${company} 的贴牌补单方案：EN 20471 反光工装 100 件起订`
        : ctx.isTender
          ? `关于 ${company} 防护工装采购：EN ISO 20471 / EN 343 工厂直供`
          : `关于 ${company} 的反光/防护工装供应（MOQ 100 件）`,
      body: [
        `您好 ${lead.contact || company + " 团队"}：`,
        "",
        ctx.isPrivateLabel
          ? `看到贵司在推自有品牌工装。很多品牌商在扩新款或补小单时，常被大厂 500–1000 件起订量卡住。`
          : `看到贵司在当地供应专业劳保/反光工装。如果您需要一家起订量灵活、欧标认证齐全的备选源头工厂，我们可以帮到您。`,
        "",
        `WILD GEESE（2008 年建厂，BSCI + OEKO-TEX 100）专做 EN ISO 20471 反光服、EN 343 防水雨衣与 FR 阻燃工装，支持 100 件起订 OEM/ODM 贴牌，帮您降低库存压力。`,
        "",
        `方便发一份 2026 热销款 FOB 报价表给您比一下成本吗？`,
        "",
        SIGNATURE
      ].join("\n")
    },
    followup: {
      subject: `跟进：${company} 反光/防护工装 2026 FOB 报价表`,
      body: [
        `您好 ${lead.contact || company + " 团队"}：`,
        "",
        `简单跟进一下前几天的邮件——怕被淹没在收件箱里。`,
        "",
        `我们刚更新了 2026 欧标反光马甲、EN 343 透气雨衣和阻燃工装的出厂价（100 件起订，可贴贵司 Logo）。如果您近期有补货或比价计划，回复「目录」我直接发您一份精简 PDF，不打扰您太多时间。`,
        "",
        SIGNATURE
      ].join("\n")
    },
    sample: {
      subject: `${company} 防护工装样品与定制打样确认`,
      body: [
        `您好 ${lead.contact || company + " 团队"}：`,
        "",
        `如果您想先看实物做工与反光条亮度，我们可以直接安排 1–2 款主力样衣（EN ISO 20471 反光夹克/马甲或 EN 343 防水雨衣）寄给贵司实测。`,
        "",
        `支持按贵司尺码表和 Logo 打样，大货 MOQ 100 件起，附完整检测报告。您目前最关注哪几个款式？`,
        "",
        SIGNATURE
      ].join("\n")
    }
  };

  const zh = zhMap[stage] || zhMap.intro;
  if (lang === "zh") {
    return { lang: "zh", stage, subject: zh.subject, body: zh.body, zhSubject: zh.subject, zhBody: zh.body };
  }

  // 德语（精炼商务风格，直接切痛点）
  if (lang === "de") {
    if (stage === "followup") {
      return {
        lang: "de", stage,
        subject: `Kurze Rückfrage: EN ISO 20471 Warnschutz-FOB-Liste für ${company}`,
        body: [
          greet, "",
          "ich wollte meine letzte E-Mail kurz nach oben holen, falls sie untergegangen ist.",
          "",
          "Unsere aktualisierte 2026er FOB-Preisliste für EN ISO 20471 Warnschutz- und EN 343 Regenbekleidung (BSCI-Werk, ab MOQ 100 Stück, Eigenmarke möglich) liegt bereit. Ein kurzes „Ja“ genügt und ich sende sie Ihnen unverbindlich zu.",
          "", "Viele Grüße", SIGNATURE
        ].join("\n"),
        zhSubject: zh.subject, zhBody: zh.body
      };
    }
    if (stage === "sample") {
      return {
        lang: "de", stage,
        subject: `Musterprüfung EN ISO 20471 / EN 343 für ${company}`,
        body: [
          greet, "",
          "damit Sie Verarbeitung, Reflexstreifen und Stoffe direkt prüfen können, senden wir Ihnen gerne 1–2 Referenzmuster (Warnschutzjacke EN ISO 20471 oder Regenbekleidung EN 343) samt Prüfberichten zu.",
          "",
          "Individuelles Branding & Größenspiegel sind ab MOQ 100 Stück möglich. Welche Artikel stehen bei Ihnen als Nächstes an?",
          "", "Beste Grüße", SIGNATURE
        ].join("\n"),
        zhSubject: zh.subject, zhBody: zh.body
      };
    }
    return {
      lang: "de", stage: "intro",
      subject: `Warnschutz EN ISO 20471 ab 100 Stück – Direktlieferant für ${company}`,
      body: [
        greet, "",
        ctx.isPrivateLabel
          ? `mir ist aufgefallen, dass ${company} eigene Workwear-Linien führt. Viele Marken stoßen bei kleineren Nachbestellungen oder neuen Styles an hohe MOQs von 500+ Stück.`
          : `mir ist ${company} als Fachhändler für Arbeitsschutz aufgefallen. Falls Sie für Nachbestellungen oder Eigenmarken einen flexiblen Zweitlieferanten direkt ab Werk suchen, könnten wir gut passen.`,
        "",
        "WILD GEESE (BSCI-geprüft, OEKO-TEX 100, seit 2008) fertigt zertifizierte EN ISO 20471 Warnschutz-, EN 343 Regen- und FR-Schutzbekleidung bereits ab MOQ 100 Stück.",
        "",
        "Darf ich Ihnen unsere kompakte 2026er FOB-Preisliste zum unverbindlichen Vergleich senden?",
        "", "Beste Grüße", SIGNATURE
      ].join("\n"),
      zhSubject: zh.subject, zhBody: zh.body
    };
  }

  // 法语
  if (lang === "fr") {
    if (stage === "followup") {
      return {
        lang: "fr", stage,
        subject: `Suivi rapide : tarif usine EN ISO 20471 pour ${company}`,
        body: [
          greet, "",
          "Je me permets une courte relance au cas où mon précédent message se serait perdu.",
          "",
          "Notre tarif FOB 2026 (haute visibilité EN ISO 20471 & pluie EN 343, usine BSCI, dès 100 pièces en marque propre) est prêt. Répondez simplement « Oui » si vous souhaitez le recevoir.",
          "", "Cordialement,", SIGNATURE
        ].join("\n"),
        zhSubject: zh.subject, zhBody: zh.body
      };
    }
    if (stage === "sample") {
      return {
        lang: "fr", stage,
        subject: `Échantillons EN ISO 20471 / EN 343 pour ${company}`,
        body: [
          greet, "",
          "Pour évaluer directement nos tissus et bandes réfléchissantes, nous pouvons expédier 1 à 2 échantillons avec certificats EN ISO 20471 / EN 343.",
          "",
          "Personnalisation logo et marque propre dès 100 pièces. Quels modèles recherchez-vous en priorité ?",
          "", "Cordialement,", SIGNATURE
        ].join("\n"),
        zhSubject: zh.subject, zhBody: zh.body
      };
    }
    return {
      lang: "fr", stage: "intro",
      subject: `Haute visibilité EN ISO 20471 dès 100 pièces – ${company}`,
      body: [
        greet, "",
        `En parcourant l'offre de ${company}, je me suis demandé si vous cherchiez une usine directe plus flexible sur les quantités minimums.`,
        "",
        "WILD GEESE (usine auditée BSCI & OEKO-TEX 100 depuis 2008) produit des vêtements EN ISO 20471, EN 343 et FR en OEM/ODM dès 100 pièces seulement — idéal pour tester de nouveaux modèles sans surstock.",
        "",
        "Puis-je vous envoyer notre grille FOB 2026 pour comparaison ?",
        "", "Cordialement,", SIGNATURE
      ].join("\n"),
      zhSubject: zh.subject, zhBody: zh.body
    };
  }

  // 西语
  if (lang === "es") {
    if (stage === "followup") {
      return {
        lang: "es", stage,
        subject: `Seguimiento breve: lista FOB 2026 de alta visibilidad para ${company}`,
        body: [
          greet, "",
          "Solo paso a retomar mi correo anterior por si quedó enterrado.",
          "",
          "Tengo lista nuestra tarifa FOB 2026 de ropa alta visibilidad (EN ISO 20471 / ANSI 107) y lluvia EN 343 desde 100 unidades con su marca. ¿Se la comparto?",
          "", "Saludos,", SIGNATURE
        ].join("\n"),
        zhSubject: zh.subject, zhBody: zh.body
      };
    }
    if (stage === "sample") {
      return {
        lang: "es", stage,
        subject: `Muestras de ropa laboral certificada para ${company}`,
        body: [
          greet, "",
          "Podemos enviar 1 o 2 muestras físicas (chaleco/chaqueta reflectante EN 20471 o impermeable EN 343) con certificados para que valide la calidad directamente.",
          "",
          "OEM/marca propia desde 100 uds. ¿Qué modelos le interesan primero?",
          "", "Saludos,", SIGNATURE
        ].join("\n"),
        zhSubject: zh.subject, zhBody: zh.body
      };
    }
    return {
      lang: "es", stage: "intro",
      subject: `Ropa alta visibilidad directo de fábrica (MOQ 100) – ${company}`,
      body: [
        greet, "",
        `Vimos que ${company} distribuye ropa laboral y EPP. Muchos importadores nos eligen como fábrica directa para reponer tallas o lanzar marca propia sin atarse a pedidos de 1,000 piezas.`,
        "",
        "WILD GEESE (fábrica BSCI & OEKO-TEX 100 desde 2008) produce alta visibilidad EN 20471, impermeables EN 343 y ropa FR desde solo 100 unidades.",
        "",
        "¿Le envío nuestra lista FOB 2026 para comparar costos?",
        "", "Saludos cordiales,", SIGNATURE
      ].join("\n"),
      zhSubject: zh.subject, zhBody: zh.body
    };
  }

  // 葡语
  if (lang === "pt") {
    return {
      lang: "pt", stage,
      subject: stage === "followup"
        ? `Retomando: tabela FOB 2026 de EPIs para ${company}`
        : `Uniformes refletivos direto da fábrica (MOQ 100) – ${company}`,
      body: [
        greet, "",
        stage === "followup"
          ? "Passando rapidamente para retomar meu e-mail anterior. Nossa tabela FOB 2026 (EN ISO 20471, EN 343, marca própria a partir de 100 peças) está pronta — posso enviar?"
          : `Vimos o trabalho da ${company} em EPIs. A WILD GEESE (fábrica BSCI & OEKO-TEX 100 desde 2008) produz vestuário refletivo EN 20471, impermeável EN 343 e FR com MOQ a partir de 100 peças para reduzir estoque parado.\n\nPosso enviar nossa tabela FOB 2026 para comparação?`,
        "", "Atenciosamente,", SIGNATURE
      ].join("\n"),
      zhSubject: zh.subject, zhBody: zh.body
    };
  }

  // 俄语
  if (lang === "ru") {
    return {
      lang: "ru", stage,
      subject: stage === "followup"
        ? `Повторно: прайс FOB 2026 на спецодежду для ${company}`
        : `Сигнальная спецодежда EN 20471 напрямую с фабрики (от 100 шт.) – ${company}`,
      body: [
        greet, "",
        stage === "followup"
          ? "Коротко напоминаю о прошлом письме. Актуальный прайс FOB 2026 на сигнальную (EN 20471) и влагозащитную (EN 343) спецодежду от 100 шт. готов — направить вам?"
          : `Мы заметили ${company} среди поставщиков СИЗ. Фабрика WILD GEESE (BSCI, OEKO-TEX 100, с 2008 г.) отшивает сигнальную одежду EN 20471, влагозащиту EN 343 и огнестойкую спецодежду под вашим брендом от 100 штук.\n\nПрислать краткий прайс-лист FOB 2026 для сравнения?`,
        "", "С уважением,", SIGNATURE
      ].join("\n"),
      zhSubject: zh.subject, zhBody: zh.body
    };
  }

  // 阿语
  if (lang === "ar") {
    return {
      lang: "ar", stage,
      subject: stage === "followup"
        ? `متابعة سريعة: قائمة أسعار المصنع 2026 لـ ${company}`
        : `ملابس عمل عاكسة EN 20471 مباشرة من المصنع (الحد الأدنى 100 قطعة) – ${company}`,
      body: [
        greet, "",
        stage === "followup"
          ? "متابعة سريعة لرسالتي السابقة: قائمة أسعار المصنع FOB 2026 للملابس العاكسة والوقائية (بداية من 100 قطعة مع شعاركم) جاهزة. هل أرسلها لكم؟"
          : `اطلعنا على نشاط ${company} في توريد معدات السلامة. في مصنع WILD GEESE (معتمد BSCI و OEKO-TEX 100 منذ 2008)، ننتج ملابس عاكسة EN 20471 ومضادة للحريق والمطر بحد أدنى مرن يبدأ من 100 قطعة فقط مع تخصيص الشعار.\n\nهل أرسل لكم قائمة أسعار FOB 2026 للمقارنة؟`,
        "", "مع التحية،", SIGNATURE
      ].join("\n"),
      zhSubject: zh.subject, zhBody: zh.body
    };
  }

  // 英语（默认：精炼、切痛点、高回复率）
  if (stage === "followup") {
    return {
      lang: "en", stage,
      subject: `Quick follow-up: 2026 FOB price list for ${company}`,
      body: [
        greet, "",
        "Just floating this back to the top in case it got buried.",
        "",
        "Our 2026 FOB sheet for EN ISO 20471 / ANSI 107 hi-vis gear and EN 343 breathable rainwear (BSCI factory, MOQ 100 pcs, custom branding) is ready. Reply \"yes\" and I'll send the 1-page PDF right over.",
        "", "Best,", SIGNATURE
      ].join("\n"),
      zhSubject: zh.subject, zhBody: zh.body
    };
  }
  if (stage === "sample") {
    return {
      lang: "en", stage,
      subject: `Workwear sample check for ${company} (MOQ 100 pcs)`,
      body: [
        greet, "",
        "If you'd like to check stitching, fabric weight, and reflective tape brightness firsthand, we can ship 1–2 reference samples (EN ISO 20471 hi-vis or EN 343 rainwear) along with test reports.",
        "",
        "Custom logo & private-label runs start at just 100 pcs. Which style is most relevant for your next restock?",
        "", "Best regards,", SIGNATURE
      ].join("\n"),
      zhSubject: zh.subject, zhBody: zh.body
    };
  }

  const hook = ctx.isPrivateLabel
    ? `I noticed ${company} runs its own workwear line — many private-label brands tell us 500–1,000 pc factory MOQs slow down restocks and new-style launches.`
    : ctx.isHotRain
      ? `I came across ${company} in the PPE market — if you're sourcing high-visibility gear or breathable waterproof rainwear built for heavy rain and heat, we may be a strong factory backup.`
      : `I noticed ${company} supplies protective workwear — if you're looking for a direct factory with low MOQs for fast restocks or private label, we could be a strong fit.`;

  return {
    lang: "en", stage: "intro",
    subject: `Hi-Vis & Protective Workwear (MOQ 100 pcs) for ${company}`,
    body: [
      greet, "",
      hook, "",
      "At WILD GEESE (BSCI & OEKO-TEX 100 factory since 2008), we manufacture certified EN ISO 20471 / ANSI 107 hi-vis, EN 343 rainwear, and FR apparel starting at just 100 pcs with full custom branding.",
      "",
      "Would you like our 2026 FOB price sheet to compare landed cost?",
      "", "Best regards,", SIGNATURE
    ].join("\n"),
    zhSubject: zh.subject, zhBody: zh.body
  };
}

export async function onRequestGet(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const leadId = Number(url.searchParams.get("leadId"));
  const userId = (context.data && context.data.user && context.data.user.id) || "jiangziwen";
  const userSettings = await getUserMailSettings(env, userId);
  const fromEmail = userSettings.sender_email || (env && env.OUTREACH_FROM_EMAIL) || "sales@mail.wildgeeseworkwear.com";

  await ensureColumns(env, [["crm_email_logs","stage","TEXT DEFAULT ''"]]);
  try {
    let logs = [];
    if (leadId && Number.isInteger(leadId)) {
      const res = await env.DB.prepare(
        `SELECT id, lead_id, to_email, from_email, language, subject, body, status, operator, created_at, stage
         FROM crm_email_logs WHERE lead_id = ? ORDER BY id DESC LIMIT 30`
      ).bind(leadId).all();
      logs = res.results || [];
    }
    return jsonResponse({ ok: true, fromEmail, logs });
  } catch (e) {
    return jsonResponse({ ok: false, error: "server_error", detail: String(e && e.message || e) }, 500);
  }
}

export async function onRequestPost(context) {
  const { request, env } = context;
  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ ok: false, error: "invalid_json" }, 400);
  }

  const action = String(body && body.action || "draft");
  const leadId = Number(body && body.leadId);
  if (!leadId || !Number.isInteger(leadId)) {
    return jsonResponse({ ok: false, error: "invalid_lead_id" }, 400);
  }

  const lead = await env.DB.prepare(`SELECT * FROM crm_leads WHERE id = ?`).bind(leadId).first();
  if (!lead) {
    return jsonResponse({ ok: false, error: "lead_not_found" }, 404);
  }

  const lang = inferLanguageFromCountry(lead.country, body.language || lead.language);
  const stage = ["intro", "followup", "sample"].includes(body.stage)
    ? body.stage
    : (lead.email_count > 0 ? "followup" : "intro");

  const userId = (context.data && context.data.user && context.data.user.id) || "jiangziwen";
  const userSettings = await getUserMailSettings(env, userId);

  if (action === "draft") {
    let draft = buildLocalizedDraft(lead, lang, stage, userSettings);
    const tpl = userSettings.templates && userSettings.templates[stage + "_" + lang];
    if (tpl && (tpl.subject || tpl.body)) {
      const fill = (t) => String(t || "").replaceAll("{company}", lead.company || "").replaceAll("{contact}", lead.contact || "").replaceAll("{sender_name}", userSettings.sender_name || "").replaceAll("{country}", lead.country || "");
      draft = { ...draft, subject: tpl.subject ? fill(tpl.subject) : draft.subject, body: tpl.body ? fill(tpl.body) : draft.body, customTemplate: true };
    }
    return jsonResponse({ ok: true, draft, to: lead.email || "", fromEmail: userSettings.sender_email });
  }

  if (action === "log_manual") {
    const toEmail = String(body.to || lead.email || "").trim().toLowerCase();
    const subject = String(body.subject || "").trim().slice(0, 200);
    const emailBody = String(body.body || "").trim().slice(0, 8000);
    if (!toEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(toEmail)) {
      return jsonResponse({ ok: false, error: "invalid_to_email" }, 400);
    }
    if (!subject || !emailBody) {
      return jsonResponse({ ok: false, error: "subject_and_body_required" }, 400);
    }

    const fromAddr = userSettings.sender_email || (env && env.OUTREACH_FROM_EMAIL) || "sales@mail.wildgeeseworkwear.com";
    const operator = (context.data && context.data.user && context.data.user.name) || "蒋子文";
    const prevCount = Number(lead.email_count || 0);
    const followDays = prevCount === 0 ? 3 : prevCount === 1 ? 7 : 14;
    const nextFollow = new Date(Date.now() + followDays * 86400 * 1000).toISOString().slice(0, 10);

    await ensureColumns(env, [["crm_email_logs","stage","TEXT DEFAULT ''"]]);
    await env.DB.prepare(
      `INSERT INTO crm_email_logs (lead_id, to_email, from_email, language, subject, body, status, operator, stage)
       VALUES (?, ?, ?, ?, ?, ?, 'sent', ?, ?)`
    ).bind(leadId, toEmail, fromAddr, lang, subject, emailBody, operator, stage).run();
    await env.DB.prepare(
      `UPDATE crm_leads SET status = CASE WHEN status = 'new' THEN 'emailed' ELSE status END,
       language = ?, email_count = email_count + 1, last_emailed_at = datetime('now'),
       next_follow_at = ?, updated_at = datetime('now') WHERE id = ?`
    ).bind(lang, nextFollow, leadId).run();
    return jsonResponse({ ok: true, mode: "manual_logged", nextFollow, followDays });
  }

  return jsonResponse({ ok: false, error: "unknown_action" }, 400);
}
