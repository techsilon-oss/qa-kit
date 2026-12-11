// The installer behind /qa-init (skills/qa-init/qa-init.mjs): creates missing
// files, merges package.json scripts, never overwrites, safe to run again
// (spec §13). Each test runs it in a real throwaway git repo.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { git, makeRepo, removeTemp, runNode } from './helpers.mjs';

const QA_INIT = fileURLToPath(new URL('../skills/qa-init/qa-init.mjs', import.meta.url));
const TEMPLATES = fileURLToPath(new URL('../skills/qa-init/templates/', import.meta.url));
const VERSION = JSON.parse(readFileSync(new URL('../.claude-plugin/plugin.json', import.meta.url), 'utf8')).version;

const APP = {
  'package.json': '{\n    "name": "app",\n    "scripts": {\n        "test": "node --test"\n    }\n}\n',
  'src/search/index.ts': 'export function search() {}\n',
  'src/search/index.test.ts': 'test("x", () => {});\n',
};

function init(root, ...args) {
  return runNode(QA_INIT, [...args, '--root', root], { cwd: root });
}

const read = (root, rel) => readFileSync(join(root, rel), 'utf8');
const readJson = (root, rel) => JSON.parse(read(root, rel));
const resultOf = (r, path) => new RegExp(`^ {2}(created|merged|skipped) +${path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?= |$)`, 'm').exec(r.stdout)?.[1];

function doctor(root, ...args) {
  return runNode(join(root, 'scripts', 'qa-doctor.mjs'), [...args, '--root', root], { cwd: root });
}

// ── A fresh install ──────────────────────────────────────────────────────────

test('plan lists every file and writes nothing', (t) => {
  const root = makeRepo(t, { files: APP });
  const r = init(root, 'plan', '--must-map', 'src/**');
  assert.equal(r.code, 0, r.output);
  assert.match(r.stdout, /the plan\. Nothing is written yet\./);
  for (const p of ['scripts/qa-check.mjs', 'qa-kit.json', '.githooks/commit-msg', '.github/workflows/qa-kit.yml', 'e2e/support/cleanup.ts', 'qa-baseline.json']) {
    assert.equal(resultOf(r, p), 'created', p);
    assert.equal(existsSync(join(root, p)), false, p);
  }
  assert.equal(resultOf(r, 'package.json'), 'merged');
  assert.equal(read(root, 'package.json'), APP['package.json']);
});

