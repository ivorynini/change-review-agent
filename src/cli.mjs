import fs from 'node:fs';
import path from 'node:path';
import { computeArtifactDigests } from './hash.mjs';
import { validateBundle } from './validate.mjs';
import { renderReviewHtml, verifyRenderedHtmlCoverage } from './render.mjs';

function parseArgs(argv) {
  const [command, ...rest] = argv;
  const opts = {};
  for (let i = 0; i < rest.length; i++) {
    const token = rest[i];
    if (token.startsWith('--')) {
      const key = token.slice(2);
      const next = rest[i + 1];
      if (!next || next.startsWith('--')) {
        opts[key] = true;
      } else {
        opts[key] = next;
        i++;
      }
    }
  }
  return { command, opts };
}

function readJsonIfExists(filePath) {
  if (!fs.existsSync(filePath)) return null;
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function loadCaseDir(dirPath) {
  const resolved = path.resolve(dirPath);
  return {
    dir: resolved,
    baseline: readJsonIfExists(path.join(resolved, 'baseline.json')),
    changes: readJsonIfExists(path.join(resolved, 'changes.json')),
    prototype: readJsonIfExists(path.join(resolved, 'prototype.json')),
    approval: readJsonIfExists(path.join(resolved, 'approval.json')),
  };
}

function printErrors(result) {
  for (const err of result.errors) {
    console.error(`  ✗ [${err.code}] ${err.message}`);
  }
  for (const warn of result.warnings) {
    console.warn(`  ! [${warn.code}] ${warn.message}`);
  }
}

function main() {
  const { command, opts } = parseArgs(process.argv.slice(2));
  if (!command || opts.help) {
    console.log([
      'Usage:',
      '  node src/cli.mjs validate --dir <fixtureDir> --inputs <inputsDir> [--allow-unapproved]',
      '  node src/cli.mjs approve  --dir <fixtureDir> --inputs <inputsDir> --by <reviewer> --mode <live_user|test_fixture> [--notice <text>]',
      '  node src/cli.mjs render   --dir <fixtureDir> --inputs <inputsDir> --out <outputHtml>',
    ].join('\n'));
    process.exit(0);
  }

  if (!opts.dir || !opts.inputs) {
    console.error('Error: --dir and --inputs are required.');
    process.exit(1);
  }

  const inputsDir = path.resolve(opts.inputs);
  const bundle = loadCaseDir(opts.dir);

  if (command === 'validate') {
    const requireApproval = !opts['allow-unapproved'];
    const result = validateBundle({ ...bundle, inputsDir, requireApproval });
    if (!result.ok) {
      console.error('Validation FAILED:');
      printErrors(result);
      process.exit(1);
    }
    console.log(`Validation PASSED (${result.coveredChangeIds.length} changes: ${result.coveredChangeIds.join(', ')})`);
    if (result.warnings.length > 0) printErrors({ errors: [], warnings: result.warnings });
    process.exit(0);
  }

  if (command === 'approve') {
    const mode = opts.mode || 'live_user';
    if (!['live_user', 'test_fixture'].includes(mode)) {
      console.error('Error: --mode must be "live_user" or "test_fixture".');
      process.exit(1);
    }
    const reviewer = opts.by || (mode === 'test_fixture' ? 'test-fixture-reviewer' : '');
    if (!reviewer) {
      console.error('Error: --by <reviewer> is required.');
      process.exit(1);
    }
    // Pre-validate everything except approval itself (also require all blocking questions resolved and items approved)
    const preCheck = validateBundle({ ...bundle, inputsDir, requireApproval: false });
    if (!preCheck.ok) {
      console.error('Cannot write approval.json because pre-validation failed:');
      printErrors(preCheck);
      process.exit(1);
    }
    const unapproved = (bundle.changes.changes || []).filter((c) => c.status !== 'approved');
    if (unapproved.length > 0) {
      console.error(`Cannot write approval.json: change(s) not marked approved: ${unapproved.map((c) => c.id).join(', ')}`);
      process.exit(1);
    }

    const digests = computeArtifactDigests({
      baseline: bundle.baseline,
      changes: bundle.changes,
      prototype: bundle.prototype,
      inputsDir,
    });

    const approval = {
      schema_version: '1.0',
      case_id: bundle.baseline.case_id,
      approval_id: opts.id || `APR-${bundle.baseline.case_id.toUpperCase()}-${Date.now()}`,
      approval_mode: mode,
      is_live_user_approval: mode === 'live_user',
      notice:
        opts.notice ||
        (mode === 'test_fixture'
          ? '测试夹具预置审批，仅用于自动化验证与静态演示，不代表真实需求方实时确认。'
          : '需求方已显式确认本轮变更清单与原型行为。'),
      approved_by: reviewer,
      approved_at: new Date().toISOString(),
      approved_change_ids: (bundle.changes.changes || []).map((c) => c.id),
      digests,
    };

    const outApproval = path.join(bundle.dir, 'approval.json');
    fs.writeFileSync(outApproval, JSON.stringify(approval, null, 2) + '\n', 'utf8');
    console.log(`Wrote approval.json (${mode}) -> ${outApproval}`);
    process.exit(0);
  }

  if (command === 'render') {
    if (!opts.out) {
      console.error('Error: --out <outputHtml> is required for render.');
      process.exit(1);
    }
    try {
      const { html, validation } = renderReviewHtml({ ...bundle, inputsDir });
      const coverage = verifyRenderedHtmlCoverage(html, bundle.changes);
      if (!coverage.ok) {
        console.error('Rendered HTML post-check FAILED:', coverage);
        process.exit(1);
      }
      const outPath = path.resolve(opts.out);
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      fs.writeFileSync(outPath, html, 'utf8');
      console.log(`Rendered review HTML (${validation.coveredChangeIds.join(', ')}) -> ${outPath}`);
      process.exit(0);
    } catch (err) {
      console.error(err.message);
      process.exit(1);
    }
  }

  console.error(`Unknown command: ${command}`);
  process.exit(1);
}

main();
