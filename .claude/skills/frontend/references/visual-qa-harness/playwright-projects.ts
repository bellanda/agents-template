/**
 * Playwright projects of the visual QA harness. Shared byte-for-byte across the fleet and IMPORTED
 * by the app's `frontend/playwright.config.ts` (since 2026-11-30; before, each app pasted a copy
 * of the projects and a new one, like `visual-mobile-xl`, meant editing 6 configs):
 *
 *   import { VISUAL_GLOB, VISUAL_PROJECTS } from "./e2e/visual/playwright-projects";
 *   projects: [
 *     { name: "iphone", testIgnore: VISUAL_GLOB, use: { ...devices["iPhone 15"] } },  // every
 *     ...VISUAL_PROJECTS,                                           // functional project ignores it
 *   ],
 *
 * The app's config also needs `outputDir: "test-results/.playwright"`: Playwright wipes
 * `outputDir` on every run, `--grep` included, so the default (`test-results`) would delete every
 * route's screenshots and `_parts` (akmeo, 2026-11-05). package.json:
 * `"qa:visual": "bun e2e/visual/run.ts"` and
 * `"qa:visual:selftest": "playwright test --config e2e/visual/selftest.config.ts"`.
 */
import {
  devices,
  type PlaywrightTestOptions,
  type PlaywrightWorkerOptions,
  type Project,
} from "@playwright/test";

/** Visual QA has its own opt-in projects (`bun run qa:visual`); the functional ones skip it. */
export const VISUAL_GLOB = "**/e2e/visual/**";
const VISUAL_SPECS = "**/e2e/visual/**/*.spec.ts";

// The QA screenshots must look like the user's phone: pt-BR dates/times and native inputs
// ("dd/mm/aaaa", "18:00", not "mm/dd/yyyy", "06:00 PM") and the store's clock.
// `locale` covers Intl/navigator only. Native <input type="date|time"> follow the browser process
// locale: on Linux headless Chromium that is the LANG env (verified 2026-11-05: `--lang` alone still
// rendered "08:00 AM"; LANG=pt_BR.UTF-8 renders "18:00").
const VISUAL_LOCALE: Pick<
  PlaywrightTestOptions & PlaywrightWorkerOptions,
  "locale" | "timezoneId" | "launchOptions" | "contextOptions"
> = {
  // Still shots: an auto-scrolling rail (nexarena home, 2026-11-30) was caught mid-scroll with
  // its first card cut. Apps honour `prefers-reduced-motion`; `emulateCoarsePointer` repeats it.
  contextOptions: { reducedMotion: "reduce" },
  locale: "pt-BR",
  timezoneId: "America/Sao_Paulo",
  launchOptions: {
    args: ["--lang=pt-BR"],
    env: { ...(process.env as Record<string, string>), LANG: "pt_BR.UTF-8", LANGUAGE: "pt_BR" },
  },
};

// iPhone 15 (390x844, DPR 3, touch). Real WebKit with VISUAL_WEBKIT=1; the default is Chromium
// emulation because on WSL WebKit lets XHRs bypass `page.route`, so mocks never apply.
const PHONE = {
  ...devices["iPhone 15"],
  ...VISUAL_LOCALE,
  ...(process.env.VISUAL_WEBKIT === "1"
    ? {}
    : { defaultBrowserType: "chromium" as const, userAgent: devices["Desktop Chrome"].userAgent }),
};
const DESKTOP = { ...devices["Desktop Chrome"], ...VISUAL_LOCALE };

type VisualProject = Project<PlaywrightTestOptions, PlaywrightWorkerOptions>;

export const VISUAL_PROJECTS: VisualProject[] = [
  { name: "visual-mobile", testMatch: VISUAL_SPECS, use: PHONE },
  // Same phone; the spec paints the largest font size (`data-font-size`) from the project name.
  { name: "visual-mobile-xl", testMatch: VISUAL_SPECS, use: PHONE },
  {
    name: "visual-tablet",
    testMatch: VISUAL_SPECS,
    use: { ...DESKTOP, viewport: { width: 820, height: 1180 } },
  },
  {
    name: "visual-desktop",
    testMatch: VISUAL_SPECS,
    use: { ...DESKTOP, viewport: { width: 1440, height: 900 } },
  },
];
