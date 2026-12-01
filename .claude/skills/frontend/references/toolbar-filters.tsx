import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Field, FieldGroup, FieldLabel, FieldTitle } from "@/components/ui/field";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { Toggle } from "@/components/ui/toggle";
import { cn } from "@/lib/utils";
import { useId, type MouseEvent, type ReactNode } from "react";
import { LuChevronDown, LuListFilter, LuSlidersHorizontal } from "react-icons/lu";

/**
 * Filter contract of `ListToolbar` (2026-11-30). The toolbar renders the SAME `filters` node tree
 * on two kinds of surface, and the filter pieces below draw themselves for each one by CSS alone:
 *  - the inline row: controls of ONE height, name inside the control / in `aria-label`;
 *  - a stacked surface (`STACKED_SURFACE`: the "Filtros" dialog of the collapsed toolbar and the
 *    "Mais filtros" popover): shadcn `Field`s, label above, control full width.
 *
 * Why: the Solicitações dialog on a 390px phone showed the desktop pieces (period select, a button
 * posing as a toggle, a "Mais filtros" button) as loose inline flow, misaligned by baseline, and
 * "Mais filtros" opened a SECOND dialog over the first (user report 2026-11-30). A filter that is
 * not wrapped in `ToolbarFilter`/`ToolbarToggleFilter` has no layout on the stacked surface.
 */
const STACKED_SURFACE = "stacked";
/**
 * Call sites size their triggers for the inline row (`w-full sm:w-52`); on a stacked surface every
 * control is full width, whatever the call site said.
 * Font: `Input` is `text-base md:text-sm` (iOS zooms on < 16px) while `SelectTrigger` is `text-sm`,
 * so on a phone the filters dialog mixed 15px and 17px in one column (harness `filter-font-mixed`,
 * fleet audit 2026-11-30). The surface lifts the trigger to the input's size, same breakpoint.
 */
const STACKED_SURFACE_CLASS =
  "**:data-[slot=input]:w-full! **:data-[slot=select-trigger]:w-full! **:data-[slot=toolbar-filter]:w-full **:data-[slot=select-trigger]:text-base md:**:data-[slot=select-trigger]:text-sm";

/** A stacked surface: what `ListToolbar` wraps its dialog body in. */
export function StackedFilters({ children }: { children: ReactNode }) {
  return (
    <FieldGroup data-toolbar-surface={STACKED_SURFACE} className={STACKED_SURFACE_CLASS}>
      {children}
    </FieldGroup>
  );
}

/**
 * Wraps ONE filter control (Select, picker, input, a from–to pair). Inline: just the control (the
 * label is for assistive tech; the visible name lives in the control, e.g. "Todos os status").
 * Stacked: label above + control full width.
 *
 * No `htmlFor`: the tree is mounted once per surface and the id would point at the hidden copy.
 * The control keeps its own `aria-label`.
 */
export function ToolbarFilter({
  label,
  children,
  className,
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Field
      data-slot="toolbar-filter"
      aria-label={label}
      className={cn("w-auto gap-1.5", className)}
    >
      <FieldTitle className="sr-only in-data-[toolbar-surface=stacked]:not-sr-only">
        {label}
      </FieldTitle>
      {children}
    </Field>
  );
}

/**
 * Boolean filter ("Paradas", "Só atrasados"). Inline: a shadcn `Toggle` with the height of the
 * other controls. Stacked: a row with the label and a `Switch`. Never a `Button` with
 * `aria-pressed` painted by `variant`: it has no "off" look next to real buttons.
 */
export function ToolbarToggleFilter({
  label,
  pressed,
  onPressedChange,
}: {
  label: string;
  pressed: boolean;
  onPressedChange: (next: boolean) => void;
}) {
  const switchId = useId();
  return (
    <>
      <Toggle
        variant="outline"
        pressed={pressed}
        onPressedChange={onPressedChange}
        className="data-[state=on]:border-ring data-[state=on]:bg-secondary data-[state=on]:text-secondary-foreground h-9 px-3 text-sm in-data-[toolbar-surface=stacked]:hidden"
      >
        {label}
      </Toggle>
      <Field
        data-slot="toolbar-filter"
        orientation="horizontal"
        className="hidden min-h-9 in-data-[toolbar-surface=stacked]:flex"
      >
        <FieldLabel htmlFor={switchId} className="text-xs/relaxed font-medium">
          {label}
        </FieldLabel>
        <Switch id={switchId} checked={pressed} onCheckedChange={onPressedChange} />
      </Field>
    </>
  );
}

