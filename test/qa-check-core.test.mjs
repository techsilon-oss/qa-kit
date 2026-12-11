// Core checks: records (R1–R6), cases (C1–C10), map (M1–M3), links (L1–L6), index (I1),
// coverage, select, all.
//
// Every fixture is test/fixtures/pass with an overlay copied on top: the files in
// test/fixtures/<name>/ replace or add to the passing repo. Each failing fixture
// must raise its own check ID and no other.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { git, removeTemp, runNode } from './helpers.mjs';

const QA_CHECK = fileURLToPath(new URL('../skills/qa-init/templates/scripts/qa-check.mjs', import.meta.url));
const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url));

function fixture(t, name) {
  const root = mkdtempSync(join(tmpdir(), `qa-kit-${name}-`));
  t.after(() => removeTemp(root));
  cpSync(join(FIXTURES, 'pass'), root, { recursive: true });
  if (name !== 'pass') cpSync(join(FIXTURES, name), root, { recursive: true });
  git(root, 'init', '-q');
  git(root, 'config', 'core.autocrlf', 'false');
  git(root, 'add', '-A');
  return root;
}

function qaCheck(root, ...args) {
  const r = runNode(QA_CHECK, [...args, '--root', root], { cwd: root });
  const problems = r.stderr
    .split(/\r?\n/)
    .map((l) => /^([A-Z]\d+) {2}(.+)$/.exec(l))
    .filter(Boolean)
    .map((m) => ({ id: m[1], text: m[2] }));
  return { ...r, problems };
}

// ── The passing repo ─────────────────────────────────────────────────────────

for (const command of ['records', 'cases', 'map', 'links', 'all']) {
  test(`pass: qa-check ${command} passes`, (t) => {
    const r = qaCheck(fixture(t, 'pass'), command);
    assert.equal(r.code, 0, r.output);
    assert.match(r.stdout, new RegExp(`qa-check ${command}: OK`));
  });
}

// ── Passing edge cases ───────────────────────────────────────────────────────

const PASSING = [
  ['pass-R1-draft-no-date', 'records', 'a draft needs no last_verified key'],
  ['pass-R4-apostrophe', 'records', "curly apostrophes, closing #'s and extra sections are fine"],
  ['pass-M2-draft', 'map', 'a draft record may map from no code'],
  ['pass-M3-exception', 'map', 'a path in mustMapExceptions needs no record'],
  ['pass-M3-test-file', 'map', 'a test file needs no record'],
  ['pass-L-automation-off', 'all', 'with the automation module off, links are not checked'],
  ['pass-settings', 'all', 'value tokens, tag rules and allowed values that hold; a token in a code block is not checked'],
  ['pass-baseline', 'all', 'existing unmapped code and an existing spec with unlinked tests, both in the baseline'],
];

for (const [name, command, why] of PASSING) {
  test(`${name}: ${why}`, (t) => {
    const r = qaCheck(fixture(t, name), command);
    assert.equal(r.code, 0, r.output);
  });
}

// ── Failing fixtures: one per check ID, sometimes more ───────────────────────

