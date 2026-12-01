import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Dialog, DialogContent, DialogTitle } from "./dialog";
import { ListToolbar, MIN_SEARCH_LENGTH, SearchInput, makeSortOptions } from "./list-toolbar";
import { ToolbarFilter, ToolbarToggleFilter } from "./toolbar-filters";

const DEBOUNCE_MS = 300;

/** `waitFor` faz polling com timer real e travaria sob timers falsos. */
async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

function typeSearch(text: string) {
  fireEvent.change(screen.getByPlaceholderText("Buscar cliente…"), { target: { value: text } });
}

describe("SearchInput", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("commits only after the typing stops", async () => {
    const onCommit = vi.fn();
    render(<SearchInput value={undefined} onCommit={onCommit} placeholder="Buscar cliente…" />);

    typeSearch("ana");
    await advance(DEBOUNCE_MS - 50);
    // Commitar cada tecla na URL cria uma entrada de histórico por letra.
    expect(onCommit).not.toHaveBeenCalled();

    await advance(50);
    expect(onCommit).toHaveBeenCalledExactlyOnceWith("ana");
  });

  it("restarts the window on every keystroke", async () => {
    const onCommit = vi.fn();
    render(<SearchInput value={undefined} onCommit={onCommit} placeholder="Buscar cliente…" />);

    typeSearch("ana");
    await advance(200);
    typeSearch("anab");
    await advance(200);
    expect(onCommit).not.toHaveBeenCalled();

    await advance(100);
    expect(onCommit).toHaveBeenCalledExactlyOnceWith("anab");
  });

  it("stays quiet below the backend's minimum term", async () => {
    const onCommit = vi.fn();
    render(<SearchInput value={undefined} onCommit={onCommit} placeholder="Buscar cliente…" />);

    typeSearch("a".repeat(MIN_SEARCH_LENGTH - 1));
    await advance(DEBOUNCE_MS);
    // O backend trata termo curto como busca nenhuma; mandar assim mesmo só
    // gastaria um request e um degrau de histórico.
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("clears the committed term when the text drops below the minimum", async () => {
    const onCommit = vi.fn();
    render(<SearchInput value={undefined} onCommit={onCommit} placeholder="Buscar cliente…" />);

    typeSearch("ana");
    await advance(DEBOUNCE_MS);
    typeSearch("an");
    await advance(DEBOUNCE_MS);

    expect(onCommit).toHaveBeenLastCalledWith(undefined);
  });

  it("resyncs the draft when the term changes from outside", async () => {
    const onCommit = vi.fn();
    const { rerender } = render(
      <SearchInput value="ana" onCommit={onCommit} placeholder="Buscar cliente…" />
    );
    expect(screen.getByPlaceholderText("Buscar cliente…")).toHaveProperty("value", "ana");

    // Voltar do browser / "limpar filtros": a URL mandou, o rascunho obedece.
    rerender(<SearchInput value={undefined} onCommit={onCommit} placeholder="Buscar cliente…" />);
    await advance(DEBOUNCE_MS);

    expect(screen.getByPlaceholderText("Buscar cliente…")).toHaveProperty("value", "");
    // Ressincronizar não pode ecoar de volta pra URL.
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("wipes the field from the clear button without waiting the debounce out", async () => {
    const onCommit = vi.fn();
    render(<SearchInput value={undefined} onCommit={onCommit} placeholder="Buscar cliente…" />);

    typeSearch("ana");
    await advance(DEBOUNCE_MS);
    fireEvent.click(screen.getByRole("button", { name: "Limpar busca" }));
    await advance(DEBOUNCE_MS);

    expect(onCommit).toHaveBeenLastCalledWith(undefined);
  });
});

describe("makeSortOptions", () => {
  it("puts the newest-first default at the top", () => {
    const options = makeSortOptions();

    expect(options[0]).toMatchObject({ sort: "created_at", order: "desc" });
    // Entidade sem coluna alfabética NOT NULL fica só com as opções de data —
    // inventar uma chave nullable cairia calado no default do whitelist.
    expect(options.map((option) => option.sort)).toEqual([
      "created_at",
      "created_at",
      "updated_at",
    ]);
  });

  it("slots the alphabetical pair between the date options", () => {
    const options = makeSortOptions({ alphaKey: "name", alphaLabel: "Nome" });

    expect(options.map((option) => option.value)).toEqual([
      "created_at:desc",
      "created_at:asc",
      "name:asc",
      "name:desc",
      "updated_at:desc",
    ]);
    expect(options[2]!.label).toBe("Nome (A → Z)");
  });
});

describe("ListToolbar", () => {
  it("hides the search field when the collection has no server-side search", () => {
    render(<ListToolbar searchPlaceholder="Buscar…" />);

    // Input que não filtra nada é pior que input nenhum.
    expect(screen.queryByRole("searchbox")).toBeNull();
  });

  it("offers to clear the filters only when some are active", () => {
    const onClearFilters = vi.fn();
    const { rerender } = render(
      <ListToolbar filters={<span>Situação</span>} onClearFilters={onClearFilters} />
    );
    expect(screen.queryByRole("button", { name: "Limpar filtros" })).toBeNull();

    rerender(
      <ListToolbar
        filters={<span>Situação</span>}
        activeFilterCount={2}
        onClearFilters={onClearFilters}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: "Limpar filtros" }));
    expect(onClearFilters).toHaveBeenCalledTimes(1);
  });

  it("lists secondary actions in the overflow menu when the screen has no list options", () => {
    const onSelect = vi.fn();
    render(
      <ListToolbar
        mobileActions={{
          primary: <button>Novo</button>,
          secondary: [{ label: "Importar planilha", onSelect }],
        }}
      />
    );

    expect(screen.getByRole("button", { name: "Novo" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Mais ações" })).toBeTruthy();
  });
});

/** Opens the collapsed toolbar's dialog; Radix hides everything outside it from the queries. */
function openFiltersDialog() {
  fireEvent.click(screen.getByRole("button", { name: /^Filtros/ }));
  return within(screen.getByRole("dialog", { name: /^Filtros/ }));
}

describe("ListToolbar filter contract", () => {
  it("stacks each filter as a labelled field in the filters dialog", () => {
    render(
      <ListToolbar
        filters={
          <ToolbarFilter label="Status">
            <button>Todos os status</button>
          </ToolbarFilter>
        }
        sortOptions={makeSortOptions()}
        onSortChange={vi.fn()}
      />
    );

    const dialog = openFiltersDialog();
    const field = dialog.getByRole("group", { name: "Status" });
    expect(within(field).getByRole("button", { name: "Todos os status" })).toBeTruthy();
    // The toolbar's own sort follows the same contract as the screen's filters.
    expect(dialog.getByRole("group", { name: "Ordenar por" })).toBeTruthy();
  });

  it("keeps the advanced filters inside the same dialog, never a second one", () => {
    render(
      <ListToolbar
        filters={<span>Status</span>}
        advancedFilters={
          <ToolbarFilter label="Marca">
            <input aria-label="Marca" />
          </ToolbarFilter>
        }
      />
    );

    const dialog = openFiltersDialog();
    expect(dialog.queryByRole("textbox", { name: "Marca" })).toBeNull();
    fireEvent.click(dialog.getByRole("button", { name: /Mais filtros/ }));

    expect(dialog.getByRole("textbox", { name: "Marca" })).toBeTruthy();
    // 2026-11-30: "Mais filtros" used to open a dialog on top of the filters dialog.
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
  });

  it("opens the advanced section already expanded when one of its filters is active", () => {
    render(
      <ListToolbar
        advancedFilters={
          <ToolbarFilter label="Marca">
            <input aria-label="Marca" />
          </ToolbarFilter>
        }
        advancedFilterCount={1}
        activeFilterCount={1}
      />
    );

    // An applied filter hidden behind a closed section reads as "the list is broken".
    expect(openFiltersDialog().getByRole("textbox", { name: "Marca" })).toBeTruthy();
  });

  it("draws a boolean filter as a toggle in the row and as a switch in the dialog", () => {
    const onPressedChange = vi.fn();
    render(
      <ListToolbar
        filters={
          <ToolbarToggleFilter label="Paradas" pressed={false} onPressedChange={onPressedChange} />
        }
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Paradas", pressed: false }));
    expect(onPressedChange).toHaveBeenLastCalledWith(true);

    fireEvent.click(openFiltersDialog().getByRole("switch", { name: "Paradas" }));
    expect(onPressedChange).toHaveBeenCalledTimes(2);
  });

  it("inside a dialog unfolds the filters as a section, never a second dialog", () => {
    const onClearFilters = vi.fn();
    render(
      <Dialog open>
        <DialogContent>
          <DialogTitle>Destinatários</DialogTitle>
          <ListToolbar
            filters={
              <ToolbarFilter label="Status">
                <input aria-label="Status" />
              </ToolbarFilter>
            }
            activeFilterCount={1}
            onClearFilters={onClearFilters}
          />
        </DialogContent>
      </Dialog>
    );
    const trigger = screen.getByRole("button", { name: /^Filtros/ });
    expect(trigger.getAttribute("data-slot")).toBe("list-toolbar-filters-trigger");

    fireEvent.click(trigger);
    // Audit 2026-11-30 (emporion CampaignSendsDialog): the list inside a dialog opened a filters
    // dialog on top of it, at every width.
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    const section = screen.getByRole("region", { name: "Filtros" });
    expect(section.getAttribute("data-slot")).toBe("list-toolbar-filters-section");
    expect(screen.getByRole("button", { name: /^Filtros/, expanded: true })).toBe(trigger);
    expect(within(section).getByText("Status")).toBeTruthy();

    fireEvent.click(within(section).getByRole("button", { name: "Limpar filtros" }));
    expect(onClearFilters).toHaveBeenCalledTimes(1);

    fireEvent.click(trigger);
    expect(screen.queryByRole("region", { name: "Filtros" })).toBeNull();
    expect(screen.getByRole("button", { name: /^Filtros/, expanded: false })).toBe(trigger);
  });

  it("names the button and the dialog it opens alike: 'Filtros' when the screen has no sort", () => {
    const { unmount } = render(
      <ListToolbar
        filters={<span>Status</span>}
        mobileActions={{ primary: <button>Novo</button> }}
      />
    );
    // Revisão independente 2026-12-01: the button said "Filtros e ordenação" with no sort on the
    // screen, and left `aria-expanded` out while collapsed.
    fireEvent.click(screen.getByRole("button", { name: "Filtros", expanded: false }));
    // Fleet audit 2026-11-30: the title promised a sort the screen does not have.
    expect(screen.getByRole("dialog", { name: "Filtros" })).toBeTruthy();
    unmount();

    render(
      <ListToolbar
        filters={<span>Status</span>}
        sort="created_at"
        order="desc"
        sortOptions={makeSortOptions({ alphaKey: "name", alphaLabel: "Nome" })}
        onSortChange={vi.fn()}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: "Filtros e ordenação", expanded: false }));
    expect(screen.getByRole("dialog", { name: "Filtros e ordenação" })).toBeTruthy();
  });

  it("shows only the search and the ⋮ when the screen has nothing to collapse", () => {
    render(<ListToolbar search="" onSearchChange={vi.fn()} menu={<button>Opções</button>} />);

    // akmeo agents-list at 820px (audit 2026-11-30): the ⋮ sat alone on a 2nd row. What jsdom can
    // see is who shares the row: the search and the ⋮, and no "Filtros" button reserving a second
    // one. The geometry itself (one line) is measured by the visual QA, which runs real CSS.
    expect(screen.getByRole("searchbox")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Opções" })).toBeTruthy();
    expect(screen.getAllByRole("button").map((button) => button.textContent)).toEqual(["Opções"]);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("names the Filtros button and shows the count when the row has no primary action", () => {
    render(
      <ListToolbar
        filters={<span>Status</span>}
        activeFilterCount={3}
        mobileActions={{ secondary: [{ label: "Exportar", onSelect: vi.fn() }] }}
      />
    );

    // Bolsão on a phone (2026-11-30): an icon-only button plus a ⋮ left the row empty.
    expect(screen.getByRole("button", { name: /^Filtros/ }).textContent).toBe("Filtros3");
  });
});
