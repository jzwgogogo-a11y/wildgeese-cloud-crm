// 后台主页面：博客编辑器（富文本、封面、图片上传、发布）
// （从 index.html 原样搬出，逻辑未改；文件长度规则见仓库根目录 AGENTS.md）
import { esc, LANG_NAME, apiFetch, postUrlPath } from "./base.js";
import { showBlogList, loadPosts } from "./blog-list.js";

      /* ================= 4. 博客管理（按 slug 合并为一行） ================= */
      export const blogListView = document.getElementById('blog-list-view');
      export const blogEditView = document.getElementById('blog-edit-view');
      const rteEditor = document.getElementById('rte-editor');
      const rteSource = document.getElementById('rte-source');
      let isSourceMode = false;

      function getEditorHtml() {
        return isSourceMode ? rteSource.value : rteEditor.innerHTML;
      }
      function setEditorHtml(html) {
        rteEditor.innerHTML = html || '';
        rteSource.value = html || '';
      }
      function syncEditorDir(lang) {
        rteEditor.dir = lang === 'ar' ? 'rtl' : 'ltr';
      }
      function updateCoverPreview(key) {
        const wrap = document.getElementById('cover-preview-wrap');
        if (!key) {
          wrap.innerHTML = '';
          wrap.style.display = 'none';
          return;
        }
        const src = (key.startsWith('http') || key.startsWith('/')) ? key : ('/media/' + key);
        wrap.innerHTML = `<img class="cover-preview" src="${esc(src)}" alt="封面预览" width="128" height="72">`;
        wrap.style.display = 'inline-block';
      }
      function slugifyTitle(str) {
        return String(str || '')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/-+/g, '-')
          .replace(/^-|-$/g, '')
          .slice(0, 80);
      }
      function htmlToPlainText(html) {
        const tmp = document.createElement('div');
        tmp.innerHTML = html || '';
        return (tmp.textContent || '').replace(/\s+/g, ' ').trim();
      }

      export async function openPostEditor(id, prefill) {
        blogListView.style.display = 'none';
        blogEditView.style.display = 'block';
        document.getElementById('editor-status-msg').textContent = '';
        document.getElementById('editor-adv-box').removeAttribute('open');

        if (!id) {
          const lg = (prefill && prefill.lang) || 'en';
          document.getElementById('editor-heading').textContent = prefill ? `新建${LANG_NAME[lg] || lg}版本` : '写新文章';
          document.getElementById('post-id').value = '';
          document.getElementById('post-title').value = (prefill && prefill.title) || '';
          document.getElementById('post-title-zh').value = (prefill && prefill.title_zh) || '';
          document.getElementById('post-lang').value = lg;
          syncEditorDir(lg);
          document.getElementById('post-slug').value = (prefill && prefill.slug) || '';
          document.getElementById('post-tags').value = (prefill && prefill.tags) || '';
          document.getElementById('post-desc').value = '';
          document.getElementById('desc-len-hint').textContent = '0 / 160 字';
          document.getElementById('post-excerpt').value = '';
          document.getElementById('post-cover-key').value = (prefill && prefill.cover_key) || '';
          document.getElementById('post-cover-alt').value = (prefill && prefill.cover_alt) || '';
          updateCoverPreview((prefill && prefill.cover_key) || '');
          setEditorHtml('');
          document.getElementById('unpublish-post-btn').style.display = 'none';
          document.getElementById('delete-post-btn').style.display = 'none';
          return;
        }

        try {
          const d = await apiFetch('/api/admin/posts?id=' + id);
          if (!d.ok) throw new Error(d.error || '加载失败');
          const p = d.post;
          document.getElementById('editor-heading').textContent = `编辑文章（${LANG_NAME[p.lang] || p.lang}）`;
          document.getElementById('post-id').value = p.id;
          document.getElementById('post-title').value = p.title || '';
          document.getElementById('post-title-zh').value = p.title_zh || '';
          document.getElementById('post-lang').value = p.lang || 'en';
          syncEditorDir(p.lang || 'en');
          document.getElementById('post-slug').value = p.slug || '';
          document.getElementById('post-tags').value = p.tags || '';
          document.getElementById('post-desc').value = p.description || '';
          document.getElementById('desc-len-hint').textContent = (p.description || '').length + ' / 160 字';
          document.getElementById('post-excerpt').value = p.excerpt || '';
          document.getElementById('post-cover-key').value = p.cover_key || '';
          document.getElementById('post-cover-alt').value = p.cover_alt || '';
          updateCoverPreview(p.cover_key || '');
          setEditorHtml(p.body_html || '');
          document.getElementById('unpublish-post-btn').style.display = p.status === 'published' ? 'inline-flex' : 'none';
          document.getElementById('delete-post-btn').style.display = 'inline-flex';
        } catch (err) {
          alert('加载文章失败：' + err.message);
          showBlogList();
        }
      }

      async function savePost(targetStatus) {
        const id = Number(document.getElementById('post-id').value);
        const title = document.getElementById('post-title').value.trim();
        const lang = document.getElementById('post-lang').value;
        let slug = document.getElementById('post-slug').value.trim();
        const bodyHtml = getEditorHtml();

        if (!title) {
          alert('请先填写文章标题');
          return null;
        }
        // 自动补全高级设置里的空白字段
        if (!slug) {
          slug = slugifyTitle(title) || ('post-' + Date.now().toString(36));
          document.getElementById('post-slug').value = slug;
        }
        const plain = htmlToPlainText(bodyHtml);
        let desc = document.getElementById('post-desc').value.trim();
        if (!desc && plain) {
          desc = plain.slice(0, 155);
          document.getElementById('post-desc').value = desc;
          document.getElementById('desc-len-hint').textContent = desc.length + ' / 160 字';
        }
        let excerpt = document.getElementById('post-excerpt').value.trim();
        if (!excerpt && plain) {
          excerpt = plain.slice(0, 180);
          document.getElementById('post-excerpt').value = excerpt;
        }
        let coverAlt = document.getElementById('post-cover-alt').value.trim();
        const coverKey = document.getElementById('post-cover-key').value.trim();
        if (!coverAlt && coverKey) {
          coverAlt = title;
          document.getElementById('post-cover-alt').value = coverAlt;
        }

        const payload = {
          id: id || undefined,
          title,
          title_zh: document.getElementById('post-title-zh').value.trim(),
          lang,
          slug,
          tags: document.getElementById('post-tags').value.trim(),
          description: desc,
          excerpt,
          cover_key: coverKey,
          cover_alt: coverAlt,
          body_html: bodyHtml,
          status: targetStatus
        };

        const msgEl = document.getElementById('editor-status-msg');
        msgEl.textContent = '正在保存...';
        try {
          const d = await apiFetch('/api/admin/posts', {
            method: id ? 'PUT' : 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
          });
          if (!d.ok) throw new Error(d.message || d.error);
          const p = d.post;
          document.getElementById('post-id').value = p.id;
          document.getElementById('editor-heading').textContent = `编辑文章（${LANG_NAME[p.lang] || p.lang}）`;
          document.getElementById('unpublish-post-btn').style.display = p.status === 'published' ? 'inline-flex' : 'none';
          document.getElementById('delete-post-btn').style.display = 'inline-flex';
          const urlPath = postUrlPath(p.slug, p.lang);
          msgEl.innerHTML = (p.status === 'published' ? '已发布上线。' : '草稿已保存。') +
            ` <a href="${esc(urlPath)}${p.status === 'published' ? '' : '?preview=1'}" target="_blank" rel="noopener" style="color:var(--brand)">打开文章页</a>`;
          return p;
        } catch (err) {
          msgEl.textContent = '';
          alert('保存失败：' + err.message);
          return null;
        }
      }

      document.getElementById('new-post-btn').addEventListener('click', () => openPostEditor(0));
      document.getElementById('back-to-posts-btn').addEventListener('click', () => { showBlogList(); loadPosts(); });
      document.getElementById('save-draft-btn').addEventListener('click', () => savePost('draft'));
      document.getElementById('publish-post-btn').addEventListener('click', () => savePost('published'));
      document.getElementById('post-lang').addEventListener('change', e => syncEditorDir(e.target.value));
      document.getElementById('post-cover-key').addEventListener('input', e => updateCoverPreview(e.target.value.trim()));
      document.getElementById('post-desc').addEventListener('input', e => {
        document.getElementById('desc-len-hint').textContent = e.target.value.length + ' / 160 字';
      });
      document.getElementById('gen-slug-btn').addEventListener('click', () => {
        const s = slugifyTitle(document.getElementById('post-title').value);
        if (s) document.getElementById('post-slug').value = s;
      });
      document.getElementById('post-title').addEventListener('blur', () => {
        const slugInput = document.getElementById('post-slug');
        if (!slugInput.value.trim() && document.getElementById('post-lang').value === 'en') {
          slugInput.value = slugifyTitle(document.getElementById('post-title').value);
        }
      });

      document.getElementById('unpublish-post-btn').addEventListener('click', async () => {
        const id = Number(document.getElementById('post-id').value);
        if (!id) return;
        const d = await apiFetch(`/api/admin/posts/${id}/publish`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'draft' })
        });
        if (d.ok) {
          document.getElementById('unpublish-post-btn').style.display = 'none';
          document.getElementById('editor-status-msg').textContent = '已撤回为草稿。';
        }
      });

      document.getElementById('delete-post-btn').addEventListener('click', async () => {
        const id = Number(document.getElementById('post-id').value);
        if (!id || !confirm('确定删除这篇语言版本的文章吗？删除后无法恢复。')) return;
        const d = await apiFetch(`/api/admin/posts?id=${id}`, { method: 'DELETE' });
        if (d.ok) { showBlogList(); loadPosts(); }
      });

      document.getElementById('preview-post-btn').addEventListener('click', async () => {
        const currentId = Number(document.getElementById('post-id').value);
        const p = currentId
          ? { slug: document.getElementById('post-slug').value.trim(), lang: document.getElementById('post-lang').value }
          : await savePost('draft');
        if (!p || !p.slug) return;
        window.open(`${postUrlPath(p.slug, p.lang)}?preview=1`, '_blank', 'noopener');
      });

      // 富文本工具栏与图片上传压缩
      document.getElementById('toggle-source-btn').addEventListener('click', () => {
        if (!isSourceMode) {
          rteSource.value = rteEditor.innerHTML;
          rteEditor.style.display = 'none';
          rteSource.style.display = 'block';
          isSourceMode = true;
        } else {
          rteEditor.innerHTML = rteSource.value;
          rteSource.style.display = 'none';
          rteEditor.style.display = 'block';
          isSourceMode = false;
        }
      });

      rteEditor.addEventListener('paste', e => {
        const html = e.clipboardData && e.clipboardData.getData('text/html');
        if (!html) return;
        e.preventDefault();
        const doc = new DOMParser().parseFromString(html, 'text/html');
        doc.querySelectorAll('script, style, meta, link').forEach(n => n.remove());
        const allowed = new Set(['P', 'BR', 'H2', 'H3', 'H4', 'H5', 'STRONG', 'B', 'EM', 'I', 'UL', 'OL', 'LI', 'BLOCKQUOTE', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TH', 'TD', 'A', 'IMG']);
        doc.body.querySelectorAll('*').forEach(el => {
          Array.from(el.attributes).forEach(attr => {
            const an = attr.name.toLowerCase();
            if (el.tagName === 'A' && an === 'href') return;
            if (el.tagName === 'IMG' && (an === 'src' || an === 'alt')) return;
            el.removeAttribute(attr.name);
          });
          if (!allowed.has(el.tagName)) el.replaceWith(...el.childNodes);
        });
        document.execCommand('insertHTML', false, doc.body.innerHTML);
      });

      document.querySelectorAll('.rte-btn[data-cmd]').forEach(btn => {
        btn.addEventListener('click', () => {
          if (isSourceMode) return;
          rteEditor.focus();
          document.execCommand(btn.dataset.cmd, false, btn.dataset.val || null);
        });
      });

      document.getElementById('rte-link-btn').addEventListener('click', () => {
        if (isSourceMode) return;
        const url = prompt('输入链接网址（如 /Contact 或 https://...）：', '/Contact');
        if (url) {
          rteEditor.focus();
          document.execCommand('createLink', false, url);
        }
      });

      async function compressImageToWebp(file, maxEdge, quality) {
        return new Promise((resolve, reject) => {
          const img = new Image();
          img.onload = () => {
            let w = img.naturalWidth || img.width;
            let h = img.naturalHeight || img.height;
            if (w > maxEdge || h > maxEdge) {
              if (w >= h) { h = Math.round(h * maxEdge / w); w = maxEdge; }
              else { w = Math.round(w * maxEdge / h); h = maxEdge; }
            }
            const canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = h;
            canvas.getContext('2d').drawImage(img, 0, 0, w, h);
            canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('图片压缩失败')), 'image/webp', quality || 0.82);
          };
          img.onerror = () => reject(new Error('无法读取图片'));
          img.src = URL.createObjectURL(file);
        });
      }

      async function uploadBlob(blob, key) {
        const fd = new FormData();
        fd.append('file', blob, key.split('/').pop());
        fd.append('key', key);
        const d = await apiFetch('/api/admin/media', { method: 'POST', body: fd });
        if (!d.ok) throw new Error(d.message || d.error || '上传失败');
        return d;
      }

      document.getElementById('upload-cover-btn').addEventListener('click', () => {
        document.getElementById('cover-file-input').click();
      });

      document.getElementById('cover-file-input').addEventListener('change', async e => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        const btn = document.getElementById('upload-cover-btn');
        btn.disabled = true;
        btn.textContent = '压缩上传中...';
        try {
          const datePrefix = new Date().toISOString().slice(0, 10);
          const slugPart = (document.getElementById('post-slug').value.trim() || 'post') + '-' + Date.now().toString(36);
          const mainKey = `${datePrefix}/${slugPart}.webp`;
          const thumbKey = `${datePrefix}/${slugPart}-800.webp`;
          await uploadBlob(await compressImageToWebp(file, 1600, 0.82), mainKey);
          await uploadBlob(await compressImageToWebp(file, 800, 0.82), thumbKey);
          document.getElementById('post-cover-key').value = mainKey;
          updateCoverPreview(mainKey);
        } catch (err) {
          alert('封面上传失败：' + err.message);
        } finally {
          btn.disabled = false;
          btn.innerHTML = '<svg class="i"><use href="#i-upload"/></svg>上传封面图';
          e.target.value = '';
        }
      });

      document.getElementById('rte-img-btn').addEventListener('click', () => {
        document.getElementById('body-img-input').click();
      });

      document.getElementById('body-img-input').addEventListener('change', async e => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        const alt = prompt('输入图片说明（可留空）：', '') || '';
        try {
          const datePrefix = new Date().toISOString().slice(0, 10);
          const key = `${datePrefix}/img-${Date.now().toString(36)}.webp`;
          const out = await uploadBlob(await compressImageToWebp(file, 1600, 0.82), key);
          const imgHtml = `<img src="${out.url}" alt="${esc(alt)}" class="img-fluid rounded-3 my-3" loading="lazy" decoding="async">`;
          if (isSourceMode) rteSource.value += '\n' + imgHtml;
          else { rteEditor.focus(); document.execCommand('insertHTML', false, imgHtml); }
        } catch (err) {
          alert('插入图片失败：' + err.message);
        } finally {
          e.target.value = '';
        }
      });