const FAILING = [
  ['fail-R1', 'records', 'R1', /no "title" key/],
  ['fail-R2', 'records', 'R2', /id is "signin", but the file name gives "sign-in"/],
  ['fail-R3-empty-date', 'records', 'R3', /active but last_verified is empty/],
  ['fail-R3-bad-date', 'records', 'R3', /"2026-02-30", not a valid date/],
  ['fail-R3-dated-draft', 'records', 'R3', /draft but has last_verified/],
  ['fail-R3-bad-status', 'records', 'R3', /status is "live"/],
  ['fail-R4-missing', 'records', 'R4', /"## Rules" is missing/],
  ['fail-R4-order', 'records', 'R4', /"## Who can do what" comes before "## Rules"/],
  ['fail-R5', 'records', 'R5', /search\.md: The record has no case file/],
  ['fail-C1', 'cases', 'C1', /feature is "signin"/],
  ['fail-C2-pattern', 'cases', 'C2', /case ID is "sign-3"/],
  ['fail-C2-prefix', 'cases', 'C2', /prefix "LOGIN", but the record sets case_prefix "SIGN"/],
  ['fail-C3', 'cases', 'C3', /sign-in\.cases\.yaml SIGN-01: The case ID SIGN-01 is already used in docs\/features\/refunds\.cases\.yaml/],
  ['fail-C4', 'cases', 'C4', /priority is "P3"|title is missing/],
  ['fail-C5', 'cases', 'C5', /SIGN-02: type is automated, but automated_by is empty/],
  ['fail-C6', 'cases', 'C6', /expected is read as a number, not text\. Quote it in the YAML|has no action|expected is read as a map/],
  ['fail-C7-empty', 'cases', 'C7', /has no cases/],
  ['fail-C7-yaml', 'cases', 'C7', /not valid YAML/],
  ['fail-C8', 'cases', 'C8', /search\.cases\.yaml: The case file has no matching record\. Create docs\/features\/search\.md/],
  ['fail-M1', 'map', 'M1', /names docs\/features\/sign-up\.md, which does not exist/],
  ['fail-M2', 'map', 'M2', /search\.md: The record maps from no code\. No mapping names it/],
  ['fail-M2-no-code', 'map', 'M2', /Its mappings match no tracked file/],
  ['fail-M3', 'map', 'M3', /src\/search\/index\.ts: The file matches mustMap but maps to no record/],
  ['fail-M4-mapped', 'map', 'M4', /^qa-baseline\.json: src\/sign-in\/index\.ts is in "unmapped" but now maps to a record\. Remove it from the baseline\./],
  ['fail-M4-gone', 'map', 'M4', /^qa-baseline\.json: (src\/search\/index\.ts is in "unmapped"|e2e\/smoke\/gone\.spec\.ts is in "unlinkedSpecs") but no longer exists/],
  ['fail-M4-linked', 'map', 'M4', /^qa-baseline\.json: e2e\/smoke\/sign-in\.spec\.ts is in "unlinkedSpecs" but every test in it now names a case/],
  ['fail-M4-json', 'map', 'M4', /^qa-baseline\.json: The baseline is not valid JSON/],
  ['fail-L1', 'links', 'L1', /^e2e\/smoke\/sign-in\.spec\.ts:25: The test "signs out" names no case ID at the start of its title/],
  ['fail-L2', 'links', 'L2', /The test names SIGN-09, which is in no case file/],
  ['fail-L3', 'links', 'L3', /proves SIGN-03, but the case has type manual in docs\/features\/sign-in\.cases\.yaml/],
  ['fail-L3-retired', 'links', 'L3', /proves REF-02, but the case is retired/],
  ['fail-L4', 'links', 'L4', /proves SIGN-02, but its automated_by in docs\/features\/sign-in\.cases\.yaml does not name e2e\/smoke\/sign-in\.spec\.ts/],
  ['fail-L5', 'links', 'L5', /SIGN-06: automated_by names e2e\/smoke\/sign-out\.spec\.ts, which does not exist/],
  ['fail-L6', 'links', 'L6', /SIGN-06: automated_by names e2e\/smoke\/sign-in\.spec\.ts, but no test there starts with SIGN-06/],
  ['fail-R6', 'records', 'R6', /^docs\/features\/refunds\.md:18: The value token \{\{value:refunds\.windowDays\}\} names a key that config\/values\.json does not have/],
  ['fail-R6-no-file', 'records', 'R6', /^config\/values\.json: The values file does not exist/],
  ['fail-C9', 'cases', 'C9', /REF-01: The case has the tag "money", which requires priority P0 or higher, but its priority is P1/],
  ['fail-C10', 'cases', 'C10', /The role "visitor" is not in settings\.allowed\.roles \(member\)|The environment "production" is not in settings\.allowed\.environments \(staging\)/],
  ['fail-I1', 'index --check', 'I1', /^qa-index\.json: The data index is not what "qa-check index" would write/],
];

