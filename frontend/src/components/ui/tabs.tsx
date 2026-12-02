import * as React from "react";
import { Tabs as TabsPrimitive } from "radix-ui";

import { cn } from "@/lib/utils";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

/* ════════════════════════════════════════════════════════════════════════════
   FLEET TABS. Shared widget: byte-identical in every app (shared-widgets.json).
   Edit the canonical in the central config (skills/frontend/references/tabs.tsx),
   never the propagated copy. Usage rules: responsive-tabs.md.

   ONE LOOK (user decision 2026-12-01: "fundo transparente, sempre ícones, só a
   seleção com destaque, um pouco maior, shimmer estilo IA pensando"):
     - the list is always transparent; there is no `variant`;
     - every trigger has an icon (`icon` is a REQUIRED prop, so TypeScript enforces it);
     - inactive = muted icon + label; active = translucent pill (`bg-primary/10`),
       semibold, in the brand ink;
     - the active LABEL shimmers. The animation is CSS only and lives in
       `styles/tabs-shimmer.css` (shared too), keyed on `data-slot="tabs-label"`.
       Without that file the tab still reads correctly, it just does not move.

   NEVER A 2ND ROW (user decision 2026-10-09). The list is `flex-nowrap` and picks
   its shape from the WIDTH OF THE `Tabs` ITSELF (named container `@container/tabs`),
   not from the viewport: on a notebook with the sidebar open the useful area is
   700–1100px even at a 1280 viewport. For `n` tabs (static map, Tailwind only
   compiles literals):
     1. full      width >= ~7.5rem*n
     2. compact   below that: smaller gap/padding, the icon stays
     3. icons     below ~6.25rem*n: inactive tabs show only the icon (label goes
                  `sr-only`, so the accessible name stays; `title` gives the hover
                  text), the ACTIVE one keeps its label; `badge` stays visible
     4. Select    below ~2.75rem*(n-1)+8rem: the list hides, the Select shows
   `mobile="strip"` and 2-tab lists stop at step 3 (never a Select).

   CANNOT OVERFLOW (2026-12-01, QA at 393px with the largest `data-font-size`: "Caixa de
   entrada | Preferências" pushed the page to 418px). The steps above are an ESTIMATE per tab
   count; they do not see label length. So under them sits a fallback that needs no estimate:
   the list is `max-w-full` and the triggers are shrinkable flex items. Inactive triggers carry
   a huge `flex-shrink` and give way first: their label truncates with an ellipsis down to a
   floor of `min-w-8` (the icon alone; icon and badge never shrink). The active trigger has
   `flex-shrink: 1`, so it only starts to truncate after every inactive one sits on the floor.
   The ellipsis needs the label to be a BLOCK container (`text-overflow` ignores the anonymous
   text of a flex/grid container), hence `block truncate` + a `block` `::after`.

   ROUTE SECTIONS (sibling routes of one resource) use `ui/section-nav.tsx`: same look, same
   steps, real `<a>` links inside a `<nav>`. It is built from the pieces exported at the bottom.

   The switch is CSS and BOTH shapes are always mounted. NEVER `useIsMobile()` here:
   it resolves in `useEffect`, so the first frame flashes the wrong shape and the
   tree swap remounts the active panel. NEVER `overflow-x-auto` on the strip.

   Selectors use `data-[state=active]` (the attribute Radix writes), not the
   `data-active:` shorthand: that one comes from `shadcn/tailwind.css`, which not
   every app imports.
   ════════════════════════════════════════════════════════════════════════════ */

/** From 3 tabs on the strip may not fit a phone. With 2 a Select only gets in the way. */
const MOBILE_SELECT_MIN_TABS = 3;
/** A single tab has nothing to degrade. */
const MIN_TIER_TABS = 2;
const MAX_TIER_TABS = 16;

type TabsTier = {
  /** Select trigger: hidden by default, shown below the Select threshold. */
  select: string;
  /** List: hidden below the Select threshold. */
  hide: string;
  /** List: compact below the full threshold, inactive tabs icon-only below the compact one. */
  shrink: string;
};

