# Changelog

All notable changes to QA Kit. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). QA Kit uses semantic versioning. Before 1.0, a change to a file format, a check ID or a manifest key is a minor version.

## Unreleased

### Added

- Dependabot (`.github/dependabot.yml`): weekly updates for the dev dependencies and the actions, aimed at `dev`. The `PRIVATE_TERMS` secret is now also a Dependabot secret; the README shows how to set both.
- CI tests Node 22, 24 and 26: every supported Node LTS line.

### Spec changes

- **Node (§17):** the minimum Node is the oldest supported LTS line, and CI tests every supported LTS line, as the kit standard says. Node 22 reaches its end of life on 2027-04-30.

## 0.1.0-pre.1 — 2026-12-10

The first release on `main`: the checks, `/qa-init` and `/qa-doctor`. The authoring skills come in Phase 5; 0.1.0 is the release that has them. Until then each merge to `main` is the next `0.1.0-pre.N`.

### Added

- `docs/SPEC.md`: the QA Kit specification v0.1. It is the only source of truth for the spec.
- Repo skeleton: README, MIT license (Techsilon LLC), Claude Code plugin and marketplace manifests, `package.json` (dev dependency `yaml` 2.9.1).
- `scripts/check-private-terms.mjs`: blocks private terms in tracked files and commit messages. Whole-word, case-insensitive matching. Runs in `npm test`, in the `pre-commit` and `commit-msg` hooks, and in CI.
- `npm install` points git at `.githooks/` (the `prepare` script).
- `qa-check` (vendored template at `skills/qa-init/templates/scripts/qa-check.mjs`): `records` (R1–R5), `cases` (C1–C8), `map` (M1–M3), `coverage`, `all`. A passing fixture repo and a failing fixture for every check ID under `test/fixtures/`.
- `qa-check commit-msg <file>`: commit-time coupling K1, K2 and K4, for the repo's `commit-msg` hook. Tests build real git repos, and one runs `git commit` through an installed hook.
- `qa-check links`: L1–L6, browser tests ↔ cases. `qa-check all` runs it when the automation module is on.
- `skills/qa-init/templates/docs/features/README.md`: how to write a record and a case file, the writing rules, the layer rule, linking and tiers, the rules for reliable browser tests, and the commit trailers.
- CI workflow: runs on every push and on pull requests from forks; Node 22 and 24; private-terms check from the `PRIVATE_TERMS` secret, then `npm test`.
- CI runs `claude plugin validate` on the plugin and the marketplace manifests, with Claude Code pinned at 2.1.312 as in govkit and docs-kit.
- README section "Maintaining the private-terms guard".
- Plugin manifests checked with `claude plugin validate --strict`. The marketplace entry no longer repeats `version`; `plugin.json` holds it.
- govkit guardrails for this repo (`govkit.json`, govkit 0.5.0): `CLAUDE.md`, the trackers `docs/PROJECT-HUB.md` and `docs/PRIORITY-ROADMAP.md`, the release gate, the pre-push hook, doc-sync and docs-sync-check. Branch flow `dev` → `main`. Status moved from the README to the trackers.

- Phase 3c in `qa-check`:
  - R6: a value token `{{value:<key>}}` names a key that the values file (`settings.values.file`) does not have. Tokens in code blocks are not checked.
  - C9: a case with a tag from `settings.tagRules` has a lower priority than the rule requires.
  - C10: a role or an environment that is not in `settings.allowed`. An empty list allows any value.
  - `qa-check select`: filters `--feature`, `--priority`, `--type`, `--role`, `--tag`; formats `ids`, `plan` (a Markdown test plan) and `grep` (a pattern that matches whole case IDs).
  - `qa-check index`: writes the data index (schema version 1) from records and cases that pass their checks. `index --check` fails with I1 when the file is not current. `all` runs it when `modules.index.enabled` is true.
  - `modules.automation.reader` (default `playwright`). A reader that is not built is a usage error.
  - A passing and a failing fixture for R6, C9, C10 and I1, and tests for `select` and `index`.

