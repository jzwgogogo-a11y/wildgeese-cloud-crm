// 获客线索：批量发送首封开发信
// （从 crm.js 原样搬出，逻辑未改；文件长度规则见仓库根目录 AGENTS.md）
import { scoreRules, crmState } from "./state.js";
import { toast, apiJson, esc } from "./ui.js";
import { loadLeads } from "./core.js";

  const BATCH_SEND_MIN_SCORE = () => scoreRules.batchSendMinScore;
  const BATCH_SEND_FROM = "sales@mail.wildgeeseworkwear.com";
  const sleepMs = (ms) => new Promise((r) => setTimeout(r, ms));

  // 批量发送首封：只发 status=new、email_count=0、有邮箱、价值分(quality_score)≥scoreRules.batchSendMinScore 的线索
  export async function openBatchSendModal() {
    if (crmState.batchSending) { toast("批量发送正在进行中", true); return; }
    const modalRoot = document.getElementById("crm-modal-root");
    modalRoot.innerHTML = `<div class="crm-modal-bg"><div class="crm-modal" style="max-width:560px"><p>正在统计待发首封…</p></div></div>`;
    let pending = [];
    try {
      const data = await apiJson("/api/admin/leads?limit=1000");
      pending = (data.items || []).filter((it) => it.status === "new" && Number(it.email_count || 0) === 0);
    } catch (e) {
      modalRoot.innerHTML = "";
      toast("统计待发失败：" + e.message, true);
      return;
    }
    // 发送范围：全部待发 / 只发关键线索（从关键线索库页签打开时默认只发关键线索）
    let batchScope = crmState.tab === "key" ? "key" : "all";
    const scopedPending = () => (batchScope === "key" ? pending.filter((it) => it.lead_library === "key") : pending);
    const eligibleOf = () => scopedPending()
      .filter((it) => (it.email || "").trim() && Number(it.do_not_contact || 0) !== 1 && Number(it.quality_score || 0) >= BATCH_SEND_MIN_SCORE())
      .sort((a, b) => (Number(b.quality_score || 0) - Number(a.quality_score || 0)) || (Number(b.is_double_high) - Number(a.is_double_high)));
    let batchLimit = 20;
    // 每日上限（服务端按发件地址滚动 24 小时计，超了会直接拒发）：本批最多发「今天剩余额度」家
    let quota = null;
    try { quota = await apiJson(`/api/admin/leads-outreach?quota=1&from=${encodeURIComponent(BATCH_SEND_FROM)}`); } catch {}
    const selectedLeads = () => {
      const el = eligibleOf();
      let n = batchLimit > 0 ? batchLimit : el.length;
      if (quota) n = Math.min(n, quota.remaining);
      return el.slice(0, n);
    };

    modalRoot.innerHTML = `
      <div class="crm-modal-bg">
        <div class="crm-modal" style="max-width:560px">
          <h3 style="margin:0 0 10px">批量发送首封开发信</h3>
          <div style="display:flex;align-items:center;gap:8px;margin:0 0 10px;font-size:13px;color:#374151">
            <span>发送范围</span>
            <button type="button" class="crm-qchip ${batchScope === "all" ? "on" : ""}" data-batch-scope="all">全部待发</button>
            <button type="button" class="crm-qchip ${batchScope === "key" ? "on" : ""}" data-batch-scope="key">只发关键线索</button>
          </div>
          <div style="display:flex;align-items:center;gap:8px;margin:0 0 10px;font-size:13px;color:#374151">
            <span>本次发送</span>
            <button type="button" class="crm-qchip on" data-batch-limit="20">20 家</button>
            <button type="button" class="crm-qchip" data-batch-limit="50">50 家</button>
            <button type="button" class="crm-qchip" data-batch-limit="0">全部</button>
          </div>
          <p id="batch-summary" style="font-size:13px;color:#374151;line-height:1.8;margin:0"></p>
          <div id="batch-progress" style="font-size:13px;color:#1d4ed8;margin-top:12px;min-height:20px"></div>
          <div id="batch-result" style="font-size:12px;color:#374151;line-height:1.7;margin-top:6px;max-height:220px;overflow:auto"></div>
          <div style="margin-top:16px;display:flex;justify-content:flex-end;gap:8px">
            <button type="button" class="crm-btn" id="batch-cancel">取消</button>
            <button type="button" class="crm-btn primary" id="batch-start" >开始发送</button>
          </div>
        </div>
      </div>`;

    const close = () => { modalRoot.innerHTML = ""; };
    document.getElementById("batch-cancel").onclick = () => { if (!crmState.batchSending) close(); };

    const renderBatchSummary = () => {
      const sel = selectedLeads();
      const scoped = scopedPending();
      const eligible = eligibleOf();
      const skipLow = scoped.filter((it) => (it.email || "").trim() && Number(it.quality_score || 0) < BATCH_SEND_MIN_SCORE()).length;
      const skipNoEmail = scoped.filter((it) => !(it.email || "").trim()).length;
      const skipUnsub = scoped.filter((it) => (it.email || "").trim() && Number(it.do_not_contact || 0) === 1).length;
      const skipped = scoped.length - eligible.length;
      const remain = eligible.length - sel.length;
      const hi = sel.length ? Number(sel[0].quality_score || 0) : 0;
      const lo = sel.length ? Number(sel[sel.length - 1].quality_score || 0) : 0;
      document.getElementById("batch-summary").innerHTML =
        `发送范围：<b>${batchScope === "key" ? "只发关键线索" : "全部待发"}</b>，将发送 <b>${sel.length} 家</b>（按价值分排序，重点攻坚同分优先${sel.length ? `，最高价值 ${hi} 分、最低价值 ${lo} 分` : ""}）<br>` +
        (remain > 0 ? `剩余待发 ${remain} 家留待下批<br>` : "") +
        `跳过 ${skipped} 家（${BATCH_SEND_MIN_SCORE()} 分以下 ${skipLow} 家、无邮箱 ${skipNoEmail} 家${skipUnsub ? `、已退订 ${skipUnsub} 家` : ""}）<br>` +
        `发件邮箱：${BATCH_SEND_FROM}，每封按客户信息个性化生成、末尾自动带退订链接，间隔约 2.5 秒逐封发送<br>` +
        (quota ? `每日上限：这个发件邮箱近 24 小时已发 <b>${quota.used}</b> 封，上限 ${quota.limit} 封，今天还能发 <b>${quota.remaining}</b> 封${quota.remaining === 0 ? "（今天额度已用完，明天再发）" : ""}<br>` : "") +
        `发送过程中请不要关闭这个页面（关闭会中断，已发的不受影响）`;
      const startBtn = document.getElementById("batch-start");
      startBtn.disabled = !sel.length;
      startBtn.textContent = `开始发送（${sel.length} 家）`;
    };
    modalRoot.querySelectorAll("[data-batch-limit]").forEach((btn) => {
      btn.onclick = () => {
        if (crmState.batchSending) return;
        batchLimit = Number(btn.dataset.batchLimit || 0);
        modalRoot.querySelectorAll("[data-batch-limit]").forEach((b) => b.classList.toggle("on", b === btn));
        renderBatchSummary();
      };
    });
    modalRoot.querySelectorAll("[data-batch-scope]").forEach((btn) => {
      btn.onclick = () => {
        if (crmState.batchSending) return;
        batchScope = btn.dataset.batchScope === "key" ? "key" : "all";
        modalRoot.querySelectorAll("[data-batch-scope]").forEach((b) => b.classList.toggle("on", b === btn));
        renderBatchSummary();
      };
    });
    renderBatchSummary();

    document.getElementById("batch-start").onclick = async () => {
      const startBtn = document.getElementById("batch-start");
      const cancelBtn = document.getElementById("batch-cancel");
      const progressEl = document.getElementById("batch-progress");
      const resultEl = document.getElementById("batch-result");
      crmState.batchSending = true;
      startBtn.disabled = true; cancelBtn.disabled = true;
      const headerBtn = document.getElementById("crm-batch-send-btn");
      if (headerBtn) headerBtn.disabled = true;

      let okCount = 0;
      const failures = [];
      let consecutiveFails = 0;
      let processed = 0;
      let stopped = false;

      const batch = selectedLeads();
      const skippedByServer = [];
      let limitHit = false;
      const warnLeave = (ev) => { ev.preventDefault(); ev.returnValue = ""; };
      window.addEventListener("beforeunload", warnLeave);
      for (const lead of batch) {
        processed += 1;
        progressEl.textContent = `正在发送 ${processed}/${batch.length}：${lead.company}（成功 ${okCount} · 失败 ${failures.length}）`;
        try {
          const lang = lead.language || "de";
          const draftRes = await apiJson("/api/admin/leads-outreach", {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "draft", leadId: lead.id, language: lang, stage: "intro" })
          });
          await apiJson("/api/admin/leads-outreach", {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "send", leadId: lead.id,
              language: (draftRes.draft && draftRes.draft.lang) || lang, stage: "intro",
              fromEmail: BATCH_SEND_FROM, to: lead.email,
              subject: draftRes.draft.subject, body: draftRes.draft.body
            })
          });
          okCount += 1;
          consecutiveFails = 0;
        } catch (e) {
          // 服务端合规拦截不算发送失败：已退订/重复发送跳过；到每日上限立即停
          if (e.code === "daily_limit_reached") { limitHit = true; failures.push({ company: lead.company, error: e.message }); break; }
          if (["unsubscribed", "duplicate_recent", "duplicate_in_progress", "lead_bounced"].includes(e.code)) {
            skippedByServer.push({ company: lead.company, error: e.message });
            if (processed < batch.length) await sleepMs(300);
            continue;
          }
          failures.push({ company: lead.company, error: e.message });
          consecutiveFails += 1;
          if (consecutiveFails >= 3) { stopped = true; break; }
        }
        if (processed < batch.length) await sleepMs(2500);
      }

      window.removeEventListener("beforeunload", warnLeave);
      const unprocessed = batch.length - processed;
      const remainNext = eligibleOf().length - batch.length;
      const skipped = scopedPending().length - eligibleOf().length;
      crmState.batchSending = false;
      progressEl.textContent = limitHit
        ? `已停止：发件邮箱到了每日上限（已处理 ${processed}/${batch.length}），剩下的明天再发`
        : stopped
        ? `已自动停止：连续 3 家发送失败（已处理 ${processed}/${batch.length}）`
        : `发送完成：${processed}/${batch.length}`;
      resultEl.innerHTML =
        `成功 <b>${okCount} 家</b> · 失败 ${failures.length} 家 · 跳过 ${skipped} 家` +
        (unprocessed > 0 ? ` · 未处理 ${unprocessed} 家` : "") +
        (remainNext > 0 ? ` · 剩余待发 ${remainNext} 家留待下批` : "") +
        (skippedByServer.length
          ? `<div style="margin-top:8px;color:#92400e">系统拦下 ${skippedByServer.length} 家（已退订/近期发过）：<br>${skippedByServer.map((f) => `${esc(f.company)}：${esc(f.error)}`).join("<br>")}</div>`
          : "") +
        (failures.length
          ? `<div style="margin-top:8px;color:#b91c1c">${failures.map((f) => `${esc(f.company)}：${esc(f.error)}`).join("<br>")}</div>`
          : "");
      toast(`批量发送完成：成功 ${okCount} 家，失败 ${failures.length} 家`, failures.length > 0);
      cancelBtn.disabled = false;
      cancelBtn.textContent = "关闭并刷新列表";
      cancelBtn.onclick = () => { close(); loadLeads(); };
      startBtn.textContent = "已结束";
    };
  }
