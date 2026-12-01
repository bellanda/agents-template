/**
 * Bulk selection bar: THE place of every bulk action of a list screen (fleet standard; usuário,
 * 2026-12-01). Marking the 1st item makes the bar rise at the bottom of the content column with
 * the count, "Selecionar todos", clear and the actions. It replaces the toolbar "Ações" dropdown:
 * in kailos › Anúncios the person marked cars while scrolling and had to scroll back up to act.
 * Presentational: state = the screen's `useListSelection`, checkboxes = `DataList.selection`.
 * POSITIONING: host slot, not `fixed` + sidebar offset. The shell renders `<SelectionBarHost />`
 * as the LAST child of `SidebarInset` (a zero-height `sticky bottom-0` box, OUTSIDE the scrolling
 * `<main>`) and the bar portals into it: laid out by the content column itself, it follows every
 * sidebar state and the phone without reading `--sidebar-width`, and survives a transformed
 * ancestor. Without a host (public page, tests) the bar falls back to `fixed` on `<body>`.
 * LAYOUT by the bar's own width: stacked card with 2 actions; from `@3xl` a centred pill; from
 * `@5xl` 4 actions (4 buttons in a 56rem pill cut "Redistribuir" to "Redis…", kailos CRM).
 * `data-selection-bar` is a contract: `index.css` turns it into `--selection-bar-h` (`<main>`
 * padding, toaster offset) and the visual QA measures it (`selection-bar-overlap`). z-40: below
 * dialogs and `UpdateBanner`. Hidden with the soft keyboard open, like the bottom nav. The bar
 * measures itself into that variable; the "Mais" list is `selection-bar-action-list.tsx`.
 * Rule text: gate `frontend` item 8f, `list-screen.md` § "Seleção em lote".
 */
import { Button } from "@/components/ui/button";
import { useSoftKeyboardOpen } from "@/components/ui/mobile-bottom-nav";
import {
  MoreActionsButtons,
  SelectionActionListDialog,
} from "@/components/ui/selection-bar-action-list";
import { cn } from "@/lib/utils";
import { formatDecimal } from "@/lib/utils/money";
import { useEffect, useState, type ComponentType, type ReactNode } from "react";
import { createPortal, flushSync } from "react-dom";
import { LuLoaderCircle, LuX } from "react-icons/lu";

/** Actions shown as buttons: below `@5xl` (64rem) / from it. The rest lives in "Mais". */
const NARROW_INLINE_ACTIONS = 2;
const WIDE_INLINE_ACTIONS = 4;
const HOST_SELECTOR = "[data-selection-bar-host]";
const LIVE_REGION_SELECTOR = "[data-selection-bar-live]";
/** Read by `<main>` (bottom padding) and the toaster; `index.css` holds the first-paint default. */
const HEIGHT_VARIABLE = "--selection-bar-h";
/** The bar's own gap to the bottom inset (`LAYER_INSETS`, 0.75rem) + air above it. */
const HEIGHT_CLEARANCE = "1.25rem";
/** Same bottom inset `<main>` pads: safe area or the phone bottom nav, whichever is larger. */
const LAYER_INSETS =
  "px-[clamp(1rem,2vw,2rem)] pb-[calc(max(env(safe-area-inset-bottom),var(--bottom-nav-h,0px))+0.75rem)]";

export interface SelectionBarAction {
  id: string;
  /** 1 to 2 words (the button truncates) + the REACH when it differs from the marked count: "Liquidar 3". */
  label: string;
  icon: ComponentType<{ className?: string }>;
  onSelect: () => void;
  /**
   * One line: the row in the "Mais" list AND the `title`/`aria-description` of the button. When
   * `disabled`, it says WHY ("Nenhum dos marcados está em estoque"): the canonical place.
   */
  description?: string;
  destructive?: boolean;
  disabled?: boolean;
}

/** What the bar reads of `useListSelection()`; structural, so any selection state can feed it. */
export interface SelectionBarSelection {
  count: number;
  allOnPageSelected: boolean;
  togglePage: () => void;
  clear: () => void;
}

export interface SelectionBarProps {
  selection: SelectionBarSelection;
  /** Items on screen: the real reach of "select the page". */
  pageItemCount: number;
  /** "desta página" (numbered pages, default) or "carregados" (continuous scroll). */
  scopeLabel?: string;
  /** Cap of the bulk action (the same passed to `useListSelection`). */
  maxSelected?: number;
  /** The whole filter: `count` = `list.total`, the rest = `useSelectAllMatching()`. */
  allMatching?: { count: number; selectAll: () => void; isFetching: boolean };
  /** Optional figure of the selection (a money total). */
  summary?: ReactNode;
  /** In priority order: the first ones are the visible buttons. */
  actions: readonly SelectionBarAction[];
}

interface SelectAllOffer {
  label: string;
  onSelect: () => void;
  isBusy: boolean;
}

/**
 * The live region lives HERE, mounted with the shell: a region that mounts already holding
 * "1 selecionado" is not announced, so the bar writes the count into this persistent one.
 */
