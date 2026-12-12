// 后台主页面：询盘列表与详情
// （从 index.html 原样搬出，逻辑未改；文件长度规则见仓库根目录 AGENTS.md）
import { apiFetch, state, esc, parseInquiryPage, buildMailtoHref, buildWaHref, countryText, fmtTimeShort, friendlyPageName, LANG_NAME, fmtDateFull } from "./base.js";
import { renderHome } from "./nav-home.js";

      /* ================= 2. 询盘页 ================= */
      export async function loadInquiries() {
        try {
          const d = await apiFetch('/api/admin/inquiries');
          if (!d.ok) throw new Error(d.error || '加载失败');
          state.inquiriesAll = d.items || [];

          // 如果默认停在“待回复”但目前 0 条待回复且有其他询盘，切到“全部”
          const newCnt = state.inquiriesAll.filter(x => x.status === 'new').length;
          if (state.inqStatusFilter === 'new' && newCnt === 0 && state.inquiriesAll.length > 0) {
            state.inqStatusFilter = 'all';
          }
          renderHome();
          if (state.page === 'inq') renderInquiriesPage();
        } catch (err) {
          document.getElementById('home-inq-list').innerHTML = `<div class="empty">询盘加载失败：${esc(err.message)}</div>`;
        }
      }

      export function renderInquiriesPage() {
        const all = state.inquiriesAll;
        const cNew = all.filter(x => x.status === 'new').length;
        const cRep = all.filter(x => x.status === 'replied').length;
        const cSpam = all.filter(x => x.status === 'spam').length;

        document.getElementById('cnt-inq-new').textContent = cNew;
        document.getElementById('cnt-inq-replied').textContent = cRep;
        document.getElementById('cnt-inq-spam').textContent = cSpam;
        document.getElementById('cnt-inq-all').textContent = all.length;

        document.querySelectorAll('#inq-seg button').forEach(b => {
          b.classList.toggle('on', b.dataset.status === state.inqStatusFilter);
        });

        const csvParams = new URLSearchParams({ format: 'csv' });
        if (state.inqStatusFilter && state.inqStatusFilter !== 'all') csvParams.set('status', state.inqStatusFilter);
        if (state.inqQuery) csvParams.set('q', state.inqQuery);
        document.getElementById('inq-csv-btn').href = '/api/admin/inquiries?' + csvParams.toString();

        const q = state.inqQuery.toLowerCase();
        const filtered = all.filter(item => {
          if (state.inqStatusFilter !== 'all' && item.status !== state.inqStatusFilter) return false;
          if (!q) return true;
          return [item.name, item.email, item.phone, item.message, item.note, item.page]
            .some(v => String(v || '').toLowerCase().includes(q));
        });

        document.getElementById('inq-summary-text').textContent = `当前显示 ${filtered.length} 条`;

        const container = document.getElementById('inq-container');
        if (!filtered.length) {
          const emptyMsg = state.inqQuery
            ? '没有找到匹配的询盘，请换个关键词试试。'
            : state.inqStatusFilter === 'new'
              ? '目前没有待回复的询盘，所有客户都已经处理完了。'
              : '这个分类下还没有询盘记录。';
          container.innerHTML = `<div class="panel"><div class="panel-b">
            <div class="empty">
              <svg class="i"><use href="#i-inbox"/></svg>
              <strong>暂无询盘</strong>
              <p style="margin:4px 0 0">${esc(emptyMsg)}</p>
            </div>
          </div></div>`;
          return;
        }

        // 确保选中项有效；默认展开第一条
        if (!filtered.some(x => x.id === state.inqSelectedId)) {
          state.inqSelectedId = filtered[0].id;
        }
        const selected = filtered.find(x => x.id === state.inqSelectedId) || filtered[0];

        // 如果有多条，先展示简洁列表供切换；只有 1 条时直接展示详情
        let listHtml = '';
        if (filtered.length > 1) {
          listHtml = `<div class="panel" style="margin-bottom:18px"><div class="panel-b" style="padding-top:8px;padding-bottom:8px">
            ${filtered.map(item => {
              const initial = (String(item.name || '?').trim()[0] || '?').toUpperCase();
              const { cleanPage } = parseInquiryPage(item.page);
              const pill = item.status === 'new'
                ? '<span class="pill new"><span class="dot"></span>待回复</span>'
                : item.status === 'replied'
                  ? '<span class="pill done">已回复</span>'
                  : '<span class="pill gray">垃圾</span>';
              const mailHref = buildMailtoHref(item);
              const waHref = buildWaHref(item.phone);
              const isSel = item.id === selected.id ? 'selected' : '';
              return `<div class="inq clickable ${isSel}" data-select-inq="${item.id}">
                <div class="avatar">${esc(initial)}</div>
                <div style="min-width:0">
                  <div class="inq-name">${esc(item.name || '未留姓名')}${pill}</div>
                  <div class="inq-meta">${esc(countryText(item.ip_country))} · ${esc(fmtTimeShort(item.created_at))} · 来自「${esc(friendlyPageName(cleanPage))}」</div>
                  <div class="inq-msg">${esc(item.message || '')}</div>
                </div>
                <div class="acts" onclick="event.stopPropagation()">
                  <a class="btn ${item.status === 'new' ? 'primary' : ''} sm" href="${esc(mailHref)}"><svg class="i"><use href="#i-mail"/></svg>回邮件</a>
                  ${waHref ? `<a class="btn sm" href="${esc(waHref)}" target="_blank" rel="noopener"><svg class="i"><use href="#i-chat"/></svg>WhatsApp</a>` : ''}
                </div>
              </div>`;
            }).join('')}
          </div></div>`;
        }

        const selInit = (String(selected.name || '?').trim()[0] || '?').toUpperCase();
        const { cleanPage, source } = parseInquiryPage(selected.page);
        const selPill = selected.status === 'new'
          ? '<span class="pill new"><span class="dot"></span>待回复</span>'
          : selected.status === 'replied'
            ? '<span class="pill done">已回复</span>'
            : '<span class="pill gray">垃圾</span>';
        const selMail = buildMailtoHref(selected);
        const selWa = buildWaHref(selected.phone);
        const langLabel = LANG_NAME[selected.lang] ? `${LANG_NAME[selected.lang]}页面` : (selected.lang || '英文页面');

        const detailHtml = `<div class="detail">
          <div class="panel">
            <div class="panel-b" style="padding-top:20px">
              <div class="inq" style="border:0;padding-top:0">
                <div class="avatar">${esc(selInit)}</div>
                <div>
                  <div class="inq-name">${esc(selected.name || '未留姓名')} ${selPill}</div>
                  <div class="inq-meta">${esc(fmtTimeShort(selected.created_at))} · ${esc(countryText(selected.ip_country))} · ${esc(langLabel)}</div>
                </div>
                <div class="acts">
                  <a class="btn primary" href="${esc(selMail)}"><svg class="i"><use href="#i-mail"/></svg>回邮件</a>
                  ${selWa ? `<a class="btn" href="${esc(selWa)}" target="_blank" rel="noopener"><svg class="i"><use href="#i-chat"/></svg>WhatsApp</a>` : ''}
                </div>
              </div>
              <div class="msg">${esc(selected.message || '（未填写留言内容）')}</div>
            </div>
          </div>

          <div class="panel">
            <div class="panel-b" style="padding-top:20px">
              <h3>客户信息</h3>
              <dl class="facts">
                <dt>邮箱</dt><dd><a href="mailto:${esc(selected.email || '')}">${esc(selected.email || '未填写')}</a></dd>
                <dt>电话</dt><dd>${selected.phone ? `<a href="tel:${esc(selected.phone)}">${esc(selected.phone)}</a>` : '未填写'}</dd>
                <dt>来自</dt><dd>${esc(source)}</dd>
                <dt>提交页面</dt><dd>${esc(friendlyPageName(cleanPage))} <span class="muted">(${esc(cleanPage)})</span></dd>
                <dt>提交时间</dt><dd>${esc(fmtDateFull(selected.created_at))}</dd>
                <dt>负责人</dt><dd><select id="inq-owner-sel" data-id="${selected.id}">
                  <option value="" ${!selected.owner ? 'selected' : ''}>未分配</option>
                  ${['蒋子文','陈波含'].map(n => `<option value="${n}" ${selected.owner === n ? 'selected' : ''}>${n}</option>`).join('')}
                </select></dd>
                <dt>首次回复</dt><dd>${selected.first_replied_at ? esc(fmtDateFull(selected.first_replied_at)) : '尚未回复'}</dd>
                <dt>线索库</dt><dd>${selected.lead_id ? '已转入线索库' : `<button type="button" class="btn sm" id="inq-convert-btn" data-id="${selected.id}">转入线索库</button>`}</dd>
              </dl>

              <div class="lbl">处理状态</div>
              <div class="status3" id="inq-status-btns" data-id="${selected.id}">
                <button type="button" data-st="new" class="${selected.status === 'new' ? 'on' : ''}">待回复</button>
                <button type="button" data-st="replied" class="${selected.status === 'replied' ? 'on' : ''}">已回复</button>
                <button type="button" data-st="spam" class="${selected.status === 'spam' ? 'on' : ''}">垃圾</button>
              </div>

              <div class="lbl">跟进备注 <span class="tip" title="只有你能看到，客户看不到">?</span></div>
              <textarea class="note-box" id="inq-note-input" placeholder="例如：已发报价，周五再跟进">${esc(selected.note || '')}</textarea>
              <div class="save-row">
                <span class="save-hint" id="inq-save-hint"></span>
                <button type="button" class="btn primary sm" id="inq-save-note-btn" data-id="${selected.id}">保存备注</button>
              </div>
            </div>
          </div>
        </div>`;

        container.innerHTML = listHtml + detailHtml;

        container.querySelectorAll('[data-select-inq]').forEach(row => {
          row.addEventListener('click', () => {
            state.inqSelectedId = Number(row.dataset.selectInq);
            renderInquiriesPage();
          });
        });

        container.querySelectorAll('#inq-status-btns button').forEach(btn => {
          btn.addEventListener('click', async () => {
            const id = Number(document.getElementById('inq-status-btns').dataset.id);
            const newSt = btn.dataset.st;
            const noteVal = document.getElementById('inq-note-input').value;
            const hint = document.getElementById('inq-save-hint');
            hint.textContent = '正在更新状态...';
            try {
              const out = await apiFetch('/api/admin/inquiries', {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ id, status: newSt, note: noteVal })
              });
              if (!out.ok) throw new Error(out.error || '更新失败');
              const target = state.inquiriesAll.find(x => x.id === id);
              if (target) {
                target.status = newSt;
                target.note = noteVal;
              }
              hint.textContent = '状态已更新';
              renderHome();
              renderInquiriesPage();
            } catch (e) {
              hint.textContent = '';
              alert('状态更新失败：' + e.message);
            }
          });
        });

        const ownerSel = document.getElementById('inq-owner-sel');
        if (ownerSel) ownerSel.addEventListener('change', async () => {
          try {
            await apiFetch('/api/admin/inquiries', { method: 'PUT', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ id: Number(ownerSel.dataset.id), owner: ownerSel.value }) });
            const t = state.inquiriesAll.find(x => x.id === Number(ownerSel.dataset.id));
            if (t) t.owner = ownerSel.value;
          } catch (e) { alert('负责人保存失败：' + e.message); }
        });
        const convBtn = document.getElementById('inq-convert-btn');
        if (convBtn) convBtn.addEventListener('click', async () => {
          convBtn.disabled = true;
          try {
            const out = await apiFetch('/api/admin/inquiries', { method: 'POST', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ id: Number(convBtn.dataset.id), action: 'convert' }) });
            if (!out.ok) throw new Error(out.error || '转入失败');
            const t = state.inquiriesAll.find(x => x.id === Number(convBtn.dataset.id));
            if (t) t.lead_id = out.leadId;
            alert(out.existed ? '该客户已在线索库中，已关联' : '已转入线索库');
            renderInquiriesPage();
          } catch (e) { alert('转入失败：' + e.message); convBtn.disabled = false; }
        });

        document.getElementById('inq-save-note-btn').addEventListener('click', async function () {
          const id = Number(this.dataset.id);
          const noteVal = document.getElementById('inq-note-input').value;
          const hint = document.getElementById('inq-save-hint');
          this.disabled = true;
          hint.textContent = '正在保存...';
          try {
            const out = await apiFetch('/api/admin/inquiries', {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ id, note: noteVal })
            });
            if (!out.ok) throw new Error(out.error || '保存失败');
            const target = state.inquiriesAll.find(x => x.id === id);
            if (target) target.note = noteVal;
            hint.textContent = '备注已保存';
          } catch (e) {
            hint.textContent = '';
            alert('保存失败：' + e.message);
          } finally {
            this.disabled = false;
          }
        });
      }

      document.querySelectorAll('#inq-seg button').forEach(btn => {
        btn.addEventListener('click', () => {
          state.inqStatusFilter = btn.dataset.status;
          renderInquiriesPage();
        });
      });
      document.getElementById('inq-search-btn').addEventListener('click', () => {
        state.inqQuery = document.getElementById('inq-q').value.trim();
        renderInquiriesPage();
      });
      document.getElementById('inq-q').addEventListener('keydown', e => {
        if (e.key === 'Enter') {
          state.inqQuery = e.target.value.trim();
          renderInquiriesPage();
        }
      });
