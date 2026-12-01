/**
 * Container-level visual checks (fleet harness, added 2026-11-30). App-agnostic, shared
 * byte-for-byte; runs inside the page via `page.evaluate`, called by `runChecks` in `checks.ts`.
 *
 * Provenance: on a 390px phone the user found ragged chip blocks (kailos Bolsão: ~10
 * `aria-pressed` filters with counts on 5 uneven lines), a misaligned mobile filters dialog with a
 * 2nd dialog on top (Solicitações "Mais filtros"), and heatmaps cut on the LEFT inside a card
 * (`flex justify-center overflow-x-auto` + fixed cells: Dom/Seg unreachable). The harness passed
 * all of it: chips were excluded from the button checks, scroll inside cards was not measured and
 * the filters dialog was never opened. Each check below closes one of those blind spots.
 *
 * | kind                           | severity | viewport |
 * | ------------------------------ | -------- | -------- |
 * | `ragged-control-wrap`          | hard     | phone    |
 * | `inner-overflow-clipped`       | hard     | all      |
 * | `unexpected-horizontal-scroll` | warn     | all      |
 * | `nested-dialog`                | hard     | all      |
 * | `filter-dialog-uneven`         | hard     | phone    |
 *
 * Exact definitions sit next to each check. `checks.selftest.ts` proves every one of them fires on
 * a minimal reproduction and stays quiet on the correct layout.
 */
import type { Page } from "@playwright/test";

export interface RawFinding {
  severity: "hard" | "warn";
  kind: string;
  selector: string;
  detail: string;
  /** CSS locator of the flagged element while the page is open. */
  anchor?: string;
}

/** A block of controls is only a "block" from 3 siblings on (a pair has its own rule in checks.ts). */
const RAGGED_MIN_CONTROLS = 3;
/** Controls may wrap onto 2 rows when both rows end at the same edge; a 3rd row never passes. */
const RAGGED_MAX_ROWS = 2;
/** Right edges of the rows further apart than this = ragged (a `gap-2` is 8px). */
const RAGGED_EDGE_TOLERANCE_PX = 8;
/** Same width + left edges on shared columns within this = a real grid (exempt). */
const ALIGNED_COLUMN_TOLERANCE_PX = 2;
/** Content further than this before the start edge of its clipper is cut. */
const INNER_CLIP_TOLERANCE_PX = 2;
const SCROLL_OVERFLOW_TOLERANCE_PX = 1;
/** A field of the filters dialog must reach both sides of its content box within this. */
const FILTER_FIELD_WIDTH_TOLERANCE_PX = 4;
const FILTER_LABEL_TOLERANCE_PX = 3;

