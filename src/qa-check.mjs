#!/usr/bin/env node
// qa-check — QA Kit's checks. Vendored into a repo by /qa-init. Fix bugs in
// techsilon-oss/qa-kit, never in a copy.
//
// Usage (from the repo root):
//   node scripts/qa-check.mjs records     feature records (R1–R6)
//   node scripts/qa-check.mjs cases       case files (C1–C10)
//   node scripts/qa-check.mjs map         the code → record map and the baseline (M1–M4)
//   node scripts/qa-check.mjs links       browser tests ↔ cases (L1–L6), when the automation module is on
//   node scripts/qa-check.mjs coverage    a Markdown coverage table; never fails
//   node scripts/qa-check.mjs all         records, cases, map, and links and index --check when their module is on
//   node scripts/qa-check.mjs select [--feature <id>] [--priority P0,P1] [--type <type>] [--role <role>] [--tag <tag>] [--format ids|plan|grep]
//                                         pick cases for a test plan or a test run
//   node scripts/qa-check.mjs index [--check]
//                                         write the data index; with --check, fail (I1) when it is not current
//   node scripts/qa-check.mjs baseline [--write]
//                                         print the baseline the repo needs now (M3, L1);
//                                         with --write, create qa-baseline.json. Never replaces it
//   node scripts/qa-check.mjs commit-msg <file>
//                                         commit-time coupling (K1–K4); run it
//                                         from the commit-msg hook with the hook's $1
//   node scripts/qa-check.mjs commit-range <base> <head>
//                                         K1–K4 over the combined change of a
//                                         range of commits; run it in CI
//
// Options:
//   --root <dir>   the repo root (default: the current directory)
//
// Settings come from qa-kit.json at the repo root. The spec is docs/SPEC.md in
// techsilon-oss/qa-kit. Exit code: 0 when every check passes, 1 on any problem.
//
// Dependencies: Node 22+ and git. This is the readable source; the vendored
// file is built from it with the "yaml" package built in, so a repo needs no
// package.json (npm run build in techsilon-oss/qa-kit).

import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parse as parseYaml } from 'yaml';

// ── Settings ─────────────────────────────────────────────────────────────────

const MANIFEST = 'qa-kit.json';

const DEFAULT_SETTINGS = {
  featuresDir: 'docs/features',
  casesSuffix: '.cases.yaml',
  caseIdPattern: '^[A-Z]{2,5}-\\d{2,3}$',
  records: {
    frontmatterKeys: {
      id: 'id',
      title: 'title',
      version: 'version',
      lastVerified: 'last_verified',
      casePrefix: 'case_prefix',
      owner: 'owner',
      status: 'status',
      journeys: 'journeys',
    },
    requiredSections: [
      'What it does',
      'Rules',
      'Who can do what',
      'How it works',
      'Edge cases and known limits',
      "Where it's configured",
      'How to test',
      'Where it lives',
      'Decisions and history',
    ],
    readme: 'README.md',
  },
  codeMap: 'scripts/source-doc-map.json',
  mustMap: [],
  mustMapExceptions: [],
  // Test files are not code: M3 and K1 skip them. Globs, matched against the file name.
  testFilePatterns: ['*.test.*', '*.spec.*'],
  baseline: 'qa-baseline.json',
  trailers: { recordReviewed: 'Docs-Reviewed', testReviewed: 'Test-Reviewed' },
  // An empty list allows any value (C10).
  allowed: { roles: [], environments: [] },
  // [{ "tag": "money", "priority": "P0" }]: a case with the tag needs that priority or higher (C9).
  tagRules: [],
  // The values file for value tokens {{value:<key>}} (R6). null: tokens are plain text.
  values: { file: null },
};

const RECORD_STATUSES = ['active', 'draft', 'retired'];
const PRIORITIES = ['P0', 'P1', 'P2']; // highest first
const CASE_TYPES = ['manual', 'api', 'automated'];
const READERS = ['playwright'];
const INDEX_SCHEMA_VERSION = 1;

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function mergeDeep(base, over) {
  if (!isPlainObject(over)) return base;
  const out = { ...base };
  for (const [k, v] of Object.entries(over)) {
    out[k] = isPlainObject(v) && isPlainObject(base[k]) ? mergeDeep(base[k], v) : v;
  }
  return out;
}

class UsageError extends Error {}

function loadConfig(root) {
  const path = join(root, MANIFEST);
  if (!existsSync(path)) {
    throw new UsageError(`${MANIFEST} not found in ${root}. Run /qa-init to install QA Kit, or run qa-check from the repo root.`);
  }
  let manifest;
  try {
    manifest = JSON.parse(readText(path));
  } catch (err) {
    throw new UsageError(`${MANIFEST} is not valid JSON: ${err.message}. Fix the syntax.`);
  }
  const settings = mergeDeep(DEFAULT_SETTINGS, manifest.settings);
  const automation = manifest.modules?.automation ?? {};
  const index = manifest.modules?.index ?? {};
  const reader = automation.reader ?? 'playwright';
  if (automation.enabled === true && !READERS.includes(reader)) {
    throw new UsageError(`modules.automation.reader is "${reader}", and no reader of that name is built yet. Use one of: ${READERS.join(', ')}.`);
  }
  return {
    root,
    settings,
    caseIdRe: new RegExp(settings.caseIdPattern),
    tagRules: loadTagRules(settings.tagRules),
    automation: {
      enabled: automation.enabled === true,
      reader,
      specGlob: automation.specGlob ?? null,
      unlinkedDirs: toList(automation.unlinkedDirs).filter((d) => typeof d === 'string'),
    },
    index: {
      enabled: index.enabled === true,
      file: typeof index.file === 'string' && index.file ? index.file : 'qa-index.json',
    },
  };
}

function loadTagRules(rules) {
  return toList(rules).map((r, i) => {
    if (!isPlainObject(r) || typeof r.tag !== 'string' || !r.tag || !PRIORITIES.includes(r.priority)) {
      throw new UsageError(`settings.tagRules entry ${i + 1} in ${MANIFEST} is not valid. Write it as { "tag": "<tag>", "priority": "P0" }, with priority P0, P1 or P2.`);
    }
    return { tag: r.tag, priority: r.priority };
  });
}

// ── Helpers ──────────────────────────────────────────────────────────────────

// The glob rules of the code → doc map, shared with govkit:
// "**" matches any run of characters, "/" included; "*" matches any run without "/".
function globToRegExp(pattern) {
  let re = '';
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === '*' && pattern[i + 1] === '*') {
      re += '.*';
      i++;
    } else if (c === '*') {
      re += '[^/]*';
    } else {
      re += c.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
    }
  }
  return new RegExp(`^${re}$`);
}

function matchesAny(path, globs) {
  return globs.some((g) => globToRegExp(g).test(path));
}

function isTestFile(cfg, path) {
  return matchesAny(path.slice(path.lastIndexOf('/') + 1), cfg.settings.testFilePatterns);
}

// A path in automated_by that matches the automation module's specGlob is a browser link.
function isBrowserSpec(cfg, path) {
  return cfg.automation.specGlob !== null && matchesAny(path, [cfg.automation.specGlob]);
}

function toList(v) {
  if (v === undefined || v === null) return [];
  return Array.isArray(v) ? v : [v];
}

function readText(path) {
  return readFileSync(path, 'utf8').replace(BYTE_ORDER_MARK, '');
}

function isBlank(v) {
  return v === undefined || v === null || (typeof v === 'string' && v.trim() === '');
}

function isValidDate(v) {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

// Written with char codes so the source stays ASCII and nothing is invisible.
const BYTE_ORDER_MARK = new RegExp(`^${String.fromCharCode(0xfeff)}`);
const CURLY_APOSTROPHES = new RegExp(`[${String.fromCharCode(0x2018, 0x2019)}]`, 'g');

function normalizeHeading(text) {
  return text.replace(/\s+#+\s*$/, '').replace(CURLY_APOSTROPHES, "'").trim();
}

function trackedFiles(root) {
  try {
    return execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 })
      .split('\0')
      .filter(Boolean);
  } catch {
    throw new UsageError(`${root} is not a git repository. The map check reads tracked files with "git ls-files".`);
  }
}

// ── Loading records and case files ───────────────────────────────────────────

