# Visual QA harness

Agent-run check: open every registered screen at 3 widths (+ the phone with the largest font),
screenshot it, run automated checks, then LOOK at the PNGs and fix until clean. Added 2026-11-05
(fleet standard; portable). Upgraded 2026-11-30 after a phone review found ragged chip blocks, a
crooked filters dialog with a 2nd dialog on top and a heatmap cut on the left, all of them green
in the report: new checks, states the harness opens itself, a warning ratchet and a self-test.

## When to run

Policy (user decision 2026-11-30): the FULL run happens in a fleet sweep and in every stack wave.
Day to day it runs only for the screens you built or redesigned, BEFORE delivering:

```bash
cd frontend && E2E_PORT=5191 bun run qa:visual -- --grep vehicle-sale   # pick a free port
bun run qa:visual:selftest      # the harness testing itself: no dev server, ~10 s
```

Any Playwright arg works after `--`. A filtered run keeps the other routes' previous findings in
the report, and the ratchet compares only the routes that ran. Not part of `check.sh`/`--e2e`.

Projects (`playwright-projects.ts`, imported by `playwright.config.ts`): `visual-mobile`
(installed app, `navigator.standalone`, as the store's phones run it; iPhone 15 emulation 390x844
(Chromium; `VISUAL_WEBKIT=1` for real WebKit)), `visual-mobile-xl` (same phone with
`<html data-font-size="muito-grande">`, the largest per-person font size), `visual-tablet`
(820x1180), `visual-desktop` (1440x900, sidebar open). `visual-mobile-xl` runs on every route:
+1/3 of the runtime of a sweep that is rare by policy, and nothing to remember per route.

## States the harness opens by itself

On every route, after the base shot (`overlay-states.ts`):

- phone (`mobile`, `mobile-xl`): the ListToolbar filters dialog, with its "Mais filtros" section
  expanded. Shot `<viewport>-filters.png` (+ `-filters-scroll-N.png`), findings under the state
  `<viewport>-filters`. When the route's `setup` left a dialog open, the toolbar opened is the one
  INSIDE that dialog (a page toolbar behind it is inert): it either opens a second dialog
  (`nested-dialog` fires) or expands its filters in place, as a `[data-toolbar-surface=stacked]`
  section of the same dialog, which is measured like the filters dialog.
- tablet/desktop: the toolbar's "Mais filtros" popover. Shot `<viewport>-more-filters.png`
  (skipped when a dialog is open).

Hooks read from the shared `ui/list-toolbar.tsx` (`data-slot`): `list-toolbar` (root),
`list-toolbar-filters-trigger` (phone icon button), `list-toolbar-more-filters-trigger` (the
"Mais filtros" popover button on wide screens) and `list-toolbar-more-filters` (its popover
content). Until a copy carries them the spec falls back to the widget's own labels ("Filtros e
ordenação", "Mais filtros"). Inside the filters dialog every collapsed section is expanded before
the shot. `list-toolbar-filters` on a wrapper inside a `FormDialog` body marks a CUSTOM filters
dialog (one not opened by the harness) for `filter-dialog-uneven`.

## Output (`frontend/test-results/visual/`, gitignored)

- `<route-id>/<viewport>.png` - full page (`viewport` = `mobile`, `mobile-xl`, `tablet`, `desktop`). Read them with the Read tool and look for what no
  check catches: cramped toolbars, awkward wrapping, inconsistent spacing, dialogs too tall.
- `<viewport>-scroll-N.png` - when a dialog/settings hub scrolls inside itself, the harness scrolls its
  largest scrollable region and shoots each next screen (max 4). LOOK at these too: the first
  screen alone hides everything below the fold.
- `<viewport>-first-screen.png` - only on a page taller than one screen that has a bar fixed to
  the bottom (bottom nav, action bar): the first screen with the bar. The full-page PNG is shot
  WITHOUT it (a full-page capture paints a fixed bottom bar in the middle of the image).
- `<viewport>-part-2.png` ... `-part-6.png` - the rest of a page taller than the capped
  `<viewport>.png` (2 screens), in slices of the same height, bottom bar hidden as in the capped
  shot. LOOK at every part: the lower sections of a dashboard only exist there. `report.md`
  lists them under "Long pages".
- `<viewport>-finding-N.png` - a finding BELOW what the PNGs above show (the full-page shot and
  its parts stop at 12 screens, scroll shots at 4): the screen around the flagged element, or the element
  alone when it is taller than a screen. Max 6 per route x viewport; `report.md` names the file.
