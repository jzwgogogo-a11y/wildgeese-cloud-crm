// 后台主页面：网站数据（趋势、来源、热门线索、访客日志）
// （从 index.html 原样搬出，逻辑未改；文件长度规则见仓库根目录 AGENTS.md）
import { apiFetch, state, esc, numFmt, friendlySourceName, friendlyPageName, countryText, ACTION_LABELS, fmtTimeShort, LANG_NAME, CHANNEL_LABELS } from "./base.js";
import { renderHome } from "./nav-home.js";
import { loadSeoRankings } from "./seo-utm.js";

      /* ================= 3. 网站数据页 ================= */
      export async function loadAnalytics() {
        try {
          const d = await apiFetch(`/api/admin/analytics?days=${state.days}&filter_bots=${state.filterBots ? '1' : '0'}`);
          if (!d.ok) throw new Error(d.message || d.error || '加载失败');
          state.analytics = d;
          renderHome();
          if (state.page === 'data') renderDataPage();
        } catch (err) {
          console.error(err);
        }
      }

      export function setDataMode(mode) {
        state.dataMode = mode;
        document.querySelectorAll('[data-data-mode]').forEach(b => {
          b.classList.toggle('on', b.dataset.dataMode === mode);
        });
        document.getElementById('data-basic-view').style.display = mode === 'basic' ? 'flex' : 'none';
        document.getElementById('data-adv-view').style.display = mode === 'advanced' ? 'block' : 'none';
        if (mode === 'advanced' && !state.seo) {
          loadSeoRankings();
        }
      }

      document.querySelectorAll('[data-data-mode]').forEach(b => {
        b.addEventListener('click', () => setDataMode(b.dataset.dataMode));
      });
      document.getElementById('open-adv-link').addEventListener('click', () => setDataMode('advanced'));

      document.querySelectorAll('#adv-subtabs button').forEach(btn => {
        btn.addEventListener('click', () => {
          state.advTab = btn.dataset.adv;
          document.querySelectorAll('#adv-subtabs button').forEach(b => b.classList.toggle('on', b === btn));
          document.querySelectorAll('.adv-pane').forEach(p => p.classList.toggle('on', p.id === 'adv-' + state.advTab));
          if (state.advTab === 'seo' && !state.seo) loadSeoRankings();
        });
      });

      document.getElementById('toggle-bot-filter-btn').addEventListener('click', () => {
        state.filterBots = !state.filterBots;
        updateBotFilterLabel();
        loadAnalytics();
      });

      function updateBotFilterLabel() {
        const btn = document.getElementById('toggle-bot-filter-btn');
        const sub = document.getElementById('data-subtitle');
        if (state.filterBots) {
          btn.textContent = '当前：已排除机房和爬虫（点此查看原始数据）';
          sub.textContent = '只统计真人访客：纯机房、扫描和刷量流量已排除，点了 WhatsApp/邮箱或开始填表的访客一律保留（打开页面时现查，数据截至 ' + new Date().toLocaleString('zh-CN',{hour12:false}) + '）';
        } else {
          btn.textContent = '当前：含机房和爬虫原始数据（点此恢复真人视图）';
          sub.textContent = '当前正在查看未过滤的原始数据（包含机房和扫描访问）';
        }
      }

      document.getElementById('data-refresh-btn').addEventListener('click', () => {
        loadAnalytics();
        if (state.dataMode === 'advanced') loadSeoRankings();
      });

      function renderTrendChart(boxId, series) {
        const box = document.getElementById(boxId);
        if (!series || !series.length) {
          box.innerHTML = '<div class="empty">暂无每日趋势数据</div>';
          return;
        }
        const W = 980, H = 220, padL = 42, padR = 16, padT = 16, padB = 30;
        const plotW = W - padL - padR;
        const plotH = H - padT - padB;
        const maxVal = Math.max(5, ...series.map(s => Math.max(s.pv, s.uv)));
        const n = series.length;
        const stepX = plotW / Math.max(1, n);
        const barW = Math.min(22, Math.max(4, stepX * 0.54));

        let gridSvg = '';
        for (let i = 0; i <= 4; i++) {
          const y = padT + (plotH * i) / 4;
          const val = Math.round(maxVal * (1 - i / 4));
          gridSvg += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="#eceff4" stroke-dasharray="3,3"/>`;
          gridSvg += `<text x="${padL - 8}" y="${y + 4}" text-anchor="end" font-size="12" fill="#5b6375">${val}</text>`;
        }

        let barsSvg = '';
        const uvPts = [];
        const extPts = [];
        let dotsSvg = '';
        let labelsSvg = '';
        const labelStep = n > 45 ? 7 : n > 14 ? 3 : 1;

        series.forEach((pt, idx) => {
          const cx = padL + idx * stepX + stepX / 2;
          const pvH = (pt.pv / maxVal) * plotH;
          const pvY = padT + plotH - pvH;
          const uvY = padT + plotH - (pt.uv / maxVal) * plotH;
          const extY = padT + plotH - ((pt.ext_uv || 0) / maxVal) * plotH;

          barsSvg += `<rect x="${(cx - barW / 2).toFixed(1)}" y="${pvY.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(1, pvH).toFixed(1)}" rx="2" fill="#d9dce4"><title>${pt.day}：访客 ${pt.uv} 人 / 浏览 ${pt.pv} 次 / 外部访客 ${pt.ext_uv || 0} 人 / 询盘 ${pt.inquiries} 条</title></rect>`;
          uvPts.push(`${cx.toFixed(1)},${uvY.toFixed(1)}`);
          extPts.push(`${cx.toFixed(1)},${extY.toFixed(1)}`);

          if (pt.inquiries > 0) {
            dotsSvg += `<circle cx="${cx.toFixed(1)}" cy="${Math.max(padT + 6, uvY - 8).toFixed(1)}" r="5" fill="#bd4402" stroke="#fff" stroke-width="1.5"><title>${pt.day} 收到 ${pt.inquiries} 条询盘</title></circle>`;
          }
          if (idx % labelStep === 0 || idx === n - 1) {
            labelsSvg += `<text x="${cx.toFixed(1)}" y="${H - 8}" text-anchor="middle" font-size="12" fill="#5b6375">${pt.day.slice(5)}</text>`;
          }
        });

        const uvLine = uvPts.length > 1 ? `<polyline fill="none" stroke="#17213a" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round" points="${uvPts.join(' ')}"/>` : '';
        const extLine = extPts.length > 1 ? `<polyline fill="none" stroke="#1f7a4d" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" points="${extPts.join(' ')}"/>` : '';

        box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" style="width:100%;min-width:560px;height:auto;display:block">
          ${gridSvg}${barsSvg}${uvLine}${extLine}${dotsSvg}${labelsSvg}
        </svg>`;
      }

      function renderBarRows(elId, items, opts) {
        const el = document.getElementById(elId);
        if (!items || !items.length) {
          el.innerHTML = `<div class="empty" style="padding:18px 0">${esc((opts && opts.empty) || '暂无数据')}</div>`;
          return;
        }
        const maxVal = Math.max(1, ...items.map(x => Number(x.val || 0)));
        const barCls = (opts && opts.barCls) || '';
        el.innerHTML = items.map(item => {
          const w = item.val > 0 ? Math.max(3, Math.round((item.val / maxVal) * 100)) : 0;
          const codeHtml = item.code ? `<span class="code">${esc(item.code)}</span>` : '';
          const labelHtml = item.href
            ? `<a href="${esc(item.href)}" target="_blank" rel="noopener" style="text-decoration:none" title="${esc(item.title || item.label)}">${codeHtml}${esc(item.label)}</a>`
            : `<span title="${esc(item.title || item.label)}">${codeHtml}${esc(item.label)}</span>`;
          return `<div>
            <div class="row-t">
              <span class="name-col">${labelHtml}</span>
              <span class="val-col">${esc(item.valText)}</span>
            </div>
            <div class="track"><i class="${barCls}" style="width:${w}%"></i></div>
          </div>`;
        }).join('');
      }

      export function renderDataPage() {
        const d = state.analytics;
        if (!d) return;
        const s = d.summary || {};
          const seoDays = (d.series || []).filter(x => x && (x.impressions > 0 || x.position > 0)).map(x => x.day);
          const seoAsof = document.getElementById('seo-asof');
          if (seoAsof) seoAsof.textContent = seoDays.length ? ('数据截至 ' + seoDays[seoDays.length - 1] + '（Google 日数据，通常延迟 1–3 天）') : '排名为 Google 日数据，通常延迟 1–3 天';

        document.getElementById('data-filter-summary').textContent = state.filterBots
          ? `已排除 ${numFmt(s.filtered_out_uv)} 个机房/爬虫访客（${numFmt(s.filtered_out_pv)} 次浏览）`
          : '当前未排除机房和爬虫';

        // 常用数据 4 块
        renderTrendChart('data-trend-svg', d.series || []);
        const trendUpd = document.getElementById('trend-updated');
        if (trendUpd) {
          const gen = d.generated_at ? new Date(d.generated_at) : null;
          trendUpd.textContent = gen && !isNaN(gen)
            ? '· 数据更新至 ' + gen.toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }) + '（北京时间，每 5 分钟自动刷新）'
            : '';
        }

        const sources = (d.top_sources || []).slice(0, 8).map(x => ({
          label: friendlySourceName(x.source_name) + (x.utm_campaign ? `（${x.utm_campaign}）` : ''),
          val: x.uv,
          valText: `${numFmt(x.uv)} 人`
        }));
        renderBarRows('data-sources', sources, { empty: '暂无来源数据' });

        const pages = (d.top_pages || []).slice(0, 8).map(x => ({
          label: friendlyPageName(x.path),
          title: x.path,
          href: x.path,
          val: x.uv,
          valText: `${numFmt(x.uv)} 人`
        }));
        renderBarRows('data-pages', pages, { empty: '暂无页面数据' });

        const countries = (d.top_countries || []).slice(0, 12).map(x => {
          const code = String(x.country || 'XX').toUpperCase();
          return {
            code,
            label: countryText(code),
            val: x.uv,
            valText: `${numFmt(x.uv)} 人 · ${numFmt(x.pv)} 次浏览`
          };
        });
        renderBarRows('data-countries', countries, { empty: '暂无国家数据' });

        // 高级区域渲染
        document.getElementById('adv-ext-uv').textContent = numFmt(s.ext_uv);
        document.getElementById('adv-ext-sub').textContent = `共浏览 ${numFmt(s.ext_pv)} 次`;
        document.getElementById('adv-hot-buyers').textContent = numFmt(s.hot_buyers_count);
        document.getElementById('adv-micro-total').textContent = numFmt(s.micro_actions_total);
        document.getElementById('adv-filtered-uv').textContent = numFmt(s.filtered_out_uv);
        document.getElementById('adv-filtered-pv').textContent = `共 ${numFmt(s.filtered_out_pv)} 次浏览已排除（高意向访客不排除）`;

        // 漏斗
        const f = d.funnel || {};
        const s1 = Math.max(1, f.step1_visitors || 0);
        const fSteps = [
          { title: '1. 进站真实访客', cnt: f.step1_visitors || 0, cls: '' },
          { title: '2. 查看产品页或技术博客', cnt: f.step2_engaged || 0, cls: '' },
          { title: '3. 进入联系/关于页或触发互动', cnt: f.step3_intent || 0, cls: 'brand' },
          { title: '4. 提交询盘或点击 WhatsApp / 邮箱', cnt: f.step4_conversions || 0, cls: 'ok' }
        ];
        document.getElementById('adv-funnel').innerHTML = fSteps.map(st => {
          const pct = Math.min(100, Math.round((st.cnt / s1) * 100));
          return `<div class="funnel-step">
            <div class="funnel-head">
              <span>${st.title}</span>
              <span><strong>${numFmt(st.cnt)}</strong> 人 <span class="muted">(${pct}%)</span></span>
            </div>
            <div class="track"><i class="${st.cls}" style="width:${st.cnt > 0 ? Math.max(3, pct) : 0}%"></i></div>
          </div>`;
        }).join('');

        // 互动汇总与流水
        const ma = d.micro_actions || { summary: [], recent: [] };
        const maMap = {};
        (ma.summary || []).forEach(r => { maMap[r.action] = r; });
        const maKeys = ['click_whatsapp', 'click_email', 'copy_email', 'click_phone', 'form_start', 'click_social'];
        renderBarRows('adv-micro-summary', maKeys.map(k => {
          const row = maMap[k] || { total_clicks: 0, unique_users: 0 };
          return {
            label: ACTION_LABELS[k] || k,
            val: row.total_clicks,
            valText: `${numFmt(row.total_clicks)} 次（${numFmt(row.unique_users)} 人）`
          };
        }), { barCls: 'brand' });

        const feedEl = document.getElementById('adv-micro-feed');
        const rec = ma.recent || [];
        if (!rec.length) {
          feedEl.innerHTML = '<div class="empty" style="padding:18px 0">暂无互动点击记录，访客点击 WhatsApp、邮箱、电话或开始填表后会显示在这里。</div>';
        } else {
          feedEl.innerHTML = `<div class="table-wrap" style="max-height:280px;overflow-y:auto"><table class="tbl">
            <thead><tr><th>时间</th><th>动作</th><th>地区</th><th>所在页面</th><th>进站来源</th></tr></thead>
            <tbody>${rec.map(ev => `<tr>
              <td style="white-space:nowrap">${esc(fmtTimeShort(ev.created_at))}</td>
              <td><span class="pill new">${esc(ACTION_LABELS[ev.action] || ev.action)}</span></td>
              <td>${esc(countryText(ev.country))}${ev.city ? ' · ' + esc(ev.city) : ''}</td>
              <td>${esc(friendlyPageName(ev.path))}</td>
              <td>${esc(friendlySourceName(ev.source_name))}</td>
            </tr>`).join('')}</tbody>
          </table></div>`;
        }

        // 高/中意向买家表 & 访客明细表
        renderHotLeadsTable(d.hot_leads || d.recent_visitors || []);
        renderVisitorLogTable(d.recent_visitors || []);

        // 爬虫抓取记录
        const cr = d.crawler_radar || { bots: [], pages: [] };
        renderBarRows('adv-crawler-bots', (cr.bots || []).map(b => ({
          label: `${b.bot_name}（${b.bot_group === 'ai_crawler' ? 'AI 爬虫' : '搜索爬虫'}）`,
          val: b.crawl_count,
          valText: `抓取 ${numFmt(b.crawl_count)} 次 · ${b.unique_pages} 页`
        })), { empty: '暂无官方 AI 或搜索引擎爬虫记录' });

        renderBarRows('adv-crawler-pages', (cr.pages || []).map(p => ({
          label: `${p.path}（${p.bot_name}）`,
          val: p.crawl_count,
          valText: `${numFmt(p.crawl_count)} 次`
        })), { empty: '暂无爬虫抓取页面记录' });

        // 语言、设备、渠道大类
        const totalPv = Math.max(1, s.pv || 1);
        renderBarRows('adv-langs', (d.languages || []).map(x => ({
          label: LANG_NAME[x.lang] || x.lang,
          val: x.uv,
          valText: `${numFmt(x.uv)} 人（${Math.round((x.pv / totalPv) * 100)}%）`
        })), { empty: '暂无语言数据' });

        const devNames = { desktop: '电脑端', mobile: '手机端', tablet: '平板' };
        renderBarRows('adv-devices', (d.devices || []).map(x => ({
          label: devNames[x.device] || x.device,
          val: x.pv,
          valText: `${numFmt(x.pv)} 次（${Math.round((x.pv / totalPv) * 100)}%）`
        })), { empty: '暂无设备数据' });

        renderBarRows('adv-channel-groups', (d.channel_groups || []).map(x => ({
          label: CHANNEL_LABELS[x.channel_group] || x.channel_group,
          val: x.uv,
          valText: `${numFmt(x.uv)} 人 · ${numFmt(x.pv)} 次`
        })), { empty: '暂无渠道数据' });

        // 内容引流榜
        const roiTbody = document.getElementById('adv-roi-tbody');
        const roiRows = d.content_roi || [];
        if (!roiRows.length) {
          roiTbody.innerHTML = '<tr><td colspan="7" class="empty">暂无页面引流数据</td></tr>';
        } else {
          roiTbody.innerHTML = roiRows.map(r => {
            const p = String(r.path || '/');
            let typeLabel = '基础页';
            if (p.includes('/blog/') || /^\/(Article|BlogSingle)/i.test(p)) typeLabel = '博客文章';
            else if (/^\/(Project|FR-Workwear|hi-vis-|casual-workwear|classic-|two-tone-|camo-|denim-|khaki-|canvas-|hooded-)/i.test(p)) typeLabel = '产品页';
            else if (/^\/Contact/i.test(p)) typeLabel = '联系页';
            return `<tr>
              <td><a href="${esc(p)}" target="_blank" rel="noopener" style="text-decoration:none;font-weight:600">${esc(friendlyPageName(p))}</a><div class="muted">${esc(p)}</div></td>
              <td>${esc(LANG_NAME[r.lang] || r.lang)}</td>
              <td><span class="pill gray">${typeLabel}</span></td>
              <td style="font-weight:600;color:var(--brand)">${numFmt(r.ext_uv)} 人</td>
              <td style="font-weight:600;color:var(--ok)">${numFmt(r.assisted_uv)} 人</td>
              <td>${numFmt(r.uv)} 人</td>
              <td>${numFmt(r.pv)} 次</td>
            </tr>`;
          }).join('');
        }
      }

      function formatJourneyChips(journeyStr, pageCount) {
        const raw = String(journeyStr || '/').split(' → ').reverse();
        const dedup = raw.filter((p, i) => i === 0 || p !== raw[i - 1]);
        const chips = dedup.slice(0, 4).map(p => {
          const isHi = /^\/(Contact|Project|FR-Workwear|hi-vis-|casual-workwear)/i.test(p);
          return `<span class="path-chip ${isHi ? 'hi' : ''}">${esc(p)}</span>`;
        }).join(' → ');
        const extra = dedup.length > 4 ? ` <span class="muted">+${dedup.length - 4} 页</span>` : (pageCount > 1 ? ` <span class="muted">(${pageCount} 次)</span>` : '');
        return chips + extra;
      }

      function renderHotLeadsTable(visitors) {
        const tbody = document.getElementById('adv-hot-tbody');
        const hotList = [...visitors]
          .filter(v => v.intent_tier === 'hot' || v.intent_tier === 'warm' || v.channel_group !== 'direct')
          .sort((a, b) => (b.intent_score || 0) - (a.intent_score || 0));
        if (!hotList.length) {
          tbody.innerHTML = '<tr><td colspan="6" class="empty">当前时间段暂无高/中意向访客记录</td></tr>';
          return;
        }
        tbody.innerHTML = hotList.map(v => {
          const pillCls = v.intent_tier === 'hot' ? 'new' : v.intent_tier === 'warm' ? 'done' : 'gray';
          const cleanLabel = String(v.intent_label || '访客').replace(/[^\u4e00-\u9fa5A-Za-z0-9\s]/g, '').trim();
          const reasons = (v.intent_reasons && v.intent_reasons.length) ? v.intent_reasons.join(' + ') : '外部来访';
          return `<tr>
            <td style="white-space:nowrap"><span class="pill ${pillCls}">${esc(cleanLabel)} · ${v.intent_score} 分</span></td>
            <td>
              <div>${esc(countryText(v.country))}${v.city ? ' · ' + esc(v.city) : ''}</div>
              ${v.asn_org ? `<div class="muted">${esc(v.asn_org)}</div>` : ''}
            </td>
            <td>${esc(friendlySourceName(v.source_name))}</td>
            <td>${esc(reasons)}</td>
            <td>${formatJourneyChips(v.journey, v.page_count)}</td>
            <td style="white-space:nowrap" class="muted">${esc(fmtTimeShort(v.last_seen))}</td>
          </tr>`;
        }).join('');
      }

      function renderVisitorLogTable(visitors) {
        const list = visitors || (state.analytics && state.analytics.recent_visitors) || [];
        let filtered = list;
        if (state.visitorFilter === 'external') filtered = list.filter(v => v.channel_group !== 'direct');
        else if (state.visitorFilter === 'hot_intent') filtered = list.filter(v => v.intent_tier === 'hot' || v.intent_tier === 'warm');
        else if (state.visitorFilter !== 'all') filtered = list.filter(v => v.channel_group === state.visitorFilter);

        document.getElementById('adv-visitor-count').textContent = `符合条件 ${filtered.length} 位访客`;
        const tbody = document.getElementById('adv-visitor-tbody');
        if (!filtered.length) {
          tbody.innerHTML = '<tr><td colspan="6" class="empty">当前筛选下暂无访客，可切换到「全部访客」查看。</td></tr>';
          return;
        }
        const devLabel = { desktop: '电脑', mobile: '手机', tablet: '平板' };
        tbody.innerHTML = filtered.map(v => {
          const pillCls = v.intent_tier === 'hot' ? 'new' : v.intent_tier === 'warm' ? 'done' : 'gray';
          const cleanLabel = String(v.intent_label || '访客').replace(/[^\u4e00-\u9fa5A-Za-z0-9\s]/g, '').trim();
          return `<tr>
            <td style="white-space:nowrap" class="muted">${esc(fmtTimeShort(v.last_seen))}</td>
            <td style="white-space:nowrap"><span class="pill ${pillCls}">${esc(cleanLabel)} (${v.intent_score})</span></td>
            <td>
              <span class="pill gray" style="margin-right:6px">${esc(CHANNEL_LABELS[v.channel_group] || v.channel_group)}</span>
              <span>${esc(friendlySourceName(v.source_name))}</span>
            </td>
            <td>
              <div>${esc(countryText(v.country))}${v.city ? ' · ' + esc(v.city) : ''}</div>
              ${v.asn_org ? `<div class="muted">${esc(v.asn_org)}</div>` : ''}
            </td>
            <td style="white-space:nowrap">${esc(devLabel[v.device] || v.device)}</td>
            <td>${formatJourneyChips(v.journey, v.page_count)}</td>
          </tr>`;
        }).join('');
      }

      document.querySelectorAll('#adv-visitor-filters button').forEach(btn => {
        btn.addEventListener('click', () => {
          state.visitorFilter = btn.dataset.vch;
          document.querySelectorAll('#adv-visitor-filters button').forEach(b => b.classList.toggle('on', b === btn));
          renderVisitorLogTable();
        });
      });