for (const [name, command, id, message] of FAILING) {
  test(`${name}: qa-check ${command} fails with ${id} only`, (t) => {
    const r = qaCheck(fixture(t, name), ...command.split(' '));
    assert.equal(r.code, 1, r.output);
    assert.ok(r.problems.length > 0, `no problems parsed from:\n${r.output}`);
    for (const p of r.problems) assert.equal(p.id, id, `unexpected problem: ${p.id}  ${p.text}`);
    for (const p of r.problems) assert.match(p.text, message);
  });
}

test('fail-C4 and fail-C6 report each bad key and step', (t) => {
  const c4 = qaCheck(fixture(t, 'fail-C4'), 'cases');
  assert.equal(c4.problems.length, 2, c4.output);
  const c6 = qaCheck(fixture(t, 'fail-C6'), 'cases');
  assert.equal(c6.problems.length, 3, c6.output);
});

test('fail-C10 reports the role and the environment', (t) => {
  const r = qaCheck(fixture(t, 'fail-C10'), 'cases');
  assert.equal(r.problems.length, 2, r.output);
});

test('every check ID R1–R6, C1–C10, M1–M4, L1–L6, I1 has a failing fixture', () => {
  const covered = new Set(FAILING.map(([, , id]) => id));
  const ids = [1, 2, 3, 4, 5, 6].map((n) => `R${n}`).concat([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => `C${n}`), ['M1', 'M2', 'M3', 'M4'], [1, 2, 3, 4, 5, 6].map((n) => `L${n}`), ['I1']);
  for (const id of ids) assert.ok(covered.has(id), `${id} has no failing fixture`);
});

// ── The baseline ─────────────────────────────────────────────────────────────

test('without the baseline, the same repo fails M3 and L1', (t) => {
  const root = fixture(t, 'pass-baseline');
  git(root, 'rm', '-q', '-f', 'qa-baseline.json');
  const r = qaCheck(root, 'all');
  assert.equal(r.code, 1, r.output);
  assert.deepEqual(r.problems.map((p) => p.id).sort(), ['L1', 'M3']);
  assert.match(r.output, /M3 {2}src\/search\/index\.ts/);
  assert.match(r.output, /L1 {2}e2e\/smoke\/old\.spec\.ts:3/);
});

test('a baseline lists only unlinked tests: other link checks still apply to its spec files', (t) => {
  const root = fixture(t, 'pass-baseline');
  writeFileSync(join(root, 'e2e/smoke/old.spec.ts'), "test('SIGN-09 names a case that does not exist', async () => {});\ntest('proves no case yet', async () => {});\n");
  git(root, 'add', '-A');
  const r = qaCheck(root, 'links');
  assert.deepEqual(r.problems.map((p) => p.id), ['L2'], r.output);
});

// The pass-baseline repo without its baseline file: qa-check baseline must find the same entries.
function withoutBaseline(t) {
  const root = fixture(t, 'pass-baseline');
  git(root, 'rm', '-q', '-f', 'qa-baseline.json');
  return root;
}

test('baseline prints the entries M3 and L1 would report, sorted, and writes nothing', (t) => {
  const root = withoutBaseline(t);
  // A test file and a mustMapExceptions path are not unmapped; a spec under unlinkedDirs is not unlinked.
  writeFileSync(join(root, 'src/search/index.test.ts'), 'test("x", () => {});\n');
  writeFileSync(join(root, 'src/generated.ts'), 'export {};\n');
  writeFileSync(join(root, 'src/alpha.ts'), 'export {};\n');
  writeFileSync(join(root, 'e2e/smoke/empty.spec.ts'), '// no tests yet\n');
  const m = JSON.parse(readFileSync(join(root, 'qa-kit.json'), 'utf8'));
  m.settings.mustMapExceptions = ['src/generated.ts'];
  writeFileSync(join(root, 'qa-kit.json'), JSON.stringify(m));
  git(root, 'add', '-A');
  const r = qaCheck(root, 'baseline');
  assert.equal(r.code, 0, r.output);
  assert.deepEqual(JSON.parse(r.stdout), { unmapped: ['src/alpha.ts', 'src/search/index.ts'], unlinkedSpecs: ['e2e/smoke/old.spec.ts'] });
  assert.equal(existsSync(join(root, 'qa-baseline.json')), false);
});

