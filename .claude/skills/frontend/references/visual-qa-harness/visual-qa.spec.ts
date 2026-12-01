/**
 * Visual QA: every registry route x viewport project. Saves a full-page screenshot, runs the
 * automated checks, appends findings to a per-test JSON part (merged by `build-report.ts`).
 * Hard findings fail the test; warnings go to the report and to the ratchet
 * (`warnings-baseline.ts`). See README.md.
 *
 * States the harness opens BY ITSELF on every route that has them (2026-11-30: only 2 of the
 * fleet's 75 list screens photographed their filters dialog, and that is where the phone bugs
 * were): the ListToolbar filters dialog on phones (`<viewport>-filters`) and the "Mais filtros"
 * popover on wide screens (`<viewport>-more-filters`). They live in `overlay-states.ts`.
 */
import { expect, test, type Page } from "@playwright/test";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { APP } from "../fixtures/session";
import { runChecks, watchRuntimeErrors } from "./checks";
import { installVisualMocks } from "./fixtures";
import { ORG_ID, ROUTES, type VisualRoute } from "./routes";
import {
  SETTLE_MS,
  captureScrolledDialog,
  emulateCoarsePointer,
  hideFixedBottomChrome,
  measureAnchorOffsets,
  measureFiltersDialog,
  measureMoreFiltersPopover,
  restoreFixedBottomChrome,
  shootFindingsBelowCapture,
  type ShotTarget,
} from "./overlay-states";
import { PARTS_DIR, VISUAL_OUT_DIR, type RunPart } from "./warnings-baseline";

/**
 * Contract of the app's `fixtures.ts`: `installVisualMocks(page, mode, route)`. The route is the
 * 3rd argument so app-specific route options (`anonymous`, `style`...) are read THERE and this
 * spec stays byte-identical across the fleet. A fixture that ignores it declares 2 parameters.
 */
type InstallVisualMocks = (
  page: Page,
  mode: NonNullable<VisualRoute["data"]>,
  route: VisualRoute
) => Promise<void>;
const installMocks: InstallVisualMocks = installVisualMocks;

const SHELL_TIMEOUT_MS = 30_000;
const NETWORK_IDLE_CAP_MS = 8_000;
const MAX_SHOT_VIEWPORTS = 2;
/** `<viewport>.png` + `-part-2..6`: 12 screens. A longer page is a list, already seen above. */
const MAX_PAGE_PARTS = 6;
const LIVE = process.env.E2E_LIVE === "1";
const LIVE_ORG_ID = process.env.E2E_LIVE_ORG_ID ?? ORG_ID;
/**
 * Largest per-person font size of the fleet (`lib/appearance/font-size.ts`, scale 1.25 on the
 * `<html>` font-size). The `visual-mobile-xl` project paints it the way the app does: the
 * attribute on `<html>`, after the app booted (its own boot would repaint the cached size).
 */
const FONT_SIZE_ATTRIBUTE = "data-font-size";
const LARGEST_FONT_SIZE_ID = "muito-grande";

/**
 * Phones run the app installed from the home screen (PWA), and installed mode adds controls to
 * the shell header (the reload button, `useIsStandalone`). Shooting the phone as a browser tab
 * hid the 2026-11-16 bug: the installed app wrapped the bell and the "⋮" onto a 2nd header row.
 * `navigator.standalone` is the iOS signal the app reads; the instance property shadows the
 * prototype getter in both Chromium and WebKit.
 */
async function emulateInstalledApp(page: Page) {
  await page.addInitScript(() => {
    try {
      Object.defineProperty(navigator, "standalone", { value: true, configurable: true });
    } catch {
      // A browser with a locked own property keeps its own value; the shot is still valid.
    }
  });
}

async function loginLive(page: Page) {
  await page.goto(APP.loginPath);
  await page.getByLabel(/e-?mail/i).fill(process.env.E2E_LIVE_EMAIL ?? "");
  await page.getByLabel(/senha/i).fill(process.env.E2E_LIVE_PASSWORD ?? "");
  await page.getByRole("button", { name: /entrar/i }).click();
  // Wait for the app to leave the login page: the next `goto` aborted the in-flight POST
  // `/auth/token` and every live route photographed the login form (kailos live pass 2026-12-01).
  await page.waitForURL((url) => !url.pathname.startsWith(APP.loginPath), { timeout: 30_000 });
}