export function SelectionBarHost() {
  return (
    <div data-selection-bar-host className="pointer-events-none sticky bottom-0 z-40 h-0">
      <p data-selection-bar-live aria-live="polite" className="sr-only" />
    </div>
  );
}

function useSelectionAnnouncement(countLabel: string) {
  useEffect(() => {
    const region = document.querySelector(LIVE_REGION_SELECTOR);
    if (!region) return undefined;
    region.textContent = countLabel;
    return () => {
      region.textContent = "";
    };
  }, [countLabel]);
}

/**
 * Ref callback of the bar: the REAL height goes into `--selection-bar-h`. A fixed 7rem left the
 * last row under a bar that grew (offer in 2 lines, summary on its own line; review 2026-12-01).
 */
function trackSelectionBarHeight(bar: HTMLElement): (() => void) | undefined {
  if (typeof ResizeObserver === "undefined") return undefined;
  const rootStyle = document.documentElement.style;
  const observer = new ResizeObserver(() =>
    rootStyle.setProperty(HEIGHT_VARIABLE, `calc(${bar.offsetHeight}px + ${HEIGHT_CLEARANCE})`)
  );
  observer.observe(bar);
  return () => {
    observer.disconnect();
    rootStyle.removeProperty(HEIGHT_VARIABLE);
  };
}

function findSelectionBarHost(): Element {
  return document.querySelector(HOST_SELECTOR) ?? document.body;
}

/** "3 selecionados", or the cap message when the action limit holds part of the list back. */
function selectionCountLabel(props: SelectionBarProps): string {
  const { count } = props.selection;
  const listTotal = Math.max(props.pageItemCount, props.allMatching?.count ?? 0);
  const isAtCap =
    props.maxSelected !== undefined && count >= props.maxSelected && listTotal > count;
  if (isAtCap) {
    return `${formatDecimal(count, 0)} de ${formatDecimal(listTotal, 0)} selecionados: máximo por vez`;
  }
  return `${formatDecimal(count, 0)} selecionado${count === 1 ? "" : "s"}`;
}

function matchingOffer(props: SelectionBarProps): SelectAllOffer | null {
  const { allMatching, maxSelected, pageItemCount, selection } = props;
  if (allMatching === undefined || allMatching.count <= pageItemCount) return null;
  const reachable = Math.min(allMatching.count, maxSelected ?? Number.POSITIVE_INFINITY);
  if (selection.count >= reachable) return null;
  const total = formatDecimal(allMatching.count, 0);
  const label =
    reachable < allMatching.count
      ? `Selecionar os primeiros ${formatDecimal(reachable, 0)} de ${total}`
      : `Selecionar todos os ${total}`;
  return { label, onSelect: allMatching.selectAll, isBusy: allMatching.isFetching };
}

/**
 * The page on screen. "os N desta página" on purpose: a bare "selecionar todos" that marked only
 * the page made the person publish 24 of 169 as if it were all (user report 2026-11-25).
 */
function pageOffer(props: SelectionBarProps): SelectAllOffer | null {
  const { maxSelected, pageItemCount, scopeLabel = "desta página", selection } = props;
  if (pageItemCount === 0 || selection.allOnPageSelected) return null;
  const isCapped = maxSelected !== undefined && pageItemCount > maxSelected;
  const amount = pageItemCount === 1 ? "o 1" : `os ${formatDecimal(pageItemCount, 0)}`;
  const label = isCapped
    ? `Selecionar os primeiros ${formatDecimal(maxSelected, 0)}`
    : `Selecionar ${amount} ${scopeLabel}`;
  return { label, onSelect: selection.togglePage, isBusy: false };
}

interface InlineActionProps {
  action: SelectionBarAction;
  index: number;
  onExplain: () => void;
}

/**
 * A disabled action WITH a reason stays tappable (`aria-disabled`): the tap opens the full list,
 * where the reason is written. A phone has no hover, so `title` alone left "Publicar" greyed out
 * with no explanation (review 2026-12-01).
 */
function InlineAction({ action, index, onExplain }: InlineActionProps) {
  const Icon = action.icon;
  const variant = action.destructive ? "destructive" : index === 0 ? "default" : "outline";
  const explainsItself = action.disabled === true && action.description !== undefined;
  return (
    <Button
      variant={variant}
      disabled={action.disabled && !explainsItself}
      aria-disabled={explainsItself || undefined}
      aria-description={action.description}
      onClick={explainsItself ? onExplain : action.onSelect}
      title={action.description ?? action.label}
      className={cn(
        "min-w-0 flex-1 @3xl/selection-bar:flex-initial pointer-coarse:min-h-9",
        explainsItself && "opacity-50",
        index >= NARROW_INLINE_ACTIONS && "hidden @5xl/selection-bar:inline-flex"
      )}
    >
      {/* Under 19rem (largest phone font) the icon gives way to the label ("Reat…" twice). */}
      <Icon className="hidden size-4 shrink-0 @[19rem]/selection-bar:block" />
      <span className="truncate">{action.label}</span>
    </Button>
  );
}

