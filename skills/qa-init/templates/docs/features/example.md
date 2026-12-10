---
id: example
title: Example feature
version: 0.1
case_prefix: EXMP
owner: qa
status: draft
---

# Example feature

An example installed by `/qa-init`. It shows a feature record, its case file (`example.cases.yaml`) and a linked browser test (`e2e/smoke/example.spec.ts`). Delete all three once you have a real feature. Until then, the doctor reports "the example feature is still present".

It is a draft, so it needs no `last_verified` date and maps from no code.

## What it does

The home page shows its main heading.

## Rules

- None. A real record lists the rules the feature enforces, one per line.

## Who can do what

| Role | Can |
|---|---|
| Anyone | Open the home page |

## How it works

The browser opens `/`, and the page renders a level-1 heading.

## Edge cases and known limits

None known.

## Where it's configured

Nowhere. A real record names the settings and environment variables that change the feature.

## How to test

See `example.cases.yaml`. EXMP-01 is automated by `e2e/smoke/example.spec.ts`.

## Where it lives

A real record names the code here, and the code map maps that code to this record.

## Decisions and history

- 0.1: installed by `/qa-init` as an example.
