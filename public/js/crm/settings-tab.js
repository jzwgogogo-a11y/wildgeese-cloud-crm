// 获客线索：发信邮箱与签名设置页签
// （从 crm.js 原样搬出，逻辑未改；文件长度规则见仓库根目录 AGENTS.md）
import { apiJson, esc, crmConfirm, toast } from "./ui.js";
import { LANG_LABEL } from "./constants.js";
import { crmState } from "./state.js";

  export async function renderSettingsTab(container) {
    container.innerHTML = `<div class="crm-card"><p class="sub">正在加载公司发件邮箱设置...</p></div>`;
    try {
      const res = await apiJson("/api/admin/crm-settings");
      const st = res.settings || {};
      container.innerHTML = `
        <div class="crm-card" style="max-width:620px">
          <h3>公司发件邮箱（一次性配置，全员共用）</h3>
          <div style="display:grid;gap:14px" id="sender-accounts">
            ${(res.senderAccounts || []).map((a) => `
            <div style="border:1px solid #e5e7eb;border-radius:8px;padding:12px" data-sender-row="${esc(a.sender_email)}">
              <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px">
                <b style="font-size:13px">${esc(a.sender_email)}</b>
                <span style="font-size:12px;font-weight:600;color:${a.configured ? "#15803d" : "#dc2626"}">${a.configured ? "已配置，可直接发送" : "未配置"}</span>
              </div>
              ${a.configured ? `<div style="font-size:12px;color:#6b7280;margin-top:2px">上次配置：${esc((a.updated_at || "").slice(0, 16))}${a.updated_by ? " · " + esc(a.updated_by) : ""}</div>` : ""}
              <div class="crm-grid-2" style="margin-top:8px">
                <div>
                  <label style="font-size:12px;color:#6b7280;font-weight:600">对应 Gmail 账号</label>
                  <input class="crm-in" data-smtp-user value="${esc(a.smtp_user || "")}" placeholder="xxx@gmail.com" autocomplete="off" />
                </div>
                <div>
                  <label style="font-size:12px;color:#6b7280;font-weight:600">应用专用密码</label>
                  <input class="crm-in" data-smtp-pass type="password" placeholder="${a.configured ? "已配置，留空不改；填新密码则更新" : "填该 Gmail 账号的应用专用密码（16 位）"}" autocomplete="new-password" />
                </div>
              </div>
              <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:8px;flex-wrap:wrap">
                <input class="crm-in" data-test-to style="width:220px" placeholder="测试收件邮箱" value="info@wildgeeseworkwear.com" />
                <button type="button" class="crm-btn" data-test-send ${a.configured ? "" : "disabled"}>发测试邮件</button>
                <button type="button" class="crm-btn primary" data-save-cred>保存此邮箱配置</button>
              </div>
            </div>`).join("")}
          </div>
          <div style="border-top:1px solid #e5e7eb;margin-top:14px;padding-top:12px">
            <h4 style="margin:0 0 4px;font-size:13px">开发信签名（落款）</h4>
            <div style="display:grid;gap:12px">
              <div>
                <label style="font-size:12px;color:#6b7280;font-weight:600">落款署名（发给客户看的英文/品牌名）</label>
                <input class="crm-in" id="set-name" value="${esc(st.sender_name || "Wild Geese Workwear")}" placeholder="例如：WILD GEESE Workwear" />
              </div>
              <div class="crm-grid-2">
                <div>
                  <label style="font-size:12px;color:#6b7280;font-weight:600">WhatsApp</label>
                  <input class="crm-in" id="set-wa" value="${esc(st.whatsapp || "+86 185 5270 9488")}" placeholder="+86 185 5270 9488" />
                </div>
                <div>
                  <label style="font-size:12px;color:#6b7280;font-weight:600">联系电话（可选）</label>
                  <input class="crm-in" id="set-phone" value="${esc(st.phone || "+86 15050511528")}" placeholder="+86 15050511528" />
                </div>
              </div>
              <div style="display:flex;justify-content:flex-end;margin-top:4px">
                <button type="button" class="crm-btn primary" id="set-save-btn">保存签名</button>
              </div>
            </div>
          </div>
        </div>
        <div class="crm-card" style="max-width:620px;margin-top:14px">
          <h3>开发信模板</h3>
          <p style="font-size:13px;color:#4b5563;line-height:1.7;margin:4px 0 10px">系统会按每个客户自动生成开发信，你不用自己写。下面就是模板的长相：想改措辞就直接改文字；带 { } 的地方不用动，发送时会自动换成那个客户的信息。</p>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px">
            ${["① 选场景和语言","② 看模板，{ } 处自动替换","③ 选一个客户预览效果"].map((t) => `<span style="font-size:12px;font-weight:600;background:#fff7ed;border:1px solid #fed7aa;color:#9a3412;border-radius:999px;padding:5px 10px">${t}</span>`).join("")}
          </div>
          <div id="tpl-warn" style="display:none;background:#fef2f2;border:1px solid #fecaca;color:#b91c1c;border-radius:8px;padding:10px 12px;font-size:13px;line-height:1.6;margin-bottom:12px"></div>
          <div style="display:flex;gap:12px;flex-wrap:wrap;align-items:end;margin-bottom:10px">
            <label style="font-size:12px;color:#6b7280;font-weight:600">发送场景<br><select class="crm-in" id="tpl-stage" style="width:auto;margin-top:4px"><option value="intro">首封破冰（第一次联系）</option><option value="followup">跟进（没回复时再联系）</option><option value="sample">样品推进（聊样品时）</option></select></label>
            <label style="font-size:12px;color:#6b7280;font-weight:600">语言<br><select class="crm-in" id="tpl-lang" style="width:auto;margin-top:4px">${Object.entries(LANG_LABEL).map(([k,v]) => `<option value="${k}">${v}</option>`).join("")}</select></label>
            <span id="tpl-state" style="font-size:12px;font-weight:600;color:#15803d;padding-bottom:8px"></span>
          </div>
          <label style="font-size:12px;color:#6b7280;font-weight:600">邮件主题</label>
          <input class="crm-in" id="tpl-subject" style="margin:4px 0 10px" />
          <label style="font-size:12px;color:#6b7280;font-weight:600">邮件正文（直接改文字即可，{ } 里是自动填入的客户信息）</label>
          <textarea class="crm-ta" id="tpl-body" rows="14" style="margin-top:4px;line-height:1.7"></textarea>
          <div style="font-size:12px;color:#6b7280;margin:10px 0 6px">想在信里自动带上客户信息？点下面的标签，就会插入到光标处：</div>
          <div style="display:flex;gap:6px;flex-wrap:wrap" id="tpl-placeholders">
            ${[["{first_name}","联系人名字"],["{short_product}","产品简称（主题用）"],["{opening_line}","称呼+温暖问候（如 Hi Sam — hope...）"],["{observation}","个性化一句（客户公司+产品线）"],["{quote_cta}","结尾报价句（4种说法自动轮换）"],["{company}","客户公司名"],["{products}","客户经营的产品"],["{sender_name}","你的名字（署名）"]].map(([ph,label]) => `<button type="button" class="crm-btn" data-tpl-ph="${ph}" style="font-size:12px;padding:4px 8px">${label} ${ph}</button>`).join("")}
          </div>
          <details style="margin-top:8px">
            <summary style="font-size:12px;color:#6b7280;cursor:pointer">更多可用信息（一般用不到，点开看）</summary>
            <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px">
              ${[["{contact}","联系人姓名"],["{contact_title}","联系人职位"],["{country}","客户国家"],["{customer_type}","客户类型（分销商/品牌商/租赁服务商等）"],["{website}","客户官网域名"],["{signature}","完整落款（名字+官网+WhatsApp）"]].map(([ph,label]) => `<button type="button" class="crm-btn" data-tpl-ph="${ph}" style="font-size:12px;padding:4px 8px">${label} ${ph}</button>`).join("")}
            </div>
          </details>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:14px">
            <select class="crm-in" id="tpl-preview-lead" style="width:auto;max-width:260px"><option value="">选一家真实客户预览…</option></select>
            <button type="button" class="crm-btn" id="tpl-preview-btn">预览效果</button>
            <span style="flex:1"></span>
            <button type="button" class="crm-btn" id="tpl-reset-btn">恢复默认模板</button>
            <button type="button" class="crm-btn primary" id="tpl-save-btn">保存模板</button>
          </div>
          <div id="tpl-preview" style="display:none;margin-top:12px;background:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;padding:12px">
            <div style="font-size:12px;color:#6b7280;margin-bottom:6px" id="tpl-preview-meta"></div>
            <div style="font-weight:600;margin-bottom:8px" id="tpl-preview-subject"></div>
            <div style="white-space:pre-wrap;font-size:13px;line-height:1.7" id="tpl-preview-body"></div>
          </div>
          ${(crmState.templateStats || []).length ? `<div style="margin-top:14px;font-size:12px;color:#4b5563">发送效果（自动统计）：${crmState.templateStats.map((t) => `${esc({intro:"首封",followup:"跟进",sample:"样品"}[t.stage] || t.stage)}已发 ${t.sent} 封，收到回复 ${t.replied_leads} 家（回复率 ${t.replyRate}%）`).join("；")}</div>` : ""}
        </div>
      `;
      const templates = st.templates || {};
      let defaultTemplates = {};
      const tplKey = () => document.getElementById("tpl-stage").value + "_" + document.getElementById("tpl-lang").value;
      // 防呆：正文几乎全是 { } 占位符拼接、没有正常句子时判定为填错
      const tplLooksBroken = (body) => {
        const text = String(body || "");
        const phCount = (text.match(/\{[a-z_]+\}/gi) || []).length;
        const plain = text.replace(/\{[a-z_]+\}/gi, "").replace(/\s+/g, "");
        return phCount >= 4 && plain.length < 60;
      };
      const fillTpl = () => {
        const custom = templates[tplKey()];
        const def = defaultTemplates[tplKey()] || { subject: "", body: "" };
        const shown = custom && (custom.subject || custom.body) ? custom : def;
        document.getElementById("tpl-subject").value = shown.subject || "";
        document.getElementById("tpl-body").value = shown.body || "";
        const stateEl = document.getElementById("tpl-state");
        const isCustom = Boolean(custom && (custom.subject || custom.body));
        stateEl.textContent = isCustom ? "当前：你改过的模板" : "当前：系统默认模板（不用改也能直接发）";
        stateEl.style.color = isCustom ? "#b45309" : "#15803d";
        const warn = document.getElementById("tpl-warn");
        if (isCustom && tplLooksBroken(custom.body)) {
          warn.style.display = "block";
          warn.innerHTML = "⚠️ 检测到当前保存的模板可能填写有误：正文里几乎全是 { } 占位符、没有正常句子，这样发出去客户看到的会是乱码拼接。建议点下方「恢复默认模板」，系统会自动生成完整的信。";
        } else {
          warn.style.display = "none";
          warn.innerHTML = "";
        }
        document.getElementById("tpl-preview").style.display = "none";
      };
      document.getElementById("tpl-stage").addEventListener("change", fillTpl);
      document.getElementById("tpl-lang").addEventListener("change", fillTpl);
      // 默认模板全文由后端返回（与实际发送文案同一份），打开页面直接显示，不用猜
      (async () => {
        try {
          const res = await apiJson("/api/admin/leads-outreach?default_templates=1");
          defaultTemplates = res.defaultTemplates || {};
        } catch {}
        fillTpl();
      })();
      fillTpl();
      // 占位符点选插入（插入到上次聚焦的主题/正文框光标处）
      let tplFocusEl = document.getElementById("tpl-body");
      ["tpl-subject", "tpl-body"].forEach((id) => {
        document.getElementById(id).addEventListener("focus", (e) => { tplFocusEl = e.target; });
      });
      container.querySelectorAll("[data-tpl-ph]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const el = tplFocusEl || document.getElementById("tpl-body");
          const ph = btn.dataset.tplPh;
          const start = el.selectionStart == null ? el.value.length : el.selectionStart;
          const end = el.selectionEnd == null ? el.value.length : el.selectionEnd;
          el.value = el.value.slice(0, start) + ph + el.value.slice(end);
          el.focus();
          el.setSelectionRange(start + ph.length, start + ph.length);
        });
      });
      const saveTemplates = async () => {
        await apiJson("/api/admin/crm-settings", { method: "PUT", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ templates }) });
      };
      document.getElementById("tpl-reset-btn").addEventListener("click", async () => {
        if (!(await crmConfirm("恢复默认模板？当前场景+语言下你改过的模板会被清掉，之后发送用系统默认模板。"))) return;
        delete templates[tplKey()];
        try {
          await saveTemplates();
          fillTpl();
          toast("已恢复默认模板");
        } catch (e) { toast("恢复失败：" + e.message, true); }
      });
      // 真实客户预览：用当前编辑中的模板（未保存也可）对选中的线索生成一封看效果，不发送、不记台账
      (async () => {
        try {
          const res = await apiJson("/api/admin/leads?limit=50");
          const sel = document.getElementById("tpl-preview-lead");
          (res.items || []).forEach((it) => {
            const opt = document.createElement("option");
            opt.value = it.id;
            opt.textContent = `${it.company || ""}（${it.country || ""}）`;
            sel.appendChild(opt);
          });
          if (sel.options.length > 1) sel.selectedIndex = 1;
        } catch {}
      })();
      document.getElementById("tpl-preview-btn").addEventListener("click", async () => {
        const sel = document.getElementById("tpl-preview-lead");
        const leadId = Number(sel.value);
        if (!leadId) { toast("先选一家客户再预览", true); return; }
        const leadName = (sel.options[sel.selectedIndex] || {}).textContent || "这家客户";
        try {
          const res = await apiJson("/api/admin/leads-outreach", {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "draft", leadId,
              language: document.getElementById("tpl-lang").value,
              stage: document.getElementById("tpl-stage").value,
              templateOverride: {
                subject: document.getElementById("tpl-subject").value.trim(),
                body: document.getElementById("tpl-body").value.trim()
              }
            })
          });
          const box = document.getElementById("tpl-preview");
          box.style.display = "block";
          document.getElementById("tpl-preview-meta").textContent = `预览：以 ${leadName} 为例，实际发送给这家客户时就是这样（只是预览，不会真的发送）：`;
          document.getElementById("tpl-preview-subject").textContent = res.draft.subject || "";
          document.getElementById("tpl-preview-body").textContent = res.draft.body || "";
        } catch (e) { toast("预览失败：" + e.message, true); }
      });
      document.getElementById("tpl-save-btn").addEventListener("click", async () => {
        const subject = document.getElementById("tpl-subject").value.trim();
        const tplBody = document.getElementById("tpl-body").value.trim();
        const def = defaultTemplates[tplKey()] || {};
        // 没改动默认模板就不存自定义，发送继续走后端默认（以后文案升级自动跟上）
        if (!subject && !tplBody || (subject === (def.subject || "").trim() && tplBody === (def.body || "").trim())) {
          delete templates[tplKey()];
          try { await saveTemplates(); fillTpl(); toast("当前是系统默认模板，无需保存"); }
          catch (e) { toast("保存失败：" + e.message, true); }
          return;
        }
        if (tplLooksBroken(tplBody)) {
          const ok = await crmConfirm("这个模板看起来不完整：正文里几乎全是 { } 占位符、没有正常句子，发出去客户看到的会是乱码拼接。确定要这样保存吗？（建议取消，改文字或点「恢复默认模板」）");
          if (!ok) return;
        }
        templates[tplKey()] = { subject, body: tplBody };
        try {
          await saveTemplates();
          fillTpl();
          toast("模板已保存，之后发送就用这个模板");
        } catch (e) { toast("保存失败：" + e.message, true); }
      });
      document.getElementById("set-save-btn").addEventListener("click", async () => {
        try {
          await apiJson("/api/admin/crm-settings", {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              sender_name: document.getElementById("set-name").value.trim(),
              whatsapp: document.getElementById("set-wa").value.trim(),
              phone: document.getElementById("set-phone").value.trim()
            })
          });
          toast("开发信签名已保存");
        } catch (e) {
          toast("保存失败：" + e.message, true);
        }
      });
      container.querySelectorAll("[data-sender-row]").forEach((row) => {
        const senderEmail = row.dataset.senderRow;
        row.querySelector("[data-save-cred]").addEventListener("click", async () => {
          const pass = row.querySelector("[data-smtp-pass]").value.trim();
          if (!pass) { toast("先填应用专用密码再保存（已配置的留空表示不改）", true); return; }
          const passClean = pass.replace(/[^a-zA-Z0-9]/g, "");
          if (passClean.length !== 16) { toast(`应用专用密码应为 16 位，你填的去掉空格后是 ${passClean.length} 位，请重新完整复制再保存`, true); return; }
          try {
            await apiJson("/api/admin/crm-settings", {
              method: "PUT", headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ senderCredential: {
                sender_email: senderEmail,
                smtp_user: row.querySelector("[data-smtp-user]").value.trim(),
                password: pass
              } })
            });
            row.querySelector("[data-smtp-pass]").value = "";
            toast(`${senderEmail} 已配置好，员工登录后台即可直接发送`);
            renderSettingsTab(container);
          } catch (e) { toast("保存失败：" + e.message, true); }
        });
        const testBtn = row.querySelector("[data-test-send]");
        if (testBtn) testBtn.addEventListener("click", async () => {
          const to = row.querySelector("[data-test-to]").value.trim();
          if (!to) { toast("先填测试收件邮箱", true); return; }
          testBtn.disabled = true; testBtn.textContent = "发送中…";
          try {
            await apiJson("/api/admin/crm-settings", {
              method: "POST", headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ action: "test_send", sender_email: senderEmail, to })
            });
            toast(`测试邮件已从 ${senderEmail} 发到 ${to}，去收件箱确认一下`);
          } catch (e) { toast("测试发送失败：" + e.message, true); }
          testBtn.disabled = false; testBtn.textContent = "发测试邮件";
        });
      });
    } catch (e) {
      container.innerHTML = `<div class="crm-card"><p class="sub" style="color:#dc2626">加载失败：${esc(e.message)}</p></div>`;
    }
  }
