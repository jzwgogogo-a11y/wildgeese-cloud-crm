// 后台主页面：订阅用户列表与评分规则加载
// （从 index.html 原样搬出，逻辑未改；文件长度规则见仓库根目录 AGENTS.md）
import { apiFetch, state, esc, LANG_NAME, friendlyPageName, fmtDateFull } from "./base.js";

      /* ================= 5. 订阅页 ================= */
      export async function loadSubscribers() {
        const q = document.getElementById('sub-q').value.trim();
        const params = new URLSearchParams();
        if (q) params.set('q', q);
        const subStatus = document.getElementById('sub-status-sel').value;
        if (subStatus) params.set('status', subStatus);
        const csvParams = new URLSearchParams(params);
        csvParams.set('format', 'csv');
        document.getElementById('sub-csv-btn').href = '/api/admin/subscribers?' + csvParams.toString();

        const listEl = document.getElementById('sub-list');
        try {
          const d = await apiFetch('/api/admin/subscribers?' + params.toString());
          if (!d.ok) throw new Error(d.error || '加载失败');
          const items = d.items || [];
          state.subscribers = items;
          if (!items.length) {
            listEl.innerHTML = `<div class="empty" style="padding:44px 20px">
              <svg class="i" style="width:36px;height:36px"><use href="#i-mail"/></svg>
              <strong>${q ? '没有找到匹配的订阅邮箱' : '还没有人订阅'}</strong>
              <p style="margin:4px 0 0">${q ? '请换个关键词试试。' : '有人在网站底部留下邮箱后，会出现在这里。'}</p>
            </div>`;
            return;
          }
          listEl.innerHTML = `<div class="table-wrap"><table class="tbl">
            <thead><tr><th>邮箱</th><th>语言</th><th>来源页面</th><th>状态</th><th>订阅时间</th><th>操作</th></tr></thead>
            <tbody>${items.map(item => `<tr>
              <td><a href="mailto:${esc(item.email)}" style="color:var(--brand);text-decoration:none;font-weight:600">${esc(item.email)}</a></td>
              <td>${esc(LANG_NAME[item.lang] || item.lang || '英文')}</td>
              <td>${esc(friendlyPageName(item.page || '/'))}</td>
              <td><span class="pill done">${esc(item.status === 'active' || !item.status ? '有效' : item.status)}</span></td>
              <td class="muted">${esc(fmtDateFull(item.created_at))}</td>
              <td>${item.lead_id ? '<span class="pill done">已转线索</span>' : `<button type="button" class="btn sm" data-sub-convert="${item.id}">转线索</button>`}
              ${item.status !== 'unsubscribed' ? `<button type="button" class="btn sm" data-sub-unsub="${item.id}">退订</button>` : ''}</td>
            </tr>`).join('')}</tbody>
          </table></div>
          ${d.pagination && d.pagination.truncated ? `<p class="muted">已显示前 ${items.length} 条 / 共 ${d.pagination.totalFiltered} 条，请用搜索缩小范围。</p>` : ''}`;
          listEl.querySelectorAll('[data-sub-convert]').forEach(b => b.addEventListener('click', async () => {
            b.disabled = true;
            try {
              const out = await apiFetch('/api/admin/subscribers', { method: 'PUT', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ id: Number(b.dataset.subConvert), action: 'convert' }) });
              if (!out.ok) throw new Error(out.error || '转入失败');
              alert(out.existed ? '该邮箱已在线索库中，已关联' : '已转入线索库');
              loadSubscribers();
            } catch (e) { alert('转入失败：' + e.message); b.disabled = false; }
          }));
          listEl.querySelectorAll('[data-sub-unsub]').forEach(b => b.addEventListener('click', async () => {
            if (!confirm('确认将该邮箱标为已退订？')) return;
            try {
              await apiFetch('/api/admin/subscribers', { method: 'PUT', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ id: Number(b.dataset.subUnsub), status: 'unsubscribed' }) });
              loadSubscribers();
            } catch (e) { alert('操作失败：' + e.message); }
          }));
        } catch (err) {
          listEl.innerHTML = `<div class="empty">加载失败：${esc(err.message)}</div>`;
        }
      }

      document.getElementById('sub-search-btn').addEventListener('click', loadSubscribers);
      document.getElementById('sub-status-sel').addEventListener('change', loadSubscribers);
      document.getElementById('sub-q').addEventListener('keydown', e => { if (e.key === 'Enter') loadSubscribers(); });

      // 设置页的评分规则文字跟后端评分表走（唯一来源 functions/api/_scoring_rules.js）
      function applyScoreRules(r) {
        if (!r || !(Number(r.keyThreshold) > 0)) return;
        document.querySelectorAll('[data-score-key]').forEach(x => { x.textContent = String(r.keyThreshold); });
        if (r.grades && r.grades.S) document.querySelectorAll('[data-score-s]').forEach(x => { x.textContent = String(r.grades.S); });
        const sum = document.getElementById('score-rules-summary');
        if (sum && r.summary) sum.textContent = r.summary;
      }

      export async function loadPipeline() {
        try {
          const d = await apiFetch('/api/admin/leads?limit=1');
          const el = document.getElementById('home-pipeline');
          if (!el || !d.ok) return;
          const pipe = d.pipeline || [];
          const total = pipe.reduce((a, x) => a + Number(x.n || 0), 0);
          el.innerHTML = total
            ? `<b>高意向管道</b>：${total} 家`
            : `<b>高意向管道</b>：暂无`;
          applyScoreRules(d.scoreRules);
        } catch {}
      }
