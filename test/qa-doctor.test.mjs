// The doctor: qa-doctor.mjs reports OK, SKIPPED, MISSING and PLANNED, the files
// installed but not declared, and adoption progress as findings.
//
// Each test builds a repo with QA Kit fully installed (test/fixtures/pass, the
// scripts, the manifest template, package.json, a commit-msg hook and the CI
// workflow template), then takes something away or changes the manifest.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, cpSync, mkdirSync, mkdtempSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { git, removeTemp, runNode } from './helpers.mjs';

const TEMPLATES = fileURLToPath(new URL('../skills/qa-init/templates/', import.meta.url));
const QA_DOCTOR = join(TEMPLATES, 'scripts', 'qa-doctor.mjs');
const PASS = fileURLToPath(new URL('./fixtures/pass/', import.meta.url));

const PACKAGE = {
  name: 'app',
  private: true,
  scripts: { 'qa:check': 'node scripts/qa-check.mjs all', 'qa:doctor': 'node scripts/qa-doctor.mjs', 'qa:coverage': 'node scripts/qa-check.mjs coverage' },
};

function readJson(root, rel) {
  return JSON.parse(readFileSync(join(root, rel), 'utf8'));
}

function writeJson(root, rel, data) {
  writeFileSync(join(root, rel), JSON.stringify(data, null, 2));
}

// Change the manifest with fn(manifest).
function manifest(root, fn) {
  const m = readJson(root, 'qa-kit.json');
  fn(m);
  writeJson(root, 'qa-kit.json', m);
}

function installed(t) {
  const root = mkdtempSync(join(tmpdir(), 'qa-kit-doctor-'));
  t.after(() => removeTemp(root));
  cpSync(PASS, root, { recursive: true });
  cpSync(join(TEMPLATES, 'scripts'), join(root, 'scripts'), { recursive: true });
  cpSync(join(TEMPLATES, '.github'), join(root, '.github'), { recursive: true });
  cpSync(join(TEMPLATES, 'qa-kit.json'), join(root, 'qa-kit.json'));
  manifest(root, (m) => {
    m.settings.mustMap = ['src/**'];
  });
  writeJson(root, 'package.json', PACKAGE);
  mkdirSync(join(root, '.githooks'));
  writeFileSync(join(root, '.githooks', 'commit-msg'), '#!/bin/sh\nexec node scripts/qa-check.mjs commit-msg "$1"\n');
  chmodSync(join(root, '.githooks', 'commit-msg'), 0o755);
  git(root, 'init', '-q');
  git(root, 'config', 'core.hooksPath', '.githooks');
  return root;
}

function doctor(root, ...args) {
  return runNode(QA_DOCTOR, [...args, '--root', root], { cwd: root });
}

const stateOf = (r, name) => new RegExp(`^ {2}(OK|SKIPPED|MISSING|PLANNED) +${name}\\b`, 'm').exec(r.stdout)?.[1];

// ── A full install ───────────────────────────────────────────────────────────

test('a full install: nothing is MISSING, and --ci passes', (t) => {
  const root = installed(t);
  const r = doctor(root, '--ci');
  assert.equal(r.code, 0, r.output);
  assert.equal(stateOf(r, 'core'), 'OK', r.stdout);
  assert.equal(stateOf(r, 'automation'), 'OK');
  assert.equal(stateOf(r, 'index'), 'SKIPPED');
  assert.match(r.stdout, /SKIPPED +index — Nothing reads the data index yet\./);
  for (const m of ['results', 'documents', 'testManager']) assert.equal(stateOf(r, m), 'PLANNED', m);
  assert.match(r.stdout, /PLANNED +results — planned in 0\.2\.0/);
  for (const c of ['qa-kit-a11y', 'qa-kit-load', 'qa-kit-recon', 'qa-kit-restore']) {
    assert.match(r.stdout, new RegExp(`PLANNED +${c} — no issue yet`));
  }
  assert.match(r.stdout, /Draft records: 1\./); // refunds, in the pass fixture
  assert.match(r.stdout, /Baseline: none \(qa-baseline\.json does not exist\)\./);
  assert.match(r.stdout, /qa-doctor: nothing is MISSING\./);
  assert.doesNotMatch(r.stdout, /Installed but not in the manifest/);
});

test('without qa-kit.json: it says so and points to /qa-init; --ci fails', (t) => {
  const root = installed(t);
  unlinkSync(join(root, 'qa-kit.json'));
  const r = doctor(root);
  assert.equal(r.code, 0);
  assert.match(r.stdout, /qa-kit\.json does not exist .* Run \/qa-init to install it\./);
  assert.equal(doctor(root, '--ci').code, 1);
});

