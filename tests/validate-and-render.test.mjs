import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateBundle } from '../src/validate.mjs';
import { renderReviewHtml, verifyRenderedHtmlCoverage } from '../src/render.mjs';
import { computeArtifactDigests } from '../src/hash.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const FIXTURE_DIR = path.join(ROOT, 'examples', 'rejection-resubmit', 'fixture');
const INPUTS_DIR = path.join(ROOT, 'examples', 'rejection-resubmit', 'inputs');

function loadReferenceFixture() {
  return {
    baseline: JSON.parse(fs.readFileSync(path.join(FIXTURE_DIR, 'baseline.json'), 'utf8')),
    changes: JSON.parse(fs.readFileSync(path.join(FIXTURE_DIR, 'changes.json'), 'utf8')),
    prototype: JSON.parse(fs.readFileSync(path.join(FIXTURE_DIR, 'prototype.json'), 'utf8')),
    approval: JSON.parse(fs.readFileSync(path.join(FIXTURE_DIR, 'approval.json'), 'utf8')),
    inputsDir: INPUTS_DIR,
  };
}

function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function reapprove(bundle) {
  const digests = computeArtifactDigests(bundle);
  return {
    ...bundle.approval,
    approved_change_ids: bundle.changes.changes.map((c) => c.id),
    digests,
  };
}

test('positive: reference demo fixture validates and renders linked R-01 and R-02 without external links', () => {
  const bundle = loadReferenceFixture();
  const res = validateBundle(bundle);
  assert.equal(res.ok, true, JSON.stringify(res.errors));
  assert.deepEqual(res.coveredChangeIds, ['R-01', 'R-02']);

  const { html } = renderReviewHtml(bundle);
  const cov = verifyRenderedHtmlCoverage(html, bundle.changes);
  assert.equal(cov.ok, true, JSON.stringify(cov));
  assert.ok(html.includes('PR-2026-0418'));
  assert.ok(html.includes('修改并重新提交'));
  assert.ok(html.includes('测试夹具审批'));
});

test('negative: missing approval produces no formal HTML and fails with MISSING_APPROVAL', () => {
  const bundle = loadReferenceFixture();
  bundle.approval = null;
  assert.throws(
    () => renderReviewHtml(bundle),
    (err) => err.validation?.errors.some((e) => e.code === 'MISSING_APPROVAL')
  );
});

test('negative: editing approved changes.json invalidates approval (STALE_APPROVAL_DIGEST)', () => {
  const bundle = loadReferenceFixture();
  bundle.changes = deepClone(bundle.changes);
  bundle.changes.changes[0].summary = '修改了已审批摘要但未重新审批';
  const res = validateBundle(bundle);
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.code === 'STALE_APPROVAL_DIGEST' && e.message.includes('changes_sha256')));
});

test('negative: editing approved baseline.json invalidates approval (STALE_APPROVAL_DIGEST)', () => {
  const bundle = loadReferenceFixture();
  bundle.baseline = deepClone(bundle.baseline);
  bundle.baseline.record_id = 'PR-2026-9999';
  const res = validateBundle(bundle);
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.code === 'STALE_APPROVAL_DIGEST' && e.message.includes('baseline_sha256')));
});

test('negative: editing an input file invalidates inputs_sha256', () => {
  const bundle = loadReferenceFixture();
  const tmpInputs = fs.mkdtempSync(path.join(os.tmpdir(), 'cra-inputs-'));
  try {
    fs.cpSync(INPUTS_DIR, tmpInputs, { recursive: true });
    fs.appendFileSync(path.join(tmpInputs, 'request.md'), '\n补充：临时改需求\n', 'utf8');
    bundle.inputsDir = tmpInputs;
    const res = validateBundle(bundle);
    assert.equal(res.ok, false);
    assert.ok(res.errors.some((e) => e.code === 'STALE_APPROVAL_DIGEST' && e.message.includes('inputs_sha256')));
  } finally {
    fs.rmSync(tmpInputs, { recursive: true, force: true });
  }
});

