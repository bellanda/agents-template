import { SectionNav, type SectionNavItem } from "@/components/ui/section-nav";
import { Tabs, TabsContent, TabsList, TabsTrigger, getTabsTier } from "@/components/ui/tabs";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

// Radix Select uses ResizeObserver, which jsdom lacks.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

// Radix Select scrolls the picked option into view and asks for pointer capture; jsdom has neither.
Element.prototype.scrollIntoView ??= () => {};
Element.prototype.hasPointerCapture ??= () => false;

// Explicit: not every app runs vitest with `globals: true` (the auto-cleanup hook).
afterEach(cleanup);

function TestIcon({ className }: { className?: string }) {
  return <svg data-testid="tab-icon" className={className} />;
}

function renderTabs(count: number, mobile?: "select" | "strip") {
  const values = Array.from({ length: count }, (_, index) => `tab-${index}`);
  return render(
    <Tabs defaultValue="tab-0">
      <TabsList mobile={mobile} aria-label="secoes">
        {values.map((value) => (
          <TabsTrigger key={value} value={value} icon={TestIcon}>
            {value}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}

describe("getTabsTier", () => {
  it("2 tabs: compact below 20rem, icon-only below 15rem, never a Select", () => {
    const tier = getTabsTier(2);
    expect(tier.shrink).toContain("@max-[20rem]/tabs:gap-0.5");
    expect(tier.shrink).toContain(
      "@max-[15rem]/tabs:[&_[data-slot=tabs-trigger]:not([data-state=active])_[data-slot=tabs-label]]:sr-only"
    );
    expect(tier.select).toBe("hidden");
    expect(tier.hide).toBe("");
  });

  it.each([
    [3, "14rem", "19rem", "23rem"],
    [5, "19rem", "32rem", "38rem"],
    [11, "36rem", "69rem", "83rem"],
    [16, "50rem", "100rem", "120rem"],
    [20, "50rem", "100rem", "120rem"],
  ])(
    "%i tabs: Select below %s, icon-only below %s, compact below %s",
    (count, select, icons, full) => {
      const tier = getTabsTier(count);
      expect(tier.select).toBe(`hidden @max-[${select}]/tabs:flex`);
      expect(tier.hide).toBe(`@max-[${select}]/tabs:hidden`);
      expect(tier.shrink).toContain(
        `@max-[${icons}]/tabs:[&_[data-slot=tabs-trigger]:not([data-state=active])_[data-slot=tabs-label]]:sr-only`
      );
      expect(tier.shrink).toContain(`@max-[${full}]/tabs:gap-0.5`);
    }
  );
});

describe("TabsList", () => {
  it("3+ tabs: transparent strip with the tier classes plus a Select", () => {
    renderTabs(5);
    const list = screen.getByRole("tablist");
    expect(list.className).toContain("bg-transparent");
    expect(list.className).toContain("flex-nowrap");
    expect(list.className).toContain("@max-[19rem]/tabs:hidden");
    expect(list.className).toContain("@max-[38rem]/tabs:gap-0.5");
    expect(screen.getByRole("combobox").className).toContain("@max-[19rem]/tabs:flex");
  });

  it("2 tabs shrink to compact and icon-only, but never become a Select", () => {
    renderTabs(2);
    const list = screen.getByRole("tablist");
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(list.className).toContain("@max-[20rem]/tabs:gap-0.5");
    expect(list.className).toContain(":sr-only");
    expect(list.className).not.toContain("/tabs:hidden");
  });

  it("1 tab has no tiers", () => {
    renderTabs(1);
    expect(screen.getByRole("tablist").className).not.toContain("/tabs:");
  });

  // The steps are an estimate per tab count; this is what holds when a label is longer than the
  // estimate (QA 2026-12-01: 2 tabs at 393px with the largest font overflowed the page).
  it("cannot overflow: the list is capped and inactive labels truncate before the active one", () => {
    renderTabs(2);
    const list = screen.getByRole("tablist");
    expect(list.className).toContain("max-w-full");
    expect(list.className).toContain("min-w-0");
    expect(list.className).toContain("flex-nowrap");
    const [active, inactive] = screen.getAllByRole("tab");
    for (const trigger of [active, inactive]) {
      const classes = trigger.className.split(/\s+/);
      expect(classes).toContain("min-w-8");
      expect(classes).toContain("shrink-[999999]");
      expect(classes).toContain("data-[state=active]:shrink");
      expect(classes).not.toContain("flex-none");
      // Icon and badge never shrink; the label is the only part that gives way.
      expect(classes).toContain("[&_svg]:shrink-0");
      const label = trigger.querySelector("[data-slot=tabs-label]");
      // `block`, not flex: `text-overflow: ellipsis` only draws in a block container.
      expect(label?.className.split(/\s+/)).toEqual(
        expect.arrayContaining(["block", "min-w-0", "truncate", "after:block"])
      );
      expect(label?.className).not.toContain("flex");
    }
    expect(active.getAttribute("data-state")).toBe("active");
    expect(inactive.getAttribute("title")).toBe("tab-1");
  });

  it('mobile="strip" shrinks to icons but never becomes a Select', () => {
    renderTabs(8, "strip");
    const list = screen.getByRole("tablist");
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(list.className).not.toContain("/tabs:hidden");
    expect(list.className).toContain(":sr-only");
  });

  it("with neither value nor defaultValue the first tab is selected", () => {
    render(
      <Tabs>
        <TabsList>
          <TabsTrigger value="a" icon={TestIcon}>
            Aba a
          </TabsTrigger>
          <TabsTrigger value="b" icon={TestIcon}>
            Aba b
          </TabsTrigger>
        </TabsList>
        <TabsContent value="a">painel a</TabsContent>
        <TabsContent value="b">painel b</TabsContent>
      </Tabs>
    );
    expect(screen.getByRole("tab", { name: "Aba a" }).getAttribute("data-state")).toBe("active");
    expect(screen.getByText("painel a")).toBeTruthy();
  });
});

describe("TabsTrigger", () => {
  it("renders icon, label slot (the part that shimmers) and the badge outside the label", () => {
    render(
      <Tabs defaultValue="a">
        <TabsList>
          <TabsTrigger value="a" icon={TestIcon} badge={<span>7</span>}>
            Fotos
          </TabsTrigger>
          <TabsTrigger value="b" icon={TestIcon}>
            Portais
          </TabsTrigger>
        </TabsList>
      </Tabs>
    );
    const [active, inactive] = screen.getAllByRole("tab");
    expect(active.querySelector("svg")).not.toBeNull();
    expect(active.querySelector("[data-slot=tabs-label]")?.textContent).toBe("Fotos");
    expect(active.querySelector("[data-slot=tabs-badge]")?.textContent).toBe("7");
    expect(active.querySelector("[data-slot=tabs-badge]")?.className).toContain("shrink-0");
    expect(active.getAttribute("title")).toBe("Fotos");
    expect(active.className).toContain("data-[state=active]:bg-primary/10");
    expect(inactive.querySelector("[data-slot=tabs-badge]")).toBeNull();
  });
});

type RouteSection = SectionNavItem & { to: string };

const ROUTE_SECTIONS: readonly RouteSection[] = [
  { value: "config", label: "Configuração", icon: TestIcon, to: "/events/1" },
  { value: "inscritos", label: "Inscritos", icon: TestIcon, to: "/events/1/inscritos" },
  { value: "resultados", label: "Resultados", icon: TestIcon, to: "/events/1/resultados" },
];

// @ts-expect-error `icon` is required on every section, like on every tab.
const SECTION_WITHOUT_ICON: SectionNavItem = { value: "x", label: "Sem ícone" };

function renderSectionNav(sections: readonly RouteSection[], onNavigate = vi.fn()) {
  render(
    <SectionNav
      aria-label="Seções do evento"
      items={sections}
      value="inscritos"
      onNavigate={onNavigate}
      renderLink={(section, link) => <a href={section.to} {...link} />}
    />
  );
  return onNavigate;
}

describe("SectionNav", () => {
  it("is a <nav> of real links with aria-current on the active one, not a tablist", () => {
    renderSectionNav(ROUTE_SECTIONS);
    const nav = screen.getByRole("navigation", { name: "Seções do evento" });
    expect(screen.queryByRole("tablist")).toBeNull();
    const links = screen.getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual(
      ROUTE_SECTIONS.map((section) => section.to)
    );
    expect(links.map((link) => link.getAttribute("aria-current"))).toEqual([null, "page", null]);
    expect(nav.contains(links[0])).toBe(true);
    expect(SECTION_WITHOUT_ICON.icon).toBeUndefined();
  });

  it("reuses the tabs slots, so the look, the steps and the shimmer apply unchanged", () => {
    renderSectionNav(ROUTE_SECTIONS);
    const nav = screen.getByRole("navigation");
    expect(nav.getAttribute("data-slot")).toBe("tabs-list");
    expect(nav.className).toContain("bg-transparent");
    expect(nav.className).toContain("max-w-full");
    expect(nav.className).toContain("@max-[14rem]/tabs:hidden");
    expect(nav.parentElement?.className).toContain("@container/tabs");
    const [inactive, active] = screen.getAllByRole("link");
    expect(active.getAttribute("data-slot")).toBe("tabs-trigger");
    expect(active.getAttribute("data-state")).toBe("active");
    expect(inactive.getAttribute("data-state")).toBe("inactive");
    expect(inactive.getAttribute("title")).toBe("Configuração");
    expect(active.querySelector("svg")).not.toBeNull();
    expect(active.querySelector("[data-slot=tabs-label]")?.textContent).toBe("Inscritos");
    expect(screen.getByRole("combobox").className).toContain("@max-[14rem]/tabs:flex");
  });

  it("the Select navigates through onNavigate with the whole item", () => {
    const onNavigate = renderSectionNav(ROUTE_SECTIONS);
    fireEvent.keyDown(screen.getByRole("combobox"), { key: "ArrowDown" });
    fireEvent.keyDown(screen.getByRole("option", { name: "Resultados" }), { key: "Enter" });
    expect(onNavigate).toHaveBeenCalledTimes(1);
    expect(onNavigate).toHaveBeenCalledWith(ROUTE_SECTIONS[2]);
  });

  it("2 sections stay a strip: no Select", () => {
    renderSectionNav(ROUTE_SECTIONS.slice(0, 2));
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.getByRole("navigation").className).toContain("@max-[20rem]/tabs:gap-0.5");
  });
});
