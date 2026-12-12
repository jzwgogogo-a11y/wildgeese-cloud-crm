// 后台主页面：SEO 关键词排名、GSC 导入、UTM 链接生成
// （从 index.html 原样搬出，逻辑未改；文件长度规则见仓库根目录 AGENTS.md）
import { apiFetch, state, numFmt, esc } from "./base.js";

      /* ================= Google Search Console 排名 ================= */
      export async function loadSeoRankings() {
        try {
          const d = await apiFetch('/api/admin/seo?days=' + state.days);
          if (!d.ok) throw new Error(d.message || d.error);
          state.seo = d;
          const s = d.summary || {};

          document.getElementById('seo-avg-pos').textContent = s.avg_position > 0 ? ('#' + s.avg_position) : '--';
          const posEl = document.getElementById('seo-pos-trend');
          if (s.avg_position > 0 && s.prev_avg_position > 0) {
            const diff = Number((s.prev_avg_position - s.avg_position).toFixed(1));
            posEl.textContent = diff > 0 ? `上升 ${diff} 位` : diff < 0 ? `下降 ${Math.abs(diff)} 位` : '与上周期持平';
          } else {
            posEl.textContent = s.avg_position > 0 ? '已收录' : '等待导入数据';
          }
          document.getElementById('seo-clicks').textContent = numFmt(s.clicks);
          document.getElementById('seo-organic-uv').textContent = numFmt(s.organic_uv);
          document.getElementById('seo-impressions').textContent = numFmt(s.impressions);
          document.getElementById('seo-ctr').textContent = (s.avg_ctr || 0) + '%';
          document.getElementById('seo-kw-count').textContent = numFmt(s.tracked_keywords);

          renderSeoSvg(d.series || []);

          const tbody = document.getElementById('seo-kw-tbody');
          const kws = d.keywords || [];
          if (!kws.length) {
            tbody.innerHTML = '<tr><td colspan="7" class="empty">暂无关键词排名记录，可点击上方「导入 Search Console 表格」或「手动录入关键词」。</td></tr>';
          } else {
            tbody.innerHTML = kws.map(k => {
              const posHtml = k.latest_position <= 10
                ? `<span class="pill done">#${k.latest_position}（首页）</span>`
                : `<span class="pill gray">#${k.latest_position}</span>`;
              let deltaHtml = '<span class="muted">--</span>';
              if (k.rank_delta > 0) deltaHtml = `<span style="color:var(--ok);font-weight:600">上升 ${k.rank_delta}</span>`;
              else if (k.rank_delta < 0) deltaHtml = `<span style="color:var(--danger);font-weight:600">下降 ${Math.abs(k.rank_delta)}</span>`;
              return `<tr>
                <td style="font-weight:600">${esc(k.keyword)}</td>
                <td>${posHtml}</td>
                <td>${deltaHtml}</td>
                <td>${numFmt(k.clicks)}</td>
                <td>${numFmt(k.impressions)}</td>
                <td>${k.ctr}%</td>
                <td class="muted">${esc(k.page || '/')}</td>
              </tr>`;
            }).join('');
          }
        } catch (err) {
          console.error(err);
        }
      }

      function renderSeoSvg(series) {
        const box = document.getElementById('seo-chart-box');
        if (!series.length) {
          box.innerHTML = '<div class="empty">暂无搜索排名曲线数据</div>';
          return;
        }
        const W = 900, H = 200, padL = 42, padR = 42, padT = 16, padB = 28;
        const plotW = W - padL - padR;
        const plotH = H - padT - padB;
        const maxImp = Math.max(10, ...series.map(s => Math.max(s.impressions || 0, s.clicks || 0)));
        const maxClk = Math.max(5, ...series.map(s => s.clicks || 0));
        const n = series.length;
        const stepX = plotW / Math.max(1, n);
        const barW = Math.min(20, Math.max(4, stepX * 0.5));

        let gridSvg = '';
        for (let i = 0; i <= 4; i++) {
          const y = padT + (plotH * i) / 4;
          const impVal = Math.round(maxImp * (1 - i / 4));
          const posVal = Math.round(1 + (49 * i) / 4);
          gridSvg += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="#eceff4" stroke-dasharray="3,3"/>`;
          gridSvg += `<text x="${padL - 6}" y="${y + 4}" text-anchor="end" font-size="11.5" fill="#5b6375">${impVal}</text>`;
          gridSvg += `<text x="${W - padR + 6}" y="${y + 4}" text-anchor="start" font-size="11.5" fill="#1f7a4d">#${posVal}</text>`;
        }

        let impBars = '';
        const clkPts = [];
        const posPts = [];
        let posDots = '';
        let labelsSvg = '';
        const labelStep = n > 45 ? 7 : n > 14 ? 3 : 1;

        series.forEach((pt, idx) => {
          const cx = padL + idx * stepX + stepX / 2;
          const impH = ((pt.impressions || 0) / maxImp) * plotH;
          const impY = padT + plotH - impH;
          const clkY = padT + plotH - ((pt.clicks || 0) / maxClk) * plotH;
          impBars += `<rect x="${(cx - barW / 2).toFixed(1)}" y="${impY.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(1, impH).toFixed(1)}" rx="2" fill="#d9dce4"><title>${pt.day}：曝光 ${pt.impressions} / 点击 ${pt.clicks} / 排名 ${pt.position ? '#' + pt.position : '暂无'}</title></rect>`;
          clkPts.push(`${cx.toFixed(1)},${clkY.toFixed(1)}`);
          if (pt.position && pt.position > 0) {
            const clamped = Math.min(50, Math.max(1, pt.position));
            const posY = padT + ((clamped - 1) / 49) * plotH;
            posPts.push(`${cx.toFixed(1)},${posY.toFixed(1)}`);
            posDots += `<circle cx="${cx.toFixed(1)}" cy="${posY.toFixed(1)}" r="3.5" fill="#1f7a4d" stroke="#fff" stroke-width="1.2"><title>${pt.day} 排名 #${pt.position}</title></circle>`;
          }
          if (idx % labelStep === 0 || idx === n - 1) {
            labelsSvg += `<text x="${cx.toFixed(1)}" y="${H - 8}" text-anchor="middle" font-size="11.5" fill="#5b6375">${pt.day.slice(5)}</text>`;
          }
        });

        const clkLine = clkPts.length > 1 ? `<polyline fill="none" stroke="#bd4402" stroke-width="2" points="${clkPts.join(' ')}"/>` : '';
        const posLine = posPts.length > 1 ? `<polyline fill="none" stroke="#1f7a4d" stroke-width="2" points="${posPts.join(' ')}"/>` : '';
        box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" style="width:100%;min-width:520px;height:auto;display:block">
          ${gridSvg}${impBars}${clkLine}${posLine}${posDots}${labelsSvg}
        </svg>`;
      }

      document.getElementById('add-kw-btn').addEventListener('click', () => {
        const box = document.getElementById('add-kw-box');
        box.style.display = box.style.display === 'none' ? 'block' : 'none';
      });

      document.getElementById('save-kw-btn').addEventListener('click', async function () {
        const keyword = document.getElementById('kw-input-word').value.trim();
        const position = parseFloat(document.getElementById('kw-input-pos').value) || 0;
        const impressions = parseInt(document.getElementById('kw-input-imp').value, 10) || 0;
        const clicks = parseInt(document.getElementById('kw-input-clk').value, 10) || 0;
        const page = document.getElementById('kw-input-page').value.trim() || '/';
        if (!keyword || position <= 0) {
          alert('请输入关键词和有效的 Google 排名数字（例如 8.5）');
          return;
        }
        const today = new Date().toISOString().slice(0, 10);
        this.disabled = true;
        try {
          const d = await apiFetch('/api/admin/seo', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              daily: [{ day: today, clicks, impressions, position }],
              keywords: [{ day: today, keyword, clicks, impressions, position, page }]
            })
          });
          if (!d.ok) throw new Error(d.message || d.error);
          document.getElementById('kw-input-word').value = '';
          document.getElementById('add-kw-box').style.display = 'none';
          loadSeoRankings();
        } catch (e) {
          alert('保存失败：' + e.message);
        } finally {
          this.disabled = false;
        }
      });

      document.getElementById('import-gsc-btn').addEventListener('click', () => {
        document.getElementById('gsc-csv-input').click();
      });

      document.getElementById('gsc-csv-input').addEventListener('change', async e => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        try {
          const text = await file.text();
          const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter(l => l.trim());
          if (lines.length < 2) throw new Error('CSV 文件为空');
          const header = lines[0].toLowerCase();
          const isDateCsv = header.includes('date') || header.includes('日期');
          const today = new Date().toISOString().slice(0, 10);
          const daily = [];
          const keywords = [];
          for (let i = 1; i < lines.length; i++) {
            const cols = lines[i].split(',').map(c => c.replace(/^"|"$/g, '').trim());
            if (cols.length < 4) continue;
            const first = cols[0];
            const clicks = parseFloat(cols[1].replace(/,/g, '')) || 0;
            const impressions = parseFloat(cols[2].replace(/,/g, '')) || 0;
            const ctr = parseFloat(cols[3].replace('%', '')) || 0;
            const position = parseFloat(cols[4] || cols[3]) || 0;
            if (isDateCsv || /^\d{4}-\d{2}-\d{2}$/.test(first)) {
              daily.push({ day: first, clicks, impressions, ctr, position });
            } else {
              keywords.push({ day: today, keyword: first, clicks, impressions, ctr, position });
            }
          }
          const d = await apiFetch('/api/admin/seo', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ daily, keywords })
          });
          if (!d.ok) throw new Error(d.message || d.error);
          alert(`导入成功：${d.daily_imported} 天趋势，${d.keywords_imported} 个关键词排名。`);
          loadSeoRankings();
        } catch (err) {
          alert('导入失败：' + err.message);
        } finally {
          e.target.value = '';
        }
      });

      // 推广链接生成器
      function updateUtmLink() {
        const base = document.getElementById('utm-page').value.trim() || 'https://wildgeeseworkwear.com/';
        const src = document.getElementById('utm-source').value.trim();
        const med = document.getElementById('utm-medium').value.trim();
        const camp = document.getElementById('utm-campaign').value.trim();
        try {
          const u = new URL(base.startsWith('http') ? base : ('https://wildgeeseworkwear.com/' + base.replace(/^\//, '')));
          if (src) u.searchParams.set('utm_source', src);
          if (med) u.searchParams.set('utm_medium', med);
          if (camp) u.searchParams.set('utm_campaign', camp);
          document.getElementById('utm-result').value = u.toString();
        } catch {
          document.getElementById('utm-result').value = base;
        }
      }
      ['utm-page', 'utm-source', 'utm-medium', 'utm-campaign'].forEach(id => {
        const el = document.getElementById(id);
        el.addEventListener('input', updateUtmLink);
        el.addEventListener('change', updateUtmLink);
      });
      document.querySelectorAll('.utm-preset-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          document.getElementById('utm-source').value = btn.dataset.src;
          document.getElementById('utm-medium').value = btn.dataset.med;
          updateUtmLink();
        });
      });
      document.getElementById('copy-utm-btn').addEventListener('click', function () {
        const val = document.getElementById('utm-result').value;
        navigator.clipboard.writeText(val).then(() => {
          this.textContent = '已复制';
          setTimeout(() => { this.textContent = '复制链接'; }, 1500);
        });
      });
      updateUtmLink();