test('negative: unresolved blocking question rejects rendering', () => {
  const bundle = loadReferenceFixture();
  bundle.changes = deepClone(bundle.changes);
  bundle.changes.open_questions[0].status = 'pending';
  bundle.approval = reapprove(bundle);
  const res = validateBundle(bundle);
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.code === 'UNRESOLVED_BLOCKING_QUESTION'));
});

test('negative: duplicate change IDs are rejected', () => {
  const bundle = loadReferenceFixture();
  bundle.changes = deepClone(bundle.changes);
  bundle.changes.changes.push(deepClone(bundle.changes.changes[0]));
  const res = validateBundle({ ...bundle, requireApproval: false });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.code === 'DUPLICATE_CHANGE_ID'));
});

test('negative: unknown change ID referenced by prototype is rejected', () => {
  const bundle = loadReferenceFixture();
  bundle.prototype = deepClone(bundle.prototype);
  bundle.prototype.scenes[0].controls[2].change_ids = ['R-99'];
  const res = validateBundle({ ...bundle, requireApproval: false });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.code === 'UNKNOWN_CHANGE_ID'));
});

test('negative: dangling anchor target is rejected', () => {
  const bundle = loadReferenceFixture();
  bundle.changes = deepClone(bundle.changes);
  bundle.changes.changes[0].target.anchor_id = 'non_existent_anchor';
  const res = validateBundle({ ...bundle, requireApproval: false });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.code === 'DANGLING_AFTER_ANCHOR'));
});

test('negative: unsupported shape (>2 roles or >3 scenes) is rejected', () => {
  const bundle = loadReferenceFixture();
  bundle.baseline = deepClone(bundle.baseline);
  bundle.baseline.roles.push({ id: 'auditor', label: '审计员', description: '第三角色' });
  let res = validateBundle({ ...bundle, requireApproval: false });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.code === 'UNSUPPORTED_ROLE_COUNT'));

  const bundle2 = loadReferenceFixture();
  bundle2.prototype = deepClone(bundle2.prototype);
  bundle2.prototype.scenes.push({ ...deepClone(bundle2.prototype.scenes[0]), id: 'scene_4', label: '第四场景' });
  res = validateBundle({ ...bundle2, requireApproval: false });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.code === 'UNSUPPORTED_SCENE_COUNT'));
});

test('negative: arbitrary JS field or unsupported action in prototype.json is rejected', () => {
  const bundle = loadReferenceFixture();
  bundle.prototype = deepClone(bundle.prototype);
  bundle.prototype.scenes[0].controls[2].action = { type: 'eval_js', script: 'alert(1)' };
  const res = validateBundle({ ...bundle, requireApproval: false });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.code === 'FORBIDDEN_CODE_FIELD'));
  assert.ok(res.errors.some((e) => e.code === 'UNSUPPORTED_ACTION_TYPE'));
});

test('negative: deletion change targeting after or still present in after is rejected', () => {
  const bundle = loadReferenceFixture();
  bundle.changes = deepClone(bundle.changes);
  bundle.changes.changes.push({
    ...deepClone(bundle.changes.changes[0]),
    id: 'R-03',
    kind: 'remove',
    target: {
      mode: 'visual',
      view: 'before',
      scene_id: 'rejected_after',
      anchor_id: 'btn_copy_new',
    },
  });
  // btn_copy_new is STILL present in rejected_after controls -> must be rejected!
  const res = validateBundle({ ...bundle, requireApproval: false });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.code === 'REMOVED_ANCHOR_STILL_IN_AFTER'));
});

test('positive: script-breakout payloads in case text are safely escaped in rendered HTML', () => {
  const bundle = loadReferenceFixture();
  bundle.baseline = deepClone(bundle.baseline);
  bundle.baseline.subtitle = '</script><script>window.__xss=1</script>';
  bundle.approval = reapprove(bundle);
  const { html } = renderReviewHtml(bundle);
  const cov = verifyRenderedHtmlCoverage(html, bundle.changes);
  assert.equal(cov.ok, true, JSON.stringify(cov));
  assert.ok(!html.includes('</script><script>window.__xss=1'));
});