test('a qa-kit.json that is not valid JSON is an error', (t) => {
  const root = installed(t);
  writeFileSync(join(root, 'qa-kit.json'), '{ "modules": ');
  const r = doctor(root);
  assert.equal(r.code, 1);
  assert.match(r.stderr, /qa-kit\.json is not valid JSON/);
});

// ── MISSING: core ────────────────────────────────────────────────────────────

const CORE_PARTS = [
  ['the vendored check', (root) => unlinkSync(join(root, 'scripts/qa-check.mjs')), /- scripts\/qa-check\.mjs$/m],
  ['the record README', (root) => unlinkSync(join(root, 'docs/features/README.md')), /- docs\/features\/README\.md$/m],
  ['the code map', (root) => unlinkSync(join(root, 'scripts/source-doc-map.json')), /- scripts\/source-doc-map\.json \(the code map\)$/m],
  ['the qa:doctor script', (root) => writeJson(root, 'package.json', { ...PACKAGE, scripts: { 'qa:check': 'x' } }), /- the "qa:doctor" script in package\.json$/m],
  ['the qa:check script', (root) => writeJson(root, 'package.json', { ...PACKAGE, scripts: { 'qa:doctor': 'x' } }), /- the "qa:check" script in package\.json$/m],
  ['the npm script that the hook runs', (root) => writeFileSync(join(root, '.githooks/commit-msg'), '#!/bin/sh\nnpm run --silent qa:commit-msg -- "$1"\n'), /- a commit-msg hook that runs "qa-check commit-msg"$/m],
  ['the commit-msg hook', (root) => unlinkSync(join(root, '.githooks/commit-msg')), /- a commit-msg hook that runs "qa-check commit-msg"$/m],
  ['a hook that runs another command', (root) => writeFileSync(join(root, '.githooks/commit-msg'), '#!/bin/sh\nnode scripts/qa-check.mjs all\n'), /- a commit-msg hook/m],
  ['the CI workflow', (root) => unlinkSync(join(root, '.github/workflows/qa-kit.yml')), /- a CI step that runs "qa-check all"\n {13}- a CI step that runs "qa-check commit-range"$/m],
  ['the commit-range step in CI', (root) => writeFileSync(join(root, '.github/workflows/qa-kit.yml'), 'jobs:\n  qa:\n    steps:\n      - run: node scripts/qa-check.mjs all\n'), /these are missing:\n {13}- a CI step that runs "qa-check commit-range"\n {2}OK +automation/],
];

for (const [what, remove, line] of CORE_PARTS) {
  test(`core is MISSING without ${what}, and --ci fails`, (t) => {
    const root = installed(t);
    remove(root);
    const r = doctor(root, '--ci');
    assert.equal(r.code, 1, r.output);
    assert.equal(stateOf(r, 'core'), 'MISSING');
    assert.match(r.stdout, line);
    assert.match(r.stdout, /qa-doctor: 1 MISSING\./);
  });
}

test('a hook that runs the npm script, and a CI file outside GitHub, count', (t) => {
  const root = installed(t);
  writeJson(root, 'package.json', { ...PACKAGE, scripts: { ...PACKAGE.scripts, 'qa:commit-msg': 'node scripts/qa-check.mjs commit-msg' } });
  writeFileSync(join(root, '.githooks/commit-msg'), '#!/bin/sh\nnpm run --silent qa:commit-msg -- "$1"\n');
  unlinkSync(join(root, '.github/workflows/qa-kit.yml'));
  writeFileSync(join(root, 'azure-pipelines.yml'), 'steps:\n  - script: npm run qa:check\n  - script: node scripts/qa-check.mjs commit-range $(base) $(head)\n');
  const r = doctor(root, '--ci');
  assert.equal(r.code, 0, r.output);
  assert.equal(stateOf(r, 'core'), 'OK');
});

test('a repo with no package.json: core is OK when the hook and CI call the script', (t) => {
  const root = installed(t);
  unlinkSync(join(root, 'package.json'));
  const r = doctor(root, '--ci');
  assert.equal(r.code, 0, r.output);
  assert.equal(stateOf(r, 'core'), 'OK', r.stdout);
  assert.doesNotMatch(r.stdout, /package\.json/);
});

test('a repo with no package.json: a CI step that runs an npm script does not count', (t) => {
  const root = installed(t);
  unlinkSync(join(root, 'package.json'));
  unlinkSync(join(root, '.github/workflows/qa-kit.yml'));
  writeFileSync(join(root, 'azure-pipelines.yml'), 'steps:\n  - script: npm run qa:check\n  - script: node scripts/qa-check.mjs commit-range $(base) $(head)\n');
  const r = doctor(root, '--ci');
  assert.equal(r.code, 1, r.output);
  assert.match(r.stdout, /these are missing:\n {13}- a CI step that runs "qa-check all"\n {2}OK +automation/);
});

