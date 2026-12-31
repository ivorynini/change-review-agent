import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].filter(Boolean);

function findChrome() {
  for (const p of CHROME_CANDIDATES) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('No Chrome/Edge executable found. Set CHROME_PATH to run browser acceptance.');
}

async function waitForDevTools(port, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`);
      if (res.ok) {
        const list = await res.json();
        const pageTarget = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
        if (pageTarget) return pageTarget.webSocketDebuggerUrl;
      }
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Timed out waiting for Chrome DevTools on port ${port}`);
}

class CdpClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.id = 0;
    this.pending = new Map();
    this.consoleErrors = [];
    this.pageErrors = [];
  }

  async connect() {
    this.ws = new WebSocket(this.wsUrl);
    await new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('error', reject, { once: true });
    });
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      } else if (msg.method === 'Runtime.exceptionThrown') {
        this.pageErrors.push(msg.params.exceptionDetails?.text || 'Runtime exception');
      } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
        this.consoleErrors.push(msg.params.args.map((a) => a.value ?? a.description).join(' '));
      }
    });
    await this.send('Page.enable');
    await this.send('Runtime.enable');
    await this.send('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 980,
      deviceScaleFactor: 1,
      mobile: false,
    });
  }

  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async goto(url) {
    await this.send('Page.navigate', { url });
    await new Promise((r) => setTimeout(r, 450));
  }

  async evalJs(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression: `(function(){ ${expression} })()`,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      throw new Error(`JS error: ${res.exceptionDetails.text}`);
    }
    return res.result?.value;
  }

  async screenshot(outPath) {
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' });
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, Buffer.from(data, 'base64'));
  }

  close() {
    this.ws?.close();
  }
}

