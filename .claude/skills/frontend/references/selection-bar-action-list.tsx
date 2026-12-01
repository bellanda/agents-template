/**
 * "Mais (N)" of the `SelectionBar`: its buttons and its list (shared widget; split from
 * `selection-bar.tsx` to keep both files small). The list is COMPLETE, the actions with a button
 * included: icon + label + the one-line `description`, which for a disabled action is the reason.
 * The bar closes this dialog BEFORE running the chosen action (no dialog over dialog).
 */
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { SelectionBarAction } from "@/components/ui/selection-bar";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { LuEllipsis } from "react-icons/lu";

interface MoreActionsButtonsProps {
  /** Actions without a button below `@5xl` of the bar / from it. */
  narrowHidden: number;
  wideHidden: number;
  onOpen: () => void;
}

/**
 * "Mais (N)": N = actions without a button at this width; two renderings because N differs by
 * width and CSS picks one. The first is icon-only on the stacked bar and gains text in the pill.
 */
export function MoreActionsButtons({ narrowHidden, wideHidden, onOpen }: MoreActionsButtonsProps) {
  return (
    <>
      {narrowHidden > 0 && (
        <Button
          variant="outline"
          onClick={onOpen}
          className="w-9 shrink-0 px-0 @3xl/selection-bar:w-auto @3xl/selection-bar:px-3 @5xl/selection-bar:hidden"
        >
          <LuEllipsis className="size-4 @3xl/selection-bar:hidden" />
          <span className="sr-only @3xl/selection-bar:not-sr-only">Mais ({narrowHidden})</span>
        </Button>
      )}
      {wideHidden > 0 && (
        <Button
          variant="ghost"
          onClick={onOpen}
          className="hidden shrink-0 @5xl/selection-bar:inline-flex"
        >
          Mais ({wideHidden})
        </Button>
      )}
    </>
  );
}

interface ActionListItemProps {
  action: SelectionBarAction;
  onRun: () => void;
}

function ActionListItem({ action, onRun }: ActionListItemProps) {
  const Icon = action.icon;
  return (
    <li>
      <button
        type="button"
        disabled={action.disabled}
        onClick={onRun}
        className={cn(
          "hover:bg-muted focus-visible:ring-ring/30 flex min-h-11 w-full items-start gap-3 rounded-md p-3 text-left outline-none focus-visible:ring-2 disabled:pointer-events-none",
          // The label fades, the reason stays readable.
          action.disabled && "[&_[data-action-label]]:opacity-50",
          action.destructive && "text-destructive"
        )}
      >
        <span data-action-label className="mt-0.5">
          <Icon className="size-4 shrink-0" />
        </span>
        <span className="flex min-w-0 flex-col gap-0.5">
          <span data-action-label className="text-sm font-medium">
            {action.label}
          </span>
          {action.description && (
            <span className="text-muted-foreground text-xs">{action.description}</span>
          )}
        </span>
      </button>
    </li>
  );
}

export interface SelectionActionListDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  actions: readonly SelectionBarAction[];
  onRun: (action: SelectionBarAction) => void;
}

export function SelectionActionListDialog(props: SelectionActionListDialogProps) {
  const { open, onOpenChange, title, actions, onRun } = props;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>Escolha o que fazer com os itens marcados.</DialogDescription>
        </DialogHeader>
        <ul className="flex flex-col gap-1">
          {actions.map((action) => (
            <ActionListItem key={action.id} action={action} onRun={() => onRun(action)} />
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
