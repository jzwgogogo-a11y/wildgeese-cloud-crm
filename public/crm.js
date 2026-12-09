/* 大雁官网后台 · 获客线索与多语言开发信模块（纯云端 Cloudflare Pages + D1） */
(function () {
  const STATUS_LABEL = {
    new: { text: "待发信", cls: "warn" },
    emailed: { text: "已发信", cls: "info" },
    replied: { text: "已回复", cls: "done" },
    qualified: { text: "高意向", cls: "done" },
    won: { text: "已成交", cls: "done" },
    archived: { text: "已归档", cls: "muted" }
  };

  const LANG_LABEL = {
    en: "英语 EN",
    de: "德语 DE",
    fr: "法语 FR",
    es: "西语 ES",
    pt: "葡语 PT",
    ru: "俄语 RU",
    ar: "阿语 AR",
    zh: "中文 ZH"
  };

  const SOURCE_LABEL = {
    muse: "Muse 搜客",
    cloud_search: "云端搜客",
    website_probe: "官网抓邮箱",
    world_bank: "世界银行招标",
    website_inquiry: "官网询盘",
    goodjob_migration: "原 CRM 迁移",
    csv_import: "表格导入",
    manual: "手动录入"
  };

  const crmState = {
    tab: "list",
    statusFilter: "",
    countryFilter: "",
    ownerFilter: "",
    qualityFilter: "",
    corpEmailOnly: false,
    hasContactOnly: false,
    privateLabelOnly: false,
    sortBy: "quality",
    q: "",
    items: [],
    stats: { total: 0, newCount: 0, emailedCount: 0, repliedCount: 0, dueFollowCount: 0, qualityACount: 0 },
    countries: [],
    currentUser: { id: "jiangziwen", name: "蒋子文" },
    users: [{ id: "jiangziwen", name: "蒋子文" }, { id: "chenbohan", name: "陈波含" }],
    mailSettings: null,
    museChannel: "google",
    museTarget: "Germany",
    museCount: 15,
    discoverItems: [],
    activeLead: null,
    draftLang: "en",
    draftStage: "intro",
    loadedOnce: false
  };

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function toast(msg, isErr) {
    let el = document.getElementById("crm-toast");
    if (!el) {
      el = document.createElement("div");
      el.id = "crm-toast";
      el.style.cssText = "position:fixed;right:24px;bottom:24px;z-index:9999;padding:10px 16px;border-radius:10px;font-size:13px;font-weight:600;box-shadow:0 8px 24px rgba(15,23,42,.18);transition:opacity .2s;";
      document.body.appendChild(el);
    }
    el.style.background = isErr ? "#dc2626" : "#111827";
    el.style.color = "#ffffff";
    el.textContent = msg;
    el.style.opacity = "1";
    clearTimeout(el._t);
    el._t = setTimeout(() => { el.style.opacity = "0"; }, 3200);
  }

  async function apiJson(url, opts) {
    const res = await fetch(url, opts);
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false) {
      throw new Error(data.message || data.error || `HTTP ${res.status}`);
    }
    return data;
  }

  function injectStyles() {
    if (document.getElementById("crm-inline-css")) return;
    const style = document.createElement("style");
    style.id = "crm-inline-css";
    style.textContent = `
      #crm .crm-tabs { display:flex; gap:8px; margin-bottom:16px; flex-wrap:wrap; }
      #crm .crm-tab { padding:8px 14px; border-radius:9px; border:1px solid #e5e7eb; background:#fff; color:#4b5563; font-size:13px; font-weight:600; cursor:pointer; }
      #crm .crm-tab.on { background:var(--brand,#ea580c); border-color:var(--brand,#ea580c); color:#fff; }
      #crm .crm-bar { display:flex; gap:8px; flex-wrap:wrap; align-items:center; margin-bottom:14px; }
      #crm .crm-bar input, #crm .crm-bar select { height:36px; padding:0 10px; border:1px solid #e5e7eb; border-radius:8px; font-size:13px; background:#fff; }
      #crm .crm-bar input { min-width:210px; flex:1; max-width:320px; }
      #crm .crm-table-wrap { overflow-x:auto; background:#fff; border:1px solid #e5e7eb; border-radius:12px; }
      #crm table { width:100%; border-collapse:collapse; font-size:13px; }
      #crm th { text-align:left; padding:10px 12px; background:#f9fafb; color:#6b7280; font-weight:600; border-bottom:1px solid #e5e7eb; white-space:nowrap; }
      #crm td { padding:10px 12px; border-bottom:1px solid #f3f4f6; vertical-align:top; }
      #crm tr:hover td { background:#fafafa; }
      #crm .crm-pill { display:inline-block; padding:2px 8px; border-radius:999px; font-size:11px; font-weight:600; background:#f3f4f6; color:#374151; }
      #crm .crm-pill.warn { background:#fef3c7; color:#b45309; }
      #crm .crm-pill.info { background:#dbeafe; color:#1d4ed8; }
      #crm .crm-pill.done { background:#dcfce7; color:#15803d; }
      #crm .crm-acts { display:flex; gap:6px; flex-wrap:wrap; }
      #crm .crm-btn { padding:6px 11px; border-radius:8px; border:1px solid #e5e7eb; background:#fff; color:#1f2937; font-size:12px; font-weight:600; cursor:pointer; }
      #crm .crm-btn:hover { background:#f9fafb; }
      #crm .crm-btn.primary { background:var(--brand,#ea580c); border-color:var(--brand,#ea580c); color:#fff; }
      #crm .crm-btn.danger { color:#dc2626; border-color:#fecaca; }
      #crm .crm-grid-2 { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:14px; }
      @media (max-width:900px) { #crm .crm-grid-2 { grid-template-columns:1fr; } }
      #crm .crm-card { background:#fff; border:1px solid #e5e7eb; border-radius:12px; padding:16px; }
      #crm .crm-card h3 { margin:0 0 6px; font-size:15px; }
      #crm .crm-card p.sub { margin:0 0 12px; font-size:12px; color:#6b7280; line-height:1.6; }
      #crm textarea.crm-ta, #crm input.crm-in, #crm select.crm-in { width:100%; box-sizing:border-box; padding:8px 10px; border:1px solid #e5e7eb; border-radius:8px; font-size:13px; font-family:inherit; }
      #crm .crm-modal-bg { position:fixed; inset:0; background:rgba(15,23,42,.45); z-index:9990; display:flex; align-items:center; justify-content:center; padding:16px; }
      #crm .crm-modal { width:min(980px,100%); max-height:92vh; overflow:auto; background:#fff; border-radius:14px; padding:20px; box-shadow:0 20px 60px rgba(15,23,42,.25); }
      #crm .crm-lang-bar { display:flex; gap:6px; flex-wrap:wrap; margin:10px 0 14px; }
      #crm .crm-lang-btn { padding:5px 10px; border-radius:999px; border:1px solid #e5e7eb; background:#fff; font-size:12px; font-weight:600; cursor:pointer; }
      #crm .crm-lang-btn.on { background:#111827; border-color:#111827; color:#fff; }
      #crm .crm-qbar { display:flex; gap:6px; flex-wrap:wrap; align-items:center; margin-bottom:12px; }
      #crm .crm-qchip { padding:5px 11px; border-radius:999px; border:1px solid #e5e7eb; background:#fff; color:#374151; font-size:12px; font-weight:600; cursor:pointer; }
      #crm .crm-qchip.on { background:#fff7ed; border-color:#ea580c; color:#c2410c; }
      #crm .crm-grade-a { background:#fef3c7; color:#92400e; border:1px solid #fcd34d; }
      #crm .crm-grade-b { background:#eff6ff; color:#1d4ed8; }
      #crm .crm-grade-c { background:#f3f4f6; color:#6b7280; }
      #crm .crm-code { background:#f9fafb; border:1px solid #e5e7eb; border-radius:8px; padding:12px; font-size:12px; white-space:pre-wrap; word-break:break-word; font-family:ui-monospace,Consolas,monospace; max-height:260px; overflow:auto; }
    `;
    document.head.appendChild(style);
  }

  async function loadLeads() {
    const params = new URLSearchParams();
    if (crmState.statusFilter) params.set("status", crmState.statusFilter);
    if (crmState.countryFilter) params.set("country", crmState.countryFilter);
    if (crmState.ownerFilter) params.set("owner", crmState.ownerFilter);
    if (crmState.qualityFilter) params.set("quality", crmState.qualityFilter);
    if (crmState.corpEmailOnly) params.set("corpEmail", "1");
    if (crmState.hasContactOnly) params.set("hasContact", "1");
    if (crmState.privateLabelOnly) params.set("privateLabel", "1");
    if (crmState.sortBy) params.set("sort", crmState.sortBy);
    if (crmState.q) params.set("q", crmState.q);
    try {
      const data = await apiJson(`/api/admin/leads?${params.toString()}`);
      crmState.items = data.items || [];
      crmState.stats = data.stats || crmState.stats;
      crmState.countries = data.countries || [];
      if (data.currentUser) crmState.currentUser = data.currentUser;
      if (Array.isArray(data.users) && data.users.length) crmState.users = data.users;
      crmState.loadedOnce = true;
      updateNavBadge();
      renderCrm();
    } catch (e) {
      toast("加载线索失败：" + e.message, true);
    }
  }

  function updateNavBadge() {
    const badge = document.getElementById("nav-crm-badge");
    if (!badge) return;
    const n = crmState.stats.newCount || 0;
    badge.textContent = String(n);
    badge.style.display = n > 0 ? "" : "none";
  }

  function renderCrm() {
    const root = document.getElementById("crm");
    if (!root) return;
    const s = crmState.stats;

    root.innerHTML = `
      <div class="head">
        <div>
          <p class="date">WILD GEESE · 当前登录：<b>${esc(crmState.currentUser.name)}</b> <button type="button" class="crm-btn" id="crm-switch-user" style="padding:2px 8px;margin-left:6px;font-size:11px">切换账号</button></p>
          <h1>获客线索</h1>
        </div>
        <div class="head-acts" style="display:flex;gap:8px;flex-wrap:wrap">
          <button type="button" class="crm-btn" id="crm-sync-inq">同步官网询盘</button>
          <button type="button" class="crm-btn" id="crm-import-btn">导入 CSV / JSON</button>
          <button type="button" class="crm-btn" id="crm-export-btn">导出 CSV</button>
          <button type="button" class="crm-btn primary" id="crm-add-btn">+ 新增线索</button>
        </div>
      </div>

      <div class="panel stats" style="margin-bottom:16px">
        <div class="stat"><div class="stat-l">总线索</div><div class="stat-v"><span>${s.total}</span><small>家</small></div></div>
        <div class="stat"><div class="stat-l">★ A 级优质客户</div><div class="stat-v"><span style="color:#b45309">${s.qualityACount || 0}</span><small>家</small></div></div>
        <div class="stat"><div class="stat-l">已发开发信</div><div class="stat-v"><span>${s.emailedCount}</span><small>家</small></div></div>
        <div class="stat"><div class="stat-l">待跟进提醒</div><div class="stat-v"><span>${s.dueFollowCount}</span><small>家</small></div></div>
      </div>

      <div class="crm-tabs">
        <button type="button" class="crm-tab ${crmState.tab === "list" ? "on" : ""}" data-crm-tab="list">线索库（${s.total}）</button>
        <button type="button" class="crm-tab ${crmState.tab === "discover" ? "on" : ""}" data-crm-tab="discover">云端搜客 & 抓邮箱</button>
        <button type="button" class="crm-tab ${crmState.tab === "muse" ? "on" : ""}" data-crm-tab="muse">Muse 日常获客对接</button>
        <button type="button" class="crm-tab ${crmState.tab === "settings" ? "on" : ""}" data-crm-tab="settings">发信邮箱与签名</button>
      </div>

      <div id="crm-body"></div>
      <div id="crm-modal-root"></div>
    `;

    root.querySelectorAll("[data-crm-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        crmState.tab = btn.dataset.crmTab;
        renderCrm();
      });
    });

    document.getElementById("crm-switch-user").addEventListener("click", async () => {
      await fetch("/api/auth/otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "logout" })
      }).catch(() => {});
      window.location.reload();
    });
    document.getElementById("crm-add-btn").addEventListener("click", () => openLeadModal(null));
    document.getElementById("crm-import-btn").addEventListener("click", openImportModal);
    document.getElementById("crm-export-btn").addEventListener("click", () => {
      window.location.href = "/api/admin/leads?format=csv";
    });
    document.getElementById("crm-sync-inq").addEventListener("click", async () => {
      try {
        const res = await apiJson("/api/admin/leads-discover", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mode: "sync_inquiries" })
        });
        toast(`官网询盘同步完成：新增 ${res.inserted} 条，跳过重复 ${res.skipped} 条`);
        loadLeads();
      } catch (e) {
        toast("同步失败：" + e.message, true);
      }
    });

    const bodyEl = document.getElementById("crm-body");
    if (crmState.tab === "list") renderListTab(bodyEl);
    else if (crmState.tab === "discover") renderDiscoverTab(bodyEl);
    else if (crmState.tab === "muse") renderMuseTab(bodyEl);
    else renderSettingsTab(bodyEl);
  }

  function renderListTab(container) {
    const countryOpts = crmState.countries
      .map((c) => `<option value="${esc(c.name)}" ${crmState.countryFilter === c.name ? "selected" : ""}>${esc(c.name)} (${c.count})</option>`)
      .join("");

    const rowsHtml = crmState.items.length
      ? crmState.items.map((item) => {
          const st = STATUS_LABEL[item.status] || { text: item.status || "待发信", cls: "" };
          const langText = LANG_LABEL[item.language] || item.language || "EN";
          const srcText = SOURCE_LABEL[item.source] || item.source || "手动";
          const qGrade = item.quality_grade || "B";
          const qCls = qGrade === "A" ? "crm-grade-a" : qGrade === "B" ? "crm-grade-b" : "crm-grade-c";
          const qText = qGrade === "A" ? `★ A级优质 · ${item.quality_score || 0}分` : `${qGrade}级 · ${item.quality_score || 0}分`;
          return `<tr>
            <td>
              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                <span style="font-weight:600;color:#111827">${esc(item.company)}</span>
                <span class="crm-pill ${qCls}">${esc(qText)}</span>
              </div>
              ${item.website ? `<a href="${esc(item.website)}" target="_blank" rel="noopener" style="font-size:12px;color:#2563eb;text-decoration:none">${esc(item.website.replace(/^https?:\/\//, "").replace(/\/$/, ""))}</a>` : ""}
              ${item.business_type ? `<div style="font-size:12px;color:#6b7280;margin-top:2px">${esc(item.business_type)}</div>` : ""}
            </td>
            <td>
              <div>${esc(item.contact || "—")}</div>
              ${item.email ? `<div style="font-size:12px;color:#111827;font-family:monospace">${esc(item.email)}</div>` : `<div style="font-size:12px;color:#dc2626">缺邮箱</div>`}
            </td>
            <td>
              <div>${esc(item.country || "—")}</div>
              <span class="crm-pill" style="margin-top:3px">${esc(langText)}</span>
            </td>
            <td><span class="crm-pill">${esc(srcText)}</span><div style="font-size:11px;color:#4b5563;margin-top:4px">负责：<b>${esc(item.owner || "蒋子文")}</b></div></td>
            <td>
              <span class="crm-pill ${st.cls}">${esc(st.text)}</span>
              <div style="font-size:11px;color:#6b7280;margin-top:4px">已发 ${item.email_count || 0} 封${item.next_follow_at ? " · 跟进 " + esc(item.next_follow_at) : ""}</div>
            </td>
            <td>
              <div class="crm-acts">
                <button type="button" class="crm-btn primary" data-outreach-id="${item.id}">写开发信</button>
                <button type="button" class="crm-btn" data-edit-id="${item.id}">编辑</button>
                <button type="button" class="crm-btn danger" data-del-id="${item.id}">删</button>
              </div>
            </td>
          </tr>`;
        }).join("")
      : `<tr><td colspan="6" style="text-align:center;padding:32px;color:#9ca3af">暂无线索，可点击上方「+ 新增线索」「导入 CSV / JSON」或切到「云端搜客」</td></tr>`;

    container.innerHTML = `
      <div class="crm-qbar">
        <span style="font-size:12px;color:#6b7280;font-weight:600">优质客户筛选：</span>
        <button type="button" class="crm-qchip ${crmState.qualityFilter === "A" ? "on" : ""}" id="q-grade-a">★ 只看 A 级优质（${crmState.stats.qualityACount || 0}）</button>
        <button type="button" class="crm-qchip ${crmState.corpEmailOnly ? "on" : ""}" id="q-corp">仅企业域名邮箱</button>
        <button type="button" class="crm-qchip ${crmState.hasContactOnly ? "on" : ""}" id="q-contact">仅含决策人姓名</button>
        <button type="button" class="crm-qchip ${crmState.privateLabelOnly ? "on" : ""}" id="q-pl">仅自有品牌/贴牌</button>
        ${(crmState.qualityFilter || crmState.corpEmailOnly || crmState.hasContactOnly || crmState.privateLabelOnly) ? `<button type="button" class="crm-btn" id="q-reset" style="padding:4px 9px;font-size:11px">清空筛选</button>` : ""}
      </div>
      <div class="crm-bar">
        <input id="crm-q" placeholder="搜索公司、邮箱、联系人、备注..." value="${esc(crmState.q)}" />
        <select id="crm-status-sel">
          <option value="">全部状态</option>
          <option value="new" ${crmState.statusFilter === "new" ? "selected" : ""}>待发信</option>
          <option value="emailed" ${crmState.statusFilter === "emailed" ? "selected" : ""}>已发信</option>
          <option value="replied" ${crmState.statusFilter === "replied" ? "selected" : ""}>已回复</option>
          <option value="qualified" ${crmState.statusFilter === "qualified" ? "selected" : ""}>高意向</option>
          <option value="won" ${crmState.statusFilter === "won" ? "selected" : ""}>已成交</option>
        </select>
        <select id="crm-owner-sel">
          <option value="">全部负责人</option>
          ${crmState.users.map((u) => `<option value="${esc(u.name)}" ${crmState.ownerFilter === u.name ? "selected" : ""}>${esc(u.name)}</option>`).join("")}
        </select>
        <select id="crm-country-sel">
          <option value="">全部国家</option>
          ${countryOpts}
        </select>
        <select id="crm-sort-sel">
          <option value="quality" ${crmState.sortBy === "quality" ? "selected" : ""}>按优质度排序</option>
          <option value="newest" ${crmState.sortBy === "newest" ? "selected" : ""}>按最新加入排序</option>
        </select>
        <button type="button" class="crm-btn" id="crm-search-btn">筛选</button>
      </div>
      <div class="crm-table-wrap">
        <table>
          <thead>
            <tr>
              <th>公司 / 官网</th>
              <th>联系人 / 邮箱</th>
              <th>国家 / 语言</th>
              <th>来源</th>
              <th>状态 / 跟进</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    `;

    const doFilter = () => {
      crmState.q = document.getElementById("crm-q").value.trim();
      crmState.statusFilter = document.getElementById("crm-status-sel").value;
      crmState.ownerFilter = document.getElementById("crm-owner-sel").value;
      crmState.countryFilter = document.getElementById("crm-country-sel").value;
      crmState.sortBy = document.getElementById("crm-sort-sel").value;
      loadLeads();
    };
    document.getElementById("q-grade-a").addEventListener("click", () => {
      crmState.qualityFilter = crmState.qualityFilter === "A" ? "" : "A";
      loadLeads();
    });
    document.getElementById("q-corp").addEventListener("click", () => {
      crmState.corpEmailOnly = !crmState.corpEmailOnly;
      loadLeads();
    });
    document.getElementById("q-contact").addEventListener("click", () => {
      crmState.hasContactOnly = !crmState.hasContactOnly;
      loadLeads();
    });
    document.getElementById("q-pl").addEventListener("click", () => {
      crmState.privateLabelOnly = !crmState.privateLabelOnly;
      loadLeads();
    });
    const resetBtn = document.getElementById("q-reset");
    if (resetBtn) {
      resetBtn.addEventListener("click", () => {
        crmState.qualityFilter = "";
        crmState.corpEmailOnly = false;
        crmState.hasContactOnly = false;
        crmState.privateLabelOnly = false;
        loadLeads();
      });
    }
    document.getElementById("crm-search-btn").addEventListener("click", doFilter);
    document.getElementById("crm-status-sel").addEventListener("change", doFilter);
    document.getElementById("crm-owner-sel").addEventListener("change", doFilter);
    document.getElementById("crm-country-sel").addEventListener("change", doFilter);
    document.getElementById("crm-sort-sel").addEventListener("change", doFilter);
    document.getElementById("crm-q").addEventListener("keydown", (e) => { if (e.key === "Enter") doFilter(); });

    container.querySelectorAll("[data-outreach-id]").forEach((b) => {
      b.addEventListener("click", () => {
        const lead = crmState.items.find((x) => x.id === Number(b.dataset.outreachId));
        if (lead) openOutreachModal(lead);
      });
    });
    container.querySelectorAll("[data-edit-id]").forEach((b) => {
      b.addEventListener("click", () => {
        const lead = crmState.items.find((x) => x.id === Number(b.dataset.editId));
        if (lead) openLeadModal(lead);
      });
    });
    container.querySelectorAll("[data-del-id]").forEach((b) => {
      b.addEventListener("click", async () => {
        if (!confirm("确定删除这条线索及其发信记录吗？")) return;
        try {
          await apiJson(`/api/admin/leads?id=${b.dataset.delId}`, { method: "DELETE" });
          toast("已删除");
          loadLeads();
        } catch (e) {
          toast("删除失败：" + e.message, true);
        }
      });
    });
  }

  function renderDiscoverTab(container) {
    const resHtml = crmState.discoverItems.length
      ? `<div class="crm-card" style="margin-top:14px">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
            <h3 style="margin:0">本次抓取结果（${crmState.discoverItems.length} 条）</h3>
            <button type="button" class="crm-btn primary" id="crm-save-discovered">全部一键入库（自动去重）</button>
          </div>
          <div class="crm-table-wrap"><table>
            <thead><tr><th>公司 / 项目</th><th>国家 / 语言</th><th>邮箱</th><th>官网 / 链接</th></tr></thead>
            <tbody>${crmState.discoverItems.map((it) => `<tr>
              <td><b>${esc(it.company)}</b><div style="font-size:12px;color:#6b7280">${esc(it.notes || it.business_type || "")}</div></td>
              <td>${esc(it.country || "—")} · ${esc((it.language || "en").toUpperCase())}</td>
              <td style="font-family:monospace">${esc(it.email || "未抓到")}</td>
              <td>${it.website ? `<a href="${esc(it.website)}" target="_blank" rel="noopener">打开</a>` : "—"}</td>
            </tr>`).join("")}</tbody>
          </table></div>
        </div>`
      : "";

    container.innerHTML = `
      <div class="crm-grid-2">
        <div class="crm-card">
          <h3>1. 官网批量抓邮箱（免 Key 立即可用）</h3>
          <p class="sub">粘贴 Muse 或你找到的海外客户官网网址（每行一个，最多 10 个），云端自动访问首页与 Contact / Impressum 提取邮箱。</p>
          <input class="crm-in" id="probe-country" placeholder="目标国家（如 Germany / Qatar / Philippines）" value="Germany" style="margin-bottom:8px" />
          <textarea class="crm-ta" id="probe-urls" rows="4" placeholder="https://example-ppe.de&#10;https://another-workwear.com"></textarea>
          <div style="margin-top:10px"><button type="button" class="crm-btn primary" id="btn-probe">开始抓邮箱</button></div>
        </div>

        <div class="crm-card">
          <h3>2. 世界银行公开招标（免 Key 立即可用）</h3>
          <p class="sub">实时查询世界银行公开采购项目，筛选工装、劳保、反光服等大额采购机会。</p>
          <input class="crm-in" id="wb-kw" value="protective workwear safety vest" placeholder="英文关键词" style="margin-bottom:10px" />
          <div><button type="button" class="crm-btn primary" id="btn-wb">查询公开招标</button></div>

          <hr style="border:none;border-top:1px solid #f3f4f6;margin:16px 0" />
          <h3>3. Google 云端搜客（需配 SERPER_API_KEY）</h3>
          <p class="sub">配置 Cloudflare 环境变量 <code>SERPER_API_KEY</code> 后可一键按国家+关键词搜官网并自动抓邮箱。</p>
          <div style="display:flex;gap:8px;margin-bottom:8px">
            <input class="crm-in" id="serper-country" value="Germany" placeholder="国家" />
            <input class="crm-in" id="serper-kw" value="EN ISO 20471 workwear distributor" placeholder="关键词" />
          </div>
          <button type="button" class="crm-btn" id="btn-serper">执行 Google 搜客</button>
        </div>
      </div>
      ${resHtml}
    `;

    document.getElementById("btn-probe").addEventListener("click", async () => {
      const urls = document.getElementById("probe-urls").value.trim();
      const country = document.getElementById("probe-country").value.trim();
      if (!urls) return toast("请先粘贴至少一个网址", true);
      toast("正在云端抓取官网邮箱，请稍候...");
      try {
        const res = await apiJson("/api/admin/leads-discover", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mode: "probe_urls", urls, country })
        });
        crmState.discoverItems = res.items || [];
        toast(`抓取完成：共 ${crmState.discoverItems.length} 家`);
        renderCrm();
      } catch (e) {
        toast("抓取失败：" + e.message, true);
      }
    });

    document.getElementById("btn-wb").addEventListener("click", async () => {
      const keyword = document.getElementById("wb-kw").value.trim();
      toast("正在查询世界银行招标...");
      try {
        const res = await apiJson("/api/admin/leads-discover", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mode: "world_bank", keyword })
        });
        crmState.discoverItems = res.items || [];
        toast(`查到 ${crmState.discoverItems.length} 条招标信息`);
        renderCrm();
      } catch (e) {
        toast("查询失败：" + e.message, true);
      }
    });

    document.getElementById("btn-serper").addEventListener("click", async () => {
      const country = document.getElementById("serper-country").value.trim();
      const keyword = document.getElementById("serper-kw").value.trim();
      toast("正在调用 Serper 搜索并抓邮箱...");
      try {
        const res = await apiJson("/api/admin/leads-discover", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mode: "serper", country, keyword })
        });
        crmState.discoverItems = res.items || [];
        toast(`搜到 ${crmState.discoverItems.length} 家候选客户`);
        renderCrm();
      } catch (e) {
        toast(e.message, true);
      }
    });

    const saveBtn = document.getElementById("crm-save-discovered");
    if (saveBtn) {
      saveBtn.addEventListener("click", async () => {
        try {
          const res = await apiJson("/api/admin/leads", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ items: crmState.discoverItems })
          });
          toast(`已入库 ${res.inserted} 条，跳过重复 ${res.skipped} 条`);
          crmState.discoverItems = [];
          crmState.tab = "list";
          loadLeads();
        } catch (e) {
          toast("入库失败：" + e.message, true);
        }
      });
    }
  }

  const MUSE_CHANNELS = [
    {
      id: "google",
      label: "1. Google 精准搜客",
      defaultTarget: "Germany",
      placeholder: "国家（如 Germany / Qatar / France / Philippines）",
      desc: "用 Google 精准语法直搜目标国家的劳保经销商、进口商、贴牌商官网与 Impressum 邮箱。",
      strategy: (target) => `1. 使用 Google 精准搜索语法挖掘【${target}】的劳保经销商（PPE Distributor / Wholesaler）、工业安全进口商（Importer）与自有品牌工装商（Private Label Workwear），例如结合 "EN ISO 20471"、"hi-vis workwear"、"PPE distributor"、"Arbeitsschutz"（德语区）及官网 Contact / Impressum 页面。\n2. 排除中国同行工厂、黄页聚合页与无真实邮箱的空壳站。`
    },
    {
      id: "expo",
      label: "2. 全球劳保展会展商",
      defaultTarget: "德国 A+A 劳保展 / 迪拜 Intersec",
      placeholder: "展会名（如 德国 A+A / 迪拜 Intersec / 法国 Expoprotection / 美国 NSC）",
      desc: "直接抓国际 PPE/劳保展会公开的海外展商名录，100% 对口品牌商与区域总代。",
      strategy: (target) => `1. 检索【${target}】近两届公开的参展商名录（Exhibitor List），筛选主营 Workwear / Protective Clothing / Hi-Vis / Rainwear / PPE 的海外本土品牌商、经销商与贸易商（排除中国大陆参展工厂）。\n2. 逐家打开展商真实官网的 Contact / About / Impressum 页面，提取采购或销售邮箱与联系人姓名。`
    },
    {
      id: "maps",
      label: "3. Google Maps 本地批发商",
      defaultTarget: "Hamburg / Munich / Dubai / Doha",
      placeholder: "目标工业/港口城市（如 Dubai / Doha / Hamburg / Manila）",
      desc: "按目标工业/港口城市扫 Google Maps 上的本地实体劳保批发商与安全装备供应商。",
      strategy: (target) => `1. 在 Google Maps 按城市【${target}】搜索 "PPE wholesaler"、"workwear supplier"、"safety equipment distributor"、"Arbeitsschutz Großhandel" 等关键词，筛选有实体仓/展厅与独立官网的本地批发商。\n2. 进入商家官网核实邮箱、电话、WhatsApp 与联系人，排除纯个人零售小店。`
    },
    {
      id: "tender",
      label: "4. 政府与工程中标商",
      defaultTarget: "欧盟 TED / 英国 Find a Tender / 中东",
      placeholder: "招标地区（如 欧盟 TED / 英国 / 菲律宾 PhilGEPS / 中东）",
      desc: "专挖近半年中标反光服/防护工装项目的当地承包商与贸易商，客单大、最缺源头工厂。",
      strategy: (target) => `1. 检索【${target}】近 6 个月公开招标与中标公告（关键词：hi-vis, reflective vest, protective workwear, flame resistant clothing, PPE apparel, rainwear）。\n2. 重点锁定【已中标】或长期投标的当地供应公司/承包商，进入其官网核实采购邮箱与联系人，在 notes 里写清其近期中标项目或产品方向。`
    },
    {
      id: "customs",
      label: "5. 海关进口商与企业库",
      defaultTarget: "USA (ImportYeti) / UK / France / Germany",
      placeholder: "国家/数据源（如 USA ImportYeti / UK / France / Germany）",
      desc: "通过公开海关提单（ImportYeti）及官方企业库，找已经在从中国买货的成熟买家。",
      strategy: (target) => `1. 通过公开进出口数据与企业名录（如 ImportYeti 查美国进口 safety vest / hi-vis workwear 的真实进口商，或英国 Companies House、法国企业库、德国 North Data），寻找已经在采购防护工装/反光服的成熟进口商。\n2. 进入其官网核实公开采购/销售邮箱与负责人，在 notes 中注明其进口品类或品牌定位。`
    },
    {
      id: "linkedin",
      label: "6. LinkedIn 补全决策人",
      defaultTarget: "已有线索补决策人（如 Purchasing Manager / Buyer）",
      placeholder: "目标岗位或国家（如 Purchasing Manager / Managing Director）",
      desc: "针对只有 info@/sales@ 泛邮箱的目标公司，挖出采购经理或老板姓名，升级为 A 级优质客户。",
      strategy: (target) => `1. 针对【${target}】方向的海外 PPE/工装经销商，结合 LinkedIn 与公司官网，重点查找 Purchasing Manager / Procurement / Product Manager / Buyer / Managing Director 的真实姓名及对应企业邮箱。\n2. 优先保留【企业域名邮箱 + 真实决策人姓名】的 A 级优质客户，绝不编造邮箱。`
    }
  ];

  function renderMuseTab(container) {
    const ch = MUSE_CHANNELS.find((x) => x.id === crmState.museChannel) || MUSE_CHANNELS[0];
    const target = crmState.museTarget || ch.defaultTarget;
    const count = Number(crmState.museCount) || 15;
    const userId = crmState.currentUser.id || "jiangziwen";

    const musePrompt = `你是 WILD GEESE（宿迁赛德宝科技有限公司，https://wildgeeseworkwear.com）的专业外贸 B2B 获客助手。
核心优势：2008 年建厂、BSCI 验厂、OEKO-TEX Standard 100 认证，主营 EN ISO 20471 / ANSI 107 高可视反光服、EN 343 防水透气雨衣、FR 阻燃服、EN 1149 防静电与 EN 13034 防化服，支持 OEM/ODM 贴牌，MOQ 低至 100 件。

【本次获客渠道】：${ch.label}
【目标范围】：${target}
【目标数量】：${count} 家有效企业
【入库归属账号】：${userId}（密码：<这里填入你的登录密码>）

【第一步：搜客与核实要求】
${ch.strategy(target)}
3. 必须核实真实官网与公开邮箱，严禁编造邮箱；每家写一句中文业务切入点（说明主营什么、适合推哪类工装或 100 件贴牌）。

【第二步：全自动直推入库到我的云端 CRM（无需手动导入）】
搜集核实完毕后，直接用脚本/curl 依次调用以下两个接口写入我的 CRM（系统自动全局查重防撞单，并按国家自动匹配开发信语言）：

1) 登录获取 30 天有效 Cookie：
POST https://crm.wildgeeseworkwear.com/api/auth/otp
Content-Type: application/json
Body: {"action":"password","username":"${userId}","password":"<这里填入你的登录密码>"}

从响应头提取 Set-Cookie 中的 __Host-wg_admin_session=...

2) 携带该 Cookie 批量推送线索：
POST https://crm.wildgeeseworkwear.com/api/admin/leads
Content-Type: application/json
Cookie: __Host-wg_admin_session=<上一步拿到的值>
Body:
{
  "source": "muse",
  "items": [
    {
      "company": "公司全称",
      "contact": "联系人姓名（未查到留空）",
      "email": "官网核实到的真实邮箱",
      "phone": "电话（可选）",
      "whatsapp": "WhatsApp（可选）",
      "website": "https://对方官网首页",
      "country": "国家英文名（如 Germany / Qatar / USA / Philippines）",
      "business_type": "PPE Distributor / Importer / Private Label / Tender Winner",
      "notes": "一句话中文主营说明、来源渠道（${ch.label}）与切入点"
    }
  ]
}

（兜底：若当前环境网络无法直接 POST，请直接输出完整 items JSON 数组给我，我去后台一键粘贴导入。）

【第三步：汇报结果】
汇报：1) 新增 inserted 条、重复跳过 skipped 条；2) 本批最值得优先跟进的 Top 3 优质客户。`;

    container.innerHTML = `
      <div class="crm-card" style="margin-bottom:14px">
        <h3>选择获客途径（6 大渠道一键切换 · 直接交给 Muse 全自动跑并直推入库）</h3>
        <p class="sub">${esc(ch.desc)} 当前登录账号 <b>${esc(crmState.currentUser.name)}（${esc(userId)}）</b>，推送的线索将自动归属到你名下并全库防撞单。</p>
        <div class="crm-qbar" style="margin-bottom:12px">
          ${MUSE_CHANNELS.map((c) => `<button type="button" class="crm-qchip ${c.id === ch.id ? "on" : ""}" data-muse-ch="${c.id}">${esc(c.label)}</button>`).join("")}
        </div>
        <div class="crm-bar" style="margin-bottom:12px">
          <input id="muse-target-in" value="${esc(target)}" placeholder="${esc(ch.placeholder)}" style="max-width:420px" />
          <select id="muse-count-sel" style="width:120px">
            ${[10, 15, 20, 30].map((n) => `<option value="${n}" ${count === n ? "selected" : ""}>搜 ${n} 家</option>`).join("")}
          </select>
          <button type="button" class="crm-btn primary" id="copy-muse-prompt">一键复制给 Muse 的全自动指令</button>
          <button type="button" class="crm-btn" id="open-import-from-muse">兜底：手动导入 JSON</button>
        </div>
        <div class="crm-code" id="muse-prompt-box" style="max-height:360px">${esc(musePrompt)}</div>
      </div>
    `;

    container.querySelectorAll("[data-muse-ch]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const nextCh = MUSE_CHANNELS.find((x) => x.id === btn.dataset.museCh);
        crmState.museChannel = btn.dataset.museCh;
        if (nextCh) crmState.museTarget = nextCh.defaultTarget;
        renderCrm();
      });
    });

    document.getElementById("muse-target-in").addEventListener("change", (e) => {
      crmState.museTarget = e.target.value.trim();
      renderCrm();
    });
    document.getElementById("muse-count-sel").addEventListener("change", (e) => {
      crmState.museCount = Number(e.target.value) || 15;
      renderCrm();
    });
    document.getElementById("copy-muse-prompt").addEventListener("click", async () => {
      const text = document.getElementById("muse-prompt-box").textContent || musePrompt;
      await navigator.clipboard.writeText(text);
      toast(`已复制「${ch.label}」Muse 全自动指令`);
    });
    document.getElementById("open-import-from-muse").addEventListener("click", openImportModal);
  }

  async function renderSettingsTab(container) {
    container.innerHTML = `<div class="crm-card"><p class="sub">正在加载当前账号（${esc(crmState.currentUser.name)}）的发信邮箱设置...</p></div>`;
    try {
      const res = await apiJson("/api/admin/crm-settings");
      const st = res.settings || {};
      container.innerHTML = `
        <div class="crm-card" style="max-width:620px">
          <h3>发信邮箱与开发信签名设置（当前账号：${esc(crmState.currentUser.name)}）</h3>
          <p class="sub">蒋子文与陈波含各自独立保存自己的发件邮箱、落款署名和联系方式，互不覆盖。保存后，点「写开发信」会自动带入你的发件身份与签名。</p>
          <div style="display:grid;gap:12px">
            <div>
              <label style="font-size:12px;color:#6b7280;font-weight:600">发件邮箱</label>
              <input class="crm-in" id="set-email" value="${esc(st.sender_email || "sales@mail.wildgeeseworkwear.com")}" placeholder="sales@mail.wildgeeseworkwear.com" />
            </div>
            <div>
              <label style="font-size:12px;color:#6b7280;font-weight:600">落款署名（发给客户看的英文/品牌名）</label>
              <input class="crm-in" id="set-name" value="${esc(st.sender_name || "Wild Geese Workwear")}" placeholder="例如：Jason · WILD GEESE Workwear" />
            </div>
            <div class="crm-grid-2">
              <div>
                <label style="font-size:12px;color:#6b7280;font-weight:600">WhatsApp</label>
                <input class="crm-in" id="set-wa" value="${esc(st.whatsapp || "+86 18552709488")}" placeholder="+86 18552709488" />
              </div>
              <div>
                <label style="font-size:12px;color:#6b7280;font-weight:600">联系电话（可选）</label>
                <input class="crm-in" id="set-phone" value="${esc(st.phone || "+86 15050511528")}" placeholder="+86 15050511528" />
              </div>
            </div>
            <div style="display:flex;justify-content:flex-end;margin-top:4px">
              <button type="button" class="crm-btn primary" id="set-save-btn">保存我的发信配置</button>
            </div>
          </div>
        </div>
      `;
      document.getElementById("set-save-btn").addEventListener("click", async () => {
        try {
          await apiJson("/api/admin/crm-settings", {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              sender_email: document.getElementById("set-email").value.trim(),
              sender_name: document.getElementById("set-name").value.trim(),
              whatsapp: document.getElementById("set-wa").value.trim(),
              phone: document.getElementById("set-phone").value.trim()
            })
          });
          toast(`已保存 ${crmState.currentUser.name} 的发信配置`);
        } catch (e) {
          toast("保存失败：" + e.message, true);
        }
      });
    } catch (e) {
      container.innerHTML = `<div class="crm-card"><p class="sub" style="color:#dc2626">加载失败：${esc(e.message)}</p></div>`;
    }
  }

  function openLeadModal(lead) {
    const modalRoot = document.getElementById("crm-modal-root");
    const isEdit = Boolean(lead);
    const d = lead || { company: "", contact: "", email: "", phone: "", whatsapp: "", website: "", country: "", language: "en", business_type: "", owner: crmState.currentUser.name, status: "new", next_follow_at: "", notes: "" };

    modalRoot.innerHTML = `
      <div class="crm-modal-bg" id="crm-modal-bg">
        <div class="crm-modal" style="max-width:620px">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px">
            <h3 style="margin:0">${isEdit ? "编辑线索" : "新增线索"}</h3>
            <button type="button" class="crm-btn" id="crm-modal-close">关闭</button>
          </div>
          <div class="crm-grid-2" style="gap:10px">
            <div><label style="font-size:12px;color:#6b7280">公司名称 *</label><input class="crm-in" id="f-company" value="${esc(d.company)}" /></div>
            <div><label style="font-size:12px;color:#6b7280">联系人</label><input class="crm-in" id="f-contact" value="${esc(d.contact)}" /></div>
            <div><label style="font-size:12px;color:#6b7280">邮箱</label><input class="crm-in" id="f-email" value="${esc(d.email)}" /></div>
            <div><label style="font-size:12px;color:#6b7280">官网</label><input class="crm-in" id="f-website" value="${esc(d.website)}" /></div>
            <div><label style="font-size:12px;color:#6b7280">国家</label><input class="crm-in" id="f-country" value="${esc(d.country)}" placeholder="Germany / Philippines / Qatar" /></div>
            <div><label style="font-size:12px;color:#6b7280">开发信语言</label>
              <select class="crm-in" id="f-lang">
                ${Object.entries(LANG_LABEL).map(([k, v]) => `<option value="${k}" ${d.language === k ? "selected" : ""}>${v}</option>`).join("")}
              </select>
            </div>
            <div><label style="font-size:12px;color:#6b7280">业务类型</label><input class="crm-in" id="f-btype" value="${esc(d.business_type)}" placeholder="PPE Distributor / Private Label" /></div>
            <div><label style="font-size:12px;color:#6b7280">负责人</label>
              <select class="crm-in" id="f-owner">
                ${crmState.users.map((u) => `<option value="${esc(u.name)}" ${(d.owner || crmState.currentUser.name) === u.name ? "selected" : ""}>${esc(u.name)}</option>`).join("")}
              </select>
            </div>
            <div><label style="font-size:12px;color:#6b7280">客户质量等级</label>
              <select class="crm-in" id="f-grade">
                <option value="" ${!d.quality_manual ? "selected" : ""}>自动评分（当前 ${esc(d.quality_grade || "B")} 级）</option>
                <option value="A" ${d.quality_manual === "A" ? "selected" : ""}>手动设为 A 级优质</option>
                <option value="B" ${d.quality_manual === "B" ? "selected" : ""}>手动设为 B 级潜力</option>
                <option value="C" ${d.quality_manual === "C" ? "selected" : ""}>手动设为 C 级待补全</option>
              </select>
            </div>
            <div><label style="font-size:12px;color:#6b7280">状态</label>
              <select class="crm-in" id="f-status">
                ${Object.entries(STATUS_LABEL).map(([k, v]) => `<option value="${k}" ${d.status === k ? "selected" : ""}>${v.text}</option>`).join("")}
              </select>
            </div>
            <div><label style="font-size:12px;color:#6b7280">电话 / WhatsApp</label><input class="crm-in" id="f-phone" value="${esc(d.phone || d.whatsapp)}" /></div>
            <div><label style="font-size:12px;color:#6b7280">下次跟进日期</label><input class="crm-in" id="f-follow" type="date" value="${esc(d.next_follow_at)}" /></div>
          </div>
          <div style="margin-top:10px"><label style="font-size:12px;color:#6b7280">备注</label><textarea class="crm-ta" id="f-notes" rows="3">${esc(d.notes)}</textarea></div>
          <div style="margin-top:14px;display:flex;justify-content:flex-end;gap:8px">
            <button type="button" class="crm-btn" id="crm-modal-cancel">取消</button>
            <button type="button" class="crm-btn primary" id="crm-modal-save">保存</button>
          </div>
        </div>
      </div>
    `;

    const close = () => { modalRoot.innerHTML = ""; };
    document.getElementById("crm-modal-close").onclick = close;
    document.getElementById("crm-modal-cancel").onclick = close;
    document.getElementById("crm-modal-save").onclick = async () => {
      const payload = {
        ...(isEdit ? { id: lead.id } : { source: "manual" }),
        company: document.getElementById("f-company").value.trim(),
        contact: document.getElementById("f-contact").value.trim(),
        email: document.getElementById("f-email").value.trim(),
        website: document.getElementById("f-website").value.trim(),
        country: document.getElementById("f-country").value.trim(),
        language: document.getElementById("f-lang").value,
        business_type: document.getElementById("f-btype").value.trim(),
        owner: document.getElementById("f-owner").value,
        quality_grade: document.getElementById("f-grade").value,
        status: document.getElementById("f-status").value,
        phone: document.getElementById("f-phone").value.trim(),
        next_follow_at: document.getElementById("f-follow").value,
        notes: document.getElementById("f-notes").value.trim()
      };
      if (!payload.company) return toast("请填写公司名称", true);
      try {
        await apiJson("/api/admin/leads", {
          method: isEdit ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        });
        toast(isEdit ? "线索已更新" : "线索已新增");
        close();
        loadLeads();
      } catch (e) {
        toast("保存失败：" + e.message, true);
      }
    };
  }

  function parseCsvText(text) {
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length < 2) return [];
    const splitRow = (line) => {
      const cols = [];
      let cur = "", inQ = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') {
          if (inQ && line[i + 1] === '"') { cur += '"'; i++; }
          else inQ = !inQ;
        } else if (ch === "," && !inQ) {
          cols.push(cur.trim()); cur = "";
        } else cur += ch;
      }
      cols.push(cur.trim());
      return cols;
    };
    const headers = splitRow(lines[0]).map((h) => h.toLowerCase());
    const idx = (...names) => headers.findIndex((h) => names.some((n) => h.includes(n)));
    const iComp = idx("company", "公司", "name");
    const iContact = idx("contact", "联系人");
    const iEmail = idx("email", "邮箱");
    const iWeb = idx("website", "url", "官网");
    const iCountry = idx("country", "国家");
    const iType = idx("business", "type", "类型");
    const iNotes = idx("note", "remark", "备注");

    return lines.slice(1).map((line) => {
      const c = splitRow(line);
      return {
        company: iComp >= 0 ? c[iComp] : c[0],
        contact: iContact >= 0 ? c[iContact] : "",
        email: iEmail >= 0 ? c[iEmail] : "",
        website: iWeb >= 0 ? c[iWeb] : "",
        country: iCountry >= 0 ? c[iCountry] : "",
        business_type: iType >= 0 ? c[iType] : "",
        notes: iNotes >= 0 ? c[iNotes] : "",
        source: "csv_import"
      };
    }).filter((r) => r.company);
  }

  function openImportModal() {
    const modalRoot = document.getElementById("crm-modal-root");
    modalRoot.innerHTML = `
      <div class="crm-modal-bg">
        <div class="crm-modal" style="max-width:680px">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
            <h3 style="margin:0">批量导入线索（支持 Muse JSON 或 CSV）</h3>
            <button type="button" class="crm-btn" id="imp-close">关闭</button>
          </div>
          <p style="font-size:12px;color:#6b7280;margin:0 0 10px">直接粘贴 Muse 输出的 JSON 数组，或上传/粘贴 CSV 表格（含 company, contact, email, website, country 等列），系统自动按邮箱/官网去重并识别开发信语言。</p>
          <input type="file" id="imp-file" accept=".json,.csv,.txt" style="margin-bottom:10px;font-size:12px" />
          <textarea class="crm-ta" id="imp-text" rows="10" placeholder='[{"company":"Example GmbH","contact":"Max","email":"sales@example.de","country":"Germany","source":"muse"}]'></textarea>
          <div style="margin-top:12px;display:flex;justify-content:flex-end;gap:8px">
            <button type="button" class="crm-btn" id="imp-cancel">取消</button>
            <button type="button" class="crm-btn primary" id="imp-go">开始导入</button>
          </div>
        </div>
      </div>
    `;
    const close = () => { modalRoot.innerHTML = ""; };
    document.getElementById("imp-close").onclick = close;
    document.getElementById("imp-cancel").onclick = close;
    document.getElementById("imp-file").addEventListener("change", (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      const reader = new FileReader();
      reader.onload = () => { document.getElementById("imp-text").value = String(reader.result || ""); };
      reader.readAsText(f, "utf-8");
    });
    document.getElementById("imp-go").onclick = async () => {
      const raw = document.getElementById("imp-text").value.trim();
      if (!raw) return toast("请先粘贴 JSON 或 CSV 内容", true);
      let items = [];
      try {
        if (raw.startsWith("[") || raw.startsWith("{")) {
          const parsed = JSON.parse(raw);
          items = Array.isArray(parsed) ? parsed : (Array.isArray(parsed.items) ? parsed.items : [parsed]);
        } else {
          items = parseCsvText(raw);
        }
      } catch (e) {
        return toast("解析失败，请检查 JSON / CSV 格式：" + e.message, true);
      }
      if (!items.length) return toast("未解析到有效线索", true);
      try {
        const res = await apiJson("/api/admin/leads", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ source: "muse", items })
        });
        toast(`导入成功：新增 ${res.inserted} 条，跳过重复 ${res.skipped} 条`);
        close();
        loadLeads();
      } catch (e) {
        toast("导入失败：" + e.message, true);
      }
    };
  }

  async function openOutreachModal(lead) {
    crmState.activeLead = lead;
    crmState.draftLang = lead.language || "en";
    crmState.draftStage = (lead.email_count || 0) > 0 ? "followup" : "intro";
    const modalRoot = document.getElementById("crm-modal-root");
    modalRoot.innerHTML = `<div class="crm-modal-bg"><div class="crm-modal"><p>正在生成多语言开发信...</p></div></div>`;

    const fetchDraft = async (lang, stage) => {
      const targetLang = lang || crmState.draftLang;
      const targetStage = stage || crmState.draftStage;
      const [draftRes, histRes] = await Promise.all([
        apiJson("/api/admin/leads-outreach", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "draft", leadId: lead.id, language: targetLang, stage: targetStage })
        }),
        apiJson(`/api/admin/leads-outreach?leadId=${lead.id}`)
      ]);
      crmState.draftLang = draftRes.draft.lang;
      crmState.draftStage = draftRes.draft.stage || targetStage;
      renderOutreachModal(lead, draftRes.draft, histRes.logs || [], histRes.fromEmail || "sales@mail.wildgeeseworkwear.com", fetchDraft);
    };

    try {
      await fetchDraft(crmState.draftLang, crmState.draftStage);
    } catch (e) {
      modalRoot.innerHTML = "";
      toast("生成开发信失败：" + e.message, true);
    }
  }

  const STAGE_LABEL = {
    intro: "首封破冰（痛点直击）",
    followup: "3 天跟进（超短提醒）",
    sample: "样品与报价推进"
  };

  function renderOutreachModal(lead, draft, logs, fromEmail, onSwitchDraft) {
    const modalRoot = document.getElementById("crm-modal-root");
    const stageBtns = Object.entries(STAGE_LABEL)
      .map(([code, label]) => `<button type="button" class="crm-lang-btn ${(draft.stage || "intro") === code ? "on" : ""}" data-switch-stage="${code}">${label}</button>`)
      .join("");
    const langBtns = Object.entries(LANG_LABEL)
      .map(([code, label]) => `<button type="button" class="crm-lang-btn ${draft.lang === code ? "on" : ""}" data-switch-lang="${code}">${label}</button>`)
      .join("");

    const logsHtml = logs.length
      ? `<div style="margin-top:14px;border-top:1px solid #f3f4f6;padding-top:10px">
          <div style="font-size:12px;font-weight:600;color:#6b7280;margin-bottom:6px">历史发信记录（${logs.length}）</div>
          ${logs.map((l) => `<div style="font-size:12px;color:#4b5563;margin-bottom:4px">[${esc(l.created_at)}] (${esc((l.language || "").toUpperCase())}) ${esc(l.status)} · ${esc(l.subject)}</div>`).join("")}
        </div>`
      : "";

    modalRoot.innerHTML = `
      <div class="crm-modal-bg">
        <div class="crm-modal">
          <div style="display:flex;justify-content:space-between;align-items:center">
            <div>
              <h3 style="margin:0">多语言开发信 · ${esc(lead.company)}</h3>
              <div style="font-size:12px;color:#6b7280;margin-top:2px">发件身份：${esc(fromEmail)} · 复制正文或用本机邮箱发送后，点击「记入台账」自动设 3 天后跟进</div>
            </div>
            <button type="button" class="crm-btn" id="out-close">关闭</button>
          </div>

          <div class="crm-lang-bar" style="margin-bottom:6px">
            <span style="font-size:12px;color:#6b7280;align-self:center">场景切入：</span>
            ${stageBtns}
          </div>
          <div class="crm-lang-bar" style="margin-top:4px">
            <span style="font-size:12px;color:#6b7280;align-self:center">客户语言：</span>
            ${langBtns}
          </div>

          <div class="crm-grid-2">
            <div>
              <div style="font-size:12px;font-weight:600;color:#111827;margin-bottom:6px">实际发出版本（${esc(LANG_LABEL[draft.lang] || draft.lang)}，可编辑）</div>
              <input class="crm-in" id="out-to" value="${esc(lead.email || "")}" placeholder="收件邮箱" style="margin-bottom:8px" />
              <input class="crm-in" id="out-subj" value="${esc(draft.subject)}" placeholder="邮件主题" style="margin-bottom:8px" />
              <textarea class="crm-ta" id="out-body" rows="15">${esc(draft.body)}</textarea>
            </div>
            <div>
              <div style="font-size:12px;font-weight:600;color:#6b7280;margin-bottom:6px">中文对照参考</div>
              <div style="font-size:12px;font-weight:600;background:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;padding:8px 10px;margin-bottom:8px">${esc(draft.zhSubject)}</div>
              <div class="crm-code" style="max-height:315px;font-family:inherit">${esc(draft.zhBody)}</div>
            </div>
          </div>

          <div style="margin-top:14px;display:flex;justify-content:flex-end;align-items:center;flex-wrap:wrap;gap:8px">
            <button type="button" class="crm-btn" id="out-copy">复制主题与正文</button>
            <button type="button" class="crm-btn" id="out-mailto">用本机邮箱打开</button>
            <button type="button" class="crm-btn primary" id="out-mark-sent">已发完 · 记入台账</button>
          </div>
          ${logsHtml}
        </div>
      </div>
    `;

    const close = () => { modalRoot.innerHTML = ""; };
    document.getElementById("out-close").onclick = close;

    modalRoot.querySelectorAll("[data-switch-stage]").forEach((btn) => {
      btn.addEventListener("click", () => onSwitchDraft(draft.lang, btn.dataset.switchStage));
    });
    modalRoot.querySelectorAll("[data-switch-lang]").forEach((btn) => {
      btn.addEventListener("click", () => onSwitchDraft(btn.dataset.switchLang, draft.stage || "intro"));
    });

    document.getElementById("out-copy").onclick = async () => {
      const subj = document.getElementById("out-subj").value.trim();
      const body = document.getElementById("out-body").value.trim();
      await navigator.clipboard.writeText(`Subject: ${subj}\n\n${body}`);
      toast("已复制到剪贴板");
    };

    document.getElementById("out-mailto").onclick = () => {
      const to = encodeURIComponent(document.getElementById("out-to").value.trim());
      const subj = encodeURIComponent(document.getElementById("out-subj").value.trim());
      const body = encodeURIComponent(document.getElementById("out-body").value.trim());
      window.open(`mailto:${to}?subject=${subj}&body=${body}`, "_blank");
    };

    document.getElementById("out-mark-sent").onclick = async () => {
      try {
        await apiJson("/api/admin/leads-outreach", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "log_manual",
            leadId: lead.id,
            language: draft.lang,
            to: document.getElementById("out-to").value.trim(),
            subject: document.getElementById("out-subj").value.trim(),
            body: document.getElementById("out-body").value.trim()
          })
        });
        toast("已记入发信台账，3 天后提醒跟进");
        close();
        loadLeads();
      } catch (e) {
        toast("记录失败：" + e.message, true);
      }
    };
  }

  injectStyles();
  window.WG_ADMIN_CRM = {
    open() {
      loadLeads();
    }
  };
  // Preload badge count quietly on boot
  loadLeads().catch(() => {});
})();