/** Dev-only floating devtools buttons cover content in the screenshots. */
async function hideDevtools(page: Page) {
  await page.addStyleTag({
    content: `.tsqd-parent-container, [aria-label*="TanStack" i], [aria-label*="Tanstack query" i], img[alt*="TanStack" i] { display: none !important; }`,
  });
  await page.evaluate(() => {
    for (const el of Array.from(document.querySelectorAll<HTMLElement>("body *"))) {
      const text = el.textContent ?? "";
      const isRouterDevtools = /TanStack Router/.test(text) && text.length < 40;
      const isBodyChild = el.parentElement === document.body && text.includes("TanStack Router");
      if ((isRouterDevtools || isBodyChild) && getComputedStyle(el).position === "fixed")
        el.style.display = "none";
    }
  });
}

async function waitForScreen(page: Page, route: VisualRoute) {
  if (route.waitFor) {
    // Modal states (settings dialog) aria-hide the shell: wait for the modal itself.
    await expect(page.locator(route.waitFor).first()).toBeVisible({ timeout: SHELL_TIMEOUT_MS });
  } else {
    await expect(page.getByRole("button", { name: APP.appShellControl }).first()).toBeVisible({
      timeout: SHELL_TIMEOUT_MS,
    });
    // Some apps render the page h1 inside <main>, not the shell header (optimuslar).
    await expect(page.locator("header h1, main h1").first()).not.toBeEmpty({
      timeout: SHELL_TIMEOUT_MS,
    });
  }
  await page
    .waitForLoadState("networkidle", { timeout: NETWORK_IDLE_CAP_MS })
    .catch(() => undefined);
}

/**
 * The page as loaded: full-page shot capped at MAX_SHOT_VIEWPORTS screens, or the open dialog.
 * Returns the height (px from the top of the first screen) the PNGs of this state show, and the
 * names of the extra slices of a long page.
 */
async function captureBaseState(
  page: Page,
  target: ShotTarget,
  isMobile: boolean
): Promise<{ capturedHeightPx: number; pageParts: string[] }> {
  // Long lists would be unreadable once downscaled by the image viewer: cap the capture at
  // MAX_SHOT_VIEWPORTS screens tall (the checks still measure the whole DOM; a finding below the
  // cap gets its own PNG, `shootFindingsBelowCapture`).
  const size = page.viewportSize() ?? { width: 390, height: 844 };
  const pageHeight = await page.evaluate(() => document.documentElement.scrollHeight);
  // With a dialog open the page behind it is irrelevant (and a full-page shot shows the list
  // leaking below the overlay): shoot the viewport only; the dialog's own scroll is captured
  // by `captureScrolledDialog`.
  const hasDialog = (await page.locator("[role=dialog]").count()) > 0;
  // The PNG must show what was measured: re-apply the coarse pointer before EVERY capture
  // (anything that touched the emulated media in between would shoot desktop-sized controls).
  if (isMobile) await emulateCoarsePointer(page);
  const path = `${target.dir}/${target.viewport}.png`;
  const cappedHeight = Math.min(pageHeight, size.height * MAX_SHOT_VIEWPORTS);
  const clip = { x: 0, y: 0, width: size.width, height: cappedHeight };
  const pageParts: string[] = [];
  clearStalePageParts(target);
  if (hasDialog || pageHeight <= size.height) {
    await page.screenshot(hasDialog ? { path } : { path, fullPage: true, clip });
  } else {
    // The first screen as the person sees it, bottom bar included; then the long page without
    // the bar, which a full-page capture would paint in the middle (`hideFixedBottomChrome`).
    const hiddenBars = await hideFixedBottomChrome(page);
    await page.screenshot({ path, fullPage: true, clip });
    pageParts.push(...(await shootPageParts(page, target, clip, pageHeight)));
    await restoreFixedBottomChrome(page);
    if (hiddenBars > 0)
      await page.screenshot({ path: `${target.dir}/${target.viewport}-first-screen.png` });
  }
  if (isMobile) await emulateCoarsePointer(page);
  const scrolledPx = await captureScrolledDialog(page, target.dir, target.viewport);
  const shownPagePx = Math.max(cappedHeight * (pageParts.length + 1), size.height);
  return { capturedHeightPx: (hasDialog ? size.height : shownPagePx) + scrolledPx, pageParts };
}

const pagePartName = (viewport: string, partNumber: number) => `${viewport}-part-${partNumber}.png`;

