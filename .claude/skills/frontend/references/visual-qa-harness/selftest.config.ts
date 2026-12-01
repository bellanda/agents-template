/**
 * Playwright config of the harness SELF-TEST (`bun run qa:visual:selftest`): proves each check
 * of `checks-containers.ts` and the warning ratchet on minimal HTML built with `page.setContent`.
 * No dev server, no app code, one browser: a few seconds. Shared byte-for-byte across the fleet.
 */
import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: ".",
  // Not `*.spec.ts` on purpose: the app's visual projects match `e2e/visual/**/*.spec.ts`.
  testMatch: "checks.selftest.ts",
  fullyParallel: true,
  reporter: [["list"]],
  outputDir: "../../test-results/.playwright-selftest",
  projects: [
    {
      name: "selftest-phone",
      use: {
        ...devices["iPhone 15"],
        defaultBrowserType: "chromium",
        userAgent: devices["Desktop Chrome"].userAgent,
      },
    },
  ],
});
