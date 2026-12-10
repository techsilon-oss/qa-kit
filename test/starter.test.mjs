// The Playwright starter (spec §8.4): Cleanup, the environment guard, the
// account helpers, and the example feature.
//
// The TypeScript templates are imported directly: Node 22.18 and later strip
// the types. `npm run typecheck:templates` checks the types themselves against
// the installed Playwright version.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { git, removeTemp, runNode } from './helpers.mjs';

const TEMPLATES = fileURLToPath(new URL('../skills/qa-init/templates/', import.meta.url));
const PASS = fileURLToPath(new URL('./fixtures/pass/', import.meta.url));
const { Cleanup, assertCleanupAllowed, cleanupTarget, deleteTestData, isAllowedHost, ALLOWED_CLEANUP_HOSTS } = await import(
  new URL('../skills/qa-init/templates/e2e/support/cleanup.ts', import.meta.url)
);
const accounts = await import(new URL('../skills/qa-init/templates/e2e/support/accounts.ts', import.meta.url));

const allow = () => {};

// ── Cleanup ──────────────────────────────────────────────────────────────────

test('Cleanup runs its steps newest first', async () => {
  const order = [];
  const c = new Cleanup(allow);
  c.add(async () => order.push('the order'));
  c.add(async () => order.push('its payment'));
  c.add(async () => order.push('its receipt'));
  assert.equal(c.size, 3);
  await c.run();
  assert.deepEqual(order, ['its receipt', 'its payment', 'the order']);
});

test('Cleanup runs every step even when one fails, then reports what was left behind', async () => {
  const ran = [];
  const c = new Cleanup(allow);
  c.add(async () => ran.push(1), 'the order');
  c.add(async () => {
    throw new Error('permission denied');
  }, 'the payment');
  c.add(async () => ran.push(3));
  c.add(async () => {
    throw 'a string';
  });
  await assert.rejects(c.run(), (err) => {
    assert.equal(err.message, 'Cleanup left test data behind:\n  step 4: a string\n  the payment: permission denied');
    return true;
  });
  assert.deepEqual(ran, [3, 1]);
});

test('Cleanup empties itself, so a second run does nothing', async () => {
  let runs = 0;
  const c = new Cleanup(allow);
  c.add(async () => runs++);
  await c.run();
  await c.run();
  assert.equal(runs, 1);
  assert.equal(c.size, 0);
});

test('Cleanup checks the environment before any step, and runs none when it is refused', async () => {
  let ran = false;
  const c = new Cleanup(() => {
    throw new Error('Cleanup refused to run against https://app.example.com');
  });
  c.add(async () => {
    ran = true;
  });
  await assert.rejects(c.run(), /Cleanup refused to run/);
  assert.equal(ran, false);
});

test('Cleanup with no steps does not check the environment', async () => {
  const c = new Cleanup(() => {
    throw new Error('should not be called');
  });
  await c.run();
});

// ── The environment guard ────────────────────────────────────────────────────

test('isAllowedHost: only an exact host from the list', () => {
  const allowed = ['localhost', 'test.example.com'];
  for (const url of ['http://localhost:3000/x', 'https://test.example.com', 'https://TEST.example.com/a']) {
    assert.equal(isAllowedHost(url, allowed), true, url);
  }
  for (const url of ['https://localhost.attacker.com', 'https://my-localhost', 'https://example.com', 'https://test.example.com.evil.net', 'not a url', '', undefined]) {
    assert.equal(isAllowedHost(url, allowed), false, String(url));
  }
});

test('cleanupTarget: E2E_CLEANUP_URL, then E2E_BASE_URL, then the dev server', () => {
  assert.equal(cleanupTarget({ E2E_CLEANUP_URL: 'http://db.test', E2E_BASE_URL: 'http://app.test' }), 'http://db.test');
  assert.equal(cleanupTarget({ E2E_BASE_URL: 'http://app.test' }), 'http://app.test');
  assert.equal(cleanupTarget({}), 'http://localhost:3000');
});