test('the hook is found in the repo hooks folder when core.hooksPath is not set', (t) => {
  const root = installed(t);
  git(root, 'config', '--unset', 'core.hooksPath');
  assert.equal(doctor(root, '--ci').code, 1);
  cpSync(join(root, '.githooks/commit-msg'), join(root, '.git/hooks/commit-msg'));
  assert.equal(doctor(root, '--ci').code, 0);
});

// ── Declared state ───────────────────────────────────────────────────────────

test('a module that is off with no skippedReason is MISSING; with one, SKIPPED', (t) => {
  const root = installed(t);
  manifest(root, (m) => {
    m.modules.automation = { enabled: false };
  });
  const r = doctor(root, '--ci');
  assert.equal(r.code, 1);
  assert.match(r.stdout, /MISSING +automation — off with no skippedReason\. Record why it is off, or turn it on\./);

  manifest(root, (m) => {
    m.modules.automation.skippedReason = 'An API service with no browser.';
  });
  const ok = doctor(root, '--ci');
  assert.equal(ok.code, 0, ok.output);
  assert.match(ok.stdout, /SKIPPED +automation — An API service with no browser\./);
});

test('a built module that is not declared is MISSING', (t) => {
  const root = installed(t);
  manifest(root, (m) => {
    delete m.modules.index;
  });
  const r = doctor(root, '--ci');
  assert.equal(r.code, 1);
  assert.match(r.stdout, /MISSING +index — not declared in qa-kit\.json\. Set "enabled": true, or "enabled": false with a "skippedReason"\./);
});

test('automation is MISSING without a specGlob, or with a reader that is not built', (t) => {
  const root = installed(t);
  manifest(root, (m) => {
    m.modules.automation.reader = 'vitest';
    delete m.modules.automation.specGlob;
  });
  const r = doctor(root);
  assert.equal(stateOf(r, 'automation'), 'MISSING');
  assert.match(r.stdout, /- modules\.automation\.specGlob/);
  assert.match(r.stdout, /- a reader this version has \(playwright\); "vitest" is not built yet/);
});

test('the index module: MISSING without its file, OK with it', (t) => {
  const root = installed(t);
  manifest(root, (m) => {
    m.modules.index = { enabled: true, file: 'build/qa-index.json' };
  });
  const r = doctor(root);
  assert.equal(stateOf(r, 'index'), 'MISSING');
  assert.match(r.stdout, /- build\/qa-index\.json \(run "node scripts\/qa-check\.mjs index"\)/);
  mkdirSync(join(root, 'build'));
  writeFileSync(join(root, 'build/qa-index.json'), '{}');
  assert.equal(stateOf(doctor(root), 'index'), 'OK');
});

test('a module that is not built stays PLANNED, even when declared on', (t) => {
  const root = installed(t);
  manifest(root, (m) => {
    m.modules.results = { enabled: true };
  });
  const r = doctor(root, '--ci');
  assert.equal(r.code, 0, r.output);
  assert.match(r.stdout, /PLANNED +results — planned in a later version/);
});

test('a companion is OK when its manifest is present, and MISSING when declared but absent', (t) => {
  const root = installed(t);
  writeFileSync(join(root, 'qa-kit-a11y.json'), '{}');
  manifest(root, (m) => {
    m.companions[1] = { name: 'qa-kit-load', status: 'enabled' };
    m.companions[2].issue = 'https://example.com/issues/1';
  });
  const r = doctor(root, '--ci');
  assert.equal(r.code, 1);
  assert.match(r.stdout, /OK +qa-kit-a11y — qa-kit-a11y\.json is present/);
  assert.match(r.stdout, /MISSING +qa-kit-load — declared, but qa-kit-load\.json does not exist/);
  assert.match(r.stdout, /PLANNED +qa-kit-recon — https:\/\/example\.com\/issues\/1/);
});

// ── Installed but not declared ───────────────────────────────────────────────

