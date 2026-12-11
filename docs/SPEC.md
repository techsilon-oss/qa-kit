# QA Kit — Specification

This spec covers v0.1 and plans the modules after it. §2.3 says the version that each part ships in.

## 1. Purpose

**QA Kit keeps what your product should do, how it is tested, and whether the tests pass, linked and checked in your repository.** It is not a test runner: your test tools run the tests.

QA Kit gives a repository one source of truth for **what the product does** and **how each behaviour is proven**, and it keeps that truth in step with the code.

The chain it protects:

```
code → feature record → test case → automated test → result
```

Each link is checked by a script. No link depends on a person or an agent remembering it.

**The goal.** Open Claude Code in any repo and run one command. Afterwards the repo has the structure, its existing features mapped as drafts, and guardrails that keep code, records, cases and tests in step from then on. Adoption is a short, staged path (§13.1), not a big-bang clean-up.

**Principle.** A check that fails beats a rule that is written down. A skill tells an agent what to do. A check stops a commit or a merge that breaks the standard. QA Kit ships both, and the checks are the source of truth.

## 2. Scope

### 2.1 Where it works

The core is files and checks. It reads paths and text, not your code's language, so it works in a repository in any language.

| Repository | Records and cases | Code map and commit check | Links to automated tests |
|---|---|---|---|
| JavaScript or TypeScript (for example React, Angular, Vue, Node) | Yes | Yes | Browser tests with Playwright: yes (v0.1). Vitest and Jest: reader planned |
| Java | Yes | Yes | Browser tests with Playwright for TypeScript: yes. JUnit: reader planned |
| .NET | Yes | Yes | Browser tests with Playwright for TypeScript: yes. xUnit and NUnit: reader planned |
| Python | Yes | Yes | pytest: to design (§8.5) |
| Any other | Yes | Yes | A reader for its test tool (§8.5) |

**One rule links a test to a case in every test tool:** the test's name starts with the case ID it proves, for example `SIGN-01 A visitor signs in`. Most test tools let a test have such a name. A **reader** finds the names in the files of one test tool (§8.5).

**What it needs:**

- Node 22 or later and git, on the developer's machine and in CI. Node is a tool here, like a linter. Your product does not need Node.
- Nothing else. `qa-check.mjs` has its one package, `yaml`, built in, so a repository needs no `package.json` (§17).

**Limits:**

- A link from an automated test to a case needs a reader for the test tool. v0.1 has the Playwright reader only.
- The Playwright starter files (§8.4) are TypeScript.
- The link checks prove that a link exists, not that a passing test checks the right thing (§8.2).

### 2.2 The chain, and who owns each link

| Link | Owner |
|---|---|
| Code → feature record | The code map (§6.3) and the commit check K1 (§7) |
| Record → test cases | The case file (§5.3) and the checks C1–C10 (§6.2) |
| Case → automated test | The link checks L1–L6, through a reader (§8) |
| Test → result | The results module (§10) |

### 2.3 Core and modules

| Part | What you get | Ships in |
|---|---|---|
| **Core** | Feature records with draft and active states, test cases, the code map and its baseline, the coverage view, commit coupling (K1–K4), case selection (§6.6), and the rules that you set in `qa-kit.json`: a tag that requires a priority, and allowed roles and environments (C9, C10) | v0.1 |
| **Automation** | Links between automated tests and cases (L1–L6), through a reader for each test tool, and a Playwright starter (§8) | v0.1, with the Playwright reader |
| **Data index** | One JSON file with every feature and case, in a versioned format, for your own tools and apps to read (§9) | v0.1 |
| **Results** | The result of each case in a test run, read from the JUnit XML that your test tool writes (§10) | v0.2 |
| **Documents** | Documents built from the records: a view for each audience, a test plan, a manual (§11) | v0.2 |
| **Test-manager adapters** | Cases and results copied to the test manager that your testers use: Qase first, then Azure Test Plans (§12) | v0.2, with the Qase adapter |

The core is always on. Every module is opt-in. A module that is off adds no file and no check.

### 2.4 What QA Kit does not do

| QA Kit does not… | Who does it |
|---|---|
| Run tests | Your test tool: Playwright, Vitest, JUnit, xUnit, pytest or another |
| Keep result history, dashboards or trends | Your test manager or your CI |
| Track the work of testers, or bugs, for example a retest loop | Your work tracker or your own app. govkit owns trackers |
| Give a viewer, a search or an assistant for the records | Your own app, built on the data index (§9) |
| Set up test environments or test data | Your project |
| Test accessibility, performance, load or security | Other tools (§16) |
| Keep the `docs/` layout, or keep docs other than feature records current | docs-kit, and govkit's doc-sync (§3) |
| Write your feature content | You. The skills draft records and cases, and a person verifies them (§13.1) |
| Name a company, a client, a product or a stack | Nobody. QA Kit's files, templates and examples never do |

**In short:** QA Kit holds what should happen and links it to proof. Your tools run the tests, show the data and manage the work.

## 3. Relation to other kits

| Kit | Question it answers | Relation to QA Kit |
|---|---|---|
| `release-gate-kit` | "Can I run the CI checks locally when CI cannot run?" | Independent. A repo may add `qa:check` to its release-gate checks |
| `govkit` | "How does work move?" (branch flow, gates, trackers, doc-sync) | Independent. QA Kit works without it. With it, QA Kit is one guardrail entry in `govkit.json` (§14.2), and needs **no change to govkit** |
| `docs-kit` | "Where does each doc live?" | Independent. With it, `featuresDir` can be a docs-kit subject, and the installed `docs/features/README.md` is its map |
| `qa-kit` | "What does the product do, and how is each behaviour proven?" | — |
| Companion kits | "Is the system healthy as a whole?" | Separate repos, named `qa-kit-<check>` |

**Rules:**

