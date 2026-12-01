import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/ui/form-dialog";
import { Input } from "@/components/ui/input";
import { parseLocalDateKey } from "@/lib/utils/dates";
import { useId, useState, type ReactNode } from "react";

const MS_PER_DAY = 86_400_000;
/**
 * A period filter under one of these is already on an overlay: the filters FormDialog of a
 * collapsed toolbar, the "Mais filtros" popover (Radix popover content is `role=dialog`), or a
 * list that lives inside a dialog. Same test as `RecentDayDialog`.
 */
const HOST_OVERLAY_SELECTOR = "[role=dialog]";

export interface CustomRangeDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Local day key (`YYYY-MM-DD`): the last selectable day. */
  today: string;
  /**
   * The applied range, or the app's default one. The page dialog starts from it on every opening;
   * the inline fields only show it while `isApplied` (empty otherwise).
   */
  defaultStart: string;
  defaultEnd: string;
  /** A custom range (not a "Dia recente") is the current filter: the inline fields stay visible. */
  isApplied: boolean;
  /** Longest allowed distance between the two days (365 = up to one year apart). */
  maxGapDays: number;
  onApply: (start: string, end: string) => void;
}

function gapInDays(start: string, end: string): number {
  // Local keys through `parseLocalDateKey`: `new Date("YYYY-MM-DD")` is UTC midnight.
  const ms = parseLocalDateKey(end).getTime() - parseLocalDateKey(start).getTime();
  return Math.round(ms / MS_PER_DAY);
}

/** Why a De/Até pair cannot be applied; `null` = valid. A cleared date input is `""`. */
type RangeProblem = "incomplete" | "inverted" | "too_long" | null;

function findRangeProblem(start: string, end: string, maxGapDays: number): RangeProblem {
  if (!start || !end) return "incomplete";
  const gap = gapInDays(start, end);
  if (Number.isNaN(gap)) return "incomplete";
  if (gap < 0) return "inverted";
  return gap > maxGapDays ? "too_long" : null;
}

function RangeProblemMessage({
  problem,
  maxGapDays,
}: {
  problem: RangeProblem;
  maxGapDays: number;
}) {
  if (problem === null) return null;
  if (problem === "incomplete") {
    return <p className="text-muted-foreground text-xs">Preencha as duas datas.</p>;
  }
  return (
    <p role="alert" className="text-destructive text-xs">
      {problem === "too_long" ? `Máximo ${maxGapDays} dias.` : "Data inicial posterior à final."}
    </p>
  );
}

/** Draft pair of the two date fields, reset (during render, no effect) when `resetKey` changes. */
function useRangeDraft(initialStart: string, initialEnd: string, resetKey: string) {
  const [draftStart, setDraftStart] = useState(initialStart);
  const [draftEnd, setDraftEnd] = useState(initialEnd);
  const [seenResetKey, setSeenResetKey] = useState(resetKey);
  if (seenResetKey !== resetKey) {
    setSeenResetKey(resetKey);
    setDraftStart(initialStart);
    setDraftEnd(initialEnd);
  }
  return { draftStart, draftEnd, setDraftStart, setDraftEnd };
}

interface RangeFieldsProps {
  start: string;
  end: string;
  today: string;
  onStartChange: (start: string) => void;
  onEndChange: (end: string) => void;
  /** The validation message, right under the pair. */
  children: ReactNode;
}

function RangeFields({
  start,
  end,
  today,
  onStartChange,
  onEndChange,
  children,
}: RangeFieldsProps) {
  const startId = useId();
  const endId = useId();
  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <div className="flex min-w-0 flex-col gap-1.5">
          <label htmlFor={startId} className="text-sm leading-snug font-medium">
            De
          </label>
          <Input
            id={startId}
            type="date"
            value={start}
            max={end || today}
            onChange={(event) => onStartChange(event.target.value)}
          />
        </div>
        <div className="flex min-w-0 flex-col gap-1.5">
          <label htmlFor={endId} className="text-sm leading-snug font-medium">
            Até
          </label>
          <Input
            id={endId}
            type="date"
            value={end}
            min={start || undefined}
            max={today}
            onChange={(event) => onEndChange(event.target.value)}
          />
        </div>
      </div>
      {children}
    </>
  );
}

type CustomRangeFormProps = Omit<CustomRangeDialogProps, "open" | "onOpenChange">;

