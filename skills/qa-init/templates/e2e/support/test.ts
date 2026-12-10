/**
 * The `test` every browser test imports. Installed by /qa-init from
 * techsilon-oss/qa-kit: fix bugs there, never in a copy.
 *
 *   import { test, expect } from "../support/test";
 *   test.use({ account: "member" });                 // start signed in
 *   test("ORD-01 A member places an order", { tag: "@smoke" }, async ({ page, cleanup }) => {
 *     const id = await createOrder(page);
 *     cleanup.add(() => deleteTestData("orders", [id]), "the order");
 *   });
 *
 * account: the test account the test starts as (none: signed out). If its saved
 *   session is missing (no E2E_PASSWORD), the test skips, or fails when
 *   E2E_REQUIRE_ACCOUNTS=true.
 * cleanup: steps that remove what the test created. They run after the test,
 *   pass or fail, newest first, and only in an environment that
 *   e2e/support/cleanup.ts allows.
 */
import { test as base } from "@playwright/test";
import { accountsRequired, authFile, hasSession, type E2ERole } from "./accounts";
import { assertCleanupAllowed, Cleanup } from "./cleanup";

export const test = base.extend<{ account: E2ERole | null; cleanup: Cleanup }>({
  account: [null, { option: true }],
  // The fixture callback is named `provide`, not Playwright's usual `use`, so a
  // React hooks lint rule does not read it as a React hook.
  storageState: async ({ account, storageState }, provide, testInfo) => {
    if (!account) return provide(storageState);
    if (!hasSession(account)) {
      if (accountsRequired()) throw new Error(`No saved session for the test ${account}: the setup project did not sign in.`);
      testInfo.skip(true, `No saved session for the test ${account}: set E2E_PASSWORD.`);
    }
    await provide(authFile(account));
  },
  // Playwright reads a fixture's dependencies from this destructuring; `{}` means none.
  // eslint-disable-next-line no-empty-pattern
  cleanup: async ({}, provide) => {
    const cleanup = new Cleanup(assertCleanupAllowed);
    await provide(cleanup);
    await cleanup.run();
  },
});

export { expect } from "@playwright/test";