async function runDemoAcceptance(cdp, screenshotDir) {
  const demoUrl = pathToFileURL(path.join(ROOT, 'demo', 'review.html')).href;
  await cdp.goto(demoUrl);

  // 1. Capture initial After view screenshot
  if (screenshotDir) {
    await cdp.screenshot(path.join(screenshotDir, 'demo-after.png'));
  }

  // 2. Check Before view has NO "修改并重新提交" button, retains PR-2026-0418 & 3 review notes
  await cdp.evalJs(`document.getElementById('btnViewBefore').click();`);
  const beforeState = await cdp.evalJs(`
    return {
      recordId: document.querySelector('[data-testid="record-id"]')?.textContent,
      status: document.querySelector('[data-testid="status-badge"]')?.textContent,
      hasEditBtn: Boolean(document.querySelector('[data-ctrl-id="btn_edit_resubmit"]')),
      historyCount: document.querySelectorAll('[data-testid="review-history"] .history-row').length,
      buttons: [...document.querySelectorAll('.action-bar button.ui-btn')].map(b => b.textContent),
    };
  `);
  assert.equal(beforeState.recordId, 'PR-2026-0418');
  assert.equal(beforeState.status, '已驳回');
  assert.equal(beforeState.hasEditBtn, false, 'Before view must NOT expose Edit and Resubmit');
  assert.equal(beforeState.historyCount, 3);
  assert.deepEqual(beforeState.buttons, ['导出单据', '复制为新申请']);

  // 3. Switch to After: submitter sees button, approver does NOT
  await cdp.evalJs(`document.getElementById('btnViewAfter').click();`);
  const afterSubmitter = await cdp.evalJs(`return Boolean(document.querySelector('[data-ctrl-id="btn_edit_resubmit"]'));`);
  assert.equal(afterSubmitter, true, 'Submitter in After Rejected must see Edit and Resubmit');

  await cdp.evalJs(`
    const sel = document.getElementById('roleSelect');
    sel.value = 'approver';
    sel.dispatchEvent(new Event('change'));
  `);
  const afterApprover = await cdp.evalJs(`return Boolean(document.querySelector('[data-ctrl-id="btn_edit_resubmit"]'));`);
  assert.equal(afterApprover, false, 'Approver in After Rejected must NOT see Edit and Resubmit');

  // Switch back to submitter
  await cdp.evalJs(`
    const sel = document.getElementById('roleSelect');
    sel.value = 'submitter';
    sel.dispatchEvent(new Event('change'));
  `);

  // 4. Bidirectional jump: Prototype markers (primary button AND secondary banner) -> SAME R-01 PRD card,
  //    while clicking R-01 in PRD jumps to the primary target btn_edit_resubmit!
  const r01MarkerCount = await cdp.evalJs(`return document.querySelectorAll('[data-marker-change-id="R-01"]').length;`);
  assert.equal(r01MarkerCount, 2, 'R-01 must render markers on both btn_edit_resubmit and status_banner');

  await cdp.evalJs(`document.querySelector('[data-anchor-id="status_banner"] [data-marker-change-id="R-01"]').click();`);
  const afterBannerMarker = await cdp.evalJs(`
    return {
      activeCard: document.querySelector('.change-card.active')?.getAttribute('data-prd-card-id'),
      focusedAnchor: document.querySelector('.anchor-focused')?.getAttribute('data-anchor-id'),
    };
  `);
  assert.equal(afterBannerMarker.activeCard, 'R-01', 'Clicking secondary banner R-01 marker must open R-01 PRD card');
  assert.equal(afterBannerMarker.focusedAnchor, 'status_banner');

  await cdp.evalJs(`document.querySelector('[data-jump-change="R-01"]').click();`);
  const afterPrdJumpR01 = await cdp.evalJs(`return document.querySelector('.anchor-focused')?.getAttribute('data-anchor-id');`);
  assert.equal(afterPrdJumpR01, 'btn_edit_resubmit', 'Clicking R-01 in PRD must jump to primary target btn_edit_resubmit');

  await cdp.evalJs(`document.querySelector('[data-anchor-id="btn_edit_resubmit"] [data-marker-change-id="R-01"]').click();`);
  const activeCardAfterMarker = await cdp.evalJs(`return document.querySelector('.change-card.active')?.getAttribute('data-prd-card-id');`);
  assert.equal(activeCardAfterMarker, 'R-01', 'Clicking on-page R-01 button marker must activate R-01 PRD card');

  // 5. Bidirectional jump: PRD card R-02 -> Prototype scene & focused anchor
  await cdp.evalJs(`document.querySelector('[data-jump-change="R-02"]').click();`);
  const jumpedR02 = await cdp.evalJs(`
    return {
      sceneText: document.getElementById('sceneChip')?.textContent,
      focusedAnchor: document.querySelector('.anchor-focused')?.getAttribute('data-anchor-id'),
    };
  `);
  assert.ok(jumpedR02.sceneText.includes('待审批'), `Expected resubmitted scene, got ${jumpedR02.sceneText}`);
  assert.equal(jumpedR02.focusedAnchor, 'approval_flow');

  // 6. Reset to initial scene
  await cdp.evalJs(`document.getElementById('btnReset').click();`);
  const afterReset = await cdp.evalJs(`
    return {
      status: document.querySelector('[data-testid="status-badge"]')?.textContent,
      historyCount: document.querySelectorAll('[data-testid="review-history"] .history-row').length,
    };
  `);
  assert.equal(afterReset.status, '已驳回');
  assert.equal(afterReset.historyCount, 3);

  // 7. Turn OFF Show Changes markers and confirm interaction STILL works!
  await cdp.evalJs(`
    const cb = document.getElementById('toggleMarkers');
    cb.checked = false;
    cb.dispatchEvent(new Event('change'));
  `);
  const markersHidden = await cdp.evalJs(`return document.body.classList.contains('markers-hidden');`);
  assert.equal(markersHidden, true);

  // Click Edit and Resubmit while markers are hidden!
  await cdp.evalJs(`document.querySelector('[data-ctrl-id="btn_edit_resubmit"]').click();`);
  const editMode = await cdp.evalJs(`
    return {
      hasReasonInput: Boolean(document.querySelector('[data-edit-field="reason"]')),
      hasQtyInput: Boolean(document.querySelector('[data-edit-item-qty="1"]')),
      hasSubmitBtn: Boolean(document.querySelector('[data-ctrl-id="btn_submit_resubmit"]')),
    };
  `);
  assert.equal(editMode.hasReasonInput, true);
  assert.equal(editMode.hasQtyInput, true);
  assert.equal(editMode.hasSubmitBtn, true);

  // Edit fields & item qty (4 -> 2 monitors => 6800 + 2*2450 + 2000 = 13700) and resubmit!
  await cdp.evalJs(`
    const reason = document.querySelector('[data-edit-field="reason"]');
    reason.value = '已补充 Q2 预算归属并核减显示器数量至 2 台。';
    reason.dispatchEvent(new Event('input'));
    const qty = document.querySelector('[data-edit-item-qty="1"]');
    qty.value = '2';
    qty.dispatchEvent(new Event('input'));
    document.querySelector('[data-ctrl-id="btn_submit_resubmit"]').click();
  `);

  const resubmitted = await cdp.evalJs(`
    const nodes = [...document.querySelectorAll('[data-testid="approval-flow"] .flow-node')].map(n => ({
      name: n.querySelector('.flow-node-name')?.textContent,
      isActive: n.classList.contains('node-active'),
    }));
    const histNotes = [...document.querySelectorAll('[data-testid="review-history"] .history-note')].map(n => n.textContent);
    return {
      recordId: document.querySelector('[data-testid="record-id"]')?.textContent,
      status: document.querySelector('[data-testid="status-badge"]')?.textContent,
      totalText: document.querySelector('[data-anchor-id="field_total_amount"] .meta-value')?.textContent,
      nodes,
      histCount: histNotes.length,
      preservedOriginal3: histNotes[0].includes('申请研发测试环境设备采购') && histNotes[1].includes('同意采购') && histNotes[2].includes('预算归属说明'),
    };
  `);

  assert.equal(resubmitted.recordId, 'PR-2026-0418');
  assert.equal(resubmitted.status, '待审批');
  assert.equal(resubmitted.totalText, '¥13,700.00');
  assert.equal(resubmitted.nodes[0].isActive, true, 'Node 1 直属主管审批 must be active after restart');
  assert.equal(resubmitted.nodes[1].isActive, false);
  assert.equal(resubmitted.histCount, 4);
  assert.equal(resubmitted.preservedOriginal3, true, 'All 3 original historical review notes must remain intact');

  // Turn markers back ON and capture resubmitted screenshot
  await cdp.evalJs(`
    const cb = document.getElementById('toggleMarkers');
    cb.checked = true;
    cb.dispatchEvent(new Event('change'));
  `);
  if (screenshotDir) {
    await cdp.screenshot(path.join(screenshotDir, 'demo-resubmitted.png'));
  }

  console.log('✓ Browser acceptance PASSED for demo/review.html (rejection-resubmit)');
}

