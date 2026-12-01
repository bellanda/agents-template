import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { LuTrash2 } from "react-icons/lu";

import { DataList, StaticDataList, type DataListColumn, type DataListProps } from "./data-list";

// Regression suite for the fleet audit 2026-11-13 (design-parity-01, kailos-v1-02, nexarena-v1-01,
// nexarena-v4-01, drift-frontend-01). Identical in every app: it only uses props common to all
// DataList variants. jsdom has no layout, so it asserts the responsive CONTRACT (container-query
// classes, which columns reach the card), not pixels; pixels are covered by `bun run qa:visual`.

interface Row {
  id: string;
  name: string;
  email: string;
  status: string;
  total: string;
}

const ROWS: Row[] = [
  { id: "1", name: "Ana", email: "ana@example.com", status: "Pago", total: "R$ 10,00" },
  { id: "2", name: "Bruno", email: "bruno@example.com", status: "Aberto", total: "R$ 20,00" },
];

const COLUMNS: DataListColumn<Row>[] = [
  { id: "name", header: "Nome", role: "primary", cell: (row) => row.name },
  { id: "email", header: "E-mail", role: "secondary", cell: (row) => row.email },
  { id: "status", header: "Status", role: "badge", cell: (row) => row.status },
  { id: "total", header: "Total", cell: (row) => row.total },
];

/** The card stack of the default variant, whatever column-count tier hides it on wide lists. */
const CARDS = ".space-y-3[class*='/main:hidden']";

function tableBoxOf(container: HTMLElement) {
  return container.querySelector("table")!.closest("[data-slot='table-container']")!.parentElement!;
}

function listProps(overrides: Partial<DataListProps<Row>> = {}): DataListProps<Row> {
  return {
    items: ROWS,
    columns: COLUMNS,
    getRowId: (row) => row.id,
    isLoading: false,
    isFetching: false,
    total: ROWS.length,
    page: 1,
    pageSize: 20,
    pageCount: 1,
    onPageChange: vi.fn(),
    emptyTitle: "Nada cadastrado.",
    ...overrides,
  };
}

describe("DataList responsive contract", () => {
  it("switches table and cards by the list's own width, never by the viewport", () => {
    const { container } = render(<DataList {...listProps()} />);

    // The list declares itself the `main` container so `@…/main:` works even inside dialogs.
    expect(container.querySelector(".\\@container\\/main")).not.toBeNull();
    const tableBox = tableBoxOf(container);
    expect(tableBox.className).toContain("@2xl/main:block");
    expect(tableBox.className).not.toMatch(/(^|\s)md:block/);

    const cardsBox = screen.getAllByText("Ana")[1]!.closest(".space-y-3")!;
    expect(cardsBox.className).toContain("@2xl/main:hidden");
    expect(cardsBox.className).not.toMatch(/(^|\s)md:hidden/);
  });

  // Regression 2026-11-16 (kailos Gamificação): a fixed 48rem threshold turned a 3-column ranking
  // inside a dialog into a stack of cards even on a PC. Short tables switch earlier; wide ones keep 48rem.
  it("picks the table width threshold by how many columns the table draws", () => {
    const tierOf = (columns: DataListColumn<Row>[], actions = false) => {
      const { container, unmount } = render(
        <StaticDataList
          items={ROWS}
          columns={columns}
          getRowId={(row) => row.id}
          actions={
            actions ? [{ id: "delete", label: "Excluir", icon: LuTrash2, onSelect: vi.fn() }] : []
          }
          emptyTitle="Sem ranking no período."
        />
      );
      const table = tableBoxOf(container).className.match(/@(\w+)\/main:block/)![1];
      const cards = container.querySelector(CARDS)!.className.match(/@(\w+)\/main:hidden/)![1];
      unmount();
      return { table, cards };
    };

    expect(tierOf(COLUMNS.slice(0, 2))).toEqual({ table: "sm", cards: "sm" });
    expect(tierOf(COLUMNS.slice(0, 3))).toEqual({ table: "md", cards: "md" });
    expect(tierOf(COLUMNS)).toEqual({ table: "2xl", cards: "2xl" });
    // The actions column counts: 4 data columns + actions is a wide table.
    expect(tierOf(COLUMNS, true)).toEqual({ table: "3xl", cards: "3xl" });
  });

  it("shows every value column (Total, Status) in the card, never only in the table", () => {
    const { container } = render(<DataList {...listProps()} />);
    const cards = container.querySelector(CARDS)!;

    expect(cards.textContent).toContain("R$ 10,00");
    expect(cards.textContent).toContain("Pago");
    expect(cards.textContent).toContain("ana@example.com");
  });

  it("wraps free-text cells but keeps value cells on one line", () => {
    const { container } = render(<DataList {...listProps()} />);
    const cells = container.querySelectorAll("tbody tr:first-child td");

    expect(cells[0]!.className).toContain("whitespace-normal");
    expect(cells[1]!.className).toContain("whitespace-normal");
    expect(cells[3]!.className).not.toContain("whitespace-normal");
  });

  it("lets a free-text column that truncates itself stay on one line", () => {
    const columns = COLUMNS.map((column) =>
      column.id === "email" ? { ...column, className: "truncate" } : column
    );
    const { container } = render(<DataList {...listProps({ columns })} />);
    const email = container.querySelectorAll("tbody tr:first-child td")[1]!;

    // akmeo ai-budgets (audit 2026-11-30): the wrap classes sat next to `truncate` and the slug
    // wrapped onto 3 lines. The width box stays, so the ellipsis has something to cut against.
    expect(email.className).toContain("truncate");
    expect(email.className).toContain("max-w-[22rem]");
    expect(email.className).not.toContain("whitespace-normal");
    expect(email.className).not.toContain("overflow-wrap");
  });

  it("keeps the card title readable next to a wide badge", () => {
    const { container } = render(<DataList {...listProps()} />);
    const badgeBox = container.querySelector(`${CARDS} .max-w-\\[60\\%\\]`);

    expect(badgeBox).not.toBeNull();
    expect(badgeBox!.className).toContain("min-w-0");
  });

  it("lets the card's secondary line wrap to two lines instead of truncating to one", () => {
    const { container } = render(<DataList {...listProps()} />);
    const cards = container.querySelector(CARDS)!;
    const secondary = [...cards.querySelectorAll("div")].find(
      (el) => el.textContent === "ana@example.com" && el.children.length === 0
    )!;

    // Free-text secondary lines (address, e-mail, notes) keep their second line; the title stays truncate.
    expect(secondary.className).toContain("line-clamp-2");
    expect(secondary.className).not.toContain("truncate");
  });

  // User request 2026-11-30 (Marcelo's Pendências screenshots): a card row whose value is a
  // control ("Ações | [Publicar]", "Onde está | [Na loja]") left the label stuck to the top.
  // The slots are the contract of the visual QA check `label-control-misaligned`.
  it("centres the card's label on its value and exposes the row slots", () => {
    const { container } = render(<DataList {...listProps()} />);
    const row = container.querySelector(`${CARDS} [data-slot='data-list-meta-row']`)!;

    expect(row.parentElement!.tagName).toBe("DL");
    expect(row.parentElement!.className).toContain("items-center");
    expect(row.querySelector("[data-slot='data-list-meta-label']")!.textContent).toBe("Total");
    const value = row.querySelector("[data-slot='data-list-meta-value']")!;
    expect(value.textContent).toBe("R$ 10,00");
    expect(value.className).toContain("truncate");
  });

  it("sizes the grid variant by the list width instead of the viewport", () => {
    const { container } = render(<DataList {...listProps({ variant: "grid" })} />);
    const grid = container.querySelector(".grid.gap-4")!;

    expect(grid.className).toContain("auto-fill");
    expect(grid.className).not.toMatch(/(^|\s)(sm|xl):grid-cols/);
  });
});

