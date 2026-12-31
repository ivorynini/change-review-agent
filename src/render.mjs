import { validateBundle } from './validate.mjs';

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function safeJsonForScript(obj) {
  return JSON.stringify(obj)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export function renderReviewHtml({ baseline, changes, prototype, approval, inputsDir }) {
  const validation = validateBundle({
    baseline,
    changes,
    prototype,
    approval,
    inputsDir,
    requireApproval: true,
  });

  if (!validation.ok) {
    const details = validation.errors.map((e) => `[${e.code}] ${e.message}`).join('\n');
    const err = new Error(`Validation failed; formal review.html was NOT generated:\n${details}`);
    err.validation = validation;
    throw err;
  }

  const payload = {
    baseline,
    changes,
    prototype,
    approval: {
      approval_id: approval.approval_id,
      approval_mode: approval.approval_mode,
      is_live_user_approval: Boolean(approval.is_live_user_approval),
      approved_by: approval.approved_by,
      approved_at: approval.approved_at,
      notice: approval.notice || '',
      approved_change_ids: approval.approved_change_ids,
      digests: approval.digests,
    },
  };

  const titleText = `${baseline.page_title} · 变更评审工作台 (${baseline.record_id})`;
  const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${escapeHtml(titleText)}</title>
<style>
  :root {
    --bg: #f1f5f9;
    --surface: #ffffff;
    --surface-muted: #f8fafc;
    --border: #e2e8f0;
    --border-strong: #cbd5e1;
    --text: #0f172a;
    --text-muted: #475569;
    --text-subtle: #64748b;
    --primary: #2563eb;
    --primary-hover: #1d4ed8;
    --primary-soft: #eff6ff;
    --danger: #b91c1c;
    --danger-bg: #fef2f2;
    --danger-bd: #fecaca;
    --success: #166534;
    --success-bg: #dcfce7;
    --success-bd: #86efac;
    --warn: #92400e;
    --warn-bg: #fffbeb;
    --warn-bd: #fde68a;
    --marker-add: #2563eb;
    --marker-modify: #7c3aed;
    --marker-remove: #dc2626;
    --radius: 10px;
    --shadow: 0 1px 3px rgba(15, 23, 42, 0.06), 0 1px 2px rgba(15, 23, 42, 0.04);
  }
  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    background: var(--bg);
    color: var(--text);
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
    font-size: 13px;
    line-height: 1.5;
  }
  button, select, input, textarea {
    font-family: inherit;
    font-size: 13px;
  }

  /* Top Workbench Bar */
  .wb-header {
    position: sticky;
    top: 0;
    z-index: 40;
    background: #0f172a;
    color: #f8fafc;
    padding: 10px 18px;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    border-bottom: 1px solid #1e293b;
  }
  .wb-brand {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
  }
  .wb-title {
    font-size: 15px;
    font-weight: 700;
    letter-spacing: 0.2px;
  }
  .wb-pill {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 2px 9px;
    border-radius: 999px;
    font-size: 11px;
    font-weight: 600;
  }
  .wb-pill-fixture { background: #fef3c7; color: #92400e; }
  .wb-pill-live { background: #dcfce7; color: #166534; }
  .wb-pill-sim { background: #1e293b; color: #cbd5e1; border: 1px solid #334155; }

  .wb-controls {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
  }
  .seg-group {
    display: inline-flex;
    background: #1e293b;
    padding: 3px;
    border-radius: 8px;
    border: 1px solid #334155;
  }
  .seg-btn {
    border: none;
    background: transparent;
    color: #cbd5e1;
    padding: 4px 12px;
    border-radius: 6px;
    cursor: pointer;
    font-weight: 600;
    font-size: 12px;
  }
  .seg-btn.active {
    background: var(--primary);
    color: #ffffff;
  }
  .ctrl-label {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: #e2e8f0;
    font-size: 12px;
    background: #1e293b;
    padding: 4px 10px;
    border-radius: 8px;
    border: 1px solid #334155;
  }
  .ctrl-label select {
    background: #0f172a;
    color: #f8fafc;
    border: 1px solid #475569;
    border-radius: 5px;
    padding: 2px 6px;
    font-size: 12px;
  }
  .ctrl-label input[type="checkbox"] {
    accent-color: #3b82f6;
    cursor: pointer;
  }
  .btn-reset {
    background: #334155;
    color: #f8fafc;
    border: 1px solid #475569;
    border-radius: 7px;
    padding: 5px 11px;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
  }
  .btn-reset:hover { background: #475569; }

  /* Two-pane workspace */
  .wb-main {
    display: grid;
    grid-template-columns: minmax(0, 1.38fr) minmax(340px, 1fr);
    gap: 14px;
    padding: 14px 16px 24px;
    max-width: 1580px;
    margin: 0 auto;
    align-items: start;
  }
  @media (max-width: 960px) {
    .wb-main {
      grid-template-columns: 1fr;
    }
  }

  /* Left Pane: Prototype */
  .proto-shell {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 12px;
    box-shadow: var(--shadow);
    overflow: hidden;
  }
  .proto-meta-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 9px 14px;
    background: var(--surface-muted);
    border-bottom: 1px solid var(--border);
    font-size: 12px;
    color: var(--text-muted);
  }
  .view-chip {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-weight: 700;
    padding: 2px 9px;
    border-radius: 6px;
  }
  .view-chip.before { background: #e2e8f0; color: #334155; }
  .view-chip.after { background: #dbeafe; color: #1d4ed8; }
  .scene-chip {
    background: #ffffff;
    border: 1px solid var(--border-strong);
    padding: 2px 9px;
    border-radius: 6px;
    color: var(--text);
    font-weight: 600;
  }

  .proto-canvas {
    padding: 16px;
    display: flex;
    flex-direction: column;
    gap: 14px;
  }

  .detail-card {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    padding: 14px 16px;
    position: relative;
    transition: box-shadow 0.2s ease, border-color 0.2s ease;
  }
  .detail-header {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
  }
  .detail-title-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
  }
  .detail-title {
    margin: 0;
    font-size: 18px;
    font-weight: 700;
    color: var(--text);
  }
  .detail-record-id {
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 13px;
    font-weight: 700;
    color: #334155;
    background: #f1f5f9;
    padding: 2px 8px;
    border-radius: 6px;
  }
  .detail-sub {
    margin-top: 4px;
    font-size: 12px;
    color: var(--text-subtle);
  }
  .status-badge {
    display: inline-flex;
    align-items: center;
    padding: 2px 10px;
    border-radius: 999px;
    font-size: 12px;
    font-weight: 700;
    border: 1px solid transparent;
  }
  .tone-danger { background: var(--danger-bg); color: var(--danger); border-color: var(--danger-bd); }
  .tone-success { background: var(--success-bg); color: var(--success); border-color: var(--success-bd); }
  .tone-warn { background: var(--warn-bg); color: var(--warn); border-color: var(--warn-bd); }
  .tone-info { background: #eff6ff; color: #1d4ed8; border-color: #bfdbfe; }
  .tone-neutral { background: #f1f5f9; color: #475569; border-color: #cbd5e1; }

  .action-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }
  .btn-wrap {
    position: relative;
    display: inline-flex;
    align-items: center;
  }
  .ui-btn {
    border-radius: 7px;
    padding: 7px 13px;
    font-weight: 600;
    cursor: pointer;
    border: 1px solid var(--border-strong);
    background: #ffffff;
    color: var(--text);
    transition: background 0.15s ease, border-color 0.15s ease;
  }
  .ui-btn:hover { background: #f8fafc; }
  .ui-btn.primary {
    background: var(--primary);
    border-color: var(--primary);
    color: #ffffff;
  }
  .ui-btn.primary:hover { background: var(--primary-hover); }
  .ui-btn.danger {
    background: #dc2626;
    border-color: #dc2626;
    color: #ffffff;
  }
  .ui-btn.danger:hover { background: #b91c1c; }

  .banner-box {
    border-radius: 9px;
    padding: 11px 14px;
    border: 1px solid var(--border);
    position: relative;
  }
  .banner-title { font-weight: 700; margin-bottom: 2px; }

  .section-title {
    margin: 0 0 10px;
    font-size: 14px;
    font-weight: 700;
    color: var(--text);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  /* Approval Flow */
  .flow-track {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
    gap: 10px;
  }
  .flow-node {
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 9px 11px;
    background: var(--surface-muted);
  }
  .flow-node.node-approved { background: var(--success-bg); border-color: var(--success-bd); color: var(--success); }
  .flow-node.node-rejected { background: var(--danger-bg); border-color: var(--danger-bd); color: var(--danger); }
  .flow-node.node-active { background: #eff6ff; border-color: #60a5fa; color: #1d4ed8; box-shadow: 0 0 0 2px rgba(37, 99, 235, 0.14); }
  .flow-node.node-cancelled { background: #f1f5f9; border-color: #cbd5e1; color: #64748b; text-decoration: line-through; }
  .flow-node-name { font-weight: 700; font-size: 13px; }
  .flow-node-sub { font-size: 11px; margin-top: 2px; opacity: 0.9; }

  /* Meta Grid */
  .meta-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
    gap: 10px 14px;
  }
  .meta-item {
    display: flex;
    flex-direction: column;
    gap: 3px;
    position: relative;
  }
  .meta-item.wide { grid-column: 1 / -1; }
  .meta-label { font-size: 12px; color: var(--text-subtle); font-weight: 600; }
  .meta-value { font-size: 13px; color: var(--text); font-weight: 500; word-break: break-word; }
  .meta-value.emphasis { font-weight: 700; font-size: 14px; }
  .meta-input, .meta-textarea {
    width: 100%;
    border: 1.5px solid #93c5fd;
    background: #ffffff;
    border-radius: 6px;
    padding: 6px 9px;
    color: var(--text);
  }
  .meta-textarea { min-height: 58px; resize: vertical; }
  .field-error {
    color: var(--danger);
    font-size: 12px;
    margin-top: 6px;
    font-weight: 600;
  }

  /* Table */
  .items-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 12.5px;
  }
  .items-table th, .items-table td {
    text-align: left;
    padding: 7px 9px;
    border-bottom: 1px solid #f1f5f9;
  }
  .items-table th {
    background: var(--surface-muted);
    color: var(--text-muted);
    font-weight: 700;
    border-bottom: 1px solid var(--border);
  }
  .qty-input {
    width: 66px;
    padding: 3px 6px;
    border: 1.5px solid #93c5fd;
    border-radius: 5px;
  }

  /* History */
  .history-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .history-row {
    display: grid;
    grid-template-columns: 122px 175px 1fr;
    gap: 8px;
    padding: 8px 10px;
    border-radius: 7px;
    background: var(--surface-muted);
    border: 1px solid #f1f5f9;
    font-size: 12px;
  }
  @media (max-width: 640px) {
    .history-row { grid-template-columns: 1fr; }
  }
  .history-row.is-new {
    background: #eff6ff;
    border-color: #bfdbfe;
  }
  .history-time { color: var(--text-subtle); font-family: ui-monospace, Menlo, Consolas, monospace; font-size: 11.5px; }
  .history-actor { font-weight: 700; color: var(--text); }
  .history-note { color: var(--text-muted); }

  /* Change Markers & Anchor Highlights */
  .anchor-marked {
    outline: 2px dashed rgba(37, 99, 235, 0.55);
    outline-offset: 2px;
  }
  .anchor-marked-remove {
    outline: 2px dashed rgba(220, 38, 38, 0.7);
    outline-offset: 2px;
  }
  .anchor-focused {
    outline: 3px solid #f59e0b !important;
    outline-offset: 3px;
    box-shadow: 0 0 0 5px rgba(245, 158, 11, 0.22) !important;
  }
  .marker-pill {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    border: none;
    border-radius: 999px;
    padding: 2px 7px;
    font-size: 11px;
    font-weight: 800;
    color: #ffffff;
    cursor: pointer;
    box-shadow: 0 2px 5px rgba(15, 23, 42, 0.22);
    z-index: 6;
  }
  .marker-pill.kind-add { background: var(--marker-add); }
  .marker-pill.kind-modify { background: var(--marker-modify); }
  .marker-pill.kind-remove { background: var(--marker-remove); }
  .marker-pill:hover { filter: brightness(1.1); transform: translateY(-1px); }
  .btn-wrap .marker-pill {
    position: absolute;
    top: -10px;
    right: -8px;
  }
  .section-markers {
    display: inline-flex;
    gap: 5px;
    flex-wrap: wrap;
  }
  body.markers-hidden .marker-pill { display: none !important; }
  body.markers-hidden .anchor-marked,
  body.markers-hidden .anchor-marked-remove { outline: none !important; }

  .proto-toast {
    margin: 0 16px 14px;
    padding: 9px 13px;
    border-radius: 8px;
    background: #0f172a;
    color: #f8fafc;
    font-size: 12.5px;
    display: none;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }
  .proto-toast.show { display: flex; }

  /* Right Pane: PRD & Change List */
  .prd-shell {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 12px;
    box-shadow: var(--shadow);
    overflow: hidden;
  }
  .prd-tabs {
    display: flex;
    border-bottom: 1px solid var(--border);
    background: var(--surface-muted);
  }
  .prd-tab {
    flex: 1;
    border: none;
    background: transparent;
    padding: 10px 12px;
    font-weight: 700;
    font-size: 13px;
    color: var(--text-muted);
    cursor: pointer;
    border-bottom: 2px solid transparent;
  }
  .prd-tab.active {
    color: var(--primary);
    border-bottom-color: var(--primary);
    background: #ffffff;
  }
  .prd-body {
    padding: 14px;
    display: flex;
    flex-direction: column;
    gap: 12px;
    max-height: calc(100vh - 115px);
    overflow-y: auto;
  }
  @media (max-width: 960px) {
    .prd-body { max-height: none; }
  }

  .prd-intro {
    flex-shrink: 0;
    padding: 10px 12px;
    border-radius: 8px;
    background: var(--surface-muted);
    border: 1px solid var(--border);
    font-size: 12px;
    color: var(--text-muted);
  }
  .prd-intro strong { color: var(--text); }

  .change-card {
    flex-shrink: 0;
    border: 1.5px solid var(--border);
    border-radius: 10px;
    background: #ffffff;
    overflow: hidden;
    transition: border-color 0.15s ease, box-shadow 0.15s ease;
  }
  .change-card.active {
    border-color: var(--primary);
    box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.14);
  }
  .change-card-head {
    padding: 11px 13px;
    cursor: pointer;
    display: flex;
    flex-direction: column;
    gap: 5px;
    background: #ffffff;
  }
  .change-card-head:hover { background: #f8fafc; }
  .change-card-top {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
  }
  .cid-badge {
    font-family: ui-monospace, Menlo, Consolas, monospace;
    font-size: 11.5px;
    font-weight: 800;
    padding: 2px 7px;
    border-radius: 6px;
    color: #ffffff;
  }
  .cid-badge.kind-add { background: var(--marker-add); }
  .cid-badge.kind-modify { background: var(--marker-modify); }
  .cid-badge.kind-remove { background: var(--marker-remove); }
  .kind-tag {
    font-size: 11px;
    font-weight: 700;
    padding: 1px 7px;
    border-radius: 999px;
    background: #f1f5f9;
    color: #334155;
  }
  .target-tag {
    font-size: 11px;
    padding: 1px 7px;
    border-radius: 999px;
    background: #eff6ff;
    color: #1d4ed8;
    font-weight: 600;
  }
  .target-tag.prd-only {
    background: #fef3c7;
    color: #92400e;
  }
  .change-card-title { font-weight: 700; font-size: 14px; color: var(--text); }
  .change-card-summary { font-size: 12.5px; color: var(--text-muted); }

  .change-card-detail {
    border-top: 1px solid var(--border);
    padding: 11px 13px 13px;
    background: #fafcff;
    display: flex;
    flex-direction: column;
    gap: 9px;
    font-size: 12px;
  }
  .ba-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
  }
  @media (max-width: 640px) { .ba-grid { grid-template-columns: 1fr; } }
  .ba-box {
    border: 1px solid var(--border);
    border-radius: 7px;
    padding: 8px 9px;
    background: #ffffff;
  }
  .ba-box-label { font-size: 11px; font-weight: 700; color: var(--text-subtle); margin-bottom: 3px; }
  .ba-box.after { border-color: #bfdbfe; background: #f8fbff; }

  .spec-dl {
    margin: 0;
    display: grid;
    grid-template-columns: 62px 1fr;
    gap: 5px 8px;
  }
  .spec-dl dt { font-weight: 700; color: var(--text-subtle); }
  .spec-dl dd { margin: 0; color: var(--text); }

  .ac-list {
    margin: 4px 0 0;
    padding-left: 18px;
    color: var(--text);
  }
  .ac-list li { margin-bottom: 3px; }

  .ev-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
  }
  .ev-chip {
    font-size: 11px;
    padding: 2px 7px;
    border-radius: 5px;
    background: #f1f5f9;
    border: 1px solid var(--border);
    color: #334155;
  }
  .jump-btn {
    align-self: flex-start;
    background: var(--primary-soft);
    color: var(--primary);
    border: 1px solid #bfdbfe;
    border-radius: 6px;
    padding: 4px 10px;
    font-size: 12px;
    font-weight: 700;
    cursor: pointer;
  }
  .jump-btn:hover { background: #dbeafe; }

  .info-block {
    flex-shrink: 0;
    border: 1px solid var(--border);
    border-radius: 9px;
    padding: 11px 12px;
    background: #ffffff;
  }
  .info-block h4 {
    margin: 0 0 7px;
    font-size: 13px;
    color: var(--text);
  }
  .info-list {
    margin: 0;
    padding-left: 16px;
    font-size: 12px;
    color: var(--text-muted);
  }
  .info-list li { margin-bottom: 5px; }
  .warn-block {
    border-color: var(--warn-bd);
    background: var(--warn-bg);
    color: var(--warn);
  }
  .mono-hash {
    font-family: ui-monospace, Menlo, Consolas, monospace;
    font-size: 11px;
    color: var(--text-subtle);
    word-break: break-all;
  }
</style>
</head>
<body>
<header class="wb-header">
  <div class="wb-brand">
    <span class="wb-title" id="wbTitle"></span>
    <span class="wb-pill" id="approvalPill"></span>
    <span class="wb-pill wb-pill-sim">规则模拟原型 · 非真实系统鉴权</span>
  </div>
  <div class="wb-controls">
    <div class="seg-group" role="group" aria-label="Before/After 切换">
      <button type="button" class="seg-btn" id="btnViewBefore" data-view="before">Before 变更前</button>
      <button type="button" class="seg-btn" id="btnViewAfter" data-view="after">After 变更后</button>
    </div>
    <label class="ctrl-label">
      <input type="checkbox" id="toggleMarkers" checked />
      <span>显示变更标记</span>
    </label>
    <label class="ctrl-label">
      <span>角色视角</span>
      <select id="roleSelect" aria-label="角色切换"></select>
    </label>
    <button type="button" class="btn-reset" id="btnReset">重置初始场景</button>
  </div>
</header>

<main class="wb-main">
  <section class="proto-shell" aria-label="交互原型面板">
    <div class="proto-meta-bar">
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
        <span class="view-chip" id="viewChip"></span>
        <span class="scene-chip" id="sceneChip"></span>
      </div>
      <span id="roleHint"></span>
    </div>
    <div class="proto-canvas" id="protoCanvas"></div>
    <div class="proto-toast" id="protoToast" role="status" aria-live="polite">
      <span id="protoToastText"></span>
      <button type="button" id="protoToastClose" style="background:transparent;border:none;color:#cbd5e1;cursor:pointer;font-weight:700;">关闭</button>
    </div>
  </section>

  <aside class="prd-shell" aria-label="变更清单与内嵌 PRD 面板">
    <div class="prd-tabs" role="tablist">
      <button type="button" class="prd-tab active" id="tabChanges" role="tab" aria-selected="true">变更清单 &amp; PRD</button>
      <button type="button" class="prd-tab" id="tabEvidence" role="tab" aria-selected="false">证据 / 决策 / 审批</button>
    </div>
    <div class="prd-body" id="prdBody"></div>
  </aside>
</main>

<script id="review-data" type="application/json">${safeJsonForScript(payload)}</script>
<script>
(function () {
  'use strict';

  const DATA = JSON.parse(document.getElementById('review-data').textContent);
  const { baseline, changes, prototype, approval } = DATA;

  const KIND_LABELS = { add: '新增', modify: '修改', remove: '删除' };
  const NODE_STATUS_LABELS = {
    approved: '已通过',
    rejected: '已驳回',
    active: '审批中',
    pending: '未开始',
    cancelled: '已终止',
    withdrawn: '已撤回',
  };

  function esc(v) {
    return String(v ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatMoney(num) {
    const n = Number(num) || 0;
    return '¥' + n.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function getScene(sceneId) {
    return prototype.scenes.find((s) => s.id === sceneId) || prototype.scenes[0];
  }

  function getRole(roleId) {
    return baseline.roles.find((r) => r.id === roleId) || baseline.roles[0];
  }

  function getChange(changeId) {
    return changes.changes.find((c) => c.id === changeId) || null;
  }

  function makeInitialRecord() {
    const meta = {};
    for (const f of baseline.meta_fields || []) {
      meta[f.key] = f.value;
    }
    return {
      meta,
      items: clone(baseline.items || []),
      history: clone(baseline.review_history || []),
    };
  }

  const state = {
    view: prototype.initial_view || 'after',
    roleId: prototype.initial_role_id,
    sceneId: prototype.initial_scene_id,
    showMarkers: true,
    activeChangeId: null,
    focusedAnchorId: null,
    activeTab: 'changes',
    record: makeInitialRecord(),
    draft: null,
    validationError: '',
    toastText: '',
  };

  function computeTotalAmount(items) {
    return (items || []).reduce((sum, it) => sum + (Number(it.qty) || 0) * (Number(it.unit_price) || 0), 0);
  }

  function showToast(msg) {
    state.toastText = msg || '';
    const el = document.getElementById('protoToast');
    const txt = document.getElementById('protoToastText');
    if (state.toastText) {
      txt.textContent = state.toastText;
      el.classList.add('show');
    } else {
      el.classList.remove('show');
    }
  }

  function getVisualChangeIdsForAnchor(anchorId, view, sceneId) {
    const found = [];
    const seen = new Set();
    const matchesTarget = (t) => {
      if (!t || t.anchor_id !== anchorId) return false;
      if (view === 'before') {
        return t.view === 'before' || t.view === 'both';
      }
      if ((t.view === 'after' || t.view === 'both') && t.scene_id === sceneId) {
        return !t.role_id || t.role_id === state.roleId;
      }
      return false;
    };

    for (const ch of changes.changes) {
      const targets = [];
      if (ch.target && ch.target.mode === 'visual') targets.push(ch.target);
      if (Array.isArray(ch.secondary_targets)) targets.push(...ch.secondary_targets);
      for (const t of targets) {
        if (matchesTarget(t) && !seen.has(ch.id)) {
          seen.add(ch.id);
          found.push(ch);
        }
      }
    }
    return found;
  }

  function renderMarkersHtml(chList, anchorId) {
    if (!chList || chList.length === 0) return '';
    return chList
      .map(
        (ch) =>
          '<button type="button" class="marker-pill kind-' +
          esc(ch.kind) +
          '" data-marker-change-id="' +
          esc(ch.id) +
          '"' +
          (anchorId ? ' data-marker-anchor-id="' + esc(anchorId) + '"' : '') +
          ' title="查看 ' +
          esc(ch.id) +
          '：' +
          esc(ch.title) +
          '">' +
          esc(ch.id) +
          '</button>'
      )
      .join('');
  }

  function anchorClass(anchorId, chList) {
    const classes = [];
    if (chList && chList.length > 0) {
      const hasRemove = chList.some((c) => c.kind === 'remove');
      classes.push(hasRemove ? 'anchor-marked-remove' : 'anchor-marked');
    }
    if (state.focusedAnchorId === anchorId) {
      classes.push('anchor-focused');
    }
    return classes.join(' ');
  }

  function executeAction(action) {
    if (!action || !action.type) return;
    state.validationError = '';

    if (action.type === 'open_editor') {
      state.draft = {
        meta: clone(state.record.meta),
        items: clone(state.record.items),
      };
      state.sceneId = action.target_scene_id;
      state.focusedAnchorId = null;
      if (action.change_id) state.activeChangeId = action.change_id;
      showToast(action.toast || '已进入编辑态，请修改后提交。');
      renderAll();
      return;
    }

    if (action.type === 'cancel_edit') {
      state.draft = null;
      state.sceneId = action.target_scene_id;
      state.focusedAnchorId = null;
      showToast(action.toast || '已取消本次修改，恢复原单据内容。');
      renderAll();
      return;
    }

    if (action.type === 'submit_transition') {
      const source = state.draft || state.record;
      for (const reqKey of action.require_non_empty || []) {
        const val = String(source.meta[reqKey] ?? '').trim();
        if (!val) {
          const mf = (baseline.meta_fields || []).find((f) => f.key === reqKey);
          state.validationError = '请填写必填项：' + (mf ? mf.label : reqKey);
          renderPrototype();
          return;
        }
      }
      if (state.draft) {
        state.record.meta = clone(state.draft.meta);
        state.record.items = clone(state.draft.items);
        if (state.record.items.length > 0 && Object.prototype.hasOwnProperty.call(state.record.meta, 'total_amount')) {
          state.record.meta.total_amount = formatMoney(computeTotalAmount(state.record.items));
        }
        state.draft = null;
      }
      if (action.preserve_history === false) {
        state.record.history = [];
      }
      if (action.append_history) {
        const role = getRole(state.roleId);
        const nowStr = action.append_history.time || '2026-06-28 11:20';
        const noteFieldKey = action.append_history.note_field;
        const reasonText =
          (noteFieldKey ? source.meta[noteFieldKey] : '') || source.meta.reason || source.meta.remark || '';
        const noteText =
          action.append_history.note ||
          ((action.append_history.note_prefix || '') + (reasonText || '已完成单据更新并重新提交。'));
        state.record.history.push({
          id: 'hist_sim_' + (state.record.history.length + 1),
          time: nowStr,
          actor: action.append_history.actor || role.label.replace(/（.*）/, ''),
          node: action.append_history.node || '流程操作',
          action: action.append_history.action || '提交',
          note: noteText,
          isNew: true,
        });
      }
      state.sceneId = action.target_scene_id;
      if (action.change_id) state.activeChangeId = action.change_id;
      state.focusedAnchorId = null;
      showToast(action.toast || '操作已完成。');
      renderAll();
      return;
    }

    if (action.type === 'apply_patch') {
      if (action.patch_meta && typeof action.patch_meta === 'object') {
        for (const [k, v] of Object.entries(action.patch_meta)) {
          state.record.meta[k] = v;
        }
      }
      if (action.append_history) {
        const role = getRole(state.roleId);
        state.record.history.push({
          id: 'hist_sim_' + (state.record.history.length + 1),
          time: '2026-04-19 10:10',
          actor: action.append_history.actor || role.label.replace(/（.*）/, ''),
          node: action.append_history.node || '单据操作',
          action: action.append_history.action || '更新',
          note: action.append_history.note || '已执行状态变更。',
          isNew: true,
        });
      }
      if (action.target_scene_id) {
        state.sceneId = action.target_scene_id;
      }
      if (action.change_id) state.activeChangeId = action.change_id;
      state.focusedAnchorId = null;
      showToast(action.toast || '已更新状态。');
      renderAll();
      return;
    }

    if (action.type === 'switch_scene') {
      state.draft = null;
      state.sceneId = action.target_scene_id;
      if (action.change_id) state.activeChangeId = action.change_id;
      state.focusedAnchorId = null;
      if (action.toast) showToast(action.toast);
      renderAll();
      return;
    }

    if (action.type === 'simulated_notice') {
      showToast(action.message || '模拟控件，本次变更未修改其行为。');
      return;
    }

    if (action.type === 'reset') {
      resetAll();
    }
  }

  function resetAll() {
    state.view = prototype.initial_view || 'after';
    state.roleId = prototype.initial_role_id;
    state.sceneId = prototype.initial_scene_id;
    state.record = makeInitialRecord();
    state.draft = null;
    state.validationError = '';
    state.activeChangeId = null;
    state.focusedAnchorId = null;
    showToast('已重置到初始演示场景与原始单据数据。');
    renderAll();
  }

  function jumpToChangeFromPrd(changeId) {
    const ch = getChange(changeId);
    if (!ch) return;
    state.activeChangeId = changeId;

    if (!ch.target || ch.target.mode === 'prd_only') {
      state.focusedAnchorId = null;
      showToast(changeId + ' 为纯行为规则（PRD-only），无独立页面视觉锚点。');
      renderAll();
      return;
    }

    if (ch.target.role_id) {
      state.roleId = ch.target.role_id;
    }
    if (ch.target.view === 'before') {
      state.view = 'before';
      state.draft = null;
    } else {
      state.view = 'after';
      if (ch.target.scene_id) {
        const targetScene = getScene(ch.target.scene_id);
        state.sceneId = targetScene.id;
        if (targetScene.editable && !state.draft) {
          state.draft = {
            meta: clone(state.record.meta),
            items: clone(state.record.items),
          };
        } else if (!targetScene.editable) {
          state.draft = null;
        }
      }
    }
    state.focusedAnchorId = ch.target.anchor_id;
    showToast('已定位到 ' + ch.id + '（' + ch.title + '）对应的页面区域。');
    renderAll();

    const anchorEl = document.querySelector('[data-anchor-id="' + CSS.escape(ch.target.anchor_id) + '"]');
    if (anchorEl) {
      anchorEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  function jumpToPrdFromMarker(changeId, clickedAnchorId) {
    state.activeChangeId = changeId;
    state.activeTab = 'changes';
    const ch = getChange(changeId);
    state.focusedAnchorId =
      clickedAnchorId || (ch && ch.target && ch.target.mode === 'visual' ? ch.target.anchor_id : null);
    renderAll();
    const cardEl = document.querySelector('[data-prd-card-id="' + CSS.escape(changeId) + '"]');
    if (cardEl) {
      cardEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }

  function renderTopBar() {
    document.getElementById('wbTitle').textContent = baseline.page_title + ' · 变更评审工作台';

    const pill = document.getElementById('approvalPill');
    if (approval.approval_mode === 'test_fixture') {
      pill.className = 'wb-pill wb-pill-fixture';
      pill.textContent = '测试夹具审批（非人工实时确认）';
    } else {
      pill.className = 'wb-pill wb-pill-live';
      pill.textContent = '已审批确认 · ' + approval.approved_by;
    }

    document.getElementById('btnViewBefore').classList.toggle('active', state.view === 'before');
    document.getElementById('btnViewAfter').classList.toggle('active', state.view === 'after');
    document.getElementById('toggleMarkers').checked = state.showMarkers;
    document.body.classList.toggle('markers-hidden', !state.showMarkers);

    const roleSelect = document.getElementById('roleSelect');
    if (roleSelect.options.length !== baseline.roles.length) {
      roleSelect.innerHTML = baseline.roles
        .map((r) => '<option value="' + esc(r.id) + '">' + esc(r.label) + '</option>')
        .join('');
    }
    roleSelect.value = state.roleId;

    const viewChip = document.getElementById('viewChip');
    viewChip.className = 'view-chip ' + (state.view === 'before' ? 'before' : 'after');
    viewChip.textContent = state.view === 'before' ? 'Before · 变更前基线视图' : 'After · 变更后交互原型';

    const scene = getScene(state.sceneId);
    const sceneChip = document.getElementById('sceneChip');
    sceneChip.textContent = state.view === 'before' ? '基线状态：' + baseline.initial_status.label : '当前场景：' + scene.label;

    const role = getRole(state.roleId);
    document.getElementById('roleHint').textContent = '视角：' + role.label + (role.description ? '（' + role.description + '）' : '');
  }

  function renderPrototype() {
    const isBefore = state.view === 'before';
    const scene = getScene(state.sceneId);
    const activeStatus = isBefore ? baseline.initial_status : scene.status;
    const activeBanner = isBefore ? baseline.banner : scene.banner;
    const activeFlowNodes = isBefore ? baseline.approval_flow.nodes : scene.approval_flow.nodes;
    const activeControls = isBefore ? baseline.controls : scene.controls;
    const isEditable = !isBefore && Boolean(scene.editable);
    const editableFieldSet = new Set(isEditable ? scene.editable_fields || [] : []);

    const sourceData = isBefore
      ? makeInitialRecord()
      : isEditable && state.draft
      ? state.draft
      : state.record;

    const visibleControls = (activeControls || []).filter(
      (c) => !c.visible_roles || c.visible_roles.includes(state.roleId)
    );

    const headerMarkers = getVisualChangeIdsForAnchor('header_status', state.view, state.sceneId);
    const bannerMarkers = getVisualChangeIdsForAnchor(activeBanner?.anchor_id || 'status_banner', state.view, state.sceneId);
    const flowMarkers = getVisualChangeIdsForAnchor('approval_flow', state.view, state.sceneId);
    const metaMarkers = getVisualChangeIdsForAnchor('meta_grid', state.view, state.sceneId);
    const itemsMarkers = getVisualChangeIdsForAnchor('items_table', state.view, state.sceneId);
    const historyMarkers = getVisualChangeIdsForAnchor('review_history', state.view, state.sceneId);

    const displayTotal =
      sourceData.items && sourceData.items.length > 0
        ? formatMoney(computeTotalAmount(sourceData.items))
        : sourceData.meta.total_amount || '';

    const controlsHtml = visibleControls
      .map((ctrl) => {
        const ctrlMarkers = getVisualChangeIdsForAnchor(ctrl.anchor_id, state.view, state.sceneId);
        const cls = anchorClass(ctrl.anchor_id, ctrlMarkers);
        return (
          '<div class="btn-wrap ' +
          cls +
          '" data-anchor-id="' +
          esc(ctrl.anchor_id) +
          '">' +
          '<button type="button" class="ui-btn ' +
          esc(ctrl.style || 'secondary') +
          '" data-ctrl-id="' +
          esc(ctrl.id) +
          '">' +
          esc(ctrl.label) +
          '</button>' +
          renderMarkersHtml(ctrlMarkers) +
          '</div>'
        );
      })
      .join('');

    const flowHtml = (activeFlowNodes || [])
      .map(
        (node, idx) =>
          '<div class="flow-node node-' +
          esc(node.status || 'pending') +
          '">' +
          '<div class="flow-node-name">' +
          (idx + 1) +
          '. ' +
          esc(node.name) +
          '</div>' +
          '<div class="flow-node-sub">' +
          esc(node.owner) +
          ' · ' +
          esc(NODE_STATUS_LABELS[node.status] || node.status) +
          (node.time ? ' (' + esc(node.time) + ')' : '') +
          '</div>' +
          '</div>'
      )
      .join('');

    const metaHtml = (baseline.meta_fields || [])
      .filter((field) => {
        if (!Array.isArray(field.visible_scenes) || field.visible_scenes.length === 0) return true;
        if (isBefore) return false;
        return field.visible_scenes.includes(state.sceneId);
      })
      .map((field) => {
        const fieldAnchor = 'field_' + field.key;
        const fieldMarkers = getVisualChangeIdsForAnchor(fieldAnchor, state.view, state.sceneId);
        const canEdit = isEditable && editableFieldSet.has(field.key) && !field.readonly;
        const rawVal = field.key === 'total_amount' && displayTotal ? displayTotal : sourceData.meta[field.key] ?? '';
        const isWide = field.multiline || String(rawVal).length > 26;
        let controlHtml = '';
        if (canEdit) {
          const ph = field.placeholder ? ' placeholder="' + esc(field.placeholder) + '"' : '';
          if (field.multiline) {
            controlHtml =
              '<textarea class="meta-textarea" data-edit-field="' +
              esc(field.key) +
              '"' +
              ph +
              '>' +
              esc(rawVal) +
              '</textarea>';
          } else {
            controlHtml =
              '<input type="text" class="meta-input" data-edit-field="' +
              esc(field.key) +
              '" value="' +
              esc(rawVal) +
              '"' +
              ph +
              ' />';
          }
        } else {
          const emp = field.key === 'request_id' || field.key === 'total_amount' ? ' emphasis' : '';
          controlHtml = '<div class="meta-value' + emp + '">' + esc(rawVal) + '</div>';
        }
        return (
          '<div class="meta-item ' +
          (isWide ? 'wide ' : '') +
          anchorClass(fieldAnchor, fieldMarkers) +
          '" data-anchor-id="' +
          esc(fieldAnchor) +
          '">' +
          '<div class="meta-label">' +
          esc(field.label) +
          (canEdit ? ' <span style="color:#2563eb;">(可编辑)</span>' : '') +
          ' ' +
          renderMarkersHtml(fieldMarkers) +
          '</div>' +
          controlHtml +
          '</div>'
        );
      })
      .join('');

    let itemsCardHtml = '';
    if (sourceData.items && sourceData.items.length > 0) {
      const canEditItems = isEditable && Boolean(scene.editable_items);
      const rowsHtml = sourceData.items
        .map((item, idx) => {
          const sub = (Number(item.qty) || 0) * (Number(item.unit_price) || 0);
          const qtyCell = canEditItems
            ? '<input type="number" min="1" max="99" class="qty-input" data-edit-item-qty="' +
              idx +
              '" value="' +
              esc(item.qty) +
              '" />'
            : esc(item.qty);
          return (
            '<tr>' +
            '<td>' + esc(item.name) + '</td>' +
            '<td>' + esc(item.spec || '-') + '</td>' +
            '<td>' + qtyCell + '</td>' +
            '<td>' + esc(formatMoney(item.unit_price)) + '</td>' +
            '<td style="font-weight:700;">' + esc(formatMoney(sub)) + '</td>' +
            '</tr>'
          );
        })
        .join('');
      itemsCardHtml =
        '<div class="detail-card ' +
        anchorClass('items_table', itemsMarkers) +
        '" data-anchor-id="items_table">' +
        '<h3 class="section-title"><span>明细清单（' +
        sourceData.items.length +
        ' 项 · 合计 ' +
        esc(displayTotal) +
        '）</span><span class="section-markers">' +
        renderMarkersHtml(itemsMarkers) +
        '</span></h3>' +
        '<table class="items-table"><thead><tr><th>名称</th><th>规格/说明</th><th>数量</th><th>单价</th><th>小计</th></tr></thead><tbody>' +
        rowsHtml +
        '</tbody></table></div>';
    }

    const displayHistory = isBefore ? (baseline.review_history || []) : (state.record.history || []);
    const historyRowsHtml = displayHistory
      .map(
        (h) =>
          '<div class="history-row' +
          (h.isNew ? ' is-new' : '') +
          '">' +
          '<div class="history-time">' + esc(h.time) + '</div>' +
          '<div class="history-actor">' + esc(h.actor) + ' · ' + esc(h.node) + ' [' + esc(h.action) + ']</div>' +
          '<div class="history-note">' + esc(h.note) + '</div>' +
          '</div>'
      )
      .join('');

    const canvas = document.getElementById('protoCanvas');
    canvas.innerHTML =
      '<div class="detail-card ' +
      anchorClass('header_status', headerMarkers) +
      '" data-anchor-id="header_status">' +
      '<div class="detail-header">' +
      '<div>' +
      '<div class="detail-title-row">' +
      '<h2 class="detail-title">' + esc(baseline.page_title) + '</h2>' +
      '<span class="detail-record-id" data-testid="record-id">' + esc(baseline.record_id) + '</span>' +
      '<span class="status-badge tone-' + esc(activeStatus.tone || 'neutral') + '" data-testid="status-badge">' + esc(activeStatus.label) + '</span>' +
      (activeStatus.extra_badge
        ? '<span class="status-badge tone-' +
          esc(activeStatus.extra_badge.tone || 'warn') +
          '" data-testid="extra-badge">' +
          esc(activeStatus.extra_badge.label) +
          '</span>'
        : '') +
      '<span class="section-markers">' + renderMarkersHtml(headerMarkers) + '</span>' +
      '</div>' +
      '<div class="detail-sub">' + esc(baseline.subtitle || '') + '</div>' +
      '</div>' +
      '<div class="action-bar" data-anchor-id="action_bar">' + controlsHtml + '</div>' +
      '</div>' +
      '</div>' +
      (activeBanner
        ? '<div class="banner-box tone-' +
          esc(activeBanner.tone || 'info') +
          ' ' +
          anchorClass(activeBanner.anchor_id || 'status_banner', bannerMarkers) +
          '" data-anchor-id="' +
          esc(activeBanner.anchor_id || 'status_banner') +
          '">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">' +
          '<div class="banner-title">' + esc(activeBanner.title) + '</div>' +
          '<span class="section-markers">' + renderMarkersHtml(bannerMarkers) + '</span>' +
          '</div>' +
          '<div>' + esc(activeBanner.text) + '</div>' +
          '</div>'
        : '') +
      '<div class="detail-card ' +
      anchorClass('approval_flow', flowMarkers) +
      '" data-anchor-id="approval_flow">' +
      '<h3 class="section-title"><span>审批进度</span><span class="section-markers">' +
      renderMarkersHtml(flowMarkers) +
      '</span></h3>' +
      '<div class="flow-track" data-testid="approval-flow">' + flowHtml + '</div>' +
      '</div>' +
      '<div class="detail-card ' +
      anchorClass('meta_grid', metaMarkers) +
      '" data-anchor-id="meta_grid">' +
      '<h3 class="section-title"><span>基础信息</span><span class="section-markers">' +
      renderMarkersHtml(metaMarkers) +
      '</span></h3>' +
      '<div class="meta-grid">' + metaHtml + '</div>' +
      (state.validationError ? '<div class="field-error" role="alert">' + esc(state.validationError) + '</div>' : '') +
      '</div>' +
      itemsCardHtml +
      '<div class="detail-card ' +
      anchorClass('review_history', historyMarkers) +
      '" data-anchor-id="review_history">' +
      '<h3 class="section-title"><span>历史审批记录（' +
      displayHistory.length +
      ' 条）</span><span class="section-markers">' +
      renderMarkersHtml(historyMarkers) +
      '</span></h3>' +
      '<div class="history-list" data-testid="review-history">' + historyRowsHtml + '</div>' +
      '</div>';

    // Bind button clicks
    canvas.querySelectorAll('button[data-ctrl-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const ctrlId = btn.getAttribute('data-ctrl-id');
        const ctrl = visibleControls.find((c) => c.id === ctrlId);
        if (!ctrl) return;
        if (isBefore) {
          showToast(ctrl.simulated_notice || 'Before 视图为基线只读演示，请切换到 After 体验新交互。');
        } else {
          executeAction(ctrl.action);
        }
      });
    });

    // Bind marker clicks (Prototype -> PRD)
    canvas.querySelectorAll('button[data-marker-change-id]').forEach((pill) => {
      pill.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const anchorHost = pill.closest('[data-anchor-id]');
        const clickedAnchor = pill.getAttribute('data-marker-anchor-id') || anchorHost?.getAttribute('data-anchor-id') || null;
        jumpToPrdFromMarker(pill.getAttribute('data-marker-change-id'), clickedAnchor);
      });
    });

    // Bind editable meta inputs
    canvas.querySelectorAll('[data-edit-field]').forEach((input) => {
      input.addEventListener('input', () => {
        if (!state.draft) return;
        const key = input.getAttribute('data-edit-field');
        state.draft.meta[key] = input.value;
      });
    });

    // Bind editable item quantities
    canvas.querySelectorAll('[data-edit-item-qty]').forEach((input) => {
      input.addEventListener('input', () => {
        if (!state.draft) return;
        const idx = Number(input.getAttribute('data-edit-item-qty'));
        const val = Math.max(1, parseInt(input.value, 10) || 1);
        if (state.draft.items[idx]) {
          state.draft.items[idx].qty = val;
          state.draft.meta.total_amount = formatMoney(computeTotalAmount(state.draft.items));
          const totalEl = canvas.querySelector('[data-anchor-id="field_total_amount"] .meta-value');
          if (totalEl) totalEl.textContent = state.draft.meta.total_amount;
          const itemsTitle = canvas.querySelector('[data-anchor-id="items_table"] .section-title span');
          if (itemsTitle) {
            itemsTitle.textContent = '明细清单（' + state.draft.items.length + ' 项 · 合计 ' + state.draft.meta.total_amount + '）';
          }
          const subCell = input.closest('tr')?.lastElementChild;
          if (subCell) {
            subCell.textContent = formatMoney(val * (Number(state.draft.items[idx].unit_price) || 0));
          }
        }
      });
    });
  }

  function renderPrdPane() {
    document.getElementById('tabChanges').classList.toggle('active', state.activeTab === 'changes');
    document.getElementById('tabEvidence').classList.toggle('active', state.activeTab === 'evidence');
    document.getElementById('tabChanges').setAttribute('aria-selected', String(state.activeTab === 'changes'));
    document.getElementById('tabEvidence').setAttribute('aria-selected', String(state.activeTab === 'evidence'));

    const body = document.getElementById('prdBody');

    if (state.activeTab === 'changes') {
      const unsupportedHtml =
        changes.unsupported_requests && changes.unsupported_requests.length > 0
          ? '<div class="info-block warn-block"><h4>明确未纳入/超范围需求</h4><ul class="info-list">' +
            changes.unsupported_requests
              .map((u) => '<li><strong>' + esc(u.description) + '</strong>：' + esc(u.reason) + '</li>')
              .join('') +
            '</ul></div>'
          : '';

      const cardsHtml = changes.changes
        .map((ch) => {
          const isActive = state.activeChangeId === ch.id;
          const isPrdOnly = ch.target?.mode === 'prd_only';
          const secList = Array.isArray(ch.secondary_targets) ? ch.secondary_targets : [];
          const secSuffix =
            secList.length > 0 ? ' + ' + secList.map((s) => esc(s.anchor_id)).join(' / ') : '';
          const targetBadge = isPrdOnly
            ? '<span class="target-tag prd-only">纯行为规则 · PRD-only</span>'
            : '<span class="target-tag">' +
              (ch.target.view === 'before'
                ? '定位于 Before（变更后移除）'
                : '主定位 After · ' + esc(ch.target.anchor_id)) +
              secSuffix +
              '</span>';

          const evHtml = (ch.evidence_refs || [])
            .map((ref) => '<span class="ev-chip">' + esc(ref.filename) + ' · ' + esc(ref.region) + '</span>')
            .join('');

          const acHtml = (ch.acceptance_criteria || []).map((a) => '<li>' + esc(a) + '</li>').join('');

          return (
            '<article class="change-card' +
            (isActive ? ' active' : '') +
            '" data-prd-card-id="' +
            esc(ch.id) +
            '">' +
            '<div class="change-card-head" data-card-toggle="' +
            esc(ch.id) +
            '">' +
            '<div class="change-card-top">' +
            '<span class="cid-badge kind-' + esc(ch.kind) + '">' + esc(ch.id) + '</span>' +
            '<span class="kind-tag">' + esc(KIND_LABELS[ch.kind] || ch.kind) + '</span>' +
            targetBadge +
            '</div>' +
            '<div class="change-card-title">' + esc(ch.title) + '</div>' +
            '<div class="change-card-summary">' + esc(ch.summary) + '</div>' +
            '</div>' +
            '<div class="change-card-detail">' +
            '<div class="ba-grid">' +
            '<div class="ba-box"><div class="ba-box-label">Before 现状规则</div><div>' + esc(ch.before_rule) + '</div></div>' +
            '<div class="ba-box after"><div class="ba-box-label">After 变更后规则</div><div>' + esc(ch.after_rule) + '</div></div>' +
            '</div>' +
            '<dl class="spec-dl">' +
            '<dt>触发条件</dt><dd>' + esc(ch.trigger) + '</dd>' +
            '<dt>执行动作</dt><dd>' + esc(ch.action) + '</dd>' +
            '<dt>预期结果</dt><dd>' + esc(ch.result) + '</dd>' +
            '<dt>边界例外</dt><dd>' + esc(ch.exception) + '</dd>' +
            '</dl>' +
            (isPrdOnly
              ? '<div class="info-block warn-block" style="padding:7px 9px;"><strong>PRD-only 说明：</strong>' +
                esc(ch.target.reason) +
                '</div>'
              : '<button type="button" class="jump-btn" data-jump-change="' +
                esc(ch.id) +
                '">定位到原型区域（' +
                esc(ch.id) +
                '）</button>') +
            '<div><div class="ba-box-label">验收标准</div><ul class="ac-list">' + acHtml + '</ul></div>' +
            '<div><div class="ba-box-label">依据来源</div><div class="ev-chips">' + evHtml + '</div></div>' +
            '</div>' +
            '</article>'
          );
        })
        .join('');

      body.innerHTML =
        '<div class="prd-intro"><strong>' +
        esc(changes.title) +
        '</strong> · 共 ' +
        changes.changes.length +
        ' 项已确认变更。点击任意卡片可同步定位左侧原型；点击左侧页面上的 <code>R-xx</code> 标记可回跳此处。</div>' +
        unsupportedHtml +
        cardsHtml;

      body.querySelectorAll('[data-card-toggle]').forEach((head) => {
        head.addEventListener('click', () => {
          jumpToChangeFromPrd(head.getAttribute('data-card-toggle'));
        });
      });
      body.querySelectorAll('[data-jump-change]').forEach((btn) => {
        btn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          jumpToChangeFromPrd(btn.getAttribute('data-jump-change'));
        });
      });
    } else {
      const visualList = (changes.evidence?.visual || [])
        .map((e) => '<li><strong>[' + esc(e.filename) + ' · ' + esc(e.region) + ']</strong> ' + esc(e.detail) + '</li>')
        .join('');
      const docList = (changes.evidence?.documented || [])
        .map((e) => '<li><strong>[' + esc(e.filename) + ' · ' + esc(e.region) + ']</strong> ' + esc(e.detail) + '</li>')
        .join('');
      const assumptionList = (changes.evidence?.assumptions || [])
        .map((e) => '<li>' + esc(e.detail) + (e.illustrative ? '（示意项）' : '') + '</li>')
        .join('');
      const conflictList = (changes.conflicts || [])
        .map((c) => '<li><strong>' + esc(c.rule_ref) + '</strong>：' + esc(c.description) + '（状态：' + esc(c.resolution_status) + '）</li>')
        .join('');
      const qaList = (changes.open_questions || [])
        .map(
          (q) =>
            '<li><strong>' +
            esc(q.id) +
            '：</strong>' +
            esc(q.question) +
            '<br /><em>已确认回复：</em>' +
            esc(q.answer || '待确认') +
            '（来源：' +
            esc(q.answered_by || '-') +
            '）</li>'
        )
        .join('');

      body.innerHTML =
        '<div class="info-block"><h4>1. 视觉证据（仅截图可见事实，不推导隐藏权限）</h4><ul class="info-list">' +
        (visualList || '<li>无</li>') +
        '</ul></div>' +
        '<div class="info-block"><h4>2. 文档规则证据（明文业务规则）</h4><ul class="info-list">' +
        (docList || '<li>无</li>') +
        '</ul></div>' +
        '<div class="info-block"><h4>3. 假设与示意细节</h4><ul class="info-list">' +
        (assumptionList || '<li>无</li>') +
        '</ul></div>' +
        '<div class="info-block"><h4>4. 规则冲突与已确认决策</h4><ul class="info-list">' +
        (conflictList || '<li>无冲突</li>') +
        '</ul>' +
        (qaList ? '<h4 style="margin-top:10px;">关键问题澄清记录</h4><ul class="info-list">' + qaList + '</ul>' : '') +
        '</div>' +
        '<div class="info-block"><h4>5. 审批绑定与 SHA-256 指纹</h4>' +
        '<div style="font-size:12px;color:#334155;margin-bottom:6px;">审批模式：<strong>' +
        esc(approval.approval_mode === 'test_fixture' ? 'test_fixture（测试夹具预置审批，非实时人工审批）' : 'live_user（人工显式确认）') +
        '</strong><br />确认人：' +
        esc(approval.approved_by) +
        ' · 时间：' +
        esc(approval.approved_at) +
        (approval.notice ? '<br />说明：' + esc(approval.notice) : '') +
        '</div>' +
        '<div class="mono-hash">baseline: ' + esc(approval.digests.baseline_sha256) + '<br />changes: ' + esc(approval.digests.changes_sha256) + '<br />prototype: ' + esc(approval.digests.prototype_sha256) + '<br />inputs: ' + esc(approval.digests.inputs_sha256) + '</div>' +
        '</div>';
    }
  }

  function renderAll() {
    renderTopBar();
    renderPrototype();
    renderPrdPane();
  }

  // Wire top controls
  document.getElementById('btnViewBefore').addEventListener('click', () => {
    state.view = 'before';
    state.draft = null;
    state.focusedAnchorId = null;
    renderAll();
  });
  document.getElementById('btnViewAfter').addEventListener('click', () => {
    state.view = 'after';
    state.focusedAnchorId = null;
    renderAll();
  });
  document.getElementById('toggleMarkers').addEventListener('change', (ev) => {
    state.showMarkers = ev.target.checked;
    document.body.classList.toggle('markers-hidden', !state.showMarkers);
  });
  document.getElementById('roleSelect').addEventListener('change', (ev) => {
    state.roleId = ev.target.value;
    state.focusedAnchorId = null;
    renderAll();
  });
  document.getElementById('btnReset').addEventListener('click', resetAll);
  document.getElementById('tabChanges').addEventListener('click', () => {
    state.activeTab = 'changes';
    renderPrdPane();
  });
  document.getElementById('tabEvidence').addEventListener('click', () => {
    state.activeTab = 'evidence';
    renderPrdPane();
  });
  document.getElementById('protoToastClose').addEventListener('click', () => showToast(''));

  renderAll();
})();
</script>
</body>
</html>
`;

  return { html, validation };
}

export function verifyRenderedHtmlCoverage(html, changes) {
  const missingIds = [];
  for (const item of changes?.changes ?? []) {
    if (!html.includes(item.id)) {
      missingIds.push(item.id);
    }
  }
  const hasExternalLink = /<(?:script|link)\b[^>]*(?:src|href)\s*=\s*["']https?:\/\//i.test(html);
  const hasUnescapedScriptEnd = (html.match(/<\/script>/gi) || []).length !== 2;
  return {
    ok: missingIds.length === 0 && !hasExternalLink && !hasUnescapedScriptEnd,
    missingIds,
    hasExternalLink,
    hasUnescapedScriptEnd,
  };
}
