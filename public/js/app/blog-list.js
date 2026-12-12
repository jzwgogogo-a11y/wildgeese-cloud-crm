// 后台主页面：博客文章列表
// （从 index.html 原样搬出，逻辑未改；文件长度规则见仓库根目录 AGENTS.md）
import { blogEditView, blogListView, openPostEditor } from "./blog-editor.js";
import { apiFetch, state, esc, fmtTimeShort, postUrlPath, LANG_ORDER, LANG_NAME, LANG_SHORT } from "./base.js";
import { renderHomeBlogNote } from "./nav-home.js";

      export function showBlogList() {
        blogEditView.style.display = 'none';
        blogListView.style.display = 'block';
      }

      export function groupPostsBySlug(items) {
        const map = new Map();
        for (const p of items || []) {
          const key = p.slug || ('id-' + p.id);
          let g = map.get(key);
          if (!g) {
            g = { slug: p.slug, byLang: {}, latestDate: '', firstPublishedAt: '', lastUpdatedAt: '', publishedCount: 0, draftCount: 0 };
            map.set(key, g);
          }
          g.byLang[p.lang || 'en'] = p;
          const dt = p.published_at || p.updated_at || '';
          if (dt > g.latestDate) g.latestDate = dt;
          if (p.status === 'published' && p.published_at && (!g.firstPublishedAt || p.published_at < g.firstPublishedAt)) g.firstPublishedAt = p.published_at;
          if (p.updated_at && p.updated_at > g.lastUpdatedAt) g.lastUpdatedAt = p.updated_at;
          if (p.status === 'published') g.publishedCount += 1;
          else g.draftCount += 1;
        }
        return [...map.values()].sort((a, b) => (b.latestDate > a.latestDate ? 1 : -1));
      }

      export async function loadPosts() {
        try {
          const d = await apiFetch('/api/admin/posts');
          if (!d.ok) throw new Error(d.error || '加载失败');
          state.postsRaw = d.items || [];
          state.postsViewsMeta = d.views_meta || null;
          renderHomeBlogNote();
          if (state.page === 'blog') renderBlogList();
        } catch (err) {
          document.getElementById('blog-posts-list').innerHTML = `<div class="empty">加载失败：${esc(err.message)}</div>`;
        }
      }

      function renderBlogList() {
        const groups = groupPostsBySlug(state.postsRaw);
        const q = document.getElementById('blog-search').value.trim().toLowerCase();
        const stFilter = document.getElementById('blog-filter-status').value;
        const sortBy = document.getElementById('blog-sort').value;

        const filtered = groups.filter(g => {
          if (stFilter === 'all_pub' && g.publishedCount < 8) return false;
          if (stFilter === 'has_draft' && g.publishedCount >= 8) return false;
          if (!q) return true;
          const titles = Object.values(g.byLang).map(x => (x.title || '') + ' ' + (x.title_zh || '')).join(' ');
          return g.slug.toLowerCase().includes(q) || titles.toLowerCase().includes(q);
        });
        const slugViews = g => {
          const any = Object.values(g.byLang).find(x => x.views_slug);
          return any ? any.views_slug : null;
        };
        if (sortBy === 'views30') filtered.sort((a, b) => ((slugViews(b) || {}).pv_30d || 0) - ((slugViews(a) || {}).pv_30d || 0));
        else if (sortBy === 'views_total') filtered.sort((a, b) => ((slugViews(b) || {}).pv_total || 0) - ((slugViews(a) || {}).pv_total || 0));

        const vm = state.postsViewsMeta;
        document.getElementById('blog-count-label').textContent =
          `共 ${filtered.length} 篇文章（${state.postsRaw.length} 个语言版本）` +
          (vm && vm.since ? ` · 访问量统计自 ${vm.since}${vm.truncated ? '（数据较多，仅统计最近记录）' : ''}` : '');

        const el = document.getElementById('blog-posts-list');
        if (!filtered.length) {
          el.innerHTML = `<div class="empty">
            <svg class="i"><use href="#i-pen"/></svg>
            <strong>暂无符合条件的博客文章</strong>
            <p style="margin:4px 0 0">点击右上角「写新文章」即可开始写作。</p>
          </div>`;
          return;
        }

        el.innerHTML = filtered.map(g => {
          const primary = g.byLang.en || g.byLang.zh || Object.values(g.byLang)[0];
          const title = primary ? primary.title : g.slug;
          // 中文标题：优先中文版文章标题，其次手动填写的中文标题
          const zhPost = g.byLang.zh;
          const manualZh = Object.values(g.byLang).map(x => (x.title_zh || '').trim()).find(Boolean) || '';
          const zhTitle = (zhPost && zhPost.title) ? zhPost.title : manualZh;
          const zhLine = zhTitle
            ? `<div class="post-zh">中文：${esc(zhTitle)}${zhPost && zhPost.title ? '' : '（后台标注）'}</div>`
            : ``;
          const pubLabel = g.firstPublishedAt ? `发布于 ${fmtTimeShort(g.firstPublishedAt)}` : '尚未发布';
          const updLabel = g.lastUpdatedAt ? `最近更新 ${fmtTimeShort(g.lastUpdatedAt)}` : '';
          let statusNote = '';
          if (g.publishedCount === 8) statusNote = `${pubLabel} · 8 种语言已全部上线`;
          else if (g.publishedCount === 0) statusNote = `全部为草稿（${g.draftCount} 种语言）`;
          else {
            const missingCnt = 8 - g.publishedCount - g.draftCount;
            const parts = [`已发布 ${g.publishedCount} 种语言`];
            if (g.draftCount > 0) parts.push(`${g.draftCount} 种还是草稿`);
            if (missingCnt > 0) parts.push(`${missingCnt} 种待补`);
            statusNote = `${pubLabel} · ${parts.join('，')}`;
          }
          if (updLabel) statusNote += ` · ${updLabel}`;
          // 访问量 / 谷歌状态 / 咨询动作（主题级，8 语言合并）
          const anyItem = Object.values(g.byLang)[0] || {};
          const vs = slugViews(g);
          const gc = anyItem.google_crawl;
          const ia = anyItem.intent_actions;
          const gsc = anyItem.gsc;
          const statBadges = [];
          if (vs) {
            statBadges.push(`<span title="真人浏览次数，8 种语言合并，已排除爬虫/机房流量；访客按天计算。近30天 ${vs.uv_30d} 访客，累计 ${vs.uv_total} 访客">近30天 ${vs.pv_30d} 次 · 累计 ${vs.pv_total} 次</span>`);
          }
          if (gc) {
            statBadges.push(gc.count > 0
              ? `<span class="good" title="谷歌搜索爬虫来读过这篇文章，不等于已收录到搜索结果">谷歌：已抓取（最近 ${esc(gc.last_day)}，共 ${gc.count} 次）</span>`
              : `<span class="warn" title="统计期内没看到谷歌搜索爬虫访问这篇文章；新文章通常要等几天">谷歌：未见抓取记录</span>`);
          }
          if (gsc) {
            statBadges.push(gsc.impressions > 0
              ? `<span class="good" title="数据来自 Google Search Console：已出现在谷歌搜索结果里">谷歌搜索：已收录有展现 ${gsc.impressions} 次 · 点击 ${gsc.clicks} 次 · 平均排名 ${gsc.avg_position}</span>`
              : `<span title="Search Console 里暂无这篇的展现数据：可能未收录，或收录了但还没被搜到">谷歌搜索：暂无展现数据</span>`);
          }
          if (ia && ia.count > 0) {
            statBadges.push(`<span class="good" title="读者在这篇文章页点了 WhatsApp/邮箱/电话或开始填询价表">带来咨询动作 ${ia.count} 次</span>`);
          }
          const statsLine = statBadges.length ? `<div class="post-stats">${statBadges.join('')}</div>` : '';

          const viewPost = (g.byLang.en && g.byLang.en.status === 'published' && g.byLang.en)
            || Object.values(g.byLang).find(x => x.status === 'published')
            || primary;
          const viewHref = viewPost
            ? postUrlPath(viewPost.slug, viewPost.lang) + (viewPost.status === 'published' ? '' : '?preview=1')
            : '#';

          const langTags = LANG_ORDER.map(lg => {
            const item = g.byLang[lg];
            if (item) {
              const cls = item.status === 'published' ? '' : 'draft';
              const tip = item.status === 'published'
                ? `${LANG_NAME[lg]}已发布，点击修改`
                : `${LANG_NAME[lg]}为草稿，点击编辑`;
              return `<button type="button" class="${cls}" data-edit-id="${item.id}" title="${esc(tip)}">${LANG_SHORT[lg]}</button>`;
            }
            return `<button type="button" class="missing" data-create-slug="${esc(g.slug)}" data-create-lang="${lg}" title="${esc(LANG_NAME[lg] + '尚未创建，点击新建')}">${LANG_SHORT[lg]}</button>`;
          }).join('');

          return `<div class="post">
            <div style="min-width:0">
              <div class="post-t">${esc(title)}</div>
              ${zhLine}
              <div class="post-m">${esc(statusNote)}</div>
              ${statsLine}
              <div class="langs">${langTags}</div>
            </div>
            <a class="btn sm" href="${esc(viewHref)}" target="_blank" rel="noopener">查看</a>
          </div>`;
        }).join('');

        el.querySelectorAll('[data-edit-id]').forEach(btn => {
          btn.addEventListener('click', () => openPostEditor(Number(btn.dataset.editId)));
        });
        el.querySelectorAll('[data-create-slug]').forEach(btn => {
          btn.addEventListener('click', () => {
            const slug = btn.dataset.createSlug;
            const lang = btn.dataset.createLang;
            const ref = state.postsRaw.find(x => x.slug === slug);
            const zhRef = state.postsRaw.find(x => x.slug === slug && x.lang === 'zh');
            openPostEditor(0, {
              slug,
              lang,
              title_zh: (zhRef && zhRef.title) || (ref && ref.title_zh) || '',
              cover_key: ref ? ref.cover_key : '',
              cover_alt: ref ? ref.cover_alt : '',
              tags: ref ? ref.tags : ''
            });
          });
        });
      }

      document.getElementById('blog-search').addEventListener('input', renderBlogList);
      document.getElementById('blog-filter-status').addEventListener('change', renderBlogList);
      document.getElementById('blog-sort').addEventListener('change', renderBlogList);