async function runSecondExampleAcceptance(cdp, screenshotDir) {
  const secondUrl = pathToFileURL(path.join(ROOT, 'examples', 'expense-withdraw-cleanup', 'review.html')).href;
  await cdp.goto(secondUrl);

  // 1. After view: "加急催办" MUST be absent, "撤回修改" visible to applicant, hidden for finance
  const afterApplicant = await cdp.evalJs(`
    return {
      recordId: document.querySelector('[data-testid="record-id"]')?.textContent,
      hasUrgeBtn: Boolean(document.querySelector('[data-ctrl-id="btn_urge"]')),
      hasWithdrawBtn: Boolean(document.querySelector('[data-ctrl-id="btn_withdraw_edit"]')),
      hasPrdOnlyCard: Boolean(document.querySelector('[data-prd-card-id="R-03"] .target-tag.prd-only')),
    };
  `);
  assert.equal(afterApplicant.recordId, 'EXP-2026-0912');
  assert.equal(afterApplicant.hasUrgeBtn, false, 'Deleted button btn_urge must be absent in After');
  assert.equal(afterApplicant.hasWithdrawBtn, true);
  assert.equal(afterApplicant.hasPrdOnlyCard, true);

  // 2. Click R-02 (remove) in PRD -> must jump to Before view and highlight btn_urge!
  await cdp.evalJs(`document.querySelector('[data-jump-change="R-02"]').click();`);
  const beforeRemoval = await cdp.evalJs(`
    return {
      viewText: document.getElementById('viewChip')?.textContent,
      hasUrgeBtn: Boolean(document.querySelector('[data-ctrl-id="btn_urge"]')),
      focusedAnchor: document.querySelector('.anchor-focused')?.getAttribute('data-anchor-id'),
    };
  `);
  assert.ok(beforeRemoval.viewText.includes('Before'));
  assert.equal(beforeRemoval.hasUrgeBtn, true, 'Deleted button btn_urge must exist in Before');
  assert.equal(beforeRemoval.focusedAnchor, 'btn_urge');

  // 3. Switch to After, test finance role hides withdraw button, applicant can withdraw -> edit -> resubmit
  await cdp.evalJs(`
    document.getElementById('btnViewAfter').click();
    const sel = document.getElementById('roleSelect');
    sel.value = 'finance';
    sel.dispatchEvent(new Event('change'));
  `);
  const financeWithdraw = await cdp.evalJs(`return Boolean(document.querySelector('[data-ctrl-id="btn_withdraw_edit"]'));`);
  assert.equal(financeWithdraw, false);

  await cdp.evalJs(`
    const sel = document.getElementById('roleSelect');
    sel.value = 'applicant';
    sel.dispatchEvent(new Event('change'));
    document.querySelector('[data-ctrl-id="btn_withdraw_edit"]').click();
    const title = document.querySelector('[data-edit-field="invoice_title"]');
    title.value = '星河数智科技有限公司（杭州分公司）';
    title.dispatchEvent(new Event('input'));
    document.querySelector('[data-ctrl-id="btn_resubmit_exp"]').click();
  `);
  const expResubmitted = await cdp.evalJs(`
    const nodes = [...document.querySelectorAll('[data-testid="approval-flow"] .flow-node')].map(n => n.classList.contains('node-active'));
    return {
      status: document.querySelector('[data-testid="status-badge"]')?.textContent,
      node1Active: nodes[0],
      histCount: document.querySelectorAll('[data-testid="review-history"] .history-row').length,
      invoice: document.querySelector('[data-anchor-id="field_invoice_title"] .meta-value')?.textContent,
    };
  `);
  assert.equal(expResubmitted.status, '待主管审批');
  assert.equal(expResubmitted.node1Active, true);
  assert.equal(expResubmitted.histCount, 3);
  assert.equal(expResubmitted.invoice, '星河数智科技有限公司（杭州分公司）');

  if (screenshotDir) {
    await cdp.screenshot(path.join(screenshotDir, 'expense-resubmitted.png'));
  }

  console.log('✓ Browser acceptance PASSED for examples/expense-withdraw-cleanup/review.html');
}

