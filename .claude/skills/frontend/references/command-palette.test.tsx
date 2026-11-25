/**
 * Generic Ctrl+K palette (shared widget, byte-identical across the fleet): the shortcut toggles
 * it, the app's ONE hook receives the debounced query, an item navigates through the router or
 * runs its own action, and an empty result says so. App sources are tested in each app.
 * Self-contained jsdom stubs: the fleet's test setups differ.
 */
import {
  CommandPalette,
  CommandPaletteProvider,
  CommandPaletteTrigger,
  type PaletteGroup,
} from "@/components/ui/command-palette";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const queries: string[] = [];
const onAction = vi.fn();

function useTestGroups(query: string): PaletteGroup[] {
  queries.push(query);
  const pages = [
    { id: "home", label: "Painel", href: "/painel" },
    { id: "act", label: "Ação local", onSelect: onAction },
  ].filter((item) => item.label.toLowerCase().includes(query.toLowerCase()));
  return [{ id: "go", heading: "Ir para", items: pages }];
}

async function mount() {
  const rootRoute = createRootRoute({
    component: () => (
      <CommandPaletteProvider>
        <CommandPaletteTrigger />
        <CommandPalette useGroups={useTestGroups} placeholder="Buscar…" />
        <Outlet />
      </CommandPaletteProvider>
    ),
  });
  const routeTree = rootRoute.addChildren([
    createRoute({ getParentRoute: () => rootRoute, path: "/", component: () => <p>início</p> }),
    createRoute({
      getParentRoute: () => rootRoute,
      path: "/painel",
      component: () => <p>painel</p>,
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

const pressCtrlK = () => fireEvent.keyDown(window, { key: "k", ctrlKey: true });
const type = (value: string) =>
  fireEvent.change(screen.getByPlaceholderText("Buscar…"), { target: { value } });

beforeEach(() => {
  Element.prototype.scrollIntoView ??= () => {};
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  queries.length = 0;
  onAction.mockClear();
});

describe("CommandPalette", () => {
  it("Ctrl+K toggles; the header trigger opens the same dialog", async () => {
    await mount();
    pressCtrlK();
    expect(await screen.findByRole("dialog")).toBeTruthy();
    pressCtrlK();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    // Two triggers (wide field / phone icon), one visible per width by CSS.
    fireEvent.click(screen.getAllByRole("button", { name: "Buscar" })[0]);
    expect(await screen.findByRole("dialog")).toBeTruthy();
  });

  it("feeds the debounced query to the app hook and navigates on select", async () => {
    const router = await mount();
    pressCtrlK();
    type("pain");
    await waitFor(() => expect(queries).toContain("pain"));
    expect(queries).not.toContain("p");

    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByText("Painel"));
    await waitFor(() => expect(router.state.location.pathname).toBe("/painel"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("runs an item's own action, and says so when nothing matches", async () => {
    await mount();
    pressCtrlK();
    fireEvent.click(within(await screen.findByRole("dialog")).getByText("Ação local"));
    expect(onAction).toHaveBeenCalledTimes(1);

    pressCtrlK();
    type("zzz");
    expect(await screen.findByText("Nada encontrado.")).toBeTruthy();
  });
});
