/**
 * Project file: the test accounts. Installed by /qa-init; this file is yours.
 *
 * Browser tests sign in only as these accounts. Create them for tests alone:
 * never a real person, and never an account that people use by hand, so a test
 * never changes data that someone relies on.
 *
 * All accounts share one password, from E2E_PASSWORD. Keep it in a CI secret
 * and in your local environment, never in a file.
 *
 * To fill in:
 *   1. E2E_ACCOUNTS: one entry per role your tests need, with its email and
 *      the page that signing in lands on.
 *   2. signIn(): the steps of your app's sign-in form.
 */
import { existsSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "@playwright/test";

export type E2ERole = "member" | "admin";

export interface E2EAccount {
  role: E2ERole;
  email: string;
  /** The page that signing in lands this account on. */
  landing: RegExp;
}

/**
 * A URL whose path ends with `path`, before any "?" or "#". So
 * "/sign-in?next=/admin" does not count as having reached "/admin".
 */
export const pathIs = (path: string): RegExp =>
  new RegExp(`^[^?#]*${path.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}([?#]|$)`);

export const E2E_ACCOUNTS: readonly E2EAccount[] = [
  { role: "member", email: "e2e-member@example.com", landing: pathIs("/home") },
  { role: "admin", email: "e2e-admin@example.com", landing: pathIs("/admin") },
];

/** The steps of your sign-in form. Find fields by their visible label, not by CSS. */
export async function signIn(page: Page, email: string, password: string): Promise<void> {
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

// ── Below: QA Kit's code. Change the accounts and signIn() above. ────────────

export const account = (role: E2ERole): E2EAccount => {
  const found = E2E_ACCOUNTS.find((a) => a.role === role);
  if (!found) throw new Error(`No test account has the role "${role}". Add it to E2E_ACCOUNTS in e2e/support/accounts.ts.`);
  return found;
};

export const e2ePassword = (): string | undefined => process.env.E2E_PASSWORD || undefined;

export const accountsRequired = (): boolean => process.env.E2E_REQUIRE_ACCOUNTS === "true";

/** The saved session of a role, written by e2e/auth.setup.ts. e2e/.auth/ is not committed. */
export const authFile = (role: E2ERole): string => join("e2e", ".auth", `${role}.json`);

export const hasSession = (role: E2ERole): boolean => existsSync(authFile(role));
