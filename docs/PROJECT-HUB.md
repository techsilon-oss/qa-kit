# qa-kit — Project Hub

> The single source of truth for current state, decisions, and session-to-session context. `/sdlc status` reads this file. Keep it current — a stale hub poisons the next session's context.

Last checked: 2026-12-10

## Current Status

- **Stage:** pre-release. v0.1 is being built in phases on `dev`. The first release, `0.1.0-pre.1`, goes to `main` with the next `dev` → `main` PR. Nothing is tagged.
- **Health:** run `npm test` for the test results, and see the latest CI run with `gh run list --branch dev --limit 1`. `claude plugin validate .` checks the plugin manifests; CI runs it.
- **Done:** Phases 0–4a. The spec ([`SPEC.md`](SPEC.md)), the private-terms guard and CI; `qa-check` with `records`, `cases`, `map` (with the baseline), `links`, `coverage`, `all`, `select`, `index`, `commit-msg` and `commit-range`; `qa-doctor`; the templates `docs/features/README.md`, `qa-kit.json`, the CI workflow, and the Playwright starter with the example feature. [`CHANGELOG.md`](../CHANGELOG.md) lists every addition and every spec change.
- **Now:** Phase 4b is built: `yaml` in `qa-check.mjs`, the doctor without npm, `/qa-init`, `/qa-doctor` and `qa-check baseline`. Next: the `dev` → `main` PR. The icon is deferred (see [`PRIORITY-ROADMAP.md`](PRIORITY-ROADMAP.md)).

## Key Decisions Log

> Format: **Date · Decision · Why · Status**. Spec changes are listed in full in `CHANGELOG.md`; this log keeps the decisions and their reasons.

### DEC-001: The repo's spec is the only source of truth
2026-10-27 · `docs/SPEC.md` defines formats, check IDs and behaviour. Every spec change is logged in `CHANGELOG.md`. · One place to look; the build plan outside the repo is not authoritative. · Active

### DEC-002: Private-terms guard, whole-word, from a local list and a CI secret
2026-10-27 · `.private-terms` (git-ignored, master copy) and the `PRIVATE_TERMS` secret (for CI). Whole-word, case-insensitive. CI fails when the secret is missing. · The repo is public; a guard that turns itself off when its list is missing checks nothing. Whole-word, so a short term does not match inside other words. · Active

### DEC-003: The baseline has two lists and means "no record at all"
2026-10-27 · `qa-baseline.json` holds `unmapped` (for M3) and `unlinkedSpecs` (for L1). A path leaves `unmapped` as soon as it maps to any record, a draft included. Verification is tracked by the draft count. · Adoption must not fail on day one, and no new spec file may escape L1. · Active; built in Phase 4a (`/qa-init` writes it in 4b)

### DEC-004: K1 blocks per record; a case file gets a reminder
2026-10-27 · K1 blocks when a mapped record is not staged (one `Docs-Reviewed` trailer per record). An unstaged case file prints a note. K2 still guards tests. · Blocking on every case file would push people to trailers by habit. · Active

### DEC-005: Cases are never deleted (K4)
2026-10-27 · A commit that removes a case ID existing at `HEAD` is blocked; retire with `status: retired`. With C3, an ID never comes back. · Case IDs are stable references from tests and issues. · Active

### DEC-006: Test files are one shared setting
2026-10-27 · `testFilePatterns` (file-name globs) marks test files for both M3 and K1. · One meaning, one setting. · Active

### DEC-007: `automated_by` stays required for `api` cases
2026-10-27 · For an `api` case it says how to run the check by hand. An API test a tool runs is `automated`. · Every non-manual case says what runs it. · Active

### DEC-008: C8 — a case file needs a matching record
2026-10-27 · Added to the spec and built. · Closes the reverse of R5. · Active

### DEC-009: CI mode for commit coupling
2026-10-27 · `qa-check commit-range <base> <head>` runs K1, K2 and K4 in CI. · The hook does not run for web-editor commits, machines without hooks, or `--no-verify`. · Active; built in Phase 4a

### DEC-010: The starter ships an example feature, and templates are type-checked
2026-10-27 · `/qa-init` offers an example draft record, case file and linked spec (default yes); the doctor reports it until removed. This repo type-checks the TypeScript templates in CI. · A linked example test needs a case that exists; a template that does not compile must not ship. · Active; built in Phases 3b and 4

### DEC-011: Node 22 minimum
2026-10-27 · Node 22 or later; CI on Node 22 and 24. · Node 20 reached end of life in April 2026. · Active