async function runSealExampleAcceptance(cdp, screenshotDir) {
  const sealPath = path.join(ROOT, 'examples', 'seal-application-expedite', 'review.html');
  if (!fs.existsSync(sealPath)) return;
  const sealUrl = pathToFileURL(sealPath).href;
  await cdp.goto(sealUrl);

  // 1. Live approval pill visible & Before view has NO expedite entry or expedite_reason field
  const approvalText = await cdp.evalJs(`return document.getElementById('approvalPill')?.textContent;`);
  assert.ok(approvalText.includes('已审批确认'), `Expected live_user approval pill, got: ${approvalText}`);

  await cdp.evalJs(`document.getElementById('btnViewBefore').click();`);
  const beforeSeal = await cdp.evalJs(`
    return {
      recordId: document.querySelector('[data-testid="record-id"]')?.textContent,
      status: document.querySelector('[data-testid="status-badge"]')?.textContent,
      hasApplyBtn: Boolean(document.querySelector('[data-ctrl-id="btn_apply_expedite"]')),
      hasReasonField: Boolean(document.querySelector('[data-anchor-id="field_expedite_reason"]')),
    };
  `);
  assert.equal(beforeSeal.recordId, 'SEAL-2026-0309');
  assert.equal(beforeSeal.status, '法务审核中');
  assert.equal(beforeSeal.hasApplyBtn, false, 'Before view must NOT have expedite button');
  assert.equal(beforeSeal.hasReasonField, false, 'Before view must NOT show expedite_reason');

  // 2. After view: legal reviewer CANNOT see expedite button (cannot apply on behalf)
  await cdp.evalJs(`
    document.getElementById('btnViewAfter').click();
    const sel = document.getElementById('roleSelect');
    sel.value = 'legal';
    sel.dispatchEvent(new Event('change'));
  `);
  const legalBeforeExpedite = await cdp.evalJs(`return Boolean(document.querySelector('[data-ctrl-id="btn_apply_expedite"]'));`);
  assert.equal(legalBeforeExpedite, false, 'Legal reviewer must NOT see apply-expedite button');

  // 3. Switch to applicant: sees apply button + R-01 markers on button & banner; R-03 is PRD-only
  await cdp.evalJs(`
    const sel = document.getElementById('roleSelect');
    sel.value = 'applicant';
    sel.dispatchEvent(new Event('change'));
  `);
  const applicantInitial = await cdp.evalJs(`
    return {
      hasApplyBtn: Boolean(document.querySelector('[data-ctrl-id="btn_apply_expedite"]')),
      r01Markers: document.querySelectorAll('[data-marker-change-id="R-01"]').length,
      hasR03PrdOnly: Boolean(document.querySelector('[data-prd-card-id="R-03"] .target-tag.prd-only')),
    };
  `);
  assert.equal(applicantInitial.hasApplyBtn, true);
  assert.equal(applicantInitial.r01Markers, 2, 'R-01 must appear on both btn_apply_expedite and status_banner');
  assert.equal(applicantInitial.hasR03PrdOnly, true);

  // 4. Empty expedite_reason MUST block submission with validation error!
  await cdp.evalJs(`
    document.querySelector('[data-ctrl-id="btn_apply_expedite"]').click();
    document.querySelector('[data-ctrl-id="btn_submit_expedite"]').click();
  `);
  const emptyBlocked = await cdp.evalJs(`
    return {
      sceneText: document.getElementById('sceneChip')?.textContent,
      errorText: document.querySelector('.field-error')?.textContent,
      histCount: document.querySelectorAll('[data-testid="review-history"] .history-row').length,
      hasExtraBadge: Boolean(document.querySelector('[data-testid="extra-badge"]')),
    };
  `);
  assert.ok(emptyBlocked.sceneText.includes('填写加急原因'), `Must remain in editing scene when reason empty, got: ${emptyBlocked.sceneText}`);
  assert.ok(emptyBlocked.errorText && emptyBlocked.errorText.includes('加急原因'), `Must show required error, got: ${emptyBlocked.errorText}`);
  assert.equal(emptyBlocked.histCount, 2, 'Empty submit must NOT append history');
  assert.equal(emptyBlocked.hasExtraBadge, false);

  if (screenshotDir) {
    await cdp.screenshot(path.join(screenshotDir, 'seal-empty-blocked.png'));
  }

  // 5. Fill non-empty expedite_reason & submit -> verify status stays 「法务审核中」 + 「已加急」,
  //    all 3 nodes preserved (node 2 still active, NOT skipped!), history preserved + appended,
  //    and applicant CANNOT apply again (btn_apply_expedite gone)!
  const reasonVal = '华东大客户季度末 6 月 30 日前必须完成双签归档，涉及 32 万季度回款结算。';
  await cdp.evalJs(`
    const input = document.querySelector('[data-edit-field="expedite_reason"]');
    input.value = ${JSON.stringify(reasonVal)};
    input.dispatchEvent(new Event('input'));
    document.querySelector('[data-ctrl-id="btn_submit_expedite"]').click();
  `);
  const afterExpediteApplicant = await cdp.evalJs(`
    const nodes = [...document.querySelectorAll('[data-testid="approval-flow"] .flow-node')].map(n => ({
      name: n.querySelector('.flow-node-name')?.textContent,
      approved: n.classList.contains('node-approved'),
      active: n.classList.contains('node-active'),
    }));
    const histNotes = [...document.querySelectorAll('[data-testid="review-history"] .history-note')].map(n => n.textContent);
    return {
      recordId: document.querySelector('[data-testid="record-id"]')?.textContent,
      status: document.querySelector('[data-testid="status-badge"]')?.textContent,
      extraBadge: document.querySelector('[data-testid="extra-badge"]')?.textContent,
      hasApplyBtn: Boolean(document.querySelector('[data-ctrl-id="btn_apply_expedite"]')),
      reasonDisplayed: document.querySelector('[data-anchor-id="field_expedite_reason"] .meta-value')?.textContent,
      nodes,
      histCount: histNotes.length,
      preservedOriginal2: histNotes[0].includes('提交华东区补充协议用印申请') && histNotes[1].includes('业务合作真实'),
      appended3rd: histNotes[2]?.includes('季度回款结算'),
    };
  `);
  assert.equal(afterExpediteApplicant.recordId, 'SEAL-2026-0309');
  assert.equal(afterExpediteApplicant.status, '法务审核中', 'Status must remain 法务审核中');
  assert.equal(afterExpediteApplicant.extraBadge, '已加急', 'Extra badge must show 已加急');
  assert.equal(afterExpediteApplicant.hasApplyBtn, false, 'Applicant must NOT be able to apply again');
  assert.equal(afterExpediteApplicant.reasonDisplayed, reasonVal);
  assert.equal(afterExpediteApplicant.nodes.length, 3);
  assert.equal(afterExpediteApplicant.nodes[0].approved, true);
  assert.equal(afterExpediteApplicant.nodes[1].active, true, 'Node 2 法务合规审核 must remain active (NOT skipped)');
  assert.equal(afterExpediteApplicant.nodes[2].active, false);
  assert.equal(afterExpediteApplicant.histCount, 3);
  assert.equal(afterExpediteApplicant.preservedOriginal2, true);
  assert.equal(afterExpediteApplicant.appended3rd, true);

  if (screenshotDir) {
    await cdp.screenshot(path.join(screenshotDir, 'seal-expedited-applicant.png'));
  }

  // 6. Switch to legal reviewer role -> CAN view 「已加急」 badge + expedite reason, CANNOT apply on behalf!
  await cdp.evalJs(`
    const sel = document.getElementById('roleSelect');
    sel.value = 'legal';
    sel.dispatchEvent(new Event('change'));
  `);
  const afterExpediteLegal = await cdp.evalJs(`
    return {
      status: document.querySelector('[data-testid="status-badge"]')?.textContent,
      extraBadge: document.querySelector('[data-testid="extra-badge"]')?.textContent,
      reasonDisplayed: document.querySelector('[data-anchor-id="field_expedite_reason"] .meta-value')?.textContent,
      hasApplyBtn: Boolean(document.querySelector('[data-ctrl-id="btn_apply_expedite"]')),
      buttons: [...document.querySelectorAll('.action-bar button.ui-btn')].map(b => b.textContent),
    };
  `);
  assert.equal(afterExpediteLegal.status, '法务审核中');
  assert.equal(afterExpediteLegal.extraBadge, '已加急');
  assert.equal(afterExpediteLegal.reasonDisplayed, reasonVal);
  assert.equal(afterExpediteLegal.hasApplyBtn, false, 'Legal reviewer must NOT have apply button');
  assert.deepEqual(afterExpediteLegal.buttons, ['下载附件']);

  if (screenshotDir) {
    await cdp.screenshot(path.join(screenshotDir, 'seal-expedited-legal.png'));
  }

  console.log('✓ Browser acceptance PASSED for examples/seal-application-expedite/review.html');
}