function parseFrontmatter(text) {
  const lines = text.split(/\r?\n/);
  if (lines[0].trim() !== '---') return { error: 'no frontmatter' };
  const end = lines.findIndex((l, i) => i > 0 && l.trim() === '---');
  if (end === -1) return { error: 'the frontmatter has no closing "---" line' };
  const yamlText = lines.slice(1, end).join('\n');
  let data;
  try {
    data = parseYaml(yamlText);
  } catch (err) {
    return { error: `the frontmatter is not valid YAML (${err.message.split('\n')[0]})` };
  }
  if (data === null || data === undefined) data = {};
  if (!isPlainObject(data)) return { error: 'the frontmatter is not a list of "key: value" lines' };
  return { data, yamlText, body: lines.slice(end + 1), bodyStart: end + 2 };
}

// The frontmatter with every value read as text, so "version: 1.0" stays "1.0".
function frontmatterAsText(fm) {
  try {
    const data = parseYaml(fm.yamlText, { schema: 'failsafe' });
    return isPlainObject(data) ? data : {};
  } catch {
    return {};
  }
}

function loadFeatures(cfg) {
  const { root, settings } = cfg;
  const dirRel = settings.featuresDir.replace(/\/+$/, '');
  const dir = join(root, dirRel);
  const names = existsSync(dir) ? readdirSync(dir).sort() : [];
  const records = [];
  const caseFiles = [];
  for (const name of names) {
    const rel = `${dirRel}/${name}`;
    if (name.endsWith(settings.casesSuffix)) {
      caseFiles.push(loadCaseFile(cfg, rel, name.slice(0, -settings.casesSuffix.length)));
    } else if (name.endsWith('.md') && name !== settings.records.readme) {
      records.push(loadRecord(cfg, rel, name.slice(0, -'.md'.length)));
    }
  }
  return { dirRel, records, caseFiles };
}

function loadRecord(cfg, rel, featureId) {
  const keys = cfg.settings.records.frontmatterKeys;
  const fm = parseFrontmatter(readText(join(cfg.root, rel)));
  const record = { rel, featureId, fm };
  if (!fm.error) {
    const status = fm.data[keys.status];
    record.status = isBlank(status) ? 'active' : String(status);
    record.title = fm.data[keys.title];
    record.casePrefix = isBlank(fm.data[keys.casePrefix]) ? null : String(fm.data[keys.casePrefix]);
  }
  return record;
}

function loadCaseFile(cfg, rel, featureId) {
  const file = { rel, featureId, data: null, error: null };
  try {
    file.data = parseYaml(readText(join(cfg.root, rel)));
  } catch (err) {
    file.error = err.message.split('\n')[0];
  }
  return file;
}

function casesOf(file) {
  return isPlainObject(file.data) && Array.isArray(file.data.cases) ? file.data.cases : [];
}

function splitLinks(automatedBy) {
  if (typeof automatedBy !== 'string') return [];
  return automatedBy
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean);
}

// ── Problems ─────────────────────────────────────────────────────────────────

class Report {
  constructor() {
    this.problems = [];
  }
  add(id, where, message) {
    this.problems.push({ id, where, message });
  }
}

// ── records: R1–R5 ───────────────────────────────────────────────────────────

function checkRecords(cfg, features, report) {
  const { settings } = cfg;
  const keys = settings.records.frontmatterKeys;
  const caseFileIds = new Set(features.caseFiles.map((f) => f.featureId));

  for (const r of features.records) {
    if (r.fm.error) {
      report.add('R1', r.rel, `The record has ${r.fm.error}. Start the file with a "---" line, the keys ${keys.id}, ${keys.title}, ${keys.version} and ${keys.lastVerified}, and a closing "---" line.`);
    } else {
      const d = r.fm.data;
      const required = [keys.id, keys.title, keys.version];
      if (r.status === 'active') required.push(keys.lastVerified);
      for (const k of required) {
        if (!(k in d)) report.add('R1', r.rel, `The frontmatter has no "${k}" key. Add it.`);
        else if (k !== keys.lastVerified && isBlank(d[k])) report.add('R1', r.rel, `The frontmatter key "${k}" is empty. Give it a value.`);
      }

      if (keys.id in d && !isBlank(d[keys.id]) && String(d[keys.id]) !== r.featureId) {
        report.add('R2', r.rel, `${keys.id} is "${d[keys.id]}", but the file name gives "${r.featureId}". Make them equal: change ${keys.id}, or rename the file.`);
      }

      const lv = d[keys.lastVerified];
      if (!RECORD_STATUSES.includes(r.status)) {
        report.add('R3', r.rel, `${keys.status} is "${r.status}". Use active, draft or retired.`);
      } else if (r.status === 'active' && keys.lastVerified in d) {
        if (isBlank(lv)) report.add('R3', r.rel, `The record is active but ${keys.lastVerified} is empty. Check the record against the code and set the date (YYYY-MM-DD), or set ${keys.status}: draft.`);
        else if (!isValidDate(lv)) report.add('R3', r.rel, `${keys.lastVerified} is "${lv}", not a valid date. Write it as YYYY-MM-DD.`);
      } else if (r.status === 'draft' && !isBlank(lv)) {
        report.add('R3', r.rel, `The record is a draft but has ${keys.lastVerified} "${lv}". A draft is unverified: clear the date, or verify the record and set ${keys.status}: active.`);
      }

      checkSections(r, settings.records.requiredSections, report);
    }

    if (!caseFileIds.has(r.featureId)) {
      report.add('R5', r.rel, `The record has no case file. Create ${features.dirRel}/${r.featureId}${settings.casesSuffix}.`);
    }
  }

  checkValueTokens(cfg, features, report);
}

// ── R6: value tokens ─────────────────────────────────────────────────────────

// {{value:<key>}}, with optional spaces inside the braces. A key is letters,
// digits, "_", "-" and "." (a path into the values file).
const VALUE_TOKEN = /\{\{\s*value:\s*([A-Za-z0-9_.-]+)\s*\}\}/g;

function loadValues(cfg, report) {
  const rel = cfg.settings.values?.file;
  if (isBlank(rel)) return null;
  const path = join(cfg.root, rel);
  if (!existsSync(path)) {
    report.add('R6', rel, `The values file does not exist. Create it, or set settings.values.file in ${MANIFEST} to the right path, or to null to switch value tokens off.`);
    return null;
  }
  let data;
  try {
    data = parseYaml(readText(path));
  } catch (err) {
    report.add('R6', rel, `The values file is not valid JSON or YAML (${err.message.split('\n')[0]}). Fix the syntax.`);
    return null;
  }
  if (!isPlainObject(data)) {
    report.add('R6', rel, 'The values file is not a map of keys to values. Write it as { "<key>": <value> }.');
    return null;
  }
  return data;
}

// A key is first looked up as written, then as a path: "refunds.windowDays" → values.refunds.windowDays.
function hasValue(values, key) {
  if (Object.hasOwn(values, key)) return true;
  let at = values;
  for (const part of key.split('.')) {
    if (!isPlainObject(at) || !Object.hasOwn(at, part)) return false;
    at = at[part];
  }
  return true;
}

