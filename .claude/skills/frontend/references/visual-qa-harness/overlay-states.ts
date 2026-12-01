/**
 * States the visual QA spec opens BY ITSELF and the extra captures around them: the ListToolbar
 * filters (phone) and "Mais filtros" popover (wide), the scroll shots of a dialog, and the shot
 * of a finding that sits outside the captured area. Lives apart from `visual-qa.spec.ts` (which
 * registers one test per route on import) so `checks.selftest.ts` can prove each state on a
 * minimal page. See README.md.
 */
import { expect, type Locator, type Page } from "@playwright/test";
import { runChecks, type Finding } from "./checks";

export const SETTLE_MS = 800;
const OVERLAY_TIMEOUT_MS = 5_000;
const MAX_SCROLL_SHOTS = 4;
/** Share of the scroller's height each scroll shot advances (the rest overlaps the last shot). */
const SCROLL_SHOT_STEP = 0.85;
const SCROLL_END_TOLERANCE_PX = 2;
const SCROLLABLE_MIN_EXTRA_PX = 8;
/** Extra PNGs per route x viewport for findings outside the captured area. */
const MAX_FINDING_SHOTS = 6;

// Hooks of the shared ListToolbar (`ui/list-toolbar.tsx`). The `data-slot` is the contract; the
// 2nd selector of each pair reads the widget's own pt-BR label (identical fleet-wide, the file is
// byte-shared), so the states are covered in a copy that does not carry the slot yet.
const FILTERS_TRIGGER =
  '[data-slot=list-toolbar-filters-trigger], button[aria-label^="Filtros e ordenação"]';
const MORE_FILTERS_TRIGGER =
  '[data-slot=list-toolbar-more-filters-trigger], [data-slot=list-toolbar] button[aria-haspopup=dialog]:has-text("Mais filtros")';
const MORE_FILTERS_PANEL = "[data-slot=list-toolbar-more-filters], [data-slot=popover-content]";
/** Any collapsed section of the filters surface (not a select or a popup trigger). */
const COLLAPSED_SECTION = "button[aria-expanded=false]:not([role=combobox]):not([aria-haspopup])";
/** Mark put on the dialog opened from the trigger (read by `filter-dialog-uneven`). */
const FILTER_DIALOG_MARK = "data-qa-filter-dialog";
const FILTER_DIALOG = `[${FILTER_DIALOG_MARK}]`;
const FORM_DIALOG = "[data-slot=form-dialog]";
/** Where the shared toolbar stacks its filters: a dialog, a popover, or in place inside a dialog. */
const STACKED_SURFACE = "[data-toolbar-surface=stacked]";
const MODAL_DIALOG = `[data-slot=dialog-content], ${FORM_DIALOG}, [data-slot=alert-dialog-content]`;

/** Route x viewport being measured, and the folder its PNGs go to. */
export interface ShotTarget {
  routeId: string;
  dir: string;
  viewport: string;
}

/**
 * Chromium's phone emulation (hasTouch) does NOT flip `(pointer: coarse)`, so the app's
 * `pointer-coarse:` touch-target rules never apply and every control would be measured at its
 * desktop size. Real WebKit/iOS already reports coarse, so this is a no-op there.
 */
export async function emulateCoarsePointer(page: Page) {
  if (page.context().browser()?.browserType().name() !== "chromium") return;
  const session = await page.context().newCDPSession(page);
  await session.send("Emulation.setEmulatedMedia", {
    features: [
      { name: "pointer", value: "coarse" },
      { name: "any-pointer", value: "coarse" },
      { name: "hover", value: "none" },
      // This CDP call REPLACES the emulated features: repeat the project's `reducedMotion`
      // (`playwright-projects.ts`), or auto-scrolling rails start moving again on phones.
      { name: "prefers-reduced-motion", value: "reduce" },
    ],
  });
}

