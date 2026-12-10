// The templates /qa-init installs: the manifest and the CI workflow.
//
// The workflow's range step is run with bash in real git repos, with the step's
// call to qa-check replaced by an echo, to show which range it picks.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { cleanEnv, git, makeRepo, removeTemp, runNode } from './helpers.mjs';

const TEMPLATES = fileURLToPath(new URL('../skills/qa-init/templates/', import.meta.url));
const PASS = fileURLToPath(new URL('./fixtures/pass/', import.meta.url));
const QA_CHECK = join(TEMPLATES, 'scripts', 'qa-check.mjs');
const manifestTemplate = () => JSON.parse(readFileSync(join(TEMPLATES, 'qa-kit.json'), 'utf8'));
const workflow = () => parse(readFileSync(join(TEMPLATES, '.github', 'workflows', 'qa-kit.yml'), 'utf8'));

// ── qa-kit.json ──────────────────────────────────────────────────────────────

test('the manifest template declares every module of the spec, and every companion', () => {
  const m = manifestTemplate();
  assert.deepEqual(Object.keys(m.modules), ['core', 'automation', 'index', 'results', 'documents', 'testManager']);
  for (const name of ['results', 'documents', 'testManager']) assert.deepEqual(m.modules[name], { status: 'planned', plannedIn: '0.2.0' });
  assert.equal(m.modules.automation.reader, 'playwright');
  assert.deepEqual(m.companions.map((c) => c.name), ['qa-kit-a11y', 'qa-kit-load', 'qa-kit-recon', 'qa-kit-restore']);
  assert.deepEqual(Object.keys(m.sdlc), ['plan', 'beforePr', 'sessionClose']);
});

test('the workflow template needs Node only: no npm step', () => {
  const steps = workflow().jobs['qa-check'].steps;
  assert.ok(steps.some((s) => /qa-check\.mjs all/.test(s.run ?? '')));
  for (const s of steps) assert.doesNotMatch(s.run ?? '', /\bnpm\b/, s.name ?? s.run);
});

test('qa-check reads the manifest template', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'qa-kit-template-'));
  t.after(() => removeTemp(root));
  cpSync(PASS, root, { recursive: true });
  const m = manifestTemplate();
  m.settings.mustMap = ['src/**'];
  writeFileSync(join(root, 'qa-kit.json'), JSON.stringify(m));
  git(root, 'init', '-q');
  git(root, 'add', '-A');
  const r = runNode(QA_CHECK, ['all', '--root', root], { cwd: root });
  assert.equal(r.code, 0, r.output);
});

// ── The CI workflow ──────────────────────────────────────────────────────────

const rangeStep = () => workflow().jobs['qa-check'].steps.find((s) => /K1–K4/.test(s.name ?? ''));

test('the workflow fetches the full history and runs qa-check all, then commit-range', () => {
  const wf = workflow();
  assert.deepEqual(Object.keys(wf.on), ['push', 'pull_request']);
  const steps = wf.jobs['qa-check'].steps;
  assert.equal(steps.find((s) => /actions\/checkout@/.test(s.uses ?? '')).with['fetch-depth'], 0);
  const runs = steps.map((s) => s.run ?? '');
  const all = runs.findIndex((r) => /node scripts\/qa-check\.mjs all$/m.test(r));
  const range = runs.findIndex((r) => /node scripts\/qa-check\.mjs commit-range "\$base" "\$head"$/m.test(r));
  assert.ok(all !== -1 && range > all, runs.join('\n---\n'));
});

const hasBash = spawnSync('bash', ['-c', 'exit 0']).status === 0;

// Run the range step in `root` with the GitHub values in `env`. Returns the range it picks.
function pickRange(root, env) {
  const script = rangeStep().run.replace('node scripts/qa-check.mjs commit-range', 'echo RANGE');
  const r = spawnSync('bash', ['-e', '-c', script], {
    cwd: root,
    encoding: 'utf8',
    env: cleanEnv({ QA_TARGET_BRANCH: workflow().env.QA_TARGET_BRANCH, ...env }),
  });
  return { code: r.status, output: r.stdout + r.stderr, range: /^RANGE (\S+) (\S+)$/m.exec(r.stdout)?.slice(1) };
}

// main: A ← B (origin/main); feature: B ← C.
function history(t) {
  const root = makeRepo(t, { files: { 'a.txt': 'a\n' }, message: 'A' });
  const sha = () => git(root, 'rev-parse', 'HEAD').trim();
  const A = sha();
  writeFileSync(join(root, 'b.txt'), 'b\n');
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'B');
  const B = sha();
  git(root, 'update-ref', 'refs/remotes/origin/main', B);
  git(root, 'checkout', '-q', '-b', 'feature');
  writeFileSync(join(root, 'c.txt'), 'c\n');
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'C');
  return { root, A, B, C: sha() };
}

test('the range for a pull request: the merge base with its target .. its head', { skip: !hasBash && 'bash is not available' }, (t) => {
  const { root, B, C } = history(t);
  const r = pickRange(root, { EVENT: 'pull_request', PR_BASE: 'main', PR_HEAD: C, GITHUB_SHA: 'not-used' });
  assert.equal(r.code, 0, r.output);
  assert.deepEqual(r.range, [B, C]);
});

test('the range for a push to another branch: the merge base with the target branch .. the tip', { skip: !hasBash && 'bash is not available' }, (t) => {
  const { root, B, C } = history(t);
  const r = pickRange(root, { EVENT: 'push', BRANCH: 'feature', BEFORE: '0'.repeat(40), GITHUB_SHA: C });
  assert.equal(r.code, 0, r.output);
  assert.deepEqual(r.range, [B, C]);
});

test('the range for a push to the target branch: the tip before the push .. the tip', { skip: !hasBash && 'bash is not available' }, (t) => {
  const { root, A, B } = history(t);
  const r = pickRange(root, { EVENT: 'push', BRANCH: 'main', BEFORE: A, GITHUB_SHA: B });
  assert.equal(r.code, 0, r.output);
  assert.deepEqual(r.range, [A, B]);
});

test('a first push to the target branch has no range: a warning, and the step passes', { skip: !hasBash && 'bash is not available' }, (t) => {
  const { root, B } = history(t);
  const r = pickRange(root, { EVENT: 'push', BRANCH: 'main', BEFORE: '0'.repeat(40), GITHUB_SHA: B });
  assert.equal(r.code, 0, r.output);
  assert.equal(r.range, undefined);
  assert.match(r.output, /::warning::The tip before this push is not in the history/);
});

test('a target branch that does not exist on origin fails the step with what to set', { skip: !hasBash && 'bash is not available' }, (t) => {
  const { root, C } = history(t);
  const r = pickRange(root, { QA_TARGET_BRANCH: 'dev', EVENT: 'push', BRANCH: 'feature', GITHUB_SHA: C });
  assert.equal(r.code, 1, r.output);
  assert.match(r.output, /::error::The branch dev does not exist on origin\. Set QA_TARGET_BRANCH/);
});