describe("DataList shared behaviour", () => {
  it("shows the error block with retry only when there is nothing to show", () => {
    const refetch = vi.fn();
    const { rerender } = render(
      <DataList
        {...listProps({ items: [], total: 0, isError: true, error: new Error("x"), refetch })}
      />
    );

    expect(screen.getByRole("alert")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(refetch).toHaveBeenCalledTimes(1);

    // A failed background refetch must not wipe the rows already on screen.
    rerender(<DataList {...listProps({ isError: true, error: new Error("x"), refetch })} />);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getAllByText("Ana").length).toBeGreaterThan(0);
  });

  it("disables an action with its reason as title and does not fire it", () => {
    const onSelect = vi.fn();
    render(
      <DataList
        {...listProps({
          actions: [
            {
              id: "delete",
              label: "Excluir",
              icon: LuTrash2,
              onSelect,
              disabledReason: (row: Row) => (row.id === "1" ? "Já entregue" : undefined),
            },
          ],
        })}
      />
    );

    const [first] = screen.getAllByRole("button", { name: "Excluir" });
    expect((first as HTMLButtonElement).disabled).toBe(true);
    expect(first!.closest("span")!.getAttribute("title")).toBe("Já entregue");
    fireEvent.click(first!);
    expect(onSelect).not.toHaveBeenCalled();
  });

  // User request 2026-11-30 (Campanhas > Envios): the whole list "blinked" at the end of the
  // scroll because fetching the NEXT page dimmed (and click-locked) the rows already loaded.
  describe("dimming", () => {
    const busyBox = (container: HTMLElement) => container.querySelector("[aria-busy]")!;
    const infinite = { hasNextPage: true, isFetchingNextPage: true, fetchNextPage: vi.fn() };

    it("never dims the loaded rows while the next page is being fetched", () => {
      const { container } = render(<DataList {...listProps({ isFetching: true, infinite })} />);

      expect(busyBox(container).getAttribute("aria-busy")).toBe("false");
      expect(busyBox(container).className).not.toContain("opacity-60");
      expect(busyBox(container).className).not.toContain("pointer-events-none");
    });

    it("dims the previous page while a page/filter/sort change is loading", () => {
      const { container } = render(<DataList {...listProps({ isFetching: true })} />);

      expect(busyBox(container).getAttribute("aria-busy")).toBe("true");
      expect(busyBox(container).className).toContain("opacity-60");
    });

    it("does not dim on a background refetch of the same page", () => {
      const { container } = render(
        <DataList {...listProps({ isFetching: true, isPlaceholderData: false })} />
      );

      expect(busyBox(container).getAttribute("aria-busy")).toBe("false");
    });
  });

  it("selects rows without opening them", () => {
    const onToggle = vi.fn();
    const onRowClick = vi.fn();
    render(
      <DataList
        {...listProps({
          onRowClick,
          selection: { selectedIds: new Set<string>(), onToggle, label: (row: Row) => row.name },
        })}
      />
    );

    fireEvent.click(screen.getAllByRole("checkbox", { name: "Selecionar Ana" })[0]!);
    expect(onToggle).toHaveBeenCalledWith("1");
    expect(onRowClick).not.toHaveBeenCalled();
  });
});