test('baseline --write creates the baseline, and then qa-check all passes', (t) => {
  const root = withoutBaseline(t);
  const r = qaCheck(root, 'baseline', '--write');
  assert.equal(r.code, 0, r.output);
  assert.match(r.stdout, /wrote qa-baseline\.json: 1 unmapped path, 1 unlinked spec file\./);
  assert.equal(readFileSync(join(root, 'qa-baseline.json'), 'utf8'), '{\n  "unmapped": [\n    "src/search/index.ts"\n  ],\n  "unlinkedSpecs": [\n    "e2e/smoke/old.spec.ts"\n  ]\n}\n');
  git(root, 'add', '-A');
  const all = qaCheck(root, 'all');
  assert.equal(all.code, 0, all.output);
});

test('baseline --write never replaces a baseline: it only shrinks', (t) => {
  const root = fixture(t, 'pass-baseline');
  const before = readFileSync(join(root, 'qa-baseline.json'), 'utf8');
  const r = qaCheck(root, 'baseline', '--write');
  assert.equal(r.code, 1);
  assert.match(r.stderr, /qa-baseline\.json already exists\. The baseline only shrinks \(K3\)/);
  assert.equal(readFileSync(join(root, 'qa-baseline.json'), 'utf8'), before);
});

test('baseline with the automation module off lists no spec files', (t) => {
  const root = withoutBaseline(t);
  const m = JSON.parse(readFileSync(join(root, 'qa-kit.json'), 'utf8'));
  m.modules.automation = { enabled: false, skippedReason: 'no browser tests' };
  writeFileSync(join(root, 'qa-kit.json'), JSON.stringify(m));
  const r = qaCheck(root, 'baseline');
  assert.deepEqual(JSON.parse(r.stdout), { unmapped: ['src/search/index.ts'], unlinkedSpecs: [] });
});

test('baseline without a code map says how to create one', (t) => {
  const root = withoutBaseline(t);
  git(root, 'rm', '-q', '-f', 'scripts/source-doc-map.json');
  const r = qaCheck(root, 'baseline');
  assert.equal(r.code, 1);
  assert.match(r.stderr, /The code map does not exist/);
});

test('coverage counts the baseline', (t) => {
  const r = qaCheck(fixture(t, 'pass-baseline'), 'coverage');
  assert.equal(r.code, 0, r.output);
  assert.match(r.stdout, /Baseline: 2 paths\./);
});

// ── Settings that switch checks on ───────────────────────────────────────────

test('without their settings, R6, C9 and C10 check nothing', (t) => {
  const root = fixture(t, 'fail-C10');
  cpSync(join(FIXTURES, 'fail-C9', 'docs'), join(root, 'docs'), { recursive: true });
  writeFileSync(join(root, 'docs/features/refunds.md'), readFileSync(join(FIXTURES, 'fail-R6/docs/features/refunds.md'), 'utf8'));
  cpSync(join(FIXTURES, 'pass', 'qa-kit.json'), join(root, 'qa-kit.json'));
  git(root, 'add', '-A');
  const r = qaCheck(root, 'all');
  assert.equal(r.code, 0, r.output);
});

