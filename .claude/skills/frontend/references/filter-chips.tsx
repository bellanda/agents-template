/**
 * Single-choice quick filter with counts ("Motivo: Todos 1.211 · Pediu retorno 312 …").
 *
 * Two forms of the same control, both mounted and switched by CSS on the component's OWN width
 * (`@container/chips`), never by `useIsMobile`:
 *  - wide: a grid of equal-width chips (shadcn `ToggleGroup type="single"`), at most 2 rows;
 *  - narrow, or more options than `MAX_CHIP_OPTIONS`: ONE full-width `Select` reading
 *    "Motivo: Todos (1.211)".
 *
 * Why (user report 2026-11-30, kailos Bolsão on a 390px phone): ~10 content-width chips in a
 * `flex-wrap` became a ragged 5-line block above the first customer. A chip row is only a row
 * while it fits; past that it is a Select. Never content-width wrap, never horizontal scroll.
 *
 * On a stacked filters surface (the ListToolbar dialog/section, `data-toolbar-surface="stacked"`)
 * the component labels ITSELF: the name shows above, like a `ToolbarFilter` title, and the Select
 * drops its "Motivo:" prefix. So FilterChips never goes inside `ToolbarFilter` (that printed the
 * name twice: "Status" above + "Status: Todos" inside; promoservice fixer, 2026-11-30). The visual
 * QA reads `[data-slot=filter-chips-label]` visible as "this field is labeled".
 *
 * `labelPlacement="above"` shows that same label on EVERY surface and at every width. For a screen
 * that stacks two or more groups on the page (kailos Pendências > Preparação: "Onde está" and
 * "Serviço"): as chips they were two unnamed grids, both starting with "Todos" (revisão
 * independente 2026-12-01; the count beside "Todos" is `allCount`, only when it differs from the
 * list total by construction). One group alone on the page keeps `auto`.
 */
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";

/** Sentinel of the "all" choice inside Radix (which has no `undefined` value). */
const ALL_VALUE = "__all__";
/** Above this many choices ("all" included) the chips never show: the Select is the only form. */
export const MAX_CHIP_OPTIONS = 12;
const CHIPS_PER_COLUMN = 2;
const countFormatter = new Intl.NumberFormat("pt-BR");

/**
 * Narrowest container at which N columns of `minmax(11rem, 1fr)` chips fit, so `2 × N` choices
 * stay within 2 rows. Static map (Tailwind only sees literal class names), keyed by column count:
 * 3 cols = 33.75rem → `@xl` (36rem), 4 = 45.1rem → `@3xl` (48rem), 5 = 56.5rem → `@5xl` (64rem),
 * 6 = 67.9rem → `@6xl` (72rem). 11rem and not 9rem: at 9rem "Parou de responder 1.024" lost half
 * of its label to the ellipsis (QA visual 2026-11-30).
 */
const FORM_SWITCH_BY_COLUMNS: Record<number, { chips: string; select: string }> = {
  3: { chips: "hidden @xl/chips:grid", select: "@xl/chips:hidden" },
  4: { chips: "hidden @3xl/chips:grid", select: "@3xl/chips:hidden" },
  5: { chips: "hidden @5xl/chips:grid", select: "@5xl/chips:hidden" },
  6: { chips: "hidden @6xl/chips:grid", select: "@6xl/chips:hidden" },
};
const MIN_COLUMNS = 3;

/** `auto`: label above only on a stacked filters surface. `above`: label above everywhere. */
export type FilterChipsLabelPlacement = "auto" | "above";

const LABEL_PLACEMENT_CLASS: Record<FilterChipsLabelPlacement, { root: string; label: string }> = {
  auto: {
    root: "in-data-[toolbar-surface=stacked]:flex in-data-[toolbar-surface=stacked]:flex-col in-data-[toolbar-surface=stacked]:gap-1.5",
    label: "hidden in-data-[toolbar-surface=stacked]:block",
  },
  above: { root: "flex flex-col gap-1.5", label: "block" },
};

export interface FilterChipOption<TValue extends string = string> {
  value: TValue;
  label: string;
  /** Omitted while the totals load: the number disappears instead of showing a false 0. */
  count?: number;
}

