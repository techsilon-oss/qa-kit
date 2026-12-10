---
id: refunds
title: Refunds
version: 1.0
last_verified:
status: draft
---

# Refunds

## What it does

A visitor signs in with an email and a password.

## Rules

- Five failed attempts lock the account for 15 minutes.
- A refund is allowed for {{value:refunds.windowDays}} days.

```md
A token in a code block is not checked: {{value:not.checked}}
```

## Who can do what

| Role | Can |
|---|---|
| Visitor | Sign in |

## How it works

The form posts to the sign-in handler.

```md
## This heading is inside a code block and is not a section
```

## Edge cases and known limits

None known.

## Where it's configured

`src/sign-in/config.ts`.

## How to test

See `sign-in.cases.yaml`.

## Where it lives

`src/sign-in/`.

## Decisions and history

- 1.0: first record.