test('C9 and C10 skip retired cases', (t) => {
  const root = fixture(t, 'pass');
  const manifest = JSON.parse(readFileSync(join(root, 'qa-kit.json'), 'utf8'));
  manifest.settings.tagRules = [{ tag: 'old', priority: 'P0' }];
  manifest.settings.allowed = { roles: ['visitor'], environments: ['staging'] };
  writeFileSync(join(root, 'qa-kit.json'), JSON.stringify(manifest));
  const cases = readFileSync(join(root, 'docs/features/refunds.cases.yaml'), 'utf8');
  writeFileSync(join(root, 'docs/features/refunds.cases.yaml'), cases.replace('    status: retired\n', '    status: retired\n    tags: [old]\n    roles: [operator]\n    environment: production\n').replace('priority: P0\n    type: automated\n    status', 'priority: P2\n    type: automated\n    status'));
  git(root, 'add', '-A');
  const r = qaCheck(root, 'cases');
  assert.equal(r.code, 0, r.output);
});

test('a tag rule with a bad priority is a usage error', (t) => {
  const root = fixture(t, 'pass');
  const manifest = JSON.parse(readFileSync(join(root, 'qa-kit.json'), 'utf8'));
  manifest.settings.tagRules = [{ tag: 'money', priority: 'P9' }];
  writeFileSync(join(root, 'qa-kit.json'), JSON.stringify(manifest));
  const r = qaCheck(root, 'cases');
  assert.equal(r.code, 1);
  assert.match(r.stderr, /settings\.tagRules entry 1 in qa-kit\.json is not valid/);
});

test('an automation reader that is not built is a usage error', (t) => {
  const root = fixture(t, 'pass');
  const manifest = JSON.parse(readFileSync(join(root, 'qa-kit.json'), 'utf8'));
  manifest.modules.automation.reader = 'junit';
  writeFileSync(join(root, 'qa-kit.json'), JSON.stringify(manifest));
  const r = qaCheck(root, 'all');
  assert.equal(r.code, 1);
  assert.match(r.stderr, /reader is "junit", and no reader of that name is built yet\. Use one of: playwright/);
});

// ── all ──────────────────────────────────────────────────────────────────────

test('all runs records, cases, map and links together', (t) => {
  const root = fixture(t, 'fail-M3');
  cpSync(join(FIXTURES, 'fail-R2'), root, { recursive: true });
  cpSync(join(FIXTURES, 'fail-L1'), root, { recursive: true });
  writeFileSync(join(root, 'docs/features/sign-in.cases.yaml'), readFileSync(join(root, 'docs/features/sign-in.cases.yaml'), 'utf8').replace('feature: sign-in', 'feature: signin'));
  git(root, 'add', '-A');
  const r = qaCheck(root, 'all');
  assert.equal(r.code, 1);
  assert.deepEqual([...new Set(r.problems.map((p) => p.id))].sort(), ['C1', 'L1', 'M3', 'R2']);
  assert.match(r.stderr, /qa-check all: 4 problems\./);
});

test('links is skipped when the automation module is off', (t) => {
  const r = qaCheck(fixture(t, 'pass-L-automation-off'), 'links');
  assert.equal(r.code, 0, r.output);
  assert.match(r.stdout, /the automation module is off; nothing to check/);
});

// ── coverage ─────────────────────────────────────────────────────────────────

test('coverage prints the table, marks drafts, and skips retired cases', (t) => {
  const r = qaCheck(fixture(t, 'pass'), 'coverage');
  assert.equal(r.code, 0);
  assert.equal(
    r.stdout.trim(),
    [
      '| Feature | Cases | Manual | API | Automated: unit/API | Automated: browser | P0 cases not automated |',
      '|---|---:|---:|---:|---:|---:|---|',
      '| refunds (draft) | 1 | 0 | 1 | 0 | 0 | — |',
      '| sign-in | 5 | 1 | 1 | 1 | 2 | SIGN-03, SIGN-04 |',
      '| **Total** | 6 | 1 | 2 | 1 | 2 | 2 |',
      '',
      'Draft records: 1. Baseline: 0 paths.',
    ].join('\n'),
  );
});

