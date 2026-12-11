---
name: qa-doctor
description: Report which parts of QA Kit a repo has, against what its qa-kit.json declares, and explain each finding with the fix. `/qa-doctor config` shows the settings as tables. Read-only. Use after /qa-init, after upgrading QA Kit, or when a check behaves unexpectedly.
argument-hint: "[config]"
allowed-tools: Bash(node scripts/qa-doctor.mjs*) Bash(node "${CLAUDE_PLUGIN_ROOT}/skills/qa-init/templates/scripts/qa-doctor.mjs"*) Bash(git config --get *) Bash(git rev-parse *) Bash(git diff --no-index --stat *) Read Glob Grep
---

# /qa-doctor — what QA Kit has, against what it declares

Runs `qa-doctor.mjs` (spec §14) and explains its report. Read-only: fix nothing without asking.

## Step 1 — Run the doctor

From the repo root:

```bash
node scripts/qa-doctor.mjs           # the report
node scripts/qa-doctor.mjs config    # with the argument "config": the settings as tables
```

If `scripts/qa-doctor.mjs` does not exist, run the plugin's copy instead, with the same arguments:

```bash
node "${CLAUDE_PLUGIN_ROOT}/skills/qa-init/templates/scripts/qa-doctor.mjs"
```

With `config`, show the tables and stop.

## Step 2 — Explain the report

Show the report as printed. Then explain only what needs action, in this order.

**No `qa-kit.json`:** QA Kit is not installed. Offer `/qa-init`.

**MISSING** — declared on, but absent. For each missing part, say how to fix it:

| The doctor lists | The fix |
|---|---|
| `scripts/qa-check.mjs`, `scripts/qa-doctor.mjs`, the records README, the code map | Run `/qa-init`: it adds missing files and keeps the rest |
| the `qa:check` or `qa:doctor` script in `package.json` | Run `/qa-init`, which merges the scripts; or add the script by hand |
| a commit-msg hook that runs `qa-check commit-msg` | See [The hook](#the-hook) |
| a CI step that runs `qa-check all` or `qa-check commit-range` | Run `/qa-init` for GitHub Actions. For another CI, add the two steps (spec §7.1); the plugin's `.github/workflows/qa-kit.yml` shows how to pick the range |
| a module that is off with no `skippedReason` | Turn it on, or record why it is off in `qa-kit.json` |
| `modules.automation.specGlob`, or a reader that is not built | Set `specGlob` in `qa-kit.json`. Only the `playwright` reader is built |
| a native `evidence` entry | Write it as `npm run <script>` (the script must exist) or `commit-msg hook: <path>` |

### The hook

The doctor reads the `commit-msg` hook that git runs: in `core.hooksPath` (husky's `.husky/_` means `.husky/`), or else in the repo's own hooks folder. Find out which case applies:

- `git config --get core.hooksPath` prints nothing, and the hook is in `.githooks/`: git does not read that folder yet. The fix is `git config core.hooksPath .githooks`, once per clone. First check that `.git/hooks` holds no hook the user still needs.
- The hook exists but does not run the check: add `node scripts/qa-check.mjs commit-msg "$1" || exit 1`, before any line that starts with `exec`.
- The hook runs `npm run qa:commit-msg`: `package.json` must define that script.

**PLANNED** — not built yet. Nothing to do; it never fails `--ci`. For a companion kit, give its issue link when there is one.

**Installed but not in the manifest** — a file of a module that is off. Turn the module on, or remove the file.

**Findings** — progress, never failures:

- **Draft records:** records not yet checked against the code. Verify them one at a time, highest risk first.
- **Baseline:** existing code with no record, and spec files with tests that name no case. It only shrinks: map the code, link the tests, then remove the entries.
- **The example feature:** remove its three files once the repo has a real feature.

## Step 3 — Copies that are out of date

Compare the repo's copies with the plugin's. No output means the same:

```bash
git diff --no-index --stat scripts/qa-check.mjs "${CLAUDE_PLUGIN_ROOT}/skills/qa-init/templates/scripts/qa-check.mjs"
git diff --no-index --stat scripts/qa-doctor.mjs "${CLAUDE_PLUGIN_ROOT}/skills/qa-init/templates/scripts/qa-doctor.mjs"
```

If one differs, say so: either the repo has an older copy, or someone edited it. Fixes belong in techsilon-oss/qa-kit, never in a copy. Replace a copy only when the user says yes.

## Step 4 — Summary

One line per thing to do, most important first: MISSING parts, then out-of-date copies, then findings. If nothing is MISSING, say so plainly.
