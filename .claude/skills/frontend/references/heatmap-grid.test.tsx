import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { HeatmapGrid } from "./heatmap-grid";

const DAYS = ["Dom", "Seg"];
const HOURS = ["00h", "01h", "02h"];
const VALUES = [
  [0, 4, 0],
  [8, 0, 2],
];
const formatLeads = (value: number) => `${value} lead(s)`;

function renderGrid(values: number[][] = VALUES, rowLabels: string[] = DAYS) {
  return render(
    <HeatmapGrid
      label="Leads por dia × hora"
      values={values}
      rowLabels={rowLabels}
      columnLabels={HOURS}
      formatValue={formatLeads}
    />
  );
}

describe("HeatmapGrid", () => {
  it("draws one labelled cell per row × column", () => {
    renderGrid();

    expect(screen.getAllByRole("img")).toHaveLength(DAYS.length * HOURS.length);
    expect(screen.getByRole("img", { name: "Seg 00h: 8 lead(s)" })).toBeTruthy();
    expect(screen.getByRole("img", { name: "Dom 02h: 0 lead(s)" })).toBeTruthy();
  });

  it("scales the intensity to the peak and keeps empty cells empty", () => {
    renderGrid();
    const level = (name: string) => screen.getByRole("img", { name }).getAttribute("data-level");

    expect(level("Seg 00h: 8 lead(s)")).toBe("100");
    expect(level("Dom 01h: 4 lead(s)")).toBe("50");
    expect(level("Dom 00h: 0 lead(s)")).toBe("0");
    // A small value next to a big peak still has to be visible.
    expect(Number(level("Seg 02h: 2 lead(s)"))).toBeGreaterThan(0);
  });

  it("reads out the peak by default and the pointed cell on hover or tap", () => {
    renderGrid();
    expect(screen.getByText("Pico: Seg 00h: 8 lead(s)")).toBeTruthy();

    // Tap is the only pointer a phone has: the readout must not depend on hover.
    fireEvent.click(screen.getByRole("img", { name: "Dom 01h: 4 lead(s)" }));
    expect(screen.getByText("Dom 01h: 4 lead(s)")).toBeTruthy();
  });

  it("keeps the readout silent for screen readers while the pointer crosses the grid", () => {
    renderGrid();

    // Revisão independente 2026-12-01: as a live region it announced every hovered cell.
    fireEvent.mouseOver(screen.getByRole("img", { name: "Dom 01h: 4 lead(s)" }));
    const readout = screen.getByText("Dom 01h: 4 lead(s)");
    expect(readout.getAttribute("aria-live")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("draws every row when two of them share a label", () => {
    // Two weeks of the same weekday: keyed by label, the second "Seg" collided with the first.
    renderGrid(
      [
        [1, 0, 0],
        [0, 5, 0],
      ],
      ["Seg", "Seg"]
    );

    expect(screen.getAllByRole("img")).toHaveLength(2 * HOURS.length);
    expect(screen.getByRole("img", { name: "Seg 00h: 1 lead(s)" })).toBeTruthy();
    expect(screen.getByRole("img", { name: "Seg 01h: 5 lead(s)" })).toBeTruthy();
  });

  it("says so when the period has no data", () => {
    renderGrid([
      [0, 0, 0],
      [0, 0, 0],
    ]);

    expect(screen.getByText("Sem dados no período")).toBeTruthy();
  });
});
