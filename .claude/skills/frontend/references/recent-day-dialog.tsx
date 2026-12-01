import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { parseLocalDateKey } from "@/lib/utils/dates";
import {
  mondayFirstColumn,
  recentDayFullLabel,
  recentDayKeys,
  recentDayMonthLabel,
} from "@/lib/utils/recent-day";
import { useState } from "react";

const WEEKDAY_HEADERS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
/**
 * A period filter under one of these is already on an overlay: the filters FormDialog of a
 * collapsed toolbar, the "Mais filtros" popover (Radix popover content is `role=dialog`), or a
 * list that lives inside a dialog.
 */
const HOST_OVERLAY_SELECTOR = "[role=dialog]";
const TODAY_LABEL = "Hoje";

interface RecentDayDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  today: string;
  /** Day already applied by the filter; the calendar opens on today without one. */
  selectedDay?: string;
  onPick: (day: string) => void;
}

/**
 * One grid with the last 30 running days, so "sexta passada" is one click even across a month
 * change. No month navigation and no Apply button on purpose: older days are "Personalizado…".
 *
 * Two forms, same props and same value contract (`onPick(day)`):
 *  - on the page: the calendar dialog;
 *  - when the period filter is itself inside an overlay: an inline field "Dia" right under it (a
 *    Select of the same 30 days), never a dialog on top of the filters dialog (user report
 *    2026-11-30: "Dia recente" in the phone filters opened a 2nd dialog, in every app).
 * The form is read from the DOM once, when the anchor mounts (ref callback, before paint): it is
 * about WHERE the filter is mounted, not about the viewport, so it never flips afterwards.
 */
export function RecentDayDialog({
  open,
  onOpenChange,
  today,
  selectedDay,
  onPick,
}: RecentDayDialogProps) {
  const [isInsideOverlay, setIsInsideOverlay] = useState(false);
  const days = recentDayKeys(today);
  const activeDay = selectedDay ?? today;
  const anchor = (
    <span
      hidden
      data-slot="recent-day-anchor"
      ref={(node) => {
        if (node) setIsInsideOverlay(Boolean(node.closest(HOST_OVERLAY_SELECTOR)));
      }}
    />
  );

  if (isInsideOverlay) {
    // Visible while the choice is being made and for as long as a recent day is the filter.
    if (!open && !selectedDay) return anchor;
    return (
      <>
        {anchor}
        <div data-slot="recent-day-inline" className="flex w-full flex-col gap-1.5">
          <span className="text-sm leading-snug font-medium">Dia</span>
          <Select
            value={selectedDay ?? ""}
            onValueChange={onPick}
            open={open}
            onOpenChange={onOpenChange}
          >
            <SelectTrigger aria-label="Dia" className="w-full">
              <SelectValue placeholder="Escolha um dia dos últimos 30" />
            </SelectTrigger>
            <SelectContent>
              {/* Newest first: the day people look for is almost always one of the last few. */}
              {[...days].reverse().map((day) => (
                <SelectItem key={day} value={day}>
                  {day === today
                    ? `${TODAY_LABEL} · ${recentDayFullLabel(day)}`
                    : recentDayFullLabel(day)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </>
    );
  }

  return (
    <>
      {anchor}
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Dia recente</DialogTitle>
            <DialogDescription>Escolha um dia dos últimos 30.</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-7 gap-1">
            {WEEKDAY_HEADERS.map((weekday) => (
              <span key={weekday} className="text-muted-foreground text-center text-xs">
                {weekday}
              </span>
            ))}
            {days.map((day, index) => {
              const dayOfMonth = parseLocalDateKey(day).getDate();
              const isToday = day === today;
              const startsMonth = index === 0 || dayOfMonth === 1;
              return (
                <Button
                  key={day}
                  type="button"
                  variant={day === activeDay ? "default" : "ghost"}
                  aria-label={recentDayFullLabel(day)}
                  aria-pressed={day === activeDay}
                  autoFocus={day === activeDay}
                  className="h-11 min-w-0 flex-col gap-0 p-0 tabular-nums"
                  style={index === 0 ? { gridColumnStart: mondayFirstColumn(day) + 1 } : undefined}
                  onClick={() => onPick(day)}
                >
                  <span className="text-sm leading-none">{dayOfMonth}</span>
                  {isToday || startsMonth ? (
                    <span className="text-[0.625rem] leading-tight font-normal">
                      {isToday ? TODAY_LABEL : recentDayMonthLabel(day)}
                    </span>
                  ) : null}
                </Button>
              );
            })}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
