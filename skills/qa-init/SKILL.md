---
name: qa-init
description: Install QA Kit into the current repo — the checks, the manifest, the commit-msg hook, the CI workflow, the baseline of existing code, and (with the automation module) the Playwright starter and an example feature. Non-destructive and safe to run again; never commits, installs packages or changes git config. Use when a repo adopts QA Kit, or to add what an earlier install is missing.
allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/skills/qa-init/qa-init.mjs" plan*) Bash(node scripts/qa-check.mjs all*) Bash(node scripts/qa-check.mjs coverage*) Bash(node scripts/qa-doctor.mjs*) Bash(node --version) Bash(git rev-parse *) Bash(git config --get *) Bash(git branch *) Bash(git ls-files*) Read Glob Grep
---

# /qa-init — install QA Kit

Installs QA Kit into the repo in the current directory (spec §13). The installer, `qa-init.mjs`, does all the writing. This skill looks at the repo, asks the questions, shows the plan, and runs the installer on a yes.

**Rules:** the installer creates missing files, merges `package.json` scripts, and never overwrites. Running it again adds only what is missing. Do not commit, do not run `npm install`, and do not change git config. Leave those to the user, as next steps.

## Step 1 — Preflight

Check each one and print a short table, PASS or STOP:

- `git rev-parse --show-prefix` prints nothing: the current directory is the root of a git repo. If not, **stop**: tell the user to run it from the repo root, or to run `git init` first.
- `node --version` is 22 or later. If not, **stop**: QA Kit's scripts need Node 22.
- `qa-kit.json` exists: say this is a re-run, which adds only what is missing. Keep its settings; ask only the questions about files that are still missing.

## Step 2 — Look at the repo (read only)

Find these, to propose defaults. Do not ask about them yet.

| Look for | How | It proposes |
|---|---|---|
| Browser tests | Glob `**/*.spec.ts` and `**/*.spec.js`, outside `node_modules`; any `playwright.config.*` | the automation module on or off, and `specGlob` |
| Code folders | Folders with source code: `src/`, `app/`, `lib/`, `packages/*/src/`, `server/` | `mustMap`, for example `src/**` |
| The branch flow | `git branch -r`: an `origin/dev` next to `origin/main` means pull requests target `dev` | `--target-branch` |
| CI | `.github/workflows/`, `azure-pipelines.yml`, `.gitlab-ci.yml` | nothing to ask: the installer handles it |
| govkit | `govkit.json` | whether to ask question 5 |

**`specGlob`:** QA Kit's globs treat `**` as any run of characters, `/` included, so `e2e/**/*.spec.ts` matches `e2e/smoke/a.spec.ts` but not `e2e/a.spec.ts`. If browser tests sit directly in a folder, propose a glob that matches them, for example `e2e/*.spec.ts` or `tests/**.spec.ts`.

## Step 3 — Questions (ask once, with defaults)

Show the defaults from Step 2, so "accept all" is one reply:

1. **The automation module** (links browser tests to cases): on or off. Default: on when the repo has browser tests or is a web app. **Off needs a reason**, which `qa-kit.json` records.
2. **Where the browser tests are** (`specGlob`), with automation on. Default: `e2e/**/*.spec.ts`, or what Step 2 found.
3. **The example feature**, with automation on: a draft record, its case file and one linked test, to show the whole chain. Default: yes. Remove it after the first real feature.
4. **The code that must map to a record** (`mustMap`). Default: what Step 2 found. Existing code goes into the baseline, so nothing fails on day one; leave it empty to start without the code-map check (M3).
5. **The govkit guardrail**, only when `govkit.json` exists: add a `qa-kit` entry, so `/govkit-doctor` checks QA Kit too (spec §14.2). Default: yes.

The branch that pull requests target is not a question unless Step 2 could not tell: say which one you will use.

## Step 4 — Plan, then apply

Run the plan with the answers. It writes nothing:

```bash
node "${CLAUDE_PLUGIN_ROOT}/skills/qa-init/qa-init.mjs" plan --must-map "src/**" --spec-glob "e2e/**/*.spec.ts" --example yes --target-branch main --govkit yes
```

With automation off: `--automation off --automation-reason "<the reason>"` in place of `--spec-glob` and `--example`.

Show the plan as printed: each line is `created`, `merged` or `skipped`, with the path and why. Ask once: "Apply this plan?" On a yes, run the same command with `apply` in place of `plan`.

## Step 5 — Check the result

```bash
node scripts/qa-check.mjs all
node scripts/qa-doctor.mjs
```

`qa-check all` should pass: existing code and existing browser tests are in the baseline. If it fails, show the problems and explain them; do not edit files to hide them.

The doctor may report core as MISSING until the user does a next step (most often: turn on the hook). Say which next step fixes it.

## Step 6 — Summary

1. The installer's table: what was created, merged and skipped.
2. **Next steps**, as the installer printed them, as a numbered list the user can follow. They may include: turn on the hook (`git config core.hooksPath .githooks`), mark the hook executable when staging it, install Playwright, add the two CI steps to a CI that is not GitHub Actions, replace an older copy of a script.
3. **The project files** to edit, with automation on: `e2e/support/accounts.ts` (the test accounts and `signIn()`, never real people) and the top of `e2e/support/cleanup.ts` (`deleteTestData()` and the allowed hosts).
4. **What comes next:** commit the new files. Then map the existing features, one at a time: write a record in `docs/features/` (see its README), add its mapping to the code map, and remove its paths from `qa-baseline.json`. The baseline only shrinks.

Do not commit. Offer to, if the user asks.
