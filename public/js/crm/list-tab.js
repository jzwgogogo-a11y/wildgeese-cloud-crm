// 获客线索：线索列表页签与评分说明弹窗
// （从 crm.js 原样搬出，逻辑未改；文件长度规则见仓库根目录 AGENTS.md）
import { crmState, KEY_TH, scoreRules } from "./state.js";
import { esc, toast, apiJson, crmConfirm } from "./ui.js";
import { CHANNEL_LABEL, STATUS_LABEL, LANG_LABEL, SOURCE_LABEL, sizeCustomsLine, VERDICT_LABEL, CONFIDENCE_LABEL, SIZE_LABEL } from "./constants.js";
import { loadLeads, clearQuickFilters, renderCrm } from "./core.js";
import { openOutreachModal } from "./outreach.js";
import { openLeadDetailModal } from "./lead-detail.js";
import { openLeadModal } from "./lead-form.js";

  export function renderListTab(container, library) {
    const isKey = library === "key";
    const isSent = library === "sent";
    const today = new Date().toISOString().slice(0, 10);
    const countryOpts = crmState.countries
      .map((c) => `<option value="${esc(c.name)}" ${crmState.countryFilter === c.name ? "selected" : ""}>${esc(c.name)} (${c.count})</option>`)
      .join("");
    const channelOpts = Object.entries(CHANNEL_LABEL)
      .map(([k, v]) => `<option value="${k}" ${crmState.channelFilter === k ? "selected" : ""}>${esc(v)}${crmState.channelStats[k] ? ` (${crmState.channelStats[k]})` : ""}</option>`)
      .join("");

    const rowsHtml = crmState.items.length
      ? crmState.items.map((item) => {
          const st = STATUS_LABEL[item.status] || { text: item.status || "待发信", cls: "" };
          const langText = LANG_LABEL[item.language] || item.language || "EN";
          const chText = CHANNEL_LABEL[item.muse_channel] || SOURCE_LABEL[item.source] || item.source || "手动";
          const qGrade = item.quality_grade || "B";
          const qCls = qGrade === "S" ? "crm-grade-s" : qGrade === "A" ? "crm-grade-a" : qGrade === "B" ? "crm-grade-b" : "crm-grade-c";
          const qPrefix = (qGrade === "S" || qGrade === "A") ? `★ ${qGrade}级` : `${qGrade}级`;
          const isDue = item.next_follow_at && item.next_follow_at <= today && !["won", "archived", "bounced"].includes(item.status);
          const tagsHtml = item.product_tags
            ? `<div>${String(item.product_tags).split(",").map((t) => t.trim()).filter(Boolean).map((t) => `<span class="crm-tag">${esc(t)}</span>`).join("")}</div>`
            : "";

          const comp = item.completeness || { percent: 0, missing: [] };
          const compCls = comp.percent >= 80 ? "done" : comp.percent >= 50 ? "warn" : "danger";
          const verdict = item.channel_verdict || "unknown";
          const verdictCls = verdict === "competitor" ? "danger" : (verdict === "distributor" || verdict === "brand") ? "done" : "muted";
          const sizeLine = sizeCustomsLine(item);
          const tags = String(item.product_tags || "").split(",").map((t) => t.trim()).filter(Boolean);
          const site = item.website ? item.website.replace(/^https?:\/\//, "").replace(/\/$/, "") : "";
          const compTitle = `资料完整度 ${comp.percent}%${comp.missing && comp.missing.length ? "\n缺：" + comp.missing.join("、") : "\n已齐全"}\n${sizeLine}`;
          const tracking = item.email_tracking && item.email_tracking.click_count > 0
            ? `<span class="crm-pill done" title="对方点了开发信里的官网链接（最近 ${esc(item.email_tracking.last_click_at || "")}）。只统计后台直发的邮件">点过链接 ${item.email_tracking.click_count}</span>`
            : item.email_tracking && item.email_tracking.open_count > 0
            ? `<span class="crm-pill info" title="对方打开过开发信（首次 ${esc(item.email_tracking.first_open_at || "")}，最近 ${esc(item.email_tracking.last_open_at || "")}）。打开靠图片加载判断，是参考信号：屏蔽图片看不到，Apple 隐私预加载可能造成疑似打开（已单独标注、不计入）">已打开 ${item.email_tracking.open_count}${item.opened_no_reply ? " · 未回复" : ""}</span>`
            : item.email_tracking && item.email_tracking.machine_open_count > 0
            ? `<span class="crm-pill muted" title="只有邮箱安全扫描/隐私预加载的疑似自动打开，不算真人打开、不加分">疑似自动打开</span>`
            : "";
          return `<tr class="lead-row">
            <td class="lead-cb"><input type="checkbox" data-select-id="${item.id}" ${crmState.selectedIds.has(item.id) ? "checked" : ""} /></td>
            <td class="lead-co">
              <div class="lead-co-top">
                <button type="button" class="lead-name" data-detail-id="${item.id}" title="查看详情">${esc(item.company)}</button>
                <button type="button" class="crm-score-btn ${qCls}" data-score-id="${item.id}" title="价值分（占100%，按价值排名入库，≥${KEY_TH()}进关键库）。点击查看拆解">价值 ${item.quality_score || 0}</button>
                <button type="button" class="crm-score-btn crm-grade-c" data-score-id="${item.id}" title="突破记录（只记录展示、不算分、不进排名）：体量/痛点/中国供应链/决策人可达性。点击看拆解" style="opacity:.65;font-size:11px">突破记录 ${item.breakthrough_score ?? "—"}</button>
                ${item.is_double_high ? `<span class="crm-pill done" title="价值≥${scoreRules.doubleHigh.value}且突破记录≥${scoreRules.doubleHigh.breakthrough}（展示标签，突破不计分）：优先发信、优先跟进">重点攻坚</span>` : ""}
                ${Number(item.do_not_contact || 0) === 1 ? `<span class="crm-pill" style="background:#fee2e2;color:#b91c1c" title="对方已点退订，系统不再给他发开发信">已退订</span>` : ""}
              </div>
              <div class="lead-sub">${site ? `<a href="${esc(item.website)}" target="_blank" rel="noopener">${esc(site)}</a>` : ""}${site && item.business_type ? `<i>·</i>` : ""}${item.business_type ? `<span>${esc(item.business_type)}</span>` : ""}</div>
              <div class="lead-sig">
                <span class="lead-comp" title="${esc(compTitle)}"><span class="lead-meter ${compCls}"><i style="width:${Math.max(4, Math.min(100, comp.percent))}%"></i></span>资料 ${comp.percent}%</span>
                <span class="lead-verdict ${verdictCls}" title="渠道判定依据：${esc(item.channel_basis || "暂无，点详情/编辑补判定")}">${esc(VERDICT_LABEL[verdict] || "未判定")}${item.channel_confidence ? " · " + esc(CONFIDENCE_LABEL[item.channel_confidence] || "") : ""}</span>
                ${tags.slice(0, 2).map((t) => `<span class="crm-tag">${esc(t)}</span>`).join("")}${tags.length > 2 ? `<span class="crm-tag" title="${esc(tags.slice(2).join("、"))}">+${tags.length - 2}</span>` : ""}
              </div>
            </td>
            <td class="lead-ct">
              <div class="lead-ct-name">${esc(item.contact || "—")}${item.contact_title ? `<small>${esc(item.contact_title)}</small>` : ""}</div>
              ${item.email ? `<div class="lead-email${item.status === "bounced" ? " is-bounced" : ""}">${esc(item.email)}</div>` : `<div class="lead-email is-missing">缺邮箱</div>`}
              ${(item.phone || item.whatsapp) ? `<div class="lead-phone">${esc([item.whatsapp ? "WA " + item.whatsapp : "", item.phone ? "Tel " + item.phone : ""].filter(Boolean).join(" · "))}</div>` : ""}
            </td>
            <td class="lead-mk">
              <div>${esc(item.country || "—")} <span class="lead-lang" title="${esc(langText)}">${esc(String(item.language || "en").toUpperCase())}</span></div>
              <div class="lead-muted">${esc(chText)}</div>
              <div class="lead-muted">${esc(item.owner || "蒋子文")}</div>
            </td>
            <td class="lead-st">
              <div class="lead-st-top"><span class="crm-pill ${st.cls}">${esc(st.text)}</span>${tracking}</div>
              <div class="lead-follow${isDue ? " is-due" : ""}">已发 ${item.email_count || 0} 封${item.next_follow_at ? " · " + (isDue ? "待跟进 " : "跟进 ") + esc(item.next_follow_at.slice(5)) : ""}</div>
              ${item.next_action ? `<div class="lead-muted" title="下一步">→ ${esc(item.next_action)}</div>` : ""}
              ${item.lost_reason ? `<div class="lead-muted" title="搁置/丢单原因">搁置：${esc(item.lost_reason)}</div>` : ""}
            </td>
            <td class="lead-op">
              <div class="crm-acts">
                <button type="button" class="crm-btn primary" data-outreach-id="${item.id}">写开发信</button>
                <details class="crm-more"><summary title="更多操作">⋯</summary><div class="crm-more-menu">
                  <button type="button" class="crm-btn" data-detail-id="${item.id}">查看详情</button>
                  ${isSent
                    ? `<button type="button" class="crm-btn" disabled title="已发信未回复自动归已发信库，不占关键名额；客户回复/高意向/成交后自动回关键线索库。手动移动与发信状态冲突时以发信状态为准">已发信自动归库</button>`
                    : isKey
                    ? `<button type="button" class="crm-btn" data-library-id="${item.id}" data-library-to="scraped">移回抓取库</button>`
                    : `<button type="button" class="crm-btn" data-library-id="${item.id}" data-library-to="key" title="升为关键线索，之后重点补全上下游/海关/关键负责人">升为关键线索</button>`}
                  <button type="button" class="crm-btn" data-edit-id="${item.id}">编辑补录</button>
                  ${!["replied","qualified","won"].includes(item.status) ? `<button type="button" class="crm-btn" data-replied-id="${item.id}" title="客户已回复，停止后续跟进节奏">标记已回复</button>` : ""}
                  ${item.status !== "bounced" ? `<button type="button" class="crm-btn" data-bounce-id="${item.id}" title="标记为退信无效并降权">标记退信</button>` : ""}
                  <button type="button" class="crm-btn danger" data-del-id="${item.id}">删除线索</button>
                </div></details>
              </div>
            </td>
          </tr>`;
        }).join("")
      : `<tr><td colspan="6" class="lead-empty">${isSent ? "已发信库暂无符合条件的客户——发过开发信但未回复的客户会自动转到这里，不再占用关键线索名额；回复/高意向/成交后自动回关键线索库" : isKey ? "关键线索库暂无符合条件的客户，可在抓取库点「升为关键线索」，或等客户回复后自动升级" : `抓取库已清空——新搜客/导入只入关键线索库（价值分≥${KEY_TH()}），未达标直接丢弃不保留`}，可清空筛选，或切到「自动化搜客」让 Muse 批量挖掘</td></tr>`;

    const isMine = crmState.ownerFilter === crmState.currentUser.name;
    const hasActiveChip = isMine || crmState.qualityFilter || crmState.hasContactOnly || crmState.openedNoReplyOnly || crmState.channelVerdictFilter || crmState.dueOnly || crmState.statusFilter || crmState.countryFilter || crmState.channelFilter || crmState.sizeFilter;

    container.innerHTML = `
      <div class="crm-qbar">
        <span class="crm-sort-seg" aria-label="排序">
          <button type="button" class="${crmState.sortBy === "quality" ? "on" : ""}" data-sort-by="quality" title="价值分高的排前面（价值占100%，默认）">按价值分</button>
          <button type="button" class="${crmState.sortBy === "priority" ? "on" : ""}" data-sort-by="priority" title="重点攻坚（价值≥${scoreRules.doubleHigh.value}且突破记录≥${scoreRules.doubleHigh.breakthrough}，展示标签）排前面，同组内按价值分">重点攻坚优先</button>
          <button type="button" class="${crmState.sortBy === "breakthrough" ? "on" : ""}" data-sort-by="breakthrough" title="突破记录高的排前面（只记录不算分，仅参考）">按突破记录</button>
          <button type="button" class="${crmState.sortBy === "newest" ? "on" : ""}" data-sort-by="newest" title="最近搜客查到/入库的排前面">最近查找</button>
          <button type="button" class="${crmState.sortBy === "urgent" ? "on" : ""}" data-sort-by="urgent" title="到期跟进的排前面">跟进紧急</button>
        </span>
        <button type="button" class="crm-qchip ${crmState.openedNoReplyOnly ? "on" : ""}" id="q-opened" title="打开过开发信但还没回复的客户，优先跟进。只统计后台「直接发送」的邮件；打开靠图片加载判断，屏蔽图片看不到、Apple 隐私预加载的疑似打开不计入">已打开未回复 ${crmState.stats.openedNoReplyCount || 0}</button>
        ${hasActiveChip ? `<button type="button" class="crm-btn" id="q-reset" style="padding:4px 9px;font-size:11px">清空筛选</button>` : ""}
        ${library === "scraped" && (crmState.stats.scrapedCount || 0) > 0 ? `<button type="button" class="crm-qchip" id="cleanup-scraped-btn" title="删除抓取库里未发信、未回复的存量线索。关键线索库和已发信库不受影响；新搜客只入关键库，抓取库以后基本为空">清理抓取库（${crmState.stats.scrapedCount} 家）</button>` : ""}
        <span id="crm-bulk-bar" style="margin-left:auto;font-size:12px;color:#6b7280;display:${crmState.selectedIds.size ? "inline" : "none"}">已选 <b id="crm-selected-count">${crmState.selectedIds.size}</b> 家
          ${isSent ? "" : `<button type="button" class="crm-qchip" id="bulk-library-btn">${isKey ? "批量移回抓取库" : "批量升为关键线索"}</button>`}
          <button type="button" class="crm-qchip" id="bulk-clear-btn">取消选择</button></span>
      </div>
      <div class="crm-bar">
        <input id="crm-q" placeholder="搜索公司、联系人、职位、邮箱、品类..." value="${esc(crmState.q)}" />
        <select id="crm-status-sel">
          <option value="">全部状态</option>
          <option value="new" ${crmState.statusFilter === "new" ? "selected" : ""}>待发信</option>
          <option value="emailed" ${crmState.statusFilter === "emailed" ? "selected" : ""}>已发信</option>
          <option value="replied" ${crmState.statusFilter === "replied" ? "selected" : ""}>已回复</option>
          <option value="qualified" ${crmState.statusFilter === "qualified" ? "selected" : ""}>高意向</option>
          <option value="won" ${crmState.statusFilter === "won" ? "selected" : ""}>已成交</option>
          <option value="bounced" ${crmState.statusFilter === "bounced" ? "selected" : ""}>退信无效</option>
          <option value="archived" ${crmState.statusFilter === "archived" ? "selected" : ""}>已归档</option>
        </select>
        <select id="crm-owner-sel">
          <option value="">全部负责人</option>
          ${crmState.users.map((u) => `<option value="${esc(u.name)}" ${crmState.ownerFilter === u.name ? "selected" : ""}>${esc(u.name)}</option>`).join("")}
        </select>
        <select id="crm-country-sel">
          <option value="">全部国家</option>
          ${countryOpts}
        </select>
        <details class="crm-more-filter${(crmState.channelFilter || crmState.sizeFilter || crmState.channelVerdictFilter) ? " has-value" : ""}"><summary>更多筛选${[crmState.channelFilter, crmState.sizeFilter, crmState.channelVerdictFilter].filter(Boolean).length ? " · " + [crmState.channelFilter, crmState.sizeFilter, crmState.channelVerdictFilter].filter(Boolean).length : ""}</summary><div class="crm-more-filter-menu">
        <label><span>获客途径</span><select id="crm-channel-sel">
          <option value="">全部途径</option>
          ${channelOpts}
        </select></label>
        <label><span>客户规模</span><select id="crm-size-sel">
          <option value="">全部规模</option>
          ${Object.entries(SIZE_LABEL).map(([k, v]) => `<option value="${k}" ${crmState.sizeFilter === k ? "selected" : ""}>${v}</option>`).join("")}
        </select></label>
        <label><span>渠道判定</span><select id="crm-verdict-sel" title="渠道判定：确定渠道分销=官网明说批发/经销、多品牌、有分销网络、无工厂；疑似渠道=证据不全；同行制造商=有工厂做代工贴牌，评分封顶、不进关键库">
          <option value="">全部渠道判定</option>
          ${Object.entries(VERDICT_LABEL).map(([k, v]) => `<option value="${k}" ${crmState.channelVerdictFilter === k ? "selected" : ""}>${v}</option>`).join("")}
        </select></label>
        </div></details>
        <button type="button" class="crm-btn" id="crm-search-btn">搜索</button>
      </div>
      <div class="crm-table-wrap">
        <table>
          <thead>
            <tr>
              <th style="width:28px"><input type="checkbox" id="crm-select-all" title="全选本页" /></th>
              <th>公司</th>
              <th>联系人</th>
              <th>市场 / 来源</th>
              <th>状态 / 跟进</th>
              <th class="lead-op-h"></th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
      ${crmState.pagination && crmState.pagination.truncated ? `<div style="margin-top:10px;font-size:12px;color:#b45309">已显示 ${crmState.items.length} 条${crmState.pagination.totalFiltered != null ? ` / 共 ${crmState.pagination.totalFiltered} 条` : ""}，还有更多未显示。<button type="button" class="crm-btn" id="crm-load-more" style="margin-left:8px">加载更多</button></div>` : (crmState.pagination && crmState.pagination.totalFiltered != null ? `<div style="margin-top:10px;font-size:12px;color:#6b7280">共 ${crmState.pagination.totalFiltered} 条</div>` : "")}
    `;

    const doFilter = () => {
      crmState.q = document.getElementById("crm-q").value.trim();
      crmState.statusFilter = document.getElementById("crm-status-sel").value;
      crmState.ownerFilter = document.getElementById("crm-owner-sel").value;
      crmState.countryFilter = document.getElementById("crm-country-sel").value;
      crmState.channelFilter = document.getElementById("crm-channel-sel").value;
      crmState.sizeFilter = document.getElementById("crm-size-sel").value;
      crmState.channelVerdictFilter = document.getElementById("crm-verdict-sel").value;
      loadLeads();
    };
    container.querySelectorAll("[data-sort-by]").forEach((b) => {
      b.addEventListener("click", () => { crmState.sortBy = b.dataset.sortBy; loadLeads(); });
    });
    document.getElementById("q-opened").addEventListener("click", () => {
      crmState.openedNoReplyOnly = !crmState.openedNoReplyOnly;
      loadLeads();
    });
    const resetBtn = document.getElementById("q-reset");
    if (resetBtn) {
      resetBtn.addEventListener("click", () => {
        crmState.ownerFilter = "";
        clearQuickFilters();
        loadLeads();
      });
    }
    document.getElementById("crm-search-btn").addEventListener("click", doFilter);
    document.getElementById("crm-status-sel").addEventListener("change", doFilter);
    document.getElementById("crm-owner-sel").addEventListener("change", doFilter);
    document.getElementById("crm-country-sel").addEventListener("change", doFilter);
    document.getElementById("crm-channel-sel").addEventListener("change", doFilter);
    document.getElementById("crm-size-sel").addEventListener("change", doFilter);
    document.getElementById("crm-verdict-sel").addEventListener("change", doFilter);
    document.getElementById("crm-q").addEventListener("keydown", (e) => { if (e.key === "Enter") doFilter(); });

    container.querySelectorAll("[data-score-id]").forEach((b) => {
      b.addEventListener("click", () => {
        const lead = crmState.items.find((x) => x.id === Number(b.dataset.scoreId));
        if (lead) openScoreModal(lead);
      });
    });
    container.querySelectorAll("[data-select-id]").forEach((cb) => {
      cb.addEventListener("change", () => {
        const id = Number(cb.dataset.selectId);
        if (cb.checked) crmState.selectedIds.add(id); else crmState.selectedIds.delete(id);
        const el = document.getElementById("crm-selected-count");
        if (el) el.textContent = String(crmState.selectedIds.size);
        const bar = document.getElementById("crm-bulk-bar");
        if (bar) bar.style.display = crmState.selectedIds.size ? "inline" : "none";
      });
    });
    const selectAll = document.getElementById("crm-select-all");
    if (selectAll) selectAll.addEventListener("change", () => {
      crmState.items.forEach((it) => { if (selectAll.checked) crmState.selectedIds.add(it.id); else crmState.selectedIds.delete(it.id); });
      renderCrm();
    });
    const bulkBtn = document.getElementById("bulk-library-btn");
    if (bulkBtn) bulkBtn.addEventListener("click", async () => {
      const ids = [...crmState.selectedIds];
      if (!ids.length) return toast("先勾选要移动的客户", true);
      try {
        const res = await apiJson("/api/admin/leads", { method: "PUT", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ids, lead_library: isKey ? "scraped" : "key" }) });
        toast(`已移动 ${res.updated ?? ids.length} 家到${isKey ? "抓取库" : "关键线索库"}${res.blocked ? `，${res.blocked} 家因已发信/已回复/同行规则未移动（以发信状态为准）` : ""}`);
        crmState.selectedIds.clear(); loadLeads();
      } catch (e) { toast("批量移动失败：" + e.message, true); }
    });
    const cleanupBtn = document.getElementById("cleanup-scraped-btn");
    if (cleanupBtn) cleanupBtn.addEventListener("click", async () => {
      try {
        const preview = await apiJson("/api/admin/leads", { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "cleanup_scraped", dryRun: true }) });
        if (!preview.deletable) return toast("抓取库没有可清理的存量（已发信/已回复的不会删）");
        const ok = await crmConfirm(`确认清理抓取库 ${preview.deletable} 家？只删未发信、未回复的存量，关键线索库（${preview.libraryCounts.key} 家）和已发信库（${preview.libraryCounts.sent} 家）不受影响。删除后不可恢复。`);
        if (!ok) return;
        const res = await apiJson("/api/admin/leads", { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "cleanup_scraped", dryRun: false, confirm: "cleanup_scraped", protectedIds: preview.protectedIds || [] }) });
        toast(`抓取库清理完成：删除 ${res.deleted} 家，抓取库剩 ${res.libraryCounts.scraped} 家，关键库 ${res.libraryCounts.key} 家，已发信 ${res.libraryCounts.sent} 家`);
        crmState.selectedIds.clear(); loadLeads();
      } catch (e) { toast("清理抓取库失败：" + e.message, true); }
    });
    const bulkClear = document.getElementById("bulk-clear-btn");
    if (bulkClear) bulkClear.addEventListener("click", () => { crmState.selectedIds.clear(); renderCrm(); });
    container.querySelectorAll("[data-library-id]").forEach((b) => {
      b.addEventListener("click", async () => {
        try {
          await apiJson("/api/admin/leads", { method: "PUT", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id: Number(b.dataset.libraryId), lead_library: b.dataset.libraryTo }) });
          toast(b.dataset.libraryTo === "key" ? "已升为关键线索，请在关键线索库补全信息" : "已移回抓取库");
          loadLeads();
        } catch (e) { toast("操作失败：" + e.message, true); }
      });
    });
    container.querySelectorAll("[data-outreach-id]").forEach((b) => {
      b.addEventListener("click", () => {
        const lead = crmState.items.find((x) => x.id === Number(b.dataset.outreachId));
        if (lead) openOutreachModal(lead);
      });
    });
    container.querySelectorAll("[data-detail-id]").forEach((b) => {
      b.addEventListener("click", () => {
        const lead = crmState.items.find((x) => x.id === Number(b.dataset.detailId));
        if (lead) openLeadDetailModal(lead);
      });
    });
    container.querySelectorAll("[data-edit-id]").forEach((b) => {
      b.addEventListener("click", () => {
        const lead = crmState.items.find((x) => x.id === Number(b.dataset.editId));
        if (lead) openLeadModal(lead);
      });
    });
    const moreBtn = document.getElementById("crm-load-more");
    if (moreBtn) moreBtn.addEventListener("click", () => { crmState.offset = crmState.items.length; loadLeads(true); });
    container.querySelectorAll("[data-replied-id]").forEach((b) => {
      b.addEventListener("click", async () => {
        try {
          await apiJson("/api/admin/leads", { method: "PUT", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id: Number(b.dataset.repliedId), status: "replied", next_follow_at: "" }) });
          toast("已标记为已回复，后续跟进节奏已停止，并已自动升入关键线索库"); loadLeads();
        } catch (e) { toast("操作失败：" + e.message, true); }
      });
    });
    container.querySelectorAll("[data-bounce-id]").forEach((b) => {
      b.addEventListener("click", async () => {
        if (!confirm("确认将该线索标记为「退信无效」并自动降权吗？")) return;
        try {
          await apiJson("/api/admin/leads", {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id: Number(b.dataset.bounceId), status: "bounced", next_follow_at: "" })
          });
          toast("已标记为退信无效");
          loadLeads();
        } catch (e) {
          toast("操作失败：" + e.message, true);
        }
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

  function openScoreModal(lead) {
    const modalRoot = document.getElementById("crm-modal-root");
    const list = Array.isArray(lead.score_breakdown) ? lead.score_breakdown : [];
    const btList = Array.isArray(lead.breakthrough_breakdown) ? lead.breakthrough_breakdown : [];
    const btRows = btList.map((b) => {
      const pct = b.max > 0 ? Math.round((b.pts / b.max) * 100) : 0;
      return `
        <div style="margin-bottom:12px">
          <div style="display:flex;justify-content:space-between;font-size:13px;font-weight:600;color:#111827">
            <span>${esc(b.dim)}</span>
            <span>${b.pts} / ${b.max} 分</span>
          </div>
          <div class="crm-bar-meter"><i style="width:${pct}%"></i></div>
          <div style="font-size:12px;color:#6b7280;margin-top:4px">${esc(b.detail)}</div>
        </div>
      `;
    }).join("");
    const rows = list.map((b) => {
      const pct = b.max > 0 ? Math.round((b.pts / b.max) * 100) : 0;
      return `
        <div style="margin-bottom:12px">
          <div style="display:flex;justify-content:space-between;font-size:13px;font-weight:600;color:#111827">
            <span>${esc(b.dim)}</span>
            <span>${b.pts} / ${b.max} 分</span>
          </div>
          <div class="crm-bar-meter"><i style="width:${pct}%"></i></div>
          <div style="font-size:12px;color:#6b7280;margin-top:4px">${esc(b.detail)}</div>
        </div>
      `;
    }).join("");

    modalRoot.innerHTML = `
      <div class="crm-modal-bg" id="score-modal-bg">
        <div class="crm-modal" style="max-width:520px">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">
            <div>
              <h3 style="margin:0">价值分拆解 · ${esc(lead.company)}</h3>
              <div style="font-size:12px;color:#6b7280;margin-top:2px">
                价值分 <b>${lead.quality_score} / 100</b>（占100%，静态满分100、无动态分，${esc(lead.quality_grade)} 级，≥${KEY_TH()}进关键库） · 突破记录 <b>${lead.breakthrough_score ?? "—"} / 100</b>（只记录不算分）${lead.is_double_high ? " · <b>重点攻坚</b>" : ""}${lead.breakthrough_estimated ? " · 突破记录含估算，待核实" : ""}
              </div>
            </div>
            <button type="button" class="crm-btn" id="score-close">关闭</button>
          </div>
          <div style="font-size:13px;font-weight:700;margin-bottom:6px">突破记录 ${lead.breakthrough_score ?? "—"} / 100（只记录展示，不算分、不进排名）</div>
          <div style="background:#fff7ed;border:1px solid #fed7aa;border-radius:10px;padding:14px;margin-bottom:12px">${btRows || "暂无"}</div>
          <div style="font-size:13px;font-weight:700;margin-bottom:6px">价值分 ${lead.quality_score} / 100（客户值多少钱）</div>
          <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:14px">${rows}</div>
          <div style="font-size:12px;color:#6b7280;margin-top:10px;line-height:1.6">
            分级标准：<b>S 级</b> (${scoreRules.grades.S}–100) · <b>A 级</b> (${scoreRules.grades.A}–${scoreRules.grades.S - 1}，≥${KEY_TH()}进关键库) · <b>B 级</b> (${scoreRules.grades.B}–${scoreRules.grades.A - 1}，潜力待补全) · <b>C 级</b> (&lt;${scoreRules.grades.B} 或退信)。静态满分100，无动态分。
          </div>
        </div>
      </div>
    `;
    const close = () => { modalRoot.innerHTML = ""; };
    document.getElementById("score-close").onclick = close;
    document.getElementById("score-modal-bg").addEventListener("click", (e) => {
      if (e.target.id === "score-modal-bg") close();
    });
  }
