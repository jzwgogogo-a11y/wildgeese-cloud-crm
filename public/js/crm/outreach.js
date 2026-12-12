// 获客线索：单个线索的开发信弹窗
// （从 crm.js 原样搬出，逻辑未改；文件长度规则见仓库根目录 AGENTS.md）
import { crmState } from "./state.js";
import { apiJson, toast, esc, crmConfirm } from "./ui.js";
import { LANG_LABEL } from "./constants.js";
import { loadLeads } from "./core.js";

  export async function openOutreachModal(lead) {
    crmState.activeLead = lead;
    crmState.draftLang = lead.language || "en";
    crmState.draftStage = (lead.email_count || 0) > 0 ? "followup" : "intro";
    const modalRoot = document.getElementById("crm-modal-root");
    modalRoot.innerHTML = `<div class="crm-modal-bg"><div class="crm-modal"><p>正在生成多语言开发信...</p></div></div>`;

    const fetchDraft = async (lang, stage) => {
      const targetLang = lang || crmState.draftLang;
      const targetStage = stage || crmState.draftStage;
      const [draftRes, histRes, settingsRes] = await Promise.all([
        apiJson("/api/admin/leads-outreach", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "draft", leadId: lead.id, language: targetLang, stage: targetStage })
        }),
        apiJson(`/api/admin/leads-outreach?leadId=${lead.id}`),
        apiJson("/api/admin/crm-settings").catch(() => ({}))
      ]);
      draftRes.draft.doNotContact = Boolean(draftRes.doNotContact);
      crmState.draftLang = draftRes.draft.lang;
      crmState.draftStage = draftRes.draft.stage || targetStage;
      renderOutreachModal(lead, draftRes.draft, histRes.logs || [], histRes.fromEmail || "sales@mail.wildgeeseworkwear.com", fetchDraft, settingsRes.senderAccounts || []);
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
    sample: "样品推进"
  };

  function renderOutreachModal(lead, draft, logs, fromEmail, onSwitchDraft, senderAccounts) {
    const modalRoot = document.getElementById("crm-modal-root");
    const stageBtns = Object.entries(STAGE_LABEL)
      .map(([code, label]) => `<button type="button" class="crm-lang-btn ${(draft.stage || "intro") === code ? "on" : ""}" data-switch-stage="${code}">${label}</button>`)
      .join("");
    const langBtns = Object.entries(LANG_LABEL)
      .map(([code, label]) => `<button type="button" class="crm-lang-btn ${draft.lang === code ? "on" : ""}" data-switch-lang="${code}">${label}</button>`)
      .join("");
    const nextDaysHint = (lead.email_count || 0) === 0 ? 3 : (lead.email_count || 0) === 1 ? 7 : 14;

    const logsHtml = logs.length
      ? `<div style="margin-top:14px;border-top:1px solid #f3f4f6;padding-top:10px">
          <div style="font-size:12px;font-weight:600;color:#6b7280;margin-bottom:6px">历史发信记录（${logs.length}）</div>
          ${logs.map((l) => {
            const trackText = !l.tracked ? "手动发送 · 无追踪"
              : l.click_count > 0 ? `已点击链接 ${l.click_count} 次（最近 ${esc(String(l.last_click_at || "").slice(0, 16))}）`
              : l.open_count > 0 ? `已打开 ${l.open_count} 次（首次 ${esc(String(l.first_open_at || "").slice(0, 16))}）`
              : l.machine_open_count > 0 ? `疑似自动打开 ${l.machine_open_count} 次（安全扫描/隐私预加载，不算真人打开）`
              : "未检测到打开";
            const trackCls = l.click_count > 0 ? "#15803d" : l.open_count > 0 ? "#1d4ed8" : "#9ca3af";
            return `<div style="font-size:12px;color:#4b5563;margin-bottom:4px">[${esc(l.created_at)}] (${esc((l.language || "").toUpperCase())}) ${esc(l.status)} · ${esc(l.subject)} · <span style="color:${trackCls};font-weight:600">${trackText}</span></div>`;
          }).join("")}
          <div style="font-size:11px;color:#9ca3af;margin-top:6px;line-height:1.6">打开/点击追踪只对后台「直接发送」的邮件生效，Gmail 手动发的追踪不到。打开靠图片加载判断：对方屏蔽图片看不到，Apple 邮件隐私可能预加载造成疑似打开（已单独标注、不加分）。「已打开」是参考信号，没显示打开不等于没看。</div>
        </div>`
      : "";

    modalRoot.innerHTML = `
      <div class="crm-modal-bg">
        <div class="crm-modal">
          <div style="display:flex;justify-content:space-between;align-items:center">
            <div>
              <h3 style="margin:0">多语言开发信 · ${esc(lead.company)}</h3>
              <div style="font-size:12px;color:#6b7280;margin-top:2px">发送后系统将自动安排 <b>${nextDaysHint} 天后</b>跟进</div>
            </div>
            <button type="button" class="crm-btn" id="out-close">关闭</button>
          </div>

          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:10px 0 2px">
            <span style="font-size:12px;color:#6b7280">发件邮箱：</span>
            <select class="crm-in" id="out-from" style="width:auto">
              ${(senderAccounts && senderAccounts.length ? senderAccounts : [{ sender_email: fromEmail, configured: false }]).map((a) => `<option value="${esc(a.sender_email)}" ${a.sender_email === ((senderAccounts || []).find((x) => x.configured && x.sender_email === "sales@mail.wildgeeseworkwear.com") ? "sales@mail.wildgeeseworkwear.com" : ((senderAccounts || []).find((x) => x.configured) || {}).sender_email || fromEmail) ? "selected" : ""}>${esc(a.sender_email)}${a.configured ? "" : "（未在后台配置密码）"}</option>`).join("")}
            </select>
            <span style="font-size:12px;color:#6b7280">选已配置的即可点「直接发送」，不用打开 Gmail；直发的邮件带打开/点击追踪</span>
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

          ${draft.doNotContact ? `<div style="margin-top:12px;padding:8px 12px;border-radius:8px;background:#fee2e2;color:#b91c1c;font-size:13px">这家已退订（点过邮件里的退订链接），系统不会再直接发送；也请不要用本机邮箱再给他发开发信。</div>` : ""}
          <div style="margin-top:6px;font-size:12px;color:#6b7280;text-align:right">直接发送的信末尾会自动加一行退订链接（按信件语言），并带一键退订邮件头。</div>
          <div style="margin-top:14px;display:flex;justify-content:flex-end;align-items:center;flex-wrap:wrap;gap:8px">
            <button type="button" class="crm-btn" id="out-copy">复制主题与正文</button>
            <button type="button" class="crm-btn" id="out-mailto">用本机邮箱打开</button>
            <button type="button" class="crm-btn" id="out-mark-replied">客户已回复</button>
            <button type="button" class="crm-btn" id="out-mark-bounced">退信</button>
            <button type="button" class="crm-btn" id="out-mark-sent">已用其他方式发完 · 记入台账</button>
            <button type="button" class="crm-btn primary" id="out-send-direct">直接发送</button>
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

    const markStatus = async (status, msg) => {
      try {
        await apiJson("/api/admin/leads", { method: "PUT", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: lead.id, status, next_follow_at: "" }) });
        toast(msg); close(); loadLeads();
      } catch (e) { toast("操作失败：" + e.message, true); }
    };
    document.getElementById("out-mark-replied").onclick = () => markStatus("replied", "已标记为已回复，后续跟进节奏已停止");
    document.getElementById("out-mark-bounced").onclick = () => { if (confirm("确认标记为退信无效？")) markStatus("bounced", "已标记为退信无效"); };
    document.getElementById("out-send-direct").onclick = async () => {
      const btn = document.getElementById("out-send-direct");
      const fromSel = document.getElementById("out-from");
      const fromEmailSel = fromSel ? fromSel.value : fromEmail;
      const acct = (senderAccounts || []).find((a) => a.sender_email === fromEmailSel);
      if (!acct || !acct.configured) {
        toast(`发件邮箱 ${fromEmailSel} 还没在后台配置密码，先到「发信邮箱与签名」页一次性填好，或改用「用本机邮箱打开」`, true);
        return;
      }
      const to = document.getElementById("out-to").value.trim();
      if (!(await crmConfirm(`确认用 ${fromEmailSel} 直接发送给 ${to}？`))) return;
      btn.disabled = true; btn.textContent = "发送中…";
      const sendOnce = (confirmDuplicate) => apiJson("/api/admin/leads-outreach", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "send",
          leadId: lead.id,
          language: draft.lang, stage: draft.stage || "intro",
          fromEmail: fromEmailSel,
          to,
          subject: document.getElementById("out-subj").value.trim(),
          body: document.getElementById("out-body").value.trim(),
          ...(confirmDuplicate ? { confirmDuplicate: true } : {})
        })
      });
      try {
        let res;
        try {
          res = await sendOnce(false);
        } catch (e) {
          if (e.code !== "duplicate_recent") throw e;
          if (!(await crmConfirm(`${e.message}。确定还要再发一次吗？`))) {
            btn.disabled = false; btn.textContent = "直接发送";
            return;
          }
          res = await sendOnce(true);
        }
        toast(`已从 ${res.from} 发出，${res.followDays || nextDaysHint} 天后（${res.nextFollow}）提醒跟进`);
        close();
        loadLeads();
      } catch (e) {
        toast("发送失败：" + e.message, true);
        btn.disabled = false; btn.textContent = "直接发送";
      }
    };
    document.getElementById("out-mark-sent").onclick = async () => {
      try {
        const res = await apiJson("/api/admin/leads-outreach", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "log_manual",
            leadId: lead.id,
            language: draft.lang, stage: draft.stage || "intro",
            to: document.getElementById("out-to").value.trim(),
            subject: document.getElementById("out-subj").value.trim(),
            body: document.getElementById("out-body").value.trim()
          })
        });
        toast(res.warning || `已记入发信台账，${res.followDays || nextDaysHint} 天后（${res.nextFollow}）提醒跟进`, Boolean(res.warning));
        close();
        loadLeads();
      } catch (e) {
        toast("记录失败：" + e.message, true);
      }
    };
  }
