# QA Kit

> **Pre-release (0.1.0-pre.N).** The checks, `/qa-init` and `/qa-doctor` work. The authoring skills come in a later phase of v0.1, and a file format may still change before 0.1.0. [CHANGELOG.md](CHANGELOG.md) lists what is in each release.

QA Kit keeps what your product should do, how it is tested, and whether the tests pass, linked and checked in your repository. A check fails when the code, the record and the tests disagree. It is not a test runner: your test tools run the tests.

## What you get

- **One record and one case file for each feature.** The record says what the feature does, its rules, who can do what and where it lives. The case file lists its test cases, each with an ID such as `SIGN-01` that is never reused.
- **A check fails when a record or a case file is incomplete.** `qa-check records` and `qa-check cases` name the check ID and the file.
- **A commit that changes code must change its record**, or say why in a trailer. A commit that changes a linked case must change its test, or say why. A commit that deletes a case is blocked: you retire a case, you never delete it.
- **A check fails when a browser test and a case lose their link.** Every Playwright test names a case, and every automated case names a test that exists.
- **A coverage table** shows how each case is tested, and which critical cases are not automated.

The chain QA Kit checks:

```
code → feature record → test case → automated test → result
```

Each link is checked by a script, so no link depends on a person or an agent remembering it.

## Where it works

