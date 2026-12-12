// 后台主页面：顶部问候、切换页面、统计周期、首页概况
// （从 index.html 原样搬出，逻辑未改；文件长度规则见仓库根目录 AGENTS.md）
import { state, parseInquiryPage, friendlyPageName, countryText, fmtRelative, numFmt, fmtMonthDay, esc, buildMailtoHref, buildWaHref, fmtTimeShort } from "./base.js";
import { renderInquiriesPage } from "./inquiries.js";
import { setDataMode, renderDataPage, loadAnalytics } from "./data.js";
import { showBlogList, loadPosts, groupPostsBySlug } from "./blog-list.js";
import { loadSubscribers } from "./subscribers.js";
import { loadSeoRankings } from "./seo-utm.js";

      export function updateHomeGreetingHeader() {
        const now = new Date();
        const weekDays = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
        document.getElementById('home-date').textContent =
          `${now.getMonth() + 1} 月 ${now.getDate()} 日 ${weekDays[now.getDay()]}`;

        const hr = now.getHours();
        const greet = hr < 6 ? '夜深了' : hr < 11 ? '上午好' : hr < 13 ? '中午好' : hr < 18 ? '下午好' : '晚上好';
        const pendingCount = state.inquiriesAll.filter(x => x.status === 'new').length;
        const h1 = document.getElementById('home-title');
        if (pendingCount > 0) {
          h1.innerHTML = `${greet}，有 <em>${pendingCount} 条询盘</em>等你回复`;
        } else {
          h1.textContent = `${greet}，询盘都已处理完`;
        }
      }

      /* ================= 导航与周期切换 ================= */
      function goPage(id, opts) {
        state.page = id;
        document.querySelectorAll('.page').forEach(p => p.classList.toggle('on', p.id === id));
        document.querySelectorAll('.nav button').forEach(btn => {
          if (btn.dataset.go === id) btn.setAttribute('aria-current', 'page');
          else btn.removeAttribute('aria-current');
        });
        if (id === 'home') {
          renderHome();
        } else if (id === 'inq') {
          if (opts && opts.selectId) {
            state.inqSelectedId = opts.selectId;
            const found = state.inquiriesAll.find(x => x.id === opts.selectId);
            if (found) state.inqStatusFilter = found.status || 'all';
          }
          renderInquiriesPage();
        } else if (id === 'data') {
          if (opts && opts.mode) setDataMode(opts.mode);
          renderDataPage();
        } else if (id === 'blog') {
          showBlogList();
          loadPosts();
        } else if (id === 'sub') {
          loadSubscribers();
        } else if (id === 'crm') {
          if (window.WG_ADMIN_CRM) window.WG_ADMIN_CRM.open();
        }
      }

      document.querySelectorAll('[data-go]').forEach(el => {
        el.addEventListener('click', e => {
          e.preventDefault();
          goPage(el.dataset.go);
        });
      });

      function setDays(days) {
        state.days = Number(days) || 30;
        document.querySelectorAll('[data-period-group] button').forEach(b => {
          b.classList.toggle('on', Number(b.dataset.days) === state.days);
        });
        loadAnalytics();
        if (state.dataMode === 'advanced') loadSeoRankings();
      }

      document.querySelectorAll('[data-period-group] button').forEach(btn => {
        btn.addEventListener('click', () => setDays(btn.dataset.days));
      });

      /* ================= 1. 首页渲染 ================= */
      function formatDelta(curr, prev, unit, periodLabel) {
        if (!prev && !curr) return { text: `${periodLabel} 0 ${unit}`, cls: 'flat' };
        if (!prev && curr > 0) return { text: `${periodLabel} 0 ${unit}`, cls: 'ok' };
        const pct = Math.round(((curr - prev) / prev) * 100);
        if (pct > 0) return { text: `比${periodLabel}多 ${pct}%`, cls: '' };
        if (pct < 0) return { text: `比${periodLabel}少 ${Math.abs(pct)}%`, cls: 'down' };
        return { text: `与${periodLabel}持平`, cls: 'flat' };
      }

      function periodPrevLabel() {
        if (state.days === 7) return '上 7 天';
        if (state.days === 90) return '上 90 天';
        return '上月';
      }

      export function renderHome() {
        updateHomeGreetingHeader();

        // 橙色待办条
        const pending = state.inquiriesAll.filter(x => x.status === 'new');
        const badge = document.getElementById('nav-inq-badge');
        badge.textContent = pending.length;
        badge.style.display = pending.length > 0 ? 'inline-block' : 'none';

        const todoEl = document.getElementById('home-todo');
        if (pending.length > 0) {
          const latest = pending[0];
          const { cleanPage } = parseInquiryPage(latest.page);
          const pageLabel = friendlyPageName(cleanPage);
          const country = countryText(latest.ip_country);
          const snippet = String(latest.message || '').replace(/\s+/g, ' ').slice(0, 36);
          document.getElementById('home-todo-title').textContent =
            `${latest.name || '新客户'}（${country}）：${snippet}${latest.message && latest.message.length > 36 ? '...' : ''}`;
          const oldest = pending[pending.length - 1];
          document.getElementById('home-todo-meta').textContent =
            `${fmtRelative(latest.created_at)}从「${pageLabel}」页面提交 · 还没回复 · 待回复共 ${pending.length} 条，最久的一条（${oldest.name || '客户'}）已等 ${fmtRelative(oldest.created_at).replace('前','')}`;
          document.getElementById('home-todo-btn').onclick = () => goPage('inq', { selectId: latest.id });
          todoEl.style.display = 'flex';
        } else {
          todoEl.style.display = 'none';
        }

        // 统计概况条
        const d = state.analytics;
        if (d && d.summary) {
          const s = d.summary;
          const prevLabel = periodPrevLabel();
          document.getElementById('home-uv').textContent = numFmt(s.uv);
          const uvD = formatDelta(s.uv, s.prev_uv, '人', prevLabel);
          const uvEl = document.getElementById('home-uv-delta');
          uvEl.textContent = uvD.text;
          uvEl.className = 'delta ' + uvD.cls;

          document.getElementById('home-inq-count').textContent = numFmt(s.inquiries_period);
          const inqEl = document.getElementById('home-inq-delta');
          inqEl.textContent = `${prevLabel} ${s.inquiries_prev || 0} 条`;
          inqEl.className = 'delta flat';

          const contactCnt = s.contact_actions_total != null ? s.contact_actions_total : (s.micro_actions_total || 0);
          const prevContact = s.prev_contact_actions_total || 0;
          document.getElementById('home-contact-count').textContent = numFmt(contactCnt);
          const contactEl = document.getElementById('home-contact-delta');
          if (prevContact > 0) {
            const cd = formatDelta(contactCnt, prevContact, '次', prevLabel);
            contactEl.textContent = `${cd.text} · 没填表但想联系你`;
            contactEl.className = 'delta ' + cd.cls;
          } else {
            contactEl.textContent = `${prevLabel} 0 次 · 没填表但想联系你`;
            contactEl.className = 'delta flat';
          }

          // 每日访客小柱状图
          const series = d.series || [];
          const barsEl = document.getElementById('home-bars');
          if (series.length) {
            let maxUv = 0;
            let peakIdx = 0;
            series.forEach((pt, idx) => {
              if (pt.uv >= maxUv) {
                maxUv = pt.uv;
                peakIdx = idx;
              }
            });
            const peakPt = series[peakIdx];
            document.getElementById('home-peak-label').textContent =
              maxUv > 0 ? `最高 ${numFmt(maxUv)} 人（${fmtMonthDay(peakPt.day)}）` : '暂无高峰记录';
            const denom = Math.max(1, maxUv);
            barsEl.innerHTML = series.map((pt, idx) => {
              const h = pt.uv > 0 ? Math.max(5, Math.round((pt.uv / denom) * 100)) : 2;
              const hi = maxUv > 0 && idx === peakIdx ? 'hi' : '';
              return `<span class="${hi}" style="height:${h}%" title="${esc(fmtMonthDay(pt.day))}：${pt.uv} 人"></span>`;
            }).join('');
            document.getElementById('home-bars-start').textContent = fmtMonthDay(series[0].day);
            document.getElementById('home-bars-mid').textContent = fmtMonthDay(series[Math.floor(series.length / 2)].day);
          } else {
            barsEl.innerHTML = '';
            document.getElementById('home-peak-label').textContent = '暂无数据';
          }

          // 访客国家前 6 名
          const countries = (d.top_countries || []).slice(0, 6);
          const cEl = document.getElementById('home-countries');
          if (!countries.length) {
            cEl.innerHTML = '<div class="empty" style="padding:18px 0">当前时间段暂无访客国家记录</div>';
          } else {
            const topUv = Math.max(1, countries[0].uv || 1);
            cEl.innerHTML = countries.map(item => {
              const code = String(item.country || 'XX').toUpperCase();
              const w = Math.max(3, Math.round((item.uv / topUv) * 100));
              return `<div>
                <div class="row-t">
                  <span class="name-col"><span class="code">${esc(code)}</span>${esc(countryText(code))}</span>
                  <span class="val-col">${numFmt(item.uv)} 人</span>
                </div>
                <div class="track"><i style="width:${w}%"></i></div>
              </div>`;
            }).join('');
          }
        }

        // 最近询盘（最多 5 条）
        const homeInqEl = document.getElementById('home-inq-list');
        const topInqs = state.inquiriesAll.slice(0, 5);
        if (!topInqs.length) {
          homeInqEl.innerHTML = `<div class="empty">
            <svg class="i"><use href="#i-inbox"/></svg>
            <strong>还没有收到询盘</strong>
            <p style="margin:4px 0 0">客户在官网提交询价表后，会第一时间出现在这里。</p>
          </div>`;
        } else {
          homeInqEl.innerHTML = topInqs.map(item => {
            const initial = (String(item.name || '?').trim()[0] || '?').toUpperCase();
            const pill = item.status === 'new'
              ? '<span class="pill new"><span class="dot"></span>待回复</span>'
              : item.status === 'replied'
                ? '<span class="pill done">已回复</span>'
                : '<span class="pill gray">垃圾</span>';
            const mailHref = buildMailtoHref(item);
            const waHref = buildWaHref(item.phone);
            return `<div class="inq clickable" data-open-inq="${item.id}">
              <div class="avatar">${esc(initial)}</div>
              <div style="min-width:0">
                <div class="inq-name">${esc(item.name || '未留姓名')}${pill}</div>
                <div class="inq-msg">${esc(item.message || '')}</div>
                <div class="inq-meta">${esc(countryText(item.ip_country))} · ${esc(fmtTimeShort(item.created_at))}</div>
              </div>
              <div class="acts" onclick="event.stopPropagation()">
                ${item.status === 'new'
                  ? `<a class="btn primary sm" href="${esc(mailHref)}"><svg class="i"><use href="#i-mail"/></svg>回邮件</a>`
                  : `<a class="btn sm" href="${esc(mailHref)}" aria-label="发邮件"><svg class="i"><use href="#i-mail"/></svg></a>`}
                ${waHref ? `<a class="btn sm" href="${esc(waHref)}" target="_blank" rel="noopener" aria-label="WhatsApp"><svg class="i"><use href="#i-chat"/></svg></a>` : ''}
              </div>
            </div>`;
          }).join('');

          homeInqEl.querySelectorAll('[data-open-inq]').forEach(row => {
            row.addEventListener('click', () => goPage('inq', { selectId: Number(row.dataset.openInq) }));
          });
        }

        // 博客发布情况一行摘要（基于真实数据）
        renderHomeBlogNote();
      }

      export function renderHomeBlogNote() {
        const el = document.getElementById('home-blog-note');
        const groups = groupPostsBySlug(state.postsRaw);
        if (!groups.length) {
          el.textContent = '博客：还没有已发布的文章。';
          return;
        }
        const now = new Date();
        const todayStr = now.toISOString().slice(0, 10);
        const monthPrefix = todayStr.slice(0, 7);
        const pubGroups = groups.filter(g => g.publishedCount > 0);
        const todayGroups = pubGroups.filter(g => (g.latestDate || '').slice(0, 10) === todayStr);
        const monthGroups = pubGroups.filter(g => (g.latestDate || '').slice(0, 7) === monthPrefix);
        if (todayGroups.length > 0) {
          el.textContent = `博客：今天发布了 ${todayGroups.length} 篇新文章，本月已发布 ${monthGroups.length} 篇，累计 ${pubGroups.length} 篇主题。`;
        } else {
          const latest = pubGroups[0];
          const latestWhen = latest && latest.latestDate ? fmtMonthDay(latest.latestDate.slice(0, 10)) : '近期';
          el.textContent = `博客：最近一篇发布于 ${latestWhen}，本月共 ${monthGroups.length} 篇，累计已发布 ${pubGroups.length} 篇主题。`;
        }
      }
