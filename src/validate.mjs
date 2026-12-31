import { computeArtifactDigests } from './hash.mjs';

export const SUPPORTED_PAGE_FAMILY = 'b2b-detail-page';
export const MAX_ROLES = 2;
export const MAX_SCENES = 3;

export const ALLOWED_CHANGE_KINDS = new Set(['add', 'modify', 'remove']);
export const ALLOWED_ACTION_TYPES = new Set([
  'open_editor',
  'submit_transition',
  'cancel_edit',
  'switch_scene',
  'apply_patch',
  'simulated_notice',
  'reset',
]);

export const BUILTIN_ANCHORS = new Set([
  'header_status',
  'status_banner',
  'action_bar',
  'approval_flow',
  'meta_grid',
  'items_table',
  'review_history',
]);

const FORBIDDEN_KEYS = new Set([
  'script',
  'onclick',
  'onClick',
  'js',
  'javascript',
  'jsCode',
  'eval',
  'handler',
  'function',
  'fn',
]);

const CHANGE_ID_RE = /^R-\d{2,}$/;

function isNonEmptyString(v) {
  return typeof v === 'string' && v.trim().length > 0;
}

function scanForbiddenCode(obj, pathPrefix, errors) {
  if (Array.isArray(obj)) {
    obj.forEach((item, idx) => scanForbiddenCode(item, `${pathPrefix}[${idx}]`, errors));
    return;
  }
  if (obj && typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj)) {
      if (FORBIDDEN_KEYS.has(k) || /^on[A-Z]/.test(k)) {
        errors.push({
          code: 'FORBIDDEN_CODE_FIELD',
          message: `Forbidden executable field "${k}" at ${pathPrefix}.${k}`,
        });
      }
      scanForbiddenCode(v, `${pathPrefix}.${k}`, errors);
    }
    return;
  }
  if (typeof obj === 'string') {
    if (/<script\b/i.test(obj) || /^\s*javascript:/i.test(obj)) {
      errors.push({
        code: 'FORBIDDEN_CODE_VALUE',
        message: `Forbidden script content at ${pathPrefix}`,
      });
    }
  }
}

export function collectBaselineAnchors(baseline) {
  const anchors = new Set(BUILTIN_ANCHORS);
  if (baseline?.banner?.anchor_id) anchors.add(baseline.banner.anchor_id);
  if (baseline?.approval_flow?.anchor_id) anchors.add(baseline.approval_flow.anchor_id);
  for (const ctrl of baseline?.controls ?? []) {
    if (ctrl?.anchor_id) anchors.add(ctrl.anchor_id);
  }
  for (const field of baseline?.meta_fields ?? []) {
    if (field?.key) anchors.add(`field_${field.key}`);
  }
  return anchors;
}

export function collectSceneAnchors(scene, baseline) {
  const anchors = new Set(BUILTIN_ANCHORS);
  if (scene?.banner?.anchor_id) anchors.add(scene.banner.anchor_id);
  for (const ctrl of scene?.controls ?? []) {
    if (ctrl?.anchor_id) anchors.add(ctrl.anchor_id);
  }
  for (const extra of scene?.anchors ?? []) {
    if (extra?.anchor_id) anchors.add(extra.anchor_id);
  }
  for (const field of baseline?.meta_fields ?? []) {
    if (field?.key) anchors.add(`field_${field.key}`);
  }
  return anchors;
}

