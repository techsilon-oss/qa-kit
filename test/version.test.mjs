// The plugin's version (DEC-021). Claude Code updates an installed plugin only
// when the version string in .claude-plugin/plugin.json changes, so every merge
// to main changes it. These tests keep the places that state it in step.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const plugin = JSON.parse(read('.claude-plugin/plugin.json'));
const pkg = JSON.parse(read('package.json'));
const marketplace = JSON.parse(read('.claude-plugin/marketplace.json'));

test('plugin.json sets a version: 0.1.0-pre.N before 0.1.0, then semver', () => {
  assert.match(plugin.version, /^\d+\.\d+\.\d+(-pre\.\d+)?$/);
});

test('package.json has the same version as plugin.json', () => {
  assert.equal(pkg.version, plugin.version);
});

test('the marketplace entry sets no version: plugin.json would win without a warning', () => {
  for (const entry of marketplace.plugins) assert.equal(entry.version, undefined);
});

test('CHANGELOG.md has a heading for the version', () => {
  const escaped = plugin.version.replace(/\./g, '\\.');
  assert.match(read('CHANGELOG.md'), new RegExp(`^## ${escaped} — \\d{4}-\\d{2}-\\d{2}$`, 'm'));
});
