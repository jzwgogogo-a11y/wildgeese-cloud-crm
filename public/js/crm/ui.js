// 获客线索：转义、提示条、请求、确认框、CSV 解析等通用小工具
// （从 crm.js 原样搬出，逻辑未改；文件长度规则见仓库根目录 AGENTS.md）

  export function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  export function toast(msg, isErr) {
    let el = document.getElementById("crm-toast");
    if (!el) {
      el = document.createElement("div");
      el.id = "crm-toast";
      el.style.cssText = "position:fixed;right:24px;bottom:24px;z-index:9999;padding:10px 16px;border-radius:10px;font-size:13px;font-weight:600;box-shadow:0 8px 24px rgba(15,23,42,.18);transition:opacity .2s;";
      document.body.appendChild(el);
    }
    el.style.background = isErr ? "#dc2626" : "#111827";
    el.style.color = "#ffffff";
    el.textContent = msg;
    el.style.opacity = "1";
    clearTimeout(el._t);
    el._t = setTimeout(() => { el.style.opacity = "0"; }, 3400);
  }

  export async function apiJson(url, opts) {
    const res = await fetch(url, opts);
    const text = await res.text().catch(() => "");
    let data = {};
    try { data = JSON.parse(text); } catch {}
    if (!res.ok || data.ok === false) {
      const snippet = text && !data.message ? text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 160) : "";
      const err = new Error(data.message || (data.detail ? `${data.error || "error"}：${data.detail}` : data.error) || (snippet ? `HTTP ${res.status}：${snippet}` : `HTTP ${res.status}（服务器未返回具体原因，请重试；若为发信失败请检查发信设置里的应用专用密码）`));
      err.code = data.error || "";
      err.status = res.status;
      throw err;
    }
    return data;
  }

  export function parseCsvText(text) {
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length < 2) return [];
    const splitRow = (line) => {
      const cols = [];
      let cur = "", inQ = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') {
          if (inQ && line[i + 1] === '"') { cur += '"'; i++; }
          else inQ = !inQ;
        } else if (ch === "," && !inQ) {
          cols.push(cur.trim()); cur = "";
        } else cur += ch;
      }
      cols.push(cur.trim());
      return cols;
    };
    const headers = splitRow(lines[0]).map((h) => h.toLowerCase());
    const idx = (...names) => headers.findIndex((h) => names.some((n) => h.includes(n)));
    const iComp = idx("company", "公司", "name");
    const iContact = idx("contact", "联系人");
    const iTitle = idx("title", "职位");
    const iEmail = idx("email", "邮箱");
    const iPhone = idx("phone", "电话");
    const iWeb = idx("website", "url", "官网");
    const iCountry = idx("country", "国家");
    const iType = idx("business", "type", "类型");
    const iChannel = idx("channel", "途径");
    const iNotes = idx("note", "remark", "备注");

    return lines.slice(1).map((line) => {
      const c = splitRow(line);
      return {
        company: iComp >= 0 ? c[iComp] : c[0],
        contact: iContact >= 0 ? c[iContact] : "",
        contact_title: iTitle >= 0 ? c[iTitle] : "",
        email: iEmail >= 0 ? c[iEmail] : "",
        phone: iPhone >= 0 ? c[iPhone] : "",
        website: iWeb >= 0 ? c[iWeb] : "",
        country: iCountry >= 0 ? c[iCountry] : "",
        business_type: iType >= 0 ? c[iType] : "",
        muse_channel: iChannel >= 0 ? c[iChannel] : "",
        notes: iNotes >= 0 ? c[iNotes] : "",
        source: "csv_import"
      };
    }).filter((r) => r.company);
  }


  // 自定义确认弹窗（替代原生 confirm，避免被浏览器/自动化静默取消）
  export function crmConfirm(message) {
    return new Promise((resolve) => {
      const bg = document.createElement("div");
      bg.className = "crm-modal-bg";
      bg.style.zIndex = "10000";
      bg.innerHTML = `
        <div class="crm-modal" style="max-width:440px">
          <h3 style="margin:0 0 10px">请确认</h3>
          <p style="font-size:13px;color:#374151;line-height:1.7;margin:0">${esc(message)}</p>
          <div style="margin-top:16px;display:flex;justify-content:flex-end;gap:8px">
            <button type="button" class="crm-btn" data-confirm-no>取消</button>
            <button type="button" class="crm-btn primary" data-confirm-yes>确认</button>
          </div>
        </div>`;
      document.getElementById("crm").appendChild(bg);
      const done = (v) => { bg.remove(); resolve(v); };
      bg.querySelector("[data-confirm-no]").onclick = () => done(false);
      bg.querySelector("[data-confirm-yes]").onclick = () => done(true);
      bg.addEventListener("click", (e) => { if (e.target === bg) done(false); });
    });
  }
