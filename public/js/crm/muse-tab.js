// 获客线索：Muse 搜客页签
// （从 crm.js 原样搬出，逻辑未改；文件长度规则见仓库根目录 AGENTS.md）
import { saveMuseConfig, getMuseTargets, getMuseTargetCount, getMuseMinScore, getMuseProductKeywords, getMuseIndustry, getMuseIndustries, getMuseCustomerTypes, crmState, KEY_TH, scoreRules } from "./state.js";
import { apiJson, esc } from "./ui.js";
import { renderCrm } from "./core.js";
import { CHANNEL_LABEL, MARKET_PRESETS, PRODUCT_KEYWORD_PRESETS, INDUSTRY_PRESETS, CUSTOMER_TYPE_OPTIONS, DEFAULT_PRODUCT_KEYWORDS } from "./constants.js";

  export function renderMuseTab(container) {
    saveMuseConfig();
    const targets = getMuseTargets();
    const target = targets.join(", ");
    const count = getMuseTargetCount();
    const minScore = getMuseMinScore();
    const productKeywords = getMuseProductKeywords();
    const keywordList = productKeywords.split(/[,，]/).map((k) => k.trim().toLowerCase()).filter(Boolean);
    const industry = getMuseIndustry();
    const industries = getMuseIndustries();
    const industryLabel = industry ? `不限行业（重点：${industries.join("、")}）` : "不限行业";
    const customerTypes = getMuseCustomerTypes();
    const userName = crmState.currentUser.name || "蒋子文";
    // 发件邮箱选项只用公司发件邮箱（info@ 默认 / sales@mail），不再有个人发件配置
    if (crmState.museSenders === null && !crmState.museSendersLoading) {
      crmState.museSendersLoading = true;
      apiJson("/api/admin/crm-settings")
        .then((res) => { crmState.museSenders = Array.isArray(res.senders) ? res.senders : []; })
        .catch(() => { crmState.museSenders = []; })
        .finally(() => {
          crmState.museSendersLoading = false;
          if (crmState.tab === "muse") renderCrm();
        });
    }
    const senders = Array.isArray(crmState.museSenders) ? crmState.museSenders : [];
    // 默认发件邮箱为 sales@mail.wildgeeseworkwear.com，可切换 info@。
    const selectedSender = senders.find((x) => x.user_id === crmState.museSenderUserId)
      || senders.find((x) => x.sender_email === "sales@mail.wildgeeseworkwear.com")
      || senders.find((x) => x.user_id === crmState.currentUser.id)
      || senders[0] || null;

    const chEntries = Object.entries(crmState.channelStats || {}).filter(([k]) => k !== "migration").sort((a, b) => b[1] - a[1]);
    const chTotal = chEntries.reduce((acc, [, v]) => acc + v, 0) || 1;
    const effRows = (crmState.channelEffectiveness || []).filter((m) => m.channel !== "migration");
    const effHtml = effRows.length ? `<table style="margin-bottom:12px"><thead><tr><th>途径</th><th>入库</th><th>已发信</th><th>已回复</th><th>回复率</th><th>高意向</th><th>成交</th></tr></thead><tbody>${effRows.map((m) => `<tr><td>${esc(CHANNEL_LABEL[m.channel] || m.channel)}</td><td>${m.total}</td><td>${m.emailed}</td><td>${m.replied}</td><td><b>${m.replyRate}%</b></td><td>${m.qualified} (${m.qualifiedRate}%)</td><td>${m.won} (${m.wonRate}%)</td></tr>`).join("")}</tbody></table><div style="font-size:11px;color:#6b7280;margin-bottom:10px">历史转化供下次搜客配比参考：回复率高的途径可加大占比。</div>` : "";
    const chBarsHtml = effHtml + (chEntries.length
      ? chEntries.map(([k, v]) => {
          const pct = Math.round((v / chTotal) * 100);
          return `<div style="margin-bottom:10px">
            <div style="display:flex;justify-content:space-between;font-size:12px;color:#334155">
              <span>${esc(CHANNEL_LABEL[k] || k)}</span>
              <b>${v} 家 (${pct}%)</b>
            </div>
            <div class="crm-bar-meter"><i style="width:${pct}%"></i></div>
          </div>`;
        }).join("")
      : `<div style="padding:20px 0;text-align:center;color:#9ca3af;font-size:12px">入库后自动统计各获客途径占比。</div>`);

    container.innerHTML = `
      <div class="crm-card" style="margin-bottom:14px">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;margin-bottom:12px">
          <div>
            <h3>自动搜客</h3>
          </div>
        </div>

        <div class="crm-cfg-row">
          <div class="crm-cfg-group crm-cfg-span-4">
            <span class="crm-cfg-label">1. 目标市场 / 国家（可多选）</span>
            <input class="crm-in" id="muse-target-in" value="${esc(target)}" placeholder="可多选，多个市场用逗号分隔，如：Germany, USA & Canada" />
            <div style="display:flex;gap:4px;flex-wrap:wrap">
              ${MARKET_PRESETS.map((m) => `<button type="button" class="crm-qchip ${targets.includes(m) ? "on" : ""}" style="padding:2px 8px;font-size:11px" data-market-preset="${esc(m)}">${esc(m)}</button>`).join("")}
            </div>
          </div>

          <div class="crm-cfg-group crm-cfg-span-4">
            <span class="crm-cfg-label">2. 净新增数量上限（宁缺毋滥，不凑数）</span>
            <div class="crm-seg">
              ${[20, 50, 100].map((n) => `<button type="button" class="${crmState.museCountPreset === n ? "on" : ""}" data-count-preset="${n}">${n} 家</button>`).join("")}
              <button type="button" class="${crmState.museCountPreset === "custom" ? "on" : ""}" data-count-preset="custom">自定义</button>
              ${crmState.museCountPreset === "custom" ? `<input type="number" min="5" max="300" id="muse-custom-count" value="${esc(crmState.museCustomCount)}" style="width:72px;height:30px;padding:0 8px;border:1px solid #cbd5e1;border-radius:8px;font-size:12px" />` : ""}
            </div>
          </div>

          <div class="crm-cfg-group crm-cfg-span-4">
            <span class="crm-cfg-label">3. 最低价值分门槛（满分 100，关键线 ${KEY_TH()}，不能低于关键线）</span>
            <div class="crm-seg">
              <button type="button" class="${crmState.museMinScorePreset === KEY_TH() ? "on" : ""}" data-score-preset="${KEY_TH()}">≥ ${KEY_TH()} 分 (关键线)</button>
              <button type="button" class="${crmState.museMinScorePreset === scoreRules.grades.S ? "on" : ""}" data-score-preset="${scoreRules.grades.S}">≥ ${scoreRules.grades.S} 分 (S级)</button>
              <button type="button" class="${crmState.museMinScorePreset === "custom" ? "on" : ""}" data-score-preset="custom">自定义</button>
              ${crmState.museMinScorePreset === "custom" ? `<input type="number" min="${KEY_TH()}" max="95" id="muse-custom-score" value="${esc(crmState.museCustomMinScore)}" style="width:68px;height:30px;padding:0 8px;border:1px solid #cbd5e1;border-radius:8px;font-size:12px" />` : ""}
            </div>
          </div>
        </div>

        <div class="crm-cfg-row" style="margin-top:10px">
          <div class="crm-cfg-group crm-cfg-span-12">
            <span class="crm-cfg-label">4. 产品关键词（多个词用逗号分隔）</span>
            <input class="crm-in" id="muse-keywords-in" value="${esc(productKeywords)}" placeholder="例如：hi-vis vest, hi-vis jacket" />
            <div style="display:flex;gap:4px;flex-wrap:wrap">
              ${PRODUCT_KEYWORD_PRESETS.map((k) => `<button type="button" class="crm-qchip ${keywordList.includes(k.value.toLowerCase()) ? "on" : ""}" style="padding:2px 8px;font-size:11px" data-keyword-preset="${esc(k.value)}">${esc(k.value)} / ${esc(k.label)}</button>`).join("")}
            </div>
          </div>

          </div>

        <div class="crm-cfg-row" style="margin-top:10px">
          <div class="crm-cfg-group crm-cfg-span-4">
            <span class="crm-cfg-label">5. 行业（不限，可选重点）</span>
            <input class="crm-in" id="muse-industry-in" value="${esc(industry || "不限行业")}" placeholder="不限行业；想重点找某几个行业可点下面标签（可多选）" />
            <div style="display:flex;gap:4px;flex-wrap:wrap">
              <button type="button" class="crm-qchip ${industries.length ? "" : "on"}" style="padding:2px 8px;font-size:11px" data-industry-all="1">不限行业</button>
              ${INDUSTRY_PRESETS.map((m) => `<button type="button" class="crm-qchip ${industries.includes(m) ? "on" : ""}" style="padding:2px 8px;font-size:11px" data-industry-preset="${esc(m)}">${esc(m)}</button>`).join("")}
            </div>
          </div>

          <div class="crm-cfg-group crm-cfg-span-4">
            <span class="crm-cfg-label">6. 客户类型（可多选）</span>
            <div style="display:flex;gap:4px;flex-wrap:wrap">
              <button type="button" class="crm-qchip ${customerTypes.length === CUSTOMER_TYPE_OPTIONS.length ? "on" : ""}" style="padding:2px 8px;font-size:11px" data-customer-type-all="1">全部</button>
              ${CUSTOMER_TYPE_OPTIONS.map((t) => `<button type="button" class="crm-qchip ${customerTypes.includes(t) ? "on" : ""}" style="padding:2px 8px;font-size:11px" data-customer-type="${esc(t)}">${esc(t)}</button>`).join("")}
            </div>
          </div>

          <div class="crm-cfg-group crm-cfg-span-4">
            <span class="crm-cfg-label">7. 发件邮箱（首封开发信从这个邮箱发）</span>
            <div style="display:flex;gap:4px;flex-wrap:wrap">
              ${senders.length
                ? senders.map((x) => `<button type="button" class="crm-qchip ${selectedSender && selectedSender.user_id === x.user_id ? "on" : ""}" style="padding:2px 8px;font-size:11px" data-sender-user="${esc(x.user_id)}">${esc(x.sender_email)}${x.is_default ? "（默认）" : ""}</button>`).join("")
                : `<span style="font-size:12px;color:#6b7280">${crmState.museSenders === null ? "正在加载已配置的发件邮箱..." : "未加载到发件邮箱，将使用公司默认邮箱 sales@mail.wildgeeseworkwear.com"}</span>`}
            </div>
          </div>
        </div>

        <div class="crm-flow-wrap">
          <div class="crm-flow-node highlight ${crmState.flowOpen[1] ? "open" : ""}" data-flow-step="1" title="点击展开/收起说明">
            <div class="crm-flow-step"><span>STEP 01</span><span>任务启动</span></div>
            <div class="crm-flow-title">锁定目标与双门槛</div>
            <div class="crm-flow-hint">${crmState.flowOpen[1] ? "点击收起 ▾" : "点击查看 ▸"}</div>
            <div class="crm-flow-desc">市场：<b>${esc(target)}</b> · 行业：<b>${esc(industryLabel)}</b><br/>产品词：<b>${esc(productKeywords)}</b><br/>客户类型：<b>${esc(customerTypes.join(" / "))}</b><br/>归属：<b>${esc(userName)}</b><br/>最多净新增 <b>${count} 家</b>（上限不是配额，宁缺毋滥、不凑数；达不到如实汇报缺口）且单条价值 <b>≥ ${minScore} 分</b></div>
            <div class="crm-flow-badges"><span class="crm-flow-badge">宁缺毋滥</span></div>
            <div class="crm-flow-arrow">→</div>
          </div>

          <div class="crm-flow-node ${crmState.flowOpen[2] ? "open" : ""}" data-flow-step="2" title="点击展开/收起说明">
            <div class="crm-flow-step"><span>STEP 02</span><span>多源融合</span></div>
            <div class="crm-flow-title">4 大途径并行掘金 + 海关必查</div>
            <div class="crm-flow-hint">${crmState.flowOpen[2] ? "点击收起 ▾" : "点击查看 ▸"}</div>
            <div class="crm-flow-desc">自动按权重配比轮询挖掘，任一途径不足自动补位，排除同行工厂与黄页。每家候选客户必须查海关/进口记录和客户规模（大/中/小），查不到记 0 并注明已查无记录还是该国不公开，不许跳过、不许编造。</div>
            <div class="crm-flow-badges">
              <span class="crm-flow-badge">Google</span>
              <span class="crm-flow-badge">展会 25%</span>
              <span class="crm-flow-badge">Maps 15%</span>
              <span class="crm-flow-badge">招标 15%</span>
              <span class="crm-flow-badge">海关必查</span>
              <span class="crm-flow-badge">规模分档</span>
            </div>
            <div class="crm-flow-arrow">→</div>
          </div>

          <div class="crm-flow-node ${crmState.flowOpen[3] ? "open" : ""}" data-flow-step="3" title="点击展开/收起说明">
            <div class="crm-flow-step"><span>STEP 03</span><span>深度提纯</span></div>
            <div class="crm-flow-title">官网补决策人</div>
            <div class="crm-flow-hint">${crmState.flowOpen[3] ? "点击收起 ▾" : "点击查看 ▸"}</div>
            <div class="crm-flow-desc">自动拦截仅含 info@/sales@ 的高潜力公司，通过官网 Impressum/Team/Contact 页与展会、协会名录补全采购/老板姓名、职级与直达邮箱（暂不走 LinkedIn）。</div>
            <div class="crm-flow-badges"><span class="crm-flow-badge">泛邮箱升直达</span><span class="crm-flow-badge">补职级+电话</span></div>
            <div class="crm-flow-arrow">→</div>
          </div>

          <div class="crm-flow-node ${crmState.flowOpen[4] ? "open" : ""}" data-flow-step="4" title="点击展开/收起说明">
            <div class="crm-flow-step"><span>STEP 04</span><span>质检防撞</span></div>
            <div class="crm-flow-title">实时打分 & 全局去重</div>
            <div class="crm-flow-hint">${crmState.flowOpen[4] ? "点击收起 ▾" : "点击查看 ▸"}</div>
            <div class="crm-flow-desc">云端接口实时按 100 分静态模型打分，低于 <b>${minScore} 分</b>自动剔除；全库按邮箱+主域名防撞单；未满 <b>${count} 家</b>上限先深挖达标候选，确实不够就如实汇报缺口，不降标准凑数。</div>
            <div class="crm-flow-badges"><span class="crm-flow-badge">低于 ${minScore} 分淘汰</span><span class="crm-flow-badge">全库防撞单</span></div>
            <div class="crm-flow-arrow">→</div>
          </div>

          <div class="crm-flow-node highlight ${crmState.flowOpen[5] ? "open" : ""}" data-flow-step="5" title="点击展开/收起说明">
            <div class="crm-flow-step"><span>STEP 05</span><span>自动入库</span></div>
            <div class="crm-flow-title">直推至「获客线索」</div>
            <div class="crm-flow-hint">${crmState.flowOpen[5] ? "点击收起 ▾" : "点击查看 ▸"}</div>
            <div class="crm-flow-desc">只写入关键线索库（价值分≥${KEY_TH()}，未达标直接丢弃不保留），打上来源途径与品类标签、匹配 8 语种开发信，并生成本次入库战报。</div>
            <div class="crm-flow-badges"><span class="crm-flow-badge">零手动导入</span><span class="crm-flow-badge">自动配语种</span></div>
          </div>
        </div>

      </div>

      <div class="crm-card">
        <h3>当前分库 · 获客途径分布</h3>
        ${chBarsHtml}
      </div>
    `;

    document.getElementById("muse-target-in").addEventListener("change", (e) => {
      const list = e.target.value.split(/[,，、;；]/).map((t) => t.trim()).filter(Boolean);
      crmState.museTarget = [...new Set(list)].join(", ") || "Germany";
      renderCrm();
    });
    container.querySelectorAll("[data-market-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const m = btn.dataset.marketPreset;
        const list = getMuseTargets();
        const next = list.includes(m) ? list.filter((x) => x !== m) : [...list, m];
        crmState.museTarget = next.length ? next.join(", ") : "Germany";
        renderCrm();
      });
    });
    container.querySelectorAll("[data-count-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const v = btn.dataset.countPreset;
        crmState.museCountPreset = v === "custom" ? "custom" : Number(v);
        renderCrm();
      });
    });
    const customCountEl = document.getElementById("muse-custom-count");
    if (customCountEl) {
      customCountEl.addEventListener("change", (e) => {
        crmState.museCustomCount = Math.max(5, Math.min(300, Number(e.target.value) || 20));
        renderCrm();
      });
    }
    container.querySelectorAll("[data-score-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const v = btn.dataset.scorePreset;
        crmState.museMinScorePreset = v === "custom" ? "custom" : Number(v);
        renderCrm();
      });
    });
    const customScoreEl = document.getElementById("muse-custom-score");
    if (customScoreEl) {
      customScoreEl.addEventListener("change", (e) => {
        crmState.museCustomMinScore = Math.max(KEY_TH(), Math.min(95, Number(e.target.value) || KEY_TH()));
        renderCrm();
      });
    }
    document.getElementById("muse-keywords-in").addEventListener("change", (e) => {
      crmState.museProductKeywords = e.target.value.trim() || DEFAULT_PRODUCT_KEYWORDS;
      renderCrm();
    });
    container.querySelectorAll("[data-keyword-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const kw = btn.dataset.keywordPreset;
        const list = getMuseProductKeywords().split(/[,，]/).map((k) => k.trim()).filter(Boolean);
        const idx = list.findIndex((k) => k.toLowerCase() === kw.toLowerCase());
        if (idx >= 0) list.splice(idx, 1); else list.push(kw);
        crmState.museProductKeywords = list.join(", ") || DEFAULT_PRODUCT_KEYWORDS;
        renderCrm();
      });
    });
    document.getElementById("muse-industry-in").addEventListener("change", (e) => {
      const v = e.target.value.trim();
      crmState.museIndustry = (v === "不限行业" || v === "不限" || v === "全部行业") ? "" : v;
      renderCrm();
    });
    container.querySelectorAll("[data-industry-all]").forEach((btn) => {
      btn.addEventListener("click", () => {
        crmState.museIndustry = "";
        renderCrm();
      });
    });
    container.querySelectorAll("[data-industry-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const m = btn.dataset.industryPreset;
        const list = getMuseIndustries();
        const next = list.includes(m) ? list.filter((x) => x !== m) : [...list, m];
        crmState.museIndustry = next.join(", ");
        renderCrm();
      });
    });
    container.querySelectorAll("[data-customer-type]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const t = btn.dataset.customerType;
        const list = getMuseCustomerTypes();
        const next = list.includes(t) ? list.filter((x) => x !== t) : [...list, t];
        crmState.museCustomerTypes = next.length ? next : [...CUSTOMER_TYPE_OPTIONS];
        renderCrm();
      });
    });
    container.querySelectorAll("[data-customer-type-all]").forEach((btn) => {
      btn.addEventListener("click", () => {
        crmState.museCustomerTypes = [...CUSTOMER_TYPE_OPTIONS];
        renderCrm();
      });
    });
    container.querySelectorAll("[data-flow-step]").forEach((card) => {
      card.addEventListener("click", () => {
        const step = card.dataset.flowStep;
        crmState.flowOpen[step] = !crmState.flowOpen[step];
        card.classList.toggle("open", Boolean(crmState.flowOpen[step]));
        const hint = card.querySelector(".crm-flow-hint");
        if (hint) hint.textContent = crmState.flowOpen[step] ? "点击收起 ▾" : "点击查看 ▸";
      });
    });
    container.querySelectorAll("[data-sender-user]").forEach((btn) => {
      btn.addEventListener("click", () => {
        crmState.museSenderUserId = btn.dataset.senderUser;
        renderCrm();
      });
    });
  }