test('files on disk that the manifest does not declare are listed', (t) => {
  const root = installed(t);
  writeFileSync(join(root, 'qa-index.json'), '{}');
  writeFileSync(join(root, 'qa-kit-perf.json'), '{}');
  writeFileSync(join(root, 'playwright.config.ts'), 'export default {};\n');
  manifest(root, (m) => {
    m.modules.automation = { enabled: false, skippedReason: 'No browser tests yet.' };
  });
  const r = doctor(root, '--ci');
  assert.equal(r.code, 0, 'an undeclared file is a finding, not a failure');
  assert.match(r.stdout, /Installed but not in the manifest\n {2}qa-index\.json: the data index exists, but the index module is not on\n {2}playwright\.config\.ts: a Playwright config exists, but the automation module is not on\n {2}qa-kit-perf\.json: a companion kit's manifest, not in "companions"/);
});

// ── Findings ─────────────────────────────────────────────────────────────────

test('findings: the draft count, the baseline size and the example feature; none fails --ci', (t) => {
  const root = installed(t);
  // refunds is a draft in the pass fixture; sign-in is active.
  writeFileSync(join(root, 'docs/features/search.md'), '---\nid: search\nstatus: "draft"  # until verified\n---\n# Search\n');
  writeFileSync(join(root, 'docs/features/notes.md'), '# Not a record\nstatus: draft\n');
  writeFileSync(join(root, 'docs/features/orders.md'), '---\nid: orders\nstatus: active\n---\nstatus: draft\n');
  writeJson(root, 'qa-baseline.json', { unmapped: ['src/a.ts', 'src/b.ts'], unlinkedSpecs: ['e2e/old.spec.ts'] });
  writeFileSync(join(root, 'docs/features/example.md'), '---\nid: example\n---\n');
  const r = doctor(root, '--ci');
  assert.equal(r.code, 0, r.output);
  assert.match(r.stdout, /Draft records: 2\. Run \/qa-record on each to verify it against the code\./);
  assert.match(r.stdout, /Baseline: 3 paths \(2 unmapped, 1 unlinked spec files\)\./);
  assert.match(r.stdout, /The example feature is still present: docs\/features\/example\.md\. Remove it once you have a real feature\./);
});

test('the draft count reads the status key from settings', (t) => {
  const root = installed(t);
  manifest(root, (m) => {
    m.settings.records = { frontmatterKeys: { status: 'state' } };
  });
  writeFileSync(join(root, 'docs/features/search.md'), '---\nid: search\nstate: draft\nstatus: active\n---\n');
  writeFileSync(join(root, 'docs/features/orders.md'), '---\nid: orders\nstate: draft\n---\n');
  // refunds has "status: draft", which no longer counts; search and orders have "state: draft".
  assert.match(doctor(root).stdout, /Draft records: 2\./);
});

// ── A native implementation ──────────────────────────────────────────────────

test('native: each evidence command must exist; the doctor does not run them', (t) => {
  const root = installed(t);
  manifest(root, (m) => {
    m.implementation = 'native';
    m.evidence = { records: 'npm run test', cases: 'npm run test', links: 'npm run test', coupling: 'commit-msg hook: .githooks/commit-msg', coverage: 'npm run qa:coverage' };
  });
  writeJson(root, 'package.json', { ...PACKAGE, scripts: { ...PACKAGE.scripts, test: 'exit 1' } });
  const ok = doctor(root, '--ci');
  assert.equal(ok.code, 0, ok.output);
  assert.equal(stateOf(ok, 'core'), 'OK');

  manifest(root, (m) => {
    m.evidence.coverage = 'npm run coverage';
    m.evidence.coupling = 'a hook somewhere';
    delete m.evidence.links;
  });
  const r = doctor(root, '--ci');
  assert.equal(r.code, 1);
  assert.match(r.stdout, /- evidence\.coupling: write it as "npm run <script>" or "commit-msg hook: <path>"/);
  assert.match(r.stdout, /- evidence\.coverage: the "coverage" script in package\.json/);
  assert.match(r.stdout, /- evidence\.links: the command that runs the links checks/);
});

// ── config ───────────────────────────────────────────────────────────────────

test('config prints the manifest as tables', (t) => {
  const root = installed(t);
  const r = doctor(root, 'config');
  assert.equal(r.code, 0, r.output);
  assert.match(r.stdout, /^\| automation \| on \| reader: playwright; specGlob: e2e\/\*\*\/\*\.spec\.ts; unlinkedDirs: \["e2e\/visual\/"\]; tiers: \{"smoke":"@smoke","extended":"@extended"\} \|$/m);
  assert.match(r.stdout, /^\| index \| off: Nothing reads the data index yet\. \| file: qa-index\.json \|$/m);
  assert.match(r.stdout, /^\| results \| planned \(0\.2\.0\) \| \|$/m);
  assert.match(r.stdout, /^\| caseIdPattern \| \^\[A-Z\]\{2,5\}-\\d\{2,3\}\$ \|$/m);
  assert.match(r.stdout, /^\| beforePr \| npm run qa:check \|$/m);
});

test('an unknown argument is a usage error', (t) => {
  const root = installed(t);
  const r = doctor(root, '--fix');
  assert.equal(r.code, 1);
  assert.match(r.stderr, /Unknown argument "--fix"/);
});
