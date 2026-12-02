/**
 * Ctrl+K / ⌘K command palette: generic widget, byte-identical across the fleet (shared-widgets).
 * The app plugs its sources in through ONE stable hook (`useGroups`), so the hook count never
 * varies between renders; everything Kailos-specific lives in `lib/navigation/palette-sources.ts`.
 * The provider owns the global shortcut so a header button and the keyboard open the same dialog.
 * Self-contained on purpose (own debounce, explicit dialog geometry): the fleet's `command.tsx`
 * copies differ in defaults (nexarena shows the close button) and not every app has a debounce hook.
 */
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { useRouter } from "@tanstack/react-router";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ComponentType,
  type ReactNode,
} from "react";
import { LuSearch } from "react-icons/lu";

/** "Ctrl K" on PC/Linux, "⌘ K" on Apple keyboards. */
const IS_APPLE = typeof navigator !== "undefined" && /Mac|iPhone|iPad/i.test(navigator.platform);
const SHORTCUT_HINT = IS_APPLE ? "⌘ K" : "Ctrl K";

/** Pause after the last key before the sources re-query (one request per word, not per key). */
const PALETTE_DEBOUNCE_MS = 250;

function usePaletteDebounce(value: string): string {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), PALETTE_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [value]);
  return debounced;
}

export interface PaletteItem {
  id: string;
  label: string;
  description?: string;
  icon?: ComponentType<{ className?: string }>;
  /** Same-origin url (`path?query`); navigates through the router history. */
  href?: string;
  onSelect?: () => void;
}

export interface PaletteGroup {
  id: string;
  heading: string;
  items: PaletteItem[];
  isLoading?: boolean;
}

interface CommandPaletteContextValue {
  open: boolean;
  setOpen: (open: boolean) => void;
  toggle: () => void;
}

const CommandPaletteContext = createContext<CommandPaletteContextValue | null>(null);

export function useCommandPalette(): CommandPaletteContextValue {
  const context = useContext(CommandPaletteContext);
  if (!context) throw new Error("useCommandPalette must be used inside <CommandPaletteProvider>");
  return context;
}

function isPaletteShortcut(event: KeyboardEvent): boolean {
  return (
    (event.ctrlKey || event.metaKey) &&
    !event.altKey &&
    !event.shiftKey &&
    event.key.toLowerCase() === "k"
  );
}

export function CommandPaletteProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const toggle = useCallback(() => setOpen((current) => !current), []);

  // Works while focus is inside an input too: Ctrl+K is the browser's "focus search bar" key, so
  // the default must be prevented or the page loses the shortcut to the address bar.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!isPaletteShortcut(event)) return;
      event.preventDefault();
      toggle();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [toggle]);

  const value = useMemo(() => ({ open, setOpen, toggle }), [open, toggle]);
  return <CommandPaletteContext value={value}>{children}</CommandPaletteContext>;
}

interface CommandPaletteProps {
  /** ONE stable hook: the widget calls it on every render of the open palette. */
  useGroups: (debouncedQuery: string, open: boolean) => PaletteGroup[];
  placeholder?: string;
}

function PaletteBody({ useGroups, placeholder }: CommandPaletteProps) {
  const { setOpen } = useCommandPalette();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const debouncedQuery = usePaletteDebounce(query);
  const groups = useGroups(debouncedQuery.trim(), true);
  const populated = groups.filter((group) => group.items.length > 0 || group.isLoading);
  const isLoading = groups.some((group) => group.isLoading);
  const hasItems = groups.some((group) => group.items.length > 0);

  const select = (item: PaletteItem) => {
    setOpen(false);
    if (item.onSelect) item.onSelect();
    else if (item.href) router.history.push(item.href);
  };

  return (
    <Command shouldFilter={false}>
      <CommandInput value={query} onValueChange={setQuery} placeholder={placeholder} />
      <CommandList className="max-h-[min(20rem,45svh)]">
        {!isLoading && !hasItems && <CommandEmpty>Nada encontrado.</CommandEmpty>}
        {populated.map((group) => (
          <CommandGroup key={group.id} heading={group.heading}>
            {group.items.map((item) => (
              <CommandItem
                key={item.id}
                value={`${group.id}:${item.id}`}
                onSelect={() => select(item)}
                className="min-h-10 py-2 md:min-h-8"
              >
                {item.icon && <item.icon className="text-muted-foreground size-4" />}
                <span className="min-w-0 flex-1 truncate text-sm">{item.label}</span>
                {item.description && (
                  <span className="text-muted-foreground max-w-[45%] shrink-0 truncate text-xs">
                    {item.description}
                  </span>
                )}
              </CommandItem>
            ))}
            {group.isLoading && (
              <div className="text-muted-foreground px-2.5 py-2 text-xs" role="status">
                Buscando…
              </div>
            )}
          </CommandGroup>
        ))}
      </CommandList>
    </Command>
  );
}

/** Mount once in the authenticated shell, inside `CommandPaletteProvider`. */
export function CommandPalette({
  useGroups,
  placeholder = "Buscar páginas, veículos, contatos…",
}: CommandPaletteProps) {
  const { open, setOpen } = useCommandPalette();
  return (
    <CommandDialog
      open={open}
      onOpenChange={setOpen}
      title="Buscar"
      // Screen-reader text of a SHARED widget: no app-specific nouns (it said "veículo" in
      // nexarena and akmeo until 2026-12-02).
      description="Ir para uma tela ou buscar um registro"
      showCloseButton={false}
      className="top-[8svh] translate-y-0 sm:max-w-xl"
    >
      {/* Mounted only while open (Radix unmounts the content): query and sources reset for free. */}
      <PaletteBody useGroups={useGroups} placeholder={placeholder} />
    </CommandDialog>
  );
}

/**
 * Header entry of the palette. Wide screens get the "Buscar…" field-like button with the shortcut
 * hint; phones AND tablets get a single icon button (`size-9`) so the header's right group never
 * wraps. The cut is `lg`, not `sm`: the right group is `shrink-0`, and at 820 px with the large
 * font the `w-44` field pushed the document sideways (fleet audit 2026-11-30, qa:visual
 * `document-overflow` on nexarena/akmeo/kailos `font-xl` routes).
 */
export function CommandPaletteTrigger() {
  const { setOpen } = useCommandPalette();
  return (
    <>
      <Button
        variant="outline"
        size="sm"
        className="text-muted-foreground w-44 justify-start gap-2 max-lg:hidden"
        onClick={() => setOpen(true)}
        aria-label="Buscar"
      >
        <LuSearch className="size-4" />
        <span className="flex-1 text-left">Buscar…</span>
        <kbd className="bg-muted rounded px-1.5 py-0.5 font-mono text-[0.625rem]">
          {SHORTCUT_HINT}
        </kbd>
      </Button>
      <Button
        variant="ghost"
        size="icon"
        className="size-9 lg:hidden"
        onClick={() => setOpen(true)}
        aria-label="Buscar"
      >
        <LuSearch className="size-5" />
      </Button>
    </>
  );
}
