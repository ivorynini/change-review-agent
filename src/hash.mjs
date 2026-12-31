import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const IGNORED_FILES = new Set(['.DS_Store', 'Thumbs.db', 'desktop.ini']);

export function canonicalize(value) {
  if (Array.isArray(value)) {
    return value.map(canonicalize);
  }
  if (value && typeof value === 'object') {
    const sorted = {};
    for (const key of Object.keys(value).sort()) {
      sorted[key] = canonicalize(value[key]);
    }
    return sorted;
  }
  return value;
}

export function canonicalStringify(value) {
  return JSON.stringify(canonicalize(value));
}

export function sha256Text(text) {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

export function sha256Json(obj) {
  return sha256Text(canonicalStringify(obj));
}

function walkFilesSorted(rootDir, currentDir = rootDir, acc = []) {
  const entries = fs.readdirSync(currentDir, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    if (IGNORED_FILES.has(entry.name)) continue;
    const fullPath = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      walkFilesSorted(rootDir, fullPath, acc);
    } else if (entry.isFile()) {
      const rel = path.relative(rootDir, fullPath).split(path.sep).join('/');
      acc.push({ rel, fullPath });
    }
  }
  return acc;
}

export function sha256InputsDir(inputsDir) {
  if (!inputsDir || !fs.existsSync(inputsDir)) {
    throw new Error(`Inputs directory not found: ${inputsDir}`);
  }
  const files = walkFilesSorted(inputsDir);
  if (files.length === 0) {
    throw new Error(`Inputs directory is empty: ${inputsDir}`);
  }
  const hash = crypto.createHash('sha256');
  for (const file of files) {
    hash.update(file.rel, 'utf8');
    hash.update('\0', 'utf8');
    hash.update(fs.readFileSync(file.fullPath));
    hash.update('\n', 'utf8');
  }
  return hash.digest('hex');
}

export function computeArtifactDigests({ baseline, changes, prototype, inputsDir }) {
  return {
    baseline_sha256: sha256Json(baseline),
    changes_sha256: sha256Json(changes),
    prototype_sha256: sha256Json(prototype),
    inputs_sha256: sha256InputsDir(inputsDir),
  };
}