/**
 * A dialog/settings hub scrolls INSIDE itself, so the main screenshot only shows its first
 * screen (the holiday section of `settings-hours` was never seen at 390). Scroll the largest
 * scrollable region of the open dialog and shoot each next screen as `<state>-scroll-N.png`.
 * Without a dialog, the same applies to a shell whose DOCUMENT never scrolls (optimuslar: the
 * page scrolls inside a `flex-1 overflow-y-auto` container, so the full-page shot stops at the
 * fold). Apps whose document scrolls keep zero extra shots: the full-page shot already has it all.
 * Returns how many px below the first screen the scroll shots covered.
 */
export async function captureScrolledDialog(
  page: Page,
  dir: string,
  state: string,
  dialogSelector = "[role=dialog]"
): Promise<number> {
  const handle = await page.evaluateHandle(
    ([selector, minExtra]) => {
      const pageHeight = document.scrollingElement?.scrollHeight ?? 0;
      const documentScrolls = pageHeight > window.innerHeight + minExtra;
      const dialog = document.querySelector(selector) ?? (documentScrolls ? null : document.body);
      if (!dialog) return null;
      const scrollers = Array.from(dialog.querySelectorAll<HTMLElement>("*")).filter(
        (el) =>
          /(auto|scroll)/.test(getComputedStyle(el).overflowY) &&
          el.scrollHeight > el.clientHeight + minExtra
      );
      scrollers.sort((a, b) => b.scrollHeight - a.scrollHeight);
      return scrollers[0] ?? null;
    },
    [dialogSelector, SCROLLABLE_MIN_EXTRA_PX] as const
  );
  const scroller = handle.asElement();
  if (!scroller) return 0;
  let coveredPx = 0;
  for (let shot = 1; shot <= MAX_SCROLL_SHOTS; shot++) {
    const step = await scroller.evaluate(
      (el, [share, endTolerance]) => {
        const before = el.scrollTop;
        el.scrollTop += el.clientHeight * share;
        const atEnd = el.scrollTop + el.clientHeight >= el.scrollHeight - endTolerance;
        return { movedPx: el.scrollTop - before, atEnd };
      },
      [SCROLL_SHOT_STEP, SCROLL_END_TOLERANCE_PX] as const
    );
    coveredPx += step.movedPx;
    await page.waitForTimeout(150);
    await page.screenshot({ path: `${dir}/${state}-scroll-${shot}.png` });
    if (step.atEnd) break;
  }
  return coveredPx;
}

/** DOM click: the dev-only devtools overlay and onboarding balloons eat real pointer events. */
async function clickFirstVisible(candidates: Locator): Promise<boolean> {
  for (const candidate of await candidates.all()) {
    if (!(await candidate.isVisible())) continue;
    await candidate.evaluate((element) => (element as HTMLElement).click());
    return true;
  }
  return false;
}

/**
 * Measures and shoots an overlay state the harness opened itself. Findings already present on
 * the page behind it (same kind + selector) are dropped: the base state reported them.
 */
async function measureOverlayState(
  page: Page,
  target: ShotTarget,
  state: string,
  base: Finding[]
): Promise<Finding[]> {
  const isMobile = state.startsWith("mobile");
  if (isMobile) await emulateCoarsePointer(page);
  await page.waitForTimeout(SETTLE_MS);
  const known = new Set(base.map((finding) => `${finding.kind}|${finding.selector}`));
  const found = await runChecks(page, target.routeId, state, isMobile);
  if (isMobile) await emulateCoarsePointer(page);
  await page.screenshot({ path: `${target.dir}/${state}.png` });
  return found.filter((finding) => !known.has(`${finding.kind}|${finding.selector}`));
}

/**
 * Phone: opens the ListToolbar filters, expands their "Mais filtros" section and measures the
 * result as `<viewport>-filters`.
 *
 * When the route's own `setup` left a dialog open, the toolbar measured is the one INSIDE that
 * dialog (emporion audit 2026-11-30: the sends dialog of a campaign has a ListToolbar whose
 * filters were never opened). Its trigger either opens a second dialog over the first (the check
 * `nested-dialog` then fires) or expands the filters in place, as a stacked surface in the same
 * dialog (the shared ListToolbar inside a dialog). A page toolbar BEHIND a dialog is never
 * clicked: Radix made it inert.
 */
