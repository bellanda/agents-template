/**
 * Finish checks of the visual QA harness: defects the 2026-11-30 fleet audit saw BY EYE in the
 * PNGs and no check measured. The first three are warnings (they go to the ratchet): each has
 * honest exceptions a geometry rule cannot tell apart. The toolbar rule is a fleet invariant: hard.
 *  - `dialog-close-misaligned`: the dialog's "X" is not on the first row of its header;
 *  - `word-broken-mid`: a short word split across two lines;
 *  - `filter-font-mixed`: controls of one filter surface with different font sizes;
 *  - `contents-container`: a query container with `display: contents` (its queries never match);
 *  - `toolbar-row-wrapped` (hard, tablet/desktop): the inline ListToolbar on two rows;
 *  - `selection-bar-overlap` (hard): the bulk `SelectionBar` over the bottom nav, over the
 *    sidebar, or outside the screen (fleet standard of 2026-12-01);
 *  - `selection-bar-covers-list` (hard): scrolled to the end, the content still ends under the
 *    bar (the last row cannot be read or tapped).
 * Called by `runChecks` (`checks.ts`); proven in `checks.selftest.ts`. See README.md.
 */
import type { Page } from "@playwright/test";
import type { RawFinding } from "./checks-containers";

/** Centre of the "X" vs centre of the title's first line (optimuslar had ~14px, 2026-11-30). */
const DIALOG_CLOSE_TOLERANCE_PX = 8;
/** An icon-only close button; a wider one is a text button ("Fechar") of the footer. */
const MAX_ICON_BUTTON_PX = 48;
/** Further apart than this, the "X" and the title are not on the same header row at all. */
const DIALOG_HEADER_REACH_PX = 48;
/** Shorter words are not worth a warning; longer ones may honestly not fit a narrow column. */
const MIN_BROKEN_WORD_LENGTH = 4;
const MAX_BROKEN_WORD_LENGTH = 24;
/** `line-height: normal` as a share of the font size, to tell one line from two. */
const NORMAL_LINE_HEIGHT_RATIO = 1.2;
const FONT_SIZE_TOLERANCE_PX = 0.5;
/** Borders that touch are not an overlap. */
const SELECTION_BAR_OVERLAP_TOLERANCE_PX = 1;