/** Wraps inside the bar on a phone (`shrink` beats the base `shrink-0`), the count stays whole:
 * at the largest font size the offer ran 60px past a 393px screen (kailos CRM, 2026-12-01). */
function SelectAllControl({ offer }: { offer: SelectAllOffer }) {
  return (
    <Button
      variant="link"
      disabled={offer.isBusy}
      onClick={offer.onSelect}
      className="h-auto min-w-0 shrink justify-start px-1 py-1 text-left text-sm whitespace-normal @3xl/selection-bar:shrink-0 @3xl/selection-bar:whitespace-nowrap pointer-coarse:min-h-9"
    >
      {offer.isBusy && <LuLoaderCircle className="size-4 shrink-0 animate-spin" />}
      {offer.label}
    </Button>
  );
}

/** ONE offer (the bar only exists after the 1st mark): the filter, else the page; none at the cap. */
function selectAllOffer(props: SelectionBarProps): SelectAllOffer | null {
  const isAtCap = props.maxSelected !== undefined && props.selection.count >= props.maxSelected;
  if (isAtCap) return null;
  return matchingOffer(props) ?? pageOffer(props);
}

function SelectionStatus(props: SelectionBarProps) {
  const offer = selectAllOffer(props);
  // The summary (e.g. the signed net of Lançamentos) WRAPS to its own line when it does not fit
  // beside the count + offer: as a plain flex sibling it overlapped the offer at the largest font
  // on the phone (qa:visual 2026-12-01, finance-entries-selected mobile-xl).
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-1 gap-y-0.5 @3xl/selection-bar:shrink-0">
      <div className="flex min-w-0 items-center gap-1">
        <Button
          variant="ghost"
          size="icon"
          aria-label="Limpar seleção"
          onClick={props.selection.clear}
          className="size-9 shrink-0 rounded-full"
        >
          <LuX className="size-4" />
        </Button>
        <p
          className={cn(
            "text-sm leading-tight font-medium tabular-nums",
            offer && "shrink-0 whitespace-nowrap"
          )}
        >
          {selectionCountLabel(props)}
        </p>
        {offer && <SelectAllControl offer={offer} />}
      </div>
      {props.summary !== undefined && (
        <div className="ml-auto shrink-0 pr-1 pl-2 text-sm font-semibold tabular-nums">
          {props.summary}
        </div>
      )}
    </div>
  );
}

function SelectionBarSurface(props: SelectionBarProps) {
  // Looked up once, when the 1st item is marked: the shell (and its host) mounted long before.
  const [host] = useState(findSelectionBarHost);
  const [isMoreOpen, setIsMoreOpen] = useState(false);
  const { actions } = props;
  const countLabel = selectionCountLabel(props);
  const openList = () => setIsMoreOpen(true);
  useSelectionAnnouncement(countLabel);
  // The list closes BEFORE the action runs: an action that opens its own dialog must never sit
  // over this one (fleet rule: no dialog over dialog). `flushSync` commits the close first.
  const runFromList = (action: SelectionBarAction) => {
    flushSync(() => setIsMoreOpen(false));
    action.onSelect();
  };
  return createPortal(
    <div
      className={cn(
        "pointer-events-none inset-x-0 bottom-0 flex justify-center",
        LAYER_INSETS,
        host === document.body ? "fixed z-40" : "absolute"
      )}
    >
      <div className="@container/selection-bar w-full max-w-6xl">
        {/* `transition-none`: `duration-200` times the enter animation, not a transition of it all. */}
        <section
          ref={trackSelectionBarHeight}
          role="region"
          aria-label="Seleção"
          data-selection-bar
          className="bg-popover text-popover-foreground animate-in fade-in slide-in-from-bottom-4 pointer-events-auto flex flex-col gap-2 rounded-2xl border p-2 shadow-lg transition-none duration-200 motion-reduce:animate-none @3xl/selection-bar:mx-auto @3xl/selection-bar:w-fit @3xl/selection-bar:max-w-full @3xl/selection-bar:flex-row @3xl/selection-bar:items-center @3xl/selection-bar:gap-4 @3xl/selection-bar:rounded-full @3xl/selection-bar:pr-3"
        >
          <SelectionStatus {...props} />
          <div className="flex min-w-0 items-center gap-2 @3xl/selection-bar:ml-auto">
            {actions.slice(0, WIDE_INLINE_ACTIONS).map((action, index) => (
              <InlineAction key={action.id} action={action} index={index} onExplain={openList} />
            ))}
            <MoreActionsButtons
              narrowHidden={actions.length - NARROW_INLINE_ACTIONS}
              wideHidden={actions.length - WIDE_INLINE_ACTIONS}
              onOpen={openList}
            />
          </div>
        </section>
      </div>
      <SelectionActionListDialog
        open={isMoreOpen}
        onOpenChange={setIsMoreOpen}
        title={countLabel}
        actions={actions}
        onRun={runFromList}
      />
    </div>,
    host
  );
}

export function SelectionBar(props: SelectionBarProps) {
  const isKeyboardOpen = useSoftKeyboardOpen();
  if (props.selection.count === 0 || isKeyboardOpen) return null;
  return <SelectionBarSurface {...props} />;
}