export async function measureFiltersDialog(
  page: Page,
  target: ShotTarget,
  base: Finding[]
): Promise<Finding[]> {
  const openModals = page.locator(MODAL_DIALOG);
  const modalCount = await openModals.count();
  const host = modalCount > 0 ? openModals.last() : page.locator("body");
  const formDialogs = page.locator(FORM_DIALOG);
  const formDialogCount = await formDialogs.count();
  if (!(await clickFirstVisible(host.locator(FILTERS_TRIGGER)))) return [];

  const inPlaceSurface = host.locator(STACKED_SURFACE).first();
  await expect
    .poll(async () => (await formDialogs.count()) > formDialogCount || inPlaceSurface.isVisible(), {
      timeout: OVERLAY_TIMEOUT_MS,
    })
    .toBe(true);
  const opensDialog = (await formDialogs.count()) > formDialogCount;
  const state = `${target.viewport}-filters`;
  if (!opensDialog) {
    await clickFirstVisible(host.locator(`${STACKED_SURFACE} ${COLLAPSED_SECTION}`));
    return measureOverlayState(page, target, state, base);
  }
  const dialog = formDialogs.last();
  await dialog.evaluate((element, mark) => element.setAttribute(mark, ""), FILTER_DIALOG_MARK);
  await clickFirstVisible(page.locator(`${FILTER_DIALOG} ${COLLAPSED_SECTION}`));
  const findings = await measureOverlayState(page, target, state, base);
  await captureScrolledDialog(page, target.dir, state, FILTER_DIALOG);
  await page.keyboard.press("Escape");
  // Count, not `dialog` hidden: once it closes, `.last()` resolves to the dialog underneath.
  await expect(formDialogs).toHaveCount(formDialogCount, { timeout: OVERLAY_TIMEOUT_MS });
  return findings;
}

/** Wide screens: opens the toolbar's "Mais filtros" popover, measures it and closes it. */
export async function measureMoreFiltersPopover(
  page: Page,
  target: ShotTarget,
  base: Finding[]
): Promise<Finding[]> {
  if ((await page.locator(MODAL_DIALOG).count()) > 0) return [];
  if (!(await clickFirstVisible(page.locator(MORE_FILTERS_TRIGGER)))) return [];
  const panel = page.locator(MORE_FILTERS_PANEL).last();
  await expect(panel).toBeVisible({ timeout: OVERLAY_TIMEOUT_MS });
  const findings = await measureOverlayState(page, target, `${target.viewport}-more-filters`, base);
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden({ timeout: OVERLAY_TIMEOUT_MS });
  return findings;
}

/** Distance from the top of the first screen to the top of each anchored element, by anchor. */
export async function measureAnchorOffsets(
  page: Page,
  findings: Finding[]
): Promise<Map<string, number>> {
  const anchors = [...new Set(findings.flatMap((finding) => finding.anchor ?? []))];
  const tops = await page.evaluate(
    (selectors) =>
      selectors.map((selector) => {
        const element = document.querySelector(selector);
        return element ? element.getBoundingClientRect().top + window.scrollY : null;
      }),
    anchors
  );
  const offsets = new Map<string, number>();
  anchors.forEach((anchor, index) => {
    const top = tops[index];
    if (top !== null) offsets.set(anchor, top);
  });
  return offsets;
}

/**
 * The route PNGs stop at a capped height (long pages) or at the last scroll shot, while the
 * checks measure the whole DOM: a finding below that line was reported but never seen (emporion
 * audit 2026-11-30: the SeriesSection at the end of the dashboard). Each such finding gets its
 * own PNG, `<viewport>-finding-N.png`, and its `shot` names it so the report links it: the
 * screen around the element when it fits one, the element alone when it is taller.
 * `offsets` were measured BEFORE any capture scrolled the page (`measureAnchorOffsets`).
 */
