/**
 * Signs in each test account once per run and saves its session. Installed by
 * /qa-init from techsilon-oss/qa-kit: fix bugs there, never in a copy.
 *
 * Tests then start signed in: `test.use({ account: "member" })` (e2e/support/test.ts).
 * Without E2E_PASSWORD this setup skips, and so do the signed-in tests. With
 * E2E_REQUIRE_ACCOUNTS=true it fails instead.
 */
import { expect, test as setup } from "@playwright/test";
import { accountsRequired, authFile, e2ePassword, E2E_ACCOUNTS, signIn } from "./support/accounts";

for (const a of E2E_ACCOUNTS) {
  setup(`sign in as the test ${a.role}`, async ({ page }) => {
    const password = e2ePassword();
    if (!password) {
      if (accountsRequired()) throw new Error("E2E_PASSWORD is not set, and E2E_REQUIRE_ACCOUNTS is true.");
      setup.skip(true, "E2E_PASSWORD is not set, so the tests that start signed in skip.");
      return;
    }
    await signIn(page, a.email, password);
    await expect(
      page,
      `${a.email} did not reach ${a.landing}. Check that the account exists in this environment, ` +
        "that E2E_PASSWORD is its password, and the steps of signIn() in e2e/support/accounts.ts.",
    ).toHaveURL(a.landing, { timeout: 20_000 });
    await page.context().storageState({ path: authFile(a.role) });
  });
}