async function main() {
  const chromePath = findChrome();
  const port = 19222 + Math.floor(Math.random() * 500);
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cra-cdp-'));
  const screenshotDir = process.env.SAVE_SCREENSHOTS_DIR ? path.resolve(process.env.SAVE_SCREENSHOTS_DIR) : null;

  const chrome = spawn(
    chromePath,
    [
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      '--disable-crash-reporter',
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${userDataDir}`,
      'about:blank',
    ],
    { stdio: 'ignore' }
  );

  let cdp;
  try {
    const wsUrl = await waitForDevTools(port);
    cdp = new CdpClient(wsUrl);
    await cdp.connect();

    await runDemoAcceptance(cdp, screenshotDir);
    await runSecondExampleAcceptance(cdp, screenshotDir);
    await runSealExampleAcceptance(cdp, screenshotDir);

    assert.equal(cdp.consoleErrors.length, 0, `Console errors: ${cdp.consoleErrors.join('; ')}`);
    assert.equal(cdp.pageErrors.length, 0, `Page errors: ${cdp.pageErrors.join('; ')}`);
    console.log('✓ Zero console errors and zero uncaught page exceptions across all HTML review pages.');
  } finally {
    cdp?.close();
    chrome.kill();
    await new Promise((r) => setTimeout(r, 300));
    fs.rmSync(userDataDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('✗ Browser acceptance FAILED:', err);
  process.exit(1);
});
