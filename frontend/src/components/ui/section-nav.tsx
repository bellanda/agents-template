import * as React from "react";

import { cn } from "@/lib/utils";
import {
  TABS_TRIGGER_CLASS,
  TabsSelect,
  TabsTriggerBody,
  resolveTabsShape,
  type TabsIcon,
} from "@/components/ui/tabs";

/* ════════════════════════════════════════════════════════════════════════════
   FLEET SECTION NAV. Shared widget: byte-identical in every app (shared-widgets.json).
   Edit the canonical in the central config (skills/frontend/references/section-nav.tsx),
   never the propagated copy. Usage rules: responsive-tabs.md § "Navegação por ROTA".

   What: the strip that walks between SIBLING ROUTES of one resource (an event's
   Configuração / Inscritos / Resultados…). It is the tabs look and the tabs steps
   (full → compact → icons → Select, `@container/tabs`, never a 2nd row, cannot overflow),
   built from the pieces `ui/tabs.tsx` exports, so the two can never drift apart.

   What it is NOT: `Tabs`. Tabs swap a panel inside one route (`role=tablist`); this
   navigates, so it is a `<nav>` of real `<a>` with `aria-current="page"` on the active one.
   Middle-click, "open in new tab" and "copy link" keep working.

   The router stays OUT of this file (the widget is shared, and the typed `to` of each app
   only exists at the call site): the screen draws the anchor in `renderLink`, spreading the
   props it receives, and navigates in `onNavigate` (the Select has no anchor to click).

   The links carry `data-slot="tabs-trigger"` + `data-state`, the same attributes Radix writes
   on a tab: the step classes and `styles/tabs-shimmer.css` key on them and apply unchanged.
   ════════════════════════════════════════════════════════════════════════════ */

type SectionNavItem = {
  /** Stable key of the section, never "". Compared with `value` to find the active one. */
  value: string;
  label: string;
  /** Required, like every tab of the fleet (user decision 2026-12-01). */
  icon: TabsIcon;
  /** Count, dot or status: stays visible when the item goes icon-only. */
  badge?: React.ReactNode;
};

/** Everything the anchor needs. Spread it on the router's `<Link>` (or an `<a>`), unchanged. */
type SectionNavLinkProps = {
  className: string;
  title: string;
  "data-slot": "tabs-trigger";
  "data-state": "active" | "inactive";
  "aria-current": "page" | undefined;
  children: React.ReactNode;
};

type SectionNavProps<TItem extends SectionNavItem> = {
  /** ONE array feeds the strip and the Select. Extra fields (`to`, `params`) ride along. */
  items: readonly TItem[];
  /** `value` of the section on screen; `undefined` when the route matches none. */
  value: string | undefined;
  /** The Select picked a section: navigate to it. */
  onNavigate: (item: TItem) => void;
  /** Draws the real link of one item: `<Link to={item.to} {...link} />`. */
  renderLink: (item: TItem, link: SectionNavLinkProps) => React.ReactNode;
  /** Names the `<nav>` and the Select ("Seções do evento"). */
  "aria-label": string;
  /** Layout only (`mb-4`). The look belongs to `ui/tabs.tsx`. */
  className?: string;
  /** Class of the Select trigger, for a strip that shares a row with a neighbour. */
  selectClassName?: string;
};

function SectionNav<TItem extends SectionNavItem>({
  items,
  value,
  onNavigate,
  renderLink,
  "aria-label": ariaLabel,
  className,
  selectClassName,
}: SectionNavProps<TItem>) {
  const shape = resolveTabsShape(items.length, "select");

  const navigateToValue = (nextValue: string) => {
    const item = items.find((candidate) => candidate.value === nextValue);
    if (item) onNavigate(item);
  };

  return (
    // Same box as `Tabs`: the named container the steps measure. Both shapes stay mounted.
    <div
      data-slot="section-nav"
      className={cn("@container/tabs flex w-full min-w-0 flex-col", className)}
    >
      {shape.asSelect && (
        <TabsSelect
          items={items}
          value={value}
          onValueChange={navigateToValue}
          className={cn(shape.selectClassName, selectClassName)}
          aria-label={ariaLabel}
        />
      )}
      <nav aria-label={ariaLabel} data-slot="tabs-list" className={shape.listClassName}>
        {items.map((item) => {
          const isActive = item.value === value;
          return (
            <React.Fragment key={item.value}>
              {renderLink(item, {
                className: TABS_TRIGGER_CLASS,
                title: item.label,
                "data-slot": "tabs-trigger",
                "data-state": isActive ? "active" : "inactive",
                "aria-current": isActive ? "page" : undefined,
                children: (
                  <TabsTriggerBody icon={item.icon} badge={item.badge}>
                    {item.label}
                  </TabsTriggerBody>
                ),
              })}
            </React.Fragment>
          );
        })}
      </nav>
    </div>
  );
}

export { SectionNav };
export type { SectionNavItem, SectionNavLinkProps };