- Dependencies run one way. Nothing in QA Kit names a consumer repo.
- QA Kit owns the **feature-record** frontmatter. A general doc-frontmatter convention, if govkit adds one, covers other docs and must not redefine record keys.
- QA Kit reads govkit's code→doc map format (`scripts/source-doc-map.json`) instead of defining a second map (§6.3). One file, one format.
- **QA Kit and govkit's doc-sync share the map, and never check the same file.** doc-sync keeps general docs current. QA Kit keeps the feature records and their cases in step with the code, because they are what the tests are based on. QA Kit reads only the map entries inside `featuresDir`.
- **Outside services go through adapters**, as the [kit standard](https://github.com/techsilon-oss/.github/blob/main/KIT-STANDARD.md#outside-services-through-adapters) says. The core names no vendor.
- All skills are named `qa-*`. A repo may have its own skills; two skills with one name cause wrong advice that looks right.

## 4. Vocabulary

Use one word for one meaning.

| Term | Meaning |
|---|---|
| **Feature** | A unit of product behaviour a user or an operator can name, for example "Sign-in" or "Refunds" |
| **Feature record** | The Markdown file that states what a feature does, its rules, who can do what, and where it lives |
| **Case file** | The YAML file that holds a feature's test cases |
| **Test case** (case) | One behaviour to prove, with steps and expected results |
| **Case ID** | The stable ID of a case, for example `SIGN-01`. Never reused |
| **Case prefix** | The letters before the dash; one prefix per feature |
| **Priority** | `P0` critical · `P1` core · `P2` polish |
| **Case type** | `manual` (a person runs it through the UI) · `api` (a person runs a call or a script by hand) · `automated` (a test in the repo runs it, at any layer). An API test that a tool runs is `automated`, with `automated_by` naming the test file |
| **Layer** | Where an automated case runs: unit, API/database, browser (§8.1) |
| **Tier** | When an automated test runs: smoke, nightly, extended (§8.3) |
| **Linked test** | An automated test whose title starts with the case ID it proves |
| **Project file** | A starter file that the repo completes: the test accounts, the cleanup step, the allowed environment (§8.4) |
| **Reader** | The part of the automation module that finds the tests of one test tool, and their names (§8.5) |
| **Adapter** | The part of QA Kit that talks to one outside service, for example a test manager (§12) |
| **Data index** | The JSON file with every feature and case, for other tools to read (§9) |
| **View** | The sections of a record that one audience sees in a document (§11) |
| **Value token** | `{{value:<key>}}` in a record: a value that is kept in the values file (§5.2) |
| **Journey** | A named path through the product, in numbered steps. A record lists the steps that it is part of (§5.2) |
| **Manifest** | `qa-kit.json`: the declared state of the kit in a repo |

## 5. File formats

### 5.1 Layout (defaults; all paths are settings)

```
docs/features/
├── README.md                ← how to write a record and a case (installed by /qa-init)
├── <feature-id>.md          ← feature record
└── <feature-id>.cases.yaml  ← case file
qa-kit.json                  ← manifest and settings
qa-baseline.json             ← existing unmapped code and unlinked spec files (§6.3)
scripts/qa-check.mjs         ← the checks (vendored)
scripts/qa-doctor.mjs        ← the doctor (vendored)
scripts/source-doc-map.json  ← code → doc map (shared with govkit, if present)
.github/workflows/qa-kit.yml ← the CI workflow (§7.1)
```

### 5.2 Feature record

A Markdown file. The file name, without `.md`, is the feature ID. Feature IDs use lower-case letters, digits and hyphens.

**Required frontmatter:**

| Key | Value |
|---|---|
| `id` | The feature ID. Must equal the file name |
| `title` | Human-readable name |
| `version` | Record version, for example `1.0`. Increase it when the content changes meaningfully |
| `last_verified` | `YYYY-MM-DD`: the date someone last checked the record against the code. **Empty for a draft** (see below) |

**Optional frontmatter:** `case_prefix` (if set, every case in the case file must use it), `owner`, `status` (`active` · `draft` · `retired`; default `active`), `journeys` (a list of `<journey>:<step>`, for example `checkout:2`).

**Value tokens.** A value that is set in one place, for example a limit or a fee, is written in a record as `{{value:<key>}}`, for example `{{value:refunds.windowDays}}`. The values file (`settings.values.file`, JSON or YAML) holds the values. Documents show the value (§11). If the values file is set, R6 fails when a token names a key that the file does not have. Without a values file, tokens are plain text.

**Draft and verified records.** A record that nobody has checked against the code is a **draft**: `status: draft`, with `last_verified` empty. `/qa-discover` writes only drafts. A record becomes `active` only when someone checks it against the code and sets `last_verified` (`/qa-record` does this). Rules:

- A draft may contain unchecked claims. An active record may not: anything not traced to code is marked **Assumed**, with who can confirm it.
- An active record must not lose its `last_verified` date. To un-verify a record, set it back to `draft`.
- Drafts are never hidden. The doctor counts them (§14.1), and the coverage view marks them.

**Key names are settings** (`records.frontmatterKeys`), so a repo that already uses other names (for example `feature_id`, `doc_version`) conforms without a rename.

**Sections.** The default required sections, in this order:

1. What it does
2. Rules
3. Who can do what
4. How it works
5. Edge cases and known limits
6. Where it's configured
7. How to test
8. Where it lives
9. Decisions and history

The list is a setting (`records.requiredSections`). The check verifies that each required section exists as a level-2 heading, in order. It does not judge the content. Headings are compared after trimming, with straight (`'`) and curly (`’`) apostrophes treated as equal.

**Writing rules** (in the installed `docs/features/README.md`): short sentences; one instruction per step, imperative; active voice; one word for one meaning; a condition comes before its instruction. A repo may add its own style rules.

### 5.3 Case file

YAML. File name: `<feature-id><casesSuffix>`, default suffix `.cases.yaml` (a setting).

```yaml
feature: sign-in            # must equal the feature ID
cases:
  - id: SIGN-01             # matches caseIdPattern; unique in the repo; never reused
    title: A visitor signs in and lands on their home page
    priority: P0            # P0 | P1 | P2
    roles: [visitor]        # free list, or from settings.allowed.roles
    type: automated         # manual | api | automated
    automated_by: e2e/smoke/sign-in.spec.ts   # required unless type is manual
    environment: staging    # optional; free text, or from settings.allowed.environments
    preconditions:
      - The account exists and is approved.
    steps:
      - action: Open the sign-in page. Enter the email and password. Click **Sign in**.
        expected: The home page opens.
    tags: [smoke, happy-path]   # free list
    refs: ["#123"]              # free list: issues, specs
```

**Rules:**

- `caseIdPattern` default: `^[A-Z]{2,5}-\d{2,3}$` (a setting).
- Case IDs are unique across the whole repo.
- Every step has an `action` and an `expected`, both plain strings. A value that YAML reads as a number or a map is an error, with the message "quote it in the YAML".
- `automated_by` is free text. It may name several things separated by `;`. For an `automated` case it names the test that runs the case. For an `api` case it says how to run the check by hand: the script, the request file, or a short description. A path that matches the automation module's spec pattern (§8.2) is a **browser link** and is checked.
- **Allowed values.** If `settings.allowed.roles` or `settings.allowed.environments` is a list that is not empty, each value in a case must be in it (C10). An empty list allows any value.
- **Tag rules.** `settings.tagRules` lists tags that require a priority, for example `{ "tag": "money", "priority": "P0" }`. A case that has the tag and a lower priority fails C9. A rule with a priority other than `P0`, `P1` or `P2` is a usage error.
- C9 and C10 skip a case with `status: retired`.
- A case is never deleted. To retire it, set `status: retired` on the case (optional key) and remove its links. K4 (§7) blocks a commit that removes a case ID. With C3, a retired ID can never come back.

### 5.4 Manifest — `qa-kit.json`

```json
{
  "$comment": "QA Kit manifest. Declared state; qa-doctor compares it with what is on disk.",
  "qaKitVersion": "0.1.0",
  "implementation": "vendored",
  "modules": {
    "core": { "enabled": true },
    "automation": {
      "enabled": true,
      "reader": "playwright",
      "specGlob": "e2e/**/*.spec.ts",
      "unlinkedDirs": ["e2e/visual/"],
      "tiers": { "smoke": "@smoke", "extended": "@extended" }
    },
    "index": { "enabled": false, "file": "qa-index.json" },
    "results": { "status": "planned", "plannedIn": "0.2.0" },
    "documents": { "status": "planned", "plannedIn": "0.2.0" },
    "testManager": { "status": "planned", "plannedIn": "0.2.0" }
  },
  "settings": {
    "featuresDir": "docs/features",
    "casesSuffix": ".cases.yaml",
    "caseIdPattern": "^[A-Z]{2,5}-\\d{2,3}$",
    "records": {
      "frontmatterKeys": { "id": "id", "title": "title", "version": "version", "lastVerified": "last_verified" },
      "requiredSections": ["What it does", "Rules", "Who can do what", "How it works", "Edge cases and known limits", "Where it's configured", "How to test", "Where it lives", "Decisions and history"],
      "readme": "README.md"
    },
    "codeMap": "scripts/source-doc-map.json",
    "mustMap": [],
    "mustMapExceptions": [],
    "testFilePatterns": ["*.test.*", "*.spec.*"],
    "baseline": "qa-baseline.json",
    "trailers": { "recordReviewed": "Docs-Reviewed", "testReviewed": "Test-Reviewed" },
    "allowed": { "roles": [], "environments": [] },
    "tagRules": [],
    "values": { "file": null }
  },
  "sdlc": {
    "plan": "/qa-plan",
    "beforePr": "npm run qa:check",
    "sessionClose": "npm run qa:coverage"
  },
  "companions": [
    { "name": "qa-kit-a11y", "status": "planned", "issue": "<url>" }
  ]
}
```

**States the doctor reports:**

| State | Meaning |
|---|---|
| **OK** | Declared on, and present |
| **SKIPPED** | Declared off, with a recorded `skippedReason` (a decision) |
| **MISSING** | Declared on, and absent (a finding) |
| **PLANNED** | Not built yet. Never counted as OK |

A module with `enabled: false` and no `skippedReason` is MISSING. An unexplained gap is the thing the manifest exists to prevent.

**`implementation`:** `vendored` (the repo runs QA Kit's scripts) or `native` (the repo implements the checks itself). For `native`, the manifest lists `evidence`: the commands that run each check (§15). The doctor verifies that those commands exist.

## 6. Core checks — `qa-check.mjs`

All checks print plain-language problems: what is wrong, where, and what to do. Exit code `1` on any problem.

### 6.1 Records — `qa-check records`

| ID | Fails when |
|---|---|
| R1 | A record has no frontmatter, or a required key is missing (`last_verified` is required only when `status` is `active`) |
| R2 | `id` does not equal the file name |
| R3 | An active record has no `last_verified`, or it is not a valid `YYYY-MM-DD` date; or a draft has a `last_verified` date; or `status` is not `active`, `draft` or `retired` |
| R4 | A required section is missing or out of order |
| R5 | A record has no case file |
| R6 | A value token names a key that the values file does not have. Runs only when `settings.values.file` is set |

A record whose frontmatter does not parse as YAML fails R1.

### 6.2 Cases — `qa-check cases`

| ID | Fails when |
|---|---|
| C1 | `feature` does not equal the feature ID |
| C2 | A case ID does not match `caseIdPattern`, or the case prefix differs from the record's `case_prefix` |
| C3 | A case ID appears twice in the repo |
| C4 | `title`, `priority`, `type` or `steps` is missing or invalid |
| C5 | `type` is `api` or `automated` and `automated_by` is empty |
| C6 | A step has no `action` or no `expected`, or a value is not a plain string |
| C7 | A case file has no cases |
| C8 | A case file has no matching record (no `<feature-id>.md` next to it) |
| C9 | A case has a tag from `settings.tagRules`, and its priority is lower than the rule requires (`P0` is the highest) |
| C10 | A case has a role or an environment that is not in `settings.allowed`. Runs only for a list that is not empty |

A case file that does not parse as YAML fails C7: no case can be read from it. C5 skips a case with `status: retired`, because retiring a case removes its links (§5.3).

### 6.3 Code map — `qa-check map`

QA Kit reads the code→doc map in govkit's format:

```json
{ "mappings": [ { "source": ["src/sign-in/**"], "docs": ["docs/features/sign-in.md", "docs/features/sign-in.cases.yaml"] } ] }
```

Globs: `*` matches any run of characters except `/`; `**` matches any run of characters, `/` included. Every other character, `?` included, matches itself. `mustMap` and `mustMapExceptions` entries are globs too, so a plain path is a glob that matches only itself.

**Test files** are not code. A file is a test file when its file name (not its path) matches a glob in `testFilePatterns` (default `*.test.*` and `*.spec.*`). M3 and K1 (§7) use this one setting.

The map may also name docs that are not feature records (it is shared with govkit). QA Kit reads only the entries inside `featuresDir`.

| ID | Fails when |
|---|---|
| M1 | A mapping names a record or a case file that does not exist |
| M2 | An active record maps from no code: no mapping that names the record has a `source` glob that matches a tracked file. Draft and retired records are skipped |
| M3 | A tracked file (`git ls-files`) that matches `mustMap` maps to no record of any status (unless it is a test file, is in `mustMapExceptions`, or is in the baseline's `unmapped` list) |
| M4 | A baseline entry is stale: a path in `unmapped` now maps to a record or no longer exists, or a file in `unlinkedSpecs` now has only linked tests or no longer exists. Remove it from the baseline. Also fails when the baseline file is not valid JSON, or its lists are not lists of paths |

If the map file does not exist, `/qa-init` creates it empty: `{ "mappings": [] }`. If it is still missing, or is not valid JSON with a `mappings` list, `qa-check map` fails with M1.

**The baseline (existing code and existing tests).** On an existing repo, M3 and L1 would fail on the first day, and a check that always fails gets turned off. So `/qa-init` writes the baseline file (default `qa-baseline.json`) with `qa-check baseline --write` (§6.7). It has two sorted lists:

```json
{ "unmapped": ["src/legacy/report.ts"], "unlinkedSpecs": ["e2e/old-checkout.spec.ts"] }
```

- `unmapped`: every existing tracked path that matches `mustMap` and maps to no record at all (for M3).
- `unlinkedSpecs`: every existing spec file that has a test whose title names no case (for L1, §8.2).

Then:

- **New** code must be mapped from its first commit (M3). **New** spec files must be linked from their first commit (L1).
- A path leaves `unmapped` as soon as it maps to a record of any status, a draft included. So `/qa-discover` empties most of `unmapped` when it writes draft records and their code-map entries. A spec file leaves `unlinkedSpecs` when all its tests name cases. M4 says when.
- Verification is tracked by the **draft count**, not by the baseline. `/qa-record` turns a draft into an active record, and the draft count falls.
- **The baseline only shrinks.** K3 (§7) blocks a commit that adds a path to either list.

`mustMapExceptions` is different: it lists paths that are never a feature (a 404 page, a generated file), with no plan to map them.

### 6.4 Coverage — `qa-check coverage`

Prints a Markdown table, one row per feature, then a total row:

| Feature | Cases | Manual | API | Automated: unit/API | Automated: browser | P0 cases not automated |

- **Automated: browser** = `type: automated` with at least one browser link.
- **Automated: unit/API** = `type: automated` with no browser link.
- **P0 cases not automated** lists the IDs of `P0` cases with `type: manual` or `type: api`.
- Cases with `status: retired` are not counted.
- A feature whose record is a draft is marked `(draft)`; a retired record, `(retired)`; a case file with no record, `(no record)`. Below the table: the number of drafts and the size of the baseline.

This command never fails. It is a view.

### 6.5 All core checks — `qa-check all`

Runs `records`, `cases`, `map`, and, when the module is on, `links` (§8.2) and `index --check` (§9). This is the command for CI and for a release gate.

### 6.6 Select cases — `qa-check select`

Picks cases for a test plan or a test run.

```
qa-check select [--feature <id>] [--priority P0,P1] [--type manual,api,automated] [--role <role>] [--tag <tag>] [--format ids|plan|grep]
```

- Filters of different kinds combine with AND. The values in one filter combine with OR. Each filter may be given more than once.
- Retired cases are never selected.
- `--format ids` (the default): one case ID per line.
- `--format plan`: a Markdown test plan. One table for each feature, with the ID, title, priority, type and environment of each case, and empty **Result** and **Notes** columns for a person to complete.
- `--format grep`: a regular expression that matches the names of the tests of the selected automated cases, for the test tool's filter, for example `npx playwright test --grep "<pattern>"`.
- It writes to the terminal only. It fails only on a bad option.

### 6.7 The baseline from the repo — `qa-check baseline`

```
qa-check baseline [--write]
```

- Prints, as JSON, the baseline (§6.3) that the repo needs now: every path M3 would report, and, when the automation module is on, every linked spec file with a test that names no case (L1). It ignores the baseline on disk. Both lists are sorted.
- `--write` creates the baseline file. If the file exists, it writes nothing and fails: the baseline only shrinks (K3), so it is written once, by `/qa-init`.
- It needs the code map; without one, it fails with the message of M1.

## 7. Commit-time coupling — `qa-check commit-msg <file>`

Run from the repo's `commit-msg` hook (any hook system: `core.hooksPath`, Husky or another). It reads the staged files with `git diff --cached --name-only --diff-filter=ACMR` and the commit message from `<file>`. It skips merge commits.

| ID | Blocks the commit when | Way through |
|---|---|---|
| K1 | Staged code matches a mapping, and a record (`.md`) in that mapping is not staged. A case file in the mapping that is not staged gets a reminder, not a block | Stage the record, or add `Docs-Reviewed: <record path> — <reason>`, one trailer per record |
| K2 | A staged case file changes the `title`, `preconditions` or `steps` of a case that has a browser link, and the linked spec is not staged | Stage the spec, or add `Test-Reviewed: <case ID> — <reason>` |
| K3 | The staged baseline file contains a path, in either list, that the baseline at `HEAD` does not | Remove the path. Map it to a record, or link its tests to cases, instead. A first baseline (nothing at `HEAD`) passes |
| K4 | A case ID in a case file at `HEAD` is in no staged case file | Restore the case and set `status: retired` on it instead. A case may move to another case file |

**Rules:**

- A trailer is one line of the message: `<Name>: <subject> — <reason>`. The dash may be `—`, `–` or `-`, with a space on each side. Lines that start with `#`, and everything below a scissors line (`# --- >8 ---`), are not part of the message.
- A reason must have 10 or more characters after the dash. "ok" does not count.
- Trailer names are settings (`settings.trailers`).
- K2 compares the case at `HEAD` with the staged copy (`git show HEAD:<path>` and `git show :<path>`). A new case file has nothing at `HEAD` and passes.
- K4 compares all case IDs in case files at `HEAD` with all case IDs in the staged case files. Deleting or renaming a case file counts.
- A change that removes a browser link still counts as a change to a linked case.
- Test files (`testFilePatterns`, §6.3), records and case files are not "code" for K1.
- K1 reads the staged copy of the code map. It considers only the records and case files inside `featuresDir`; other docs in the shared map belong to govkit. A record that exists nowhere (not on disk, staged or at `HEAD`) is skipped; M1 reports it.
- K2 treats a case as linked when it has a browser link at `HEAD` or in the staged copy. It blocks when the title, preconditions or steps change, or when a browser link present at `HEAD` is removed. Every spec the case links to, at `HEAD` or staged, must be staged; a staged deletion counts as staged.
- K4 blocks when a staged case file does not parse, because it cannot read the case IDs.
- **Known limit:** the checks compare the index with `HEAD`. With `git commit --amend`, `HEAD` is the commit being replaced, so only the changes added in the amend are checked.

### 7.1 In CI — `qa-check commit-range <base> <head>`

The commit-msg hook runs only on a machine that has it. A commit from the GitHub web editor, from a machine without the hooks, or made with `--no-verify` skips K1–K4. CI closes that gap.

`qa-check commit-range <base> <head>` runs K1–K4 over the combined change of the range:

- The combined change is `git diff <base> <head>`. `<base>` takes the place of `HEAD`, and `<head>` takes the place of the staged copy.
- A trailer in the message of any commit in `<base>..<head>` counts.
- Merge commits are skipped as before: their messages are not read, and a range that holds only merge commits passes.
- The rules above apply unchanged, except the limit with `--amend`, which does not arise.

The CI workflow template (installed by `/qa-init`) runs it on every push and every pull request. For a pull request, and for a push to a branch other than the target branch, `<base>` is the merge base with the target branch. For a push to the target branch itself, `<base>` is the branch tip before the push.

- The target branch is the workflow's `QA_TARGET_BRANCH` setting (default `main`). For a `dev` → `main` flow, set it to `dev`.
- A push to the target branch whose previous tip is not in the history (a first push, or a force push) has no range. The step prints a warning and passes.
- If the target branch does not exist on `origin`, the step fails and says to set `QA_TARGET_BRANCH`.
- The workflow checks out the full history (`fetch-depth: 0`). With a shallow clone, `<base>` is not a commit, and `commit-range` fails with a usage error.
- K3 compares the baseline at `<base>` with the baseline at `<head>`. A path added and removed again within the range passes.

## 8. Automation module

### 8.1 Choosing the layer (the standard)

**The goal is an outcome, not a count:** every P0 case is automated at the cheapest layer that can truly prove it.

| Layer | Use when the case is about | Tools |
|---|---|---|
| Unit | A rule or a calculation | Vitest, Jest, node:test |
| API / database | Who may do what; what the system refuses | API clients, database role tests |
| Browser | What a person sees and does across pages | Playwright |

A browser test is the slowest and most fragile layer. Use it only when a lower layer cannot prove the case.

### 8.2 Link checks — `qa-check links`

**The contract:**

1. A browser test's title starts with the case ID(s) it proves: `test("SIGN-01 A visitor signs in", { tag: "@smoke" }, …)`. Several IDs are allowed: `"SIGN-01, SIGN-02 …"`.
2. That case says `type: automated` and names the spec file in `automated_by`.
3. The test checks what the case says, and no more. If a test needs a check the case does not state, add it to the case first.

The checker scans files that match `specGlob`. It finds tests by their declaration: `test(`, `test.only(`, `test.skip(`, `test.fixme(`, `test.fail(`, `test.slow(` followed by a string title. It ignores `test.describe`, hooks, `test.step`, and a conditional `test.skip(condition, "reason")`.

| ID | Fails when |
|---|---|
| L1 | A test in a linked file names no case ID at the start of its title. A **linked file** is every file that matches `specGlob`, is not under `unlinkedDirs`, and is not in the baseline's `unlinkedSpecs` list (§6.3) |
| L2 | A test names a case ID that does not exist |
| L3 | A test proves a case whose `type` is not `automated`, or that is retired |
| L4 | A test proves an automated case whose `automated_by` does not name the test's file |
| L5 | A case names a spec file that does not exist |
| L6 | A case names a spec file, and no test there starts with its ID |

**How the checker reads spec files.** It reads the tracked files (`git ls-files`) that match `specGlob`. It skips comments and string literals, so a commented-out test is not a test. A title may be quoted with `'`, `"` or `` ` ``. The case IDs at the start of a title are separated by commas, and the last one is followed by a space, a colon, or the end of the title. L5 and L6 skip retired cases. With the automation module on and no `specGlob`, the checker stops with an error. **Known limit:** the checker does not parse JavaScript. A regular expression literal or a `${…}` expression that contains a quote can hide a test from it.

Files under `unlinkedDirs` (for example visual snapshots, which assert no behaviour) are not linked and not checked. Files in the baseline's `unlinkedSpecs` list are existing tests from before adoption; L1 does not check them, and the list only shrinks (K3). Every new spec file is linked from its first commit.

**The limit, stated in the README:** these checks give zero *link* drift. They cannot prove that a passing test checks the right thing. K2 and code review cover that.

### 8.3 Tiers

| Tier | Tag | Runs | Size |
|---|---|---|---|
| Smoke | `@smoke` | Every PR to the release branch | A few critical tests, minutes |
| Nightly | everything except `@extended` | Every night | All core journeys |
| Extended | `@extended` | Weekly or before a release | Slow or costly tests |

Tag names are settings. **New tests start in nightly.** A test moves to smoke only when it is critical, fast and has passed many runs in a row.

### 8.4 Playwright starter (templates installed by `/qa-init`)

| File | Purpose |
|---|---|
| `playwright.config.ts` (only if absent) | `setup` project for sign-ins; main project matches `*.spec.ts`; `E2E_BASE_URL` or a local dev server; one retry in CI; HTML and JUnit reporters |
| `e2e/support/accounts.ts` | **Project file.** The test accounts: role, email, the page each lands on; and `signIn()`, the steps of the app's sign-in form. Never real people. The password comes from `E2E_PASSWORD` |
| `e2e/auth.setup.ts` | Signs in each account once per run and saves the session in `e2e/.auth/`. Without a password it skips; with `E2E_REQUIRE_ACCOUNTS=true` it fails |
| `e2e/.auth/.gitignore` | Keeps the saved sessions out of git |
| `e2e/support/test.ts` | The `test` every spec imports: an `account` option (start signed in) and a `cleanup` fixture |
| `e2e/support/cleanup.ts` | `Cleanup`: steps run after the test, newest first, every step even if one fails; reports what was left behind. **Project file:** the delete function (`deleteTestData()`) and the allowed environment (`ALLOWED_CLEANUP_HOSTS`) |
| `e2e/smoke/example.spec.ts` | One linked example test |

**The environment guard.** Cleanup deletes through `E2E_CLEANUP_URL`, or else `E2E_BASE_URL`, or else the local dev server. Before the first step, it checks that the URL's host is exactly one of `ALLOWED_CLEANUP_HOSTS` (default `localhost` and `127.0.0.1`). If not, it runs no step and fails the test. A test with no cleanup steps is not checked, so a signed-out test can run against any environment.

**Kit code and project code.** In `accounts.ts` and `cleanup.ts`, the project part is at the top and marked; the kit's code is below it. The other starter files are kit code: fix bugs in `qa-kit`, never in a copy.

**The example feature.** A linked test must name a case that exists (L1, L2), so the example test comes with its feature. `/qa-init` asks whether to install the example feature (default yes): a draft record `docs/features/example.md`, its case file, and `e2e/smoke/example.spec.ts`, linked to each other. A draft needs no code (M2), so the example adds no code-map entry. Together they show the whole chain, and `qa-check all` passes on them. The doctor reports "example feature still present" as a finding until they are removed (§14.1).

**Type-checked templates.** The kit's own repo has `@playwright/test` and `typescript` as dev dependencies, and its CI type-checks every TypeScript template against the installed Playwright version.

Scripts merged into `package.json` (existing keys kept): `test:e2e`, `test:e2e:smoke` (`--grep @smoke`), `test:e2e:nightly` (`--grep-invert @extended`), `qa:check`, `qa:coverage`, `qa:doctor`.

**Rules for reliable browser tests** (in the installed README):

- Check the page's own content, not only the URL. A URL check can pass in the moment before a redirect.
- Find elements by role and visible label, not by CSS class.
- No fixed waits. Use assertions that wait.
- Tests sign in only as dedicated test accounts.
- Each test removes the data it creates. Tests never call a full data reset.
- Cleanup refuses any environment except the one that the project file allows.
- Red means broken. A flaky test is fixed, or quarantined with `test.fixme` and an issue, within one working day.

### 8.5 Readers for other test tools

The link contract (§8.2) does not depend on Playwright. A reader finds the tests in the files of one test tool, and gives each test's file and name. L1–L6 then run unchanged. The manifest names the reader in `modules.automation.reader` (default `playwright`). A reader that is not built yet is a usage error.

| Reader | Where it finds the test's name | Ships in |
|---|---|---|
| `playwright` | `test("<name>", …)` | v0.1 |
| `vitest`, `jest` | `test("<name>", …)` and `it("<name>", …)` | Planned |
| `junit` (Java) | The `@DisplayName("<name>")` annotation | Planned |
| `xunit`, `nunit` (.NET) | The display name of the test | Planned |
| `pytest` (Python) | To design: a function name cannot contain the dash in a case ID | Planned |

A reader is built when a repository needs it. Results (§10) do not wait for a reader: they come from JUnit XML, which most test tools write.

## 9. Data index module (v0.1)

**What you get:** one JSON file with every feature and case. Your own tools read it, for example a viewer, a search, an issue form that names a case, or a dashboard. QA Kit does not need to know about them.

`qa-check index` writes the file (`modules.index.file`, default `qa-index.json`). It writes only when the records and case files pass their checks (R1–R6, C1–C10); otherwise it prints the problems and writes nothing. It works whether or not the module is on. `qa-check all` runs I1 only when the module is on:

```json
{
  "schemaVersion": 1,
  "caseIdPattern": "^[A-Z]{2,5}-\\d{2,3}$",
  "features": [
    { "id": "sign-in", "title": "Sign-in", "version": "1.0", "status": "active", "lastVerified": "2026-11-02", "journeys": ["sign-in:1"] }
  ],
  "cases": [
    { "id": "SIGN-01", "title": "A visitor signs in and lands on their home page", "priority": "P0", "type": "automated", "environment": "staging", "roles": ["visitor"], "tags": ["smoke"], "status": "active", "featureId": "sign-in", "featureTitle": "Sign-in" }
  ]
}
```

**Rules:**

- `cases` is one flat list. Each case carries `featureId` and `featureTitle`, so a tool that reads it needs no join.
- Every field is always present. A field with no value is `null`, or `[]` for a list.
- Retired cases are in the file, with `status: retired`, so a link to one still finds it.
- `caseIdPattern` is in the file, so every tool that reads the index finds case IDs in the same way. A tool that finds case IDs in free text, for example in an issue, uses this pattern, and keeps its own list of prefixes to ignore.
- The file is sorted by ID and has no time stamp. It changes only when a record or a case changes.
- **The format is a contract.** In one `schemaVersion`, fields are only added. To remove or rename a field, QA Kit increases `schemaVersion` and gives the steps in `docs/UPGRADING.md`.

| ID | Fails when |
|---|---|
| I1 | `qa-check index --check`: the index file in the repo is not what `qa-check index` would write. Run `qa-check index` and commit the file |

## 10. Results module (v0.2)

**What you get:** for each test run, which cases passed, failed or were skipped, by case ID.

- **Input:** the JUnit XML that the test tool writes. Playwright, Vitest, Jest, JUnit, the .NET test tools and pytest can all write it, some through a plugin. Each test's name starts with its case IDs, as in §8.2.
- `qa-check results <file>...` writes `qa-results.json` (each case ID with its outcome, test file and time, and the commit of the run) and prints a summary: passed, failed, skipped, and the P0 cases with no result.
- A test that names no case is listed as unlinked. An automated case with no result is listed as not run.
- `--failed-ids` prints the IDs of the failed cases, one per line, for a CI step that opens an issue or runs them again (with `qa-check select --format grep`).
- **For test managers, the JUnit XML is the neutral format.** Most test managers import it, so a team needs no adapter to see results there (§12).
- QA Kit keeps no history. Your CI or your test manager keeps the results of each run.

## 11. Documents module (v0.2)

**What you get:** documents built from the records, so that nobody writes the same facts twice.

| Document | What it holds |
|---|---|
| **View** | One record, for one audience. `settings.documents.views` names each view and the record sections that it shows, for example `"support": ["What it does", "Rules", "Who can do what", "Edge cases and known limits"]` |
| **Test plan** | The cases that `qa-check select` picks, with empty Result and Notes columns (§6.6) |
| **Manual** | All active records in one document, in the order of their journeys, then by title |

**Rules:**

- Every document has a stamp: the record version, the date verified, the commit, and the values version if a values file is set.
- Each value token shows its value (§5.2).
- Each draft record is marked as a draft.
- Markdown is the base output. PDF and Word are optional outputs. **To design before v0.2:** the tools for PDF and Word. They must run on Node alone, with no second language runtime, and make no network call while they build a document (no web fonts).
- The title, logo, footer and file names are settings. QA Kit ships no brand.

## 12. Test-manager adapters (v0.2 and later)

**What you get:** your cases, and the results of your runs, in the test manager that your testers use.

**Start without an adapter.** The JUnit XML from your test tool (§10) imports into most test managers. An adapter adds a full link: each case ID is mapped to the tool's own case, and each result goes to that case.

| Adapter | Ships in |
|---|---|
| Qase | v0.2 |
| Azure Test Plans | After v0.2. It needs an Azure DevOps test organisation to build against |
| Another tool, for example TestRail or Xray | When someone needs it. Write it against the interface below |

**Rules for every adapter:**

1. **The repository is the source of truth.** The adapter copies cases out. It never takes cases back in. Each copied case says: "Edit this case in the repository. Changes made here are overwritten."
2. `qa-sync check` is read-only. It reports the differences between the repository and the test manager, and fails when there are any. It is safe in a release gate.
3. `qa-sync push` copies the changes out. A person runs it, or a CI job on the release branch.
4. The map from each case ID to the tool's own ID is kept in a tag on the tool's case, or, if the tool has no such tag, in `qa-sync-map.json` in the repository.
5. A retired case is marked retired in the test manager, never deleted.
6. The connection follows the kit standard. Tokens come only from environment variables, for example `QASE_API_TOKEN`, never from a file. Azure DevOps uses `azureDevOps.organization` and `azureDevOps.project`, and `az login` or `AZURE_DEVOPS_EXT_PAT`.

**The interface.** An adapter does four things: read the tool's cases; create or update a case from a QA Kit case; mark a case retired; send the results of one run from `qa-results.json`. It says plainly what the tool cannot do.

**Azure Test Plans.** A result belongs to a test point (a case in a suite, with a configuration), not to the case itself, so the adapter maps cases to test points. Managing test plans needs the **Basic + Test Plans** access level. Without the adapter, results still reach Azure Pipelines through the JUnit XML and the **Publish Test Results** task.

## 13. Skills (Claude Code plugin)

Every skill is a thin wrapper over the scripts. The work must also run in a plain terminal and in CI.

| Skill | Does |
|---|---|
| `/qa-init` | Installs the kit into the current repo. Non-destructive: creates missing files, merges `package.json` scripts, never overwrites. Idempotent. Asks which modules to enable; a skipped module needs a reason. With the automation module on, asks whether to install the example feature (§8.4, default yes). Prints a created / merged / skipped summary. Never commits, installs packages, changes git config or deploys. See §13.2 |
| `/qa-discover` | Maps an existing repo's features. Reads the code (routes, pages, API handlers, jobs, database objects), proposes a feature list, and **waits for approval**. Then drafts, for each approved feature: a record (`status: draft`), a case file with case outlines, and its code-map entries. Removes the newly mapped paths from the baseline's `unmapped` list. Never sets `last_verified`. Never marks a case `automated`. Ends with a list of drafts, in a suggested order for verification (highest risk first) |
| `/qa-doctor` | Runs `qa-doctor.mjs` and explains each finding |
| `/qa-record <feature>` | Writes, updates or **verifies** a feature record and its case file against the code. Reads the code first; marks anything it cannot trace to code as **Assumed**, with who can confirm it. Sets `status: active` and `last_verified` only after checking every claim. The draft count falls by one |
| `/qa-plan <issue or feature>` | Before code: lists the behaviours, writes or updates the cases, chooses the layer for each (§8.1), and proposes the tests |

`/qa-review` (periodic coverage, flaky and slow-test review) ships with the results module in v0.2.

### 13.1 The adoption path for an existing repo

| Step | Command | Result | Kind of work |
|---|---|---|---|
| 1 | `/qa-init` | Structure, manifest, scripts, hooks, CI step, and the baseline of existing unmapped code and unlinked spec files | Predictable; safe to run again; minutes |
| 2 | `/qa-discover` | An approved feature list; draft records, case outlines and code-map entries. Mapped paths leave the baseline; the drafts appear in the draft count | Judgment; reviewed by a person |
| 3 | `/qa-record <feature>`, one feature at a time | The record checked against the code and made active; the draft count falls | Judgment; repeated over days or weeks |
| 4 | Day to day | `/qa-plan` before work; commit hook K1–K4; `qa:check` in CI; coverage view | Automatic |

A new repo skips step 2: it writes records as features are built.

**Why steps 1 and 2 are separate.** Step 1 must behave the same in every repo and never change content. Step 2 writes content and can be wrong. An agent that drafts many records at once writes some claims it did not check. Marking them as drafts keeps a wrong claim from reading like a verified one.

### 13.2 What `/qa-init` writes

The skill asks the questions; the installer `skills/qa-init/qa-init.mjs` does the writing, so the install also runs in a plain terminal. `plan` prints what it would do and writes nothing; `apply` does it. It runs only at the root of a git repo.

| Path | Rule |
|---|---|
| `scripts/qa-check.mjs`, `scripts/qa-doctor.mjs` | Created when absent. A copy that differs from the plugin's is kept and reported |
| `qa-kit.json` | Created when absent, from the template, with the answers. With no `package.json`, the `sdlc` steps call the scripts directly |
| `docs/features/README.md`, the code map (`{ "mappings": [] }`) | Created when absent |
| The `commit-msg` hook | In `core.hooksPath` (husky's `.husky/_` means `.husky/`), or else `.githooks/`. A new hook runs `node scripts/qa-check.mjs commit-msg "$1" \|\| exit 1`. An existing hook gets that line appended, unless it already runs the check, or has an `exec` line, after which an added line never runs: then the line is a next step |
| `.gitattributes` | The hook's path with `text eol=lf`, unless every file is already LF. A hook with CRLF line endings does not run |
| `.github/workflows/qa-kit.yml` | Created when absent, with `QA_TARGET_BRANCH`. A repo whose CI is only `azure-pipelines.yml` or `.gitlab-ci.yml` gets the two steps as a next step instead |
| The Playwright starter and the example feature (§8.4) | With the automation module on. `playwright.config.ts` only when no `playwright.config.*` exists |
| `.gitignore` | With the automation module on: `test-results/` and `playwright-report/` |
| `package.json` | When it exists: the scripts of §8.4 merged; a key that exists is kept. Never created |
| `govkit.json` | When it exists and the user agrees: the `qa-kit` guardrail (§14.2). With no `package.json`, without `expectsScripts` |
| `qa-baseline.json` | Last, when absent: `qa-check baseline --write` (§6.7), from the tracked files |

What it leaves to the user, as next steps: turning the hook on (`git config core.hooksPath .githooks`), marking a new hook executable when it is staged, installing Playwright, and replacing an older copy of a script.

## 14. The doctor — `qa-doctor.mjs`

### 14.1 Behaviour

- Reads `qa-kit.json`. If it is absent: says so, and points to `/qa-init`.
- For each module: OK, SKIPPED, MISSING or PLANNED (§5.4), with the missing files or scripts listed.
- For each companion: PLANNED (with its issue link) or OK when its own manifest is present.
- Reports QA Kit files found on disk but not declared ("installed but not in the manifest").
- Reports adoption progress as **findings, not failures**: the number of draft records, and the number of paths left in the baseline.
- Reports "example feature still present" as a finding while any file of the example feature (§8.4) exists.
- `--ci`: exit `1` if anything is MISSING, or if `qa-kit.json` does not exist. PLANNED never fails the run. Without `--ci` the doctor always exits `0`.
- `config`: prints the manifest as readable tables: the modules, the settings, and the `sdlc` steps.
- Dependency-free: Node built-ins and git. It runs before `npm install`.

**What each module needs when it is on.** A module that lacks any of these is MISSING, with the missing parts listed:

| Module | Needs |
|---|---|
| core (`vendored`) | `scripts/qa-check.mjs`, `scripts/qa-doctor.mjs`, the records README, the code map, a `commit-msg` hook that runs `qa-check commit-msg`, and a CI file that runs `qa-check all` and `qa-check commit-range`. When the repo has a `package.json`: its `qa:check` and `qa:doctor` scripts. A hook or CI step may run an npm script instead (`qa:commit-msg`, `qa:check`, `qa:commit-range`) when `package.json` defines that script |
| core (`native`) | An `evidence` entry for `records`, `cases`, `coupling` and `coverage`, and `links` when the automation module is on. Each is `npm run <script>` (the script must exist) or `commit-msg hook: <path>` (the file must exist) |
| automation | `specGlob`, and a reader that this version builds |
| index | The data index file |

The doctor finds the hook through `core.hooksPath` (when it is husky's `.husky/_`, in `.husky/`), or else the repo's hooks folder. It reads CI files from `.github/workflows/`, `azure-pipelines.yml` and `.gitlab-ci.yml`.

**Companions:** a companion is OK when `<name>.json` exists at the repo root. With `status: planned` and no such file, it is PLANNED, with its issue link (`issue` may be `null` until the issue exists). Any other status with no such file is MISSING.

**Installed but not in the manifest:** the data index file while the index module is off; a Playwright config while the automation module is off; a `qa-kit-<name>.json` that `companions` does not list.

**Findings:** the draft count (records whose frontmatter status is `draft`, read line by line), the baseline size per list, and the example feature files that still exist. None of them fails `--ci`.

### 14.2 Inside govkit's doctor

With no change to govkit, a repo adds one guardrail entry to `govkit.json`:

```json
"qa-kit": {
  "enabled": true,
  "description": "Feature records, test cases and their traceability checks",
  "expects": ["qa-kit.json", "scripts/qa-check.mjs", "scripts/qa-doctor.mjs"],
  "expectsScripts": ["qa:check", "qa:doctor"],
  "vendoredFrom": "techsilon-oss/qa-kit",
  "vendoredVersion": "0.1.0"
}
```

`/qa-init` offers to add this entry when `govkit.json` exists.

### 14.3 With govkit's `/sdlc`

**The guardrails do not depend on `/sdlc`.** They are the commit hook (K1–K4) and the CI step (`qa:check`), which run whether or not anyone uses a skill. `/sdlc` integration is a convenience.

**QA Kit never ships its own `/sdlc`.** Two skills with one name give advice that is almost right, which is worse than advice that is plainly wrong.

**The contract.** QA Kit declares its steps in the `sdlc` block of `qa-kit.json` (§5.4):

| Key | When govkit's `/sdlc` runs it |
|---|---|
| `plan` | While planning an issue, before code |
| `beforePr` | Before it opens a PR |
| `sessionClose` | At session close, to report coverage and draft counts |

govkit's `/sdlc` reads this block when `qa-kit.json` exists, and runs the steps in its own phases. This needs one small change in govkit: an extension point that reads sibling kits' `sdlc` blocks. Any future kit can use the same block. Until govkit ships the extension point, the steps run by hand and the guardrails still hold.

## 15. Conformance

A repo **conforms** to QA Kit v0.1 when:

1. Its records and case files meet §5 (key names and paths may differ, through settings).
2. Checks equivalent to R1–R6, C1–C10, M1–M3, L1–L6, and I1 when the data index is on, run in CI or in the release gate, and fail the run. R6, C9 and C10 apply only when their settings are set.
3. K1–K4 run at commit time, and also in CI over each push and pull request (§7.1).
4. A coverage view exists.
5. `qa-kit.json` declares the state, and the doctor reports no MISSING.

A repo that already has its own implementation declares `"implementation": "native"` and lists its evidence:

```json
"evidence": {
  "records": "npm run test",
  "cases": "npm run test",
  "links": "npm run test",
  "coupling": "commit-msg hook: <path>",
  "coverage": "npm run <coverage-script>"
}
```

The doctor checks that each named script exists. It does not run them.

## 16. Companion kits (shell)

Separate repos, built only when a real need starts one. Until then each is **PLANNED**: a line in the QA Kit README and a GitHub issue labelled `idea` in `qa-kit`.

| Kit | Would check | Trigger to build |
|---|---|---|
| `qa-kit-a11y` | Accessibility of key pages (an axe-based scan) | Before a public launch |
| `qa-kit-load` | Behaviour under many users at once | Before a public launch, or a known traffic event |
| `qa-kit-recon` | That the system of record and an external provider agree (for example every payment has a record, totals match) | When money or other external records exist |
| `qa-kit-restore` | That a backup restores into a scratch environment and works | Before the first real customer data |

Each issue states: what it would check, why, the trigger, and "ships nothing yet".

Security scans are not a QA Kit companion. They belong to the security kit that techsilon-oss plans, which collects scanner results in one place.

## 17. Engineering rules for the kit itself

- Runners (`qa-check.mjs`, `qa-doctor.mjs`) use Node built-ins plus **one** dependency in `qa-check.mjs`: the `yaml` npm package, built into the vendored file. `qa-kit` pins its version. Verify the current version of `yaml` before you change the pin.
- Node 22 or later. The minimum is the oldest Node LTS line that is still supported, and CI tests every supported LTS line ([kit standard](https://github.com/techsilon-oss/.github/blob/main/KIT-STANDARD.md), "Runtimes and dependencies"). Node 22 reaches its end of life on 2027-04-30; the first release after that date requires Node 24.
- `qa-check.mjs` ships as one file with `yaml` built in, so that a repository with no `package.json` (for example Java, .NET or Python) needs only Node (decided 2026-12-10). The readable source is `src/qa-check.mjs` in `qa-kit`. `npm run build` makes the vendored file with esbuild, a pinned dev dependency; the file's header names the `yaml` version and carries its licence notice. `npm test` fails when the vendored file does not match a fresh build. Edit the source, never the vendored file.
- Tests use `node:test`, with fixture repos under `test/fixtures/`. Every check ID (R1…L6, K1–K4) has a passing and a failing fixture.
- Vendored files are copied verbatim into a repo, and the manifest records `vendoredVersion`. Fix bugs in `qa-kit`, never in a copy.
- Messages are plain language: what, where, what to do.
- Semantic versioning. A change to a file format, a check ID or a manifest key is a minor version before 1.0, and is listed in `CHANGELOG.md`.
- License: MIT. Copyright holder: Techsilon LLC.

## 18. Roadmap

| Version | Adds |
|---|---|
| 0.1.0 | Core (records with draft and active states, cases, map, baseline, coverage, coupling K1–K4, `select`, R6, C9, C10) + automation (Playwright reader, link checks, Playwright starter) + data index (I1) + doctor + `/qa-init`, `/qa-discover`, `/qa-doctor`, `/qa-record`, `/qa-plan` + the `sdlc` block + companion shell. In govkit, separately: the `/sdlc` extension point |
| 0.2.0 | Results (§10); documents (§11); the Qase adapter (§12); `/qa-review`; a CI workflow template that saves the test tool's report |
| After 0.2.0 | The Azure Test Plans adapter; the Vitest and Jest readers |
| Later | Readers for JUnit, xUnit, NUnit and pytest, when a repository needs one; quarantine with expiry dates (`test.fixme` must name an issue and a date; the check fails after the date); a time budget for smoke tests |
