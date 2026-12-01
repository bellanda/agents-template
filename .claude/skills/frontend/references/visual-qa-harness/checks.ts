/**
 * App-agnostic automated visual checks (visual QA harness, 2026-11-05).
 * Everything here runs inside the page via `page.evaluate`; nothing knows about Kailos routes.
 * Findings are `hard` (fail the test) or `warn` (report only). See README.md.
 * The container-level checks of 2026-11-30 (ragged chips, clipped inner scroll, nested dialog,
 * filters dialog) live in `checks-containers.ts`; `runChecks` runs both and merges the findings.
 */
import type { ConsoleMessage, Page } from "@playwright/test";
import { collectDetailFindings } from "./checks-details";
import { collectContainerFindings, type RawFinding } from "./checks-containers";

export type Severity = "hard" | "warn";

export interface Finding {
  routeId: string;
  viewport: string;
  severity: Severity;
  kind: string;
  selector: string;
  detail: string;
  /** CSS locator of the flagged element while the page is open (set by the in-page checks). */
  anchor?: string;
  /** PNG (relative to the route folder) shot for a finding outside the captured area. */
  shot?: string;
}

const MIN_TOUCH_TARGET_PX = 36;
/** Buttons of one row further apart than this are not a group (a "voltar" and an action at the
 * two ends of a header, `justify-between`): free space sits between them, nothing to even out. */
const SIBLING_GROUP_MAX_GAP_PX = 48;
/** Per page state and kind. A count that reaches it is a floor, not the number: the warning
 * ratchet (`warnings-baseline.ts`) refuses to accept such an entry. */
export const MAX_FINDINGS_PER_KIND = 12;
const OVERLAP_TOLERANCE_PX = 2;
/**
 * Alignment + sibling-button rule (fleet rule 2026-11-30, gate `frontend` item 10b; user request
 * after Marcelo's phone screenshots of kailos Pendências/Preparação). Phone viewport only.
 */
const LABEL_CENTER_TOLERANCE_PX = 3;
const ACTION_ROW_SIZE_TOLERANCE_PX = 1;
const WRAPPED_BUTTON_WIDTH_TOLERANCE_PX = 8;
const MAX_BUTTONS_PER_PHONE_ROW = 2;
/** Below this width a button is icon-only for the sibling-button rule (text buttons only). */
const MIN_TEXT_BUTTON_WIDTH_PX = 48;

