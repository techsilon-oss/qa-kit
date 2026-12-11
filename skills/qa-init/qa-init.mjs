#!/usr/bin/env node
// qa-init — installs QA Kit into a repo. Run by the /qa-init skill; it also runs
// in a plain terminal. Not vendored: it runs from the plugin.
//
// Usage:
//   node qa-init.mjs plan  [options]   what it would do; writes nothing
//   node qa-init.mjs apply [options]   do it
//
// Options:
//   --root <dir>                 the repo root (default: the current directory)
//   --automation on|off          the automation module (default: on)
//   --automation-reason <text>   why it is off; needed with --automation off
//   --spec-glob <glob>           the browser test files (default: e2e/**/*.spec.ts)
//   --example yes|no             install the example feature (default: yes; only with automation on)
//   --must-map <glob,glob>       code that must map to a record (default: none)
//   --target-branch <name>       the branch pull requests target, for the CI workflow (default: main)
//   --govkit yes|no              add the qa-kit entry to govkit.json when it exists (default: yes)
//
// Rules (spec §13): creates missing files, merges package.json scripts, never
// overwrites. Safe to run again. Never commits, installs packages or changes git
// config. Writes the baseline (qa-check baseline --write) only when it is absent.
//
// Dependencies: Node 22+ built-ins and git.

import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const TEMPLATES = join(HERE, 'templates');
const PLUGIN_VERSION = JSON.parse(readFileSync(join(HERE, '..', '..', '.claude-plugin', 'plugin.json'), 'utf8')).version;

class UsageError extends Error {}