const ADVANCED_FILTERS_LABEL = "Mais filtros";

function AdvancedFiltersCount({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <Badge variant="secondary" className="tabular-nums">
      {count}
    </Badge>
  );
}

/** Inline row: secondary filters behind ONE button, in a popover (a stacked surface). */
export function AdvancedFiltersPopover({
  count,
  children,
}: {
  count: number;
  children: ReactNode;
}) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" data-slot="list-toolbar-more-filters-trigger">
          <LuSlidersHorizontal className="size-4" />
          {ADVANCED_FILTERS_LABEL}
          <AdvancedFiltersCount count={count} />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80">
        <div data-slot="list-toolbar-more-filters">
          <StackedFilters>{children}</StackedFilters>
        </div>
      </PopoverContent>
    </Popover>
  );
}

/**
 * Collapsed toolbar: the same secondary filters as a section INSIDE the filters dialog. Never a
 * second dialog on top of the first. Starts open when one of them is active, so an applied filter
 * is never hidden behind a closed section.
 */
export function AdvancedFiltersSection({
  count,
  children,
}: {
  count: number;
  children: ReactNode;
}) {
  return (
    <Collapsible
      defaultOpen={count > 0}
      data-slot="list-toolbar-more-filters-section"
      className="group/advanced flex flex-col gap-4"
    >
      <CollapsibleTrigger asChild>
        <Button variant="outline" className="w-full justify-between">
          <span className="flex items-center gap-2">
            <LuSlidersHorizontal className="size-4" />
            {ADVANCED_FILTERS_LABEL}
            <AdvancedFiltersCount count={count} />
          </span>
          <LuChevronDown className="size-4 transition-transform group-data-[state=open]/advanced:rotate-180" />
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <FieldGroup>{children}</FieldGroup>
      </CollapsibleContent>
    </Collapsible>
  );
}

/**
 * "Filtros" of the collapsed toolbar. Icon + corner badge next to a primary CTA; with no CTA in
 * the row it stretches (`flex-1`) and shows the word and the count.
 *
 * Its accessible name is the `title` of the surface it opens, passed in by `ListToolbar` (one
 * string for both): the button said "Filtros e ordenação" on screens with no sort while the dialog
 * it opened was titled "Filtros" (revisão independente 2026-12-01). `aria-expanded` is always a
 * boolean: left out while collapsed, a screen reader never said the button opens something.
 */
export function FiltersButton({
  title,
  activeCount,
  wide,
  isExpanded,
  expandedSectionId,
  onClick,
}: {
  title: string;
  activeCount: number;
  wide: boolean;
  /** The filters surface (dialog or section) is open. */
  isExpanded: boolean;
  /** Set while the filters are unfolded as a section (toolbar inside a dialog). */
  expandedSectionId: string | undefined;
  onClick: (event: MouseEvent<HTMLElement>) => void;
}) {
  const disclosure = {
    "data-slot": "list-toolbar-filters-trigger",
    "aria-expanded": isExpanded,
    "aria-controls": expandedSectionId,
  };
  const label = activeCount > 0 ? `${title} (${activeCount} ativos)` : title;
  if (wide) {
    return (
      <Button
        variant="outline"
        className="min-w-0 flex-1 @3xl/main:hidden"
        onClick={onClick}
        aria-label={label}
        {...disclosure}
      >
        <LuListFilter className="size-4" />
        Filtros
        {activeCount > 0 && (
          <Badge variant="secondary" className="tabular-nums">
            {activeCount}
          </Badge>
        )}
      </Button>
    );
  }
  return (
    <Button
      variant="outline"
      size="icon"
      className="relative @3xl/main:hidden"
      onClick={onClick}
      aria-label={label}
      {...disclosure}
    >
      <LuListFilter className="size-4" />
      {activeCount > 0 && (
        <Badge
          variant="secondary"
          className="absolute -top-1.5 -right-1.5 h-4 min-w-4 justify-center px-1 text-[0.625rem] tabular-nums"
        >
          {activeCount}
        </Badge>
      )}
    </Button>
  );
}
