#!/usr/bin/env node
// qa-doctor — compares what qa-kit.json declares with what is on disk. Vendored
// into a repo by /qa-init. Fix bugs in techsilon-oss/qa-kit, never in a copy.
//
// Usage (from the repo root):
//   node scripts/qa-doctor.mjs            the report; exit 0
//   node scripts/qa-doctor.mjs --ci       the report; exit 1 when anything is MISSING
//   node scripts/qa-doctor.mjs config     the manifest as readable tables
//
// Options:
//   --root <dir>   the repo root (default: the current directory)
//
// States: OK (declared on, and present), SKIPPED (declared off, with a reason),
// MISSING (declared on and absent, or off with no reason), PLANNED (not built
// yet; never counted as OK). Adoption progress (drafts, the baseline, the example
// feature) is reported as findings, never as failures.
//
// Dependencies: Node 22+ built-ins and git. Nothing else, so it runs before
// "npm install".

import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const MANIFEST = 'qa-kit.json';

// The settings the doctor reads. Keep in step with DEFAULT_SETTINGS in qa-check.mjs.
const DEFAULTS = {
  featuresDir: 'docs/features',
  readme: 'README.md',
  statusKey: 'status',
  codeMap: 'scripts/source-doc-map.json',
  baseline: 'qa-baseline.json',
  indexFile: 'qa-index.json',
};

// Modules this version builds. Every other module is PLANNED, whatever the manifest says.
const MODULES = ['core', 'automation', 'index', 'results', 'documents', 'testManager'];
const BUILT = new Set(['core', 'automation', 'index']);
const READERS = ['playwright'];
const NATIVE_EVIDENCE = ['records', 'cases', 'coupling', 'coverage'];

// The example feature that /qa-init installs (spec §8.4). Remove it after the first real feature.
const exampleFeature = (featuresDir) => [`${featuresDir}/example.md`, `${featuresDir}/example.cases.yaml`, 'e2e/smoke/example.spec.ts'];

