// 获客线索：线索详情弹窗
// （从 crm.js 原样搬出，逻辑未改；文件长度规则见仓库根目录 AGENTS.md）
import { STATUS_LABEL, LIBRARY_LABEL, KEY_PERSON_LABEL, LANG_LABEL, VERDICT_LABEL, CONFIDENCE_LABEL, SIZE_LABEL, CHANNEL_LABEL, SOURCE_LABEL, CUSTOMS_LABEL } from "./constants.js";
import { esc } from "./ui.js";
import { KEY_TH, scoreRules } from "./state.js";
import { openLeadModal } from "./lead-form.js";

  // 线索详情：点公司名/「详情」打开，分栏整理，不把所有数据堆在一起
  export function openLeadDetailModal(lead) {
    const modalRoot = document.getElementById("crm-modal-root");
    const comp = lead.completeness || { percent: 0, missing: [] };
    const st = STATUS_LABEL[lead.status] || { text: lead.status || "待发信" };
    const has = (v) => Boolean(String(v || "").trim());
    const link = (v) => has(v) && /^https?:\/\//i.test(String(v).trim())
      ? `<a href="${esc(String(v).trim())}" target="_blank" rel="noopener" style="color:#2563eb;word-break:break-all">${esc(String(v).trim())}</a>`
      : esc(v);
    const row = (label, value, missing) => `
      <div style="display:flex;gap:10px;padding:5px 0;border-bottom:1px dashed #eef2f7;font-size:13px;line-height:1.6">
        <div style="width:118px;flex:none;color:#6b7280">${label}</div>
        <div style="flex:1;color:#111827;word-break:break-word">${has(value) ? value : `<span style="color:#b45309">${missing || "暂无"}</span>`}</div>
      </div>`;
    const section = (title, rows) => `
      <div style="margin-bottom:14px">
        <div style="font-size:13px;font-weight:700;color:#111827;background:#f1f5f9;border-radius:8px;padding:6px 10px;margin-bottom:4px">${title}</div>
        ${rows}
      </div>`;
    const breakdownRows = (Array.isArray(lead.score_breakdown) ? lead.score_breakdown : [])
      .map((b) => row(`${esc(b.dim)}（${b.pts}/${b.max}）`, esc(b.detail), "暂无")).join("");
    const TRI_LABEL = { yes: "是", no: "否", unknown: "未知（待核实）" };
    const btRows = (Array.isArray(lead.breakthrough_breakdown) ? lead.breakthrough_breakdown : [])
      .map((b) => row(`${esc(b.dim)}（${b.pts}/${b.max}）`, esc(b.detail), "暂无")).join("");
    const customsCount = Number(lead.customs_import_count_12m);
    const customsCountText = lead.customs_status === "found" ? `近12个月进口 ${customsCount} 次`
      : lead.customs_status === "none" ? "已查无记录（0 次）"
      : lead.customs_status === "not_public" ? "该国企业级不公开（记 0）" : "";
    // 联系人与关键负责人同一个人时合并显示，不重复两处
    const normName = (v) => String(v || "").toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5]/g, "");
    const samePerson = Boolean(
      (normName(lead.contact) && normName(lead.contact) === normName(lead.key_person_name)) ||
      (has(lead.contact) && has(lead.key_person_email) && String(lead.email || "").trim().toLowerCase() === String(lead.key_person_email).trim().toLowerCase())
    );
    // 备注只留结论：网址拆到「信息来源」折叠展示，数据不丢
    const noteUrls = String(lead.notes || "").match(/https?:\/\/[^\s；;，,）)]+/g) || [];
    const cleanNotes = String(lead.notes || "")
      .replace(/https?:\/\/[^\s；;，,）)]+/g, "")
      .replace(/(证据|出处|来源|参考)\s*[:：]?\s*(?=[；;。]|$)/g, "")
      .replace(/[；;]\s*[；;]+/g, "；")
      .replace(/\s{2,}/g, " ")
      .replace(/[；;\s]+$/, "")
      .trim();
    const sourceList = [...new Set([
      ...(has(lead.key_person_source) ? [String(lead.key_person_source).trim()] : []),
      ...noteUrls
    ])];
    const sourcesHtml = sourceList.length
      ? `<details><summary style="cursor:pointer;color:#2563eb">信息来源 ${sourceList.length} 条（点开看）</summary><div style="margin-top:4px;display:flex;flex-direction:column;gap:2px">${sourceList.map((s) => link(s)).join("")}</div></details>`
      : "";
    const phoneWa = [...new Set([
      lead.key_person_phone ? "直联: " + lead.key_person_phone : "",
      lead.phone && lead.phone !== lead.key_person_phone ? "Tel: " + lead.phone : "",
      lead.whatsapp ? "WhatsApp: " + lead.whatsapp : ""
    ].filter(has))].join(" · ");

    modalRoot.innerHTML = `
      <div class="crm-modal-bg" id="detail-modal-bg">
        <div class="crm-modal" style="max-width:680px;max-height:88vh;overflow-y:auto">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;margin-bottom:10px">
            <div>
              <h3 style="margin:0;font-size:17px">${esc(lead.company)}</h3>
              <div style="font-size:12px;color:#6b7280;margin-top:3px">
                ${esc(LIBRARY_LABEL[lead.lead_library] || "抓取库")} · ${esc(st.text)}
              </div>
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:8px">
                <span style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:10px;padding:6px 12px;font-size:13px;color:#1e3a8a" title="价值占100%，≥${KEY_TH()}进关键库">价值 <b style="font-size:20px">${lead.quality_score || 0}</b> 分（${esc(lead.quality_grade || "B")}级）</span>
                <span style="background:#fff7ed;border:1px solid #fed7aa;border-radius:10px;padding:6px 12px;font-size:12px;color:#7c2d12;opacity:.75" title="只记录展示，不算分、不进排名">突破记录 ${lead.breakthrough_score ?? "—"}（不计分）</span>
                ${lead.is_double_high ? `<span style="background:#dc2626;color:#fff;border-radius:999px;padding:5px 12px;font-size:13px;font-weight:700">重点攻坚</span>` : ""}
                ${lead.breakthrough_estimated ? `<span style="font-size:12px;color:#b45309">突破记录含估算，待核实</span>` : ""}
              </div>
              <div style="font-size:12px;margin-top:3px">信息完整度 <b>${comp.percent}%</b>${comp.missing && comp.missing.length ? ` · 还缺：<span style="color:#b45309">${esc(comp.missing.join("、"))}</span>` : " · 已齐全"}</div>
            </div>
            <div style="display:flex;gap:6px;flex:none">
              <button type="button" class="crm-btn" id="detail-edit">编辑补录</button>
              <button type="button" class="crm-btn" id="detail-close">关闭</button>
            </div>
          </div>
                    ${section("① 关键负责人", [
            row("法人/董事总经理", esc(lead.legal_representative), "未查"),
            row(samePerson ? "关键负责人/联系人" : "关键负责人", esc(lead.key_person_name || (samePerson ? lead.contact : "")), lead.key_person_status === "not_found" ? "未找到" : "未查"),
            row("职位", esc(lead.key_person_title || (samePerson ? lead.contact_title : "")), "未查"),
            row("直联邮箱", esc(lead.key_person_email || (samePerson ? lead.email : "")), "暂无"),
            row("电话 / WhatsApp", esc(phoneWa), "暂无"),
            row("核查状态", esc(KEY_PERSON_LABEL[lead.key_person_status] || "未查") + (lead.key_person_note ? "：" + esc(lead.key_person_note) : "")),
            row("信息来源", sourcesHtml, "暂无")
          ].join(""))}
${section("② 公司概况", [
            row("国家 / 语言", [lead.country, LANG_LABEL[lead.language] || lead.language].filter(has).map(esc).join(" · "), "未查"),
            row("客户类型", esc(lead.business_type), "未查"),
            row("渠道判定", esc((VERDICT_LABEL[lead.channel_verdict] || "未判定") + (lead.channel_confidence ? "（把握程度：" + (CONFIDENCE_LABEL[lead.channel_confidence] || lead.channel_confidence) + "）" : "") + (lead.channel_verdict === "competitor" ? "——同行不进关键线索库" : ""))),
            row("判定依据", esc(lead.channel_basis), "未查（官网批发/经销表述、多品牌、分销网络、无工厂等证据）"),
            row("产品品类", esc(String(lead.product_tags || "").split(",").map((t) => t.trim()).filter(Boolean).join("、")), "暂无"),
            row("客户规模", esc([SIZE_LABEL[lead.company_size] || "", lead.employee_range ? "员工 " + lead.employee_range : ""].filter(has).join(" · ")), "规模未知"),
            row("规模判断依据", esc(lead.size_basis), "未查"),
            row("官网", has(lead.website) ? link(lead.website) : "", "暂无"),
            row("获客途径", esc(CHANNEL_LABEL[lead.muse_channel] || SOURCE_LABEL[lead.source] || lead.source), "暂无"),
            row("入库时间", esc(String(lead.created_at || "").slice(0, 16)), "暂无")
          ].join(""))}
${section("③ 海关记录", [
            row("核查状态", esc(CUSTOMS_LABEL[lead.customs_status] || "未查")),
            row("进口次数", esc(customsCountText), "未查"),
            row("最近进口", esc(lead.customs_last_import_at), lead.customs_status === "unchecked" || !lead.customs_status ? "未查" : "暂无记录"),
            row("主要来源国", esc(lead.customs_origin_countries), "未查"),
            row("主要供应商", esc(lead.customs_main_suppliers), "未查"),
            row("货量 / 金额", esc(lead.customs_volume), "未查"),
            row("记录明细", esc(lead.customs_detail), "暂无"),
            row("数据来源", esc(lead.customs_source), "暂无")
          ].join(""))}
${section("④ 上下游", [
            row("上游供应商/合作方", esc(lead.upstream_partners), "未查"),
            row("下游客户/分销渠道", esc(lead.downstream_customers), "未查")
          ].join(""))}
${section("⑤ 联系与跟进", [
            ...(samePerson ? [] : [row("联系人", esc([lead.contact, lead.contact_title ? "（" + lead.contact_title + "）" : ""].filter(has).join("")), "暂无")]),
            row("邮箱", esc(lead.email), "缺邮箱"),
            row("负责人", esc(lead.owner), "暂无"),
            row("开发信", esc(`已发 ${lead.email_count || 0} 封` + (lead.last_emailed_at ? " · 最近 " + String(lead.last_emailed_at).slice(0, 16) : ""))),
            row("邮件打开/点击", esc(lead.email_tracking && lead.email_tracking.tracked_sent > 0
              ? (lead.email_tracking.open_count > 0
                  ? `已打开 ${lead.email_tracking.open_count} 次（首次 ${String(lead.email_tracking.first_open_at || "").slice(0, 16)}，最近 ${String(lead.email_tracking.last_open_at || "").slice(0, 16)}）` +
                    (lead.email_tracking.click_count > 0 ? ` · 已点击链接 ${lead.email_tracking.click_count} 次（最近 ${String(lead.email_tracking.last_click_at || "").slice(0, 16)}）` : " · 未点链接") +
                    (lead.email_tracking.machine_open_count > 0 ? ` · 另有疑似自动打开 ${lead.email_tracking.machine_open_count} 次（不计入）` : "")
                  : `直发 ${lead.email_tracking.tracked_sent} 封，暂未检测到真人打开` +
                    (lead.email_tracking.machine_open_count > 0 ? `（有疑似自动打开 ${lead.email_tracking.machine_open_count} 次，可能是安全扫描/隐私预加载）` : ""))
              : "暂无可追踪的直发邮件（Gmail 手动发的追踪不到）")),
            row("下次跟进", esc(lead.next_follow_at), "未排期"),
            row("下一步动作", esc(lead.next_action), "暂无"),
            row("搁置/丢单原因", esc(lead.lost_reason), "无"),
            row("备注", esc(cleanNotes), sourceList.length ? "见上方信息来源" : "暂无")
          ].join(""))}
${section("⑥ 评分拆解（价值 " + (lead.quality_score || 0) + " 分 · 突破记录 " + (lead.breakthrough_score ?? "—") + " 不计分" + (lead.is_double_high ? " · 重点攻坚" : "") + "）", [
            `<div style="font-size:13px;font-weight:700;color:#7c2d12;background:#fff7ed;border:1px solid #fed7aa;border-radius:8px;padding:6px 10px;margin:4px 0">突破记录 ${lead.breakthrough_score ?? "—"}/100（只记录展示，不算分、不进排名）</div>`,
            row("总分判定", esc(`价值 ${lead.quality_score || 0} 分（占100%，≥${KEY_TH()}进关键库）· 突破记录 ${lead.breakthrough_score ?? "—"}（不计分）` + (lead.is_double_high ? ` · 重点攻坚（价值≥${scoreRules.doubleHigh.value}且突破记录≥${scoreRules.doubleHigh.breakthrough}，展示标签）` : "") + (lead.breakthrough_estimated ? " · 突破记录含估算，证据补齐后自动重算" : ""))),
            btRows,
            row("现成痛点", esc(lead.pain_points), "暂无证据（起订量/补单/交期/品类缺口，查到写进编辑补录）"),
            row("是否从中国进口", esc(TRI_LABEL[lead.imports_from_china] || "未知（待核实）")),
            row("是否有自有工厂", esc(lead.has_own_factory === "yes" ? "有（不封顶突破分；外包不明中性基线不扣分，明确纯自产才低分）" : lead.has_own_factory === "no" ? "无（靠外采；经销/分销/进口批发等纯外采供应链维满档 25）" : "未知（待核实）")),
            row("突破依据备注", esc(lead.breakthrough_notes), "暂无"),
            `<div style="font-size:13px;font-weight:700;color:#1e3a8a;background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;padding:6px 10px;margin:10px 0 4px">价值评分 ${lead.quality_score || 0}/100（客户值多少钱 · 静态满分100，无动态分）</div>`,
            breakdownRows || row("评分", "", "暂无")
          ].join(""))}
          <div style="font-size:12px;color:#6b7280;line-height:1.6">标「未查」的是还没核查、「暂无」的是查过或本就为空，点「编辑补录」可以补。未发信价值分 ≥${KEY_TH()} 进关键线索库（突破记录不计分）；已发信未回复自动转「已发信」库、不占关键名额，已回复/高意向/已成交回关键线索库；手动移动与发信状态冲突时以发信状态为准。</div>
        </div>
      </div>
    `;
    const close = () => { modalRoot.innerHTML = ""; };
    document.getElementById("detail-close").onclick = close;
    document.getElementById("detail-edit").onclick = () => openLeadModal(lead);
    document.getElementById("detail-modal-bg").addEventListener("click", (e) => {
      if (e.target.id === "detail-modal-bg") close();
    });
  }