/** Runs in the browser. Kept as ONE self-contained function (no closures over node scope). */
function collectInPage(args: {
  isMobile: boolean;
  minTouch: number;
  overlapTol: number;
  labelCenterTol: number;
  actionRowTol: number;
  wrappedButtonTol: number;
  maxButtonsPerRow: number;
  minTextButtonWidth: number;
  siblingGroupMaxGap: number;
}) {
  const out: RawFinding[] = [];
  // Dev-only overlays (TanStack Query/Router devtools) are not the product UI.
  const DEV_TOOLS =
    ".tsqd-parent-container, [class*='tsqd'], [class*='TanStackRouterDevtools'], [class^='go']";
  // Opt-out for sample galleries (a showcase of components, not a screen; e.g. the Appearance
  // dialog's `AppStyleSamples`): the touch-target, alignment and button checks skip the subtree.
  // Overflow checks still measure it: a gallery that widens the page is a real bug.
  // `[aria-hidden='true']`: what Radix hides behind an open modal is the page of ANOTHER state;
  // measuring it repeated that page's findings on every dialog route (emporion audit 2026-11-30:
  // `campaign-sends-dialog` repeated the `uneven-sibling-buttons` of `campaign-detail`).
  const SKIPPED = `${DEV_TOOLS}, [data-qa-ignore], [aria-hidden='true']`;
  const vw = document.documentElement.clientWidth;
  const vh = window.innerHeight;

  const ANCHOR_ATTRIBUTE = "data-qa-anchor-page";
  for (const stale of Array.from(document.querySelectorAll(`[${ANCHOR_ATTRIBUTE}]`)))
    stale.removeAttribute(ANCHOR_ATTRIBUTE);
  const anchors = new Map<string, string>();
  const selectorOf = (el: Element): string => {
    const id = el.getAttribute("data-testid") || el.id;
    const cls = String((el as HTMLElement).className || "")
      .split(/\s+/)
      .filter((c) => c && !c.includes(":") && !c.startsWith("[") && c.length < 24)
      .slice(0, 3)
      .join(".");
    const text = (el.textContent || el.getAttribute("aria-label") || "").trim().slice(0, 32);
    const selector = `${el.tagName.toLowerCase()}${id ? `#${id}` : ""}${cls ? `.${cls}` : ""}${text ? ` "${text}"` : ""}`;
    // Every element described in a finding gets an anchor, so the spec can scroll to it and
    // shoot it when it sits outside the captured area (`anchor` of the finding, see below).
    if (!anchors.has(selector)) {
      el.setAttribute(ANCHOR_ATTRIBUTE, String(anchors.size));
      anchors.set(selector, `[${ANCHOR_ATTRIBUTE}="${anchors.size}"]`);
    }
    return selector;
  };
  /** CSS locator of the element a finding starts with (the culprit comes first in `selector`). */
  const anchorOf = (selector: string): string | undefined => {
    const described = [...anchors.keys()].filter((key) => selector.startsWith(key));
    const longest = described.sort((a, b) => b.length - a.length)[0];
    return longest === undefined ? undefined : anchors.get(longest);
  };
  const isVisible = (el: Element): boolean => {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return false;
    const s = getComputedStyle(el);
    return s.visibility !== "hidden" && s.display !== "none" && Number(s.opacity) > 0.01;
  };
  /** True when an ancestor scrolls/clips horizontally on purpose (carousel, table wrapper, sr-only). */
  const insideClipper = (el: Element): boolean => {
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (/(auto|scroll|hidden|clip)/.test(s.overflowX)) {
        const pr = p.getBoundingClientRect();
        if (pr.right <= vw + 1 && pr.left >= -1) return true;
      }
    }
    return false;
  };

  // 1. Document horizontal overflow (hard).
  const docEl = document.documentElement;
  if (docEl.scrollWidth > docEl.clientWidth + 1) {
    out.push({
      severity: "hard",
      kind: "document-overflow",
      selector: "html",
      detail: `scrollWidth=${docEl.scrollWidth} clientWidth=${docEl.clientWidth}`,
    });
  }
  const main = document.querySelector("main");
  if (main && main.scrollWidth > main.clientWidth + 1) {
    const ov = getComputedStyle(main).overflowX;
    if (ov === "visible" || ov === "hidden") {
      out.push({
        severity: "hard",
        kind: "main-overflow",
        selector: selectorOf(main),
        detail: `main scrollWidth=${main.scrollWidth} clientWidth=${main.clientWidth}`,
      });
    }
  }

  // 2. Visible element wider than / past the viewport (hard). Leaf-most culprits only.
  const all = Array.from(document.body.querySelectorAll<HTMLElement>("*"));
  const offscreen = all.filter((el) => {
    if (!isVisible(el) || insideClipper(el)) return false;
    if (el.closest("[data-sonner-toaster],[aria-hidden='true'],.sr-only")) return false;
    const r = el.getBoundingClientRect();
    return r.right > vw + 1 || r.left < -1;
  });
  for (const el of offscreen
    .filter((el) => !Array.from(el.children).some((c) => offscreen.includes(c as HTMLElement)))
    .slice(0, 12)) {
    const r = el.getBoundingClientRect();
    out.push({
      severity: "hard",
      kind: "past-viewport",
      selector: selectorOf(el),
      detail: `left=${Math.round(r.left)} right=${Math.round(r.right)} viewport=${vw}`,
    });
  }

  /**
   * Visually hidden for sighted users (`sr-only` and its responsive forms, e.g. `max-md:sr-only`):
   * read from the COMPUTED style, never from the class name (emporion audit 2026-11-30: 32 false
   * `text-clipped-no-ellipsis` on `max-md:sr-only` button labels).
   */
  const isClippedAway = (el: Element): boolean => {
    const s = getComputedStyle(el);
    if (s.position !== "absolute") return false;
    const r = el.getBoundingClientRect();
    const isOnePixelBox = r.width <= 1 && r.height <= 1;
    const isClipped = /^rect\(0(px)?,? 0(px)?,? 0(px)?,? 0(px)?\)$/.test(s.clip);
    return isOnePixelBox || isClipped || s.clipPath === "inset(50%)";
  };
  /** An `<a>` laid out inline next to text of its parent, or inside a table cell / list item. */
  const isInlineLink = (el: Element): boolean => {
    if (el.closest("p, li, td, th, dd, label")) return true;
    if (!getComputedStyle(el).display.startsWith("inline")) return false;
    return Array.from(el.parentElement?.childNodes ?? []).some(
      (n) => n.nodeType === Node.TEXT_NODE && !!n.textContent?.trim()
    );
  };
  /**
   * A link of a clickable card that opens what the card itself opens (DataList `onRowClick`: a
   * click anywhere on the card opens the row). The card is the touch target and the link is the
   * focusable twin of that click, so its own height does not matter (promoservice audit
   * 2026-11-30: 242 false `small-touch-target`). Exempt: the card's FIRST link and any other
   * link with the same `href` (stock list: SKU and name both open the part). A link to somewhere
   * else is still measured. The card is the outermost ancestor with `cursor: pointer`, or one
   * that declares itself with `data-row-clickable` (a custom card without the cursor).
   */
  const isPrimaryLinkOfClickableCard = (el: Element): boolean => {
    if (!(el instanceof HTMLAnchorElement)) return false;
    let card: Element | null = el.closest("[data-row-clickable]");
    for (let p = card ? null : el.parentElement; p && p !== document.body; p = p.parentElement) {
      if (getComputedStyle(p).cursor !== "pointer") break;
      card = p;
    }
    if (!card || card.closest("a, button, label, [role=button]")) return false;
    const box = card.getBoundingClientRect();
    if (box.width < args.minTouch || box.height < args.minTouch) return false;
    const firstLink = card.querySelector<HTMLAnchorElement>("a[href]");
    return firstLink === el || firstLink?.href === el.href;
  };
  /** The control's box grown by `::before`/`::after` pseudo-elements placed with negative insets. */
  const extendedHitBox = (el: Element, r: DOMRect): { width: number; height: number } => {
    let { width, height } = r;
    // A disabled control (`disabled:pointer-events-none`) passes `pointer-events: none` down to
    // its pseudo-elements by inheritance: that says nothing about the hit area it has once
    // enabled (kailos `fipe`, dependent Combobox still disabled, 2026-12-01: 24px trigger with
    // `pointer-coarse:after:-inset-1.5` reported). Only a pseudo that opts out by itself counts.
    const inheritsNoPointer = getComputedStyle(el).pointerEvents === "none";
    for (const pseudo of ["::before", "::after"]) {
      const s = getComputedStyle(el, pseudo);
      if (s.content === "none" || s.position !== "absolute") continue;
      if (s.pointerEvents === "none" && !inheritsNoPointer) continue;
      const inset = (v: string) => (v === "auto" ? 0 : Math.max(0, -parseFloat(v) || 0));
      width = Math.max(width, r.width + inset(s.left) + inset(s.right));
      height = Math.max(height, r.height + inset(s.top) + inset(s.bottom));
    }
    return { width, height };
  };

  // 3. Touch targets (warn, mobile only).
  if (args.isMobile) {
    const targets = Array.from(
      document.querySelectorAll<HTMLElement>(
        "button, a[href], [role=button], [role=tab], [role=menuitem], input:not([type=hidden]), select, textarea, [role=checkbox], [role=switch]"
      )
    );
    for (const el of targets) {
      if (!isVisible(el) || el.closest("[aria-hidden='true']") || el.closest(SKIPPED)) continue;
      // A visually hidden input (`sr-only` radio/checkbox/file) is driven by its label or card.
      if (el.closest(".sr-only") || isClippedAway(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.right < 0 || r.left > vw) continue;
      // Inline links in running text or in a table cell are exempt (WCAG 2.5.8 inline exception).
      if (el.tagName === "A" && r.height < args.minTouch && isInlineLink(el)) continue;
      if (isPrimaryLinkOfClickableCard(el)) continue;
      if (r.width < args.minTouch || r.height < args.minTouch) {
        // A pseudo-element with a negative inset extends the hit area (shadcn Checkbox/Switch,
        // FieldHint). Measured from the computed insets, so it also works below the fold.
        const hit = extendedHitBox(el, r);
        if (hit.width >= args.minTouch && hit.height >= args.minTouch) continue;
        // A pseudo-element can extend the hit area past the box (shadcn Checkbox, FieldHint):
        // probe points around the centre and accept when they still land on this control.
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        const half = args.minTouch / 2 - 1;
        const hits = (x: number, y: number) => {
          const hit = document.elementFromPoint(x, y);
          return !!hit && (hit === el || el.contains(hit));
        };
        const extended =
          hits(cx - half, cy) && hits(cx + half, cy) && hits(cx, cy - half) && hits(cx, cy + half);
        if (extended) continue;
        out.push({
          severity: "warn",
          kind: "small-touch-target",
          selector: selectorOf(el),
          detail: `${Math.round(r.width)}x${Math.round(r.height)} (min-h ${getComputedStyle(el).minHeight}, pointer-coarse ${matchMedia("(pointer: coarse)").matches})`,
        });
      }
    }
  }

  // 4. Open dialog: footer / primary button inside the viewport (hard) and dialog not taller than viewport.
  for (const dialog of Array.from(
    document.querySelectorAll<HTMLElement>("[role=dialog], [role=alertdialog]")
  )) {
    if (!isVisible(dialog) || dialog.closest(SKIPPED)) continue;
    const dr = dialog.getBoundingClientRect();
    if (dr.bottom > vh + 1 || dr.top < -1 || dr.right > vw + 1 || dr.left < -1) {
      out.push({
        severity: "hard",
        kind: "dialog-off-screen",
        selector: selectorOf(dialog),
        detail: `rect top=${Math.round(dr.top)} bottom=${Math.round(dr.bottom)} left=${Math.round(dr.left)} right=${Math.round(dr.right)} viewport=${vw}x${vh}`,
      });
    }
    const footerButtons = Array.from(
      dialog.querySelectorAll<HTMLElement>("[data-slot=dialog-footer] button, footer button")
    ).filter(isVisible);
    for (const btn of footerButtons) {
      const r = btn.getBoundingClientRect();
      if (r.bottom > vh + 1 || r.top < 0 || r.right > vw + 1 || r.left < -1) {
        out.push({
          severity: "hard",
          kind: "dialog-footer-off-screen",
          selector: selectorOf(btn),
          detail: `button top=${Math.round(r.top)} bottom=${Math.round(r.bottom)} viewport=${vw}x${vh}`,
        });
      }
    }
  }

  // 5. Overlapping siblings in header / toolbar rows (warn): direct children of a flex row
  // whose boxes intersect (clipping is fine; overlap is not).
  const rows = Array.from(
    document.querySelectorAll<HTMLElement>(
      "header, [role=toolbar], [data-slot=toolbar], main > div > div"
    )
  ).filter(
    (row) =>
      isVisible(row) && !row.closest(SKIPPED) && getComputedStyle(row).display.includes("flex")
  );
  for (const row of rows) {
    const kids = Array.from(row.children).filter(
      // Out-of-flow and sticky boxes sit over their siblings by design (a sticky save bar).
      (k) => isVisible(k) && !/absolute|fixed|sticky/.test(getComputedStyle(k).position)
    );
    for (let i = 0; i < kids.length; i++) {
      for (let j = i + 1; j < kids.length; j++) {
        const a = kids[i].getBoundingClientRect();
        const b = kids[j].getBoundingClientRect();
        const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (w > args.overlapTol && h > args.overlapTol) {
          out.push({
            severity: "warn",
            kind: "overlapping-siblings",
            selector: `${selectorOf(kids[i])}  x  ${selectorOf(kids[j])}`,
            detail: `overlap ${Math.round(w)}x${Math.round(h)}px in ${selectorOf(row)}`,
          });
        }
      }
    }
  }

  // 6. Text clipped WITHOUT an ellipsis (warn): overflow hidden + scrollWidth > clientWidth and
  // no text-overflow:ellipsis / line-clamp => letters cut mid-glyph.
  for (const el of all) {
    if (!isVisible(el) || el.children.length > 0 || !el.textContent?.trim()) continue;
    if (isClippedAway(el) || el.closest(SKIPPED)) continue;
    const s = getComputedStyle(el);
    if (!/(hidden|clip)/.test(s.overflowX) || el.scrollWidth <= el.clientWidth + 1) continue;
    if (s.textOverflow === "ellipsis" || s.webkitLineClamp !== "none") continue;
    out.push({
      severity: "warn",
      kind: "text-clipped-no-ellipsis",
      selector: selectorOf(el),
      detail: `scrollWidth=${el.scrollWidth} clientWidth=${el.clientWidth}`,
    });
  }

  // 6b. Same defect one level up (kailos audit 2026-11-30): a `truncate` WRAPPER whose child is a
  // box (block, flex, inline-flex, grid...). `text-overflow: ellipsis` only applies to the
  // wrapper's own inline text, so the child is cut at the edge with no "…". Fix: put `truncate`
  // (+ `min-w-0`) on the element that holds the text.
  for (const el of all) {
    if (el.children.length === 0 || !isVisible(el) || el.closest(SKIPPED)) continue;
    const s = getComputedStyle(el);
    if (s.textOverflow !== "ellipsis" || !/(hidden|clip)/.test(s.overflowX)) continue;
    if (el.scrollWidth <= el.clientWidth + 1) continue;
    const edge = el.getBoundingClientRect().right;
    const cutChild = Array.from(el.children).find(
      (child) =>
        isVisible(child) &&
        !!child.textContent?.trim() &&
        !/^(inline|contents)$/.test(getComputedStyle(child).display) &&
        child.getBoundingClientRect().right > edge + 1
    );
    if (!cutChild) continue;
    out.push({
      severity: "warn",
      kind: "text-clipped-no-ellipsis",
      selector: selectorOf(cutChild),
      detail: `cut by a truncate wrapper (scrollWidth=${el.scrollWidth} clientWidth=${el.clientWidth}) with no ellipsis: the ellipsis only reaches inline text, move truncate + min-w-0 to this element`,
    });
  }

  // 7. Wrapped tab lists (warn): a tablist taller than 1.5 rows.
  for (const list of Array.from(document.querySelectorAll<HTMLElement>("[role=tablist]"))) {
    if (!isVisible(list) || list.closest(SKIPPED)) continue;
    const tabs = Array.from(list.querySelectorAll<HTMLElement>("[role=tab]")).filter(isVisible);
    const tallest = Math.max(0, ...tabs.map((t) => t.getBoundingClientRect().height));
    if (tallest > 0 && list.getBoundingClientRect().height > tallest * 1.5) {
      out.push({
        severity: "warn",
        kind: "tablist-wraps",
        selector: selectorOf(list),
        detail: `list height ${Math.round(list.getBoundingClientRect().height)} vs tab ${Math.round(tallest)}`,
      });
    }
  }

  // 8. Shell header on two rows (hard, phone only): every control of `[data-app-header]`
  // shares one line. With `flex-wrap` and a 14rem title basis, the installed app's reload
  // button pushed the bell and "⋮" under the sidebar trigger (2026-11-16). Desktop may wrap
  // on purpose (page actions next to a long title), so only phones are held to one row.
  const header = document.querySelector<HTMLElement>("[data-app-header]");
  if (args.isMobile && header && isVisible(header) && !header.closest(SKIPPED)) {
    const controls = Array.from(header.querySelectorAll<HTMLElement>("button, a[href]")).filter(
      isVisible
    );
    const middles = controls.map((c) => {
      const r = c.getBoundingClientRect();
      return r.top + r.height / 2;
    });
    const spread = controls.length > 1 ? Math.max(...middles) - Math.min(...middles) : 0;
    if (spread > args.minTouch / 2) {
      out.push({
        severity: "hard",
        kind: "header-wraps",
        selector: selectorOf(header),
        detail: `header controls span ${Math.round(spread)}px vertically (one row expected)`,
      });
    }
  }

  if (args.isMobile) {
    const centerY = (el: Element): number => {
      const r = el.getBoundingClientRect();
      return r.top + r.height / 2;
    };
    const visibleChildren = (el: Element): Element[] => Array.from(el.children).filter(isVisible);
    /** Groups boxes that share a visual row (their vertical centres are within half a box). */
    const visualRows = (els: Element[]): Element[][] => {
      const rows: Element[][] = [];
      for (const el of [...els].sort((a, b) => centerY(a) - centerY(b))) {
        const row = rows[rows.length - 1];
        const near =
          row && Math.abs(centerY(row[0]) - centerY(el)) < el.getBoundingClientRect().height / 2;
        if (near) row.push(el);
        else rows.push([el]);
      }
      return rows;
    };
    const CONTROL = "button, a, input, select, textarea, [role]";
    /**
     * Vertical centres of the label's TEXT: its first line and the whole text block. The label
     * BOX is not the text: with the grid/flex default `align-items: stretch` the box is as tall
     * as the row (so its centre matches the control) while the glyphs sit at the top.
     */
    const textCenters = (el: Element): number[] => {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      const rects: DOMRect[] = [];
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (!node.textContent?.trim()) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        rects.push(
          ...Array.from(range.getClientRects()).filter((r) => r.width > 0 && r.height > 0)
        );
      }
      if (rects.length === 0) return [centerY(el)];
      const top = Math.min(...rects.map((r) => r.top));
      const firstLineBottom = Math.max(
        ...rects.filter((r) => r.top < top + r.height / 2).map((r) => r.bottom)
      );
      const bottom = Math.max(...rects.map((r) => r.bottom));
      return [(top + firstLineBottom) / 2, (top + bottom) / 2];
    };

    // 9. Label + control on one row are vertically centred (hard). Rows opt in by slot: the
    // DataList card (`data-list-meta-*`) and any hand-made row (`label-row`, `label-row-label`,
    // `label-row-value`). The label must sit on the axis of the value's FIRST visual row (a
    // button, a select, the first line of wrapping chips) or of the whole value (plain text).
    for (const row of Array.from(
      document.querySelectorAll<HTMLElement>(
        "[data-slot=data-list-meta-row], [data-slot=label-row]"
      )
    )) {
      const label = row.querySelector(
        "[data-slot=data-list-meta-label], [data-slot=label-row-label]"
      );
      const value = row.querySelector(
        "[data-slot=data-list-meta-value], [data-slot=label-row-value]"
      );
      if (!label || !value || !isVisible(label) || !isVisible(value)) continue;
      if (row.closest(SKIPPED)) continue;
      // Walk through single-child wrappers down to the control (or the first of several items).
      let first: Element = value;
      for (let kids = visibleChildren(first); kids.length > 0; kids = visibleChildren(first)) {
        first = kids[0];
        if (kids.length > 1 || first.matches(CONTROL)) break;
      }
      if (label.closest("[data-qa-ignore]")) continue;
      // A label that is itself a control box (icon, badge) has no text: its box is the measure.
      const labelCenters = textCenters(label);
      const offBy = (target: Element) =>
        Math.min(...labelCenters.map((c) => Math.abs(c - centerY(target))));
      const offFirstRow = offBy(first);
      const offWholeValue = offBy(value);
      if (Math.min(offFirstRow, offWholeValue) > args.labelCenterTol) {
        out.push({
          severity: "hard",
          kind: "label-control-misaligned",
          selector: `${selectorOf(label)}  x  ${selectorOf(first)}`,
          detail: `label text is ${Math.round(offFirstRow)}px off the control's centre (max ${args.labelCenterTol}px): centre the row (items-center) or give the label the control's height`,
        });
      }
    }

    // 10. ActionRow: buttons sharing a visual row have the same width and height (hard).
    const ACTION = "button, a[href], [role=button]";
    for (const actionRow of Array.from(
      document.querySelectorAll<HTMLElement>("[data-slot=action-row]")
    )) {
      if (actionRow.closest(SKIPPED)) continue;
      const buttons = Array.from(actionRow.querySelectorAll<HTMLElement>(ACTION)).filter(
        (el) => isVisible(el) && !el.parentElement?.closest(ACTION)
      );
      for (const line of visualRows(buttons)) {
        const boxes = line.map((el) => el.getBoundingClientRect());
        const widthSpread =
          Math.max(...boxes.map((b) => b.width)) - Math.min(...boxes.map((b) => b.width));
        const heightSpread =
          Math.max(...boxes.map((b) => b.height)) - Math.min(...boxes.map((b) => b.height));
        if (widthSpread > args.actionRowTol || heightSpread > args.actionRowTol) {
          out.push({
            severity: "hard",
            kind: "action-row-uneven",
            selector: line.map(selectorOf).join("  x  "),
            detail: `same-row buttons differ by ${Math.round(widthSpread)}px in width and ${Math.round(heightSpread)}px in height: each child of ActionRow must be the button itself (no wrapper, no w-*/h-* override)`,
          });
        }
      }
    }

    // 11 + 12. Sibling text buttons outside ActionRow (warn; the review list of gate item 10b).
    // One pass over every flex row / grid:
    //  - `uneven-wrapped-buttons`: a `flex-wrap` whose buttons landed on 2+ rows with different
    //    widths (the staircase);
    //  - `uneven-sibling-buttons`: everything the staircase rule cannot see: an uneven pair on ONE
    //    line, more than 2 per row, uneven heights, or a no-wrap strip wider than its box.
    // A button inside a single-child wrapper (tooltip span, form, `asChild` shell) still counts.
    // Not buttons here: tabs, switches, checkboxes, select and menu triggers (role=combobox,
    // aria-haspopup) and icon-only buttons. Containers with their own rule are exempt: ActionRow
    // (check 10), dialog footers, the shell header, toolbars, tab lists, menus, navs and button
    // groups.
    // Chips/toggles (`aria-pressed`, `aria-checked`, radios) COUNT since 2026-11-30: excluding
    // them made the Bolsão filter block (10 chips on 5 uneven rows) invisible. Content-width
    // chips are legitimate, so a box with chips is only held to "same height" and "strip not
    // wider than its container"; how they WRAP is `ragged-control-wrap` (hard), and a box that
    // rule flagged (`data-qa-ragged`) is skipped here so one block is reported once.
    const SIBLING_EXEMPT =
      "[data-slot=action-row], [data-slot=dialog-footer], [data-slot=alert-dialog-footer], [data-slot=form-dialog-footer], [data-app-header], [role=toolbar], [data-slot=toolbar], [data-slot=list-toolbar], [role=tablist], [role=menu], [role=listbox], nav, [data-slot=button-group], [data-sonner-toaster], [data-scroll-x]";
    const NOT_AN_ACTION =
      "[role=tab], [role=switch], [role=checkbox], [role=combobox], [aria-haspopup]";
    const CHIP = "[aria-pressed], [aria-checked], [role=radio]";
    const BUTTONISH = "button, a[role=button], a[data-slot=button], [data-slot=button]";
    const asTextButton = (child: Element): Element | null => {
      let el = child;
      while (!el.matches(BUTTONISH)) {
        const kids = visibleChildren(el);
        if (kids.length !== 1) return null;
        el = kids[0];
      }
      if (el.matches(NOT_AN_ACTION) || !el.textContent?.trim()) return null;
      const r = el.getBoundingClientRect();
      if (r.width < args.minTextButtonWidth || r.right <= 0 || r.left >= vw) return null;
      return el;
    };
    /** The longest run of buttons of ONE row with no free space between neighbours. */
    const closestRun = (row: Element[]): Element[] => {
      const sorted = [...row].sort(
        (a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left
      );
      const runs: Element[][] = [];
      for (const el of sorted) {
        const run = runs[runs.length - 1];
        const previous = run?.[run.length - 1].getBoundingClientRect();
        const isNeighbour =
          previous && el.getBoundingClientRect().left - previous.right <= args.siblingGroupMaxGap;
        if (isNeighbour) run.push(el);
        else runs.push([el]);
      }
      return runs.sort((a, b) => b.length - a.length)[0] ?? [];
    };
    for (const box of all) {
      if (!isVisible(box) || box.closest(SKIPPED) || box.closest(SIBLING_EXEMPT)) continue;
      if (box.hasAttribute("data-qa-ragged")) continue;
      const style = getComputedStyle(box);
      const isFlexRow = style.display.includes("flex") && style.flexDirection.startsWith("row");
      if (!isFlexRow && !style.display.includes("grid")) continue;
      const textButtons = visibleChildren(box)
        .map(asTextButton)
        .filter((el): el is Element => el !== null);
      const buttons = visualRows(textButtons).length === 1 ? closestRun(textButtons) : textButtons;
      if (buttons.length < 2) continue;
      const hasChips = buttons.some((el) => el.matches(CHIP));
      const lines = visualRows(buttons);
      const boxes = buttons.map((el) => el.getBoundingClientRect());
      const widths = boxes.map((b) => Math.round(b.width));
      const widthSpread = Math.max(...widths) - Math.min(...widths);
      const sizes = `widths ${widths.join("/")}px`;
      if (
        !hasChips &&
        isFlexRow &&
        style.flexWrap.startsWith("wrap") &&
        lines.length > 1 &&
        widthSpread > args.wrappedButtonTol
      ) {
        out.push({
          severity: "warn",
          kind: "uneven-wrapped-buttons",
          selector: selectorOf(box),
          detail: `${buttons.length} buttons wrap onto ${lines.length} rows with ${sizes}: use ActionRow (equal halves, primary full width) or move extras to a "⋮" menu`,
        });
        continue;
      }
      const perRow = Math.max(...lines.map((line) => line.length));
      // Heights are compared WITHIN a visual row: cards stacked in one column (radio cards with
      // texts of different lengths, nexarena event-partners 2026-11-30) are not a button row.
      const heightSpread = Math.max(
        ...lines.map((line) => {
          const heights = line.map((el) => el.getBoundingClientRect().height);
          return Math.max(...heights) - Math.min(...heights);
        })
      );
      const boxRect = box.getBoundingClientRect();
      const overflows =
        box.scrollWidth > box.clientWidth + 1 || boxes.some((b) => b.right > boxRect.right + 1);
      const problems: string[] = [];
      if (!hasChips && perRow > args.maxButtonsPerRow)
        problems.push(`${perRow} buttons on one row`);
      // Widths, like heights, are compared within a row: a `col-span-full` button under a pair
      // is not "uneven" (kailos audit 2026-11-30).
      const rowWidthSpread = Math.max(
        ...lines.map((line) => {
          const rowWidths = line.map((el) => el.getBoundingClientRect().width);
          return Math.max(...rowWidths) - Math.min(...rowWidths);
        })
      );
      if (!hasChips && rowWidthSpread > args.wrappedButtonTol) problems.push("uneven widths");
      if (heightSpread > args.actionRowTol)
        problems.push(`uneven heights (${Math.round(heightSpread)}px)`);
      if (overflows) problems.push("the strip is wider than its container");
      if (problems.length === 0) continue;
      out.push({
        severity: "warn",
        kind: "uneven-sibling-buttons",
        selector: `${selectorOf(box)} :: ${buttons.map((el) => `"${(el.textContent || "").trim().slice(0, 24)}"`).join(" | ")}`,
        detail: `${problems.join(", ")}; ${sizes}: use ActionRow (same width and height, at most ${args.maxButtonsPerRow} per row) or move extras to a "⋮" menu`,
      });
    }
  }
  return out.map((finding) => ({ ...finding, anchor: anchorOf(finding.selector) }));
}