function checkValueTokens(cfg, features, report) {
  if (isBlank(cfg.settings.values?.file)) return;
  const values = loadValues(cfg, report);
  if (!values) return;
  for (const r of features.records) {
    if (r.fm.error) continue;
    let inFence = false;
    r.fm.body.forEach((line, i) => {
      if (/^\s*(```|~~~)/.test(line)) {
        inFence = !inFence;
        return;
      }
      if (inFence) return;
      for (const m of line.matchAll(VALUE_TOKEN)) {
        if (!hasValue(values, m[1])) {
          report.add('R6', `${r.rel}:${r.fm.bodyStart + i}`, `The value token {{value:${m[1]}}} names a key that ${cfg.settings.values.file} does not have. Add the key to the values file, or fix the token.`);
        }
      }
    });
  }
}

function checkSections(record, required, report) {
  const headings = [];
  let inFence = false;
  for (const line of record.fm.body) {
    if (/^\s*(```|~~~)/.test(line)) inFence = !inFence;
    else if (!inFence) {
      const m = /^##\s+(.+)$/.exec(line);
      if (m) headings.push(normalizeHeading(m[1]));
    }
  }
  const wanted = required.map(normalizeHeading);
  const missing = wanted.filter((w) => !headings.includes(w));
  for (const w of missing) report.add('R4', record.rel, `The section "## ${w}" is missing. Add it.`);
  if (missing.length > 0) return;
  const order = wanted.map((w) => headings.indexOf(w));
  for (let i = 1; i < order.length; i++) {
    if (order[i] < order[i - 1]) {
      report.add('R4', record.rel, `The section "## ${wanted[i]}" comes before "## ${wanted[i - 1]}". Put the sections in this order: ${wanted.join(', ')}.`);
      return;
    }
  }
}

// ── cases: C1–C8 ─────────────────────────────────────────────────────────────

function checkCases(cfg, features, report) {
  const { settings, caseIdRe } = cfg;
  const recordsById = new Map(features.records.map((r) => [r.featureId, r]));
  const seen = new Map(); // case ID → case file

  for (const f of features.caseFiles) {
    if (!recordsById.has(f.featureId)) {
      report.add('C8', f.rel, `The case file has no matching record. Create ${features.dirRel}/${f.featureId}.md, or rename the case file to match its record.`);
    }
    if (f.error) {
      report.add('C7', f.rel, `The case file is not valid YAML (${f.error}), so no cases can be read. Fix the syntax.`);
      continue;
    }
    if (!isPlainObject(f.data)) {
      report.add('C7', f.rel, 'The case file is empty or not a YAML map. It needs "feature:" and a "cases:" list.');
      continue;
    }

    if (String(f.data.feature ?? '') !== f.featureId) {
      const got = isBlank(f.data.feature) ? 'missing' : `"${f.data.feature}"`;
      report.add('C1', f.rel, `feature is ${got}, but the file name gives "${f.featureId}". Set feature: ${f.featureId}.`);
    }

    const cases = f.data.cases;
    if (!Array.isArray(cases) || cases.length === 0) {
      report.add('C7', f.rel, 'The case file has no cases. Add at least one case under "cases:".');
      continue;
    }

    const prefix = recordsById.get(f.featureId)?.casePrefix ?? null;
    cases.forEach((c, i) => checkCase(cfg, f, c, i, prefix, seen, report));
  }
}

function checkCase(cfg, file, c, index, prefix, seen, report) {
  const where = `${file.rel} case ${index + 1}`;
  if (!isPlainObject(c)) {
    report.add('C4', where, 'The case is not a YAML map. Write it as "- id: …" followed by its keys.');
    return;
  }
  const label = typeof c.id === 'string' && c.id ? `${file.rel} ${c.id}` : where;

  // C2: the ID and its prefix.
  if (typeof c.id !== 'string' || !cfg.caseIdRe.test(c.id)) {
    const got = c.id === undefined ? 'missing' : `"${c.id}"`;
    report.add('C2', label, `The case ID is ${got}. It must match ${cfg.settings.caseIdPattern}, for example SIGN-01.`);
  } else {
    if (prefix && c.id.split('-')[0] !== prefix) {
      report.add('C2', label, `The case ID uses the prefix "${c.id.split('-')[0]}", but the record sets case_prefix "${prefix}". Use ${prefix}-…`);
    }
    // C3: unique across the repo.
    if (seen.has(c.id)) {
      report.add('C3', label, `The case ID ${c.id} is already used in ${seen.get(c.id)}. Give this case a new ID; IDs are never reused.`);
    } else {
      seen.set(c.id, file.rel);
    }
  }

  // C4: required keys.
  if (typeof c.title !== 'string' || c.title.trim() === '') report.add('C4', label, 'title is missing or empty. Add a title that names the behaviour.');
  if (!PRIORITIES.includes(c.priority)) report.add('C4', label, `priority is ${c.priority === undefined ? 'missing' : `"${c.priority}"`}. Use P0, P1 or P2.`);
  if (!CASE_TYPES.includes(c.type)) report.add('C4', label, `type is ${c.type === undefined ? 'missing' : `"${c.type}"`}. Use manual, api or automated.`);
  if (!Array.isArray(c.steps) || c.steps.length === 0) report.add('C4', label, 'steps is missing or empty. Add at least one step with an action and an expected result.');

  // C5: a non-manual case names what runs it. A retired case has its links removed.
  if ((c.type === 'api' || c.type === 'automated') && c.status !== 'retired' && isBlank(c.automated_by)) {
    report.add('C5', label, `type is ${c.type}, but automated_by is empty. Name the test file or script that runs this case.`);
  }

  // C6: each step has a plain-string action and expected.
  if (Array.isArray(c.steps)) {
    c.steps.forEach((s, j) => {
      const at = `${label} step ${j + 1}`;
      if (!isPlainObject(s)) {
        report.add('C6', at, 'The step is not a map. Write it as "- action: …" and "expected: …".');
        return;
      }
      for (const k of ['action', 'expected']) {
        const v = s[k];
        if (v === undefined || v === null || (typeof v === 'string' && v.trim() === '')) {
          report.add('C6', at, `The step has no ${k}. Add it.`);
        } else if (typeof v !== 'string') {
          report.add('C6', at, `${k} is read as ${Array.isArray(v) ? 'a list' : typeof v === 'object' ? 'a map' : `a ${typeof v}`}, not text. Quote it in the YAML.`);
        }
      }
    });
  }

  if (c.status === 'retired') return;

  // C9: a tag that requires a priority. A lower priority has a higher index in PRIORITIES.
  const tags = toList(c.tags).map(String);
  if (PRIORITIES.includes(c.priority)) {
    for (const rule of cfg.tagRules) {
      if (tags.includes(rule.tag) && PRIORITIES.indexOf(c.priority) > PRIORITIES.indexOf(rule.priority)) {
        report.add('C9', label, `The case has the tag "${rule.tag}", which requires priority ${rule.priority} or higher, but its priority is ${c.priority}. Raise the priority, or remove the tag.`);
      }
    }
  }

  // C10: allowed roles and environments. An empty list allows any value.
  const { roles: allowedRoles, environments: allowedEnvs } = cfg.settings.allowed ?? {};
  if (Array.isArray(allowedRoles) && allowedRoles.length > 0) {
    for (const role of toList(c.roles).map(String)) {
      if (!allowedRoles.includes(role)) {
        report.add('C10', label, `The role "${role}" is not in settings.allowed.roles (${allowedRoles.join(', ')}). Use one of them, or add it to the list in ${MANIFEST}.`);
      }
    }
  }
  if (Array.isArray(allowedEnvs) && allowedEnvs.length > 0 && !isBlank(c.environment) && !allowedEnvs.includes(String(c.environment))) {
    report.add('C10', label, `The environment "${c.environment}" is not in settings.allowed.environments (${allowedEnvs.join(', ')}). Use one of them, or add it to the list in ${MANIFEST}.`);
  }
}

// ── map: M1–M3 ───────────────────────────────────────────────────────────────

function loadCodeMap(cfg, report) {
  const rel = cfg.settings.codeMap;
  const path = join(cfg.root, rel);
  if (!existsSync(path)) {
    report.add('M1', rel, 'The code map does not exist, so no code maps to a record. Run /qa-init, or create it as { "mappings": [] }.');
    return null;
  }
  let data;
  try {
    data = JSON.parse(readText(path));
  } catch (err) {
    report.add('M1', rel, `The code map is not valid JSON (${err.message}). Fix the syntax.`);
    return null;
  }
  if (!isPlainObject(data) || !Array.isArray(data.mappings)) {
    report.add('M1', rel, 'The code map has no "mappings" list. Write it as { "mappings": [ { "source": [...], "docs": [...] } ] }.');
    return null;
  }
  return data.mappings.map((m, i) => ({
    index: i,
    source: toList(m?.source).filter((s) => typeof s === 'string'),
    docs: toList(m?.docs).filter((s) => typeof s === 'string'),
  }));
}

function checkMap(cfg, features, report) {
  const { settings, root } = cfg;
  const mappings = loadCodeMap(cfg, report);
  if (!mappings) return;
  const files = trackedFiles(root);
  const dirPrefix = `${features.dirRel}/`;
  const isFeatureDoc = (p) => p.startsWith(dirPrefix) && (p.endsWith('.md') || p.endsWith(settings.casesSuffix)) && p !== dirPrefix + settings.records.readme;

  // M1: every record or case file a mapping names exists.
  for (const m of mappings) {
    for (const doc of m.docs) {
      if (isFeatureDoc(doc) && !existsSync(join(root, doc))) {
        report.add('M1', `${settings.codeMap} mapping ${m.index + 1}`, `It names ${doc}, which does not exist. Create the file, or fix the path.`);
      }
    }
  }

  // M2: every active record maps from code that exists.
  for (const r of features.records) {
    if (r.fm.error || r.status !== 'active') continue;
    const own = mappings.filter((m) => m.docs.includes(r.rel));
    const hasCode = own.some((m) => files.some((f) => matchesAny(f, m.source)));
    if (!hasCode) {
      const why = own.length === 0 ? 'No mapping names it' : 'Its mappings match no tracked file';
      report.add('M2', r.rel, `The record maps from no code. ${why}. Add a mapping in ${settings.codeMap} from the feature's code to this record.`);
    }
  }

  // M3: every tracked file that must be mapped maps to a record, unless the baseline lists it.
  const baseline = loadBaseline(cfg, report);
  const unmapped = new Set(baseline.unmapped);
  const mapsToRecord = recordMapper(mappings, features);
  for (const f of mustMapFiles(cfg, files)) {
    if (unmapped.has(f)) continue;
    if (!mapsToRecord(f)) {
      report.add('M3', f, `The file matches mustMap but maps to no record. Add it to a mapping in ${settings.codeMap}, or, if it is never a feature, to mustMapExceptions in ${MANIFEST}.`);
    }
  }

  // M4: every baseline entry is still needed. The baseline only shrinks (K3).
  const tracked = new Set(files);
  const stale = (p, why) => report.add('M4', settings.baseline, `${p} ${why}. Remove it from the baseline.`);
  for (const p of baseline.unmapped) {
    if (!tracked.has(p)) stale(p, 'is in "unmapped" but no longer exists');
    else if (mapsToRecord(p)) stale(p, 'is in "unmapped" but now maps to a record');
  }
  for (const p of baseline.unlinkedSpecs) {
    if (!tracked.has(p)) stale(p, 'is in "unlinkedSpecs" but no longer exists');
    else if (findTests(readText(join(root, p))).every((t) => titleIds(cfg, t.title).length > 0)) {
      stale(p, 'is in "unlinkedSpecs" but every test in it now names a case');
    }
  }
}

// A function that says whether a file maps to a record of any status (M3, M4).
function recordMapper(mappings, features) {
  const recordPaths = new Set(features.records.map((r) => r.rel));
  return (f) => mappings.some((m) => m.docs.some((d) => recordPaths.has(d)) && matchesAny(f, m.source));
}

// The tracked files M3 checks: they match mustMap, are not exceptions, and are not test files.
function mustMapFiles(cfg, files) {
  const { settings } = cfg;
  return files.filter((f) => matchesAny(f, settings.mustMap) && !matchesAny(f, settings.mustMapExceptions) && !isTestFile(cfg, f));
}

// ── baseline ─────────────────────────────────────────────────────────────────
//
// Existing code that maps to no record (M3) and existing spec files with unlinked
// tests (L1), recorded by /qa-init so a check does not fail on the first day.

const EMPTY_BASELINE = { unmapped: [], unlinkedSpecs: [] };

// Returns { unmapped, unlinkedSpecs }, or { error } when the text is not a baseline.
function parseBaseline(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch (err) {
    return { error: `The baseline is not valid JSON (${err.message})` };
  }
  const isPathList = (v) => v === undefined || (Array.isArray(v) && v.every((p) => typeof p === 'string'));
  if (!isPlainObject(data) || !isPathList(data.unmapped) || !isPathList(data.unlinkedSpecs)) {
    return { error: 'The baseline is not { "unmapped": [...], "unlinkedSpecs": [...] } with lists of paths' };
  }
  return { unmapped: data.unmapped ?? [], unlinkedSpecs: data.unlinkedSpecs ?? [] };
}

// The baseline on disk. A missing file is an empty baseline. With a report, a
// broken file is an M4 problem; without one, it reads as empty.
function loadBaseline(cfg, report) {
  const rel = cfg.settings.baseline;
  const path = join(cfg.root, rel);
  if (!existsSync(path)) return EMPTY_BASELINE;
  const baseline = parseBaseline(readText(path));
  if (!baseline.error) return baseline;
  report?.add('M4', rel, `${baseline.error}. Fix it, or delete the file if nothing is left in it.`);
  return EMPTY_BASELINE;
}

// The baseline the repo needs as it is now: every file M3 would report, and,
// when the automation module is on, every linked spec file with a test that
// names no case (L1). The baseline on disk is ignored.
function baselineFromRepo(cfg) {
  const features = loadFeatures(cfg);
  const report = new Report();
  const mappings = loadCodeMap(cfg, report);
  if (!mappings) throw new UsageError(report.problems[0].message);
  const files = trackedFiles(cfg.root);
  const mapsToRecord = recordMapper(mappings, features);
  const unmapped = mustMapFiles(cfg, files).filter((f) => !mapsToRecord(f));
  const unlinkedSpecs = !cfg.automation.enabled || !cfg.automation.specGlob ? [] : linkedSpecFiles(cfg, files).filter(
    (f) => findTests(readText(join(cfg.root, f))).some((t) => titleIds(cfg, t.title).length === 0),
  );
  return { unmapped: unmapped.sort(), unlinkedSpecs: unlinkedSpecs.sort() };
}

// qa-check baseline: print the baseline the repo needs now. With --write, create
// the file; never replace one, because the baseline only shrinks (K3).
function baseline(cfg, flags) {
  const data = baselineFromRepo(cfg);
  const text = `${JSON.stringify(data, null, 2)}\n`;
  if (!flags.write) {
    process.stdout.write(text);
    return 0;
  }
  const rel = cfg.settings.baseline;
  if (existsSync(join(cfg.root, rel))) {
    throw new UsageError(`${rel} already exists. The baseline only shrinks (K3): remove entries as you map code and link tests, and never write it again.`);
  }
  writeFileSync(join(cfg.root, rel), text);
  console.log(`qa-check baseline: wrote ${rel}: ${data.unmapped.length} unmapped path${data.unmapped.length === 1 ? '' : 's'}, ${data.unlinkedSpecs.length} unlinked spec file${data.unlinkedSpecs.length === 1 ? '' : 's'}.`);
  return 0;
}

// ── links: L1–L6 ─────────────────────────────────────────────────────────────

const TEST_MODIFIERS = new Set(['only', 'skip', 'fixme', 'fail', 'slow']);

// Read a string literal that starts at src[i] (a quote). Returns { value, end }.
function readString(src, i) {
  const q = src[i];
  let value = '';
  let j = i + 1;
  while (j < src.length && src[j] !== q) {
    if (src[j] === '\\') {
      value += src[j + 1] ?? '';
      j += 2;
    } else {
      value += src[j];
      j++;
    }
  }
  return { value, end: j + 1 };
}

// Find test declarations: test(, test.only(, test.skip(, test.fixme(, test.fail(,
// test.slow(, followed by a string title. Comments and strings are skipped, so a
// commented-out test or a "test(" inside a string is not a test. test.describe,
// hooks, test.step and a conditional test.skip(condition, "reason") are not tests.
function findTests(src) {
  const tests = [];
  let line = 1;
  let i = 0;
  const lineAt = (from, to) => {
    for (let k = from; k < to; k++) if (src[k] === '\n') line++;
  };
  while (i < src.length) {
    const c = src[i];
    const next = src[i + 1];
    if (c === '/' && next === '/') {
      const end = src.indexOf('\n', i);
      i = end === -1 ? src.length : end;
    } else if (c === '/' && next === '*') {
      const end = src.indexOf('*/', i + 2);
      const stop = end === -1 ? src.length : end + 2;
      lineAt(i, stop);
      i = stop;
    } else if (c === '"' || c === "'" || c === '`') {
      const { end } = readString(src, i);
      lineAt(i, end);
      i = end;
    } else if (c === '\n') {
      line++;
      i++;
    } else if (/[A-Za-z_$]/.test(c) && !/[\w$.]/.test(src[i - 1] ?? '')) {
      const m = /^test(?:\.([A-Za-z]+))?\s*\(\s*(["'`])/.exec(src.slice(i, i + 40));
      if (m && (m[1] === undefined || TEST_MODIFIERS.has(m[1]))) {
        const quoteAt = i + m[0].length - 1;
        lineAt(i, quoteAt);
        const { value, end } = readString(src, quoteAt);
        tests.push({ title: value, line });
        lineAt(quoteAt, end);
        i = end;
      } else {
        const word = /^[\w$]+/.exec(src.slice(i))[0];
        i += word.length;
      }
    } else {
      i++;
    }
  }
  return tests;
}

// The case IDs at the start of a title: "SIGN-01 …" or "SIGN-01, SIGN-02 …".
function titleIds(cfg, title) {
  const inner = cfg.settings.caseIdPattern.replace(/^\^/, '').replace(/\$$/, '');
  const re = new RegExp(`^\\s*((?:${inner})(?:\\s*,\\s*(?:${inner}))*)(?=[\\s:]|$)`);
  const m = re.exec(title);
  return m ? m[1].split(',').map((s) => s.trim()) : [];
}

function normalizePath(p) {
  return p.replace(/\\/g, '/').replace(/^\.\//, '');
}

// The tracked spec files whose tests must name a case: they match specGlob and
// are not under unlinkedDirs. (The baseline's unlinkedSpecs are still linked files.)
function linkedSpecFiles(cfg, files) {
  const dirs = cfg.automation.unlinkedDirs.map((d) => normalizePath(d).replace(/\/?$/, '/'));
  return files.filter((f) => matchesAny(f, [cfg.automation.specGlob]) && !dirs.some((d) => f.startsWith(d)));
}

function checkLinks(cfg, features, report) {
  const { root } = cfg;
  const { specGlob } = cfg.automation;
  if (!specGlob) {
    throw new UsageError(`The automation module is on but has no specGlob. Set modules.automation.specGlob in ${MANIFEST}, for example "e2e/**/*.spec.ts".`);
  }
  const files = trackedFiles(root);
  const specs = files.filter((f) => matchesAny(f, [specGlob]));
  const linked = linkedSpecFiles(cfg, files);

  const cases = new Map(); // id → { c, file }
  for (const f of features.caseFiles) {
    for (const c of casesOf(f)) {
      if (isPlainObject(c) && typeof c.id === 'string' && !cases.has(c.id)) cases.set(c.id, { c, file: f.rel });
    }
  }

  const testsByFile = new Map();
  for (const f of specs) testsByFile.set(f, findTests(readText(join(root, f))));
  // A spec file in the baseline may hold tests that name no case (L1). qa-check map reports a broken baseline.
  const unlinkedSpecs = new Set(loadBaseline(cfg, null).unlinkedSpecs);

  // L1–L4: every test in a linked file proves cases that exist and name its file.
  for (const f of linked) {
    for (const t of testsByFile.get(f)) {
      const where = `${f}:${t.line}`;
      const ids = titleIds(cfg, t.title);
      if (ids.length === 0) {
        if (unlinkedSpecs.has(f)) continue;
        report.add('L1', where, `The test "${t.title}" names no case ID at the start of its title. Start the title with the ID of the case it proves, for example "SIGN-01 …". If it proves no case, add the case first.`);
        continue;
      }
      for (const id of ids) {
        const hit = cases.get(id);
        if (!hit) {
          report.add('L2', where, `The test names ${id}, which is in no case file. Fix the ID, or add the case first.`);
        } else if (hit.c.type !== 'automated' || hit.c.status === 'retired') {
          const what = hit.c.status === 'retired' ? 'is retired' : `has type ${hit.c.type ?? '(none)'}`;
          report.add('L3', where, `The test proves ${id}, but the case ${what} in ${hit.file}. Set type: automated on an active case, or remove ${id} from the title.`);
        } else if (!splitLinks(hit.c.automated_by).map(normalizePath).includes(f)) {
          report.add('L4', where, `The test proves ${id}, but its automated_by in ${hit.file} does not name ${f}. Add ${f} to automated_by.`);
        }
      }
    }
  }

  // L5–L6: every spec file a case names exists, and has a test that starts with its ID.
  for (const [id, { c, file }] of cases) {
    if (c.status === 'retired') continue;
    for (const link of splitLinks(c.automated_by).map(normalizePath).filter((p) => isBrowserSpec(cfg, p))) {
      const where = `${file} ${id}`;
      if (!existsSync(join(root, link))) {
        report.add('L5', where, `automated_by names ${link}, which does not exist. Create the spec, or fix the path.`);
      } else if (!(testsByFile.get(link) ?? findTests(readText(join(root, link)))).some((t) => titleIds(cfg, t.title).includes(id))) {
        report.add('L6', where, `automated_by names ${link}, but no test there starts with ${id}. Start the title of the test that proves it with "${id} …".`);
      }
    }
  }
}

// ── coverage ─────────────────────────────────────────────────────────────────

function baselineSize(cfg) {
  const baseline = loadBaseline(cfg, null);
  return baseline.unmapped.length + baseline.unlinkedSpecs.length;
}

function coverage(cfg, features) {
  const isBrowserLink = (p) => isBrowserSpec(cfg, p);
  const filesById = new Map(features.caseFiles.map((f) => [f.featureId, f]));
  const ids = [...new Set([...features.records.map((r) => r.featureId), ...filesById.keys()])].sort();
  const recordsById = new Map(features.records.map((r) => [r.featureId, r]));

  const rows = [];
  const total = { cases: 0, manual: 0, api: 0, unit: 0, browser: 0, p0: [] };
  for (const id of ids) {
    const record = recordsById.get(id);
    const cases = filesById.has(id) ? casesOf(filesById.get(id)).filter((c) => isPlainObject(c) && c.status !== 'retired') : [];
    const row = { cases: cases.length, manual: 0, api: 0, unit: 0, browser: 0, p0: [] };
    for (const c of cases) {
      if (c.type === 'manual') row.manual++;
      else if (c.type === 'api') row.api++;
      else if (c.type === 'automated') {
        if (splitLinks(c.automated_by).some(isBrowserLink)) row.browser++;
        else row.unit++;
      }
      if (c.priority === 'P0' && (c.type === 'manual' || c.type === 'api')) row.p0.push(String(c.id));
    }
    for (const k of ['cases', 'manual', 'api', 'unit', 'browser']) total[k] += row[k];
    total.p0.push(...row.p0);
    let name = id;
    if (!record) name += ' (no record)';
    else if (record.status === 'draft') name += ' (draft)';
    else if (record.status === 'retired') name += ' (retired)';
    rows.push([name, row.cases, row.manual, row.api, row.unit, row.browser, row.p0.join(', ') || '—']);
  }

  const lines = [
    '| Feature | Cases | Manual | API | Automated: unit/API | Automated: browser | P0 cases not automated |',
    '|---|---:|---:|---:|---:|---:|---|',
    ...rows.map((r) => `| ${r.join(' | ')} |`),
    `| **Total** | ${total.cases} | ${total.manual} | ${total.api} | ${total.unit} | ${total.browser} | ${total.p0.length} |`,
    '',
    `Draft records: ${features.records.filter((r) => r.status === 'draft').length}. Baseline: ${baselineSize(cfg)} paths.`,
  ];
  return lines.join('\n');
}

// ── select ───────────────────────────────────────────────────────────────────

const SELECT_FORMATS = ['ids', 'plan', 'grep'];

// Each filter value may be "P0,P1" and the filter may be given more than once.
function filterValues(flags, name) {
  return (flags[name] ?? []).flatMap((v) => v.split(',')).map((v) => v.trim()).filter(Boolean);
}

// Every case that can be read, in feature order, then file order, with its feature.
function allCases(features) {
  const recordsById = new Map(features.records.map((r) => [r.featureId, r]));
  const out = [];
  for (const f of [...features.caseFiles].sort((a, b) => a.featureId.localeCompare(b.featureId))) {
    const record = recordsById.get(f.featureId);
    const featureTitle = record && !record.fm.error && !isBlank(record.title) ? String(record.title) : null;
    for (const c of casesOf(f)) {
      if (isPlainObject(c) && typeof c.id === 'string' && c.id) out.push({ c, featureId: f.featureId, featureTitle });
    }
  }
  return out;
}

function selectCases(cfg, features, flags) {
  const featureIds = filterValues(flags, 'feature');
  const priorities = filterValues(flags, 'priority');
  const types = filterValues(flags, 'type');
  const roles = filterValues(flags, 'role');
  const tags = filterValues(flags, 'tag');
  const formats = filterValues(flags, 'format');

  for (const p of priorities) if (!PRIORITIES.includes(p)) throw new UsageError(`--priority "${p}" is not a priority. Use P0, P1 or P2.`);
  for (const t of types) if (!CASE_TYPES.includes(t)) throw new UsageError(`--type "${t}" is not a case type. Use manual, api or automated.`);
  if (formats.length > 1) throw new UsageError('Give --format once.');
  const format = formats[0] ?? 'ids';
  if (!SELECT_FORMATS.includes(format)) throw new UsageError(`--format "${format}" is not a format. Use ${SELECT_FORMATS.join(', ')}.`);
  const known = new Set(features.caseFiles.map((f) => f.featureId));
  for (const id of featureIds) {
    if (!known.has(id)) throw new UsageError(`--feature "${id}" has no case file. The features with case files: ${[...known].sort().join(', ') || 'none'}.`);
  }

  // Filters of different kinds combine with AND; the values in one filter, with OR.
  const picked = allCases(features).filter(({ c, featureId }) => {
    if (c.status === 'retired') return false;
    if (featureIds.length && !featureIds.includes(featureId)) return false;
    if (priorities.length && !priorities.includes(c.priority)) return false;
    if (types.length && !types.includes(c.type)) return false;
    if (roles.length && !toList(c.roles).map(String).some((r) => roles.includes(r))) return false;
    if (tags.length && !toList(c.tags).map(String).some((t) => tags.includes(t))) return false;
    return true;
  });

  const filters = [
    ['feature', featureIds],
    ['priority', priorities],
    ['type', types],
    ['role', roles],
    ['tag', tags],
  ].filter(([, v]) => v.length > 0);
  return { picked, format, filters };
}

function escapeCell(v) {
  return isBlank(v) ? '—' : String(v).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

function testPlan(picked, filters) {
  const lines = ['# Test plan', ''];
  const what = filters.length ? filters.map(([k, v]) => `${k} ${v.join(', ')}`).join('; ') : 'none';
  lines.push(`Cases: ${picked.length}. Filters: ${what}.`, '');
  if (picked.length === 0) {
    lines.push('No case matches the filters.');
    return lines.join('\n');
  }
  picked.forEach(({ c, featureId, featureTitle }, i) => {
    if (i === 0 || picked[i - 1].featureId !== featureId) {
      if (i > 0) lines.push('');
      lines.push(`## ${featureTitle ?? featureId} (\`${featureId}\`)`, '', '| ID | Title | Priority | Type | Environment | Result | Notes |', '|---|---|---|---|---|---|---|');
    }
    lines.push(`| ${c.id} | ${escapeCell(c.title)} | ${escapeCell(c.priority)} | ${escapeCell(c.type)} | ${escapeCell(c.environment)} |  |  |`);
  });
  return lines.join('\n');
}

// A pattern that matches a test name containing one of the IDs as a whole ID:
// "\b(?:SIGN-01|SIGN-05)\b" matches "SIGN-01, SIGN-05 The session …" but not "SIGN-010".
function grepPattern(ids) {
  const escaped = ids.map((id) => id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return `\\b(?:${escaped.join('|')})\\b`;
}

function select(cfg, features, flags) {
  const { picked, format, filters } = selectCases(cfg, features, flags);
  if (format === 'plan') {
    console.log(testPlan(picked, filters));
  } else if (format === 'grep') {
    const ids = picked.filter(({ c }) => c.type === 'automated').map(({ c }) => c.id);
    if (ids.length === 0) console.error('qa-check select: no automated case matches the filters, so there is no pattern.');
    else console.log(grepPattern(ids));
  } else {
    for (const { c } of picked) console.log(c.id);
  }
  return 0;
}

// ── index: the data index and I1 ─────────────────────────────────────────────

function textOrNull(v) {
  return isBlank(v) ? null : String(v);
}

function textList(v) {
  return toList(v)
    .filter((x) => !isBlank(x) && typeof x !== 'object')
    .map(String);
}

// The index as the spec (§9) defines it. Every field is always present. Sorted by
// ID, with no time stamp, so the file changes only when a record or a case does.
function buildIndex(cfg, features) {
  const keys = cfg.settings.records.frontmatterKeys;
  const byId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

  const indexed = features.records
    .filter((r) => !r.fm.error)
    .map((r) => {
      const text = frontmatterAsText(r.fm);
      return {
        id: r.featureId,
        title: textOrNull(text[keys.title]),
        version: textOrNull(text[keys.version]),
        status: r.status,
        lastVerified: textOrNull(text[keys.lastVerified]),
        journeys: textList(text[keys.journeys]),
      };
    })
    .sort(byId);
  const featureIds = new Set(indexed.map((f) => f.id));

  const seen = new Set();
  const cases = [];
  for (const { c, featureId, featureTitle } of allCases(features)) {
    if (!featureIds.has(featureId) || seen.has(c.id)) continue; // C3 and C8 report these
    seen.add(c.id);
    cases.push({
      id: c.id,
      title: textOrNull(c.title),
      priority: textOrNull(c.priority),
      type: textOrNull(c.type),
      environment: textOrNull(c.environment),
      roles: textList(c.roles),
      tags: textList(c.tags),
      status: isBlank(c.status) ? 'active' : String(c.status),
      featureId,
      featureTitle,
    });
  }
  cases.sort(byId);

  return `${JSON.stringify({ schemaVersion: INDEX_SCHEMA_VERSION, caseIdPattern: cfg.settings.caseIdPattern, features: indexed, cases }, null, 2)}\n`;
}

function checkIndex(cfg, features, report) {
  const rel = cfg.index.file;
  const path = join(cfg.root, rel);
  if (!existsSync(path)) {
    report.add('I1', rel, 'The data index does not exist. Run "qa-check index" and commit the file.');
    return;
  }
  const onDisk = readText(path).replace(/\r\n/g, '\n');
  if (onDisk !== buildIndex(cfg, features)) {
    report.add('I1', rel, 'The data index is not what "qa-check index" would write: a record or a case changed after it was written. Run "qa-check index" and commit the file.');
  }
}

// Write the index only from records and case files that pass their checks.
function writeIndex(cfg) {
  const features = loadFeatures(cfg);
  const report = new Report();
  checkRecords(cfg, features, report);
  checkCases(cfg, features, report);
  if (report.problems.length > 0) {
    for (const p of report.problems) console.error(`${p.id}  ${p.where}: ${p.message}`);
    console.error('qa-check index: the index was not written. Fix the problems above first.');
    return 1;
  }
  const rel = cfg.index.file;
  const text = buildIndex(cfg, features);
  const path = join(cfg.root, rel);
  const before = existsSync(path) ? readText(path).replace(/\r\n/g, '\n') : null;
  if (before === text) {
    console.log(`qa-check index: ${rel} is current`);
  } else {
    writeFileSync(path, text);
    console.log(`qa-check index: wrote ${rel}`);
  }
  return 0;
}

// ── commit-msg and commit-range: K1–K4 ───────────────────────────────────────
//
// commit-msg runs from the repo's commit-msg hook. It reads the staged files and
// their staged content (git show :<path>), and compares them with HEAD.
// commit-range runs in CI. It reads the combined change of <base>..<head>: <base>
// takes the place of HEAD, and <head> the place of the staged copy.
//
// A change: { root, before, after, files(filter), words }. `before` and `after`
// are revs; an `after` of '' means the index. `words` fit the messages to it.

function stagedChange(root) {
  return {
    root,
    before: 'HEAD',
    after: '',
    files: (filter) => gitOut(root, ['diff', '--cached', '--name-only', '-z', `--diff-filter=${filter}`]).split('\0').filter(Boolean),
    words: {
      subject: 'The commit',
      unchanged: 'is not staged',
      fix: 'Stage it',
      message: 'the commit message',
      caseFile: 'The staged case file',
    },
  };
}

function rangeChange(root, base, head) {
  return {
    root,
    before: base,
    after: head,
    files: (filter) => gitOut(root, ['diff', '--name-only', '-z', `--diff-filter=${filter}`, base, head, '--']).split('\0').filter(Boolean),
    words: {
      subject: `The range ${base}..${head}`,
      unchanged: 'is not changed in the range',
      fix: 'Change it in the range',
      message: 'the message of a commit in the range',
      caseFile: `The case file at ${head}`,
    },
  };
}

// Every file at `rev`; '' means the index.
function filesAt(root, rev) {
  const args = rev === '' ? ['ls-files', '-z'] : ['ls-tree', '-r', '-z', '--name-only', rev];
  return gitOut(root, args).split('\0').filter(Boolean);
}

function gitOut(root, args) {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
}

// The content of `path` at `rev` ("" means the index), or null when it is not there.
function gitShow(root, rev, path) {
  try {
    return gitOut(root, ['show', `${rev}:${path}`]);
  } catch {
    return null;
  }
}

function hasHead(root) {
  try {
    gitOut(root, ['rev-parse', '--verify', '-q', 'HEAD']);
    return true;
  } catch {
    return false;
  }
}

function isMerge(root) {
  const path = gitOut(root, ['rev-parse', '--git-path', 'MERGE_HEAD']).trim();
  return existsSync(resolve(root, path));
}

function isCommit(root, rev) {
  try {
    gitOut(root, ['rev-parse', '--verify', '-q', `${rev}^{commit}`]);
    return true;
  } catch {
    return false;
  }
}

// The message as git will store it: no "#" comment lines, nothing below a scissors line.
function readMessage(file) {
  const lines = readText(file).split(/\r?\n/);
  const cut = lines.findIndex((l) => /^# -+ >8 -+$/.test(l));
  return (cut === -1 ? lines : lines.slice(0, cut)).filter((l) => !l.startsWith('#'));
}

// "<Name>: <subject> — <reason>". The dash may be —, – or -, with a space on each side.
function parseTrailers(lines, name) {
  const re = new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}:\\s*(.+?)\\s+[—–-]\\s+(.*)$`, 'i');
  const out = [];
  for (const line of lines) {
    const m = re.exec(line.trim());
    if (m) out.push({ subject: m[1].trim(), reason: m[2].trim(), line: line.trim() });
    else if (new RegExp(`^${name}:`, 'i').test(line.trim())) out.push({ subject: null, reason: '', line: line.trim() });
  }
  return out;
}

const MIN_REASON = 10;

// Is `subject` excused by a trailer? Returns null when excused, or the reason it is not.
function trailerFor(trailers, subject, name, form, words) {
  const own = trailers.filter((t) => t.subject === subject);
  if (own.length === 0) return `${words.fix}, or add "${name}: ${form} — <reason>" to ${words.message}.`;
  if (own.some((t) => t.reason.length >= MIN_REASON)) return null;
  return `The reason in "${own[0].line}" is too short. Write ${MIN_REASON} or more characters after the dash.`;
}

// The code map at the end of the change. For a staged change, an untracked map on disk counts.
function codeMapAfter(cfg, change) {
  const rel = cfg.settings.codeMap;
  const onDisk = change.after === '' && existsSync(join(cfg.root, rel));
  const text = gitShow(cfg.root, change.after, rel) ?? (onDisk ? readText(join(cfg.root, rel)) : null);
  if (text === null) return [];
  try {
    const data = JSON.parse(text);
    return toList(data?.mappings).map((m) => ({
      source: toList(m?.source).filter((s) => typeof s === 'string'),
      docs: toList(m?.docs).filter((s) => typeof s === 'string'),
    }));
  } catch {
    return []; // qa-check map reports a broken map
  }
}

function featuresDirOf(cfg) {
  return `${cfg.settings.featuresDir.replace(/\/+$/, '')}/`;
}

function isRecordPath(cfg, p) {
  const dir = featuresDirOf(cfg);
  return p.startsWith(dir) && p.endsWith('.md') && !p.slice(dir.length).includes('/') && p !== dir + cfg.settings.records.readme;
}

function isCaseFilePath(cfg, p) {
  const dir = featuresDirOf(cfg);
  return p.startsWith(dir) && p.endsWith(cfg.settings.casesSuffix) && !p.slice(dir.length).includes('/');
}

// K1: changed code needs its records changed too, or a Docs-Reviewed trailer per record.
function checkK1(cfg, change, message, report, notes) {
  const { words } = change;
  const name = cfg.settings.trailers.recordReviewed;
  const trailers = parseTrailers(message, name);
  const staged = change.files('ACMR');
  const stagedSet = new Set(staged);
  const code = staged.filter((f) => !isTestFile(cfg, f) && !isRecordPath(cfg, f) && !isCaseFilePath(cfg, f));
  const mappings = codeMapAfter(cfg, change);

  const needed = new Map(); // record or case file → code that needs it
  for (const m of mappings) {
    const hits = code.filter((f) => matchesAny(f, m.source));
    if (hits.length === 0) continue;
    for (const doc of m.docs) {
      if (!isRecordPath(cfg, doc) && !isCaseFilePath(cfg, doc)) continue;
      if (!needed.has(doc)) needed.set(doc, new Set());
      for (const h of hits) needed.get(doc).add(h);
    }
  }

  for (const [doc, hits] of [...needed].sort(([a], [b]) => a.localeCompare(b))) {
    if (stagedSet.has(doc)) continue;
    const onDisk = change.after === '' && existsSync(join(cfg.root, doc));
    const exists = onDisk || gitShow(cfg.root, change.after, doc) !== null || gitShow(cfg.root, change.before, doc) !== null;
    if (!exists) continue; // the doc exists nowhere; qa-check map reports it (M1)
    const files = [...hits].sort();
    const what = files.length === 1 ? files[0] : `${files[0]} and ${files.length - 1} more`;
    if (isRecordPath(cfg, doc)) {
      const why = trailerFor(trailers, doc, name, doc, words);
      if (why) report.add('K1', doc, `${words.subject} changes ${what}, which maps to this record, but the record ${words.unchanged}. ${why}`);
    } else {
      notes.push(`note: ${words.subject.replace(/^The/, 'the')} changes ${what}, which maps to ${doc}. Check that its cases still hold.`);
    }
  }
}

function parseCaseYaml(text) {
  if (text === null) return { cases: null };
  try {
    const data = parseYaml(text);
    return { cases: isPlainObject(data) && Array.isArray(data.cases) ? data.cases.filter(isPlainObject) : [] };
  } catch (err) {
    return { cases: null, error: err.message.split('\n')[0] };
  }
}

function browserLinks(cfg, c) {
  return splitLinks(c?.automated_by).filter((p) => isBrowserSpec(cfg, p));
}

function sameValue(a, b) {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

// K2: a changed case with a browser link needs its spec changed too, or a Test-Reviewed trailer.
function checkK2(cfg, change, message, report) {
  const { words } = change;
  const name = cfg.settings.trailers.testReviewed;
  const trailers = parseTrailers(message, name);
  const stagedWithDeletes = change.files('ACMRD');
  const stagedSet = new Set(stagedWithDeletes);

  for (const file of stagedWithDeletes.filter((f) => isCaseFilePath(cfg, f))) {
    const before = parseCaseYaml(gitShow(cfg.root, change.before, file)).cases;
    if (!before) continue; // a new case file, or one that did not parse before the change
    const after = new Map((parseCaseYaml(gitShow(cfg.root, change.after, file)).cases ?? []).map((c) => [c.id, c]));

    for (const old of before) {
      const now = after.get(old.id);
      if (!now) continue; // removed or moved: K4 decides
      const linksBefore = browserLinks(cfg, old);
      const linksNow = browserLinks(cfg, now);
      if (linksBefore.length === 0 && linksNow.length === 0) continue;
      const changed = ['title', 'preconditions', 'steps'].filter((k) => !sameValue(old[k], now[k]));
      const unlinked = linksBefore.filter((l) => !linksNow.includes(l));
      if (changed.length === 0 && unlinked.length === 0) continue;

      const specs = [...new Set([...linksBefore, ...linksNow])].sort();
      const unstaged = specs.filter((s) => !stagedSet.has(s));
      if (unstaged.length === 0) continue;
      const why = trailerFor(trailers, String(old.id), name, String(old.id), words);
      if (why) {
        const what = [...changed.map((k) => `its ${k}`), ...(unlinked.length ? ['its browser link'] : [])].join(', ');
        report.add('K2', `${file} ${old.id}`, `${words.subject} changes ${what}, but the linked test ${unstaged.join(', ')} ${words.unchanged}. ${why}`);
      }
    }
  }
}

// K3: the baseline after the change holds no path that the baseline before it does not.
function checkK3(cfg, change, report) {
  const rel = cfg.settings.baseline;
  if (!change.files('ACMR').includes(rel)) return;
  const old = parseBaseline(gitShow(cfg.root, change.before, rel) ?? '');
  if (old.error) return; // a first baseline, or none that can be read: nothing to compare with
  const now = parseBaseline(gitShow(cfg.root, change.after, rel));
  if (now.error) {
    report.add('K3', rel, `${now.error}, so K3 cannot check that the baseline only shrinks. Fix it.`);
    return;
  }
  const instead = { unmapped: 'Map the file to a record instead', unlinkedSpecs: 'Start the title of each of its tests with the ID of the case it proves instead' };
  for (const list of ['unmapped', 'unlinkedSpecs']) {
    const had = new Set(old[list]);
    for (const p of now[list].filter((q) => !had.has(q)).sort()) {
      report.add('K3', rel, `${change.words.subject} adds ${p} to "${list}". The baseline only shrinks: remove the path. ${instead[list]}.`);
    }
  }
}

function caseIdsIn(cfg, rev) {
  const files = filesAt(cfg.root, rev);
  const ids = new Map(); // id → file
  const unreadable = [];
  for (const f of files.filter((p) => isCaseFilePath(cfg, p))) {
    const { cases, error } = parseCaseYaml(gitShow(cfg.root, rev, f));
    if (error) unreadable.push({ file: f, error });
    for (const c of cases ?? []) if (typeof c.id === 'string' && !ids.has(c.id)) ids.set(c.id, f);
  }
  return { ids, unreadable };
}

// K4: no change removes a case ID that exists before it.
function checkK4(cfg, change, report) {
  const { words } = change;
  const before = caseIdsIn(cfg, change.before);
  const after = caseIdsIn(cfg, change.after);
  for (const u of after.unreadable) {
    report.add('K4', u.file, `${words.caseFile} is not valid YAML (${u.error}), so K4 cannot check that no case was removed. Fix the syntax.`);
  }
  const unreadable = new Set(after.unreadable.map((u) => u.file));
  for (const [id, file] of [...before.ids].sort(([a], [b]) => a.localeCompare(b))) {
    if (after.ids.has(id) || unreadable.has(file)) continue;
    report.add('K4', `${file} ${id}`, `${words.subject} removes the case ${id}. Cases are never deleted: restore it and set "status: retired" on it instead.`);
  }
}

function printCoupling(label, report, notes, blocked) {
  for (const n of notes) console.log(n);
  if (report.problems.length === 0) {
    console.log(`qa-check ${label}: OK`);
    return 0;
  }
  for (const p of report.problems) console.error(`${p.id}  ${p.where}: ${p.message}`);
  const n = report.problems.length;
  console.error(`qa-check ${label}: ${blocked}${n} problem${n === 1 ? '' : 's'}.`);
  return 1;
}

function commitMsg(cfg, messageFile) {
  if (isMerge(cfg.root)) {
    console.log('qa-check commit-msg: merge commit; skipped');
    return 0;
  }
  const report = new Report();
  const notes = [];
  const change = stagedChange(cfg.root);
  const message = readMessage(messageFile);
  checkK1(cfg, change, message, report, notes);
  if (hasHead(cfg.root)) {
    checkK2(cfg, change, message, report);
    checkK3(cfg, change, report);
    checkK4(cfg, change, report);
  }
  return printCoupling('commit-msg', report, notes, 'commit blocked, ');
}

// K1–K4 over the combined change of <base>..<head>. A trailer in the
// message of any commit in the range counts. Merge commits are skipped.
function commitRange(cfg, base, head) {
  for (const rev of [base, head]) {
    if (rev.startsWith('-') || !isCommit(cfg.root, rev)) {
      throw new UsageError(`"${rev}" is not a commit in this repo. In CI, fetch the full history (actions/checkout with fetch-depth: 0).`);
    }
  }
  const commits = gitOut(cfg.root, ['rev-list', '--no-merges', `${base}..${head}`]).split('\n').filter(Boolean);
  if (commits.length === 0) {
    console.log(`qa-check commit-range: no commits to check in ${base}..${head} (none, or only merge commits); skipped`);
    return 0;
  }
  const message = gitOut(cfg.root, ['log', '--no-merges', '--format=%B', `${base}..${head}`]).split(/\r?\n/);
  const report = new Report();
  const notes = [];
  const change = rangeChange(cfg.root, base, head);
  checkK1(cfg, change, message, report, notes);
  checkK2(cfg, change, message, report);
  checkK3(cfg, change, report);
  checkK4(cfg, change, report);
  return printCoupling('commit-range', report, notes, '');
}

// ── CLI ──────────────────────────────────────────────────────────────────────

const CHECKS = {
  records: checkRecords,
  cases: checkCases,
  map: checkMap,
  links: checkLinks,
  index: checkIndex,
};

function runChecks(cfg, names) {
  const features = loadFeatures(cfg);
  const report = new Report();
  for (const n of names) CHECKS[n](cfg, features, report);
  return report;
}

function printReport(label, report) {
  if (report.problems.length === 0) {
    console.log(`qa-check ${label}: OK`);
    return 0;
  }
  for (const p of report.problems) console.error(`${p.id}  ${p.where}: ${p.message}`);
  const n = report.problems.length;
  console.error(`qa-check ${label}: ${n} problem${n === 1 ? '' : 's'}.`);
  return 1;
}

// The options each command takes, besides --root. A value option takes the next argument.
const VALUE_OPTIONS = { select: ['feature', 'priority', 'type', 'role', 'tag', 'format'] };
const SWITCH_OPTIONS = { index: ['check'], baseline: ['write'] };

function parseArgs(argv) {
  const opts = { command: null, args: [], flags: {}, root: process.cwd() };
  const options = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--root') {
      if (!argv[i + 1]) throw new UsageError('--root needs a directory.');
      opts.root = resolve(argv[++i]);
    } else if (argv[i].startsWith('--')) {
      options.push({ name: argv[i].slice(2), value: argv[i + 1], at: i });
      if (argv[i + 1] !== undefined && !argv[i + 1].startsWith('--')) i++;
    } else if (!opts.command) opts.command = argv[i];
    else opts.args.push(argv[i]);
  }
  const values = VALUE_OPTIONS[opts.command] ?? [];
  const switches = SWITCH_OPTIONS[opts.command] ?? [];
  for (const o of options) {
    if (switches.includes(o.name)) {
      // A switch takes no value: give back an argument it took by mistake.
      if (o.value !== undefined && !o.value.startsWith('--')) opts.args.push(o.value);
      opts.flags[o.name] = [];
    } else if (values.includes(o.name)) {
      if (o.value === undefined || o.value.startsWith('--')) throw new UsageError(`--${o.name} needs a value.`);
      (opts.flags[o.name] ??= []).push(o.value);
    } else {
      throw new UsageError(`Unknown option "--${o.name}"${opts.command ? ` for ${opts.command}` : ''}. ${USAGE}`);
    }
  }
  const want = { 'commit-msg': 1, 'commit-range': 2 }[opts.command] ?? 0;
  if (opts.args.length > want) throw new UsageError(`Unexpected argument "${opts.args[want]}".`);
  return opts;
}

const USAGE = 'Usage: node scripts/qa-check.mjs <records|cases|map|links|coverage|all|select [options]|index [--check]|baseline [--write]|commit-msg <file>|commit-range <base> <head>> [--root <dir>]';

function main(argv) {
  const opts = parseArgs(argv);
  if (!opts.command) throw new UsageError(USAGE);
  const cfg = loadConfig(opts.root);
  switch (opts.command) {
    case 'records':
    case 'cases':
    case 'map':
      return printReport(opts.command, runChecks(cfg, [opts.command]));
    case 'links':
      if (!cfg.automation.enabled) {
        console.log('qa-check links: the automation module is off; nothing to check');
        return 0;
      }
      return printReport('links', runChecks(cfg, ['links']));
    case 'all':
      return printReport('all', runChecks(cfg, ['records', 'cases', 'map', ...(cfg.automation.enabled ? ['links'] : []), ...(cfg.index.enabled ? ['index'] : [])]));
    case 'coverage':
      console.log(coverage(cfg, loadFeatures(cfg)));
      return 0;
    case 'select':
      return select(cfg, loadFeatures(cfg), opts.flags);
    case 'index':
      if (opts.flags.check) return printReport('index', runChecks(cfg, ['records', 'cases', 'index']));
      return writeIndex(cfg);
    case 'baseline':
      return baseline(cfg, opts.flags);
    case 'commit-msg':
      if (opts.args.length === 0) throw new UsageError('commit-msg needs the commit message file: the hook\'s $1.');
      if (!existsSync(opts.args[0])) throw new UsageError(`The commit message file ${opts.args[0]} does not exist.`);
      return commitMsg(cfg, resolve(opts.args[0]));
    case 'commit-range':
      if (opts.args.length < 2) throw new UsageError('commit-range needs two commits: <base> <head>. In CI, <base> is the merge base with the target branch.');
      return commitRange(cfg, opts.args[0], opts.args[1]);
    default:
      throw new UsageError(`Unknown command "${opts.command}". ${USAGE}`);
  }
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (err) {
  console.error(`qa-check: ${err instanceof UsageError ? err.message : err.stack}`);
  process.exitCode = 1;
}
