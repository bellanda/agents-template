/**
 * Phone bottom navigation: generic widget, byte-identical across the fleet (shared-widgets).
 * CSS-only responsiveness (`md:hidden`, never `useIsMobile`). While it renders it carries
 * `data-mobile-bottom-nav`, which `index.css` turns into `--bottom-nav-h` so the page, the
 * update banner, the batch bar and the toaster sit above it without any JS measuring.
 */
import { cn } from "@/lib/utils";
import { useRouter } from "@tanstack/react-router";
import { useEffect, useState, type ComponentType, type MouseEvent } from "react";

/** Above this the badge shows "99+" (a 3-digit number does not fit the corner). */
const MAX_BADGE = 99;
/** Text-entry inputs that open the soft keyboard; checkboxes, radios and buttons do not. */
const NON_TEXT_INPUT_TYPES = new Set([
  "button",
  "checkbox",
  "radio",
  "range",
  "color",
  "file",
  "image",
  "reset",
  "submit",
]);

export interface MobileBottomNavItem {
  id: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  /** Same-origin url; navigates through the router history. */
  href?: string;
  onSelect?: () => void;
  badge?: number | null;
  isActive: boolean;
}

interface MobileBottomNavProps {
  items: readonly MobileBottomNavItem[];
  /** The caller hides the bar on screens that own the bottom edge (an open chat conversation). */
  hidden?: boolean;
}

function isTextEntry(element: EventTarget | null): boolean {
  if (!(element instanceof HTMLElement)) return false;
  if (element.isContentEditable || element instanceof HTMLTextAreaElement) return true;
  return element instanceof HTMLInputElement && !NON_TEXT_INPUT_TYPES.has(element.type);
}

/**
 * True while a text field has focus on a touch device: the soft keyboard is (about to be) open.
 * Exported for the other bar that owns the bottom edge (`SelectionBar`), so both hide together.
 */
export function useSoftKeyboardOpen(): boolean {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const isCoarse = () => window.matchMedia("(pointer: coarse)").matches;
    const onFocusIn = (event: FocusEvent) => setOpen(isCoarse() && isTextEntry(event.target));
    const onFocusOut = () => setOpen(false);
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);
    return () => {
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
    };
  }, []);
  return open;
}

function BottomNavEntry({ item }: { item: MobileBottomNavItem }) {
  const router = useRouter();
  const Icon = item.icon;
  const badge = item.badge ?? 0;
  const className = cn(
    "relative flex h-14 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 px-1 text-[0.6875rem] leading-none font-medium transition-colors",
    item.isActive ? "text-primary" : "text-muted-foreground active:text-foreground"
  );
  const content = (
    <>
      <span className="relative">
        <Icon className="size-5" />
        {badge > 0 && (
          <span
            aria-label={`${badge} pendências`}
            className="bg-primary text-primary-foreground absolute -top-1.5 left-full ml-[-0.375rem] flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[0.625rem] leading-none font-semibold"
          >
            {badge > MAX_BADGE ? `${MAX_BADGE}+` : badge}
          </span>
        )}
      </span>
      <span className="max-w-full truncate">{item.label}</span>
    </>
  );
  if (!item.href) {
    return (
      <button type="button" onClick={item.onSelect} className={className}>
        {content}
      </button>
    );
  }
  const href = item.href;
  const open = (event: MouseEvent<HTMLAnchorElement>) => {
    // Let the browser handle "open in new tab" gestures; plain taps go through the router.
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
    event.preventDefault();
    router.history.push(href);
  };
  return (
    <a
      href={href}
      onClick={open}
      aria-current={item.isActive ? "page" : undefined}
      className={className}
    >
      {content}
    </a>
  );
}

export function MobileBottomNav({ items, hidden = false }: MobileBottomNavProps) {
  const keyboardOpen = useSoftKeyboardOpen();
  if (hidden || keyboardOpen) return null;
  return (
    <nav
      aria-label="Atalhos"
      data-mobile-bottom-nav
      className="bg-background fixed inset-x-0 bottom-0 z-40 flex border-t pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      {items.map((item) => (
        <BottomNavEntry key={item.id} item={item} />
      ))}
    </nav>
  );
}