// Some Windows editors save UTF-8 with a byte order mark. JSON.parse rejects it.
test('files saved with a byte order mark still pass', (t) => {
  const root = fixture(t, 'pass');
  const bom = String.fromCharCode(0xfeff);
  for (const rel of ['qa-kit.json', 'scripts/source-doc-map.json', 'docs/features/sign-in.md', 'docs/features/sign-in.cases.yaml']) {
    writeFileSync(join(root, rel), bom + readFileSync(join(root, rel), 'utf8'));
  }
  const r = qaCheck(root, 'all');
  assert.equal(r.code, 0, r.output);
});

test('coverage never fails, even on a broken case file', (t) => {
  const r = qaCheck(fixture(t, 'fail-C7-yaml'), 'coverage');
  assert.equal(r.code, 0, r.output);
  assert.match(r.stdout, /\| sign-in \| 0 \|/);
});

// ── Usage ────────────────────────────────────────────────────────────────────

test('without qa-kit.json, it points to /qa-init', (t) => {
  const root = fixture(t, 'pass');
  unlinkSync(join(root, 'qa-kit.json'));
  const r = qaCheck(root, 'records');
  assert.equal(r.code, 1);
  assert.match(r.stderr, /qa-kit\.json not found .* Run \/qa-init/);
});

test('an unknown command prints the usage', (t) => {
  const r = qaCheck(fixture(t, 'pass'), 'nope');
  assert.equal(r.code, 1);
  assert.match(r.stderr, /Unknown command "nope"\. Usage:/);
});

test('without a code map, map says how to create one', (t) => {
  const root = fixture(t, 'pass');
  unlinkSync(join(root, 'scripts/source-doc-map.json'));
  const r = qaCheck(root, 'map');
  assert.equal(r.code, 1);
  assert.match(r.stderr, /M1 {2}scripts\/source-doc-map\.json: The code map does not exist/);
});

// ── The installed docs/features/README.md ────────────────────────────────────

test('the README template lists the default required sections, in order', () => {
  const readme = readFileSync(fileURLToPath(new URL('../skills/qa-init/templates/docs/features/README.md', import.meta.url)), 'utf8');
  const source = readFileSync(QA_CHECK, 'utf8');
  const block = /requiredSections: \[([\s\S]*?)\]/.exec(source)[1];
  const sections = [...block.matchAll(/'([^']*)'|"([^"]*)"/g)].map((m) => m[1] ?? m[2]);
  assert.equal(sections.length, 9);
  let at = readme.indexOf('Write these sections');
  for (const s of sections) {
    const next = readme.indexOf(`. ${s}\n`, at);
    assert.ok(next > at, `"${s}" is missing or out of order in the README template`);
    at = next;
  }
});

// ── select ───────────────────────────────────────────────────────────────────

function lines(text) {
  return text.trim() === '' ? [] : text.trim().split(/\r?\n/);
}

test('select with no filter lists every case that is not retired, in feature order', (t) => {
  const r = qaCheck(fixture(t, 'pass'), 'select');
  assert.equal(r.code, 0, r.output);
  assert.deepEqual(lines(r.stdout), ['REF-01', 'SIGN-01', 'SIGN-05', 'SIGN-02', 'SIGN-03', 'SIGN-04']);
});

test('select combines filters of different kinds with AND, and the values of one filter with OR', (t) => {
  const root = fixture(t, 'pass');
  assert.deepEqual(lines(qaCheck(root, 'select', '--priority', 'P0').stdout), ['SIGN-01', 'SIGN-03', 'SIGN-04']);
  assert.deepEqual(lines(qaCheck(root, 'select', '--priority', 'P0,P1', '--type', 'api').stdout), ['REF-01', 'SIGN-04']);
  assert.deepEqual(lines(qaCheck(root, 'select', '--type', 'manual', '--type', 'api').stdout), ['REF-01', 'SIGN-03', 'SIGN-04']);
  assert.deepEqual(lines(qaCheck(root, 'select', '--feature', 'sign-in', '--tag', 'smoke').stdout), ['SIGN-01']);
  assert.deepEqual(lines(qaCheck(root, 'select', '--role', 'visitor').stdout), ['SIGN-01']);
  assert.deepEqual(lines(qaCheck(root, 'select', '--tag', 'smoke', '--priority', 'P1').stdout), []);
});