/**
 * The pair inside a filters surface. Filters there are LIVE (the surface's "Aplicar" only closes
 * it), so the pair commits by itself as soon as it is valid: with a second "Aplicar período"
 * button, dates typed and then confirmed on the dialog footer were silently lost (revisão
 * independente 2026-12-01). The fields start EMPTY until a custom range is the filter: a prefilled
 * pair would look applied without being so.
 */
function InlineCustomRange({
  today,
  defaultStart,
  defaultEnd,
  isApplied,
  maxGapDays,
  onApply,
}: CustomRangeFormProps) {
  const appliedStart = isApplied ? defaultStart : "";
  const appliedEnd = isApplied ? defaultEnd : "";
  // Our own commit comes back as the applied range, equal to the draft: the reset changes nothing.
  const draft = useRangeDraft(appliedStart, appliedEnd, `${appliedStart}|${appliedEnd}`);
  const commitWhenValid = (start: string, end: string) => {
    if (findRangeProblem(start, end, maxGapDays) === null) onApply(start, end);
  };
  return (
    <div data-slot="custom-range-inline" className="flex w-full flex-col gap-3">
      <RangeFields
        start={draft.draftStart}
        end={draft.draftEnd}
        today={today}
        onStartChange={(start) => {
          draft.setDraftStart(start);
          commitWhenValid(start, draft.draftEnd);
        }}
        onEndChange={(end) => {
          draft.setDraftEnd(end);
          commitWhenValid(draft.draftStart, end);
        }}
      >
        <RangeProblemMessage
          problem={findRangeProblem(draft.draftStart, draft.draftEnd, maxGapDays)}
          maxGapDays={maxGapDays}
        />
      </RangeFields>
    </div>
  );
}

/** The pair on the page: its own small dialog, applied by the dialog's button. */
function CustomRangeFormDialog({
  open,
  onOpenChange,
  today,
  defaultStart,
  defaultEnd,
  maxGapDays,
  onApply,
}: CustomRangeDialogProps) {
  // Reset on every opening and whenever the period changed elsewhere.
  const draft = useRangeDraft(defaultStart, defaultEnd, `${defaultStart}|${defaultEnd}|${open}`);
  const problem = findRangeProblem(draft.draftStart, draft.draftEnd, maxGapDays);
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Período personalizado"
      size="sm"
      footer={
        <Button
          onClick={() => onApply(draft.draftStart, draft.draftEnd)}
          disabled={problem !== null}
        >
          Aplicar
        </Button>
      }
    >
      <div className="flex flex-col gap-3">
        <RangeFields
          start={draft.draftStart}
          end={draft.draftEnd}
          today={today}
          onStartChange={draft.setDraftStart}
          onEndChange={draft.setDraftEnd}
        >
          <RangeProblemMessage problem={problem} maxGapDays={maxGapDays} />
        </RangeFields>
      </div>
    </FormDialog>
  );
}

/**
 * "Personalizado…" of the fleet date filter: a De/Até pair applied as one custom period.
 *
 * Two forms, same props and same value contract (`onApply(start, end)`), like `RecentDayDialog`:
 *  - on the page: a small FormDialog, applied by its button;
 *  - when the period filter is itself inside an overlay: the two date fields inline, right under
 *    the period Select, never a dialog on top of the filters dialog (round of 2026-11-30, after
 *    the same fix for "Dia recente"). No button there: see `InlineCustomRange`.
 * Inline, the fields show while `open` (the row was just picked) or `isApplied`. The caller derives
 * `open` from the row picked last in the period Select, so another preset hides them.
 */
export function CustomRangeDialog(props: CustomRangeDialogProps) {
  const [isInsideOverlay, setIsInsideOverlay] = useState(false);
  const anchor = (
    <span
      hidden
      data-slot="custom-range-anchor"
      ref={(node) => {
        if (node) setIsInsideOverlay(Boolean(node.closest(HOST_OVERLAY_SELECTOR)));
      }}
    />
  );
  if (!isInsideOverlay) {
    return (
      <>
        {anchor}
        <CustomRangeFormDialog {...props} />
      </>
    );
  }
  return (
    <>
      {anchor}
      {props.open || props.isApplied ? <InlineCustomRange {...props} /> : null}
    </>
  );
}