- **Any language, any repository.** Records and cases are Markdown and YAML. The checks read paths and text, not your code. A Java, .NET, Python or JavaScript repository uses them in the same way.
- **It needs Node 22 and git** on your machine and in CI, as a tool, like a linter. Your product does not need Node.
- **Links to automated tests need a reader for your test tool.** One rule works in every tool: the test's name starts with the case ID, for example `SIGN-01 A visitor signs in`. v0.1 reads Playwright tests. Readers for Vitest, Jest, JUnit, xUnit and NUnit are planned ([spec §8.5](docs/SPEC.md#85-readers-for-other-test-tools)).
- **Results go out as JUnit XML**, which most test managers import. QA Kit will ship a Qase adapter for a full link, and then an Azure Test Plans adapter ([spec §12](docs/SPEC.md#12-test-manager-adapters-v02-and-later)).

## What it does not do

| QA Kit does not… | Who does it |
|---|---|
| Run tests | Your test tool |
| Keep result history or dashboards | Your test manager or your CI |
| Track the work of testers, or bugs | Your work tracker or your own app |
| Give a viewer or a search for the records | Your own app, built on the data index ([spec §9](docs/SPEC.md#9-data-index-module-v01)) |
| Set up test environments or test data | Your project |
| Write your feature content | You. The skills draft it, and a person verifies it |

The full list, and the core and modules with the version each ships in: [spec §2](docs/SPEC.md#2-scope).

## Quick start

Install the plugin (Claude Code 2.1.275 or later):

```bash
claude plugin marketplace add techsilon-oss/qa-kit
claude plugin install qa-kit@qa-kit-marketplace
```

To get a new release, run `claude plugin update qa-kit@qa-kit-marketplace`, or turn on auto-update for the marketplace in `/plugin`. Then run `/qa-doctor` in each repo to see whether its copies of the scripts are older than the plugin's.

Then, at the root of a repo:

1. Run `/qa-init`. It looks at the repo, asks up to five questions with defaults, shows what it will write, and writes it on your yes. It never overwrites a file, commits, installs packages or changes git config: it lists those as next steps.
2. Do the next steps it lists, then commit.
3. Run `/qa-doctor` to see what the repo has against what it declares.

Without Claude Code, the installer runs in a terminal: `node <plugin folder>/skills/qa-init/qa-init.mjs plan`, then `apply` with the same options (see the top of that file). Every check also runs without Claude Code, in a terminal, a git hook or CI: `node scripts/qa-check.mjs all` from the root of a repo that has `qa-kit.json`.

## What it does on your machine

These rows describe `qa-check` and `qa-doctor`, the scripts copied into your repo. `/qa-init` writes the files listed in [spec §13.2](docs/SPEC.md), once, on your yes.

| | |
|---|---|
| **Reads** | The files git tracks (`git ls-files`), `qa-kit.json`, the code → record map (`scripts/source-doc-map.json` by default), and `qa-baseline.json` if it exists. `commit-msg` also reads the staged files and the commit message; `commit-range` reads the commits of the range. `qa-doctor` also reads `package.json`, the `commit-msg` hook and the CI files |
| **Writes** | Only `qa-check index`, which writes the data index (`qa-index.json` by default), and `qa-check baseline --write`, which creates `qa-baseline.json` once. `coverage`, `select` and `qa-doctor` print to the terminal |
| **Runs** | `git` |
| **Network** | None. Installing the plugin downloads QA Kit from GitHub |
| **Never** | Commits, pushes, or changes a file other than those two |
| **Depends on** | Node 22 or later and git. `qa-check.mjs` has its one package, `yaml`, built in, so your repo needs no `package.json` and no `npm install` |

**Pin a release.** No release is tagged yet. Until one is, pin by commit: copy `qa-check.mjs` and `qa-doctor.mjs` from `skills/qa-init/templates/scripts/` at the commit you choose into `scripts/` in your repo. Fix bugs here, never in the copy.

## Uninstall

1. Delete `scripts/qa-check.mjs`, `scripts/qa-doctor.mjs`, `qa-kit.json`, `qa-baseline.json` and `.github/workflows/qa-kit.yml`.
2. Remove the `qa-check commit-msg` line from your `commit-msg` hook, if you added it.
3. If you installed the plugin, run `claude plugin uninstall qa-kit@qa-kit-marketplace`.

Your feature records and case files stay where they are.

## What is in it

| Command | What it checks | Spec |
|---|---|---|
| `qa-check records` | Feature records (R1–R6) | [§6.1](docs/SPEC.md) |
| `qa-check cases` | Case files (C1–C10) | [§6.2](docs/SPEC.md) |
| `qa-check map` | The code → record map and the baseline (M1–M4) | [§6.3](docs/SPEC.md) |
| `qa-check links` | Browser tests ↔ cases (L1–L6), when the automation module is on | [§8.2](docs/SPEC.md) |
| `qa-check coverage` | Prints the coverage table. Never fails | [§6.4](docs/SPEC.md) |
| `qa-check all` | `records`, `cases`, `map`, and `links` and `index --check` when their module is on | [§6.5](docs/SPEC.md) |
| `qa-check select` | Picks cases by feature, priority, type, role or tag. Prints IDs, a test plan, or a filter pattern for your test tool. Never fails, except on a bad option | [§6.6](docs/SPEC.md) |
| `qa-check index` | Writes the data index. With `--check`, fails (I1) when the index is not current | [§9](docs/SPEC.md) |
| `qa-check baseline` | Prints the baseline the repo needs now. With `--write`, creates `qa-baseline.json`; never replaces it | [§6.7](docs/SPEC.md) |
| `qa-check commit-msg <file>` | Commit-time coupling (K1–K4), from the repo's `commit-msg` hook | [§7](docs/SPEC.md) |
| `qa-check commit-range <base> <head>` | K1–K4 over a range of commits, in CI. Catches a commit that skipped the hook | [§7.1](docs/SPEC.md) |

Run each one as `node scripts/qa-check.mjs <command>`. Exit 0 when every check passes, 1 on any problem.

`node scripts/qa-doctor.mjs` compares what `qa-kit.json` declares with what is on disk: OK, SKIPPED, MISSING or PLANNED for each module, plus the draft count and the baseline size. With `--ci` it fails when anything is MISSING; `config` prints the manifest as tables ([§14](docs/SPEC.md)).

**The limit.** The link checks keep every test linked to a case, and every automated case linked to a test that exists. They cannot prove that a passing test checks the right thing. The commit-time check on linked cases, and code review, cover that.

## The kit family

These kits work alone. Each one solves one problem. [govkit](https://github.com/techsilon-oss/govkit) connects them when you use it.

| Kit | What you get | Use it alone | With govkit |
|---|---|---|---|
| [govkit](https://github.com/techsilon-oss/govkit) | Guardrails for a repo: a protected branch flow, a doc-sync check, a status report, a decision register, and session rules for Claude Code. | Yes. | It is the hub. |
| [release-gate-kit](https://github.com/techsilon-oss/release-gate-kit) | Your CI checks, run on your own machine when GitHub Actions can't run. It can post the result on the pull request. | Yes. Copy two files. | govkit installs a copy as its release-gate module. |
| [docs-kit](https://github.com/techsilon-oss/docs-kit) | One place for every doc. A test fails when a doc is in the wrong place. Moving a doc fixes every link to it. | Yes. | govkit finds `docs-kit.json`. `/govkit-doctor` reports whether docs-kit is installed, and its version. `/govkit-session` lists the waiting pins and the how-tos due for review. |
| [qa-kit](https://github.com/techsilon-oss/qa-kit) | A record for each feature and its test cases. A check fails when the code, the record and the tests disagree. Pre-release. | Yes. | Not connected yet ([govkit#65](https://github.com/techsilon-oss/govkit/issues/65)). |
| [gh-runner-kit](https://github.com/techsilon-oss/gh-runner-kit) | GitHub Actions jobs on your own machines. A job moves to a GitHub-hosted runner when yours are off. | Yes. | Not connected. It works with any private repo in a GitHub organization. |

## Docs

- [docs/SPEC.md](docs/SPEC.md): the specification. It is the only source of truth for formats, check IDs and behaviour.
- [How to write a record and a case file](skills/qa-init/templates/docs/features/README.md): the writing rules, the layer rule, linking and tiers, reliable browser tests, and the commit trailers. `/qa-init` will copy this file into your repo.
- [CHANGELOG.md](CHANGELOG.md): what is built.
- [docs/PROJECT-HUB.md](docs/PROJECT-HUB.md): status, decisions and session handoffs. [docs/PRIORITY-ROADMAP.md](docs/PRIORITY-ROADMAP.md): the plan to v0.1.0.

## Develop

```bash
npm install   # also points git at .githooks/
npm test      # private-terms check, then the node:test suite
```

Dependabot opens weekly PRs into `dev` for the dev dependencies and the actions. A bump of `yaml` or `esbuild` fails `npm test` until you run `npm run build` on its branch and commit the rebuilt `qa-check.mjs`.

Every merge to `main` changes the version in `.claude-plugin/plugin.json` and `package.json`, and adds its heading to `CHANGELOG.md`: Claude Code updates an installed plugin only when that version changes. Before 0.1.0 the versions are `0.1.0-pre.1`, `0.1.0-pre.2`, and so on. `npm test` checks that the three agree.

Before you change a manifest in `.claude-plugin/`, run `claude plugin validate .` (CI runs it too). It warns that `CLAUDE.md` at the plugin root is not loaded as context: that file is for working on qa-kit, not for users of the plugin.

## Maintaining the private-terms guard

### What it does

This repo is public. `scripts/check-private-terms.mjs` blocks names that must not appear in it: other products, clients, companies. It searches every tracked file and every commit message. It matches whole words and ignores case, so a term matches `Term` and `(TERM)` but not a longer word that contains it. On a match it prints the file and line, or the commit, and the term's number in the list. It never prints the term.

It runs in four places:

| Where | When | List it reads |
|---|---|---|
| `pre-commit` hook | Every commit | `.private-terms` |
| `commit-msg` hook | Every commit, on the new message | `.private-terms` |
| `npm test` | Every test run | `.private-terms` |
| CI | Every push, on any branch | The `PRIVATE_TERMS` secret |

### The three copies of the list

| Copy | Where | Format | Role |
|---|---|---|---|
| `.private-terms` | The repo root on your machine. Git-ignored, never committed | One term per line. A term may contain spaces. Empty lines and lines that start with `#` are ignored | **The master copy.** Edit only this one |
| `PRIVATE_TERMS` | GitHub → the repo → Settings → Secrets and variables → Actions | All terms on one line, separated by commas. No quotes. No spaces around the commas | The copy CI reads. GitHub never shows its value again, so always rebuild it from the master copy |
| `PRIVATE_TERMS` for Dependabot | GitHub → the repo → Settings → Secrets and variables → Dependabot | The same as the Actions secret | The copy CI reads on a Dependabot branch: Dependabot's runs cannot read Actions secrets. Rebuild it with the Actions secret |

On a new machine, copy `.private-terms` from a machine that has it. The repo does not hold it, and GitHub cannot give it back.

### Add or remove a term

1. Edit `.private-terms`.
2. Run the check locally, and fix every match:

   ```bash
   npm run check:private-terms
   ```

3. Replace both secrets from the file. Run one of these from the repo root. Each one reads the file, drops comments and empty lines, joins the terms with commas, and sends the result to `gh secret set` on standard input, once for Actions and once for Dependabot, so no term appears in the command line or your shell history.

   bash:

   ```bash
   for app in actions dependabot; do
     sed -e 's/\r$//' -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//' -e '/^#/d' -e '/^$/d' .private-terms \
       | paste -sd, - | gh secret set PRIVATE_TERMS --app "$app" --repo techsilon-oss/qa-kit
   done
   ```

   PowerShell:

   ```powershell
   $OutputEncoding = [System.Text.UTF8Encoding]::new($false)  # keep non-ASCII terms intact
   foreach ($app in 'actions', 'dependabot') {
     ((Get-Content -Encoding UTF8 .private-terms | ForEach-Object { $_.Trim() } |
       Where-Object { $_ -and -not $_.StartsWith('#') }) -join ',') |
       gh secret set PRIVATE_TERMS --app $app --repo techsilon-oss/qa-kit
   }
   ```

   Checked with gh 2.96.0: `gh secret set <name>` reads the value from standard input when `--body` is not given, and `--app` takes `actions` or `dependabot`.

4. Check that CI and your machine agree. Open the latest CI run, step **Check private terms**. It prints `check-private-terms: OK (<n> terms from PRIVATE_TERMS)`. `<n>` must equal the count that `npm run check:private-terms` prints locally.

### Check that `.private-terms` is ignored

```bash
git check-ignore -v .private-terms
```

The output must name the rule in `.gitignore`, for example `.gitignore:2:.private-terms	.private-terms`. No output means the file is **not** ignored: add `.private-terms` to `.gitignore` before you commit anything. If git already tracks the file, the check fails with "the term list is tracked by git". Run `git rm --cached .private-terms`, and replace any term that was pushed.

### A red CI run from a missing secret

If the secret is missing or empty, the step **Check private terms** fails with:

```text
check-private-terms: no private terms configured. Set the PRIVATE_TERMS secret, or create .private-terms.
```

To fix it, set the secret (step 3 above), then re-run the failed job. The step fails on purpose: a guard that switches itself off when its list is missing would look green and check nothing.

### Known limit: pull requests from forks

GitHub does not give repository secrets to a pull request from a fork. CI skips the step **Check private terms** on such a pull request, and `npm test` there prints "no private terms configured". Before you merge a pull request from a fork, run `npm run check:private-terms` on its branch locally. The check also runs again on `main` after the merge.

QA Kit follows the [techsilon-oss kit standard](https://github.com/techsilon-oss/.github/blob/main/KIT-STANDARD.md).

## License

MIT. Copyright Techsilon LLC. See [LICENSE](LICENSE).

---

Published by Techsilon LLC. Maintained by [@jisujit](https://github.com/jisujit). "qa-kit" and "Techsilon" are trademarks of Techsilon LLC: see [TRADEMARKS](https://github.com/techsilon-oss/.github/blob/main/TRADEMARKS.md).