test('select --format plan writes a test plan with empty Result and Notes columns', (t) => {
  const r = qaCheck(fixture(t, 'pass'), 'select', '--priority', 'P0', '--format', 'plan');
  assert.equal(r.code, 0, r.output);
  assert.equal(
    r.stdout.trim(),
    [
      '# Test plan',
      '',
      'Cases: 3. Filters: priority P0.',
      '',
      '## Sign-in (`sign-in`)',
      '',
      '| ID | Title | Priority | Type | Environment | Result | Notes |',
      '|---|---|---|---|---|---|---|',
      '| SIGN-01 | A visitor signs in and lands on their home page | P0 | automated | — |  |  |',
      '| SIGN-03 | A locked account cannot sign in | P0 | manual | — |  |  |',
      '| SIGN-04 | The sign-in endpoint refuses a missing password | P0 | api | — |  |  |',
    ].join('\n'),
  );
});

test('select --format plan with no match says so', (t) => {
  const r = qaCheck(fixture(t, 'pass'), 'select', '--tag', 'none-such', '--format', 'plan');
  assert.equal(r.code, 0, r.output);
  assert.match(r.stdout, /Cases: 0\. Filters: tag none-such\.\n\nNo case matches the filters\./);
});

test('select --format grep matches the selected automated cases by whole ID', (t) => {
  const r = qaCheck(fixture(t, 'pass'), 'select', '--format', 'grep');
  assert.equal(r.code, 0, r.output);
  const pattern = r.stdout.trim();
  assert.equal(pattern, String.raw`\b(?:SIGN-01|SIGN-05|SIGN-02)\b`);
  const re = new RegExp(pattern);
  assert.ok(re.test('sign-in SIGN-01, SIGN-05 The session survives a reload'));
  assert.ok(re.test('SIGN-02 A short password is refused'));
  assert.ok(!re.test('SIGN-010 Another case'), 'must not match a longer ID');
  assert.ok(!re.test('XSIGN-01 Another case'), 'must not match inside a longer word');
  assert.ok(!re.test('SIGN-03 A locked account cannot sign in'), 'manual cases are not in the pattern');
});

test('select --format grep with no automated case prints no pattern', (t) => {
  const r = qaCheck(fixture(t, 'pass'), 'select', '--type', 'manual', '--format', 'grep');
  assert.equal(r.code, 0, r.output);
  assert.equal(r.stdout, '');
  assert.match(r.stderr, /no automated case matches the filters/);
});

for (const [args, message] of [
  [['--priority', 'P5'], /--priority "P5" is not a priority/],
  [['--type', 'unit'], /--type "unit" is not a case type/],
  [['--format', 'csv'], /--format "csv" is not a format/],
  [['--feature', 'search'], /--feature "search" has no case file\. The features with case files: refunds, sign-in/],
  [['--colour', 'red'], /Unknown option "--colour" for select/],
  [['--priority'], /--priority needs a value/],
]) {
  test(`select ${args.join(' ')} is a usage error`, (t) => {
    const r = qaCheck(fixture(t, 'pass'), 'select', ...args);
    assert.equal(r.code, 1, r.output);
    assert.match(r.stderr, message);
  });
}

test('an option for another command is a usage error', (t) => {
  const r = qaCheck(fixture(t, 'pass'), 'records', '--priority', 'P0');
  assert.equal(r.code, 1);
  assert.match(r.stderr, /Unknown option "--priority" for records/);
});

// ── index ────────────────────────────────────────────────────────────────────