/**
 * Key = EXACT tab count (2..16; 17+ uses 16). 2 tabs never become a Select, so that entry only
 * shrinks; its thresholds are wider per tab because 2-tab labels run long ("Caixa de entrada"). Every line is a LITERAL on purpose: Tailwind only
 * compiles a class that appears whole in the source, and `@container` takes no `calc(var())`.
 * Widths per tab were measured in Playwright at `text-xs` (2026-10-09: compact ~5.5rem, full
 * ~6.6rem) and scaled for the 2026-12-01 type (`text-[0.875rem]`, `size-4` icon, `px-3`):
 * full ~7.5rem, compact ~6.25rem, icon-only ~2.75rem, active ~8rem. `!` because the trigger's own
 * `px-3`/`gap-1.5` sit in the same layer.
 */
/** `max-w-full min-w-0`: the list never grows past its container; the triggers shrink instead. */
const TABS_LIST_CLASS =
  "text-muted-foreground inline-flex min-h-9 w-fit max-w-full min-w-0 flex-nowrap items-center justify-start gap-1 bg-transparent";

const TABS_TIERS = {
  2: {
    select: "hidden",
    hide: "",
    shrink:
      "@max-[20rem]/tabs:gap-0.5 @max-[20rem]/tabs:[&_[data-slot=tabs-trigger]]:px-1.5! @max-[20rem]/tabs:[&_[data-slot=tabs-trigger]]:gap-1! @max-[15rem]/tabs:[&_[data-slot=tabs-trigger]:not([data-state=active])]:px-2! @max-[15rem]/tabs:[&_[data-slot=tabs-trigger]:not([data-state=active])_[data-slot=tabs-label]]:sr-only",
  },
  3: {
    select: "hidden @max-[14rem]/tabs:flex",
    hide: "@max-[14rem]/tabs:hidden",
    shrink:
      "@max-[23rem]/tabs:gap-0.5 @max-[23rem]/tabs:[&_[data-slot=tabs-trigger]]:px-1.5! @max-[23rem]/tabs:[&_[data-slot=tabs-trigger]]:gap-1! @max-[19rem]/tabs:[&_[data-slot=tabs-trigger]:not([data-state=active])]:px-2! @max-[19rem]/tabs:[&_[data-slot=tabs-trigger]:not([data-state=active])_[data-slot=tabs-label]]:sr-only",
  },
  4: {
    select: "hidden @max-[17rem]/tabs:flex",
    hide: "@max-[17rem]/tabs:hidden",
    shrink:
      "@max-[30rem]/tabs:gap-0.5 @max-[30rem]/tabs:[&_[data-slot=tabs-trigger]]:px-1.5! @max-[30rem]/tabs:[&_[data-slot=tabs-trigger]]:gap-1! @max-[25rem]/tabs:[&_[data-slot=tabs-trigger]:not([data-state=active])]:px-2! @max-[25rem]/tabs:[&_[data-slot=tabs-trigger]:not([data-state=active])_[data-slot=tabs-label]]:sr-only",
  },
  5: {
    select: "hidden @max-[19rem]/tabs:flex",
    hide: "@max-[19rem]/tabs:hidden",
    shrink:
      "@max-[38rem]/tabs:gap-0.5 @max-[38rem]/tabs:[&_[data-slot=tabs-trigger]]:px-1.5! @max-[38rem]/tabs:[&_[data-slot=tabs-trigger]]:gap-1! @max-[32rem]/tabs:[&_[data-slot=tabs-trigger]:not([data-state=active])]:px-2! @max-[32rem]/tabs:[&_[data-slot=tabs-trigger]:not([data-state=active])_[data-slot=tabs-label]]:sr-only",
  },
  6: {
    select: "hidden @max-[22rem]/tabs:flex",
    hide: "@max-[22rem]/tabs:hidden",
    shrink:
      "@max-[45rem]/tabs:gap-0.5 @max-[45rem]/tabs:[&_[data-slot=tabs-trigger]]:px-1.5! @max-[45rem]/tabs:[&_[data-slot=tabs-trigger]]:gap-1! @max-[38rem]/tabs:[&_[data-slot=tabs-trigger]:not([data-state=active])]:px-2! @max-[38rem]/tabs:[&_[data-slot=tabs-trigger]:not([data-state=active])_[data-slot=tabs-label]]:sr-only",
  },
  7: {
    select: "hidden @max-[25rem]/tabs:flex",
    hide: "@max-[25rem]/tabs:hidden",
    shrink:
      "@max-[53rem]/tabs:gap-0.5 @max-[53rem]/tabs:[&_[data-slot=tabs-trigger]]:px-1.5! @max-[53rem]/tabs:[&_[data-slot=tabs-trigger]]:gap-1! @max-[44rem]/tabs:[&_[data-slot=tabs-trigger]:not([data-state=active])]:px-2! @max-[44rem]/tabs:[&_[data-slot=tabs-trigger]:not([data-state=active])_[data-slot=tabs-label]]:sr-only",
  },
  8: {
    select: "hidden @max-[28rem]/tabs:flex",
    hide: "@max-[28rem]/tabs:hidden",
    shrink:
      "@max-[60rem]/tabs:gap-0.5 @max-[60rem]/tabs:[&_[data-slot=tabs-trigger]]:px-1.5! @max-[60rem]/tabs:[&_[data-slot=tabs-trigger]]:gap-1! @max-[50rem]/tabs:[&_[data-slot=tabs-trigger]:not([data-state=active])]:px-2! @max-[50rem]/tabs:[&_[data-slot=tabs-trigger]:not([data-state=active])_[data-slot=tabs-label]]:sr-only",
  },
  9: {
    select: "hidden @max-[30rem]/tabs:flex",
    hide: "@max-[30rem]/tabs:hidden",
    shrink:
      "@max-[68rem]/tabs:gap-0.5 @max-[68rem]/tabs:[&_[data-slot=tabs-trigger]]:px-1.5! @max-[68rem]/tabs:[&_[data-slot=tabs-trigger]]:gap-1! @max-[57rem]/tabs:[&_[data-slot=tabs-trigger]:not([data-state=active])]:px-2! @max-[57rem]/tabs:[&_[data-slot=tabs-trigger]:not([data-state=active])_[data-slot=tabs-label]]:sr-only",
  },
  10: {
    select: "hidden @max-[33rem]/tabs:flex",
    hide: "@max-[33rem]/tabs:hidden",
    shrink:
      "@max-[75rem]/tabs:gap-0.5 @max-[75rem]/tabs:[&_[data-slot=tabs-trigger]]:px-1.5! @max-[75rem]/tabs:[&_[data-slot=tabs-trigger]]:gap-1! @max-[63rem]/tabs:[&_[data-slot=tabs-trigger]:not([data-state=active])]:px-2! @max-[63rem]/tabs:[&_[data-slot=tabs-trigger]:not([data-state=active])_[data-slot=tabs-label]]:sr-only",
  },
  11: {
    select: "hidden @max-[36rem]/tabs:flex",
    hide: "@max-[36rem]/tabs:hidden",
    shrink:
      "@max-[83rem]/tabs:gap-0.5 @max-[83rem]/tabs:[&_[data-slot=tabs-trigger]]:px-1.5! @max-[83rem]/tabs:[&_[data-slot=tabs-trigger]]:gap-1! @max-[69rem]/tabs:[&_[data-slot=tabs-trigger]:not([data-state=active])]:px-2! @max-[69rem]/tabs:[&_[data-slot=tabs-trigger]:not([data-state=active])_[data-slot=tabs-label]]:sr-only",
  },
  12: {
    select: "hidden @max-[39rem]/tabs:flex",
    hide: "@max-[39rem]/tabs:hidden",
    shrink:
      "@max-[90rem]/tabs:gap-0.5 @max-[90rem]/tabs:[&_[data-slot=tabs-trigger]]:px-1.5! @max-[90rem]/tabs:[&_[data-slot=tabs-trigger]]:gap-1! @max-[75rem]/tabs:[&_[data-slot=tabs-trigger]:not([data-state=active])]:px-2! @max-[75rem]/tabs:[&_[data-slot=tabs-trigger]:not([data-state=active])_[data-slot=tabs-label]]:sr-only",
  },
  13: {
    select: "hidden @max-[41rem]/tabs:flex",
    hide: "@max-[41rem]/tabs:hidden",
    shrink:
      "@max-[98rem]/tabs:gap-0.5 @max-[98rem]/tabs:[&_[data-slot=tabs-trigger]]:px-1.5! @max-[98rem]/tabs:[&_[data-slot=tabs-trigger]]:gap-1! @max-[82rem]/tabs:[&_[data-slot=tabs-trigger]:not([data-state=active])]:px-2! @max-[82rem]/tabs:[&_[data-slot=tabs-trigger]:not([data-state=active])_[data-slot=tabs-label]]:sr-only",
  },
  14: {
    select: "hidden @max-[44rem]/tabs:flex",
    hide: "@max-[44rem]/tabs:hidden",
    shrink:
      "@max-[105rem]/tabs:gap-0.5 @max-[105rem]/tabs:[&_[data-slot=tabs-trigger]]:px-1.5! @max-[105rem]/tabs:[&_[data-slot=tabs-trigger]]:gap-1! @max-[88rem]/tabs:[&_[data-slot=tabs-trigger]:not([data-state=active])]:px-2! @max-[88rem]/tabs:[&_[data-slot=tabs-trigger]:not([data-state=active])_[data-slot=tabs-label]]:sr-only",
  },
  15: {
    select: "hidden @max-[47rem]/tabs:flex",
    hide: "@max-[47rem]/tabs:hidden",
    shrink:
      "@max-[113rem]/tabs:gap-0.5 @max-[113rem]/tabs:[&_[data-slot=tabs-trigger]]:px-1.5! @max-[113rem]/tabs:[&_[data-slot=tabs-trigger]]:gap-1! @max-[94rem]/tabs:[&_[data-slot=tabs-trigger]:not([data-state=active])]:px-2! @max-[94rem]/tabs:[&_[data-slot=tabs-trigger]:not([data-state=active])_[data-slot=tabs-label]]:sr-only",
  },
  16: {
    select: "hidden @max-[50rem]/tabs:flex",
    hide: "@max-[50rem]/tabs:hidden",
    shrink:
      "@max-[120rem]/tabs:gap-0.5 @max-[120rem]/tabs:[&_[data-slot=tabs-trigger]]:px-1.5! @max-[120rem]/tabs:[&_[data-slot=tabs-trigger]]:gap-1! @max-[100rem]/tabs:[&_[data-slot=tabs-trigger]:not([data-state=active])]:px-2! @max-[100rem]/tabs:[&_[data-slot=tabs-trigger]:not([data-state=active])_[data-slot=tabs-label]]:sr-only",
  },
} as const satisfies Record<number, TabsTier>;