/** Runs in the browser. ONE self-contained function: no closures over node scope. */
function collectContainerFindingsInPage(args: {
  isMobile: boolean;
  raggedMinControls: number;
  raggedMaxRows: number;
  raggedEdgeTol: number;
  alignedColumnTol: number;
  innerClipTol: number;
  scrollOverflowTol: number;
  filterFieldTol: number;
  filterLabelTol: number;
}) {
  const out: RawFinding[] = [];
  // Same skip list as `checks.ts` (dev overlays, sample galleries) plus what is not on screen for
  // the person: toasts, visually hidden nodes and everything Radix aria-hides behind a modal.
  const SKIPPED =
    ".tsqd-parent-container, [class*='tsqd'], [class*='TanStackRouterDevtools'], [class^='go'], [data-qa-ignore], [data-sonner-toaster], [aria-hidden='true'], .sr-only";

  const ANCHOR_ATTRIBUTE = "data-qa-anchor-container";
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
  /** `sr-only` and its responsive forms, read from the computed style (same test as checks.ts). */
  const isVisuallyHidden = (el: Element): boolean => {
    const s = getComputedStyle(el);
    if (s.position !== "absolute") return false;
    const r = el.getBoundingClientRect();
    const isClipped = /^rect\(0(px)?,? 0(px)?,? 0(px)?,? 0(px)?\)$/.test(s.clip);
    return (r.width <= 1 && r.height <= 1) || isClipped || s.clipPath === "inset(50%)";
  };
  const visibleChildren = (el: Element): Element[] => Array.from(el.children).filter(isVisible);
  const centerY = (el: Element): number => {
    const r = el.getBoundingClientRect();
    return r.top + r.height / 2;
  };
  /** Groups boxes that share a visual row (vertical centres within half a box). */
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
  const hasOwnText = (el: Element): boolean =>
    Array.from(el.childNodes).some((n) => n.nodeType === Node.TEXT_NODE && !!n.textContent?.trim());
  const spread = (values: number[]): number => Math.max(...values) - Math.min(...values);

  const all = Array.from(document.body.querySelectorAll<HTMLElement>("*")).filter(
    (el) => !el.closest(SKIPPED) && isVisible(el) && !isVisuallyHidden(el)
  );

  // ── ragged-control-wrap (hard, phone) ────────────────────────────────────────────────────────
  // A container whose 3+ interactive children (buttons, links, chips/toggles: `aria-pressed`,
  // `aria-checked`, radios, checkable labels; a single-child wrapper around the control counts)
  // flow in rows and wrap, when EITHER the rows' right edges are more than 8px apart OR there are
  // 3+ rows. Not a wrap: one control per row (a vertical list). Exempt: a real grid (all controls
  // the same width within 2px and every left edge on a column of the first row), ActionRow, tab
  // lists, toolbars (ListToolbar is `nowrap` on phones), menus, navs, dialog footers, the shell
  // header, running text and intentional strips (`data-scroll-x`). Fix: a grid of equal columns
  // (`grid grid-cols-2`), a Select when there are many options, or one scrolling strip marked
  // `data-scroll-x`. The flagged container gets `data-qa-ragged`, so the sibling-button warnings
  // of `checks.ts` do not report the same block twice.
  const RAGGED_MARKER = "data-qa-ragged";
  for (const stale of Array.from(document.querySelectorAll(`[${RAGGED_MARKER}]`)))
    stale.removeAttribute(RAGGED_MARKER);
  const WRAP_CONTROL =
    "button, a[href], [role=button], [role=radio], [role=checkbox], [role=switch], [role=option], label:has(input)";
  const RAGGED_EXEMPT =
    "[data-slot=action-row], [role=tablist], [role=toolbar], [data-slot=toolbar], [data-slot=list-toolbar], [role=menu], [role=listbox], nav, [data-app-header], [data-slot=dialog-footer], [data-slot=alert-dialog-footer], [data-slot=form-dialog-footer], [data-scroll-x]";
  const asWrapControl = (child: Element): Element | null => {
    let el = child;
    while (!el.matches(WRAP_CONTROL)) {
      const kids = visibleChildren(el);
      if (kids.length !== 1 || hasOwnText(el)) return null;
      el = kids[0];
    }
    return el;
  };
  // A CSS grid with equal fixed tracks cannot be ragged, whatever mix of controls and static
  // cells it holds (kailos VehiclePortalStrip, 2026-11-30: `repeat(auto-fill,2.25rem)` with some
  // chips as `<span role="img">` was flagged because the columns came only from the controls).
  const hasEqualGridTracks = (box: Element): boolean => {
    const style = getComputedStyle(box);
    if (!style.display.endsWith("grid")) return false;
    const tracks = style.gridTemplateColumns
      .split(/\s+/)
      .map(Number.parseFloat)
      .filter((track) => !Number.isNaN(track));
    return tracks.length > 1 && spread(tracks) <= args.alignedColumnTol;
  };
  const isAlignedGrid = (box: Element, rows: Element[][]): boolean => {
    if (hasEqualGridTracks(box)) return true;
    const boxes = rows.flat().map((el) => el.getBoundingClientRect());
    if (spread(boxes.map((b) => b.width)) > args.alignedColumnTol) return false;
    // Columns come from EVERY visible child of the first row, not only the controls: a static
    // cell in row 0 still defines the column a control sits in on row 1.
    const firstRow = visualRows(visibleChildren(box))[0] ?? rows[0];
    const columns = firstRow.map((el) => el.getBoundingClientRect().left);
    return boxes.every((b) =>
      columns.some((left) => Math.abs(left - b.left) <= args.alignedColumnTol)
    );
  };
  if (args.isMobile) {
    for (const box of all) {
      if (box.children.length < args.raggedMinControls || hasOwnText(box)) continue;
      if (box.closest(RAGGED_EXEMPT)) continue;
      const controls = Array.from(box.children)
        .filter(isVisible)
        .map(asWrapControl)
        .filter((el): el is Element => el !== null);
      if (controls.length < args.raggedMinControls) continue;
      const rows = visualRows(controls);
      const wraps = rows.length > 1 && rows.some((row) => row.length > 1);
      if (!wraps || isAlignedGrid(box, rows)) continue;
      const rightEdges = rows.map((row) =>
        Math.max(...row.map((el) => el.getBoundingClientRect().right))
      );
      const edgeSpread = Math.round(spread(rightEdges));
      if (rows.length <= args.raggedMaxRows && edgeSpread <= args.raggedEdgeTol) continue;
      box.setAttribute(RAGGED_MARKER, "");
      out.push({
        severity: "hard",
        kind: "ragged-control-wrap",
        selector: selectorOf(box),
        detail: `${controls.length} controls wrap onto ${rows.length} rows (${rows.map((row) => row.length).join("+")}), right edges ${edgeSpread}px apart: use a grid of equal columns, a Select, or one scrolling strip marked data-scroll-x`,
      });
    }
  }

  // ── inner-overflow-clipped (hard) ────────────────────────────────────────────────────────────
  // Content that starts BEFORE the start edge of its nearest clipping ancestor, i.e. where no
  // scroll can reach it. Measured in the clipper's scroll coordinates:
  //   offset = child.left - (clipper.left + clipper.clientLeft) + clipper.scrollLeft
  // and `offset < -2px` while part of the child is still inside = cut. Horizontal axis for every
  // clipper (`overflow-x: auto|scroll|hidden|clip`); vertical axis only for scroll containers
  // (the centred column taller than its `overflow-y-auto` box: the top is unreachable).
  // The canonical case is `flex justify-center overflow-x-auto` around fixed-width content: the
  // overflow is split to both sides and the left half is lost. Fix: `justify-start`,
  // `justify-content: safe center`, `mx-auto w-fit`/`w-max` on the child, or a fluid grid.
  // Not measured: nodes without content (no text, image, svg, canvas or control), `position:
  // fixed`, SVG internals, and anything under a CSS transform (carousels and animations move
  // content off the start edge on purpose). Only the top-most culprit of each clipper is reported.
  const CLIPS = /(auto|scroll|hidden|clip)/;
  const SCROLLS = /(auto|scroll)/;
  type Axis = "x" | "y";
  const clipperCache: Record<Axis, Map<Element, Element | null>> = { x: new Map(), y: new Map() };
  const nearestClipper = (el: Element | null, axis: Axis): Element | null => {
    if (!el || el === document.body || el === document.documentElement) return null;
    const cached = clipperCache[axis].get(el);
    if (cached !== undefined) return cached;
    const style = getComputedStyle(el);
    const clips =
      axis === "x"
        ? CLIPS.test(style.overflowX)
        : SCROLLS.test(style.overflowY) && el.scrollHeight > el.clientHeight;
    // A `position: fixed` box leaves every scroller above it: nothing up there clips its content
    // (optimuslar landing 2026-11-30: a logo inside the fixed nav was "cut" by the page scroller).
    const escapes = !clips && style.position === "fixed";
    const found = clips ? el : escapes ? null : nearestClipper(el.parentElement, axis);
    clipperCache[axis].set(el, found);
    return found;
  };
  const hasContent = (el: Element): boolean =>
    !!el.textContent?.trim() ||
    el.matches("img, svg, canvas, video, input, button") ||
    !!el.querySelector("img, svg, canvas, video, input, button");
  const isTransformedUpTo = (el: Element, clipper: Element): boolean => {
    for (let p: Element | null = el; p && p !== clipper; p = p.parentElement)
      if (getComputedStyle(p).transform !== "none") return true;
    return false;
  };
  /** Pixels of `el` hidden before the start edge of its clipper on this axis (0 = none). */
  const clippedBeforeStart = (el: HTMLElement, axis: Axis): { px: number; clipper: Element } => {
    const position = getComputedStyle(el).position;
    // An absolutely positioned box is only clipped by ancestors of its containing block.
    const from = position === "absolute" ? el.offsetParent : el.parentElement;
    const clipper = position === "fixed" ? null : nearestClipper(from, axis);
    if (!clipper) return { px: 0, clipper: el };
    const r = el.getBoundingClientRect();
    const c = clipper.getBoundingClientRect();
    const start =
      axis === "x"
        ? r.left - (c.left + clipper.clientLeft) + clipper.scrollLeft
        : r.top - (c.top + clipper.clientTop) + clipper.scrollTop;
    const end = start + (axis === "x" ? r.width : r.height);
    const isCut = start < -args.innerClipTol && end > args.innerClipTol;
    return { px: isCut ? Math.round(-start) : 0, clipper };
  };
  const reportedClippers = new Set<Element>();
  for (const axis of ["x", "y"] as const) {
    const culprits = new Map<Element, { px: number; clipper: Element }>();
    for (const el of all) {
      if (el.matches("option, optgroup") || (el.closest("svg") && el.tagName !== "svg")) continue;
      const cut = clippedBeforeStart(el, axis);
      if (cut.px === 0 || !hasContent(el) || isTransformedUpTo(el, cut.clipper)) continue;
      culprits.set(el, cut);
    }
    for (const [el, cut] of culprits) {
      if (el.parentElement && culprits.has(el.parentElement)) continue;
      if (reportedClippers.has(cut.clipper)) continue;
      reportedClippers.add(cut.clipper);
      const side = axis === "x" ? "left" : "top";
      out.push({
        severity: "hard",
        kind: "inner-overflow-clipped",
        selector: `${selectorOf(el)}  in  ${selectorOf(cut.clipper)}`,
        detail: `${cut.px}px cut on the ${side}, before the start of its container (scroll cannot reach it): drop the centring (justify-start / safe center / mx-auto w-fit) or make the content fluid`,
      });
    }
  }

  // ── unexpected-horizontal-scroll (warn) ──────────────────────────────────────────────────────
  // A horizontal scroll container (`overflow-x: auto|scroll` and `scrollWidth > clientWidth + 1`)
  // that nobody declared. Expected ones: a table wrapper (it contains a `<table>`), `pre`/`code`,
  // native fields, and anything marked `data-scroll-x="<reason>"` (kanban board, chip strip,
  // timeline) on itself or an ancestor. A card that scrolls sideways on a phone without that mark
  // is almost always content that should have reflowed. Clippers already reported by
  // `inner-overflow-clipped` are not repeated.
  const EXPECTED_SCROLLER =
    "pre, code, textarea, input, select, [data-slot=table-container], [role=tablist]";
  for (const el of all) {
    if (!SCROLLS.test(getComputedStyle(el).overflowX)) continue;
    if (el.scrollWidth <= el.clientWidth + args.scrollOverflowTol) continue;
    if (el.matches(EXPECTED_SCROLLER) || el.closest("[data-scroll-x]")) continue;
    if (el.querySelector("table") || reportedClippers.has(el)) continue;
    out.push({
      severity: "warn",
      kind: "unexpected-horizontal-scroll",
      selector: selectorOf(el),
      detail: `scrolls sideways (scrollWidth=${el.scrollWidth} clientWidth=${el.clientWidth}): reflow the content, or mark an intentional strip with data-scroll-x="<reason>"`,
    });
  }

  // ── nested-dialog (hard) ─────────────────────────────────────────────────────────────────────
  // 2+ MODAL dialogs open at once where the top one is not a confirmation (`role=alertdialog`:
  // AlertDialog/ConfirmDialog). Modal = shadcn Dialog/FormDialog/Sheet content or `aria-modal`
  // (a Popover is `role=dialog` too, but not modal). A dialog on a dialog loses the person's place
  // on a phone ("Mais filtros" over "Filtros", 2026-11-30): put the content in the first dialog
  // (collapsible section, step) instead. Escape hatch, hub -> short-lived action only (settings
  // hub -> editor): `data-nested-ok` on the PARENT dialog.
  const MODAL =
    "[data-slot=dialog-content], [data-slot=form-dialog], [data-slot=sheet-content], [data-slot=alert-dialog-content], [role=alertdialog], [role=dialog][aria-modal=true]";
  const openModals = Array.from(document.querySelectorAll<HTMLElement>(MODAL)).filter(isVisible);
  if (openModals.length > 1) {
    const top = openModals[openModals.length - 1];
    const parent = openModals[openModals.length - 2];
    if (top.getAttribute("role") !== "alertdialog" && !parent.hasAttribute("data-nested-ok")) {
      out.push({
        severity: "hard",
        kind: "nested-dialog",
        selector: `${selectorOf(top)}  over  ${selectorOf(parent)}`,
        detail: `${openModals.length} modal dialogs open and the top one is not a confirmation: move its content into the first dialog, or mark the parent with data-nested-ok (hub -> short-lived action only)`,
      });
    }
  }

  // ── filter-dialog-uneven (hard, phone) ───────────────────────────────────────────────────────
  // Measured on every STACKED FILTER SURFACE that is open:
  //  - `[data-toolbar-surface=stacked]`: what the shared ListToolbar wraps its filters in (the
  //    "Filtros" dialog, the "Mais filtros" popover, and the section a toolbar INSIDE a dialog
  //    opens in place);
  //  - the body of a dialog the harness opened from the toolbar trigger (`data-qa-filter-dialog`:
  //    a toolbar copy without the surface attribute);
  //  - `[data-slot=list-toolbar-filters]`: a custom filters dialog that declares itself.
  // Rules:
  //  a) every visual row of FIELDS (select/combobox, text-like input, textarea, popup trigger such
  //     as a date picker) spans its content box within 4px on both sides. Content box = the
  //     nearest of `[data-slot=list-toolbar-more-filters]`, `fieldset`, the surface (padding
  //     excluded). Two fields side by side pass when together they span it. A desktop width
  //     (`w-40`, `sm:w-56` without `w-full`) leaves fields in inline flow: that is the bug.
  //     Exempt: fields inside a horizontal Field row (`[data-orientation=horizontal]`: label on
  //     the left, switch/small control on the right) and toggles/chips (ragged-control-wrap).
  //  b) each label is aligned with its control: stacked = same left edge within 3px; on the same
  //     row = text centred on the control within 3px.
  //  c) every field has a VISIBLE label: a title/label inside its `[data-slot=toolbar-filter]`
  //     (`ToolbarFilter`, which the toolbar's own "Ordenar por" uses), a `<label for>`, a wrapping
  //     `<label>`, a label in the same parent, or the `[data-slot=filter-chips-label]` of the
  //     FilterChips it belongs to (its Select form). A placeholder or an `aria-label` is not a label
  //     on a stacked surface (emporion audit 2026-11-30: four filter dialogs showed bare Selects
  //     next to a labelled "Ordenar por").
  if (args.isMobile) {
    const FIELD =
      "[role=combobox], select, textarea, button[aria-haspopup], input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file])";
    const LABEL = "label, [data-slot=field-label], [data-slot=field-title]";
    const LABELLED_CONTROL = `${FIELD}, [role=switch], [role=checkbox]`;
    const FILTER_WRAPPER = "[data-slot=toolbar-filter]";
    const HORIZONTAL_ROW = "[data-orientation=horizontal]";
    const SURFACE =
      "[data-toolbar-surface=stacked], [data-slot=list-toolbar-filters], [data-qa-filter-dialog] [data-slot=form-dialog-body]";
    const CONTENT_BOX = `[data-slot=list-toolbar-more-filters], fieldset, ${SURFACE}`;
    const px = (value: string): number => parseFloat(value) || 0;
    const contentEdges = (box: Element): { left: number; right: number } => {
      const r = box.getBoundingClientRect();
      const s = getComputedStyle(box);
      const left = r.left + box.clientLeft;
      return { left: left + px(s.paddingLeft), right: left + box.clientWidth - px(s.paddingRight) };
    };
    /** The box the person sees as "the field": an input group counts as one. */
    const fieldBox = (el: Element): Element => el.closest("[data-slot=input-group]") ?? el;
    const textRect = (el: Element): DOMRect => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return range.getBoundingClientRect();
    };
    const isShownLabel = (el: Element): boolean =>
      isVisible(el) && !isVisuallyHidden(el) && !!el.textContent?.trim();
    const shownLabelsOf = (control: Element): Element[] => {
      const scope = control.closest(FILTER_WRAPPER) ?? control.parentElement;
      const byFor = control.id
        ? Array.from(document.querySelectorAll(`label[for="${CSS.escape(control.id)}"]`))
        : [];
      const wrapping = control.closest("label");
      const nearby = Array.from(scope?.querySelectorAll(LABEL) ?? []);
      // FilterChips draws its own label on a stacked surface: no ToolbarFilter around it.
      const chipsLabel = control
        .closest("[data-slot=filter-chips]")
        ?.querySelector("[data-slot=filter-chips-label]");
      const candidates = [...byFor, ...nearby, ...(wrapping ? [wrapping] : [])];
      return [...candidates, ...(chipsLabel ? [chipsLabel] : [])].filter(isShownLabel);
    };
    const openSurfaces = Array.from(document.querySelectorAll<HTMLElement>(SURFACE)).filter(
      (surface) => isVisible(surface) && !surface.closest(SKIPPED)
    );
    // A surface inside another (the toolbar's FieldGroup inside a marked dialog body) is measured
    // once, as part of the outer one.
    const surfaces = openSurfaces.filter(
      (surface) => !openSurfaces.some((other) => other !== surface && other.contains(surface))
    );
    for (const surface of surfaces) {
      const fields = Array.from(surface.querySelectorAll<HTMLElement>(FIELD)).filter(
        (el) => isVisible(el) && !el.closest(SKIPPED) && !el.parentElement?.closest(FIELD)
      );
      const byContentBox = new Map<Element, Element[]>();
      for (const field of fields) {
        if (shownLabelsOf(field).length === 0) {
          out.push({
            severity: "hard",
            kind: "filter-dialog-uneven",
            selector: selectorOf(field),
            detail: `filter field without a visible label on the stacked surface: wrap the control in ToolbarFilter (label above), an aria-label or placeholder is not enough here`,
          });
        }
        if (field.closest(HORIZONTAL_ROW)) continue;
        const box = field.closest(CONTENT_BOX) ?? surface;
        byContentBox.set(box, [...(byContentBox.get(box) ?? []), fieldBox(field)]);
      }
      for (const [box, boxFields] of byContentBox) {
        const edges = contentEdges(box);
        for (const row of visualRows(boxFields)) {
          const rects = row.map((el) => el.getBoundingClientRect());
          const gapLeft = Math.round(Math.min(...rects.map((r) => r.left)) - edges.left);
          const gapRight = Math.round(edges.right - Math.max(...rects.map((r) => r.right)));
          if (Math.max(gapLeft, gapRight) <= args.filterFieldTol) continue;
          out.push({
            severity: "hard",
            kind: "filter-dialog-uneven",
            selector: row.map(selectorOf).join("  x  "),
            detail: `filter field row leaves ${gapLeft}px on the left and ${gapRight}px on the right of a ${Math.round(edges.right - edges.left)}px filter surface: every field is w-full on its own row (desktop widths only from @3xl/main up)`,
          });
        }
      }
      for (const label of Array.from(surface.querySelectorAll<HTMLElement>(LABEL))) {
        if (!isShownLabel(label) || label.querySelector("input, button, select, textarea"))
          continue;
        const forId = label.getAttribute("for");
        const scope = label.closest(FILTER_WRAPPER) ?? label.parentElement;
        const control =
          (forId ? document.getElementById(forId) : null) ??
          scope?.querySelector<HTMLElement>(LABELLED_CONTROL);
        if (!control || !isVisible(control)) continue;
        const text = textRect(label);
        const target = fieldBox(control).getBoundingClientRect();
        const isStacked = target.top >= text.bottom - args.filterLabelTol;
        const offBy = isStacked
          ? Math.abs(text.left - target.left)
          : Math.abs(text.top + text.height / 2 - (target.top + target.height / 2));
        if (offBy <= args.filterLabelTol) continue;
        out.push({
          severity: "hard",
          kind: "filter-dialog-uneven",
          selector: `${selectorOf(label)}  x  ${selectorOf(control)}`,
          detail: isStacked
            ? `label starts ${Math.round(offBy)}px away from the left edge of its field: label and field share the same column`
            : `label text is ${Math.round(offBy)}px off the centre of the control on its row: items-center on the row`,
        });
      }
    }
  }
  return out.map((finding) => ({ ...finding, anchor: anchorOf(finding.selector) }));
}

export async function collectContainerFindings(page: Page, isMobile: boolean) {
  return (await page.evaluate(collectContainerFindingsInPage, {
    isMobile,
    raggedMinControls: RAGGED_MIN_CONTROLS,
    raggedMaxRows: RAGGED_MAX_ROWS,
    raggedEdgeTol: RAGGED_EDGE_TOLERANCE_PX,
    alignedColumnTol: ALIGNED_COLUMN_TOLERANCE_PX,
    innerClipTol: INNER_CLIP_TOLERANCE_PX,
    scrollOverflowTol: SCROLL_OVERFLOW_TOLERANCE_PX,
    filterFieldTol: FILTER_FIELD_WIDTH_TOLERANCE_PX,
    filterLabelTol: FILTER_LABEL_TOLERANCE_PX,
  })) as RawFinding[];
}