test('index writes the data index: every field present, sorted, versions kept as text', (t) => {
  const root = fixture(t, 'pass');
  const r = qaCheck(root, 'index');
  assert.equal(r.code, 0, r.output);
  assert.match(r.stdout, /qa-check index: wrote qa-index\.json/);
  const index = JSON.parse(readFileSync(join(root, 'qa-index.json'), 'utf8'));
  assert.equal(index.schemaVersion, 1);
  assert.equal(index.caseIdPattern, '^[A-Z]{2,5}-\\d{2,3}$');
  assert.deepEqual(index.features, [
    { id: 'refunds', title: 'Refunds', version: '1.0', status: 'draft', lastVerified: null, journeys: [] },
    { id: 'sign-in', title: 'Sign-in', version: '1.0', status: 'active', lastVerified: '2026-10-01', journeys: [] },
  ]);
  assert.deepEqual(
    index.cases.map((c) => c.id),
    ['REF-01', 'REF-02', 'SIGN-01', 'SIGN-02', 'SIGN-03', 'SIGN-04', 'SIGN-05'],
  );
  assert.deepEqual(index.cases.find((c) => c.id === 'SIGN-01'), {
    id: 'SIGN-01',
    title: 'A visitor signs in and lands on their home page',
    priority: 'P0',
    type: 'automated',
    environment: null,
    roles: ['visitor'],
    tags: ['smoke', 'happy-path'],
    status: 'active',
    featureId: 'sign-in',
    featureTitle: 'Sign-in',
  });
  assert.equal(index.cases.find((c) => c.id === 'REF-02').status, 'retired', 'a retired case stays in the index');
  for (const c of index.cases) {
    assert.deepEqual(Object.keys(c), ['id', 'title', 'priority', 'type', 'environment', 'roles', 'tags', 'status', 'featureId', 'featureTitle']);
  }
});

test('index lists journeys from the record', (t) => {
  const root = fixture(t, 'pass');
  const rel = 'docs/features/sign-in.md';
  writeFileSync(join(root, rel), readFileSync(join(root, rel), 'utf8').replace('owner: platform\n', 'owner: platform\njourneys: [checkout:1, sign-in:2]\n'));
  qaCheck(root, 'index');
  const index = JSON.parse(readFileSync(join(root, 'qa-index.json'), 'utf8'));
  assert.deepEqual(index.features.find((f) => f.id === 'sign-in').journeys, ['checkout:1', 'sign-in:2']);
});

test('index --check passes after index, and fails with I1 when a case changes', (t) => {
  const root = fixture(t, 'pass');
  assert.equal(qaCheck(root, 'index').code, 0);
  const again = qaCheck(root, 'index');
  assert.match(again.stdout, /qa-index\.json is current/);
  assert.equal(qaCheck(root, 'index', '--check').code, 0);
  const rel = 'docs/features/sign-in.cases.yaml';
  writeFileSync(join(root, rel), readFileSync(join(root, rel), 'utf8').replace('A locked account cannot sign in', 'A locked account is refused'));
  const r = qaCheck(root, 'index', '--check');
  assert.equal(r.code, 1);
  assert.deepEqual(r.problems.map((p) => p.id), ['I1']);
});

test('index --check fails with I1 when the file is missing', (t) => {
  const r = qaCheck(fixture(t, 'pass'), 'index', '--check');
  assert.equal(r.code, 1);
  assert.match(r.stderr, /I1 {2}qa-index\.json: The data index does not exist/);
});

test('index refuses to write from records or cases that fail their checks', (t) => {
  const root = fixture(t, 'fail-R2');
  const r = qaCheck(root, 'index');
  assert.equal(r.code, 1);
  assert.deepEqual(r.problems.map((p) => p.id), ['R2']);
  assert.match(r.stderr, /the index was not written/);
  assert.ok(!existsSync(join(root, 'qa-index.json')));
});

test('all runs index --check only when the index module is on', (t) => {
  const on = qaCheck(fixture(t, 'fail-I1'), 'all');
  assert.equal(on.code, 1);
  assert.deepEqual(on.problems.map((p) => p.id), ['I1']);
  const off = qaCheck(fixture(t, 'pass'), 'all');
  assert.equal(off.code, 0, off.output);
});