test('apply installs the kit: qa-check all passes and the doctor finds nothing MISSING', (t) => {
  const root = makeRepo(t, { files: APP });
  const r = init(root, 'apply', '--must-map', 'src/**');
  assert.equal(r.code, 0, r.output);
  assert.match(r.stdout, /qa-init: done\./);

  // The vendored scripts are the plugin's copies, byte for byte.
  for (const s of ['qa-check.mjs', 'qa-doctor.mjs']) assert.equal(read(root, `scripts/${s}`), readFileSync(join(TEMPLATES, 'scripts', s), 'utf8'));
  const m = readJson(root, 'qa-kit.json');
  assert.equal(m.qaKitVersion, VERSION);
  assert.deepEqual(m.settings.mustMap, ['src/**']);
  assert.equal(m.modules.automation.specGlob, 'e2e/**/*.spec.ts');
  assert.deepEqual(readJson(root, 'scripts/source-doc-map.json'), { mappings: [] });
  // The existing code, not its test file, is in the baseline.
  assert.deepEqual(readJson(root, 'qa-baseline.json'), { unmapped: ['src/search/index.ts'], unlinkedSpecs: [] });
  // Scripts merged, the file's own 4-space indent kept.
  const pkg = read(root, 'package.json');
  assert.match(pkg, /^ {4}"name": "app",$/m);
  assert.deepEqual(Object.keys(JSON.parse(pkg).scripts), ['test', 'qa:check', 'qa:coverage', 'qa:doctor', 'test:e2e', 'test:e2e:smoke', 'test:e2e:nightly']);
  assert.match(read(root, '.githooks/commit-msg'), /^#!\/bin\/sh\n[^]*node scripts\/qa-check\.mjs commit-msg "\$1" \|\| exit 1\n$/);
  assert.match(read(root, '.gitattributes'), /^\.githooks\/commit-msg text eol=lf$/m);
  assert.match(read(root, '.gitignore'), /^test-results\/$/m);
  assert.match(r.stdout, /git config core\.hooksPath \.githooks/);
  assert.match(r.stdout, /npm install --save-dev @playwright\/test/);

  git(root, 'add', '-A');
  const all = runNode(join(root, 'scripts', 'qa-check.mjs'), ['all', '--root', root], { cwd: root });
  assert.equal(all.code, 0, all.output);
  git(root, 'config', 'core.hooksPath', '.githooks');
  const d = doctor(root, '--ci');
  assert.equal(d.code, 0, d.output);
  assert.match(d.stdout, /The example feature is still present/);
});

test('a second run changes nothing', (t) => {
  const root = makeRepo(t, { files: APP });
  init(root, 'apply', '--must-map', 'src/**');
  const before = ['package.json', '.gitignore', '.gitattributes', '.githooks/commit-msg', 'qa-baseline.json', 'qa-kit.json'].map((p) => read(root, p));
  const r = init(root, 'apply', '--must-map', 'src/**');
  assert.equal(r.code, 0, r.output);
  assert.match(r.stdout, /0 created, 0 merged, \d+ skipped\./);
  assert.deepEqual(['package.json', '.gitignore', '.gitattributes', '.githooks/commit-msg', 'qa-baseline.json', 'qa-kit.json'].map((p) => read(root, p)), before);
});

test('the baseline lists an existing spec file whose tests name no case', (t) => {
  const root = makeRepo(t, { files: { ...APP, 'e2e/smoke/old.spec.ts': "test('an old test', async () => {});\n" } });
  init(root, 'apply', '--must-map', 'src/**');
  assert.deepEqual(readJson(root, 'qa-baseline.json').unlinkedSpecs, ['e2e/smoke/old.spec.ts']);
});

// ── Choices ──────────────────────────────────────────────────────────────────

test('--automation off needs a reason, and then installs no browser-test files', (t) => {
  const root = makeRepo(t, { files: APP });
  const bad = init(root, 'apply', '--automation', 'off');
  assert.equal(bad.code, 1);
  assert.match(bad.stderr, /--automation off needs --automation-reason/);
  assert.equal(existsSync(join(root, 'qa-kit.json')), false);

  const r = init(root, 'apply', '--automation', 'off', '--automation-reason', 'No browser tests in this repo.');
  assert.equal(r.code, 0, r.output);
  assert.deepEqual(readJson(root, 'qa-kit.json').modules.automation, { enabled: false, skippedReason: 'No browser tests in this repo.' });
  for (const p of ['playwright.config.ts', 'e2e/support/test.ts', 'docs/features/example.md', '.gitignore']) assert.equal(existsSync(join(root, p)), false, p);
  assert.deepEqual(Object.keys(readJson(root, 'package.json').scripts), ['test', 'qa:check', 'qa:coverage', 'qa:doctor']);
});

test('--example no leaves the example feature out', (t) => {
  const root = makeRepo(t, { files: APP });
  init(root, 'apply', '--example', 'no');
  assert.equal(existsSync(join(root, 'docs/features/example.md')), false);
  assert.equal(existsSync(join(root, 'e2e/support/test.ts')), true);
});

test('--target-branch sets the branch in the CI workflow', (t) => {
  const root = makeRepo(t, { files: APP });
  init(root, 'apply', '--target-branch', 'dev');
  assert.match(read(root, '.github/workflows/qa-kit.yml'), /^ {2}QA_TARGET_BRANCH: dev$/m);
});

test('bad options are usage errors', (t) => {
  const root = makeRepo(t, { files: APP });
  for (const [args, msg] of [[['install'], /Usage/], [['apply', '--example', 'maybe'], /--example is yes or no/], [['apply', '--colour'], /Unknown option "--colour"/]]) {
    const r = init(root, ...args);
    assert.equal(r.code, 1);
    assert.match(r.stderr, msg);
  }
});

// ── Never overwrite ──────────────────────────────────────────────────────────

test('a repo with no package.json: none is made, and the doctor needs none', (t) => {
  const { 'package.json': _, ...files } = APP;
  const root = makeRepo(t, { files });
  const r = init(root, 'apply', '--must-map', 'src/**', '--automation', 'off', '--automation-reason', 'none yet');
  assert.equal(r.code, 0, r.output);
  assert.equal(existsSync(join(root, 'package.json')), false);
  assert.match(r.stdout, /skipped +package\.json +no package\.json/);
  const m = readJson(root, 'qa-kit.json');
  assert.equal(m.sdlc.beforePr, 'node scripts/qa-check.mjs all');
  git(root, 'add', '-A');
  git(root, 'config', 'core.hooksPath', '.githooks');
  const d = doctor(root, '--ci');
  assert.equal(d.code, 0, d.output);
});

test('existing files are kept: an own script, a vendored copy that differs, a Playwright config', (t) => {
  const root = makeRepo(t, {
    files: {
      ...APP,
      'package.json': JSON.stringify({ name: 'app', scripts: { 'qa:check': 'make qa' } }),
      'scripts/qa-check.mjs': '// an older copy\n',
      'playwright.config.js': 'module.exports = {};\n',
      'docs/features/README.md': '# Our own README\n',
    },
  });
  const r = init(root, 'apply');
  assert.equal(r.code, 0, r.output);
  assert.equal(readJson(root, 'package.json').scripts['qa:check'], 'make qa');
  assert.match(r.stdout, /kept your own qa:check/);
  assert.equal(read(root, 'scripts/qa-check.mjs'), '// an older copy\n');
  assert.match(r.stdout, new RegExp(`skipped +scripts/qa-check\\.mjs +differs from QA Kit ${VERSION.replace(/\./g, '\\.')}`));
  assert.equal(existsSync(join(root, 'playwright.config.ts')), false);
  assert.match(r.stdout, /skipped +playwright\.config\.ts +playwright\.config\.js already exists/);
  assert.equal(read(root, 'docs/features/README.md'), '# Our own README\n');
});

// ── The commit-msg hook ──────────────────────────────────────────────────────

test('an existing hook gets the line appended; its own lines are kept', (t) => {
  const root = makeRepo(t, { files: { ...APP, 'hooks/commit-msg': '#!/bin/sh\nnpx commitlint --edit "$1"\n' } });
  git(root, 'config', 'core.hooksPath', 'hooks');
  const r = init(root, 'apply');
  assert.equal(resultOf(r, 'hooks/commit-msg'), 'merged', r.stdout);
  assert.match(read(root, 'hooks/commit-msg'), /^#!\/bin\/sh\nnpx commitlint --edit "\$1"\n\n# QA Kit[^\n]*\nnode scripts\/qa-check\.mjs commit-msg "\$1" \|\| exit 1\n$/);
  assert.doesNotMatch(r.stdout, /git config core\.hooksPath/);
  assert.equal(existsSync(join(root, '.githooks')), false);
});

test('a hook that ends in exec is left alone, with the line to add', (t) => {
  const root = makeRepo(t, { files: { ...APP, 'hooks/commit-msg': '#!/bin/sh\nexec npx commitlint --edit "$1"\n' } });
  git(root, 'config', 'core.hooksPath', 'hooks');
  const r = init(root, 'apply');
  assert.equal(resultOf(r, 'hooks/commit-msg'), 'skipped');
  assert.equal(read(root, 'hooks/commit-msg'), '#!/bin/sh\nexec npx commitlint --edit "$1"\n');
  assert.match(r.stdout, /Add this line to hooks\/commit-msg, before its "exec" line/);
});

test('a hook that already runs the check is left alone', (t) => {
  const root = makeRepo(t, { files: { ...APP, 'hooks/commit-msg': '#!/bin/sh\nnpm run qa:commit-msg -- "$1"\n' } });
  git(root, 'config', 'core.hooksPath', 'hooks');
  const r = init(root, 'apply');
  assert.match(r.stdout, /skipped +hooks\/commit-msg +already runs qa-check commit-msg/);
});

test('with husky, the hook goes in .husky/, and the doctor finds it there', (t) => {
  const root = makeRepo(t, { files: APP });
  mkdirSync(join(root, '.husky', '_'), { recursive: true });
  git(root, 'config', 'core.hooksPath', '.husky/_');
  const r = init(root, 'apply', '--must-map', 'src/**', '--automation', 'off', '--automation-reason', 'none yet');
  assert.equal(resultOf(r, '.husky/commit-msg'), 'created', r.stdout);
  assert.equal(existsSync(join(root, '.husky/_/commit-msg')), false);
  git(root, 'add', '-A');
  const d = doctor(root, '--ci');
  assert.equal(d.code, 0, d.output);
});

test('a .gitattributes that keeps every file LF needs no line', (t) => {
  const root = makeRepo(t, { files: { ...APP, '.gitattributes': '* text=auto eol=lf\n' } });
  const r = init(root, 'apply');
  assert.match(r.stdout, /skipped +\.gitattributes +the hook already keeps LF line endings/);
  assert.equal(read(root, '.gitattributes'), '* text=auto eol=lf\n');
});

// ── CI, govkit ───────────────────────────────────────────────────────────────

test('a repo whose CI is not GitHub Actions gets the steps to add, not a workflow', (t) => {
  const root = makeRepo(t, { files: { ...APP, 'azure-pipelines.yml': 'steps: []\n' } });
  const r = init(root, 'apply');
  assert.equal(existsSync(join(root, '.github')), false);
  assert.match(r.stdout, /skipped +\.github\/workflows\/qa-kit\.yml +this repo's CI is azure-pipelines\.yml/);
  assert.match(r.stdout, /Add two steps to azure-pipelines\.yml/);
});

test('govkit.json gets the qa-kit guardrail once, and not with --govkit no', (t) => {
  const govkit = JSON.stringify({ govkitVersion: '0.24.0', guardrails: { trackers: { enabled: true } } }, null, 2);
  const root = makeRepo(t, { files: { ...APP, 'govkit.json': govkit } });
  const no = init(root, 'apply', '--govkit', 'no');
  assert.match(no.stdout, /skipped +govkit\.json +you chose not to/);
  assert.equal(read(root, 'govkit.json'), govkit);

  const yes = init(root, 'apply');
  assert.equal(resultOf(yes, 'govkit.json'), 'merged');
  const g = readJson(root, 'govkit.json');
  assert.deepEqual(Object.keys(g.guardrails), ['trackers', 'qa-kit']);
  assert.deepEqual(g.guardrails['qa-kit'], {
    enabled: true,
    description: 'Feature records, test cases and their traceability checks',
    expects: ['qa-kit.json', 'scripts/qa-check.mjs', 'scripts/qa-doctor.mjs'],
    expectsScripts: ['qa:check', 'qa:doctor'],
    vendoredFrom: 'techsilon-oss/qa-kit',
    vendoredVersion: VERSION,
  });
  assert.match(init(root, 'apply').stdout, /skipped +govkit\.json +already has the qa-kit guardrail/);
});

// ── Where it runs ────────────────────────────────────────────────────────────

test('it runs only at the root of a git repo', (t) => {
  const root = makeRepo(t, { files: APP });
  const sub = runNode(QA_INIT, ['plan', '--root', join(root, 'src')], { cwd: root });
  assert.equal(sub.code, 1);
  assert.match(sub.stderr, /Run it from the repo root/);

  const plain = mkdtempSync(join(tmpdir(), 'qa-kit-no-git-'));
  t.after(() => removeTemp(plain));
  const r = runNode(QA_INIT, ['plan', '--root', plain], { cwd: plain });
  assert.equal(r.code, 1);
  assert.match(r.stderr, /is not inside a git repo/);
});
