---
name: change-review
description: Inspect an existing B2B detail page screenshot, change request, and optional business rules to draft an evidence-backed numbered change list, ask only material blocking questions, wait for one explicit approval, validate against the local schema/SHA-256 gate, and render a standalone interactive review HTML without editing template code.
---

# Change Review Workflow (`change-review`)

Use this Skill when reviewing a localized change to an existing B2B detail page (`b2b-detail-page`). Do **not** generate ad-hoc HTML per request; always use the repository's deterministic validator (`src/validate.mjs`) and template renderer (`src/render.mjs`). Refer to `docs/mvp-spec.md` when you need full field definitions or action schemas.

## Supported Shape & Hard Boundaries

- **Supported shape**: 1 B2B detail page (`b2b-detail-page`), **1–2 roles**, **1–3 interactive scenes**, finite declarative actions only (`open_editor`, `submit_transition`, `cancel_edit`, `switch_scene`, `apply_patch`, `simulated_notice`, `reset`).
- **Unsupported requests**: If the request asks for multi-page flows, >2 roles, >3 scenes, real backend auth/persistence, or custom widgets outside the detail-page components, declare them in `unsupported_requests` and tell the requester explicitly. Never drop them silently, write a one-off renderer, or claim success.
- **No self-approval**: Never approve your own draft or forge `approval_mode: "live_user"`. Use `test_fixture` only for clearly labeled offline test fixtures.

## Step 1 — Inspect Inputs & Separate Evidence

Read the provided screenshot, change request, and optional rules document. Separate findings into three buckets:

1. **Visual evidence (`visual`)**: Cite `filename` + visible region (e.g., `screenshot.png · 顶部操作区`). A screenshot proves layout, text, status badges, and visible controls — **never** hidden permissions, backend rules, or click outcomes.
2. **Documented behavior (`documented`)**: Cite `filename` + section/rule ID.
3. **Assumptions & unknowns (`assumptions` / `unknown_fields`)**: Label non-critical visual gaps (spacing, colors, placeholder copy) as `illustrative`. Keep missing business rules explicitly marked as unknown.

If no hand-authored `baseline.json` exists yet for a new detail page, draft `baseline.json` from the screenshot + rules and record unverified fields in `unknown_fields`.

## Step 2 — Draft Change List, Surface Conflicts, Ask Only Material Questions

Compare the change request against documented rules and visible baseline controls:

1. Record every conflict with existing rules in `conflicts` (do **not** silently rewrite unrelated existing rules; model narrow carve-outs as restricted exceptions).
2. Assign stable numbered IDs (`R-01`, `R-02`, ...) with `kind` (`add` | `modify` | `remove`), `before_rule`, `after_rule`, `trigger`, `action`, `result`, `exception`, `evidence_refs`, `acceptance_criteria`, and `target`:
   - `visual` target: specify primary `view` (`before` | `after` | `both`), `scene_id`, `anchor_id`, and optional `role_id`. For `kind: "remove"`, `target.view` **must** be `"before"` and the anchor must be absent from After. If one `R-xx` modifies multiple visual elements in a comparable After scene (e.g., adding a button AND updating `status_banner` copy/tone), list additional anchors in `secondary_targets` so every undeclared diff is covered and every on-page marker links back to the same PRD card.
   - `prd_only` target: use when a behavioral rule has no meaningful page anchor, and state `reason`.
3. **Stop for blocking questions (Evidence-First Question Discipline)**:
   - Before asking any question, check `rules.md` and `baseline.json`. **Never** ask to re-confirm existing documented rules or untouched controls that the request did not challenge (e.g., history retention rules like `HIST-01`/`HIST-02`, or untouched buttons like「导出单据」「打印报销单」) — preserve them by default and cite them as `documented` evidence.
   - **Never** block on non-critical visual copy, banner wording, or secondary edge-case limits (e.g., max retry counts) — mark them as `illustrative` assumptions instead.
   - Ask **only** the minimal set (typically **1–3 concise blocking questions**) required to resolve direct rule conflicts or missing material behavior (e.g., role permission boundaries, workflow restart vs resume node, irreversible state transitions). Add them to `open_questions` with `blocking: true, status: "pending"`, keep affected changes `status: "pending"`, and wait for the requester's reply. Never guess or fill in unsupported decisions.

## Step 3 — Present Draft & Wait for One Explicit Approval

Once all blocking questions are answered:

1. Present the concrete numbered change list (`R-01`, `R-02`, ...), resolved conflicts/decisions, illustrative assumptions, and any `unsupported_requests`.
2. Ask the requester for **one explicit confirmation** before persisting approval and rendering the formal page.
3. Only after receiving explicit confirmation:
   - Mark confirmed changes `status: "approved"` in `changes.json`.
   - Author declarative `prototype.json` linking scenes and finite actions strictly to the approved `R` IDs (no arbitrary JS).
   - Run the CLI to compute SHA-256 digests and write `approval.json`:

```bash
node src/cli.mjs approve --dir <caseDir> --inputs <inputsDir> --by "<requester>" --mode live_user
```

Any subsequent material edit to `inputs/`, `baseline.json`, `changes.json`, or `prototype.json` invalidates `approval.json` and requires re-approval.

## Step 4 — Validate, Render, and Report Honestly

Run deterministic validation and render using the shared template:

```bash
node src/cli.mjs validate --dir <caseDir> --inputs <inputsDir>
node src/cli.mjs render --dir <caseDir> --inputs <inputsDir> --out <outputHtml>
```

- Verify every approved `R-xx` ID is covered and all checks pass.
- If any check fails (missing/stale approval, unresolved blocking question, duplicate/unknown ID, dangling anchor, forbidden script field, unsupported shape), **do not** emit or describe a formal review page as ready; report the exact error codes and required fixes.
- Remind reviewers that the HTML prototype simulates product rules locally and does not enforce real system authorization.