- A run without `--grep` empties `test-results/visual/` first, so every PNG there is from this
  run; a filtered run keeps the rest.
- `report.md` / `report.json` - findings `{ routeId, viewport, severity, kind, selector, detail }`.
  - **hard** (fails the test): `document-overflow`, `main-overflow`, `past-viewport`,
    `dialog-off-screen`, `dialog-footer-off-screen`, `header-wraps` (phone: the shell header's
    controls must share one row), `label-control-misaligned` and `action-row-uneven` (phone, see
    below), `ragged-control-wrap`, `inner-overflow-clipped`, `nested-dialog` and
    `filter-dialog-uneven` (see "Container checks"), `toolbar-row-wrapped` and
    `selection-bar-overlap` (see "Finish checks"),
    `console-error`, `page-error`.
  - **warn** (report only): `small-touch-target` (<36px, mobile, measured with `pointer: coarse` emulated, like a real phone; it is applied right before the checks AND again before every capture, so the PNG shows the sizes that were measured), `overlapping-siblings`
    (header/toolbar row), `text-clipped-no-ellipsis`, `tablist-wraps`, `uneven-wrapped-buttons`
    and `uneven-sibling-buttons` (phone, see below), `unexpected-horizontal-scroll`,
    `dialog-close-misaligned`, `contents-container`, `word-broken-mid` and `filter-font-mixed` (see "Finish checks").
  - `small-touch-target` skips: visually hidden inputs (`sr-only`, 1x1 clipped), inline links in
    running text / table cells / list items, controls whose hit area a `::before`/`::after`
    with negative insets extends to 36px (measured from the computed insets, so it also works
    below the fold and on a DISABLED control, whose pseudo-element inherits `pointer-events: none`), and the FIRST link of a clickable card plus any other link with the same
    `href` (card = outermost ancestor with `cursor: pointer`, or one marked `data-row-clickable`,
    36px+ and not itself a control, e.g. a DataList card with `onRowClick`: the card is the
    target). Links of the card that go elsewhere are measured.
  - Not measured anywhere: what is `aria-hidden` (the page Radix hides behind an open modal is
    another state's page) and what is visually hidden by COMPUTED style (`sr-only`,
    `max-md:sr-only`: absolute + 1px box, `clip: rect(0,0,0,0)` or `clip-path: inset(50%)`).
  - `text-clipped-no-ellipsis` also fires on a `truncate` wrapper whose overflowing child is a
    box (block, flex, inline-flex): the ellipsis only reaches the wrapper's own inline text.
  - `uneven-sibling-buttons` compares widths and heights WITHIN a visual row (a one-column stack
    of cards and a full-row button under a pair are fine) and skips `[data-scroll-x]` strips.
  - `overlapping-siblings` ignores `absolute`, `fixed` and `sticky` children (a sticky save bar).
  - `uneven-sibling-buttons` on ONE row compares only neighbours: buttons more than 48px apart
    (back + action at the two ends of a header) are not a group.
  - `data-qa-ignore` on a container takes its subtree out of the touch-target, overlap, clipped
    text, alignment and sibling-button checks. For sample galleries only (`AppStyleSamples`);
    overflow checks still measure it. Never use it to silence a real screen.

### Alignment and sibling buttons (phone only, fleet rule 2026-11-30, gate item 10b)

- `label-control-misaligned` (hard): in a row marked `data-slot="data-list-meta-row"` (DataList
  card, automatic) or `data-slot="label-row"` (hand-made row; mark the two sides with
  `label-row-label` / `label-row-value`), the label's TEXT (first line and whole block, measured
  with `Range.getClientRects()`; the label box is not the text, a stretched box is centred while
  its glyphs sit at the top) is more than 3px off the centre of the value's first visual row (and
  off the whole value). Fix: `items-center`, or give the label the
  control's height when the value wraps (chips).
- `action-row-uneven` (hard): inside `[data-slot=action-row]` (`ui/action-row.tsx`), buttons on
  the same visual row differ by more than 1px in width or height. Cause is always the call site:
  a wrapper around the button, or a `w-*`/`h-*` override.
- `uneven-wrapped-buttons` (warn): a `flex-wrap` container whose 2+ text buttons wrapped onto 2+
  rows with widths more than 8px apart. Fix: `ActionRow`. This is the review list for screens not
  yet migrated.