// A hook or CI file runs the check when it names the script, or names the npm
// script /qa-init adds and package.json defines that script. A repo with no
// package.json calls the script directly.
const RUNS_COMMIT_MSG = { direct: /qa-check(?:\.mjs)?["']?\s+commit-msg\b/, npm: /\bqa:commit-msg\b/, script: 'qa:commit-msg' };
const RUNS_ALL = { direct: /qa-check(?:\.mjs)?["']?\s+all\b/, npm: /\bqa:check\b/, script: 'qa:check' };
const RUNS_COMMIT_RANGE = { direct: /qa-check(?:\.mjs)?["']?\s+commit-range\b/, npm: /\bqa:commit-range\b/, script: 'qa:commit-range' };
const CI_FILES = ['azure-pipelines.yml', 'azure-pipelines.yaml', '.gitlab-ci.yml'];

class UsageError extends Error {}

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function readText(path) {
  return readFileSync(path, 'utf8').replace(/^﻿/, '');
}

function readJson(path) {
  try {
    return { data: JSON.parse(readText(path)) };
  } catch (err) {
    return { error: err.message };
  }
}

function isFilled(v) {
  return typeof v === 'string' && v.trim() !== '';
}

// ── Reading the repo ─────────────────────────────────────────────────────────

function loadRepo(root) {
  const { data: manifest, error } = readJson(join(root, MANIFEST));
  if (error) throw new UsageError(`${MANIFEST} is not valid JSON (${error}). Fix the syntax.`);
  if (!isPlainObject(manifest)) throw new UsageError(`${MANIFEST} is not a JSON object.`);
  const s = isPlainObject(manifest.settings) ? manifest.settings : {};
  const keys = isPlainObject(s.records?.frontmatterKeys) ? s.records.frontmatterKeys : {};
  const index = isPlainObject(manifest.modules?.index) ? manifest.modules.index : {};
  const settings = {
    featuresDir: (isFilled(s.featuresDir) ? s.featuresDir : DEFAULTS.featuresDir).replace(/\/+$/, ''),
    readme: isFilled(s.records?.readme) ? s.records.readme : DEFAULTS.readme,
    statusKey: isFilled(keys.status) ? keys.status : DEFAULTS.statusKey,
    codeMap: isFilled(s.codeMap) ? s.codeMap : DEFAULTS.codeMap,
    baseline: isFilled(s.baseline) ? s.baseline : DEFAULTS.baseline,
    indexFile: isFilled(index.file) ? index.file : DEFAULTS.indexFile,
  };
  const pkgPath = join(root, 'package.json');
  const pkg = existsSync(pkgPath) ? (readJson(pkgPath).data ?? {}) : null;
  return { root, manifest, settings, pkg };
}

function hasFile(repo, rel) {
  return existsSync(join(repo.root, rel));
}

function hasScript(repo, name) {
  return isPlainObject(repo.pkg?.scripts) && isFilled(repo.pkg.scripts[name]);
}

// A hook or CI text runs a check (RUNS_*): directly, or through an npm script that package.json defines.
function runsCheck(repo, text, runs) {
  return runs.direct.test(text) || (runs.npm.test(text) && hasScript(repo, runs.script));
}

function git(root, args) {
  try {
    return execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return null;
  }
}

// The commit-msg hook git runs: core.hooksPath, or the repo's hooks folder.
// husky sets core.hooksPath to .husky/_, its own wrappers; the repo's hooks are in .husky/.
const HUSKY_INTERNAL = /(^|\/)\.husky\/_\/?$/;

function commitMsgHook(root) {
  const hooksPath = (git(root, ['config', 'core.hooksPath']) ?? '').replace(/\\/g, '/');
  const dir = HUSKY_INTERNAL.test(hooksPath) ? hooksPath.replace(/_\/?$/, '') : hooksPath;
  const path = hooksPath ? resolve(root, dir, 'commit-msg') : (() => {
    const p = git(root, ['rev-parse', '--git-path', 'hooks/commit-msg']);
    return p ? resolve(root, p) : null;
  })();
  return path && existsSync(path) ? readText(path) : null;
}

function ciTexts(root) {
  const texts = [];
  const dir = join(root, '.github', 'workflows');
  if (existsSync(dir)) {
    for (const f of readdirSync(dir).filter((n) => /\.ya?ml$/.test(n))) texts.push(readText(join(dir, f)));
  }
  for (const f of CI_FILES) if (existsSync(join(root, f))) texts.push(readText(join(root, f)));
  return texts;
}

// ── Modules ──────────────────────────────────────────────────────────────────

// What a module that is on needs. Each entry: [present?, what to add].
function requirements(repo, name, mod) {
  const { settings } = repo;
  if (name === 'core') {
    if (repo.manifest.implementation === 'native') return nativeEvidence(repo);
    const hook = commitMsgHook(repo.root);
    const ci = ciTexts(repo.root);
    // qa-check.mjs has "yaml" built in, so a repo with no package.json needs
    // only Node. A repo that has one gets the npm scripts.
    const npmScripts = repo.pkg === null ? [] : [
      [hasScript(repo, 'qa:check'), 'the "qa:check" script in package.json'],
      [hasScript(repo, 'qa:doctor'), 'the "qa:doctor" script in package.json'],
    ];
    return [
      [hasFile(repo, 'scripts/qa-check.mjs'), 'scripts/qa-check.mjs'],
      [hasFile(repo, 'scripts/qa-doctor.mjs'), 'scripts/qa-doctor.mjs'],
      [hasFile(repo, `${settings.featuresDir}/${settings.readme}`), `${settings.featuresDir}/${settings.readme}`],
      [hasFile(repo, settings.codeMap), `${settings.codeMap} (the code map)`],
      ...npmScripts,
      [hook !== null && runsCheck(repo, hook, RUNS_COMMIT_MSG), 'a commit-msg hook that runs "qa-check commit-msg"'],
      [ci.some((t) => runsCheck(repo, t, RUNS_ALL)), 'a CI step that runs "qa-check all"'],
      [ci.some((t) => runsCheck(repo, t, RUNS_COMMIT_RANGE)), 'a CI step that runs "qa-check commit-range"'],
    ];
  }
  if (name === 'automation') {
    const reader = mod.reader ?? 'playwright';
    return [
      [isFilled(mod.specGlob), 'modules.automation.specGlob, for example "e2e/**/*.spec.ts"'],
      [READERS.includes(reader), `a reader this version has (${READERS.join(', ')}); "${reader}" is not built yet`],
    ];
  }
  if (name === 'index') {
    return [[hasFile(repo, settings.indexFile), `${settings.indexFile} (run "node scripts/qa-check.mjs index")`]];
  }
  return [];
}

// A native implementation lists the command that runs each check. The doctor checks that they exist; it does not run them.
function nativeEvidence(repo) {
  const evidence = isPlainObject(repo.manifest.evidence) ? repo.manifest.evidence : {};
  const automationOn = repo.manifest.modules?.automation?.enabled === true;
  const needed = automationOn ? [...NATIVE_EVIDENCE, 'links'] : NATIVE_EVIDENCE;
  return needed.map((key) => {
    const value = evidence[key];
    if (!isFilled(value)) return [false, `evidence.${key}: the command that runs the ${key} checks`];
    const npm = /^npm run ([^\s]+)/.exec(value.trim());
    if (npm) return [hasScript(repo, npm[1]), `evidence.${key}: the "${npm[1]}" script in package.json`];
    const hook = /^commit-msg hook:\s*(.+)$/.exec(value.trim());
    if (hook) return [hasFile(repo, hook[1].trim()), `evidence.${key}: ${hook[1].trim()}`];
    return [false, `evidence.${key}: write it as "npm run <script>" or "commit-msg hook: <path>", so the doctor can check it`];
  });
}

function moduleState(repo, name) {
  const mod = repo.manifest.modules?.[name];
  if (!BUILT.has(name)) {
    const when = isPlainObject(mod) && isFilled(mod.plannedIn) ? `planned in ${mod.plannedIn}` : 'planned in a later version';
    return { name, state: 'PLANNED', detail: when };
  }
  const declare = 'Set "enabled": true, or "enabled": false with a "skippedReason".';
  if (!isPlainObject(mod)) return { name, state: 'MISSING', detail: `not declared in ${MANIFEST}. ${declare}` };
  if (mod.enabled === false) {
    if (isFilled(mod.skippedReason)) return { name, state: 'SKIPPED', detail: mod.skippedReason.trim() };
    return { name, state: 'MISSING', detail: 'off with no skippedReason. Record why it is off, or turn it on.' };
  }
  if (mod.enabled !== true) return { name, state: 'MISSING', detail: `"enabled" is not true or false. ${declare}` };
  const missing = requirements(repo, name, mod).filter(([ok]) => !ok).map(([, what]) => what);
  if (missing.length === 0) return { name, state: 'OK', detail: '' };
  return { name, state: 'MISSING', detail: 'on, but these are missing:', missing };
}

function companionStates(repo) {
  const list = Array.isArray(repo.manifest.companions) ? repo.manifest.companions.filter(isPlainObject) : [];
  return list.map((c) => {
    const name = isFilled(c.name) ? c.name : '(no name)';
    if (hasFile(repo, `${name}.json`)) return { name, state: 'OK', detail: `${name}.json is present` };
    if (c.status === 'planned') return { name, state: 'PLANNED', detail: isFilled(c.issue) ? c.issue : 'no issue yet' };
    return { name, state: 'MISSING', detail: `declared, but ${name}.json does not exist. Install it, or set "status": "planned".` };
  });
}

// QA Kit files on disk that the manifest does not declare.
function undeclared(repo) {
  const on = (name) => repo.manifest.modules?.[name]?.enabled === true;
  const found = [];
  if (!on('index') && hasFile(repo, repo.settings.indexFile)) found.push(`${repo.settings.indexFile}: the data index exists, but the index module is not on`);
  for (const f of ['playwright.config.ts', 'playwright.config.js', 'playwright.config.mjs']) {
    if (!on('automation') && hasFile(repo, f)) found.push(`${f}: a Playwright config exists, but the automation module is not on`);
  }
  const declared = new Set((Array.isArray(repo.manifest.companions) ? repo.manifest.companions : []).map((c) => c?.name));
  for (const f of readdirSync(repo.root).filter((n) => /^qa-kit-[a-z0-9-]+\.json$/.test(n)).sort()) {
    if (!declared.has(f.slice(0, -'.json'.length))) found.push(`${f}: a companion kit's manifest, not in "companions"`);
  }
  return found;
}

// ── Findings ─────────────────────────────────────────────────────────────────

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// The records whose frontmatter has status: draft. A line-based read: the doctor has no YAML parser.
function draftCount(repo) {
  const { featuresDir, readme, statusKey } = repo.settings;
  const dir = join(repo.root, featuresDir);
  if (!existsSync(dir)) return 0;
  const isDraft = new RegExp(`^${escapeRegExp(statusKey)}:\\s*["']?draft["']?\\s*(?:#.*)?$`);
  let n = 0;
  for (const name of readdirSync(dir).filter((f) => f.endsWith('.md') && f !== readme)) {
    const lines = readText(join(dir, name)).split(/\r?\n/);
    if (lines[0]?.trim() !== '---') continue;
    const end = lines.findIndex((l, i) => i > 0 && l.trim() === '---');
    if (end !== -1 && lines.slice(1, end).some((l) => isDraft.test(l.trim()))) n++;
  }
  return n;
}

function findings(repo) {
  const out = [];
  const drafts = draftCount(repo);
  out.push(`Draft records: ${drafts}.${drafts > 0 ? ' Run /qa-record on each to verify it against the code.' : ''}`);

  const { baseline } = repo.settings;
  if (!hasFile(repo, baseline)) {
    out.push(`Baseline: none (${baseline} does not exist).`);
  } else {
    const { data, error } = readJson(join(repo.root, baseline));
    const len = (v) => (Array.isArray(v) ? v.length : 0);
    if (error || !isPlainObject(data)) out.push(`Baseline: ${baseline} cannot be read. Run "node scripts/qa-check.mjs map" for the problem.`);
    else out.push(`Baseline: ${len(data.unmapped) + len(data.unlinkedSpecs)} paths (${len(data.unmapped)} unmapped, ${len(data.unlinkedSpecs)} unlinked spec files).`);
  }

  const example = exampleFeature(repo.settings.featuresDir).filter((f) => hasFile(repo, f));
  if (example.length > 0) out.push(`The example feature is still present: ${example.join(', ')}. Remove it once you have a real feature.`);
  return out;
}

// ── Output ───────────────────────────────────────────────────────────────────

function line(state, name, detail) {
  return `  ${state.padEnd(8)} ${name}${detail ? ` — ${detail}` : ''}`;
}

function report(repo, ci) {
  const { manifest } = repo;
  const modules = MODULES.map((m) => moduleState(repo, m));
  const companions = companionStates(repo);
  const extra = undeclared(repo);
  const out = [`qa-doctor: ${MANIFEST} (implementation: ${manifest.implementation ?? 'vendored'}, QA Kit ${manifest.qaKitVersion ?? 'version not set'})`, '', 'Modules'];
  for (const m of modules) {
    out.push(line(m.state, m.name, m.detail));
    for (const what of m.missing ?? []) out.push(`             - ${what}`);
  }
  if (companions.length > 0) {
    out.push('', 'Companion kits');
    for (const c of companions) out.push(line(c.state, c.name, c.detail));
  }
  if (extra.length > 0) {
    out.push('', 'Installed but not in the manifest');
    for (const e of extra) out.push(`  ${e}`);
  }
  out.push('', 'Findings (progress, not failures)');
  for (const f of findings(repo)) out.push(`  ${f}`);

  const missing = [...modules, ...companions].filter((x) => x.state === 'MISSING').length;
  out.push('', missing === 0 ? 'qa-doctor: nothing is MISSING.' : `qa-doctor: ${missing} MISSING.`);
  console.log(out.join('\n'));
  return ci && missing > 0 ? 1 : 0;
}

function cell(v) {
  const text = typeof v === 'string' ? v : JSON.stringify(v);
  return text.replace(/\|/g, '\\|');
}

// A Markdown table row. An empty cell prints as "| |".
function row(cells) {
  return `|${cells.map((c) => (c === '' ? ' ' : ` ${c} `)).join('|')}|`;
}

function config(repo) {
  const { manifest } = repo;
  const out = [`# ${MANIFEST}`, '', `Implementation: ${manifest.implementation ?? 'vendored'}. QA Kit version: ${manifest.qaKitVersion ?? 'not set'}.`, ''];
  out.push('| Module | Declared | Settings |', '|---|---|---|');
  for (const name of MODULES) {
    const mod = manifest.modules?.[name];
    if (!isPlainObject(mod)) {
      out.push(row([name, 'not declared', '']));
      continue;
    }
    const declared = mod.status === 'planned' ? `planned${mod.plannedIn ? ` (${mod.plannedIn})` : ''}` : mod.enabled === true ? 'on' : mod.enabled === false ? `off: ${mod.skippedReason ?? 'no reason'}` : 'unclear';
    const rest = Object.entries(mod).filter(([k]) => !['enabled', 'status', 'plannedIn', 'skippedReason'].includes(k));
    out.push(row([name, cell(declared), rest.map(([k, v]) => `${k}: ${cell(v)}`).join('; ')]));
  }
  const settings = isPlainObject(manifest.settings) ? Object.entries(manifest.settings) : [];
  out.push('', '| Setting | Value |', '|---|---|');
  if (settings.length === 0) out.push(row(['(none: every setting has its default)', '']));
  for (const [k, v] of settings) out.push(row([k, cell(v)]));
  if (isPlainObject(manifest.sdlc)) {
    out.push('', '| sdlc step | Runs |', '|---|---|');
    for (const [k, v] of Object.entries(manifest.sdlc)) out.push(row([k, cell(v)]));
  }
  console.log(out.join('\n'));
  return 0;
}

// ── CLI ──────────────────────────────────────────────────────────────────────

const USAGE = 'Usage: node scripts/qa-doctor.mjs [config] [--ci] [--root <dir>]';

function main(argv) {
  let root = process.cwd();
  let ci = false;
  let command = null;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--root') {
      if (!argv[i + 1]) throw new UsageError('--root needs a directory.');
      root = resolve(argv[++i]);
    } else if (argv[i] === '--ci') ci = true;
    else if (argv[i] === 'config' && command === null) command = 'config';
    else throw new UsageError(`Unknown argument "${argv[i]}". ${USAGE}`);
  }
  if (!existsSync(join(root, MANIFEST))) {
    console.log(`qa-doctor: ${MANIFEST} does not exist in ${root}, so QA Kit is not installed here. Run /qa-init to install it.`);
    return ci ? 1 : 0;
  }
  const repo = loadRepo(root);
  return command === 'config' ? config(repo) : report(repo, ci);
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (err) {
  console.error(`qa-doctor: ${err instanceof UsageError ? err.message : err.stack}`);
  process.exitCode = 1;
}
