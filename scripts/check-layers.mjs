import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const libraryRoot = resolve(root, 'src/library');
const threeRoot = resolve(libraryRoot, 'three');
const forbiddenAppDirs = ['app', 'engine', 'ui', 'dev', 'styles'].map((dir) => resolve(root, 'src', dir));

const IMPORT_RE = /(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g;

function walk(dir, files = []) {
  for (const entry of readdirSync(dir)) {
    const full = resolve(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) walk(full, files);
    else if (/\.(?:ts|tsx|js|mjs)$/.test(entry)) files.push(full);
  }
  return files;
}

function isInside(child, parent) {
  const rel = relative(parent, child);
  return rel === '' || (!rel.startsWith('..') && !rel.startsWith('/') && !/^[A-Za-z]:/.test(rel));
}

const violations = [];

for (const file of walk(libraryRoot)) {
  const inThree = isInside(file, threeRoot);
  const relFile = relative(root, file).replace(/\\/g, '/');
  const text = readFileSync(file, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');

  for (const match of text.matchAll(IMPORT_RE)) {
    const spec = match[1] ?? match[2];
    if (!spec) continue;

    if (!inThree && (spec === 'three' || spec.startsWith('three/'))) {
      violations.push(`${relFile}: core library must not import "${spec}"`);
      continue;
    }

    if (spec.startsWith('.')) {
      const target = resolve(dirname(file), spec);
      if (!inThree && isInside(target, threeRoot)) {
        violations.push(`${relFile}: core library must not import from library/three ("${spec}")`);
      }
      for (const appDir of forbiddenAppDirs) {
        if (isInside(target, appDir)) {
          violations.push(`${relFile}: library must not import Lab app layer ("${spec}")`);
        }
      }
    }
  }
}

if (violations.length) {
  console.error('Layer boundary violations:');
  for (const v of violations) console.error(`  - ${v}`);
  process.exit(1);
}

console.log('Layer boundaries OK (src/library core is renderer-free, library is Lab-free).');