/** A page that got shorter since the last filtered run must not keep its old slices around. */
function clearStalePageParts(target: ShotTarget): void {
  for (let partNumber = 2; partNumber <= MAX_PAGE_PARTS; partNumber++) {
    rmSync(`${target.dir}/${pagePartName(target.viewport, partNumber)}`, { force: true });
  }
}

/**
 * The rest of a page taller than the capped `<viewport>.png`, in slices of the same height:
 * `<viewport>-part-2.png`... Without them the lower sections of a long page were measured but
 * never SEEN (kailos `crm-adoption-leads-heatmap` phone stopped above the heatmap the person
 * complained about; emporion `dashboard-reports`, 2026-12-01). Called with the fixed bottom
 * bar hidden, like the capped shot.
 */
async function shootPageParts(
  page: Page,
  target: ShotTarget,
  firstClip: { x: number; y: number; width: number; height: number },
  pageHeight: number
): Promise<string[]> {
  const names: string[] = [];
  for (let partNumber = 2; partNumber <= MAX_PAGE_PARTS; partNumber++) {
    const y = firstClip.height * (partNumber - 1);
    if (y >= pageHeight) break;
    const clip = { ...firstClip, y, height: Math.min(firstClip.height, pageHeight - y) };
    const name = pagePartName(target.viewport, partNumber);
    await page.screenshot({ path: `${target.dir}/${name}`, fullPage: true, clip });
    names.push(name);
  }
  return names;
}

for (const route of ROUTES) {
  test(`visual ${route.id}`, async ({ page }, testInfo) => {
    // A `setup` opens a dialog or scrolls to a heavy chart: under a loaded machine those routes
    // ran out of the 45 s (kailos `crm-adoption-leads-heatmap`, 2026-11-30). Triple timeout.
    if (route.setup) test.slow();
    const viewport = testInfo.project.name.replace(/^visual-/, "");
    const isMobile = viewport.startsWith("mobile");
    const runtimeFindings = watchRuntimeErrors(page, route.id, viewport);
    if (isMobile) await emulateInstalledApp(page);

    if (LIVE) await loginLive(page);
    else await installMocks(page, route.data ?? "worst", route);
    await page.goto(route.path.replace(ORG_ID, LIVE_ORG_ID));
    await waitForScreen(page, route);
    if (viewport.endsWith("-xl")) {
      await page.evaluate(
        ([attribute, id]) => document.documentElement.setAttribute(attribute, id),
        [FONT_SIZE_ATTRIBUTE, LARGEST_FONT_SIZE_ID]
      );
    }
    await route.setup?.(page);
    // After navigation: Playwright's own emulateMedia calls replace CDP media features.
    if (isMobile) await emulateCoarsePointer(page);
    await page.waitForTimeout(SETTLE_MS);
    await hideDevtools(page);

    // Measure BEFORE the full-page screenshot: it resizes the viewport via CDP and resets the
    // emulated media features (pointer: coarse), which would hide the touch-target rules.
    const baseFindings = await runChecks(page, route.id, viewport, isMobile);
    const target: ShotTarget = {
      routeId: route.id,
      dir: `${VISUAL_OUT_DIR}/${route.id}`,
      viewport,
    };
    mkdirSync(target.dir, { recursive: true });
    const offsets = await measureAnchorOffsets(page, baseFindings);
    const { capturedHeightPx, pageParts } = await captureBaseState(page, target, isMobile);
    // Before the overlay state: its own measurement re-assigns the anchors.
    await shootFindingsBelowCapture(page, target, baseFindings, offsets, capturedHeightPx);

    const overlayFindings = isMobile
      ? await measureFiltersDialog(page, target, baseFindings)
      : await measureMoreFiltersPopover(page, target, baseFindings);
    // `anchor` only locates the element while this page is open: it stays out of the report.
    const findings = [...baseFindings, ...overlayFindings, ...runtimeFindings].map(
      ({ anchor: _anchor, ...finding }) => finding
    );
    const part: RunPart = {
      routeId: route.id,
      states: [viewport, `${viewport}-filters`, `${viewport}-more-filters`],
      findings,
      pageParts,
    };
    mkdirSync(PARTS_DIR, { recursive: true });
    writeFileSync(`${PARTS_DIR}/${route.id}__${viewport}.json`, JSON.stringify(part));

    const hard = findings.filter((finding) => finding.severity === "hard");
    expect(
      hard,
      hard.map((f) => `[${f.viewport}] [${f.kind}] ${f.selector} :: ${f.detail}`).join("\n")
    ).toEqual([]);
  });
}