export async function shootFindingsBelowCapture(
  page: Page,
  target: ShotTarget,
  findings: Finding[],
  offsets: Map<string, number>,
  capturedHeightPx: number
): Promise<void> {
  const shotByAnchor = new Map<string, string>();
  const viewportHeight = page.viewportSize()?.height ?? 0;
  for (const finding of findings) {
    const anchor = finding.anchor;
    if (!anchor || (offsets.get(anchor) ?? 0) < capturedHeightPx) continue;
    if (!shotByAnchor.has(anchor) && shotByAnchor.size < MAX_FINDING_SHOTS) {
      const shot = `${target.viewport}-finding-${shotByAnchor.size + 1}.png`;
      const element = page.locator(anchor);
      const box = await element.boundingBox().catch(() => null);
      if (!box) continue;
      await element.evaluate((el) => el.scrollIntoView({ block: "center", inline: "nearest" }));
      // Sections that load or fade in when scrolled into view need a beat (nexarena home,
      // 2026-11-30: the shot taken right after the scroll was a white screen).
      await page.waitForTimeout(SETTLE_MS);
      if (target.viewport.startsWith("mobile")) await emulateCoarsePointer(page);
      const path = `${target.dir}/${shot}`;
      if (box.height > viewportHeight) await element.screenshot({ path });
      else await page.screenshot({ path });
      shotByAnchor.set(anchor, shot);
    }
    finding.shot = shotByAnchor.get(anchor);
  }
  if (shotByAnchor.size > 0) await page.evaluate(() => window.scrollTo(0, 0));
}

const HIDDEN_FOR_SHOT_ATTRIBUTE = "data-qa-hidden-for-shot";

/**
 * A full-page capture grows the viewport to the page height only AFTER layout, so a bar fixed to
 * the bottom (mobile bottom nav, sticky action bar) is painted where the first screen ended: in
 * the MIDDLE of the PNG, over the content (kailos `vehicle-detail/mobile.png`, 2026-11-30).
 * Hides every `position: fixed` box anchored to the bottom edge and returns how many it hid; the
 * caller shoots the first screen separately so the bar is still seen where the person sees it.
 * The bulk `SelectionBar` (`[data-selection-bar]`) is hidden too: it is not `fixed` (it hangs
 * from a sticky host of the shell) but lands in the same place, and a `<screen>-selected` route
 * must show it in `<viewport>-first-screen.png`.
 * The hidden boxes run with `transition: none` (them and their descendants): `visibility` is a
 * transitionable property, so a bar with `transition-all` buttons was shot half hidden in the
 * full page and still invisible in the first screen right after the restore (kailos
 * `crm-bolsao-selected/desktop-first-screen.png` without the bar, 2026-12-01).
 */
export async function hideFixedBottomChrome(page: Page): Promise<number> {
  return page.evaluate((attribute) => {
    if (!document.querySelector(`style[${attribute}-style]`)) {
      const style = document.createElement("style");
      style.setAttribute(`${attribute}-style`, "");
      style.textContent = `[${attribute}], [${attribute}] * { transition: none !important; }`;
      document.head.append(style);
    }
    const anchoredToBottom = Array.from(document.body.querySelectorAll<HTMLElement>("*")).filter(
      (el) => {
        if (el.matches("[data-selection-bar]")) return true;
        if (getComputedStyle(el).position !== "fixed") return false;
        const r = el.getBoundingClientRect();
        // A BAR: at least half the screen wide. A floating button or the toast region stays.
        const isBar = r.height > 0 && r.width >= window.innerWidth / 2;
        return isBar && r.bottom >= window.innerHeight - 1 && r.top > window.innerHeight / 2;
      }
    );
    for (const el of anchoredToBottom) {
      el.setAttribute(attribute, el.style.visibility);
      el.style.visibility = "hidden";
    }
    return anchoredToBottom.length;
  }, HIDDEN_FOR_SHOT_ATTRIBUTE);
}

export async function restoreFixedBottomChrome(page: Page): Promise<void> {
  await page.evaluate((attribute) => {
    for (const el of Array.from(document.querySelectorAll<HTMLElement>(`[${attribute}]`))) {
      el.style.visibility = el.getAttribute(attribute) ?? "";
      // Commit the visible style while `transition: none` still applies, then let go of it.
      void getComputedStyle(el).visibility;
      el.removeAttribute(attribute);
    }
  }, HIDDEN_FOR_SHOT_ATTRIBUTE);
}