export function validateBundle({
  baseline,
  changes,
  prototype,
  approval = null,
  inputsDir = null,
  requireApproval = true,
}) {
  const errors = [];
  const warnings = [];

  if (!baseline || typeof baseline !== 'object') {
    errors.push({ code: 'MISSING_BASELINE', message: 'baseline.json is missing or invalid JSON object.' });
  }
  if (!changes || typeof changes !== 'object') {
    errors.push({ code: 'MISSING_CHANGES', message: 'changes.json is missing or invalid JSON object.' });
  }
  if (!prototype || typeof prototype !== 'object') {
    errors.push({ code: 'MISSING_PROTOTYPE', message: 'prototype.json is missing or invalid JSON object.' });
  }

  if (errors.length > 0) {
    return { ok: false, errors, warnings, digests: null, coveredChangeIds: [] };
  }

  // 1. Page family & case_id consistency
  if (baseline.page_family !== SUPPORTED_PAGE_FAMILY) {
    errors.push({
      code: 'UNSUPPORTED_PAGE_FAMILY',
      message: `baseline.page_family must be "${SUPPORTED_PAGE_FAMILY}", got "${baseline.page_family}".`,
    });
  }
  if (prototype.page_family !== SUPPORTED_PAGE_FAMILY) {
    errors.push({
      code: 'UNSUPPORTED_PAGE_FAMILY',
      message: `prototype.page_family must be "${SUPPORTED_PAGE_FAMILY}", got "${prototype.page_family}".`,
    });
  }
  if (!isNonEmptyString(baseline.case_id) || baseline.case_id !== changes.case_id || baseline.case_id !== prototype.case_id) {
    errors.push({
      code: 'CASE_ID_MISMATCH',
      message: `case_id must be non-empty and match across baseline (${baseline.case_id}), changes (${changes.case_id}), and prototype (${prototype.case_id}).`,
    });
  }

  // 2. Role & scene bounds (MVP supported shape)
  const roles = Array.isArray(baseline.roles) ? baseline.roles : [];
  if (roles.length < 1 || roles.length > MAX_ROLES) {
    errors.push({
      code: 'UNSUPPORTED_ROLE_COUNT',
      message: `Supported shape allows 1..${MAX_ROLES} roles, got ${roles.length}.`,
    });
  }
  const roleIds = new Set();
  for (const role of roles) {
    if (!isNonEmptyString(role?.id) || !isNonEmptyString(role?.label)) {
      errors.push({ code: 'INVALID_ROLE', message: 'Each role requires non-empty id and label.' });
    } else if (roleIds.has(role.id)) {
      errors.push({ code: 'DUPLICATE_ROLE_ID', message: `Duplicate role id "${role.id}".` });
    } else {
      roleIds.add(role.id);
    }
  }

  const scenes = Array.isArray(prototype.scenes) ? prototype.scenes : [];
  if (scenes.length < 1 || scenes.length > MAX_SCENES) {
    errors.push({
      code: 'UNSUPPORTED_SCENE_COUNT',
      message: `Supported shape allows 1..${MAX_SCENES} interactive scenes, got ${scenes.length}.`,
    });
  }
  const sceneMap = new Map();
  for (const scene of scenes) {
    if (!isNonEmptyString(scene?.id) || !isNonEmptyString(scene?.label)) {
      errors.push({ code: 'INVALID_SCENE', message: 'Each scene requires non-empty id and label.' });
    } else if (sceneMap.has(scene.id)) {
      errors.push({ code: 'DUPLICATE_SCENE_ID', message: `Duplicate scene id "${scene.id}".` });
    } else {
      sceneMap.set(scene.id, scene);
    }
  }

  if (!roleIds.has(prototype.initial_role_id)) {
    errors.push({
      code: 'INVALID_INITIAL_ROLE',
      message: `prototype.initial_role_id "${prototype.initial_role_id}" does not exist in baseline.roles.`,
    });
  }
  if (!sceneMap.has(prototype.initial_scene_id)) {
    errors.push({
      code: 'INVALID_INITIAL_SCENE',
      message: `prototype.initial_scene_id "${prototype.initial_scene_id}" does not exist in prototype.scenes.`,
    });
  }

  // 3. No arbitrary JS in prototype.json
  scanForbiddenCode(prototype, 'prototype', errors);

  // 4. Validate changes.json
  const changeList = Array.isArray(changes.changes) ? changes.changes : [];
  if (changeList.length === 0) {
    errors.push({ code: 'EMPTY_CHANGE_LIST', message: 'changes.changes must contain at least one change item.' });
  }

  const changeMap = new Map();
  for (const item of changeList) {
    if (!isNonEmptyString(item?.id) || !CHANGE_ID_RE.test(item.id)) {
      errors.push({
        code: 'INVALID_CHANGE_ID',
        message: `Change id "${item?.id}" must match /^R-\\d{2,}$/.`,
      });
      continue;
    }
    if (changeMap.has(item.id)) {
      errors.push({
        code: 'DUPLICATE_CHANGE_ID',
        message: `Duplicate change id "${item.id}" in changes.json.`,
      });
      continue;
    }
    changeMap.set(item.id, item);

    if (!ALLOWED_CHANGE_KINDS.has(item.kind)) {
      errors.push({
        code: 'INVALID_CHANGE_KIND',
        message: `Change "${item.id}" has invalid kind "${item.kind}".`,
      });
    }

    for (const reqField of ['title', 'summary', 'before_rule', 'after_rule', 'trigger', 'action', 'result', 'exception']) {
      if (!isNonEmptyString(item[reqField])) {
        errors.push({
          code: 'MISSING_CHANGE_FIELD',
          message: `Change "${item.id}" is missing required non-empty field "${reqField}".`,
        });
      }
    }

    if (!Array.isArray(item.evidence_refs) || item.evidence_refs.length === 0) {
      errors.push({
        code: 'MISSING_EVIDENCE_REF',
        message: `Change "${item.id}" must cite at least one evidence_refs entry.`,
      });
    } else {
      for (const ref of item.evidence_refs) {
        if (!isNonEmptyString(ref?.filename) || !isNonEmptyString(ref?.region)) {
          errors.push({
            code: 'INVALID_EVIDENCE_REF',
            message: `Change "${item.id}" has an evidence_ref missing filename or region.`,
          });
        }
      }
    }

    if (!Array.isArray(item.acceptance_criteria) || item.acceptance_criteria.length === 0) {
      errors.push({
        code: 'MISSING_ACCEPTANCE',
        message: `Change "${item.id}" must define at least one acceptance_criteria entry.`,
      });
    }

    if (requireApproval && item.status !== 'approved') {
      errors.push({
        code: 'UNAPPROVED_CHANGE_ITEM',
        message: `Change "${item.id}" has status "${item.status}"; all changes must be "approved" before formal rendering.`,
      });
    }
  }

  // 5. Open blocking questions gate
  const openQuestions = Array.isArray(changes.open_questions) ? changes.open_questions : [];
  for (const q of openQuestions) {
    if (q?.blocking && q.status !== 'resolved') {
      errors.push({
        code: 'UNRESOLVED_BLOCKING_QUESTION',
        message: `Blocking question "${q.id || '(unnamed)'}" is still "${q.status || 'pending'}": ${q.question}`,
      });
    }
  }

  // Unsupported requests are surfaced explicitly as warnings
  for (const u of changes.unsupported_requests ?? []) {
    warnings.push({
      code: 'UNSUPPORTED_REQUEST_DECLARED',
      message: `Declared unsupported request: ${u.description} (${u.reason})`,
    });
  }

  // 6. Validate prototype references, finite action types, editable fields, and unknown IDs
  const baselineFieldMap = new Map();
  for (const f of baseline.meta_fields ?? []) {
    if (f?.key) baselineFieldMap.set(f.key, f);
  }

  const verifyChangeId = (cid, location) => {
    if (!changeMap.has(cid)) {
      errors.push({
        code: 'UNKNOWN_CHANGE_ID',
        message: `Prototype references unknown change id "${cid}" at ${location}.`,
      });
    }
  };

  if (prototype.before_overrides) {
    if (prototype.before_overrides.anchor_change_map) {
      for (const [anchorId, cids] of Object.entries(prototype.before_overrides.anchor_change_map)) {
        const list = Array.isArray(cids) ? cids : [cids];
        for (const cid of list) verifyChangeId(cid, `before_overrides.anchor_change_map.${anchorId}`);
      }
    } else {
      for (const [anchorId, cids] of Object.entries(prototype.before_overrides)) {
        const list = Array.isArray(cids) ? cids : [cids];
        for (const cid of list) verifyChangeId(cid, `before_overrides.${anchorId}`);
      }
    }
  }

  const baselineAnchors = collectBaselineAnchors(baseline);
  const sceneAnchorsMap = new Map();

  for (const scene of scenes) {
    sceneAnchorsMap.set(scene.id, collectSceneAnchors(scene, baseline));

    for (const cid of scene.banner?.change_ids ?? []) {
      verifyChangeId(cid, `scene.${scene.id}.banner`);
    }
    for (const cid of scene.approval_flow?.change_ids ?? []) {
      verifyChangeId(cid, `scene.${scene.id}.approval_flow`);
    }
    for (const extra of scene.anchors ?? []) {
      if (extra?.change_id) verifyChangeId(extra.change_id, `scene.${scene.id}.anchors.${extra.anchor_id}`);
    }
    for (const fieldKey of scene.editable_fields ?? []) {
      const metaField = baselineFieldMap.get(fieldKey);
      if (!metaField) {
        errors.push({
          code: 'UNKNOWN_EDITABLE_FIELD',
          message: `Scene "${scene.id}" declares editable field "${fieldKey}" not found in baseline.meta_fields.`,
        });
      } else if (metaField.readonly) {
        errors.push({
          code: 'READONLY_FIELD_EDITABLE',
          message: `Scene "${scene.id}" attempts to edit readonly baseline field "${fieldKey}".`,
        });
      }
    }

    for (const ctrl of scene.controls ?? []) {
      for (const r of ctrl.visible_roles ?? []) {
        if (!roleIds.has(r)) {
          errors.push({
            code: 'UNKNOWN_ROLE_REF',
            message: `Control "${ctrl.id}" in scene "${scene.id}" references unknown role "${r}".`,
          });
        }
      }
      for (const cid of ctrl.change_ids ?? []) {
        verifyChangeId(cid, `scene.${scene.id}.controls.${ctrl.id}`);
      }
      const action = ctrl.action;
      if (!action || !ALLOWED_ACTION_TYPES.has(action.type)) {
        errors.push({
          code: 'UNSUPPORTED_ACTION_TYPE',
          message: `Control "${ctrl.id}" in scene "${scene.id}" uses unsupported action type "${action?.type}".`,
        });
      } else {
        if (action.change_id) {
          verifyChangeId(action.change_id, `scene.${scene.id}.controls.${ctrl.id}.action`);
        }
        if (action.target_scene_id && !sceneMap.has(action.target_scene_id)) {
          errors.push({
            code: 'DANGLING_SCENE_TARGET',
            message: `Control "${ctrl.id}" in scene "${scene.id}" targets unknown scene "${action.target_scene_id}".`,
          });
        }
      }
    }
  }

  // 7. Target & anchor resolution for every change item in changes.json
  for (const item of changeMap.values()) {
    const target = item.target;
    if (!target || typeof target !== 'object') {
      errors.push({
        code: 'MISSING_CHANGE_TARGET',
        message: `Change "${item.id}" is missing target definition.`,
      });
      continue;
    }

    if (target.mode === 'prd_only') {
      if (!isNonEmptyString(target.reason)) {
        errors.push({
          code: 'MISSING_PRD_ONLY_REASON',
          message: `PRD-only change "${item.id}" must explain why it has no visual target (target.reason).`,
        });
      }
      continue;
    }

    if (target.mode !== 'visual') {
      errors.push({
        code: 'INVALID_TARGET_MODE',
        message: `Change "${item.id}" has invalid target.mode "${target.mode}".`,
      });
      continue;
    }

    if (target.role_id && !roleIds.has(target.role_id)) {
      errors.push({
        code: 'DANGLING_TARGET_ROLE',
        message: `Change "${item.id}" targets unknown role "${target.role_id}".`,
      });
    }

    if (!isNonEmptyString(target.anchor_id)) {
      errors.push({
        code: 'MISSING_TARGET_ANCHOR',
        message: `Visual change "${item.id}" must specify non-empty target.anchor_id.`,
      });
      continue;
    }

    if (item.kind === 'remove') {
      if (target.view !== 'before') {
        errors.push({
          code: 'INVALID_REMOVE_TARGET_VIEW',
          message: `Deletion change "${item.id}" must have target.view="before" (located in Before, absent from After).`,
        });
      }
      if (!baselineAnchors.has(target.anchor_id)) {
        errors.push({
          code: 'DANGLING_BEFORE_ANCHOR',
          message: `Deletion change "${item.id}" targets anchor "${target.anchor_id}" which does not exist in baseline Before view.`,
        });
      }
      const afterScene = sceneMap.get(target.scene_id || prototype.initial_scene_id);
      if (afterScene) {
        const afterControlAnchors = new Set((afterScene.controls ?? []).map((c) => c.anchor_id));
        if (afterControlAnchors.has(target.anchor_id)) {
          errors.push({
            code: 'REMOVED_ANCHOR_STILL_IN_AFTER',
            message: `Deletion change "${item.id}" anchor "${target.anchor_id}" is still present in After scene "${afterScene.id}".`,
          });
        }
      }
      continue;
    }

    if (!['before', 'after', 'both'].includes(target.view)) {
      errors.push({
        code: 'INVALID_TARGET_VIEW',
        message: `Change "${item.id}" has invalid target.view "${target.view}".`,
      });
      continue;
    }

    if (target.view === 'before' || target.view === 'both') {
      if (!baselineAnchors.has(target.anchor_id)) {
        errors.push({
          code: 'DANGLING_BEFORE_ANCHOR',
          message: `Change "${item.id}" targets Before anchor "${target.anchor_id}" which does not exist in baseline.`,
        });
      }
    }

    if (target.view === 'after' || target.view === 'both') {
      if (!sceneMap.has(target.scene_id)) {
        errors.push({
          code: 'DANGLING_TARGET_SCENE',
          message: `Change "${item.id}" targets unknown scene "${target.scene_id}".`,
        });
      } else {
        const sceneAnchors = sceneAnchorsMap.get(target.scene_id);
        if (!sceneAnchors.has(target.anchor_id)) {
          errors.push({
            code: 'DANGLING_AFTER_ANCHOR',
            message: `Change "${item.id}" targets anchor "${target.anchor_id}" not found in scene "${target.scene_id}".`,
          });
        }
      }
    }

    // Validate optional secondary_targets (for a single R-xx affecting multiple visual locations)
    if (item.secondary_targets !== undefined) {
      if (!Array.isArray(item.secondary_targets)) {
        errors.push({
          code: 'INVALID_SECONDARY_TARGETS',
          message: `Change "${item.id}" secondary_targets must be an array.`,
        });
      } else {
        item.secondary_targets.forEach((st, idx) => {
          const loc = `${item.id}.secondary_targets[${idx}]`;
          if (!st || typeof st !== 'object' || !isNonEmptyString(st.anchor_id)) {
            errors.push({
              code: 'INVALID_SECONDARY_TARGET',
              message: `${loc} must be an object with non-empty anchor_id.`,
            });
            return;
          }
          if (!['before', 'after', 'both'].includes(st.view)) {
            errors.push({
              code: 'INVALID_TARGET_VIEW',
              message: `${loc} has invalid view "${st.view}".`,
            });
            return;
          }
          if (st.role_id && !roleIds.has(st.role_id)) {
            errors.push({
              code: 'DANGLING_TARGET_ROLE',
              message: `${loc} targets unknown role "${st.role_id}".`,
            });
          }
          if (st.view === 'before' || st.view === 'both') {
            if (!baselineAnchors.has(st.anchor_id)) {
              errors.push({
                code: 'DANGLING_BEFORE_ANCHOR',
                message: `${loc} targets Before anchor "${st.anchor_id}" which does not exist in baseline.`,
              });
            }
          }
          if (st.view === 'after' || st.view === 'both') {
            if (!sceneMap.has(st.scene_id)) {
              errors.push({
                code: 'DANGLING_TARGET_SCENE',
                message: `${loc} targets unknown scene "${st.scene_id}".`,
              });
            } else {
              const sAnchors = sceneAnchorsMap.get(st.scene_id);
              if (!sAnchors.has(st.anchor_id)) {
                errors.push({
                  code: 'DANGLING_AFTER_ANCHOR',
                  message: `${loc} targets anchor "${st.anchor_id}" not found in scene "${st.scene_id}".`,
                });
              }
            }
          }
        });
      }
    }
  }

  // 7b. Structured Baseline-vs-After diff check on comparable business-state scenes
  // Prevents undeclared deletions, additions, control label/role/style edits, or banner edits from silently passing.
  const normalizeRoles = (rolesArr) => {
    const arr = Array.isArray(rolesArr) && rolesArr.length > 0 ? rolesArr : [...roleIds];
    return [...new Set(arr)].sort();
  };
  const sameStringArray = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

  // Build lookup of all declared visual targets from changes.json
  const afterAnchorCoverage = new Map(); // key: `${scene_id}::${anchor_id}` -> Set<change_id>
  const removeAnchorCoverage = new Map(); // key: `${anchor_id}` -> Set<change_id>

  const addAfterCover = (sceneId, anchorId, changeId) => {
    if (!sceneId || !anchorId) return;
    const k = `${sceneId}::${anchorId}`;
    if (!afterAnchorCoverage.has(k)) afterAnchorCoverage.set(k, new Set());
    afterAnchorCoverage.get(k).add(changeId);
  };

  for (const item of changeMap.values()) {
    const allTargets = [];
    if (item.target?.mode === 'visual') allTargets.push(item.target);
    if (Array.isArray(item.secondary_targets)) allTargets.push(...item.secondary_targets);

    for (const t of allTargets) {
      if (!t || !isNonEmptyString(t.anchor_id)) continue;
      if (item.kind === 'remove' && t.view === 'before') {
        if (!removeAnchorCoverage.has(t.anchor_id)) removeAnchorCoverage.set(t.anchor_id, new Set());
        removeAnchorCoverage.get(t.anchor_id).add(item.id);
      }
      if (t.view === 'after' || t.view === 'both') {
        addAfterCover(t.scene_id, t.anchor_id, item.id);
      }
    }
  }

  const isComparableScene = (scene) => {
    if (!scene) return false;
    if (scene.id === prototype.initial_scene_id) return true;
    const baseCode = baseline.initial_status?.code;
    return Boolean(baseCode && scene.status?.code === baseCode && !scene.editable);
  };

  const baselineControls = Array.isArray(baseline.controls) ? baseline.controls : [];
  const baseCtrlByKey = new Map();
  for (const bc of baselineControls) {
    const key = bc.anchor_id || bc.id;
    if (key) baseCtrlByKey.set(key, bc);
  }

  for (const scene of scenes) {
    if (!isComparableScene(scene)) continue;

    const sceneControls = Array.isArray(scene.controls) ? scene.controls : [];
    const sceneCtrlByKey = new Map();
    for (const sc of sceneControls) {
      const key = sc.anchor_id || sc.id;
      if (key) sceneCtrlByKey.set(key, sc);
    }

    // Check baseline controls removed or modified in comparable After scene
    for (const [key, bc] of baseCtrlByKey.entries()) {
      const sc = sceneCtrlByKey.get(key);
      if (!sc) {
        const coveredByRemove = removeAnchorCoverage.has(key);
        const coveredOnScene = afterAnchorCoverage.has(`${scene.id}::${key}`);
        if (!coveredByRemove && !coveredOnScene) {
          errors.push({
            code: 'UNDECLARED_CONTROL_REMOVED',
            scene_id: scene.id,
            control_id: bc.id,
            anchor_id: key,
            diff_type: 'control_removed',
            message: `Undeclared diff in scene "${scene.id}": baseline control "${bc.id}" (${bc.label}, anchor "${key}") was removed [diff_type=control_removed] without a matching remove change in changes.json.`,
          });
        }
        continue;
      }

      const ctrlDiffs = [];
      if (sc.label !== bc.label) ctrlDiffs.push(`control_label_changed("${bc.label}" -> "${sc.label}")`);
      const baseRoles = normalizeRoles(bc.visible_roles);
      const afterRoles = normalizeRoles(sc.visible_roles);
      if (!sameStringArray(baseRoles, afterRoles)) {
        ctrlDiffs.push(`control_roles_changed([${baseRoles.join(',')}] -> [${afterRoles.join(',')}])`);
      }
      if ((sc.style || 'secondary') !== (bc.style || 'secondary')) {
        ctrlDiffs.push(`control_style_changed("${bc.style || 'secondary'}" -> "${sc.style || 'secondary'}")`);
      }

      if (ctrlDiffs.length > 0 && !afterAnchorCoverage.has(`${scene.id}::${key}`)) {
        errors.push({
          code: 'UNDECLARED_CONTROL_MODIFIED',
          scene_id: scene.id,
          control_id: sc.id,
          anchor_id: key,
          diff_type: ctrlDiffs.join(', '),
          message: `Undeclared diff in scene "${scene.id}": control "${sc.id}" (${sc.label}, anchor "${key}") changed [${ctrlDiffs.join(', ')}] without coverage in changes.json.`,
        });
      }
    }

    // Check newly added controls in comparable After scene
    for (const [key, sc] of sceneCtrlByKey.entries()) {
      if (baseCtrlByKey.has(key)) continue;
      if (!afterAnchorCoverage.has(`${scene.id}::${key}`)) {
        errors.push({
          code: 'UNDECLARED_CONTROL_ADDED',
          scene_id: scene.id,
          control_id: sc.id,
          anchor_id: key,
          diff_type: 'control_added',
          message: `Undeclared diff in scene "${scene.id}": control "${sc.id}" (${sc.label}, anchor "${key}") was added [diff_type=control_added] without coverage in changes.json.`,
        });
      }
    }

    // Check status banner diffs in comparable After scene
    const bBanner = baseline.banner || null;
    const sBanner = scene.banner || null;
    const bannerAnchor = sBanner?.anchor_id || bBanner?.anchor_id || 'status_banner';
    const bannerDiffs = [];
    if (!bBanner && sBanner) {
      bannerDiffs.push('banner_added');
    } else if (bBanner && !sBanner) {
      bannerDiffs.push('banner_removed');
    } else if (bBanner && sBanner) {
      if ((bBanner.tone || '') !== (sBanner.tone || '')) {
        bannerDiffs.push(`banner_tone_changed("${bBanner.tone || ''}" -> "${sBanner.tone || ''}")`);
      }
      if ((bBanner.title || '') !== (sBanner.title || '')) {
        bannerDiffs.push('banner_title_changed');
      }
      if ((bBanner.text || '') !== (sBanner.text || '')) {
        bannerDiffs.push('banner_text_changed');
      }
    }
    if (bannerDiffs.length > 0 && !afterAnchorCoverage.has(`${scene.id}::${bannerAnchor}`)) {
      errors.push({
        code: 'UNDECLARED_BANNER_CHANGED',
        scene_id: scene.id,
        control_id: bannerAnchor,
        anchor_id: bannerAnchor,
        diff_type: bannerDiffs.join(', '),
        message: `Undeclared diff in scene "${scene.id}": banner "${bannerAnchor}" changed [${bannerDiffs.join(', ')}] without coverage in changes.json.`,
      });
    }

    // Check status badge diff in comparable After scene
    const statusDiffs = [];
    if (baseline.initial_status && scene.status) {
      if ((baseline.initial_status.label || '') !== (scene.status.label || '')) {
        statusDiffs.push(`status_label_changed("${baseline.initial_status.label}" -> "${scene.status.label}")`);
      }
      if ((baseline.initial_status.tone || '') !== (scene.status.tone || '')) {
        statusDiffs.push(`status_tone_changed("${baseline.initial_status.tone}" -> "${scene.status.tone}")`);
      }
    }
    if (statusDiffs.length > 0 && !afterAnchorCoverage.has(`${scene.id}::header_status`)) {
      errors.push({
        code: 'UNDECLARED_STATUS_CHANGED',
        scene_id: scene.id,
        control_id: 'header_status',
        anchor_id: 'header_status',
        diff_type: statusDiffs.join(', '),
        message: `Undeclared diff in scene "${scene.id}": status badge "header_status" changed [${statusDiffs.join(', ')}] without coverage in changes.json.`,
      });
    }

    // Check approval flow diff in comparable After scene
    const baseNodes = JSON.stringify((baseline.approval_flow?.nodes ?? []).map((n) => [n.id, n.name, n.owner, n.status]));
    const sceneNodes = JSON.stringify((scene.approval_flow?.nodes ?? []).map((n) => [n.id, n.name, n.owner, n.status]));
    if (baseNodes !== sceneNodes && !afterAnchorCoverage.has(`${scene.id}::approval_flow`)) {
      errors.push({
        code: 'UNDECLARED_APPROVAL_FLOW_CHANGED',
        scene_id: scene.id,
        control_id: 'approval_flow',
        anchor_id: 'approval_flow',
        diff_type: 'approval_flow_changed',
        message: `Undeclared diff in scene "${scene.id}": approval_flow nodes changed [diff_type=approval_flow_changed] without coverage in changes.json.`,
      });
    }
  }

  // 8. Compute digests & validate explicit approval gate
  let digests = null;
  if (inputsDir) {
    try {
      digests = computeArtifactDigests({ baseline, changes, prototype, inputsDir });
    } catch (err) {
      errors.push({
        code: 'INPUTS_DIGEST_ERROR',
        message: err.message,
      });
    }
  }

  if (requireApproval) {
    if (!approval || typeof approval !== 'object') {
      errors.push({
        code: 'MISSING_APPROVAL',
        message: 'Explicit approval.json is required before generating formal review HTML.',
      });
    } else {
      if (approval.case_id !== baseline.case_id) {
        errors.push({
          code: 'APPROVAL_CASE_MISMATCH',
          message: `approval.case_id "${approval.case_id}" does not match "${baseline.case_id}".`,
        });
      }
      if (!['live_user', 'test_fixture'].includes(approval.approval_mode)) {
        errors.push({
          code: 'INVALID_APPROVAL_MODE',
          message: `approval.approval_mode must be "live_user" or "test_fixture", got "${approval.approval_mode}".`,
        });
      }
      if (approval.approval_mode === 'test_fixture' && approval.is_live_user_approval !== false) {
        errors.push({
          code: 'MISLABELED_TEST_APPROVAL',
          message: 'Test fixture approval must explicitly set is_live_user_approval: false.',
        });
      }
      const approvedIds = new Set(Array.isArray(approval.approved_change_ids) ? approval.approved_change_ids : []);
      const expectedIds = new Set(changeMap.keys());
      const missingInApproval = [...expectedIds].filter((id) => !approvedIds.has(id));
      const extraInApproval = [...approvedIds].filter((id) => !expectedIds.has(id));
      if (missingInApproval.length > 0 || extraInApproval.length > 0) {
        errors.push({
          code: 'APPROVAL_CHANGE_SET_MISMATCH',
          message: `approval.approved_change_ids does not match changes.json (missing: [${missingInApproval.join(', ')}], extra: [${extraInApproval.join(', ')}]).`,
        });
      }
      if (digests) {
        const d = approval.digests || {};
        for (const key of ['baseline_sha256', 'changes_sha256', 'prototype_sha256', 'inputs_sha256']) {
          if (d[key] !== digests[key]) {
            errors.push({
              code: 'STALE_APPROVAL_DIGEST',
              message: `Approval digest mismatch for ${key}: expected ${digests[key]}, approval has ${d[key] || '(missing)'}. Re-approval is required after material edits.`,
            });
          }
        }
      }
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    digests,
    coveredChangeIds: [...changeMap.keys()],
  };
}