// The line the commit-msg hook runs. Without "exec", so a line added later still runs.
const HOOK_LINE = 'node scripts/qa-check.mjs commit-msg "$1" || exit 1';
const RUNS_COMMIT_MSG = /qa-check(?:\.mjs)?["']?\s+commit-msg\b|\bqa:commit-msg\b/;
const HUSKY_INTERNAL = /(^|\/)\.husky\/_\/?$/;
const OTHER_CI = ['azure-pipelines.yml', 'azure-pipelines.yaml', '.gitlab-ci.yml'];

const STARTER = ['e2e/auth.setup.ts', 'e2e/support/accounts.ts', 'e2e/support/cleanup.ts', 'e2e/support/test.ts', 'e2e/.auth/.gitignore'];
const EXAMPLE = ['docs/features/example.md', 'docs/features/example.cases.yaml', 'e2e/smoke/example.spec.ts'];
const GITIGNORE_LINES = ['test-results/', 'playwright-report/'];

function parseArgs(argv) {
  const opts = {
    command: null, root: process.cwd(), automation: 'on', automationReason: null, specGlob: 'e2e/**/*.spec.ts',
    example: 'yes', mustMap: [], targetBranch: 'main', govkit: 'yes',
  };
  const names = {
    '--root': 'root', '--automation': 'automation', '--automation-reason': 'automationReason', '--spec-glob': 'specGlob',
    '--example': 'example', '--must-map': 'mustMap', '--target-branch': 'targetBranch', '--govkit': 'govkit',
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (names[a]) {
      const v = argv[++i];
      if (v === undefined || v.startsWith('--')) throw new UsageError(`${a} needs a value.`);
      opts[names[a]] = v;
    } else if (a.startsWith('--')) {
      throw new UsageError(`Unknown option "${a}".`);
    } else if (!opts.command) {
      opts.command = a;
    } else {
      throw new UsageError(`Unexpected argument "${a}".`);
    }
  }
  if (!['plan', 'apply'].includes(opts.command)) throw new UsageError('Usage: node qa-init.mjs <plan|apply> [options]');
  for (const [key, allowed] of [['automation', ['on', 'off']], ['example', ['yes', 'no']], ['govkit', ['yes', 'no']]]) {
    if (!allowed.includes(opts[key])) throw new UsageError(`--${key} is ${allowed.join(' or ')}, not "${opts[key]}".`);
  }
  if (opts.automation === 'off' && !opts.automationReason?.trim()) {
    throw new UsageError('--automation off needs --automation-reason: a module that is off records why (spec §5.4).');
  }
  if (typeof opts.mustMap === 'string') opts.mustMap = opts.mustMap.split(',').map((s) => s.trim()).filter(Boolean);
  opts.root = resolve(opts.root);
  return opts;
}

function git(root, args) {
  try {
    return execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
}

const readText = (path) => readFileSync(path, 'utf8').replace(/^﻿/, '');
const template = (rel) => readText(join(TEMPLATES, rel));

// The plan: a list of actions. Each has a path, a result (created, merged,
// skipped) and a note; `write` does the work in apply mode.
class Plan {
  constructor(root) {
    this.root = root;
    this.actions = [];
    this.nextSteps = [];
  }
  has(rel) {
    return existsSync(join(this.root, rel));
  }
  add(path, result, note, write = null) {
    this.actions.push({ path, result, note, write });
  }
  // Create a file when it is absent; otherwise skip it.
  create(rel, text, { note = '', mode = null, skipNote = 'already exists; left as it is' } = {}) {
    if (this.has(rel)) {
      this.add(rel, 'skipped', skipNote);
      return;
    }
    this.add(rel, 'created', note, () => {
      const path = join(this.root, rel);
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, text);
      if (mode) chmodSync(path, mode);
    });
  }
}

// A vendored script: create it; an existing copy that differs is reported, never replaced.
function vendored(plan, rel) {
  const text = template(rel);
  if (plan.has(rel) && readText(join(plan.root, rel)) !== text) {
    plan.add(rel, 'skipped', `differs from QA Kit ${PLUGIN_VERSION}; left as it is`);
    plan.nextSteps.push(`${rel} differs from the copy in QA Kit ${PLUGIN_VERSION}. If it is an older copy, replace it with the plugin's copy; fix bugs in techsilon-oss/qa-kit, never in a copy.`);
    return;
  }
  plan.create(rel, text, { skipNote: 'already current' });
}

function manifest(opts, hasNpm) {
  const m = JSON.parse(template('qa-kit.json'));
  m.qaKitVersion = PLUGIN_VERSION;
  if (opts.automation === 'off') {
    m.modules.automation = { enabled: false, skippedReason: opts.automationReason.trim() };
  } else {
    m.modules.automation.specGlob = opts.specGlob;
  }
  m.settings.mustMap = opts.mustMap;
  if (!hasNpm) {
    m.sdlc.beforePr = 'node scripts/qa-check.mjs all';
    m.sdlc.sessionClose = 'node scripts/qa-check.mjs coverage';
  }
  return `${JSON.stringify(m, null, 2)}\n`;
}

// Where the commit-msg hook goes: core.hooksPath (husky's own folder means
// .husky/), or else .githooks/, which git uses only after
// "git config core.hooksPath .githooks".
function hookTarget(root) {
  const hooksPath = git(root, ['config', 'core.hooksPath']).replace(/\\/g, '/');
  if (hooksPath && HUSKY_INTERNAL.test(hooksPath)) return { rel: '.husky/commit-msg', active: true };
  if (hooksPath) {
    const dir = relative(root, resolve(root, hooksPath)).replace(/\\/g, '/');
    if (!dir.startsWith('..')) return { rel: `${dir}/commit-msg`, active: true };
  }
  return { rel: '.githooks/commit-msg', active: false };
}

function hook(plan) {
  const { rel, active } = hookTarget(plan.root);
  if (!active) {
    plan.nextSteps.push('Turn the commit-msg hook on: git config core.hooksPath .githooks. First check that .git/hooks has no hooks you still need: git then stops reading that folder. Each clone needs this once; a setup script or the README can say so.');
  }
  hookLineEndings(plan, rel);
  if (!plan.has(rel)) {
    plan.create(rel, `#!/bin/sh\n# QA Kit: records and tests change with the code (K1–K4).\n${HOOK_LINE}\n`, { mode: 0o755, note: 'runs qa-check commit-msg' });
    plan.nextSteps.push(`When you stage ${rel}, mark it executable for other machines: git update-index --chmod=+x ${rel}`);
    return;
  }
  const text = readText(join(plan.root, rel));
  if (RUNS_COMMIT_MSG.test(text)) {
    plan.add(rel, 'skipped', 'already runs qa-check commit-msg');
  } else if (/^\s*exec\s/m.test(text)) {
    plan.add(rel, 'skipped', 'it ends in "exec", so a line added after it would never run');
    plan.nextSteps.push(`Add this line to ${rel}, before its "exec" line: ${HOOK_LINE}`);
  } else {
    plan.add(rel, 'merged', 'added the qa-check commit-msg line', () => {
      const path = join(plan.root, rel);
      writeFileSync(path, `${text.replace(/\n?$/, '\n')}\n# QA Kit: records and tests change with the code (K1–K4).\n${HOOK_LINE}\n`);
    });
  }
}

// A hook checked out with CRLF names the interpreter "/bin/sh\r", which does not
// exist, and git skips it. Keep the hook LF on every machine.
function hookLineEndings(plan, hookRel) {
  const rel = '.gitattributes';
  const line = `${hookRel} text eol=lf`;
  const text = plan.has(rel) ? readText(join(plan.root, rel)) : '';
  const lines = new Set(text.split(/\r?\n/).map((l) => l.trim().replace(/\s+/g, ' ')));
  if (lines.has(line) || lines.has('* text=auto eol=lf') || lines.has('* text eol=lf')) {
    plan.add(rel, 'skipped', 'the hook already keeps LF line endings');
    return;
  }
  plan.add(rel, plan.has(rel) ? 'merged' : 'created', `${hookRel} keeps LF line endings`, () => {
    const head = text === '' || text.endsWith('\n') ? text : `${text}\n`;
    writeFileSync(join(plan.root, rel), `${head}${text ? '\n' : ''}# A hook with CRLF line endings does not run (QA Kit).\n${line}\n`);
  });
}

function ci(plan, opts) {
  const rel = '.github/workflows/qa-kit.yml';
  const others = OTHER_CI.filter((f) => plan.has(f));
  if (others.length > 0 && !plan.has('.github/workflows')) {
    plan.add(rel, 'skipped', `this repo's CI is ${others.join(', ')}`);
    plan.nextSteps.push(`Add two steps to ${others.join(', ')}: "node scripts/qa-check.mjs all", and "node scripts/qa-check.mjs commit-range <base> <head>" over the pushed or proposed commits (spec §7.1; ${rel} in the plugin shows how to pick the range). Check out the full history.`);
    return;
  }
  const text = template(rel).replace(/QA_TARGET_BRANCH: main/, `QA_TARGET_BRANCH: ${opts.targetBranch}`);
  plan.create(rel, text, { note: `range target: ${opts.targetBranch}` });
}

// Merge keys into package.json "scripts"; existing keys are kept. The file's own indent is kept.
function packageScripts(plan, opts) {
  if (!plan.has('package.json')) {
    plan.add('package.json', 'skipped', 'no package.json; the hook and CI call the scripts directly');
    return;
  }
  const text = readText(join(plan.root, 'package.json'));
  let pkg;
  try {
    pkg = JSON.parse(text);
  } catch (err) {
    throw new UsageError(`package.json is not valid JSON (${err.message}). Fix it, then run again.`);
  }
  const wanted = {
    'qa:check': 'node scripts/qa-check.mjs all',
    'qa:coverage': 'node scripts/qa-check.mjs coverage',
    'qa:doctor': 'node scripts/qa-doctor.mjs',
  };
  if (opts.automation === 'on') {
    Object.assign(wanted, {
      'test:e2e': 'playwright test',
      'test:e2e:smoke': 'playwright test --grep @smoke',
      'test:e2e:nightly': 'playwright test --grep-invert @extended',
    });
    const deps = { ...pkg.dependencies, ...pkg.devDependencies };
    if (!('@playwright/test' in deps)) {
      plan.nextSteps.push('Install Playwright: npm install --save-dev @playwright/test, then npx playwright install.');
    }
  }
  const scripts = pkg.scripts ?? {};
  const added = Object.keys(wanted).filter((k) => !(k in scripts));
  const kept = Object.keys(wanted).filter((k) => k in scripts && scripts[k] !== wanted[k]);
  if (added.length === 0) {
    plan.add('package.json', 'skipped', kept.length ? `kept your own ${kept.join(', ')}` : 'scripts already present');
    return;
  }
  const note = `added ${added.join(', ')}${kept.length ? `; kept your own ${kept.join(', ')}` : ''}`;
  plan.add('package.json', 'merged', note, () => {
    const indent = /^[ \t]+(?=")/m.exec(text)?.[0] ?? '  ';
    pkg.scripts = { ...scripts };
    for (const k of added) pkg.scripts[k] = wanted[k];
    writeFileSync(join(plan.root, 'package.json'), `${JSON.stringify(pkg, null, indent)}\n`);
  });
}

function gitignore(plan) {
  const rel = '.gitignore';
  const text = plan.has(rel) ? readText(join(plan.root, rel)) : '';
  const present = new Set(text.split(/\r?\n/).map((l) => l.trim()));
  const missing = GITIGNORE_LINES.filter((l) => !present.has(l) && !present.has(`/${l}`));
  if (missing.length === 0) {
    plan.add(rel, 'skipped', 'Playwright output already ignored');
    return;
  }
  plan.add(rel, plan.has(rel) ? 'merged' : 'created', `added ${missing.join(', ')}`, () => {
    const head = text === '' || text.endsWith('\n') ? text : `${text}\n`;
    writeFileSync(join(plan.root, rel), `${head}${text ? '\n' : ''}# Playwright output (QA Kit)\n${missing.join('\n')}\n`);
  });
}

function govkit(plan, opts) {
  const rel = 'govkit.json';
  if (!plan.has(rel)) return;
  let g;
  try {
    g = JSON.parse(readText(join(plan.root, rel)));
  } catch {
    plan.add(rel, 'skipped', 'not valid JSON; left as it is');
    return;
  }
  if (g?.guardrails?.['qa-kit']) {
    plan.add(rel, 'skipped', 'already has the qa-kit guardrail');
    return;
  }
  if (opts.govkit === 'no') {
    plan.add(rel, 'skipped', 'you chose not to add the qa-kit guardrail');
    return;
  }
  const hasNpm = plan.has('package.json');
  plan.add(rel, 'merged', 'added the qa-kit guardrail (spec §14.2)', () => {
    g.guardrails = g.guardrails ?? {};
    g.guardrails['qa-kit'] = {
      enabled: true,
      description: 'Feature records, test cases and their traceability checks',
      expects: ['qa-kit.json', 'scripts/qa-check.mjs', 'scripts/qa-doctor.mjs'],
      ...(hasNpm ? { expectsScripts: ['qa:check', 'qa:doctor'] } : {}),
      vendoredFrom: 'techsilon-oss/qa-kit',
      vendoredVersion: PLUGIN_VERSION,
    };
    const text = readText(join(plan.root, rel));
    const indent = /^[ \t]+(?=")/m.exec(text)?.[0] ?? '  ';
    writeFileSync(join(plan.root, rel), `${JSON.stringify(g, null, indent)}\n`);
  });
}

// The baseline is written last, from the tracked files, by this plugin's
// qa-check (a repo's own copy may be older).
function baselineAction(plan) {
  const rel = 'qa-baseline.json';
  if (plan.has(rel)) {
    plan.add(rel, 'skipped', 'already exists; it only shrinks (K3)');
    return;
  }
  const action = { path: rel, result: 'created', note: 'existing unmapped code and unlinked spec files (qa-check baseline --write)' };
  action.write = () => {
    try {
      execFileSync(process.execPath, [join(TEMPLATES, 'scripts', 'qa-check.mjs'), 'baseline', '--write', '--root', plan.root], { stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8' });
    } catch (err) {
      action.result = 'skipped';
      action.note = 'qa-check baseline failed; see the next steps';
      const why = String(err.stderr ?? err.message).trim().replace(/^qa-check: /, '');
      plan.nextSteps.push(`Write the baseline after fixing this: ${why} Then run: node scripts/qa-check.mjs baseline --write`);
    }
  };
  plan.actions.push(action);
}

function buildPlan(opts) {
  const { root } = opts;
  if (git(root, ['rev-parse', '--is-inside-work-tree']) !== 'true') {
    throw new UsageError(`${root} is not inside a git repo. QA Kit's checks read git; run git init first.`);
  }
  if (git(root, ['rev-parse', '--show-prefix']) !== '') {
    const top = git(root, ['rev-parse', '--show-toplevel']);
    throw new UsageError(`Run it from the repo root (${top}), or pass --root ${top}.`);
  }

  const plan = new Plan(root);
  const hasNpm = plan.has('package.json');
  const automation = opts.automation === 'on';

  vendored(plan, 'scripts/qa-check.mjs');
  vendored(plan, 'scripts/qa-doctor.mjs');
  plan.create('qa-kit.json', manifest(opts, hasNpm), { note: automation ? `automation on (${opts.specGlob})` : 'automation off' });
  plan.create('docs/features/README.md', template('docs/features/README.md'), { note: 'how to write records and cases' });
  plan.create('scripts/source-doc-map.json', `${JSON.stringify({ mappings: [] }, null, 2)}\n`, { note: 'the code map, empty', skipNote: 'already exists; QA Kit reads its feature entries' });
  hook(plan);
  ci(plan, opts);

  if (automation) {
    const configs = readdirSync(root).filter((f) => /^playwright\.config\.(ts|js|mjs|cjs|mts|cts)$/.test(f));
    if (configs.length > 0) plan.add('playwright.config.ts', 'skipped', `${configs[0]} already exists`);
    else plan.create('playwright.config.ts', template('playwright.config.ts'), { note: 'Playwright settings' });
    for (const rel of STARTER) plan.create(rel, template(rel), { note: rel.endsWith('accounts.ts') || rel.endsWith('cleanup.ts') ? 'project file: edit the part on top' : 'kit code' });
    if (opts.example === 'yes') {
      for (const rel of EXAMPLE) plan.create(rel, template(rel), { note: 'example feature: remove it after your first real feature' });
    }
    gitignore(plan);
  }
  packageScripts(plan, opts);
  govkit(plan, opts);
  baselineAction(plan);

  if (opts.mustMap.length === 0) {
    plan.nextSteps.push('mustMap is empty, so M3 checks no code. Set settings.mustMap in qa-kit.json to the code that must map to a record, for example ["src/**"]; this run cannot fill the baseline for code it does not check.');
  }
  return plan;
}

function printPlan(plan, applied) {
  const rows = plan.actions.map((a) => [a.result, a.path, a.note]);
  const width = Math.max(...rows.map((r) => r[1].length), 4);
  console.log(applied ? 'qa-init: done.' : 'qa-init: the plan. Nothing is written yet.');
  console.log('');
  for (const [result, path, note] of rows) console.log(`  ${result.padEnd(8)} ${path.padEnd(width)}  ${note}`);
  const counts = ['created', 'merged', 'skipped'].map((r) => `${plan.actions.filter((a) => a.result === r).length} ${r}`);
  console.log('');
  console.log(`  ${counts.join(', ')}.`);
  if (plan.nextSteps.length > 0) {
    console.log('');
    console.log('Next steps:');
    for (const s of plan.nextSteps) console.log(`  - ${s}`);
  }
}

function main(argv) {
  const opts = parseArgs(argv);
  const plan = buildPlan(opts);
  if (opts.command === 'apply') {
    for (const a of plan.actions) a.write?.();
  }
  printPlan(plan, opts.command === 'apply');
  return 0;
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (err) {
  console.error(`qa-init: ${err instanceof UsageError ? err.message : err.stack}`);
  process.exitCode = 1;
}