- `uneven-sibling-buttons` (warn, fleet audit 2026-11-30): what the staircase rule cannot see. Any
  flex row or grid with 2+ text buttons as children (a single-child wrapper around the button
  still counts) where the widths differ by more than 8px on ONE line, more than 2 share a row,
  the heights differ, or a no-wrap strip is wider than its container.
- Chips/toggles (`aria-pressed`, `aria-checked`, radios) count since 2026-11-30, held only to
  "same height" and "strip not wider than its container" (content-width chips are legitimate; how
  they wrap is `ragged-control-wrap`). A container flagged by `ragged-control-wrap` is not
  reported again here.
- Both warnings skip: tabs, switches, checkboxes, select and menu triggers (`role=combobox`, `aria-haspopup`), icon-only buttons (< 48px), and
  containers with their own rule (`ActionRow`, dialog footers, the shell header, `role=toolbar` /
  `data-slot=toolbar|list-toolbar`, tab lists, menus, `nav`, `button-group`).
- Card title vs `CardAction`: fixed in the `ui/card.tsx` primitive (title without
  `CardDescription` is centred on the action). Not measured; look at the PNG.

### Container checks (2026-11-30, `checks-containers.ts`)

- `ragged-control-wrap` (hard, phone): a container whose 3+ interactive children (buttons, links,
  chips: `aria-pressed`, `aria-checked`, radios, checkable labels) wrap, with the rows' right edges
  more than 8px apart OR on 3+ rows. Not a wrap: one control per row. Exempt: a real grid (same
  width within 2px, left edges on the first row's columns), `ActionRow`, tab lists, toolbars,
  menus, navs, dialog footers, the shell header, `data-scroll-x`. Fix: `grid grid-cols-2`
  (`minmax(0,1fr)` columns), a Select for many options, or one strip marked `data-scroll-x`.
- `inner-overflow-clipped` (hard): content that starts more than 2px BEFORE the start edge of its
  nearest clipper, in scroll coordinates (`child.left - clipper.left - clientLeft + scrollLeft <
-2`), so no scroll reaches it. Horizontal for `overflow-x: auto|scroll|hidden|clip`; vertical for
  scroll containers. Canonical case: `flex justify-center overflow-x-auto` around fixed-width
  content. Fix: `justify-start`, `safe center`, `mx-auto w-fit`, or fluid content. Skips empty
  nodes, `position: fixed` and everything inside it (a fixed box is not clipped by the scrollers
  above it), SVG internals and anything under a CSS transform (carousels).
- `unexpected-horizontal-scroll` (warn): `overflow-x: auto|scroll` with `scrollWidth >
clientWidth + 1` that is not a table wrapper, `pre`/`code`, a native field or a tab list.
  Intentional strips (kanban, chip strip, timeline) declare it: `data-scroll-x="<reason>"`.
- `nested-dialog` (hard): 2+ modal dialogs open (shadcn Dialog/FormDialog/Sheet content or
  `aria-modal`; a Popover is not modal) and the top one is not `role=alertdialog`
  (`ConfirmDialog`). Escape, hub -> short-lived action only: `data-nested-ok` on the PARENT.
- `filter-dialog-uneven` (hard, phone): on every open stacked filter surface
  (`[data-toolbar-surface=stacked]` of the shared ListToolbar: filters dialog, "Mais filtros"
  popover, in-dialog section; the body of the dialog the harness opened; a custom
  `list-toolbar-filters` wrapper): (a) every row of fields (select/combobox, text input,
  textarea, popup trigger) spans its content box within 4px (two fields side by side pass
  together); (b) each label is aligned with its control (stacked: same left edge; same row:
  centred; 3px); (c) every field has a VISIBLE label: a title inside its
  `[data-slot=toolbar-filter]` (`ToolbarFilter`), a `<label for>`, a wrapping label or a label in
  the same parent. An `aria-label`, a placeholder or an `sr-only` title is not one. Exempt from
  (a): `[data-orientation=horizontal]` Field rows and chips. Content box = nearest of
  `list-toolbar-more-filters`, `fieldset`, the surface.

### Finish checks (2026-11-30, `checks-details.ts`; warn unless noted)

- `toolbar-row-wrapped` (HARD, tablet/desktop): a `[data-slot=list-toolbar]` in its inline layout
  (root is a flex row and the phone "Filtros e ordenação" button is not shown) has its items on
  2+ visual lines. Items = visible children of the toolbar's two groups, through `display:
contents` wrappers; `[data-scroll-x]` ignored. Fix: secondary filters to `advancedFilters`,
  secondary actions to the "⋮" menu. The collapsed layout is not measured.

- `selection-bar-overlap` (HARD, every width; fleet standard of 2026-12-01): the bulk
  `SelectionBar` (`[data-selection-bar]`) intersects the phone bottom nav
  (`[data-mobile-bottom-nav]`), intersects the sidebar column (`[data-sidebar="sidebar"]`, the
  phone sheet `data-mobile` excluded) or leaves the viewport. 1px tolerance. Fix: render
  `ui/selection-bar.tsx` (it portals into the shell's `<SelectionBarHost />`), never a hand-made
  fixed bar. The bar only exists with an item marked: see "Add a route".
- `selection-bar-covers-list` (HARD, every width): scrolled to the end, the content of
  `<main>` still ends under the bar. `<main>` pads its bottom with `--selection-bar-h`, which
  `ui/selection-bar.tsx` measures from its real height (`ResizeObserver`).

- `dialog-close-misaligned`: the icon-only close button of a dialog (`[data-slot=dialog-close]`
  or `aria-label` Fechar/Close, up to 48px box) has its centre more than 8px off BOTH the title's
  first line and the first visible row of `[data-slot$=dialog-header]` (a badge/status row above
  the title is a valid row for the X). Not measured: a dialog without a header element whose
  title is not its topmost content (centred card). Fix in `ui/dialog.tsx`, not per screen.
- `contents-container`: an element with `display: contents` that is still a query container
  (`<CardHeader className="contents">` keeps `@container/card-header`): no box, so the `@…:`
  queries of its descendants never match. Fix: own `@container` wrapper for the descendants, or
  `[container-type:normal]` on the element.
- `word-broken-mid`: a plain word of 4 to 24 letters split across two lines in an element whose
  computed `overflow-wrap`/`word-break` allows it (`anywhere`, `break-word`, `break-all`). Not
  flagged: `hyphens: auto`, tokens with digits or `-_/.@` (URLs, e-mails, codes). Fix: `min-w-0`
  - `truncate`, or a real minimum width for the column.
- `filter-font-mixed`: fields of one stacked filter surface with font sizes more than 0.5px
  apart (Input `text-base` next to SelectTrigger `text-sm`). Fix in the primitives.

## Warning ratchet (`warnings-baseline.json`)

`e2e/visual/warnings-baseline.json` (per app) lists the warnings accepted today:
`{ "<routeId>|<state>|<kind>": { "count": 2, "reason": "<why this is not a bug>" } }`.
`state` = viewport or opened state (`mobile-filters`). `*` as routeId accepts a shell-chrome
warning on every route. After Playwright, `run.ts` compares the routes that ran and exits non-zero
on: a warning not in the baseline or above its count; an entry no longer produced or below its
count (lower it); an entry without a real reason; an entry whose count reaches the per-kind cap
(`MAX_FINDINGS_PER_KIND`, 12: the checks stop collecting there, so the entry hides the real
number; no reason and no update makes it pass, fix the cause). `UPDATE_VISUAL_BASELINE=1 bun run qa:visual
[-- --grep <route>]` rewrites it for the routes that ran, keeps reasons and writes
`"TODO: motivo"` on new entries, which keeps failing until someone writes the reason. Hard
findings never enter the baseline.

## Self-test

`bun run qa:visual:selftest` (`checks.selftest.ts` + `selftest.config.ts`): each check and each
false positive ever reported on a `page.setContent` reproduction that must fire and on the right
layout that must not, plus the states of `overlay-states.ts`, the finding shots, the output
cleanup and the ratchet rules. Run it after touching `checks*.ts`, `overlay-states.ts` or
`warnings-baseline.ts`. A false positive is fixed HERE (central) with a new case, never by a
baseline entry.

## Gotchas

- **Locale:** the visual projects run in pt-BR and São Paulo time (`VISUAL_LOCALE` in
  `playwright.config.ts`). The `locale` option alone does NOT reach native `<input type="date|time">`:
  headless Chromium on Linux reads the `LANG` env of the browser process, so `launchOptions.env`
  sets `LANG=pt_BR.UTF-8` (without it: "08:00 AM", "mm/dd/yyyy").
- **Dialog states** are shot at viewport size (a full-page shot would show the page behind the
  overlay leaking below it); the dialog's own scroll goes to `<viewport>-scroll-N.png`.
- **Mock data mirrors the API:** phones canonical without "+" ("5511987654321"), money as numbers,
  dates ISO with Z. A mock in another shape can hide a real bug or fake one. Also read the PNG
  for raw values (canonical phone, ISO date, `null`): the chat header printed the raw phone and
  only the screenshot caught it (2026-11-05).
- **WebKit on WSL** ignores `page.route` for XHRs (pre-existing); mobile is Chromium emulation by
  default, `VISUAL_WEBKIT=1` opts into real WebKit.
- **Motion:** every visual project runs with `prefers-reduced-motion: reduce`
  (`playwright-projects.ts`; the phone's CDP media emulation repeats it), so auto-scrolling rails
  and entrance animations stand still. An app animation that ignores the preference shows up as
  a flaky PNG: fix the animation.
- **Timeout:** a route with a `setup` gets `test.slow()` (3x the project timeout).
- **Paged mock that never ends:** a list fixture answering every page with the SAME ids and
  `has_more: true` makes infinite scroll append duplicates, and React floods the report with
  `console-error` (duplicate keys; emporion 2026-11-30). Honour `offset`/`cursor`: the last page
  returns `has_more: false`.
- A 17px checkbox inside a 36px+ clickable card/label is reported as `small-touch-target`: that is
  a false positive (the hit area is the card).

## Add a route

Edit `routes.ts`: `{ id, path, data?: "worst" | "empty", setup?(page) }`. `setup` opens the state
to check (dialog, tab, menu); the filters dialog needs no route of its own. Mock data lives in
`fixtures.ts` (snake_case bodies). WORST CASE is the point, soft fixtures hid the 2026-11-30
bugs: 10+ options in every chip/filter group, 4-digit counts ("1.234"), names of ~75 characters,
money as `R$ 1.234.567,89`, a list with 0 items and one with hundreds; handlers match on pathname and fall through to
`../fixtures/session.ts` (`installApi`) + `../fixtures/layout-data.ts` (`LAYOUT_QUEUES`).
Endpoint not mocked = empty `PagedResponse`, so the screen mounts empty.

**Screen with bulk selection:** add a second route `<screen>-selected` (same `path`) whose
`setup` marks the first item and waits for the bar:
`await page.getByRole("checkbox", { name: /^Selecionar (?!a página)/ }).first().check();`
`await page.locator("[data-selection-bar]").waitFor();`. The bar shows in `<viewport>.png` when
the page fits one screen, else in `<viewport>-first-screen.png` (the full-page capture hides
it together with the fixed bottom chrome, `hideFixedBottomChrome`).

## Fix loop

1. Run, read `report.md`, open the PNGs (all 3 widths of each route you touched).
2. Fix by CSS (container queries per frontend rules, never `useIsMobile`).
3. Re-run until no hard findings and the warnings are explained. Screenshots are the truth: a
   clean report with an ugly PNG is not done.

## LIVE mode (optional, LOCAL stack only - never prod)

`E2E_LIVE=1 E2E_LIVE_URL=http://localhost:<port> E2E_LIVE_EMAIL=... E2E_LIVE_PASSWORD=...
E2E_LIVE_ORG_ID=<uuid> bun run qa:visual` - same registry, no mocks, no dev server. The login
helper in `visual-qa.spec.ts` assumes the labelled email/password form of `/auth/login`.

## Porting to another app

Shared byte-for-byte: `README.md`, `checks.ts`, `checks-containers.ts`, `checks-details.ts`,
`checks.selftest.ts`, `selftest.config.ts`, `overlay-states.ts`, `warnings-baseline.ts`,
`visual-qa.spec.ts`, `build-report.ts`, `run.ts`, `playwright-projects.ts`. App-specific: `routes.ts` (exports `ROUTES`, `ORG_ID`, `VisualRoute`),
`fixtures.ts` (exports `installVisualMocks(page, mode, route)` and `DataMode`; route options such
as `anonymous`/`style` are read there, never in the spec), `warnings-baseline.json`, `APP` in
`../fixtures/session.ts`, and `playwright.config.ts` (imports `VISUAL_GLOB` + `VISUAL_PROJECTS`).
