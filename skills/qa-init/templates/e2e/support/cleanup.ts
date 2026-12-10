/**
 * Self-cleaning test data. A browser test creates its own data and removes it
 * at the end. Tests never call a full data reset: a reset also wipes the data
 * that people use by hand.
 *
 * The top part is a project file, installed by /qa-init; it is yours:
 *   1. ALLOWED_CLEANUP_HOSTS: the hosts where cleanup may delete data. Only a
 *      test environment. Never production.
 *   2. deleteTestData(): how your app deletes what a test created, for example
 *      through an admin API or a database client.
 *
 * Cleanup deletes through E2E_CLEANUP_URL (default: E2E_BASE_URL, then the dev
 * server). It refuses to run when that URL's host is not in ALLOWED_CLEANUP_HOSTS.
 */

// ── Project file: change these two. ──────────────────────────────────────────

/** The hosts where cleanup may delete data. Add your test environment's host. */
export const ALLOWED_CLEANUP_HOSTS: readonly string[] = ["localhost", "127.0.0.1"];

/** Deletes the test data of one kind, by ID. Write it for your app. */
export async function deleteTestData(kind: string, ids: readonly string[]): Promise<void> {
  if (ids.length === 0) return;
  throw new Error(`deleteTestData() is not written yet, so the ${kind} ${ids.join(", ")} stayed. Write it in e2e/support/cleanup.ts.`);
}

// ── Below: QA Kit's code. Fix bugs in techsilon-oss/qa-kit, never here. ─────

/** The URL that cleanup deletes through. */
export function cleanupTarget(env: Record<string, string | undefined> = process.env): string | undefined {
  return env.E2E_CLEANUP_URL || env.E2E_BASE_URL || "http://localhost:3000";
}

/** True when the URL's host is exactly one of the allowed hosts. */
export function isAllowedHost(url: string | undefined, allowed: readonly string[]): boolean {
  if (!url) return false;
  try {
    return allowed.includes(new URL(url).hostname);
  } catch {
    return false;
  }
}

/** Throws unless the cleanup target is an allowed host. */
export function assertCleanupAllowed(): void {
  const target = cleanupTarget();
  if (!isAllowedHost(target, ALLOWED_CLEANUP_HOSTS)) {
    throw new Error(
      `Cleanup refused to run against ${target ?? "no URL"}: its host is not in ALLOWED_CLEANUP_HOSTS ` +
        `(${ALLOWED_CLEANUP_HOSTS.join(", ")}) in e2e/support/cleanup.ts. The test's data was not removed.`,
    );
  }
}

/** The cleanup steps of one test. They run newest first; every step runs even if one fails. */
export class Cleanup {
  private steps: Array<{ label: string; fn: () => Promise<void> }> = [];
  private readonly guard: () => void;

  /** `guard` runs before any step, and throws to refuse the environment. */
  constructor(guard: () => void = assertCleanupAllowed) {
    this.guard = guard;
  }

  add(fn: () => Promise<void>, label = `step ${this.steps.length + 1}`): void {
    this.steps.push({ label, fn });
  }

  get size(): number {
    return this.steps.length;
  }

  /** Runs every step, newest first. Throws once at the end, listing what was left behind. */
  async run(): Promise<void> {
    const steps = [...this.steps].reverse();
    this.steps = [];
    if (steps.length === 0) return;
    this.guard();
    const failures: string[] = [];
    for (const step of steps) {
      try {
        await step.fn();
      } catch (e) {
        failures.push(`${step.label}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    if (failures.length > 0) throw new Error(`Cleanup left test data behind:\n  ${failures.join("\n  ")}`);
  }
}