test('assertCleanupAllowed refuses a host that is not allowed, and names the setting', () => {
  const saved = { cleanup: process.env.E2E_CLEANUP_URL, base: process.env.E2E_BASE_URL };
  try {
    delete process.env.E2E_BASE_URL;
    process.env.E2E_CLEANUP_URL = 'https://app.example.com';
    assert.throws(assertCleanupAllowed, /Cleanup refused to run against https:\/\/app\.example\.com: its host is not in ALLOWED_CLEANUP_HOSTS \(localhost, 127\.0\.0\.1\)/);
    process.env.E2E_CLEANUP_URL = 'http://127.0.0.1:8080';
    assert.doesNotThrow(assertCleanupAllowed);
  } finally {
    for (const [k, v] of [['E2E_CLEANUP_URL', saved.cleanup], ['E2E_BASE_URL', saved.base]]) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
  assert.deepEqual([...ALLOWED_CLEANUP_HOSTS], ['localhost', '127.0.0.1']);
});

test('deleteTestData says it is not written yet, and does nothing for no IDs', async () => {
  await deleteTestData('orders', []);
  await assert.rejects(deleteTestData('orders', ['o-1', 'o-2']), /deleteTestData\(\) is not written yet, so the orders o-1, o-2 stayed/);
});

// ── Accounts ─────────────────────────────────────────────────────────────────

test('pathIs matches the path only, before any query or fragment', () => {
  const admin = accounts.pathIs('/admin');
  for (const url of ['https://app.test/admin', 'https://app.test/admin?tab=users', 'https://app.test/admin#top', 'https://app.test/team/admin']) {
    assert.match(url, admin);
  }
  for (const url of ['https://app.test/sign-in?next=/admin', 'https://app.test/sign-in#/admin', 'https://app.test/admin/users', 'https://app.test/administrator']) {
    assert.doesNotMatch(url, admin);
  }
  assert.doesNotMatch('https://app.test/axb', accounts.pathIs('/a.b'), 'a dot in the path is literal');
});

test('account() finds a role, and names the file for a role it does not have', () => {
  assert.equal(accounts.account('admin').email, 'e2e-admin@example.com');
  assert.throws(() => accounts.account('owner'), /No test account has the role "owner"\. Add it to E2E_ACCOUNTS in e2e\/support\/accounts\.ts/);
});

test('the template accounts use example.com addresses and distinct roles', () => {
  const roles = accounts.E2E_ACCOUNTS.map((a) => a.role);
  assert.equal(new Set(roles).size, roles.length);
  for (const a of accounts.E2E_ACCOUNTS) assert.match(a.email, /@example\.com$/);
  assert.equal(accounts.authFile('member'), join('e2e', '.auth', 'member.json'));
});

// ── The template files and the example feature ───────────────────────────────

const STARTER = [
  'playwright.config.ts',
  'e2e/support/accounts.ts',
  'e2e/auth.setup.ts',
  'e2e/support/test.ts',
  'e2e/support/cleanup.ts',
  'e2e/smoke/example.spec.ts',
  'e2e/.auth/.gitignore',
  'docs/features/example.md',
  'docs/features/example.cases.yaml',
];

test('every starter file of spec §8.4 exists', () => {
  for (const f of STARTER) assert.ok(existsSync(join(TEMPLATES, f)), f);
});

test('the example feature passes qa-check all, links included, and the doctor reports it', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'qa-kit-starter-'));
  t.after(() => removeTemp(root));
  cpSync(PASS, root, { recursive: true });
  for (const f of STARTER) cpSync(join(TEMPLATES, f), join(root, f));
  writeFileSync(join(root, 'qa-kit.json'), JSON.stringify({
    modules: { core: { enabled: true }, automation: { enabled: true, reader: 'playwright', specGlob: 'e2e/**/*.spec.ts', unlinkedDirs: ['e2e/visual/'] } },
    settings: { mustMap: ['src/**'] },
  }));
  git(root, 'init', '-q');
  git(root, 'add', '-A');
  const r = runNode(join(TEMPLATES, 'scripts', 'qa-check.mjs'), ['all', '--root', root], { cwd: root });
  assert.equal(r.code, 0, r.output);

  const coverage = runNode(join(TEMPLATES, 'scripts', 'qa-check.mjs'), ['coverage', '--root', root], { cwd: root });
  assert.match(coverage.stdout, /^\| example \(draft\) \| 1 \| 0 \| 0 \| 0 \| 1 \|/m);

  const doctor = runNode(join(TEMPLATES, 'scripts', 'qa-doctor.mjs'), ['--root', root], { cwd: root });
  assert.match(doctor.stdout, /The example feature is still present: docs\/features\/example\.md, docs\/features\/example\.cases\.yaml, e2e\/smoke\/example\.spec\.ts\./);
});