- Phase 4, the parts that do not need the Playwright starter:
  - The baseline: M3 skips paths in `unmapped`, and L1 skips spec files in `unlinkedSpecs`. M4 reports a stale entry, or a baseline file that cannot be read. `qa-check commit-msg` runs K3: the staged baseline may not add a path.
  - `qa-check commit-range <base> <head>`: K1, K2 and K4 over the combined change of a range. A trailer in any commit of the range counts; merge commits are skipped. Tests include a commit made with `--no-verify` that the range then catches.
  - `qa-doctor.mjs` (vendored template): OK, SKIPPED, MISSING and PLANNED for each module and companion; what is installed but not declared; the draft count, the baseline size and the example feature as findings; `--ci`; `config`. Node built-ins only.
  - Templates for `/qa-init`: `qa-kit.json`, and the CI workflow `.github/workflows/qa-kit.yml`, which runs `qa-check all` and then `commit-range` over the right range. Tests run the workflow's range step with bash in real git repos.
  - Tests remove their temp repos with retries, and a folder that Windows still holds no longer fails a test.
- `qa-check commit-range` also runs K3: the baseline at `<head>` may not hold a path that the baseline at `<base>` does not.
- Phase 3b, the Playwright starter (templates for `/qa-init`): `playwright.config.ts`; `e2e/support/accounts.ts` (project file: the test accounts and `signIn()`); `e2e/auth.setup.ts`; `e2e/support/test.ts` (the `account` option and the `cleanup` fixture); `e2e/support/cleanup.ts` (`Cleanup` and the environment guard; project file: `deleteTestData()` and `ALLOWED_CLEANUP_HOSTS`); `e2e/.auth/.gitignore`; and the example feature: `docs/features/example.md` (a draft), `example.cases.yaml` and `e2e/smoke/example.spec.ts`.
  - Unit tests for `Cleanup` (order, every step runs, the report, the guard before any step) and for the guard, the target URL and `pathIs`. A test shows that the example feature passes `qa-check all` and that the doctor reports it.
  - Dev dependencies `@playwright/test` 1.66.0, `typescript` 7.0.2 and `@types/node` 22.20.8. `npm run typecheck:templates` type-checks the templates; CI and the release gate run it.
  - The records README explains how to start signed in and clean up.
- `yaml` is built into the vendored `qa-check.mjs`, so a repo needs only Node 22 and git: no `package.json` and no `npm install`.
  - The readable source moved to `src/qa-check.mjs`. `npm run build` (`scripts/build-qa-check.mjs`, esbuild 0.28.2, a pinned dev dependency) writes the vendored file. Its header names the `yaml` version and carries the `yaml` licence notice.
  - `npm test` fails when the vendored file does not match a fresh build, imports anything but Node built-ins, or does not run in a repo with no `node_modules`.
  - The CI workflow template no longer runs `npm ci`.
  - The doctor no longer asks for the `yaml` package. It asks for `package.json` and its `qa:check` and `qa:doctor` scripts only when the repo has a `package.json`. A hook or CI step that runs an npm script counts only when `package.json` defines that script.