export async function runChecks(
  page: Page,
  routeId: string,
  viewport: string,
  isMobile: boolean
): Promise<Finding[]> {
  // First: it marks the containers it flagged (`data-qa-ragged`) for the sibling-button checks.
  const containerFindings = await collectContainerFindings(page, isMobile);
  const raw = (await page.evaluate(collectInPage, {
    isMobile,
    minTouch: MIN_TOUCH_TARGET_PX,
    overlapTol: OVERLAP_TOLERANCE_PX,
    labelCenterTol: LABEL_CENTER_TOLERANCE_PX,
    actionRowTol: ACTION_ROW_SIZE_TOLERANCE_PX,
    wrappedButtonTol: WRAPPED_BUTTON_WIDTH_TOLERANCE_PX,
    maxButtonsPerRow: MAX_BUTTONS_PER_PHONE_ROW,
    minTextButtonWidth: MIN_TEXT_BUTTON_WIDTH_PX,
    siblingGroupMaxGap: SIBLING_GROUP_MAX_GAP_PX,
  })) as RawFinding[];
  const detailFindings = await collectDetailFindings(page, isMobile);
  return capPerKind([...containerFindings, ...raw, ...detailFindings]).map((finding) => ({
    ...finding,
    routeId,
    viewport,
  }));
}

