/**
 * Dense value grid (day × hour heatmap and the like): rows × columns of cells coloured by value.
 *
 * Fluid by construction: the grid is `auto` (row label) + N columns of `minmax(0, 1fr)` and every
 * cell is `aspect-square`, so the whole matrix always fits the card it is in, at any width.
 *
 * Why (user report 2026-11-30, kailos dashboards on a 390px phone): fixed `h-6 w-6` cells × 24
 * columns (~750px) inside a ~530px card, wrapped in `flex justify-center overflow-x-auto`, clipped
 * the left side (Dom/Seg) where no scroll reaches. FORBIDDEN here and in copies: fixed-px cells,
 * horizontal scroll, centering content that can overflow.
 *
 * The readout line under the grid replaces a per-cell tooltip: Radix Tooltip does not open on
 * touch, and 168 tooltip instances per chart is render weight for nothing. It shows the peak by
 * default and the pointed/tapped cell otherwise; each cell also carries `title` + `aria-label`.
 *
 * The readout is NOT a live region: with `aria-live` it was rewritten on every mouseover and a
 * screen reader chattered while the pointer crossed the grid (revisão independente 2026-12-01).
 * Assistive tech reads each cell by its own accessible name.
 */
import { cn } from "@/lib/utils";
import { useState, type CSSProperties, type MouseEvent } from "react";

/** Semantic colour of the scale; the intensity is the token mixed with transparent. */
export type HeatmapTone = "primary" | "chart-1" | "chart-2" | "chart-3" | "chart-4" | "chart-5";

const TONE_CLASS: Record<HeatmapTone, string> = {
  primary: "[--heatmap-tone:var(--primary)]",
  "chart-1": "[--heatmap-tone:var(--chart-1)]",
  "chart-2": "[--heatmap-tone:var(--chart-2)]",
  "chart-3": "[--heatmap-tone:var(--chart-3)]",
  "chart-4": "[--heatmap-tone:var(--chart-4)]",
  "chart-5": "[--heatmap-tone:var(--chart-5)]",
};

/** Faintest tint of a non-zero cell: below this it reads as empty. */
const MIN_LEVEL_PERCENT = 14;
const FULL_LEVEL_PERCENT = 100;
/** Narrow grids label one column in every N ("00h", "03h", …); wide ones label all. */
const DEFAULT_COLUMN_LABEL_STEP = 3;

export interface HeatmapGridProps {
  /** Accessible name of the whole grid ("Leads por dia × hora"). */
  label: string;
  /** `values[row][column]`; missing entries count as 0. */
  values: readonly (readonly number[])[];
  rowLabels: readonly string[];
  columnLabels: readonly string[];
  /** Text of one value in the readout and in the cell label ("12 leads"). */
  formatValue: (value: number) => string;
  tone?: HeatmapTone;
  columnLabelStep?: number;
  className?: string;
}

interface CellPosition {
  row: number;
  column: number;
}

function levelPercent(value: number, max: number): number {
  if (value <= 0 || max <= 0) return 0;
  return Math.round(Math.max(MIN_LEVEL_PERCENT, (value / max) * FULL_LEVEL_PERCENT));
}

interface PeakCell extends CellPosition {
  value: number;
}

function findPeak(values: HeatmapGridProps["values"]): PeakCell | null {
  const cells: PeakCell[] = values.flatMap((row, rowIndex) =>
    row.map((value, column) => ({ row: rowIndex, column, value }))
  );
  return cells.reduce<PeakCell | null>(
    (peak, cell) => (cell.value > (peak?.value ?? 0) ? cell : peak),
    null
  );
}

function cellFromEvent(event: MouseEvent<HTMLElement>): CellPosition | null {
  const cell = (event.target as HTMLElement).closest<HTMLElement>("[data-heatmap-cell]");
  if (!cell) return null;
  return { row: Number(cell.dataset.row), column: Number(cell.dataset.column) };
}

