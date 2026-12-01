import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { FilterChips, MAX_CHIP_OPTIONS, type FilterChipOption } from "./filter-chips";

const REASONS: FilterChipOption[] = [
  { value: "pediu_retorno", label: "Pediu retorno", count: 1211 },
  { value: "compra_futura", label: "Compra futura", count: 7 },
];

describe("FilterChips", () => {
  it("offers 'all' first and every option with its pt-BR count", () => {
    render(
      <FilterChips
        label="Motivo"
        value={undefined}
        onValueChange={vi.fn()}
        options={REASONS}
        allCount={1218}
      />
    );

    const chips = within(screen.getByRole("radiogroup", { name: "Motivo" })).getAllByRole("radio");
    expect(chips.map((chip) => chip.textContent)).toEqual([
      "Todos1.218",
      "Pediu retorno1.211",
      "Compra futura7",
    ]);
    expect(chips[0]!.getAttribute("aria-checked")).toBe("true");
  });

  it("picks an option, and clears the filter from 'all' or from the pressed chip", () => {
    const onValueChange = vi.fn();
    render(
      <FilterChips
        label="Motivo"
        value="pediu_retorno"
        onValueChange={onValueChange}
        options={REASONS}
      />
    );

    fireEvent.click(screen.getByRole("radio", { name: /Compra futura/ }));
    expect(onValueChange).toHaveBeenLastCalledWith("compra_futura");

    fireEvent.click(screen.getByRole("radio", { name: /Todos/ }));
    expect(onValueChange).toHaveBeenLastCalledWith(undefined);

    fireEvent.click(screen.getByRole("radio", { name: /Pediu retorno/ }));
    expect(onValueChange).toHaveBeenLastCalledWith(undefined);
  });

  it("always mounts the Select form, named after the filter", () => {
    render(
      <FilterChips label="Motivo" value="compra_futura" onValueChange={vi.fn()} options={REASONS} />
    );

    // The narrow form is the same control: CSS picks one, so both must carry the current value.
    const select = screen.getByRole("combobox", { name: "Motivo" });
    expect(select.textContent).toContain("Motivo:");
    expect(select.textContent).toContain("Compra futura");
  });

  it("labels itself on a stacked filters surface instead of needing a ToolbarFilter", () => {
    const { container } = render(
      <div data-toolbar-surface="stacked">
        <FilterChips label="Motivo" value={undefined} onValueChange={vi.fn()} options={REASONS} />
      </div>
    );

    // promoservice 2026-11-30: wrapped in ToolbarFilter the name showed twice ("Status" above +
    // "Status: Todos" inside); bare, the harness saw an unlabeled field. The piece owns its label.
    const root = container.querySelector("[data-slot=filter-chips]")!;
    const visibleLabel = root.querySelector("[data-slot=filter-chips-label]")!;
    expect(visibleLabel.textContent).toBe("Motivo");
    expect(visibleLabel.className).toContain("in-data-[toolbar-surface=stacked]:block");
    expect(visibleLabel.className.split(" ")).toContain("hidden");

    const prefix = screen.getByRole("combobox", { name: "Motivo" }).querySelector("span > span")!;
    expect(prefix.textContent).toBe("Motivo:");
    expect(prefix.className).toContain("in-data-[toolbar-surface=stacked]:hidden");
  });

  it("with the label above, names each group on the page and drops the Select prefix", () => {
    render(
      <>
        <FilterChips
          label="Onde está"
          labelPlacement="above"
          value={undefined}
          onValueChange={vi.fn()}
          options={[{ value: "patio", label: "Pátio", count: 3 }]}
          allCount={5}
        />
        <FilterChips
          label="Serviço"
          labelPlacement="above"
          value={undefined}
          onValueChange={vi.fn()}
          options={[{ value: "fazendo", label: "Fazendo", count: 2 }]}
          allCount={5}
        />
      </>
    );

    // kailos Pendências > Preparação (revisão independente 2026-12-01): two grids, both starting
    // with "Todos 5", and nothing on tablet/desktop saying which was which.
    expect(screen.getByText("Onde está")).toBeTruthy();
    expect(screen.getByText("Serviço")).toBeTruthy();
    expect(screen.getByRole("radiogroup", { name: "Onde está" })).toBeTruthy();
    // The name is already above: "Serviço: Todos" inside the Select would print it twice.
    expect(screen.getByRole("combobox", { name: "Serviço" }).textContent).not.toContain("Serviço");
    expect(screen.getByRole("combobox", { name: "Onde está" }).textContent).toContain("Todos");
  });

  it("drops the chips when there are more choices than two rows can hold", () => {
    const many = Array.from({ length: MAX_CHIP_OPTIONS }, (_, index) => ({
      value: `option-${index}`,
      label: `Opção ${index}`,
    }));
    render(<FilterChips label="Etapa" value={undefined} onValueChange={vi.fn()} options={many} />);

    // "all" + MAX options is one past the limit: only the Select is left, never a third row.
    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.getByRole("combobox", { name: "Etapa" })).toBeTruthy();
  });
});
