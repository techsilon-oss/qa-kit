// The vendored qa-check.mjs is built from src/qa-check.mjs with "yaml" built
// in (spec §17). It must match a fresh build, import nothing outside Node, and
// run in a repo with no node_modules.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildQaCheck } from '../scripts/build-qa-check.mjs';
import { git, removeTemp, runNode } from './helpers.mjs';

const VENDORED = fileURLToPath(new URL('../skills/qa-init/templates/scripts/qa-check.mjs', import.meta.url));
const PASS = fileURLToPath(new URL('./fixtures/pass/', import.meta.url));

test('the vendored qa-check.mjs matches a fresh build of src/qa-check.mjs', async () => {
  const fresh = await buildQaCheck();
  assert.ok(readFileSync(VENDORED, 'utf8') === fresh, 'Run "npm run build" and commit the result.');
});

test('the vendored qa-check.mjs imports only Node built-ins', () => {
  const text = readFileSync(VENDORED, 'utf8');
  const specifiers = [...text.matchAll(/^import\s[^'"]*['"]([^'"]+)['"]/gm)].map((m) => m[1]);
  assert.ok(specifiers.length > 0);
  for (const s of specifiers) assert.match(s, /^node:/, `imports "${s}"`);
  for (const [, s] of text.matchAll(/__require\("([^"]+)"\)/g)) {
    assert.ok(!s.startsWith('.') && !s.includes('/'), `requires "${s}"`);
  }
});

test('the vendored qa-check.mjs names the yaml version and licence it includes', () => {
  const yaml = JSON.parse(readFileSync(new URL('../node_modules/yaml/package.json', import.meta.url), 'utf8'));
  const head = readFileSync(VENDORED, 'utf8').slice(0, 2000);
  assert.match(head, /^#!\/usr\/bin\/env node\n/);
  assert.ok(head.includes(`"yaml" package ${yaml.version} (ISC)`));
  assert.match(head, /Copyright Eemeli Aro/);
});

test('the vendored qa-check.mjs runs in a repo with no node_modules', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'qa-kit-bundle-'));
  t.after(() => removeTemp(root));
  cpSync(PASS, root, { recursive: true });
  cpSync(VENDORED, join(root, 'scripts', 'qa-check.mjs'));
  writeFileSync(join(root, 'qa-kit.json'), JSON.stringify({ modules: { core: { enabled: true } }, settings: { mustMap: ['src/**'] } }));
  git(root, 'init', '-q');
  git(root, 'add', '-A');
  // Run from the copy, so Node resolves nothing from this repo's node_modules.
  const r = runNode(join(root, 'scripts', 'qa-check.mjs'), ['all'], { cwd: root });
  assert.equal(r.code, 0, r.output);
  const coverage = runNode(join(root, 'scripts', 'qa-check.mjs'), ['coverage'], { cwd: root });
  assert.equal(coverage.code, 0, coverage.output);
  assert.match(coverage.stdout, /^\| Feature /m);
});