export function HeatmapGrid({
  label,
  values,
  rowLabels,
  columnLabels,
  formatValue,
  tone = "primary",
  columnLabelStep = DEFAULT_COLUMN_LABEL_STEP,
  className,
}: HeatmapGridProps) {
  const [pointed, setPointed] = useState<CellPosition | null>(null);
  const peak = findPeak(values);
  const valueAt = ({ row, column }: CellPosition) => values[row]?.[column] ?? 0;
  const describe = (cell: CellPosition) =>
    `${rowLabels[cell.row]} ${columnLabels[cell.column]}: ${formatValue(valueAt(cell))}`;
  const readout = pointed
    ? describe(pointed)
    : peak
      ? `Pico: ${describe(peak)}`
      : "Sem dados no período";
  // One handler on the grid (event delegation) instead of one per cell.
  const point = (event: MouseEvent<HTMLElement>) => {
    const cell = cellFromEvent(event);
    if (cell) setPointed(cell);
  };

  return (
    <div
      data-slot="heatmap-grid"
      className={cn("@container w-full min-w-0", TONE_CLASS[tone], className)}
    >
      <div
        role="group"
        aria-label={label}
        className="grid w-full items-center gap-0.5 @2xl:gap-1"
        // The column count is data, not a class: `auto` row label + N fluid columns.
        style={{ gridTemplateColumns: `auto repeat(${columnLabels.length}, minmax(0, 1fr))` }}
        onMouseOver={point}
        onClick={point}
        onMouseLeave={() => setPointed(null)}
      >
        <span aria-hidden />
        {columnLabels.map((columnLabel, column) => (
          // The span always holds its grid cell (hiding IT would shift every cell after it); only
          // the text of the in-between columns waits for a wide container. The text is wider than
          // a narrow cell on purpose: centred, it overflows over the unlabelled neighbours.
          <span
            // By index: labels may repeat (two weeks of "Seg"), and a repeated key drops cells.
            key={column}
            aria-hidden
            className="text-muted-foreground flex h-4 min-w-0 justify-center text-[0.625rem] leading-4 whitespace-nowrap"
          >
            <span className={cn(column % columnLabelStep !== 0 && "hidden @4xl:inline")}>
              {columnLabel}
            </span>
          </span>
        ))}
        {rowLabels.map((rowLabel, row) => (
          <HeatmapRow
            key={row}
            rowLabel={rowLabel}
            row={row}
            columnCount={columnLabels.length}
            max={peak?.value ?? 0}
            valueAt={valueAt}
            describe={describe}
          />
        ))}
      </div>
      <p className="text-muted-foreground mt-2 truncate text-xs tabular-nums">{readout}</p>
    </div>
  );
}

interface HeatmapRowProps {
  rowLabel: string;
  row: number;
  columnCount: number;
  max: number;
  valueAt: (cell: CellPosition) => number;
  describe: (cell: CellPosition) => string;
}

function HeatmapRow({ rowLabel, row, columnCount, max, valueAt, describe }: HeatmapRowProps) {
  return (
    <>
      {/* `leading-none`: a taller label would set the row height and pull the cells apart. */}
      <span
        aria-hidden
        className="text-muted-foreground pr-1 text-right text-[0.625rem] leading-none @2xl:text-xs @2xl:leading-none"
      >
        {rowLabel}
      </span>
      {Array.from({ length: columnCount }, (_, column) => {
        const cell = { row, column };
        const level = levelPercent(valueAt(cell), max);
        const text = describe(cell);
        return (
          <span
            key={column}
            role="img"
            aria-label={text}
            title={text}
            data-heatmap-cell
            data-row={row}
            data-column={column}
            data-level={level}
            style={{ "--heatmap-level": `${level}%` } as CSSProperties}
            className={cn(
              "border-border/40 aspect-square min-w-0 rounded-[2px] border @2xl:rounded-sm",
              level > 0
                ? "bg-[color-mix(in_oklab,var(--heatmap-tone)_var(--heatmap-level),transparent)]"
                : "bg-muted/30"
            )}
          />
        );
      })}
    </>
  );
}
