// 获客线索：加载线索、导航角标、页签框架
// （从 crm.js 原样搬出，逻辑未改；文件长度规则见仓库根目录 AGENTS.md）
import { crmState, scoreRules } from "./state.js";
import { apiJson, toast, esc, crmConfirm } from "./ui.js";
import { openLeadModal, openImportModal } from "./lead-form.js";
import { openBatchSendModal } from "./batch-send.js";
import { renderListTab } from "./list-tab.js";
import { renderMuseTab } from "./muse-tab.js";
import { renderSettingsTab } from "./settings-tab.js";

  export async function loadLeads(append) {
    if (!append) crmState.offset = 0;
    const params = new URLSearchParams();
    params.set("library", ["key", "sent"].includes(crmState.tab) ? crmState.tab : "scraped");
    if (crmState.statusFilter) params.set("status", crmState.statusFilter);
    if (crmState.countryFilter) params.set("country", crmState.countryFilter);
    if (crmState.channelFilter) params.set("channel", crmState.channelFilter);
    if (crmState.sizeFilter) params.set("size", crmState.sizeFilter);
    if (crmState.ownerFilter) params.set("owner", crmState.ownerFilter);
    if (crmState.qualityFilter) params.set("quality", crmState.qualityFilter);
    if (crmState.directEmailOnly) params.set("directEmail", "1");
    if (crmState.hasContactOnly) params.set("hasContact", "1");
    if (crmState.privateLabelOnly) params.set("privateLabel", "1");
    if (crmState.channelVerdictFilter) params.set("channelVerdict", crmState.channelVerdictFilter);
    if (crmState.excludeCompetitor) params.set("excludeCompetitor", "1");
    if (crmState.openedNoReplyOnly) params.set("openedNoReply", "1");
    if (crmState.dueOnly) params.set("dueOnly", "1");
    if (crmState.sortBy) params.set("sort", crmState.sortBy);
    if (crmState.q) params.set("q", crmState.q);
    params.set("limit", "200"); params.set("offset", String(crmState.offset || 0));
    try {
      const data = await apiJson(`/api/admin/leads?${params.toString()}`);
      crmState.items = append ? crmState.items.concat(data.items || []) : (data.items || []);
      crmState.pipeline = data.pipeline || []; crmState.channelEffectiveness = data.channelEffectiveness || [];
      crmState.templateStats = data.templateStats || []; crmState.pagination = data.pagination || null;
      crmState.stats = data.stats || crmState.stats;
      crmState.countries = data.countries || [];
      crmState.channelStats = data.channelStats || {};
      crmState.recentRuns = data.recentRuns || [];
      if (data.currentUser) crmState.currentUser = data.currentUser;
      if (Array.isArray(data.users) && data.users.length) crmState.users = data.users;
      if (data.scoreRules && Number(data.scoreRules.keyThreshold) > 0) Object.assign(scoreRules, data.scoreRules);
      crmState.loadedOnce = true;
      updateNavBadge();
      renderCrm();
    } catch (e) {
      toast("加载线索失败：" + e.message, true);
    }
  }

  function updateNavBadge() {
    // 获客线索入口不显示数字角标（2026-12-10 按要求去掉）
  }

  export function clearQuickFilters() {
    crmState.statusFilter = "";
    crmState.qualityFilter = "";
    crmState.dueOnly = false;
    crmState.directEmailOnly = false;
    crmState.hasContactOnly = false;
    crmState.privateLabelOnly = false;
    crmState.channelVerdictFilter = "";
    crmState.excludeCompetitor = false;
    crmState.openedNoReplyOnly = false;
    crmState.channelFilter = "";
    crmState.sizeFilter = "";
  }

  export function renderCrm() {
    const root = document.getElementById("crm");
    if (!root) return;
    const s = crmState.stats;
    const isAllActive = !crmState.qualityFilter && !crmState.statusFilter && !crmState.dueOnly;

    root.innerHTML = `
      <div class="head">
        <div>
          <p class="date">当前登录 <b>${esc(crmState.currentUser.name)}</b><span class="crm-dot-sep">·</span><button type="button" class="crm-link" id="crm-switch-user">切换账号</button><span class="crm-dot-sep">·</span><button type="button" class="crm-link" id="crm-logout-all" title="电脑丢了、cookie 可能被别人拿到时用：让这个账号在所有电脑和浏览器上的登录都失效">退出所有设备</button></p>
          <h1>获客线索</h1>
        </div>
        <div class="head-acts" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
          <button type="button" class="crm-btn primary" id="crm-add-btn">+ 新增线索</button>
          <button type="button" class="crm-btn" id="crm-batch-send-btn">批量发送首封</button>
          <details class="crm-more"><summary>更多</summary><div class="crm-more-menu">
            <button type="button" class="crm-btn" id="crm-sync-inq">同步官网询盘</button>
            <button type="button" class="crm-btn" id="crm-import-btn">导入 CSV / JSON</button>
            <button type="button" class="crm-btn" id="crm-export-btn">导出 CSV</button>
          </div></details>
        </div>
      </div>

      <div class="panel stats" style="margin-bottom:16px">
        <div class="stat">
          <div class="stat-l">总线索</div>
          <div class="stat-v"><span>${s.total}</span><small>家</small></div>
        </div>
        <div class="stat">
          <div class="stat-l">关键线索</div>
          <div class="stat-v"><span style="color:#b45309">${s.keyCount || 0}</span><small>家</small></div>
        </div>
        <div class="stat">
          <div class="stat-l">已发线索</div>
          <div class="stat-v"><span style="color:#1d4ed8">${s.sentCount != null ? s.sentCount : ((s.emailedCount || 0) + (s.repliedCount || 0) + (s.bouncedCount || 0))}</span><small>家</small></div>
        </div>
        <div class="stat">
          <div class="stat-l">线索回信</div>
          <div class="stat-v"><span style="color:${s.repliedCount > 0 ? "#15803d" : "#111827"}">${s.repliedCount || 0}</span><small>家</small></div>
        </div>
      </div>

      <div class="crm-tabs">
        <button type="button" class="crm-tab ${crmState.tab === "muse" ? "on" : ""}" data-crm-tab="muse">自动搜客</button>
        <button type="button" class="crm-tab ${crmState.tab === "scraped" ? "on" : ""}" data-crm-tab="scraped">抓取库<b>${s.scrapedCount || 0}</b></button>
        <button type="button" class="crm-tab ${crmState.tab === "key" ? "on" : ""}" data-crm-tab="key">关键线索库<b>${s.keyCount || 0}</b></button>
        <button type="button" class="crm-tab ${crmState.tab === "sent" ? "on" : ""}" data-crm-tab="sent">已发信<b>${s.sentLibraryCount || 0}</b></button>
        <button type="button" class="crm-tab ${crmState.tab === "settings" ? "on" : ""}" data-crm-tab="settings">发信设置</button>
      </div>

      <div id="crm-body"></div>
      <div id="crm-modal-root"></div>
    `;

    root.querySelectorAll("[data-crm-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        crmState.tab = btn.dataset.crmTab;
        crmState.selectedIds.clear();
        if (["scraped", "key", "sent"].includes(crmState.tab)) loadLeads();
        else renderCrm();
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
    document.getElementById("crm-logout-all").addEventListener("click", async () => {
      if (!(await crmConfirm("让这个账号在所有电脑和浏览器上的登录都失效？之后每台设备都要重新输入密码。"))) return;
      await fetch("/api/auth/otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "logout", all: true })
      }).catch(() => {});
      window.location.reload();
    });
    document.getElementById("crm-add-btn").addEventListener("click", () => openLeadModal(null));
    document.getElementById("crm-batch-send-btn").addEventListener("click", openBatchSendModal);
    document.getElementById("crm-import-btn").addEventListener("click", openImportModal);
    document.getElementById("crm-export-btn").addEventListener("click", () => {
      const lib = ["key", "scraped", "sent"].includes(crmState.tab) ? crmState.tab : "";
      window.location.href = "/api/admin/leads?format=csv" + (lib ? "&library=" + lib : "");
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
    if (["scraped", "key", "sent"].includes(crmState.tab)) renderListTab(bodyEl, crmState.tab);
    else if (crmState.tab === "muse") renderMuseTab(bodyEl);
    else renderSettingsTab(bodyEl);
  }