- `/qa-init` (`skills/qa-init/SKILL.md`) and its installer `skills/qa-init/qa-init.mjs` (`plan` writes nothing; `apply`). The skill looks at the repo and asks up to five questions with defaults; the installer creates missing files, merges `package.json` scripts, never overwrites, and is safe to run again. It writes the hook (in `core.hooksPath`, husky's `.husky/`, or `.githooks/`), a `.gitattributes` line that keeps the hook LF, the CI workflow (or, for another CI, the steps to add), the Playwright starter and example feature, Playwright's output in `.gitignore`, the `govkit.json` guardrail, and last the baseline. It lists what it leaves to the user as next steps. Tests run it in real git repos.
- `/qa-doctor` (`skills/qa-doctor/SKILL.md`): runs the doctor, explains each MISSING part with its fix, and compares the repo's copies of the scripts with the plugin's.
- `qa-check baseline [--write]`: prints the baseline the repo needs now (M3 and L1, from the tracked files); `--write` creates `qa-baseline.json` and never replaces it.
- The doctor finds a husky hook: with `core.hooksPath` set to `.husky/_`, it reads `.husky/commit-msg`.

### Fixed

- `qa-check` reads `qa-kit.json` and the code map correctly when an editor saved them with a byte order mark. (Some Windows editors do; `JSON.parse` rejects it.)

### Spec changes (from the first draft of v0.1)

- **Scope (§2):** where QA Kit works (any language; Node 22 and git as tools; a reader for each test tool), the chain and the owner of each link, the core and the modules with the version each ships in, and what QA Kit does not do.
- **Relation to other kits (§3):** docs-kit; QA Kit and govkit's doc-sync share the map and never check the same file; outside services go through adapters.
- **Vocabulary (§4):** "Adapter" now means the part that talks to an outside service. The repo's starter files are now "project files". New terms: reader, data index, view, value token, journey.
- **Records (§5.2):** optional `journeys`; value tokens `{{value:<key>}}` and the values file; new check R6.
- **Cases (§5.3):** allowed roles and environments (C10); tag rules that require a priority (C9).
- **Manifest (§5.4):** `modules.automation.reader` replaces `runner`; modules `index`, `results`, `documents`, `testManager`; settings `allowed`, `tagRules`, `values`.
- **New:** `qa-check select` (§6.6); readers for other test tools (§8.5); the data index module and I1 (§9); the results module (§10); the documents module (§11); test-manager adapters, Qase first, then Azure Test Plans (§12).
- Sections 9–14 are now 13–18. Security scans are no longer a QA Kit companion (§16). Open question on shipping `qa-check.mjs` with `yaml` built in (§17). Roadmap updated (§18).
- **Phase 4 details:** the layout lists `qa-baseline.json` and the CI workflow (§5.1). M4 also fails on a baseline file that cannot be read (§6.3). The CI workflow's `QA_TARGET_BRANCH`, a push with no previous tip, a missing target branch, and the full-history checkout (§7.1).
- **Playwright starter (§8.4):** `accounts.ts` also holds `signIn()`; `e2e/.auth/.gitignore` keeps sessions out of git; the environment guard (`E2E_CLEANUP_URL`, `ALLOWED_CLEANUP_HOSTS`, checked before the first step, skipped when a test has no cleanup steps); kit code and project code in one file, the project part on top.
- **`yaml` built in (§2.1, §17):** `qa-check.mjs` ships as one file with `yaml` built in, so a repo needs no `package.json`. The source is `src/qa-check.mjs`; `npm run build` makes the vendored file, and `npm test` checks that it matches.
- **`qa-check baseline` (§6.7, new):** prints or, once, writes the baseline. `/qa-init` uses it (§6.3).
- **What `/qa-init` writes (§13.2, new):** every path and its rule; `/qa-init` never changes git config. The code map it creates is empty (was: an example mapping) (§6.3).
- **husky (§14.1):** the doctor reads `.husky/commit-msg` when `core.hooksPath` is `.husky/_`.
- **The doctor without npm (§14.1):** core no longer needs the `yaml` package. It needs `package.json` and its `qa:check` and `qa:doctor` scripts only when the repo has a `package.json`. A hook or CI step that runs `qa:commit-msg`, `qa:check` or `qa:commit-range` counts only when `package.json` defines that script.
- **K3 in CI:** `commit-range` runs K1–K4, K3 included, so a baseline that grows through `--no-verify` or the web editor is caught. The conformance rule now asks for K1–K4 in CI. (§7.1, §15) The doctor: what each module needs when on, where it finds the hook and the CI files, companions (`issue` may be `null`), what counts as installed but not declared, and the findings; `--ci` also fails without `qa-kit.json` (§14.1).

- **Baseline:** `qa-baseline.json` holds two sorted lists, `unmapped` (code paths, for M3) and `unlinkedSpecs` (spec files, for L1). K3 blocks growth of either list. M4 reports stale entries in either list. (§6.3, §7)
- **L1:** a linked file is every file that matches `specGlob`, is not under `unlinkedDirs`, and is not in `unlinkedSpecs`. New spec files must be linked from their first commit. (§8.2)
- **M2:** skips draft and retired records. (§6.3)
- **M3:** checks tracked files (`git ls-files`). (§6.3)
- **K1:** blocks only when a record (`.md`) in the mapping is not staged; the `Docs-Reviewed` trailer applies per record. An unstaged case file in the mapping gets a reminder, not a block. (§7)
- **K4 (new):** blocks a commit that removes a case ID that exists at `HEAD`. Cases are retired, never deleted. A case may move between case files. (§5.3, §7)
- **Case type:** `api` means a call run by hand. An API test run by a tool is `automated`, with `automated_by` naming the test file. (§4)
- **Coverage:** the column "Automated: unit" is renamed "Automated: unit/API". "P0 cases not automated" also lists P0 cases of type `api`. (§6.4)
- **R4:** headings are compared after trimming, with straight and curly apostrophes treated as equal. (§5.2)
- **Node:** the minimum is Node 22 (was 20, which reached end of life in April 2026). (§17)
- **Clarified while building the checks:** a record that does not parse fails R1; a case file that does not parse fails C7; a missing or invalid code map fails M1. C5 skips retired cases. M2 means "no mapping that names the record matches a tracked file". M3 counts a mapping to a record of any status. Glob rules spelled out (`?` is literal); `mustMap` and `mustMapExceptions` are globs; QA Kit reads only map entries inside `featuresDir`. Coverage skips retired cases and marks retired records and case files with no record. (§6.1–§6.4)
- **C8 (new):** a case file has no matching record. (§6.2)
- **`automated_by` for `api` cases:** still required. It says how to run the check by hand: the script, the request file, or a short description. (§5.3)
- **Test files:** one setting, `testFilePatterns` (default `*.test.*`, `*.spec.*`, matched against the file name), shared by M3 and K1. M3 now skips test files. (§5.4, §6.3, §7)
- **Baseline meaning:** `unmapped` holds code with no record at all. A path leaves it as soon as it maps to a record of any status, so `/qa-discover` shrinks it when it writes drafts. Verification is tracked by the draft count: `/qa-record` makes a draft active and the draft count falls. (§6.3, §13, §13.1)
- **Clarified while building commit-time coupling:** trailer syntax (the dash may be —, – or -; comment lines and a scissors line are not part of the message); records and case files are not code for K1; K1 reads the staged code map and only feature docs inside `featuresDir`; when K2 counts a case as linked, what triggers it, and that every linked spec must be staged; K4 blocks on a staged case file that does not parse; known limit with `git commit --amend`. (§7)
- **CI mode for commit coupling (planned for Phase 4):** `qa-check commit-range <base> <head>` runs K1, K2 and K4 over the combined change of a range, so commits that skipped the hook (web editor, no hooks installed, `--no-verify`) are still checked. A trailer in any commit message in the range counts; merge commits are skipped. The CI workflow template runs it on every push and pull request. Conformance now includes it. (§7.1, §15)
- **Clarified while building the link checks:** L3 also fails for a retired case; L4 applies to automated cases (L3 covers the rest); L5 and L6 skip retired cases; how the checker reads spec files (tracked files, comments and strings skipped, title quoting, the ID separators), with its known limit. (§8.2)
- **The example feature (planned for Phase 3b and 4):** `/qa-init` asks whether to install an example draft record, its case file and a linked spec (default yes), so `qa-check all` passes on a fresh install and the whole chain is shown. The doctor reports "example feature still present" as a finding until it is removed. (§8.4, §13, §14.1)
- **Type-checked templates (planned for Phase 3b):** this repo adds `@playwright/test` and `typescript` as dev dependencies, and CI type-checks every TypeScript template. (§8.4)