test('positive & negative: prd_only change requires non-empty reason', () => {
  const bundle = loadReferenceFixture();
  bundle.changes = deepClone(bundle.changes);
  bundle.changes.changes.push({
    ...deepClone(bundle.changes.changes[1]),
    id: 'R-03',
    title: '纯行为通知规则',
    target: { mode: 'prd_only', reason: '' },
  });
  let res = validateBundle({ ...bundle, requireApproval: false });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.code === 'MISSING_PRD_ONLY_REASON'));

  bundle.changes.changes[2].target.reason = '仅涉及后台站内信通知，当前单据详情页无独立可视化控件。';
  bundle.approval = reapprove(bundle);
  res = validateBundle(bundle);
  assert.equal(res.ok, true, JSON.stringify(res.errors));
  const { html } = renderReviewHtml(bundle);
  assert.ok(html.includes('R-03'));
});

test('positive: second distinct request (expense-withdraw-cleanup with add/remove/prd_only) renders without template changes', () => {
  const dir = path.join(ROOT, 'examples', 'expense-withdraw-cleanup', 'fixture');
  const inputs = path.join(ROOT, 'examples', 'expense-withdraw-cleanup', 'inputs');
  const bundle = {
    baseline: JSON.parse(fs.readFileSync(path.join(dir, 'baseline.json'), 'utf8')),
    changes: JSON.parse(fs.readFileSync(path.join(dir, 'changes.json'), 'utf8')),
    prototype: JSON.parse(fs.readFileSync(path.join(dir, 'prototype.json'), 'utf8')),
    approval: JSON.parse(fs.readFileSync(path.join(dir, 'approval.json'), 'utf8')),
    inputsDir: inputs,
  };
  const res = validateBundle(bundle);
  assert.equal(res.ok, true, JSON.stringify(res.errors));
  assert.deepEqual(res.coveredChangeIds, ['R-01', 'R-02', 'R-03']);
  const { html } = renderReviewHtml(bundle);
  const cov = verifyRenderedHtmlCoverage(html, bundle.changes);
  assert.equal(cov.ok, true, JSON.stringify(cov));
  assert.ok(html.includes('EXP-2026-0912'));
  assert.ok(html.includes('加急催办'));
  assert.ok(html.includes('撤回修改'));
});

test('negative (diff check): silently removing untouched baseline control "导出单据" from After scene fails with UNDECLARED_CONTROL_REMOVED', () => {
  const bundle = loadReferenceFixture();
  bundle.prototype = deepClone(bundle.prototype);
  bundle.prototype.scenes[0].controls = bundle.prototype.scenes[0].controls.filter((c) => c.id !== 'btn_export');
  const res = validateBundle({ ...bundle, requireApproval: false });
  assert.equal(res.ok, false);
  const err = res.errors.find((e) => e.code === 'UNDECLARED_CONTROL_REMOVED');
  assert.ok(err, JSON.stringify(res.errors));
  assert.equal(err.scene_id, 'rejected_after');
  assert.equal(err.control_id, 'btn_export');
  assert.equal(err.diff_type, 'control_removed');
});

test('negative (diff check): undeclared banner text/tone change in comparable After scene fails with UNDECLARED_BANNER_CHANGED, and passes once annotated via secondary_targets', () => {
  const bundle = loadReferenceFixture();
  bundle.changes = deepClone(bundle.changes);
  // Remove secondary_targets covering status_banner -> must fail
  delete bundle.changes.changes[0].secondary_targets;
  const failRes = validateBundle({ ...bundle, requireApproval: false });
  assert.equal(failRes.ok, false);
  const err = failRes.errors.find((e) => e.code === 'UNDECLARED_BANNER_CHANGED');
  assert.ok(err, JSON.stringify(failRes.errors));
  assert.equal(err.scene_id, 'rejected_after');
  assert.equal(err.anchor_id, 'status_banner');
  assert.ok(err.diff_type.includes('banner_tone_changed'));
  assert.ok(err.diff_type.includes('banner_title_changed'));
  assert.ok(err.diff_type.includes('banner_text_changed'));

  // Re-add secondary_targets covering status_banner -> must pass
  bundle.changes.changes[0].secondary_targets = [
    { view: 'after', scene_id: 'rejected_after', anchor_id: 'status_banner' },
  ];
  const passRes = validateBundle({ ...bundle, requireApproval: false });
  assert.equal(passRes.ok, true, JSON.stringify(passRes.errors));
});