/** Runs in the browser. ONE self-contained function: no closures over node scope. */
function collectDetailFindingsInPage(args: {
  isMobile: boolean;
  dialogCloseTol: number;
  maxIconButton: number;
  dialogHeaderReach: number;
  minBrokenWord: number;
  maxBrokenWord: number;
  normalLineHeight: number;
  fontSizeTol: number;
  selectionBarTol: number;
}) {
  const out: RawFinding[] = [];
  // Same skip list as `checks-containers.ts`.
  const SKIPPED =
    ".tsqd-parent-container, [class*='tsqd'], [class*='TanStackRouterDevtools'], [class^='go'], [data-qa-ignore], [data-sonner-toaster], [aria-hidden='true']";
  const ANCHOR_ATTRIBUTE = "data-qa-anchor-detail";
  for (const stale of Array.from(document.querySelectorAll(`[${ANCHOR_ATTRIBUTE}]`)))
    stale.removeAttribute(ANCHOR_ATTRIBUTE);
  const describe = (el: Element): string => {
    const text = (el.textContent || el.getAttribute("aria-label") || "").trim().slice(0, 32);
    return `${el.tagName.toLowerCase()}${text ? ` "${text}"` : ""}`;
  };
  const report = (
    severity: RawFinding["severity"],
    kind: string,
    el: Element,
    selector: string,
    detail: string
  ) => {
    const index = out.length;
    el.setAttribute(ANCHOR_ATTRIBUTE, String(index));
    const anchor = `[${ANCHOR_ATTRIBUTE}="${index}"]`;
    out.push({ severity, kind, selector, detail, anchor });
  };
  const push = (kind: string, el: Element, selector: string, detail: string) =>
    report("warn", kind, el, selector, detail);
  const isVisible = (el: Element): boolean => {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return false;
    const s = getComputedStyle(el);
    return s.visibility !== "hidden" && s.display !== "none" && s.opacity !== "0";
  };
  /** `sr-only` and its responsive forms, read from the computed style. */
  const isVisuallyHidden = (el: Element): boolean => {
    const s = getComputedStyle(el);
    if (s.position !== "absolute") return false;
    const r = el.getBoundingClientRect();
    const isClipped = /^rect\(0(px)?,? 0(px)?,? 0(px)?,? 0(px)?\)$/.test(s.clip);
    return (r.width <= 1 && r.height <= 1) || isClipped || s.clipPath === "inset(50%)";
  };
  const isOnScreen = (el: Element): boolean =>
    isVisible(el) && !el.closest(SKIPPED) && !isVisuallyHidden(el);
  const ownTextNodes = (el: Element): Text[] =>
    Array.from(el.childNodes).filter(
      (node): node is Text => node.nodeType === Node.TEXT_NODE && !!node.textContent?.trim()
    );
  const hasShownText = (el: Element): boolean =>
    [el, ...Array.from(el.querySelectorAll("*"))].some(
      (node) => ownTextNodes(node).length > 0 && !isVisuallyHidden(node)
    );
  const centerY = (r: DOMRect): number => r.top + r.height / 2;

  // ── dialog-close-misaligned (warn) ───────────────────────────────────────────────────────────
  // The icon-only close button of a dialog (`[data-slot=dialog-close]`/`aria-label`
  // Fechar|Close; a text "Fechar" in the footer is not the X) sits on the FIRST ROW of the
  // dialog. Its vertical centre must be within 8px of the centre of one of:
  //  - the title's first line (a title may wrap), title = first visible
  //    `[data-slot$=dialog-title]`, else the first heading;
  //  - the first visible row of `[data-slot$=dialog-header]`, when that row is not the title: a
  //    header that opens with a badge/status row and has the title on its 2nd row (emporion
  //    order detail, 2026-11-30: the X belongs to the badge row).
  // A dialog WITHOUT a header element whose title is not its topmost content (a centred card: an
  // icon or a countdown, then the title) has no header row at all: the X in the corner is right
  // and nothing is measured. Still flagged: the X that matches neither row (optimuslar,
  // 2026-11-30: ~14px below the title line). Further than 48px from every row, the X is not on
  // the header at all and is not this check's business. Fix in `ui/dialog.tsx`, not per screen.
  const TITLE = "[data-slot$=dialog-title], h1, h2, h3";
  const HEADER = "[data-slot$=dialog-header]";
  const CLOSE = '[data-slot=dialog-close], button[aria-label="Fechar"], button[aria-label="Close"]';
  const SHOWN_CONTENT = "img, svg, canvas, video, input, button";
  /** The first line box of what the element shows (its text, else its own box). */
  const firstLineOf = (el: Element): DOMRect => {
    const range = document.createRange();
    range.selectNodeContents(el);
    return range.getClientRects()[0] ?? el.getBoundingClientRect();
  };
  const topmostShownChild = (el: Element): Element | undefined =>
    Array.from(el.children)
      .filter(isOnScreen)
      .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)[0];
  /** Something the person sees sits entirely above this line of the dialog (the X aside). */
  const hasContentAbove = (dialog: Element, line: DOMRect, title: Element): boolean =>
    Array.from(dialog.querySelectorAll("*")).some(
      (el) =>
        (ownTextNodes(el).length > 0 || el.matches(SHOWN_CONTENT)) &&
        isOnScreen(el) &&
        !el.closest(CLOSE) &&
        !title.contains(el) &&
        el.getBoundingClientRect().bottom <= line.top + 1
    );
  for (const dialog of Array.from(document.querySelectorAll("[role=dialog], [role=alertdialog]"))) {
    if (!isOnScreen(dialog)) continue;
    const title = Array.from(dialog.querySelectorAll(TITLE)).find(isOnScreen);
    if (!title) continue;
    const titleLine = firstLineOf(title);
    const header = Array.from(dialog.querySelectorAll(HEADER)).find(isOnScreen);
    if (!header && hasContentAbove(dialog, titleLine, title)) continue;
    const headerRow = header ? topmostShownChild(header) : undefined;
    const rows = [titleLine, ...(headerRow ? [firstLineOf(headerRow)] : [])];
    for (const close of Array.from(dialog.querySelectorAll(CLOSE))) {
      if (!isOnScreen(close) || hasShownText(close)) continue;
      const box = close.getBoundingClientRect();
      if (Math.max(box.width, box.height) > args.maxIconButton) continue;
      const offBy = Math.min(...rows.map((row) => Math.abs(centerY(box) - centerY(row))));
      if (offBy <= args.dialogCloseTol || offBy > args.dialogHeaderReach) continue;
      push(
        "dialog-close-misaligned",
        close,
        `${describe(close)}  x  ${describe(title)}`,
        `the close button is ${Math.round(offBy)}px off the first row of the dialog (title line or first header row, max ${args.dialogCloseTol}px): align it in the dialog primitive (same top offset as the header)`
      );
    }
  }

  // ── word-broken-mid (warn) ───────────────────────────────────────────────────────────────────
  // A plain word of 4 to 24 letters split across two lines ("Administ" / "rador"): the column is
  // too narrow, or `break-all`/`overflow-wrap:anywhere` shrank it (in a flex/grid/table cell
  // `anywhere` lowers the min-content width, so the cell gives its space away and words break).
  // Not flagged: text with hyphenation on (`hyphens: auto`), and tokens that are not plain words
  // (URLs, e-mails, codes, anything with digits or `-_/.@`): those may break anywhere on purpose.
  // Fix: `min-w-0` + `truncate`/`line-clamp` for a name, `break-words` only on free text, or
  // give the column a real minimum width.
  const BREAKS_WORDS = /anywhere|break-word|break-all/;
  const PLAIN_WORD = /(?<![\p{L}\p{N}_@./-])\p{L}+(?![\p{L}\p{N}_@/-])/gu;
  const lineCount = (rects: DOMRectList): number =>
    new Set(Array.from(rects, (r) => Math.round(r.top))).size;
  const brokenWordOf = (node: Text): string | null => {
    const range = document.createRange();
    for (const match of (node.textContent ?? "").matchAll(PLAIN_WORD)) {
      const word = match[0];
      if (word.length < args.minBrokenWord || word.length > args.maxBrokenWord) continue;
      range.setStart(node, match.index);
      range.setEnd(node, match.index + word.length);
      if (lineCount(range.getClientRects()) > 1) return word;
    }
    return null;
  };
  for (const el of Array.from(document.body.querySelectorAll<HTMLElement>("*"))) {
    const textNodes = ownTextNodes(el);
    if (textNodes.length === 0 || !isOnScreen(el)) continue;
    const style = getComputedStyle(el);
    if (!BREAKS_WORDS.test(`${style.overflowWrap} ${style.wordBreak}`)) continue;
    if (style.hyphens === "auto") continue;
    const fontSize = parseFloat(style.fontSize);
    const lineHeight = parseFloat(style.lineHeight) || fontSize * args.normalLineHeight;
    if (el.getBoundingClientRect().height < lineHeight * 2 - fontSize / 2) continue;
    const word = textNodes.map(brokenWordOf).find((broken) => broken !== null);
    if (!word) continue;
    push(
      "word-broken-mid",
      el,
      describe(el),
      `the word "${word}" is split across two lines in a ${Math.round(el.getBoundingClientRect().width)}px box: truncate the name (min-w-0 + truncate) or give the column a minimum width; break-all/anywhere only on free text`
    );
  }

  // ── filter-font-mixed (warn) ─────────────────────────────────────────────────────────────────
  // Every field of ONE stacked filter surface (same surfaces as `filter-dialog-uneven`) shows its
  // value in the same font size. Seen 2026-11-30: an Input at `text-base` next to a SelectTrigger
  // at `text-sm` in the same dialog. Fix in the primitives (`ui/input.tsx` and `ui/select.tsx`
  // share one size on phones: 16px, the iOS no-zoom floor), not per screen.
  const FIELD =
    "[role=combobox], select, textarea, button[aria-haspopup], input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file])";
  const SURFACE =
    "[data-toolbar-surface=stacked], [data-slot=list-toolbar-filters], [data-qa-filter-dialog] [data-slot=form-dialog-body]";
  const openSurfaces = Array.from(document.querySelectorAll(SURFACE)).filter(isOnScreen);
  const surfaces = openSurfaces.filter(
    (surface) => !openSurfaces.some((other) => other !== surface && other.contains(surface))
  );
  for (const surface of surfaces) {
    const fields = Array.from(surface.querySelectorAll(FIELD)).filter(isOnScreen);
    const sizes = fields.map((field) => parseFloat(getComputedStyle(field).fontSize));
    if (sizes.length < 2 || Math.max(...sizes) - Math.min(...sizes) <= args.fontSizeTol) continue;
    const smallest = fields[sizes.indexOf(Math.min(...sizes))];
    const largest = fields[sizes.indexOf(Math.max(...sizes))];
    push(
      "filter-font-mixed",
      smallest,
      `${describe(smallest)}  x  ${describe(largest)}`,
      `fields of one filter surface use ${Math.round(Math.min(...sizes))}px and ${Math.round(Math.max(...sizes))}px text: one font size for every field (fix in the input/select primitives)`
    );
  }

  // ── contents-container (warn) ────────────────────────────────────────────────────────────────
  // An element with `display: contents` that is still a query container (`container-type` other
  // than `normal`), e.g. `<CardHeader className="contents">`, which keeps the primitive's
  // `@container/card-header`. It remains the NEAREST container of its descendants but has no
  // box, so every `@…:` container query below it never matches and the layout stays in its
  // narrowest form at any width (nexarena ModalityCard header at 1440, 2026-11-30). Only flagged
  // when it has element children. Fix: wrap the descendants in their own `@container` box, or
  // reset the container on the element (`[container-type:normal]`).
  for (const el of Array.from(document.body.querySelectorAll("*"))) {
    if (el.children.length === 0 || el.closest(SKIPPED)) continue;
    const style = getComputedStyle(el);
    if (style.display !== "contents" || style.containerType === "normal") continue;
    const shownChild = Array.from(el.children).find(isVisible);
    if (!shownChild) continue;
    push(
      "contents-container",
      shownChild,
      describe(el),
      `display: contents on a query container (container-type: ${style.containerType}): it has no box, so the container queries of its descendants never match; give them their own @container wrapper or reset it ([container-type:normal])`
    );
  }

  // ── toolbar-row-wrapped (hard, tablet/desktop) ───────────────────────────────────────────────
  // Fleet rule: search, filters, sort and actions of a ListToolbar share ONE line. Measured only
  // on the INLINE layout of the shared `ui/list-toolbar.tsx` (`@3xl/main` branch): the root
  // `[data-slot=list-toolbar]` is a flex ROW and its phone "Filtros e ordenação" button is not
  // shown. The collapsed layout (column: search over one nowrap row) is two rows by design.
  // Items = the visible children of the toolbar's two groups, looking through `display:
  // contents` wrappers; `[data-scroll-x]` strips are ignored. Seen 2026-11-30: kailos CRM Lista
  // at 1440 dropped "Mais filtros" and the sort to a 2nd row under search + 2 filters + actions.
  // Fix: move secondary filters to `advancedFilters`, secondary actions to the "⋮" menu, or
  // shorten the controls; never let the row wrap.
  const FILTERS_BUTTON =
    '[data-slot=list-toolbar-filters-trigger], button[aria-label^="Filtros e ordenação"]';
  const rowItems = (group: Element): Element[] =>
    Array.from(group.children).flatMap((child) => {
      if (child.matches("[data-scroll-x]") || child.closest(SKIPPED)) return [];
      if (getComputedStyle(child).display === "contents") return rowItems(child);
      return isVisible(child) && !isVisuallyHidden(child) ? [child] : [];
    });
  const visualLines = (items: Element[]): Element[][] => {
    const lines: Element[][] = [];
    const sorted = [...items].sort(
      (a, b) => centerY(a.getBoundingClientRect()) - centerY(b.getBoundingClientRect())
    );
    for (const item of sorted) {
      const box = item.getBoundingClientRect();
      const line = lines[lines.length - 1];
      const isSameLine =
        line && Math.abs(centerY(line[0].getBoundingClientRect()) - centerY(box)) < box.height / 2;
      if (isSameLine) line.push(item);
      else lines.push([item]);
    }
    return lines;
  };
  const toolbars = args.isMobile
    ? []
    : Array.from(document.querySelectorAll("[data-slot=list-toolbar]"));
  for (const toolbar of toolbars) {
    if (!isOnScreen(toolbar)) continue;
    const style = getComputedStyle(toolbar);
    const isRow = style.display.includes("flex") && style.flexDirection.startsWith("row");
    const isCollapsed = Array.from(toolbar.querySelectorAll(FILTERS_BUTTON)).some(isVisible);
    if (!isRow || isCollapsed) continue;
    const lines = visualLines(rowItems(toolbar).flatMap(rowItems));
    if (lines.length < 2) continue;
    const dropped = lines.slice(1).flat().map(describe).join(" | ");
    report(
      "hard",
      "toolbar-row-wrapped",
      toolbar,
      `${describe(lines[1][0])}  in  div[data-slot=list-toolbar]`,
      `the inline toolbar is on ${lines.length} rows (dropped: ${dropped}): search, filters, sort and actions share ONE line; move secondary filters to advancedFilters ("Mais filtros") and secondary actions to the "⋮" menu`
    );
  }

  // ── selection-bar-overlap (hard) ─────────────────────────────────────────────────────────────
  // The bulk `SelectionBar` (`[data-selection-bar]`, fleet standard; usuário, 2026-12-01) lives
  // at the bottom of the CONTENT column: above the phone bottom nav, beside the sidebar, whole
  // inside the screen. A screen only shows it with something marked: register a
  // `<screen>-selected` route whose `setup` marks an item. The phone sidebar is a sheet over
  // everything (`data-mobile`), not a column: it is not measured.
  const BOTTOM_NAV = "[data-mobile-bottom-nav]";
  const SIDEBAR_COLUMN = '[data-sidebar="sidebar"]:not([data-mobile="true"])';
  const overlaps = (a: DOMRect, b: DOMRect): boolean =>
    a.left < b.right - args.selectionBarTol &&
    b.left < a.right - args.selectionBarTol &&
    a.top < b.bottom - args.selectionBarTol &&
    b.top < a.bottom - args.selectionBarTol;
  const coveredBy = (bar: DOMRect, selector: string): boolean =>
    Array.from(document.querySelectorAll(selector)).some(
      (el) => isVisible(el) && overlaps(bar, el.getBoundingClientRect())
    );
  for (const bar of Array.from(document.querySelectorAll("[data-selection-bar]"))) {
    if (!isOnScreen(bar)) continue;
    const r = bar.getBoundingClientRect();
    const vw = document.documentElement.clientWidth;
    const vh = window.innerHeight;
    const problems: string[] = [];
    if (coveredBy(r, BOTTOM_NAV)) problems.push("over the bottom nav");
    if (coveredBy(r, SIDEBAR_COLUMN)) problems.push("over the sidebar");
    if (r.left < -1 || r.top < -1 || r.right > vw + 1 || r.bottom > vh + 1)
      problems.push("outside the screen");
    if (problems.length === 0) continue;
    report(
      "hard",
      "selection-bar-overlap",
      bar,
      `section[data-selection-bar] ${describe(bar)}`,
      `${problems.join(", ")}; rect left=${Math.round(r.left)} right=${Math.round(r.right)} top=${Math.round(r.top)} bottom=${Math.round(r.bottom)} viewport=${vw}x${vh}: render ui/selection-bar.tsx (it portals into the shell's <SelectionBarHost />), never a hand-made fixed bar`
    );
  }

  // ── selection-bar-covers-list (hard) ─────────────────────────────────────────────────────────
  // Scrolled to the very end, the content of `<main>` must end ABOVE the bar. The shell pads
  // `<main>` with `--selection-bar-h`, which the bar measures from its real height: a fixed
  // value left the last row under a bar that grew (offer in two lines, summary on its own line;
  // review 2026-12-01). Geometry, no scrolling: where the content ends once the document (or
  // `<main>` itself, when it is the scroller) reaches its end. The bar is stuck to the bottom of
  // the column, so its top is the same at any scroll position.
  for (const bar of Array.from(document.querySelectorAll("[data-selection-bar]"))) {
    if (!isOnScreen(bar)) continue;
    // The scroller of the page content: the innermost <main> the bar is NOT inside of.
    const content = Array.from(document.querySelectorAll("main"))
      .filter((main) => !main.contains(bar) && isVisible(main))
      .pop();
    if (!content) continue;
    const root = document.documentElement;
    const scrollLeftInPage = Math.max(0, root.scrollHeight - window.innerHeight - window.scrollY);
    const paddingBottom = parseFloat(getComputedStyle(content).paddingBottom) || 0;
    const contentEnd = content.getBoundingClientRect().bottom - paddingBottom - scrollLeftInPage;
    const barTop = bar.getBoundingClientRect().top;
    if (contentEnd <= barTop + args.selectionBarTol) continue;
    report(
      "hard",
      "selection-bar-covers-list",
      bar,
      `section[data-selection-bar] ${describe(bar)}`,
      `at the end of the scroll the content ends ${Math.round(contentEnd - barTop)}px under the bar (content end=${Math.round(contentEnd)} bar top=${Math.round(barTop)} main padding-bottom=${Math.round(paddingBottom)}): <main> must pad its bottom with var(--selection-bar-h) (layouts.tsx) and the bar must be ui/selection-bar.tsx, which measures itself into that variable`
    );
  }
  return out;
}

export async function collectDetailFindings(page: Page, isMobile: boolean): Promise<RawFinding[]> {
  return page.evaluate(collectDetailFindingsInPage, {
    isMobile,
    dialogCloseTol: DIALOG_CLOSE_TOLERANCE_PX,
    maxIconButton: MAX_ICON_BUTTON_PX,
    dialogHeaderReach: DIALOG_HEADER_REACH_PX,
    minBrokenWord: MIN_BROKEN_WORD_LENGTH,
    maxBrokenWord: MAX_BROKEN_WORD_LENGTH,
    normalLineHeight: NORMAL_LINE_HEIGHT_RATIO,
    fontSizeTol: FONT_SIZE_TOLERANCE_PX,
    selectionBarTol: SELECTION_BAR_OVERLAP_TOLERANCE_PX,
  });
}
