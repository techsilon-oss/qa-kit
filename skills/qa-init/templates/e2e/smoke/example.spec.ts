/**
 * The example test. It proves the case EXMP-01 in docs/features/example.cases.yaml,
 * and shows the whole chain: record → case → test. Delete the three example
 * files once you have a real feature; the doctor reminds you until then.
 */
import { expect, test } from "../support/test";

test("EXMP-01 The home page shows its main heading", { tag: "@smoke" }, async ({ page }) => {
  await page.goto("/");
  // Check the page's own content, not only its URL.
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});