export interface FilterChipsProps<TValue extends string = string> {
  /** Name of the filter ("Motivo"): accessible name of both forms and prefix of the Select. */
  label: string;
  /** `undefined` = the "all" choice. */
  value: TValue | undefined;
  onValueChange: (next: TValue | undefined) => void;
  options: readonly FilterChipOption<TValue>[];
  allLabel?: string;
  /**
   * Count of the "Todos" chip. Pass it ONLY when it differs from the list's `ListSummary` total
   * by construction (the chip counts ignore a filter the list applies). When both are the same
   * number, omit it: the total is already at the top of the list (fleet cleanup, 2026-12-01).
   */
  allCount?: number;
  labelPlacement?: FilterChipsLabelPlacement;
  className?: string;
}

interface Choice {
  value: string;
  label: string;
  count?: number;
}

function ChoiceCount({ count, bracketed }: { count: number | undefined; bracketed?: boolean }) {
  if (count === undefined) return null;
  const text = countFormatter.format(count);
  return (
    <span className="text-muted-foreground shrink-0 tabular-nums">
      {bracketed ? `(${text})` : text}
    </span>
  );
}

export function FilterChips<TValue extends string = string>({
  label,
  value,
  onValueChange,
  options,
  allLabel = "Todos",
  allCount,
  labelPlacement = "auto",
  className,
}: FilterChipsProps<TValue>) {
  const placementClass = LABEL_PLACEMENT_CLASS[labelPlacement];
  const choices: Choice[] = [{ value: ALL_VALUE, label: allLabel, count: allCount }, ...options];
  const columns = Math.max(MIN_COLUMNS, Math.ceil(choices.length / CHIPS_PER_COLUMN));
  const formSwitch =
    choices.length <= MAX_CHIP_OPTIONS ? FORM_SWITCH_BY_COLUMNS[columns] : undefined;
  // Radix sends "" when the pressed chip is clicked again: that clears the filter, like "all".
  const commit = (next: string) =>
    onValueChange(next === ALL_VALUE || next === "" ? undefined : (next as TValue));

  return (
    <div
      data-slot="filter-chips"
      className={cn("@container/chips w-full min-w-0", placementClass.root, className)}
    >
      {/* Both forms already carry `aria-label`; this is the sighted copy, so it stays out of the
          accessibility tree. Same type as `FieldTitle` (the `ToolbarFilter` title). */}
      <span
        data-slot="filter-chips-label"
        aria-hidden="true"
        className={cn("w-fit text-xs/relaxed font-medium", placementClass.label)}
      >
        {label}
      </span>
      {formSwitch && (
        <ToggleGroup
          type="single"
          variant="outline"
          aria-label={label}
          value={value ?? ALL_VALUE}
          onValueChange={commit}
          className={cn(
            "w-full grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] gap-1.5",
            formSwitch.chips
          )}
        >
          {choices.map((choice) => (
            <ToggleGroupItem
              key={choice.value}
              value={choice.value}
              title={choice.label}
              className="data-[state=on]:border-ring data-[state=on]:bg-secondary data-[state=on]:text-secondary-foreground h-9 w-full min-w-0 justify-between gap-2 px-3 text-sm"
            >
              <span className="truncate">{choice.label}</span>
              <ChoiceCount count={choice.count} />
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      )}
      <Select value={value ?? ALL_VALUE} onValueChange={commit}>
        <SelectTrigger aria-label={label} className={cn("w-full", formSwitch?.select)}>
          <span className="flex min-w-0 items-center gap-1.5">
            {/* With the label above, the prefix would print the name twice. */}
            {labelPlacement === "auto" && (
              <span className="text-muted-foreground shrink-0 in-data-[toolbar-surface=stacked]:hidden">
                {label}:
              </span>
            )}
            <SelectValue />
          </span>
        </SelectTrigger>
        <SelectContent>
          {choices.map((choice) => (
            <SelectItem key={choice.value} value={choice.value}>
              {choice.label} <ChoiceCount count={choice.count} bracketed />
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
