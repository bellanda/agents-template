/**
 * Paleta Ctrl+K e barra do celular com o fake de API com memória: Ctrl+K abre, "Ir para" lista a
 * navegação, nada é buscado abaixo de 3 caracteres, a busca acha a conversa do servidor e escolher
 * navega; a barra mostra os atalhos, "Buscar" abre a paleta e some numa conversa aberta.
 */
import { AppBottomNav } from "@/components/layouts/AppBottomNav";
import { CommandPalette, CommandPaletteProvider } from "@/components/ui/command-palette";
import { SidebarProvider } from "@/components/ui/sidebar";
import { useTemplatePaletteGroups } from "@/lib/navigation/palette-sources";
import { makeCrudQueryClient, makeCrudWorld, stubFetchFromFakeApi } from "@/test/crud-world";
import type { FakeRow } from "@/test/fake-api";
import { QueryClientProvider } from "@tanstack/react-query";
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRouter,
} from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 30_000 });

const THREADS: FakeRow[] = [
  {
    thread_id: "t1",
    agent_id: "assistant",
    preview: "Quanto custa o plano?",
    message_count: 2,
    created_at: new Date().toISOString(),
  },
  {
    thread_id: "t2",
    agent_id: "assistant",
    preview: "Resumo da reunião",
    message_count: 2,
    created_at: new Date().toISOString(),
  },
];

let api: ReturnType<typeof makeCrudWorld>["api"];

beforeEach(() => {
  // jsdom has no matchMedia; SidebarProvider and the bar's keyboard guard both read it.
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
  api = makeCrudWorld({ routes: { "GET /agents/threads": () => ({ threads: THREADS }) } }).api;
  stubFetchFromFakeApi(api);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function mountShell(initialPath = "/") {
  const rootRoute = createRootRoute({
    component: () => (
      <SidebarProvider>
        <CommandPaletteProvider>
          <AppBottomNav />
          <CommandPalette useGroups={useTemplatePaletteGroups} />
        </CommandPaletteProvider>
      </SidebarProvider>
    ),
  });
  const router = createRouter({
    routeTree: rootRoute,
    history: createMemoryHistory({ initialEntries: [initialPath] }),
  });
  await router.load();
  render(
    <QueryClientProvider client={makeCrudQueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
  return router;
}

const threadFetches = () => api.countOf("GET", "/agents/threads");

describe("paleta Ctrl+K do template", () => {
  it("Ctrl+K abre, lista a navegação, só busca com 3+ letras e navega ao escolher", async () => {
    const router = await mountShell();
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Instruções do agente")).toBeTruthy();

    const input = within(dialog).getByRole("combobox");
    fireEvent.change(input, { target: { value: "pl" } });
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(threadFetches()).toBe(0);

    fireEvent.change(input, { target: { value: "plano" } });
    fireEvent.click(await within(dialog).findByText("Quanto custa o plano?"));
    await waitFor(() => expect(router.history.location.pathname).toBe("/chat/assistant"));
    expect(router.history.location.search).toContain("session=t1");
  });
});

describe("barra de atalhos do celular do template", () => {
  it("mostra os atalhos + Menu, Buscar abre a paleta e some numa conversa aberta", async () => {
    await mountShell();
    const nav = await screen.findByRole("navigation", { name: "Atalhos" });
    expect(within(nav).getByText("Instruções do agente")).toBeTruthy();
    expect(within(nav).getByText("Menu")).toBeTruthy();
    fireEvent.click(within(nav).getByRole("button", { name: "Buscar" }));
    expect(await screen.findByRole("dialog")).toBeTruthy();

    cleanup();
    await mountShell("/chat/assistant?session=t1");
    expect(screen.queryByRole("navigation", { name: "Atalhos" })).toBeNull();
  });
});