### DEC-012: Branch flow dev → main; status in govkit's trackers
2026-10-27 · `dev` is the working branch, created at the tip of the first feature branch. The first PR (#1) was closed, because its commits were already on `dev`. A `dev` → `main` PR follows Phase 4b. Status lives here and in the roadmap; the README links to it. · Matches govkit's flow; one source of truth for status. · Active

### DEC-013: Guardrails skipped until they apply
2026-10-27 · `supabase-account` is skipped (this repo uses no Supabase). `versioning` is skipped until v0.1.0 (pre-release). Both reasons are recorded in `govkit.json`. · A skipped guardrail is a recorded decision, not a gap. · Active

### DEC-021: Every merge to `main` changes the version; `0.1.0-pre.N` until 0.1.0
2026-12-10 · The first release on `main` is `0.1.0-pre.1`. Each later merge to `main` is the next `0.1.0-pre.N`, until Phase 5 ships and the version is `0.1.0`; after that, semver. `plugin.json`, `package.json` and a `CHANGELOG.md` heading agree, and a test checks it. The marketplace entry sets no version. · Claude Code updates an installed plugin only when its version string changes, so a fixed `0.1.0` would leave users on their first copy. Spec §2 puts the authoring skills in v0.1, so the release without them is a pre-release. Claude Code does not check the string against semver. · Active

### DEC-020: `CLAUDE.md` stays at the root; CI runs `plugin validate` without `--strict`
2026-12-10 · `claude plugin validate .` warns that `CLAUDE.md` at the plugin root is not loaded as project context. The file stays: it is for working on qa-kit, not for users of the plugin, which is what the warning confirms. CI runs `plugin validate` on the plugin and the marketplace manifests, with Claude Code pinned at 2.1.312, as govkit and docs-kit do. · govkit and docs-kit have the same layout and the same warning, and govkit's doctor expects `CLAUDE.md` at the root. Moving the plugin into a subfolder to silence one warning would make qa-kit unlike its siblings. · Active

### DEC-019: `/qa-init` is a skill over an installer script
2026-12-10 · The skill looks and asks; `skills/qa-init/qa-init.mjs` writes (`plan`, `apply`), and `qa-check baseline --write` writes the baseline. It never changes git config: turning on `.githooks/` is a next step. It asks no case ID pattern (the example feature's `EXMP` IDs need the default) and leaves the test accounts as placeholders to edit. The code map it creates is empty. · Spec §13 asks for thin skills whose work also runs in a terminal and CI, and a script can be tested. Setting `core.hooksPath` would silently stop hooks in `.git/hooks`. · Active

### DEC-018: `yaml` is built into `qa-check.mjs`
2026-12-10 · The vendored `qa-check.mjs` is one file with the `yaml` package built in, made by a build step from the readable source in `qa-kit`; CI checks that it matches. Built in Phase 4b: the source is `src/qa-check.mjs`, `npm run build` uses esbuild. · A Java, .NET or Python repo then needs only Node, as spec §2.1 promises, with no `package.json`. The same pattern as a bundled JavaScript GitHub Action. · Active

### DEC-017: The Phase 3b gate passed
2026-12-10 · The sign-in and cleanup pattern of the starter has passed signed-in runs in a real repo: every test account signs in with `E2E_REQUIRE_ACCOUNTS=true`, and the suite passes. The owner confirmed it. · The gate kept an untried pattern from being copied into other repos. · Done

### DEC-016: CI runs K3 too
2026-12-10 · `qa-check commit-range` runs K1–K4. · Without K3 in CI, a baseline could grow through `--no-verify` or the web editor, and only review would notice. · Active

### DEC-015: Scope, core and modules (spec update of 2026-12-10)
2026-12-10 · QA Kit is QA traceability. The core is always on. The automation, data index, results, documents and test-manager modules are opt-in. The data index is a versioned contract for other tools. Test-manager adapters only copy cases out. A reader for each test tool links tests, so the core works in any language. · The owner approved the scope and its exclusions (spec §2.4). · Active

### DEC-014: govkit's provenance comments stay; qa-kit keeps its exception
2026-10-27 · Provenance comments in govkit's templates and README stay as they are. qa-kit vendors `scripts/sdlc-docs.mjs` with a comment-only change that removes repository names, recorded as a permanent exception in `govkit.json`. · Owner decision. · Active

## Session Handoff

### Session 2 — 2026-12-10 — Spec update, Phase 3c
- **Shipped:** the spec update (PR #4): scope, core and modules, data index, results, documents and test-manager adapters. Phase 3c: R6, C9, C10, `select`, `index` and I1.
- **State:** tests and CI green on the Phase 3c branch.
- **Next:** Phase 3b is still gated on the owner, and Phase 4 starts after it. Ask the owner whether Phase 4's parts that do not need the starter (manifest, doctor, `commit-range`) may start first.
- **Then:** the owner OK'd it. Phase 4a shipped on its own branch, stacked on the Phase 3c branch: the baseline (M3 and L1 honour it, M4, K3), `commit-range`, `qa-doctor`, and the `qa-kit.json` and CI workflow templates. The owner decided that `commit-range` also runs K3 (DEC-016). The owner then decided to build `yaml` into `qa-check.mjs` (DEC-018) and confirmed the Phase 3b gate (DEC-017). Phase 3b shipped: the Playwright starter and the example feature, type-checked in CI against `@playwright/test` 1.66.0.
- **Next:** Phase 4b.

### Session 1 — 2026-10-27 — Phases 0–3a, govkit adoption
- **Shipped:** Phases 0–3a, on `dev` (see Current Status). Spec decisions DEC-001 to DEC-011. Fixed: `qa-check` now reads JSON files saved with a byte order mark.
- **Repo setup:** govkit scaffolded (trackers, release gate, pre-push hook, doc-sync, docs-sync-check); branch flow `dev` → `main`.
- **State:** tests and CI green on `dev`.
- **Next:** Phase 3b, after the owner confirms the sign-in and cleanup pattern has passed signed-in runs in a real repo. Give the next session the roadmap; the build plan's content is in it.
