// 获客线索：模块样式注入
// （从 crm.js 原样搬出，逻辑未改；文件长度规则见仓库根目录 AGENTS.md）

  export function injectStyles() {
    if (document.getElementById("crm-inline-css")) return;
    const style = document.createElement("style");
    style.id = "crm-inline-css";
    style.textContent = `
      #crm .crm-stat-click { cursor:pointer; transition:background .15s, box-shadow .15s; border-radius:8px; }
      #crm .crm-stat-click:hover { background:#f9fafb; }
      #crm .crm-stat-click.on { background:#fff7ed; box-shadow:inset 0 0 0 1.5px #ea580c; }
      #crm .crm-tabs { display:flex; gap:8px; margin-bottom:16px; flex-wrap:wrap; }
      #crm .crm-tab { padding:8px 14px; border-radius:9px; border:1px solid #e5e7eb; background:#fff; color:#4b5563; font-size:13px; font-weight:600; cursor:pointer; }
      #crm .crm-tab.on { background:var(--brand,#bd4402); border-color:var(--brand,#bd4402); color:#fff; }
      #crm .crm-bar { display:flex; gap:8px; flex-wrap:wrap; align-items:center; margin-bottom:14px; }
      #crm .crm-bar input, #crm .crm-bar select { height:36px; padding:0 10px; border:1px solid #e5e7eb; border-radius:8px; font-size:13px; background:#fff; }
      #crm .crm-bar input { min-width:200px; flex:1; max-width:300px; }
      #crm .crm-table-wrap { overflow-x:auto; background:#fff; border:1px solid #e5e7eb; border-radius:12px; }
      #crm table { width:100%; border-collapse:collapse; font-size:13px; }
      #crm th { text-align:left; padding:10px 12px; background:#f9fafb; color:#6b7280; font-weight:600; border-bottom:1px solid #e5e7eb; white-space:nowrap; }
      #crm td { padding:10px 12px; border-bottom:1px solid #f3f4f6; vertical-align:top; }
      #crm tr:hover td { background:#fafafa; }
      #crm .crm-pill { display:inline-block; padding:2px 8px; border-radius:999px; font-size:11px; font-weight:600; background:#f3f4f6; color:#374151; }
      #crm .crm-pill.warn { background:#fef3c7; color:#b45309; }
      #crm .crm-pill.info { background:#dbeafe; color:#1d4ed8; }
      #crm .crm-pill.done { background:#dcfce7; color:#15803d; }
      #crm .crm-pill.danger { background:#fee2e2; color:#b91c1c; }
      #crm .crm-pill.muted { background:#f3f4f6; color:#6b7280; }
      #crm .crm-tag { display:inline-block; padding:1px 6px; border-radius:5px; font-size:11px; background:#f1f5f9; color:#475569; margin:3px 4px 0 0; }
      #crm .crm-acts { display:flex; gap:6px; flex-wrap:wrap; }
      #crm .crm-btn { padding:6px 11px; border-radius:8px; border:1px solid #e5e7eb; background:#fff; color:#1f2937; font-size:12px; font-weight:600; cursor:pointer; }
      #crm .crm-btn:hover { background:#f9fafb; }
      #crm .crm-btn.primary { background:var(--brand,#bd4402); border-color:var(--brand,#bd4402); color:#fff; }
      #crm .crm-btn.primary:hover { background:var(--brand-hover,#a13a02); }
      #crm .crm-btn.danger { color:#dc2626; border-color:#fecaca; }
      #crm .crm-grid-2 { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:14px; }
      @media (max-width:920px) { #crm .crm-grid-2 { grid-template-columns:1fr; } }
      #crm .crm-card { background:#fff; border:1px solid #e5e7eb; border-radius:12px; padding:18px; }
      #crm .crm-card h3 { margin:0 0 6px; font-size:15px; color:#111827; }
      #crm .crm-card p.sub { margin:0 0 12px; font-size:12px; color:#6b7280; line-height:1.6; }
      #crm textarea.crm-ta, #crm input.crm-in, #crm select.crm-in { width:100%; box-sizing:border-box; padding:8px 10px; border:1px solid #e5e7eb; border-radius:8px; font-size:13px; font-family:inherit; background:#fff; }
      #crm .crm-modal-bg { position:fixed; inset:0; background:rgba(15,23,42,.45); z-index:9990; display:flex; align-items:center; justify-content:center; padding:16px; }
      #crm .crm-modal { width:min(980px,100%); max-height:92vh; overflow:auto; background:#fff; border-radius:14px; padding:20px; box-shadow:0 20px 60px rgba(15,23,42,.25); }
      #crm .crm-lang-bar { display:flex; gap:6px; flex-wrap:wrap; margin:10px 0 14px; }
      #crm .crm-lang-btn { padding:5px 10px; border-radius:999px; border:1px solid #e5e7eb; background:#fff; font-size:12px; font-weight:600; cursor:pointer; }
      #crm .crm-lang-btn.on { background:#111827; border-color:#111827; color:#fff; }
      #crm .crm-qbar { display:flex; gap:6px; flex-wrap:wrap; align-items:center; margin-bottom:12px; }
      #crm .crm-qchip { padding:5px 11px; border-radius:999px; border:1px solid #e5e7eb; background:#fff; color:#374151; font-size:12px; font-weight:600; cursor:pointer; }
      #crm .crm-qchip.on { background:#fff7ed; border-color:#ea580c; color:#c2410c; }
      #crm .crm-sort-seg { display:inline-flex; gap:4px; flex-wrap:wrap; align-items:center; }
      #crm .crm-sort-seg button { padding:5px 11px; border-radius:999px; border:1px solid #e5e7eb; background:#fff; color:#374151; font-size:12px; font-weight:600; cursor:pointer; }
      #crm .crm-sort-seg button.on { background:#111827; border-color:#111827; color:#fff; }
      #crm details.crm-more { position:relative; display:inline-block; }
      #crm details.crm-more > summary { list-style:none; cursor:pointer; padding:6px 11px; border-radius:8px; border:1px solid #e5e7eb; background:#fff; color:#1f2937; font-size:12px; font-weight:600; }
      #crm details.crm-more > summary::-webkit-details-marker { display:none; }
      #crm details.crm-more .crm-more-menu { position:absolute; right:0; top:calc(100% + 4px); z-index:50; display:flex; flex-direction:column; gap:4px; background:#fff; border:1px solid #e5e7eb; border-radius:10px; padding:6px; box-shadow:0 10px 30px rgba(15,23,42,.15); min-width:130px; }
      #crm details.crm-more .crm-more-menu .crm-btn { text-align:left; white-space:nowrap; }
      #crm details.crm-fold > summary { cursor:pointer; font-size:12px; color:#6b7280; font-weight:600; }
      @media (max-width:640px) { #crm .crm-bar input { min-width:0; max-width:none; } #crm details.crm-more .crm-more-menu { right:auto; left:0; } }
      #crm .crm-score-btn { border:0; cursor:pointer; display:inline-flex; align-items:center; gap:4px; padding:2px 9px; border-radius:999px; font-size:11px; font-weight:700; transition:transform .12s; }
      #crm .crm-score-btn:hover { transform:translateY(-1px); }
      #crm .crm-grade-s { background:#fae8ff; color:#86198f; border:1px solid #e879f9; }
      #crm .crm-grade-a { background:#fef3c7; color:#92400e; border:1px solid #fcd34d; }
      #crm .crm-grade-b { background:#eff6ff; color:#1d4ed8; border:1px solid #bfdbfe; }
      #crm .crm-grade-c { background:#f3f4f6; color:#6b7280; border:1px solid #e5e7eb; }
      #crm .crm-code { background:#f9fafb; border:1px solid #e5e7eb; border-radius:8px; padding:12px; font-size:12px; white-space:pre-wrap; word-break:break-word; font-family:ui-monospace,Consolas,monospace; max-height:320px; overflow:auto; }
      /* 自动化可视化流程图 */
      #crm .crm-flow-wrap { display:grid; grid-template-columns:repeat(5, minmax(0, 1fr)); gap:12px; align-items:stretch; margin:16px 0; position:relative; }
      @media (max-width:1180px) { #crm .crm-flow-wrap { grid-template-columns:repeat(2, minmax(0, 1fr)); } }
      @media (max-width:640px) { #crm .crm-flow-wrap { grid-template-columns:1fr; } }
      #crm .crm-flow-node { position:relative; background:#f8fafc; border:1px solid #e2e8f0; border-radius:12px; padding:14px 13px; display:flex; flex-direction:column; gap:6px; cursor:pointer; }
      #crm .crm-flow-node.highlight { background:#fff7ed; border-color:#fdba74; }
      #crm .crm-flow-step { font-size:11px; font-weight:700; letter-spacing:.04em; color:#bd4402; display:flex; align-items:center; justify-content:space-between; }
      #crm .crm-flow-title { font-size:16px; font-weight:700; color:#0f172a; line-height:1.35; }
      #crm .crm-flow-hint { font-size:11px; font-weight:600; color:#bd4402; }
      #crm .crm-flow-node .crm-flow-desc, #crm .crm-flow-node .crm-flow-badges { display:none; }
      #crm .crm-flow-node.open .crm-flow-desc { display:block; }
      #crm .crm-flow-node.open .crm-flow-badges { display:flex; }
      #crm .crm-flow-desc { font-size:12px; color:#475569; line-height:1.55; }
      #crm .crm-flow-badges { display:flex; flex-wrap:wrap; gap:4px; margin-top:auto; padding-top:6px; }
      #crm .crm-flow-badge { font-size:11px; padding:2px 7px; border-radius:6px; background:#fff; border:1px solid #e2e8f0; color:#334155; font-weight:600; }
      #crm .crm-flow-arrow { position:absolute; right:-11px; top:50%; transform:translateY(-50%); width:20px; height:20px; border-radius:999px; background:#fff; border:1px solid #cbd5e1; color:#bd4402; display:grid; place-items:center; font-size:12px; font-weight:700; z-index:2; }
      @media (max-width:1180px) { #crm .crm-flow-arrow { display:none; } }
      #crm .crm-cfg-row { display:grid; grid-template-columns:repeat(12,minmax(0,1fr)); gap:14px; align-items:start; background:#f8fafc; border:1px solid #e2e8f0; border-radius:12px; padding:14px; }
      #crm .crm-cfg-span-4 { grid-column:span 4; }
      #crm .crm-cfg-span-12 { grid-column:span 12; }
      @media (max-width:920px) { #crm .crm-cfg-span-4 { grid-column:span 12; } }
      #crm .crm-cfg-group { display:flex; flex-direction:column; gap:6px; }
      #crm .crm-cfg-label { font-size:12px; font-weight:700; color:#334155; }
      #crm .crm-seg { display:inline-flex; gap:4px; flex-wrap:wrap; align-items:center; }
      #crm .crm-seg button { padding:6px 10px; border-radius:8px; border:1px solid #cbd5e1; background:#fff; color:#334155; font-size:12px; font-weight:600; cursor:pointer; }
      #crm .crm-seg button.on { background:#111827; border-color:#111827; color:#fff; }
      #crm .crm-bar-meter { height:7px; background:#e5e7eb; border-radius:999px; overflow:hidden; margin-top:4px; }
      #crm .crm-bar-meter > i { display:block; height:100%; background:#bd4402; border-radius:999px; }

      /* ===== 精简版式（2026-12）：统一字号、页签、筛选、线索行 ===== */
      #crm .crm-btn { font-size:13px; font-weight:500; }
      #crm .crm-pill { font-size:12px; font-weight:500; }
      #crm .crm-tag { font-size:12px; padding:1px 7px; margin:0; }
      #crm .crm-link { border:0; background:none; padding:0; color:var(--brand,#bd4402); font-size:inherit; cursor:pointer; }
      #crm .crm-link:hover { text-decoration:underline; }
      #crm .crm-dot-sep { margin:0 6px; color:#c4c9d2; }
      #crm .crm-h-note { margin-left:6px; color:#9ca3af; font-size:12px; font-weight:400; }
      /* 页签：下划线样式，和按钮区分开 */
      #crm .crm-tabs { gap:4px; margin:4px 0 18px; border-bottom:1px solid var(--line,#e1e5ec); }
      #crm .crm-tab { position:relative; padding:10px 14px; border:0; border-radius:0; background:none; color:var(--ink-2,#4a5468); font-size:14px; font-weight:500; }
      #crm .crm-tab b { margin-left:6px; padding:0 7px; border-radius:999px; background:#f1f3f6; color:var(--ink-3,#5b6375); font-size:12px; font-weight:600; line-height:18px; display:inline-block; }
      #crm .crm-tab:hover { color:var(--ink,#17213a); }
      #crm .crm-tab.on { background:none; color:var(--brand,#bd4402); font-weight:600; }
      #crm .crm-tab.on::after { content:""; position:absolute; left:10px; right:10px; bottom:-1px; height:2px; border-radius:2px; background:var(--brand,#bd4402); }
      #crm .crm-tab.on b { background:var(--brand-soft,#fbeee6); color:var(--brand,#bd4402); }
      /* 排序 + 快捷筛选 */
      #crm .crm-qbar { gap:8px; margin-bottom:10px; }
      #crm .crm-sort-seg { gap:0; padding:3px; border:1px solid var(--line,#e1e5ec); border-radius:8px; background:#fff; }
      #crm .crm-sort-seg button { border:0; border-radius:6px; padding:4px 11px; font-size:13px; font-weight:500; color:var(--ink-2,#4a5468); background:none; }
      #crm .crm-sort-seg button.on { background:var(--ink,#17213a); color:#fff; }
      #crm .crm-qchip { font-size:13px; font-weight:500; padding:5px 12px; }
      /* 更多筛选 */
      #crm details.crm-more-filter { position:relative; }
      #crm details.crm-more-filter > summary { list-style:none; height:36px; display:inline-flex; align-items:center; padding:0 12px; border:1px solid #e5e7eb; border-radius:8px; background:#fff; font-size:13px; color:#374151; cursor:pointer; white-space:nowrap; }
      #crm details.crm-more-filter > summary::-webkit-details-marker { display:none; }
      #crm details.crm-more-filter > summary::after { content:""; width:6px; height:6px; margin-left:8px; border-right:1.5px solid currentColor; border-bottom:1.5px solid currentColor; transform:rotate(45deg) translateY(-2px); opacity:.6; }
      #crm details.crm-more-filter.has-value > summary { border-color:var(--brand-line,#f3d6c4); background:var(--brand-soft,#fbeee6); color:var(--brand,#bd4402); }
      #crm .crm-more-filter-menu { position:absolute; left:0; top:calc(100% + 6px); z-index:40; display:grid; gap:10px; min-width:240px; padding:12px; background:#fff; border:1px solid #e5e7eb; border-radius:12px; box-shadow:0 12px 32px rgba(15,23,42,.14); }
      #crm .crm-more-filter-menu label { display:grid; gap:4px; font-size:12px; color:#6b7280; }
      #crm .crm-more-filter-menu select { width:100%; }
      @media (max-width:640px) { #crm .crm-bar > input, #crm .crm-bar > select { flex:1 1 140px; width:auto; min-width:0; } #crm .crm-bar > input[type=search], #crm .crm-bar > input:first-child { flex-basis:100%; } #crm .crm-tabs, #crm .crm-tab-row { overflow-x:auto; } #crm .crm-more-filter-menu { min-width:min(240px, 86vw); } }
      /* 线索行 */
      #crm th { font-size:13px; font-weight:500; padding:10px 14px; }
      #crm td { padding:14px; }
      #crm .lead-row td { border-bottom:1px solid #f1f3f6; }
      #crm .lead-cb { width:36px; }
      #crm .lead-co { min-width:280px; max-width:400px; }
      #crm .lead-co-top { display:flex; align-items:center; gap:8px; flex-wrap:wrap; }
      #crm .lead-name { padding:0; border:0; background:none; color:var(--ink,#17213a); font-size:14px; font-weight:600; text-align:left; cursor:pointer; }
      #crm .lead-name:hover { color:var(--brand,#bd4402); }
      #crm .crm-score-btn { font-size:11.5px; padding:1px 8px; }
      #crm .lead-sub { display:flex; gap:6px; align-items:baseline; margin-top:3px; font-size:12.5px; color:#6b7280; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
      #crm .lead-sub a { color:#6b7280; text-decoration:none; flex:none; }
      #crm .lead-sub a:hover { color:var(--brand,#bd4402); text-decoration:underline; }
      #crm .lead-sub i { font-style:normal; color:#c4c9d2; }
      #crm .lead-sub span { overflow:hidden; text-overflow:ellipsis; }
      #crm .lead-sig { display:flex; align-items:center; gap:6px; flex-wrap:wrap; margin-top:8px; }
      #crm .lead-comp { display:inline-flex; align-items:center; gap:6px; font-size:12px; color:#6b7280; cursor:help; }
      #crm .lead-meter { width:44px; height:5px; border-radius:999px; background:#eef0f3; overflow:hidden; }
      #crm .lead-meter i { display:block; height:100%; border-radius:inherit; background:#9ca3af; }
      #crm .lead-meter.done i { background:#1f7a4d; }
      #crm .lead-meter.warn i { background:#d97706; }
      #crm .lead-meter.danger i { background:#d0703c; }
      #crm .lead-verdict { font-size:12px; padding:0 7px; border-radius:5px; line-height:20px; background:#f3f4f6; color:#6b7280; cursor:help; }
      #crm .lead-verdict.done { background:#e7f3ec; color:#1f7a4d; }
      #crm .lead-verdict.danger { background:#fef3f2; color:#b42318; }
      #crm .lead-ct { min-width:180px; }
      #crm .lead-ct-name { font-weight:600; color:var(--ink,#17213a); }
      #crm .lead-ct-name small { display:block; font-weight:400; font-size:12px; color:#6b7280; }
      #crm .lead-email { margin-top:2px; font-size:12.5px; color:#374151; word-break:break-all; }
      #crm .lead-email.is-bounced { color:#b42318; text-decoration:line-through; }
      #crm .lead-email.is-missing { color:#b42318; }
      #crm .lead-phone { margin-top:2px; font-size:12px; color:#1f7a4d; }
      #crm .lead-mk { min-width:130px; white-space:nowrap; }
      #crm .lead-lang { display:inline-block; margin-left:4px; padding:0 5px; border-radius:4px; background:#f1f3f6; color:#6b7280; font-size:11px; font-weight:600; line-height:17px; vertical-align:1px; }
      #crm .lead-muted { margin-top:2px; font-size:12px; color:#6b7280; }
      #crm .lead-st { min-width:150px; }
      #crm .lead-st-top { display:flex; gap:4px; flex-wrap:wrap; }
      #crm .lead-follow { margin-top:5px; font-size:12px; color:#6b7280; white-space:nowrap; }
      #crm .lead-follow.is-due { color:#b42318; font-weight:600; }
      #crm .lead-amount { margin-top:3px; font-size:12.5px; font-weight:600; color:#1f7a4d; }
      #crm .lead-op { width:1%; white-space:nowrap; }
      #crm .lead-op .crm-acts { flex-wrap:nowrap; align-items:center; }
      #crm .lead-op details.crm-more > summary { width:32px; padding:5px 0; text-align:center; font-size:15px; line-height:1.2; letter-spacing:1px; }
      #crm .lead-empty { text-align:center; padding:40px 20px !important; color:#9ca3af; }
    `;
    document.head.appendChild(style);
  }