test('negative (diff check): undeclared control label, role visibility, or added control fails with exact scene, control, and diff_type', () => {
  const bundle = loadReferenceFixture();
  bundle.prototype = deepClone(bundle.prototype);
  // Mutate btn_export label and visible_roles
  const exportCtrl = bundle.prototype.scenes[0].controls.find((c) => c.id === 'btn_export');
  exportCtrl.label = '下载单据';
  exportCtrl.visible_roles = ['submitter'];
  // Add an undeclared control
  bundle.prototype.scenes[0].controls.push({
    id: 'btn_secret',
    anchor_id: 'btn_secret',
    label: '隐藏按钮',
    style: 'secondary',
    visible_roles: ['submitter'],
    action: { type: 'simulated_notice', message: 'test' },
  });
  const res = validateBundle({ ...bundle, requireApproval: false });
  assert.equal(res.ok, false);
  const modErr = res.errors.find((e) => e.code === 'UNDECLARED_CONTROL_MODIFIED');
  assert.ok(modErr, JSON.stringify(res.errors));
  assert.equal(modErr.scene_id, 'rejected_after');
  assert.equal(modErr.control_id, 'btn_export');
  assert.ok(modErr.diff_type.includes('control_label_changed'));
  assert.ok(modErr.diff_type.includes('control_roles_changed'));

  const addErr = res.errors.find((e) => e.code === 'UNDECLARED_CONTROL_ADDED');
  assert.ok(addErr, JSON.stringify(res.errors));
  assert.equal(addErr.scene_id, 'rejected_after');
  assert.equal(addErr.control_id, 'btn_secret');
  assert.equal(addErr.diff_type, 'control_added');
});

test('negative (complete fixture): keeping 1 pending blocking question blocks BOTH approve (requireApproval:false) and render (with matching approval) specifically with UNRESOLVED_BLOCKING_QUESTION', () => {
  const draftDir = path.join(ROOT, 'examples', 'seal-application-expedite', 'draft');
  const inputs = path.join(ROOT, 'examples', 'seal-application-expedite', 'inputs');
  const baseline = JSON.parse(fs.readFileSync(path.join(draftDir, 'baseline.json'), 'utf8'));
  const changes = JSON.parse(fs.readFileSync(path.join(draftDir, 'changes.json'), 'utf8'));
  const prototype = JSON.parse(fs.readFileSync(path.join(draftDir, 'prototype.json'), 'utf8'));

  // Keep structurally complete bundle, set all changes approved, but leave Q-01 pending!
  changes.changes.forEach((c) => { c.status = 'approved'; });
  changes.open_questions[0].status = 'pending';

  // 1) Pre-approval gate (used by CLI approve) must fail SOLELY with UNRESOLVED_BLOCKING_QUESTION (not MISSING_PROTOTYPE)
  const preRes = validateBundle({ baseline, changes, prototype, inputsDir: inputs, requireApproval: false });
  assert.equal(preRes.ok, false);
  assert.deepEqual(preRes.errors.map((e) => e.code), ['UNRESOLVED_BLOCKING_QUESTION']);

  // 2) Formal render gate (even with matching SHA-256 approval) must also fail SOLELY with UNRESOLVED_BLOCKING_QUESTION
  const digests = computeArtifactDigests({ baseline, changes, prototype, inputsDir: inputs });
  const approval = {
    schema_version: '1.0',
    case_id: baseline.case_id,
    approval_id: 'APR-TEST-UBQ',
    approval_mode: 'test_fixture',
    is_live_user_approval: false,
    approved_by: 'unit-test',
    approved_at: new Date().toISOString(),
    approved_change_ids: changes.changes.map((c) => c.id),
    digests,
  };
  assert.throws(
    () => renderReviewHtml({ baseline, changes, prototype, approval, inputsDir: inputs }),
    (err) => {
      const codes = err.validation?.errors.map((e) => e.code) || [];
      return codes.length === 1 && codes[0] === 'UNRESOLVED_BLOCKING_QUESTION';
    }
  );
});