function capPerKind(raw: RawFinding[]): RawFinding[] {
  const perKind = new Map<string, number>();
  return raw.filter((finding) => {
    const count = (perKind.get(finding.kind) ?? 0) + 1;
    perKind.set(finding.kind, count);
    return count <= MAX_FINDINGS_PER_KIND;
  });
}

/** Collects console errors + uncaught page errors for the whole route visit. */
export function watchRuntimeErrors(page: Page, routeId: string, viewport: string) {
  const findings: Finding[] = [];
  // Noise that is mock/dev-server artefact, not an app bug.
  const IGNORED = [
    /Failed to load resource/i,
    /favicon/i,
    /net::ERR/i,
    /\[vite\]/i,
    /ResizeObserver loop/i,
  ];
  page.on("console", (msg: ConsoleMessage) => {
    if (msg.type() !== "error") return;
    const text = msg.text();
    if (IGNORED.some((re) => re.test(text))) return;
    findings.push({
      routeId,
      viewport,
      severity: "hard",
      kind: "console-error",
      selector: msg.location().url.split("/").slice(-2).join("/"),
      detail: text.slice(0, 300),
    });
  });
  page.on("pageerror", (error) => {
    findings.push({
      routeId,
      viewport,
      severity: "hard",
      kind: "page-error",
      selector: "window",
      detail: String(error.message).slice(0, 300),
    });
  });
  return findings;
}