type TabsBucket = keyof typeof TABS_TIERS;

/** Tier classes of a list with `tabCount` tabs (exported for the test). */
function getTabsTier(tabCount: number): TabsTier {
  const bucket = Math.min(Math.max(tabCount, MIN_TIER_TABS), MAX_TIER_TABS) as TabsBucket;
  return TABS_TIERS[bucket];
}

type TabsListMode = "select" | "strip";

/**
 * Shape of a strip with `tabCount` items: the list classes (look + steps) and whether it has a
 * Select fallback. One function for `TabsList` and `SectionNav`, so the two never drift.
 */
function resolveTabsShape(tabCount: number, mobile: TabsListMode) {
  const tier = getTabsTier(tabCount);
  const asSelect = mobile === "select" && tabCount >= MOBILE_SELECT_MIN_TABS;
  return {
    asSelect,
    selectClassName: tier.select,
    listClassName: cn(
      TABS_LIST_CLASS,
      tabCount >= MIN_TIER_TABS && tier.shrink,
      asSelect && tier.hide
    ),
  };
}

/** Any icon component that takes `className`: `react-icons/lu`, `lucide-react`, a local SVG. */
type TabsIcon = React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>;

type TabsValueContextValue = {
  value: string | undefined;
  setValue: (value: string) => void;
};

