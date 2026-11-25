/**
 * Generic phone bottom bar (shared widget, byte-identical across the fleet): items, active state,
 * badge cap, link vs action, the caller's `hidden`, and the soft-keyboard hide (text field focused
 * on a touch screen). Which shortcuts each role gets is tested in each app.
 * Self-contained jsdom stubs: the fleet's test setups differ.
 */
import { MobileBottomNav, type MobileBottomNavItem } from "@/components/ui/mobile-bottom-nav";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ComponentType } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const Icon: ComponentType<{ className?: string }> = () => <svg aria-hidden />;
const openMenu = vi.fn();

const ITEMS: MobileBottomNavItem[] = [
  { id: "queue", label: "Fila", icon: Icon, href: "/fila", badge: 120, isActive: true },
  { id: "cars", label: "Carros", icon: Icon, href: "/carros", badge: 3, isActive: false },
  { id: "menu", label: "Menu", icon: Icon, onSelect: openMenu, isActive: false },
];

async function mount(hidden = false) {
  const rootRoute = createRootRoute({
    component: () => (
      <>
        <input aria-label="texto" />
        <input aria-label="marcar" type="checkbox" />
        <MobileBottomNav items={ITEMS} hidden={hidden} />
        <Outlet />
      </>
    ),
  });
  const routeTree = rootRoute.addChildren([
    createRoute({ getParentRoute: () => rootRoute, path: "/", component: () => <p>início</p> }),
    createRoute({
      getParentRoute: () => rootRoute,
      path: "/carros",
      component: () => <p>carros</p>,
    }),
  ]);
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });
  await act(async () => {
    render(<RouterProvider router={router} />);
  });
  await screen.findByText("início");
  return router;
}

function stubPointer(coarse: boolean) {
  window.matchMedia = ((query: string) => ({
    matches: coarse && query.includes("coarse"),
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
}

const originalMatchMedia = window.matchMedia;
beforeEach(() => {
  openMenu.mockClear();
  stubPointer(false);
});
afterEach(() => {
  window.matchMedia = originalMatchMedia;
});

describe("MobileBottomNav", () => {
  it("renders the items with the active one, a capped badge, links and actions", async () => {
    const router = await mount();
    const nav = screen.getByRole("navigation", { name: "Atalhos" });
    expect(nav.hasAttribute("data-mobile-bottom-nav")).toBe(true);
    expect(screen.getByRole("link", { name: /Fila/ }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByLabelText("120 pendências").textContent).toBe("99+");

    fireEvent.click(screen.getByRole("link", { name: /Carros/ }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/carros"));
    fireEvent.click(screen.getByRole("button", { name: "Menu" }));
    expect(openMenu).toHaveBeenCalledTimes(1);
  });

  it("is not rendered when the caller hides it (no offset var either)", async () => {
    await mount(true);
    expect(screen.queryByRole("navigation", { name: "Atalhos" })).toBeNull();
  });

  it("hides while a text field has focus on a touch screen, not for a checkbox", async () => {
    stubPointer(true);
    await mount();
    fireEvent.focusIn(screen.getByLabelText("marcar"));
    expect(screen.getByRole("navigation", { name: "Atalhos" })).toBeTruthy();

    fireEvent.focusIn(screen.getByLabelText("texto"));
    await waitFor(() => expect(screen.queryByRole("navigation", { name: "Atalhos" })).toBeNull());
    fireEvent.focusOut(screen.getByLabelText("texto"));
    expect(await screen.findByRole("navigation", { name: "Atalhos" })).toBeTruthy();
  });
});
