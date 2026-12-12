// POST /api/admin/leads：导入、新增、批量操作
// （从 leads.js 原样搬出，逻辑未改；文件长度规则见仓库根目录 AGENTS.md）
import { jsonResponse } from "../../_utils.js";
import { cleanupScrapedLeads, ensureLeadLibraries } from "./library.js";
import { ensureColumns, LEAD_EXTRA } from "../../_schema.js";
import { CRM_USERS, resolveCrmUser } from "../../_auth.js";
import { cleanStr, extractHost, normalizeEmail, normalizeWebsite, inferLanguageFromCountry, normalizeChannel, VALID_STATUS, normalizeCompanySize, normalizeCustomsCount, normalizeCustomsStatus, normalizeKeyPersonStatus, normalizeChannelVerdict, normalizeChannelConfidence, normalizeLeadLibrary, GENERIC_PREFIX_RE, KEY_STATUSES, KEY_VALUE_SCORE_THRESHOLD } from "./rules.js";
import { normalizeTriState, evaluateLeadQuality } from "./quality.js";

export async function handleLeadsPost(context) {
  const { request, env } = context;
  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ ok: false, error: "invalid_json" }, 400);
  }

  // 抓取库清理：{ action: "cleanup_scraped", dryRun: true } 先报可删家数；
  // 真删必须带 confirm: "cleanup_scraped"，防误触。只删抓取库未发信存量（见 cleanupScrapedLeads）。
  if (body && body.action === "cleanup_scraped") {
    try {
      const dryRun = body.dryRun !== false;
      if (!dryRun && body.confirm !== "cleanup_scraped") {
        return jsonResponse({ ok: false, error: "confirm_required", message: "清理抓取库需要确认" }, 400);
      }
      const extraProtected = Array.isArray(body.protectedIds)
        ? body.protectedIds.map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 2000) : [];
      const result = await cleanupScrapedLeads(env, dryRun, extraProtected);
      return jsonResponse({ ok: true, dryRun, ...result });
    } catch (e) {
      return jsonResponse({ ok: false, error: "server_error", message: "清理抓取库失败：" + String(e && e.message || e) }, 500);
    }
  }

  const rawList = Array.isArray(body && body.items) ? body.items : [body];
  if (!rawList.length || rawList.length > 500) {
    return jsonResponse({ ok: false, error: "invalid_batch_size" }, 400);
  }

  // 深挖更新不改库归属：重算前先快照各线索当前库，更新时按快照保留
  // （补全可能让分数波动、清邮箱降分，不能因此把关键线索降级/已发信挪库）。
  const preUpdateLibraries = new Map();
  const bodyIsUpdate = body && (body.update === true || body.mode === "update" || body.import_mode === "update"
    || (Array.isArray(body.items) && body.items.some((it) => it && (it.update === true || it._update === true || it.mode === "update"))));
  if (bodyIsUpdate) {
    try {
      await ensureColumns(env, LEAD_EXTRA);
      const snap = await env.DB.prepare(`SELECT id, lead_library FROM crm_leads`).all();
      for (const r of snap.results || []) preUpdateLibraries.set(r.id, String(r.lead_library || ""));
    } catch {}
  }
  await ensureLeadLibraries(env, true);
  const currentUser = (context.data && context.data.user) || CRM_USERS[0];
  const defaultSource = cleanStr(body && body.source, 60) || "manual";
  const defaultOwner = body && body.owner ? resolveCrmUser(body.owner).name : currentUser.name;
  const minScore = Math.max(0, Math.min(100, Number(body && body.minScore) || 0));
  const targetMarket = cleanStr(body && body.targetMarket, 120);
  const targetCount = Number(body && body.targetCount) || 0;

  let inserted = 0;
  let updated = 0;
  let updateNotFound = 0;
  const updatedIds = [];
  const updateNotFoundCompanies = [];
  let skipped = 0;
  let filteredLowScore = 0;
  let filteredBelowKey = 0;
  let filteredCompetitor = 0;
  let scoreSum = 0;
  const createdIds = [];
  const channelCounts = {};
  const libraryCounts = { scraped: 0, key: 0, sent: 0 };

  try {
    // Load existing emails & hosts once for fast, accurate global dedupe
    // 深挖补全更新要按 email/company 匹配存量并合并字段，一并把可补全列读出来
    const existingRes = await env.DB.prepare(
      `SELECT id, company, contact, contact_title, email, phone, whatsapp, website, country, language, business_type, product_tags, source, muse_channel, status, quality_grade, company_size, employee_range, size_basis, customs_import_count_12m, customs_last_import_at, customs_source, customs_status, lead_library, lead_library_manual, upstream_partners, downstream_customers, customs_origin_countries, customs_main_suppliers, customs_volume, customs_detail, legal_representative, key_person_name, key_person_title, key_person_email, key_person_phone, key_person_source, key_person_status, key_person_note, channel_verdict, channel_basis, channel_confidence, breakthrough_score, has_own_factory, imports_from_china, pain_points, breakthrough_notes, founded_year, branch_count, has_ecommerce, expansion_signals, email_count, last_emailed_at, notes FROM crm_leads`
    ).all();
    const existingEmails = new Set();
    const existingHosts = new Set();
    const existingCompanyCountry = new Set();
    const companyKey = (company, country) => `${String(company || "").trim().toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]+/g, "")}|${String(country || "").trim().toLowerCase()}`;
    const existingByEmail = new Map();
    const existingByCompany = new Map();
    for (const row of existingRes.results || []) {
      const rowEmail = String(row.email || "").trim().toLowerCase();
      if (rowEmail) { existingEmails.add(rowEmail); existingByEmail.set(rowEmail, row); }
      if (row.website) {
        const h = extractHost(row.website);
        if (h) existingHosts.add(h);
      }
      if (row.company) {
        existingCompanyCountry.add(companyKey(row.company, row.country));
        const ck = companyKey(row.company, "");
        if (!existingByCompany.has(ck)) existingByCompany.set(ck, []);
        existingByCompany.get(ck).push(row);
      }
    }
    const bodyUpdateMode = body && (body.update === true || body.mode === "update" || body.import_mode === "update");

    for (const raw of rawList) {
      if (!raw || typeof raw !== "object") { skipped += 1; continue; }
      const company = cleanStr(raw.company || raw.companyName || raw.name, 200);
      if (!company) { skipped += 1; continue; }

      const email = normalizeEmail(raw.email);
      const website = normalizeWebsite(raw.website || raw.sourceUrl || raw.url);
      const host = website ? extractHost(website) : "";
      const contact = cleanStr(raw.contact || raw.contactName, 120);
      const contactTitle = cleanStr(raw.contact_title || raw.contactTitle || raw.title, 120);
      const phone = cleanStr(raw.phone, 80);
      const whatsapp = cleanStr(raw.whatsapp, 80);
      const country = cleanStr(raw.country, 80);
      const language = inferLanguageFromCountry(country, raw.language || raw.lang);
      const businessType = cleanStr(raw.business_type || raw.businessType || raw.business, 200);
      const productTags = cleanStr(raw.product_tags || raw.productTags || raw.tags, 200);
      const source = cleanStr(raw.source, 60) || defaultSource;
      const museChannel = normalizeChannel(raw.muse_channel || raw.channel || body.channel, source);
      const owner = raw.owner ? resolveCrmUser(raw.owner).name : defaultOwner;
      const status = VALID_STATUS.has(raw.status) ? raw.status : "new";
      const nextFollowAt = cleanStr(raw.next_follow_at || raw.nextFollowAt, 30);
      const notes = cleanStr(raw.notes || raw.remark, 2000);
      const estAmount = Math.max(0, Number(raw.estimated_amount ?? raw.estimatedAmount) || 0);
      const currency = cleanStr(raw.currency, 8).toUpperCase() || "USD";
      const nextAction = cleanStr(raw.next_action || raw.nextAction, 200);
      const lostReason = cleanStr(raw.lost_reason || raw.lostReason, 200);
      const companySize = normalizeCompanySize(raw.company_size || raw.companySize || raw.size);
      const employeeRange = cleanStr(raw.employee_range || raw.employeeRange, 60);
      const sizeBasis = cleanStr(raw.size_basis || raw.sizeBasis, 500);
      const customsCount = normalizeCustomsCount(raw.customs_import_count_12m ?? raw.customsImportCount12m ?? raw.customs_count, raw.customs_status || raw.customsStatus);
      const customsStatus = normalizeCustomsStatus(raw.customs_status || raw.customsStatus, customsCount);
      const customsLastImportAt = cleanStr(raw.customs_last_import_at || raw.customsLastImportAt, 30);
      const customsSource = cleanStr(raw.customs_source || raw.customsSource, 300);
      const upstreamPartners = cleanStr(raw.upstream_partners || raw.upstreamPartners || raw.upstream, 1000);
      const downstreamCustomers = cleanStr(raw.downstream_customers || raw.downstreamCustomers || raw.downstream, 1000);
      const customsOriginCountries = cleanStr(raw.customs_origin_countries || raw.customsOriginCountries, 300);
      const customsMainSuppliers = cleanStr(raw.customs_main_suppliers || raw.customsMainSuppliers, 500);
      const customsVolume = cleanStr(raw.customs_volume || raw.customsVolume, 300);
      const customsDetail = cleanStr(raw.customs_detail || raw.customsDetail, 2000);
      const legalRepresentative = cleanStr(raw.legal_representative || raw.legalRepresentative, 200);
      const keyPersonName = cleanStr(raw.key_person_name || raw.keyPersonName, 120);
      const keyPersonTitle = cleanStr(raw.key_person_title || raw.keyPersonTitle, 160);
      const keyPersonEmail = normalizeEmail(raw.key_person_email || raw.keyPersonEmail);
      const keyPersonPhone = cleanStr(raw.key_person_phone || raw.keyPersonPhone, 80);
      const keyPersonSource = cleanStr(raw.key_person_source || raw.keyPersonSource, 500);
      const keyPersonStatus = normalizeKeyPersonStatus(raw.key_person_status || raw.keyPersonStatus, keyPersonName);
      const keyPersonNote = cleanStr(raw.key_person_note || raw.keyPersonNote, 500);
      const channelVerdict = normalizeChannelVerdict(raw.channel_verdict || raw.channelVerdict);
      const channelBasis = cleanStr(raw.channel_basis || raw.channelBasis, 1000);
      const channelConfidence = normalizeChannelConfidence(raw.channel_confidence || raw.channelConfidence);
      const hasOwnFactory = normalizeTriState(raw.has_own_factory ?? raw.hasOwnFactory);
      const importsFromChina = normalizeTriState(raw.imports_from_china ?? raw.importsFromChina);
      const painPoints = cleanStr(raw.pain_points || raw.painPoints, 1000);
      const breakthroughNotes = cleanStr(raw.breakthrough_notes || raw.breakthroughNotes, 1000);
      const foundedYear = Math.max(0, Math.min(2100, Math.round(Number(raw.founded_year ?? raw.foundedYear) || 0)));
      const branchCount = Math.max(0, Math.min(10000, Math.round(Number(raw.branch_count ?? raw.branchCount) || 0)));
      const hasEcommerce = normalizeTriState(raw.has_ecommerce ?? raw.hasEcommerce);
      const expansionSignals = cleanStr(raw.expansion_signals || raw.expansionSignals, 500);

      // 深挖补全更新（2026-12-10 用户定）：条目带 update 标记（或整批 update/mode=update）时，
      // 按 email 优先、company（+country，如提供）次之匹配存量，只合并补全字段：
      // 不新建、不改发信状态/跟进/负责人/库归属，空值不覆盖已有值，notes/info_sources 并入去重；
      // 显式修正用 clear_email / clear_key_person_email / clear_fields:["email",...]，或 new_email 换邮箱。
      // 匹配不到只计数汇报，绝不顺手新建（避免深挖文件把已清理客户又塞回来）。
      const isUpdateItem = bodyUpdateMode || raw.update === true || raw._update === true
        || raw.mode === "update" || raw.import_mode === "update";
      if (isUpdateItem) {
        let target = email ? existingByEmail.get(email) : null;
        if (!target) {
          const cands = existingByCompany.get(companyKey(company, "")) || [];
          const filtered = country
            ? cands.filter((r) => String(r.country || "").trim().toLowerCase() === country.toLowerCase())
            : cands;
          if (filtered.length === 1) target = filtered[0];
        }
        if (!target) {
          updateNotFound += 1;
          updateNotFoundCompanies.push(company);
          continue;
        }
        const merged = { ...target };
        const putText = (col, val) => { if (String(val || "").trim()) merged[col] = val; };
        putText("contact", contact); putText("contact_title", contactTitle);
        putText("phone", phone); putText("whatsapp", whatsapp);
        putText("website", website); putText("country", country);
        putText("business_type", businessType); putText("product_tags", productTags);
        putText("employee_range", employeeRange); putText("size_basis", sizeBasis);
        putText("customs_last_import_at", customsLastImportAt);
        putText("customs_source", customsSource);
        putText("upstream_partners", upstreamPartners);
        putText("downstream_customers", downstreamCustomers);
        putText("customs_origin_countries", customsOriginCountries);
        putText("customs_main_suppliers", customsMainSuppliers);
        putText("customs_volume", customsVolume);
        putText("customs_detail", customsDetail);
        putText("legal_representative", legalRepresentative);
        putText("key_person_name", keyPersonName);
        putText("key_person_title", keyPersonTitle);
        putText("key_person_email", keyPersonEmail);
        putText("key_person_phone", keyPersonPhone);
        putText("key_person_note", keyPersonNote);
        putText("channel_basis", channelBasis);
        putText("pain_points", painPoints);
        putText("breakthrough_notes", breakthroughNotes);
        putText("expansion_signals", expansionSignals);
        if (foundedYear) merged.founded_year = foundedYear;
        if (branchCount) merged.branch_count = branchCount;
        if (hasEcommerce !== "unknown") merged.has_ecommerce = hasEcommerce;
        // 枚举/三态：只有明确结论才覆盖，unknown/unchecked 不冲掉已核实值
        if (companySize !== "unknown") merged.company_size = companySize;
        if (customsStatus !== "unchecked") merged.customs_status = customsStatus;
        if (raw.customs_import_count_12m !== undefined || raw.customsImportCount12m !== undefined || raw.customs_count !== undefined) {
          if (customsCount >= 0) merged.customs_import_count_12m = customsCount;
        }
        if (channelVerdict !== "unknown") merged.channel_verdict = channelVerdict;
        if (channelConfidence) merged.channel_confidence = channelConfidence;
        if (hasOwnFactory !== "unknown") merged.has_own_factory = hasOwnFactory;
        if (importsFromChina !== "unknown") merged.imports_from_china = importsFromChina;
        if (keyPersonStatus !== "unchecked") merged.key_person_status = keyPersonStatus;
        if (merged.key_person_name) merged.key_person_status = "found";
        // notes / info_sources 并入去重（信息来源统一并到 key_person_source，前端折叠展示）
        const mergeAppend = (existing, addition, sep, max) => {
          const cur = String(existing || "").trim();
          const add = String(addition || "").trim();
          if (!add) return cur;
          if (!cur) return add.slice(0, max);
          const parts = cur.split(sep).map((x) => x.trim()).filter(Boolean);
          for (const piece of add.split(sep).map((x) => x.trim()).filter(Boolean)) {
            if (!parts.includes(piece) && !cur.includes(piece)) parts.push(piece);
          }
          return parts.join(sep).slice(0, max);
        };
        merged.notes = mergeAppend(target.notes, notes, "；", 2000);
        merged.key_person_source = mergeAppend(
          mergeAppend(target.key_person_source, keyPersonSource, " ; ", 2000),
          cleanStr(raw.info_sources || raw.infoSources, 2000), " ; ", 2000);
        // 邮箱显式修正：clear_email 清空未验证邮箱（如聚合站猜的）；new_email 换新邮箱；
        // 按公司匹配且条目邮箱与存量不同、又不与别家冲突时，视为补全到的正确邮箱一并更新。
        const clearFields = new Set(Array.isArray(raw.clear_fields) ? raw.clear_fields.map(String) : []);
        if (raw.clear_email === true) clearFields.add("email");
        if (raw.clear_key_person_email === true) clearFields.add("key_person_email");
        const CLEARABLE = ["email", "key_person_email", "key_person_phone", "phone", "whatsapp", "website", "contact", "contact_title", "key_person_name", "key_person_title"];
        for (const col of CLEARABLE) if (clearFields.has(col)) merged[col] = "";
        const newEmail = normalizeEmail(raw.new_email || raw.newEmail);
        const candidateEmail = newEmail || (email && email !== String(target.email || "").toLowerCase() ? email : "");
        if (candidateEmail && !clearFields.has("email")) {
          const holder = existingByEmail.get(candidateEmail);
          if (!holder || holder.id === target.id) merged.email = candidateEmail;
        }
        // 重算分数落库（突破分）；库归属不改：关键库的打手动标记防补全后分数波动被降级，
        // 已发信库靠发信状态天然保留，status/next_follow_at/owner 一律不动。
        const reEvaluated = evaluateLeadQuality(merged);
        merged.breakthrough_score = reEvaluated.breakthrough_score;
        const snapshotLibrary = preUpdateLibraries.get(target.id);
        const keepLibrary = snapshotLibrary !== undefined && snapshotLibrary !== ""
          ? normalizeLeadLibrary(snapshotLibrary, target.status)
          : normalizeLeadLibrary(target.lead_library, target.status);
        const keepKeyManual = keepLibrary === "key"
          ? 1 : Number(target.lead_library_manual || 0);
        await env.DB.prepare(
          `UPDATE crm_leads SET contact=?, contact_title=?, email=?, phone=?, whatsapp=?, website=?, country=?, business_type=?, product_tags=?, company_size=?, employee_range=?, size_basis=?, customs_import_count_12m=?, customs_last_import_at=?, customs_source=?, customs_status=?, lead_library=?, lead_library_manual=?, upstream_partners=?, downstream_customers=?, customs_origin_countries=?, customs_main_suppliers=?, customs_volume=?, customs_detail=?, legal_representative=?, key_person_name=?, key_person_title=?, key_person_email=?, key_person_phone=?, key_person_source=?, key_person_status=?, key_person_note=?, channel_verdict=?, channel_basis=?, channel_confidence=?, breakthrough_score=?, has_own_factory=?, imports_from_china=?, pain_points=?, breakthrough_notes=?, founded_year=?, branch_count=?, has_ecommerce=?, expansion_signals=?, notes=?, updated_at=datetime('now') WHERE id=?`
        ).bind(
          merged.contact || "", merged.contact_title || "", merged.email || "", merged.phone || "", merged.whatsapp || "",
          merged.website || "", merged.country || "", merged.business_type || "", merged.product_tags || "",
          merged.company_size || "unknown", merged.employee_range || "", merged.size_basis || "",
          Number(merged.customs_import_count_12m ?? -1), merged.customs_last_import_at || "", merged.customs_source || "",
          merged.customs_status || "unchecked", keepLibrary, keepKeyManual,
          merged.upstream_partners || "", merged.downstream_customers || "", merged.customs_origin_countries || "",
          merged.customs_main_suppliers || "", merged.customs_volume || "", merged.customs_detail || "",
          merged.legal_representative || "", merged.key_person_name || "", merged.key_person_title || "",
          merged.key_person_email || "", merged.key_person_phone || "", merged.key_person_source || "",
          merged.key_person_status || "unchecked", merged.key_person_note || "",
          merged.channel_verdict || "unknown", merged.channel_basis || "", merged.channel_confidence || "",
          merged.breakthrough_score, merged.has_own_factory || "unknown", merged.imports_from_china || "unknown",
          merged.pain_points || "", merged.breakthrough_notes || "", Number(merged.founded_year || 0), Number(merged.branch_count || 0), merged.has_ecommerce || "unknown", merged.expansion_signals || "", merged.notes || "", target.id
        ).run();
        updated += 1;
        updatedIds.push(target.id);
        // 同步内存索引，后续条目匹配/去重用最新值
        const oldEmail = String(target.email || "").toLowerCase();
        if (oldEmail && oldEmail !== String(merged.email || "").toLowerCase()) {
          existingByEmail.delete(oldEmail); existingEmails.delete(oldEmail);
        }
        if (merged.email) {
          existingByEmail.set(String(merged.email).toLowerCase(), merged);
          existingEmails.add(String(merged.email).toLowerCase());
        }
        Object.assign(target, merged);
        continue;
      }

      // Deduplicate globally across all owners by email or normalized website host (if no email or same host with generic email)
      if (email && existingEmails.has(email)) {
        skipped += 1;
        continue;
      }
      if (host && existingHosts.has(host) && (!email || GENERIC_PREFIX_RE.test(email))) {
        skipped += 1;
        continue;
      }
      // 同公司同国家重复（换联系人邮箱/域名写法绕过上面两道时）：按公司+国家去重；
      // 同集团不同国家子公司（country 不同）不误杀
      if (existingCompanyCountry.has(companyKey(company, country))) {
        skipped += 1;
        continue;
      }

      // Evaluate quality score before insertion when minScore threshold is enforced
      const evaluated = evaluateLeadQuality({
        company, contact, contact_title: contactTitle, email, phone, whatsapp,
        website, country, language, business_type: businessType, product_tags: productTags,
        source, muse_channel: museChannel, status, email_count: 0, notes,
        company_size: companySize, employee_range: employeeRange,
        customs_import_count_12m: customsCount, customs_status: customsStatus,
        upstream_partners: upstreamPartners, downstream_customers: downstreamCustomers,
        customs_origin_countries: customsOriginCountries, customs_main_suppliers: customsMainSuppliers,
        customs_volume: customsVolume, customs_detail: customsDetail,
        legal_representative: legalRepresentative, key_person_name: keyPersonName,
        key_person_title: keyPersonTitle, key_person_email: keyPersonEmail, key_person_phone: keyPersonPhone, key_person_status: keyPersonStatus,
        channel_verdict: channelVerdict, channel_basis: channelBasis, channel_confidence: channelConfidence,
        has_own_factory: hasOwnFactory, imports_from_china: importsFromChina,
        pain_points: painPoints, breakthrough_notes: breakthroughNotes,
        founded_year: foundedYear, branch_count: branchCount, has_ecommerce: hasEcommerce, expansion_signals: expansionSignals
      });
      // 同行制造商不入库：我们自己做代工贴牌，不搜国内/目标市场代工同行；
      // 搜客与手动导入同一规则（手动单条新增也走这里，同样丢弃并计数）。
      if (channelVerdict === "competitor" && !KEY_STATUSES.has(status)) {
        filteredCompetitor += 1;
        continue;
      }
      // 只入关键库（用户 2026-12-10 定）：价值分 <80 直接丢弃不保留，不再进抓取库；
      // 显式填 key 也不能绕过。例外只有真实客户：已回复/高意向/已成交、
      // 官网询盘转入（source=website_inquiry 或 muse_channel=inquiry）。
      const isRealCustomer = KEY_STATUSES.has(status)
        || source === "website_inquiry" || museChannel === "inquiry";
      if (!isRealCustomer && evaluated.quality_score < KEY_VALUE_SCORE_THRESHOLD) {
        filteredBelowKey += 1;
        continue;
      }
      // 分库归属：已回复/高意向/成交/询盘转入自动关键库；已发信未回复（价值≥80）自动已发信库；
      // 未发信价值分≥80 自动流入关键线索库。显式填 scraped/sent 无效——
      // 未达标已在上面丢弃，达标一律关键库，发信状态为准。
      const leadLibrary = isRealCustomer ? "key"
        : status === "emailed" ? "sent"
        : "key";
      const leadLibraryManual = 0;

      if (!isRealCustomer && minScore > 0 && evaluated.quality_score < minScore) {
        filteredLowScore += 1;
        continue;
      }

      const res = await env.DB.prepare(
        `INSERT INTO crm_leads (company, contact, contact_title, email, phone, whatsapp, website, country, language, business_type, product_tags, source, muse_channel, owner, status, next_follow_at, notes, estimated_amount, currency, next_action, lost_reason, company_size, employee_range, size_basis, customs_import_count_12m, customs_last_import_at, customs_source, customs_status, lead_library, lead_library_manual, upstream_partners, downstream_customers, customs_origin_countries, customs_main_suppliers, customs_volume, customs_detail, legal_representative, key_person_name, key_person_title, key_person_email, key_person_phone, key_person_source, key_person_status, key_person_note, channel_verdict, channel_basis, channel_confidence, breakthrough_score, has_own_factory, imports_from_china, pain_points, breakthrough_notes, founded_year, branch_count, has_ecommerce, expansion_signals)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(
        company, contact, contactTitle, email, phone, whatsapp, website, country, language,
        businessType, evaluated.product_tags, source, museChannel, owner, status, nextFollowAt, notes, estAmount, currency, nextAction, lostReason,
        companySize, employeeRange, sizeBasis, customsCount, customsLastImportAt, customsSource, customsStatus,
        leadLibrary, leadLibraryManual, upstreamPartners, downstreamCustomers, customsOriginCountries, customsMainSuppliers, customsVolume, customsDetail,
        legalRepresentative, keyPersonName, keyPersonTitle, keyPersonEmail, keyPersonPhone, keyPersonSource, keyPersonStatus, keyPersonNote, channelVerdict, channelBasis, channelConfidence,
        // 落库保存搜客填写的原始三态（unknown 就存 unknown），不要把后端推断值写成已确认事实，
        // 否则「估算待核实」标记会丢失、后续重算口径漂移
        evaluated.breakthrough_score, hasOwnFactory, importsFromChina, painPoints, breakthroughNotes, foundedYear, branchCount, hasEcommerce, expansionSignals
      ).run();

      inserted += 1;
      scoreSum += evaluated.quality_score;
      if (email) existingEmails.add(email);
      if (host) existingHosts.add(host);
      existingCompanyCountry.add(companyKey(company, country));
      const chKey = museChannel || "google";
      channelCounts[chKey] = (channelCounts[chKey] || 0) + 1;
      libraryCounts[leadLibrary] += 1;
      if (res && res.meta && res.meta.last_row_id) createdIds.push(res.meta.last_row_id);
    }

    const avgScore = inserted > 0 ? Math.round(scoreSum / inserted) : 0;

    if (defaultSource === "muse" && (inserted > 0 || updated > 0 || skipped > 0 || filteredLowScore > 0 || filteredBelowKey > 0 || filteredCompetitor > 0)) {
      try {
        await env.DB.prepare(
          `INSERT INTO crm_muse_runs (operator, target_market, target_count, min_score, inserted, skipped, filtered_low_score, avg_score, channel_breakdown)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).bind(
          defaultOwner, targetMarket || cleanStr(rawList[0] && rawList[0].country, 80),
          targetCount || rawList.length, minScore, inserted, skipped, filteredLowScore + filteredBelowKey, avgScore,
          JSON.stringify(channelCounts)
        ).run();
      } catch (e) { console.error("[muse-run] 搜客战报写入失败", String(e && e.message || e)); }
    }

    return jsonResponse({
      ok: true,
      inserted,
      updated,
      updateNotFound,
      updatedIds,
      updateNotFoundCompanies,
      skipped,
      filteredLowScore,
      filteredBelowKey,
      discardedBelowKey: filteredBelowKey,
      filteredCompetitor,
      avgScore,
      channelBreakdown: channelCounts,
      libraryBreakdown: libraryCounts,
      createdIds
    });
  } catch (e) {
    return jsonResponse({ ok: false, error: "server_error", message: "服务器处理失败：" + String(e && e.message || e), detail: String(e && e.message || e) }, 500);
  }
}
