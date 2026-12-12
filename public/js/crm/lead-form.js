// 获客线索：新增/编辑线索弹窗、导入弹窗
// （从 crm.js 原样搬出，逻辑未改；文件长度规则见仓库根目录 AGENTS.md）
import { crmState, KEY_TH } from "./state.js";
import { esc, toast, apiJson, parseCsvText } from "./ui.js";
import { LANG_LABEL, CHANNEL_LABEL, STATUS_LABEL, SIZE_LABEL, CUSTOMS_LABEL, LIBRARY_LABEL, VERDICT_LABEL, CONFIDENCE_LABEL, KEY_PERSON_LABEL } from "./constants.js";
import { loadLeads } from "./core.js";

  export function openLeadModal(lead) {
    const modalRoot = document.getElementById("crm-modal-root");
    const isEdit = Boolean(lead);
    const d = lead || {
      company: "", contact: "", contact_title: "", email: "", phone: "", whatsapp: "",
      website: "", country: "", language: "en", business_type: "", product_tags: "",
      muse_channel: "manual", owner: crmState.currentUser.name, status: "new", next_follow_at: "", notes: ""
    };

    modalRoot.innerHTML = `
      <div class="crm-modal-bg" id="crm-modal-bg">
        <div class="crm-modal" style="max-width:860px">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px">
            <h3 style="margin:0">${isEdit ? "编辑线索" : "新增线索"}${d.completeness ? ` <span style="font-size:12px;color:#b45309">信息完整度 ${d.completeness.percent}%${d.completeness.missing.length ? " · 缺 " + esc(d.completeness.missing.join("、")) : " · 已齐全"}</span>` : ""}</h3>
            <button type="button" class="crm-btn" id="crm-modal-close">关闭</button>
          </div>
          <div class="crm-grid-2" style="gap:10px">
            <div><label style="font-size:12px;color:#6b7280">公司名称 *</label><input class="crm-in" id="f-company" value="${esc(d.company)}" /></div>
            <div><label style="font-size:12px;color:#6b7280">联系人姓名</label><input class="crm-in" id="f-contact" value="${esc(d.contact)}" /></div>
            <div><label style="font-size:12px;color:#6b7280">联系人职位</label><input class="crm-in" id="f-title" value="${esc(d.contact_title)}" placeholder="Purchasing Manager / Managing Director" /></div>
            <div><label style="font-size:12px;color:#6b7280">邮箱</label><input class="crm-in" id="f-email" value="${esc(d.email)}" /></div>
            <div><label style="font-size:12px;color:#6b7280">电话</label><input class="crm-in" id="f-phone" value="${esc(d.phone)}" placeholder="+49 ..." /></div>
            <div><label style="font-size:12px;color:#6b7280">WhatsApp</label><input class="crm-in" id="f-wa" value="${esc(d.whatsapp)}" placeholder="+49 ..." /></div>
            <div><label style="font-size:12px;color:#6b7280">官网</label><input class="crm-in" id="f-website" value="${esc(d.website)}" /></div>
            <div><label style="font-size:12px;color:#6b7280">国家</label><input class="crm-in" id="f-country" value="${esc(d.country)}" placeholder="Germany / Philippines / Qatar" /></div>
            <div><label style="font-size:12px;color:#6b7280">开发信语言</label>
              <select class="crm-in" id="f-lang">
                ${Object.entries(LANG_LABEL).map(([k, v]) => `<option value="${k}" ${d.language === k ? "selected" : ""}>${v}</option>`).join("")}
              </select>
            </div>
            <div><label style="font-size:12px;color:#6b7280">获客途径</label>
              <select class="crm-in" id="f-channel">
                ${Object.entries(CHANNEL_LABEL).map(([k, v]) => `<option value="${k}" ${(d.muse_channel || "manual") === k ? "selected" : ""}>${v}</option>`).join("")}
              </select>
            </div>
            <div><label style="font-size:12px;color:#6b7280">业务类型</label><input class="crm-in" id="f-btype" value="${esc(d.business_type)}" placeholder="PPE Distributor / Private Label" /></div>
            <div><label style="font-size:12px;color:#6b7280">匹配品类标签（逗号分隔）</label><input class="crm-in" id="f-tags" value="${esc(d.product_tags)}" placeholder="反光服,防水雨衣,OEM贴牌" /></div>
            <div><label style="font-size:12px;color:#6b7280">负责人</label>
              <select class="crm-in" id="f-owner">
                ${crmState.users.map((u) => `<option value="${esc(u.name)}" ${(d.owner || crmState.currentUser.name) === u.name ? "selected" : ""}>${esc(u.name)}</option>`).join("")}
              </select>
            </div>
            <div><label style="font-size:12px;color:#6b7280">客户质量等级</label>
              <select class="crm-in" id="f-grade">
                <option value="" ${!d.quality_manual ? "selected" : ""}>自动评分（当前 ${esc(d.quality_grade || "B")} 级）</option>
                <option value="S" ${d.quality_manual === "S" ? "selected" : ""}>手动设为 S 级核心热客</option>
                <option value="A" ${d.quality_manual === "A" ? "selected" : ""}>手动设为 A 级优质</option>
                <option value="B" ${d.quality_manual === "B" ? "selected" : ""}>手动设为 B 级潜力</option>
                <option value="C" ${d.quality_manual === "C" ? "selected" : ""}>手动设为 C 级低优先</option>
              </select>
            </div>
            <div><label style="font-size:12px;color:#6b7280">跟进状态</label>
              <select class="crm-in" id="f-status">
                ${Object.entries(STATUS_LABEL).map(([k, v]) => `<option value="${k}" ${d.status === k ? "selected" : ""}>${v.text}</option>`).join("")}
              </select>
            </div>
            <div><label style="font-size:12px;color:#6b7280">下次跟进日期</label><input class="crm-in" id="f-follow" type="date" value="${esc(d.next_follow_at)}" /></div>
            <input id="f-amount" type="hidden" value="${esc(d.estimated_amount || "")}" />
            <div><label style="font-size:12px;color:#6b7280">币种</label><select class="crm-in" id="f-currency">${["USD","EUR","GBP","CNY"].map((c) => `<option value="${c}" ${(d.currency || "USD") === c ? "selected" : ""}>${c}</option>`).join("")}</select></div>
            <div><label style="font-size:12px;color:#6b7280">下一步动作</label><input class="crm-in" id="f-next-action" value="${esc(d.next_action || "")}" placeholder="如：发样品 / 等客户确认规格" /></div>
            <div><label style="font-size:12px;color:#6b7280">丢单/搁置原因</label><input class="crm-in" id="f-lost-reason" value="${esc(d.lost_reason || "")}" placeholder="如：价格高 / 已有供应商 / 暂时无需求" /></div>
            <div><label style="font-size:12px;color:#6b7280">客户规模（大=250人+/€5000万+/海关高频，中=50–250，小=&lt;50）</label>
              <select class="crm-in" id="f-size">${Object.entries(SIZE_LABEL).map(([k, v]) => `<option value="${k}" ${(d.company_size || "unknown") === k ? "selected" : ""}>${v}</option>`).join("")}</select></div>
            <div><label style="font-size:12px;color:#6b7280">员工数区间</label><input class="crm-in" id="f-employee-range" value="${esc(d.employee_range || "")}" placeholder="如 250+ / 50-250 / 10-49" /></div>
            <div><label style="font-size:12px;color:#6b7280">规模判断依据</label><input class="crm-in" id="f-size-basis" value="${esc(d.size_basis || "")}" placeholder="如：官网About称员工300人" /></div>
            <div><label style="font-size:12px;color:#6b7280">海关核查状态</label>
              <select class="crm-in" id="f-customs-status">${Object.entries(CUSTOMS_LABEL).map(([k, v]) => `<option value="${k}" ${(d.customs_status || "unchecked") === k ? "selected" : ""}>${v}</option>`).join("")}</select></div>
            <div><label style="font-size:12px;color:#6b7280">海关近12月进口次数（未查留空，查无填0）</label><input class="crm-in" id="f-customs-count" type="number" min="0" step="1" value="${Number(d.customs_import_count_12m) >= 0 ? esc(d.customs_import_count_12m) : ""}" placeholder="如 12" /></div>
            <div><label style="font-size:12px;color:#6b7280">最近进口时间</label><input class="crm-in" id="f-customs-last" value="${esc(d.customs_last_import_at || "")}" placeholder="2026-11 或 2026-11-20" /></div>
            <div><label style="font-size:12px;color:#6b7280">海关数据来源</label><input class="crm-in" id="f-customs-source" value="${esc(d.customs_source || "")}" placeholder="如 ImportYeti / 英国官方进口商名单" /></div>
            <div><label style="font-size:12px;color:#6b7280">所属库${d.lead_library === "sent" ? "（已发信自动归库，不可手动改；回复后回关键库）" : "（已发信后自动转已发信库）"}</label>
              <select class="crm-in" id="f-library" ${d.lead_library === "sent" ? "disabled" : ""}>${Object.entries(LIBRARY_LABEL).filter(([k]) => k !== "sent" || d.lead_library === "sent").map(([k, v]) => `<option value="${k}" ${(d.lead_library || (crmState.tab === "key" ? "key" : "scraped")) === k ? "selected" : ""}>${v}</option>`).join("")}</select></div>
            <div><label style="font-size:12px;color:#6b7280">渠道判定（同行制造商评分封顶、不进关键库）</label>
              <select class="crm-in" id="f-verdict">${Object.entries(VERDICT_LABEL).map(([k, v]) => `<option value="${k}" ${(d.channel_verdict || "unknown") === k ? "selected" : ""}>${v}</option>`).join("")}</select></div>
            <div><label style="font-size:12px;color:#6b7280">判定把握程度</label>
              <select class="crm-in" id="f-verdict-confidence"><option value="" ${!d.channel_confidence ? "selected" : ""}>未填</option>${Object.entries(CONFIDENCE_LABEL).map(([k, v]) => `<option value="${k}" ${d.channel_confidence === k ? "selected" : ""}>${v}</option>`).join("")}</select></div>
            <div><label style="font-size:12px;color:#6b7280">渠道判定依据</label><input class="crm-in" id="f-verdict-basis" value="${esc(d.channel_basis || "")}" placeholder="官网批发/经销表述、多品牌、分销网络、无工厂等证据" /></div>
          </div>
          <div style="margin-top:14px;background:#fff7ed;border:1px solid #fdba74;border-radius:10px;padding:12px">
            <div style="font-size:13px;font-weight:700;color:#7c2d12;margin-bottom:8px">关键线索信息（越具体越好：法人、关键负责人、上下游、海关明细）</div>
            <div class="crm-grid-2" style="gap:10px">
              <div><label style="font-size:12px;color:#6b7280">法人 / 董事总经理（Geschäftsführer 等）</label><input class="crm-in" id="f-legal-rep" value="${esc(d.legal_representative || "")}" placeholder="如 Max Mustermann（Geschäftsführer）" /></div>
              <div><label style="font-size:12px;color:#6b7280">关键负责人姓名（采购/决策）</label><input class="crm-in" id="f-key-name" value="${esc(d.key_person_name || "")}" placeholder="采购经理 / 老板姓名" /></div>
              <div><label style="font-size:12px;color:#6b7280">关键负责人职位</label><input class="crm-in" id="f-key-title" value="${esc(d.key_person_title || "")}" placeholder="Einkaufsleiter / Purchasing Manager" /></div>
              <div><label style="font-size:12px;color:#6b7280">关键负责人核查状态</label>
                <select class="crm-in" id="f-key-status">${Object.entries(KEY_PERSON_LABEL).map(([k, v]) => `<option value="${k}" ${(d.key_person_status || "unchecked") === k ? "selected" : ""}>${v}</option>`).join("")}</select></div>
              <div><label style="font-size:12px;color:#6b7280">关键负责人直联邮箱（公开可得）</label><input class="crm-in" id="f-key-email" value="${esc(d.key_person_email || "")}" /></div>
              <div><label style="font-size:12px;color:#6b7280">关键负责人直联电话</label><input class="crm-in" id="f-key-phone" value="${esc(d.key_person_phone || "")}" /></div>
              <div><label style="font-size:12px;color:#6b7280">关键负责人信息来源链接</label><input class="crm-in" id="f-key-source" value="${esc(d.key_person_source || "")}" placeholder="企业登记/年报/官网团队页/展会名录链接" /></div>
              <div><label style="font-size:12px;color:#6b7280">关键负责人备注（未找到写查过哪些来源/原因）</label><input class="crm-in" id="f-key-note" value="${esc(d.key_person_note || "")}" /></div>
              <div><label style="font-size:12px;color:#6b7280">海关主要来源国</label><input class="crm-in" id="f-customs-origins" value="${esc(d.customs_origin_countries || "")}" placeholder="如 China / Vietnam" /></div>
              <div><label style="font-size:12px;color:#6b7280">海关主要供应商</label><input class="crm-in" id="f-customs-suppliers" value="${esc(d.customs_main_suppliers || "")}" /></div>
              <div><label style="font-size:12px;color:#6b7280">海关货量/金额</label><input class="crm-in" id="f-customs-volume" value="${esc(d.customs_volume || "")}" placeholder="如 近12月 24 柜 / 约 €120万" /></div>
              <div><label style="font-size:12px;color:#6b7280">海关记录明细</label><input class="crm-in" id="f-customs-detail" value="${esc(d.customs_detail || "")}" placeholder="频次、品类、港口等明细；不公开写明原因" /></div>
            </div>
            <div style="margin-top:10px"><label style="font-size:12px;color:#6b7280">上游供应商 / 合作方</label><textarea class="crm-ta" id="f-upstream" rows="2" placeholder="他的供应商、代工厂、上游合作方（查不到注明查过哪些来源）">${esc(d.upstream_partners || "")}</textarea></div>
            <div style="margin-top:10px"><label style="font-size:12px;color:#6b7280">下游客户 / 分销渠道</label><textarea class="crm-ta" id="f-downstream" rows="2" placeholder="他的客户、分销商、零售渠道、终端行业">${esc(d.downstream_customers || "")}</textarea></div>
            <div style="margin-top:12px;font-size:13px;font-weight:700;color:#7c2d12">突破记录信息（只记录不算分，改完保存自动重算突破记录${d.breakthrough_score != null ? "，当前 " + d.breakthrough_score + " 分" : ""}）</div>
            <div class="crm-grid-2" style="gap:10px;margin-top:8px">
              <div><label style="font-size:12px;color:#6b7280">是否有自有工厂（有工厂不封顶；外包不明不扣分，纯自产才低分）</label>
                <select class="crm-in" id="f-own-factory"><option value="unknown" ${(d.has_own_factory || "unknown") === "unknown" ? "selected" : ""}>未知（待核实）</option><option value="yes" ${d.has_own_factory === "yes" ? "selected" : ""}>有自有工厂</option><option value="no" ${d.has_own_factory === "no" ? "selected" : ""}>无自有工厂（靠外采）</option></select></div>
              <div><label style="font-size:12px;color:#6b7280">是否从中国进口 / 有中国供应商</label>
                <select class="crm-in" id="f-imports-china"><option value="unknown" ${(d.imports_from_china || "unknown") === "unknown" ? "selected" : ""}>未知（待核实）</option><option value="yes" ${d.imports_from_china === "yes" ? "selected" : ""}>是（接受中国供应链）</option><option value="no" ${d.imports_from_china === "no" ? "selected" : ""}>否（只买本地/欧洲货）</option></select></div>
            </div>
            <div style="margin-top:10px"><label style="font-size:12px;color:#6b7280">现成痛点（起订量卡住/小批量补单难/交期问题/品类缺口，有证据才写；核查过没有就填「未发现」）</label><textarea class="crm-ta" id="f-pain-points" rows="2" placeholder="如：现供应商 MOQ 500 件，小批量补单困难；卖反光服但缺阻燃服品类">${esc(d.pain_points || "")}</textarea></div>
            <div style="margin-top:10px"><label style="font-size:12px;color:#6b7280">突破依据备注（体量/痛点/进口/工厂的证据来源）</label><textarea class="crm-ta" id="f-breakthrough-notes" rows="2" placeholder="如：海关来源国含 China；官网称无工厂、全部外采贴牌">${esc(d.breakthrough_notes || "")}</textarea></div>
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
        contact_title: document.getElementById("f-title").value.trim(),
        email: document.getElementById("f-email").value.trim(),
        phone: document.getElementById("f-phone").value.trim(),
        whatsapp: document.getElementById("f-wa").value.trim(),
        website: document.getElementById("f-website").value.trim(),
        country: document.getElementById("f-country").value.trim(),
        language: document.getElementById("f-lang").value,
        muse_channel: document.getElementById("f-channel").value,
        business_type: document.getElementById("f-btype").value.trim(),
        product_tags: document.getElementById("f-tags").value.trim(),
        owner: document.getElementById("f-owner").value,
        quality_grade: document.getElementById("f-grade").value,
        status: document.getElementById("f-status").value,
        next_follow_at: document.getElementById("f-follow").value,
        notes: document.getElementById("f-notes").value.trim(),
        estimated_amount: Number(document.getElementById("f-amount").value) || 0,
        currency: document.getElementById("f-currency").value,
        next_action: document.getElementById("f-next-action").value.trim(),
        lost_reason: document.getElementById("f-lost-reason").value.trim(),
        company_size: document.getElementById("f-size").value,
        employee_range: document.getElementById("f-employee-range").value.trim(),
        size_basis: document.getElementById("f-size-basis").value.trim(),
        customs_status: document.getElementById("f-customs-status").value,
        customs_import_count_12m: document.getElementById("f-customs-count").value === "" ? -1 : Number(document.getElementById("f-customs-count").value),
        customs_last_import_at: document.getElementById("f-customs-last").value.trim(),
        customs_source: document.getElementById("f-customs-source").value.trim(),
        lead_library: document.getElementById("f-library").value,
        channel_verdict: document.getElementById("f-verdict").value,
        channel_confidence: document.getElementById("f-verdict-confidence").value,
        channel_basis: document.getElementById("f-verdict-basis").value.trim(),
        legal_representative: document.getElementById("f-legal-rep").value.trim(),
        key_person_name: document.getElementById("f-key-name").value.trim(),
        key_person_title: document.getElementById("f-key-title").value.trim(),
        key_person_status: document.getElementById("f-key-status").value,
        key_person_email: document.getElementById("f-key-email").value.trim(),
        key_person_phone: document.getElementById("f-key-phone").value.trim(),
        key_person_source: document.getElementById("f-key-source").value.trim(),
        key_person_note: document.getElementById("f-key-note").value.trim(),
        customs_origin_countries: document.getElementById("f-customs-origins").value.trim(),
        customs_main_suppliers: document.getElementById("f-customs-suppliers").value.trim(),
        customs_volume: document.getElementById("f-customs-volume").value.trim(),
        customs_detail: document.getElementById("f-customs-detail").value.trim(),
        upstream_partners: document.getElementById("f-upstream").value.trim(),
        downstream_customers: document.getElementById("f-downstream").value.trim(),
        has_own_factory: document.getElementById("f-own-factory").value,
        imports_from_china: document.getElementById("f-imports-china").value,
        pain_points: document.getElementById("f-pain-points").value.trim(),
        breakthrough_notes: document.getElementById("f-breakthrough-notes").value.trim()
      };
      if (!payload.company) return toast("请填写公司名称", true);
      try {
        const saveRes = await apiJson("/api/admin/leads", {
          method: isEdit ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        });
        if (!isEdit && !saveRes.inserted) {
          return toast(saveRes.filteredCompetitor ? "未保存：判定为同行制造商，不入库" : saveRes.filteredBelowKey ? `未保存：价值分未达 ${KEY_TH()} 分，只入关键库规则下直接丢弃（已回复/高意向/询盘客户除外）` : "未保存：与已有线索重复", true);
        }
        toast(isEdit ? "线索已更新" : "线索已新增到关键线索库");
        close();
        loadLeads();
      } catch (e) {
        toast("保存失败：" + e.message, true);
      }
    };
  }

  export function openImportModal() {
    const modalRoot = document.getElementById("crm-modal-root");
    modalRoot.innerHTML = `
      <div class="crm-modal-bg">
        <div class="crm-modal" style="max-width:680px">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
            <h3 style="margin:0">批量导入线索（支持 Muse JSON 或 CSV）</h3>
            <button type="button" class="crm-btn" id="imp-close">关闭</button>
          </div>
          <p style="font-size:12px;color:#6b7280;margin:0 0 10px">直接粘贴 Muse 输出的 JSON 数组，或上传/粘贴 CSV 表格，系统自动按邮箱/主域名去重、自动评分并识别开发信语言。只入关键线索库：价值分 &lt;${KEY_TH()} 直接丢弃不保留（已回复/高意向/询盘客户除外；突破记录不计分）。深挖补全文件请勾选下面「深挖补全更新」：按邮箱/公司名匹配已有线索只补字段，不新建、不改发信状态，匹配不到的只报数不入库。</p>
          <label style="display:flex;align-items:center;gap:6px;font-size:12px;color:#374151;margin:0 0 10px;cursor:pointer"><input type="checkbox" id="imp-update" /> 深挖补全更新（只更新已有线索，不新建）</label>
          <input type="file" id="imp-file" accept=".json,.csv,.txt" style="margin-bottom:10px;font-size:12px" />
          <textarea class="crm-ta" id="imp-text" rows="10" placeholder='[{"company":"Example GmbH","contact":"Max Weber","contact_title":"Purchasing Manager","email":"m.weber@example.de","country":"Germany","muse_channel":"google"}]'></textarea>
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
      let wrapperUpdate = false;
      try {
        if (raw.startsWith("[") || raw.startsWith("{")) {
          const parsed = JSON.parse(raw);
          items = Array.isArray(parsed) ? parsed : (Array.isArray(parsed.items) ? parsed.items : [parsed]);
          wrapperUpdate = !Array.isArray(parsed) && (parsed.update === true || parsed.mode === "update");
        } else {
          items = parseCsvText(raw);
        }
      } catch (e) {
        return toast("解析失败，请检查 JSON / CSV 格式：" + e.message, true);
      }
      if (!items.length) return toast("未解析到有效线索", true);
      try {
        const updateMode = wrapperUpdate || document.getElementById("imp-update").checked;
        const res = await apiJson("/api/admin/leads", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ source: "muse", items, ...(updateMode ? { update: true } : {}) })
        });
        toast(`导入完成：入关键库 ${res.inserted} 条（均分 ${res.avgScore || 0}），深挖更新 ${res.updated || 0} 条${res.updateNotFound ? `（未匹配到 ${res.updateNotFound} 条，未新建）` : ""}，价值分<80 丢弃 ${res.filteredBelowKey || 0} 条，同行剔除 ${res.filteredCompetitor || 0} 条，跳过重复 ${res.skipped} 条`);
        close();
        loadLeads();
      } catch (e) {
        toast("导入失败：" + e.message, true);
      }
    };
  }