const TabsValueContext = React.createContext<TabsValueContextValue | null>(null);

/** Horizontal only: no screen of the fleet uses vertical tabs, and the tiers assume a row. */
function Tabs({
  className,
  value,
  defaultValue,
  onValueChange,
  ...props
}: Omit<React.ComponentProps<typeof TabsPrimitive.Root>, "orientation">) {
  // The mirror DRIVES Radix (`value={current}`), it does not just follow it. The mobile Select
  // is not a `TabsTrigger`: it calls `setValue` from here. While the Root stayed on
  // `defaultValue`, Radix's internal state only changed on a trigger click, so the UNCONTROLLED
  // call site (`<Tabs defaultValue="…">`) swapped the Select label and kept showing the first
  // panel. The controlled one worked by accident: `onValueChange` went up to the call site's
  // `useState` and came back as `value`. With the mirror in command both modes behave the same.
  const [uncontrolled, setUncontrolled] = React.useState(defaultValue);
  const current = value ?? uncontrolled;

  const setValue = React.useCallback(
    (next: string) => {
      if (value === undefined) setUncontrolled(next);
      onValueChange?.(next);
    },
    [value, onValueChange]
  );

  const tabsValue = React.useMemo(() => ({ value: current, setValue }), [current, setValue]);

  return (
    <TabsValueContext value={tabsValue}>
      <TabsPrimitive.Root
        data-slot="tabs"
        className={cn("@container/tabs flex w-full min-w-0 flex-col gap-2", className)}
        // "" (no tab) instead of `undefined`: Radix stays controlled from the first render.
        value={current ?? ""}
        onValueChange={setValue}
        {...props}
      />
    </TabsValueContext>
  );
}

