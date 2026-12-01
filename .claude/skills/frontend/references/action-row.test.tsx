import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ActionRow } from "./action-row";

// Fleet rule 2026-11-30 (gate `frontend` item 10b): sibling action buttons share the row equally
// on phones (max 2 per row, the primary / an odd last one takes the full row) and go back to
// content width, right-aligned, on wide containers. jsdom has no layout, so this asserts the
// STRUCTURE the CSS hangs on; the pixels (equal width/height at 390px) are measured by the
// visual QA check `action-row-uneven`. Identical in every app.

function renderRow(showThird = false) {
  return render(
    <ActionRow primary={<button type="button">Enviar para aprovação</button>}>
      <button type="button">Imprimir</button>
      <button type="button">Adicionar serviço</button>
      {showThird && <button type="button">Exportar</button>}
    </ActionRow>
  );
}

describe("ActionRow", () => {
  it("exposes the slot the visual QA check looks for", () => {
    const { container } = renderRow();

    expect(container.querySelectorAll("[data-slot='action-row']")).toHaveLength(1);
  });

  it("lays the secondary actions out two per row, as direct children of the grid", () => {
    const { container } = renderRow();
    const grid = container.querySelector("[data-slot='action-row-secondary']")!;

    expect(grid.className).toContain("grid-cols-2");
    expect([...grid.children].map((child) => child.textContent)).toEqual([
      "Imprimir",
      "Adicionar serviço",
    ]);
    // An odd last action spans the row by CSS, so a conditional third button needs no prop.
    expect(grid.className).toContain("[&>*:nth-child(odd):last-child]:col-span-full");
  });

  it("puts the primary action last, alone on its own full-width row", () => {
    const { container } = renderRow();
    const row = container.querySelector("[data-slot='action-row']")!;
    const primary = container.querySelector("[data-slot='action-row-primary']")!;

    expect(row.lastElementChild).toBe(primary);
    expect(primary.children).toHaveLength(1);
    expect(primary.className).toContain("grid");
    expect(primary.className).not.toContain("grid-cols-2");
    expect(primary.contains(screen.getByRole("button", { name: "Enviar para aprovação" }))).toBe(
      true
    );
  });

  it("goes back to content width, right-aligned, by CONTAINER width (never the viewport)", () => {
    const { container } = renderRow();
    const row = container.querySelector("[data-slot='action-row']")!;
    const wrappers = [...row.children];

    expect(row.className).toContain("@xl:flex-row");
    expect(row.className).toContain("@xl:justify-end");
    expect(row.className).not.toMatch(/(^|\s)(sm|md|lg|xl):/);
    // The wrappers dissolve so every button becomes a flex item of the row itself.
    for (const wrapper of wrappers) expect(wrapper.className).toContain("@xl:contents");
  });

  it("gives every button the same height rule in both forms", () => {
    const { container } = renderRow(true);
    const wrappers = [...container.querySelector("[data-slot='action-row']")!.children];

    for (const wrapper of wrappers) {
      expect(wrapper.className).toContain("[&>*]:min-h-10");
      expect(wrapper.className).toContain("@xl:[&>*]:h-9");
    }
  });

  it("renders no primary wrapper and no empty gap when a side is missing", () => {
    const onlySecondary = render(
      <ActionRow>
        <button type="button">Imprimir</button>
      </ActionRow>
    );
    expect(onlySecondary.container.querySelector("[data-slot='action-row-primary']")).toBeNull();
    onlySecondary.unmount();

    const onlyPrimary = render(<ActionRow primary={<button type="button">Salvar</button>} />);
    const secondary = onlyPrimary.container.querySelector("[data-slot='action-row-secondary']")!;
    expect(secondary.children).toHaveLength(0);
    expect(secondary.className).toContain("empty:hidden");
  });
});