type TabItem = {
  value: string;
  label: React.ReactNode;
  icon?: TabsIcon;
  badge?: React.ReactNode;
  disabled?: boolean;
};

/**
 * Reads the triggers from the tree to mirror them in the Select.
 *
 * Walks fragments, arrays and thin wrappers (`SandboxTabsTrigger`, `TooltipTrigger asChild`):
 * the test is "has a string `value`", not "is literally `TabsTrigger`".
 */
function collectTabItems(children: React.ReactNode): TabItem[] {
  const items: TabItem[] = [];

  const walk = (nodes: React.ReactNode) => {
    React.Children.forEach(nodes, (child) => {
      if (!React.isValidElement(child)) return;
      const childProps = child.props as Partial<TabItem> & { children?: React.ReactNode };
      if (typeof childProps.value === "string") {
        items.push({
          value: childProps.value,
          label: childProps.children,
          icon: childProps.icon,
          badge: childProps.badge,
          disabled: childProps.disabled,
        });
        return;
      }
      walk(childProps.children);
    });
  };

  walk(children);
  return items;
}

/** The Select shape of a strip: one option per item, with its icon and badge. */
function TabsSelect({
  items,
  value,
  onValueChange,
  className,
  "aria-label": ariaLabel,
}: {
  items: readonly TabItem[];
  value: string | undefined;
  onValueChange: (value: string) => void;
  className?: string;
  "aria-label"?: string;
}) {
  return (
    <Select value={value ?? ""} onValueChange={onValueChange}>
      <SelectTrigger className={cn("w-full", className)} aria-label={ariaLabel}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {items.map(({ value: itemValue, label, icon: Icon, badge, disabled }) => (
          <SelectItem key={itemValue} value={itemValue} disabled={disabled}>
            <span className="flex items-center gap-2">
              {Icon && <Icon aria-hidden className="size-4 shrink-0" />}
              {label}
              {badge}
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function TabsList({
  className,
  mobile = "select",
  selectClassName,
  children,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.List> & {
  /**
   * `"strip"` never becomes a Select: below the compact threshold the inactive tabs go
   * icon-only and that is the last step. Only for a short switch (period, view mode) that
   * shares a row with other controls.
   */
  mobile?: TabsListMode;
  /**
   * Class of the Select trigger. `className` does not fit: it lays out the strip and makes no
   * sense on the combobox. Use it when the list shares a flex row with a neighbour and the
   * default `w-full` would squash the neighbour.
   */
  selectClassName?: string;
}) {
  const tabs = React.useContext(TabsValueContext);
  const items = React.useMemo(() => collectTabItems(children), [children]);
  const shape = resolveTabsShape(items.length, mobile);

  // Call site with neither `value` nor `defaultValue`: Radix has no selected tab and NO
  // `TabsContent` matches, so the strip sits over an empty panel. The first trigger is the
  // default the author meant.
  React.useEffect(() => {
    if (!tabs || tabs.value !== undefined || items.length === 0) return;
    tabs.setValue(items[0].value);
  }, [tabs, items]);

  return (
    <>
      {shape.asSelect && tabs !== null && (
        <TabsSelect
          items={items}
          value={tabs.value}
          onValueChange={tabs.setValue}
          className={cn(shape.selectClassName, selectClassName)}
          aria-label={props["aria-label"]}
        />
      )}
      <TabsPrimitive.List
        data-slot="tabs-list"
        className={cn(shape.listClassName, className)}
        {...props}
      >
        {children}
      </TabsPrimitive.List>
    </>
  );
}

/** Plain text of the label for `title` (hover text of an icon-only tab); "" when there is none. */
function tabsLabelText(node: React.ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(tabsLabelText).join("");
  return "";
}

/** The look of one trigger, shared by `TabsTrigger` (a Radix tab) and `SectionNav` (a link). */
const TABS_TRIGGER_CLASS = cn(
  // `--tabs-ink` = the brand colour pulled toward the foreground. Pure `--primary` as text
  // fails contrast where the brand is light (orange/green on white, ~2.7:1) or dark on
  // dark; the mix follows each app's theme by itself. The shimmer reads the same variable.
  "[--tabs-ink:color-mix(in_oklab,var(--primary)_60%,var(--foreground))]",
  // `min-w-8 shrink-[999999]`: the no-overflow fallback (header comment). Inactive triggers
  // absorb the whole deficit down to the icon; `data-[state=active]:shrink` goes last. The ratio
  // is 1:999999 on purpose: at 1:9999 the active tab lost 1/64px and drew an ellipsis too.
  "text-muted-foreground hover:bg-primary/5 hover:text-foreground focus-visible:ring-ring/50 relative inline-flex min-h-9 min-w-8 shrink-[999999] grow-0 basis-auto items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-[0.875rem] font-medium whitespace-nowrap transition-colors outline-none focus-visible:ring-[3px] disabled:pointer-events-none disabled:opacity-50 pointer-coarse:min-w-9 [&_svg]:pointer-events-none [&_svg]:shrink-0",
  "data-[state=active]:bg-primary/10 data-[state=active]:hover:bg-primary/10 data-[state=active]:shrink data-[state=active]:font-semibold data-[state=active]:text-(--tabs-ink) data-[state=active]:hover:text-(--tabs-ink)"
);

/** Icon + label (the part that shimmers) + badge: the children of every trigger. */
function TabsTriggerBody({
  icon: Icon,
  badge,
  children,
}: {
  icon: TabsIcon;
  badge?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <>
      <Icon aria-hidden className="size-4" />
      {/* The invisible zero-height `::after` copy of the label in semibold reserves the ACTIVE
          width while the tab is inactive, so selecting a tab never nudges its neighbours.
          Only plain-text labels get the reservation (`data-label`); a node label skips it.
          `block` on both (not flex): `truncate` only draws the ellipsis in a block container. */}
      <span
        data-slot="tabs-label"
        data-label={tabsLabelText(children).trim() || undefined}
        className="block min-w-0 truncate after:invisible after:block after:h-0 after:overflow-hidden after:font-semibold after:content-[attr(data-label)] after:select-none"
      >
        {children}
      </span>
      {badge ? (
        <span data-slot="tabs-badge" className="inline-flex shrink-0 items-center gap-1">
          {badge}
        </span>
      ) : null}
    </>
  );
}

function TabsTrigger({
  className,
  icon: Icon,
  badge,
  children,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Trigger> & {
  /** Required: every tab of the fleet has an icon (user decision 2026-12-01). */
  icon: TabsIcon;
  /**
   * Count, dot or status next to the label. Lives OUTSIDE the label so it neither shimmers nor
   * disappears when the tab goes icon-only. `children` is the label, nothing else.
   */
  badge?: React.ReactNode;
}) {
  return (
    <TabsPrimitive.Trigger
      data-slot="tabs-trigger"
      title={tabsLabelText(children).trim() || undefined}
      className={cn(TABS_TRIGGER_CLASS, className)}
      {...props}
    >
      <TabsTriggerBody icon={Icon} badge={badge}>
        {children}
      </TabsTriggerBody>
    </TabsPrimitive.Trigger>
  );
}

/**
 * Font size and leading are the app's shadcn style (identity), so they come from two tokens the
 * app may set in its own CSS: `--tabs-content-text` and `--tabs-content-leading`. The fallbacks
 * are the `radix-*` styles' `text-xs/relaxed`.
 */
function TabsContent({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Content>) {
  return (
    <TabsPrimitive.Content
      data-slot="tabs-content"
      className={cn(
        "flex-1 text-[length:var(--tabs-content-text,0.75rem)] leading-[var(--tabs-content-leading,1.625)] outline-none",
        className
      )}
      {...props}
    />
  );
}

export { Tabs, TabsList, TabsTrigger, TabsContent, getTabsTier };
// Building blocks of `ui/section-nav.tsx` (route sections). Screens import neither.
export { TABS_TRIGGER_CLASS, TabsSelect, TabsTriggerBody, resolveTabsShape };
export type { TabItem, TabsIcon };
