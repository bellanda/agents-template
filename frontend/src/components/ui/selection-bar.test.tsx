/**
 * SelectionBar (shared widget, byte-identical across the fleet): hidden until the 1st mark, the
 * select-all wording (page, whole filter, cap), the "Mais" list that closes before the action
 * runs, clear, a disabled action and its reason, the live region and the measured height. jsdom has no container queries: both "Mais" renderings
 * (narrow and wide) are in the DOM, each with its own count.
 * Self-contained jsdom stubs (`matchMedia`): the fleet's test setups differ.
 */
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import type { ComponentType } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  SelectionBar,
  SelectionBarHost,
  type SelectionBarAction,
  type SelectionBarProps,
  type SelectionBarSelection,
} from "./selection-bar";

const Icon: ComponentType<{ className?: string }> = () => <svg aria-hidden />;

function selectionOf(count: number, allOnPageSelected = false): SelectionBarSelection {
  return { count, allOnPageSelected, togglePage: vi.fn(), clear: vi.fn() };
}

function actionsOf(total: number, overrides: Partial<SelectionBarAction> = {}) {
  return Array.from({ length: total }, (_, index) => ({
    id: `action-${index}`,
    label: `Ação ${index + 1}`,
    icon: Icon,
    onSelect: vi.fn(),
    description: `Descrição ${index + 1}`,
    ...(index === total - 1 ? overrides : {}),
  }));
}

function mount(props: Partial<SelectionBarProps> = {}) {
  const full: SelectionBarProps = {
    selection: selectionOf(1),
    pageItemCount: 24,
    actions: actionsOf(2),
    ...props,
  };
  render(<SelectionBar {...full} />);
  return full;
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
beforeEach(() => stubPointer(false));
afterEach(() => {
  window.matchMedia = originalMatchMedia;
});

describe("SelectionBar", () => {
  it("renders nothing at 0 and rises with the count at 1", () => {
    const { rerender } = render(
      <SelectionBar selection={selectionOf(0)} pageItemCount={24} actions={actionsOf(2)} />
    );
    expect(screen.queryByRole("region", { name: "Seleção" })).toBeNull();
    expect(screen.queryByText(/Selecionar/)).toBeNull();

    rerender(<SelectionBar selection={selectionOf(1)} pageItemCount={24} actions={actionsOf(2)} />);
    const bar = screen.getByRole("region", { name: "Seleção" });
    expect(bar.hasAttribute("data-selection-bar")).toBe(true);
    expect(within(bar).getByText("1 selecionado")).toBeTruthy();
  });

  it("offers the page by its real reach, and nothing once the page is marked", () => {
    const { selection } = mount({ scopeLabel: "carregados" });
    fireEvent.click(screen.getByRole("button", { name: "Selecionar os 24 carregados" }));
    expect(selection.togglePage).toHaveBeenCalledOnce();
  });

  it("hides the page offer when every item on screen is marked", () => {
    mount({ selection: selectionOf(24, true) });
    expect(screen.getByText("24 selecionados")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Selecionar/ })).toBeNull();
  });

  it("offers the whole filter when it has more than the page", () => {
    const selectAll = vi.fn();
    mount({
      selection: selectionOf(3),
      allMatching: { count: 1312, selectAll, isFetching: false },
    });
    fireEvent.click(screen.getByRole("button", { name: "Selecionar todos os 1.312" }));
    expect(selectAll).toHaveBeenCalledOnce();
    expect(screen.queryByRole("button", { name: /desta página/ })).toBeNull();
  });

  it("locks the whole-filter offer while its pages load", () => {
    mount({ allMatching: { count: 312, selectAll: vi.fn(), isFetching: true } });
    const offer = screen.getByRole("button", { name: "Selecionar todos os 312" });
    expect((offer as HTMLButtonElement).disabled).toBe(true);
  });

  it("says the cap in the offer, and 'máximo por vez' once the cap is reached", () => {
    const allMatching = { count: 3500, selectAll: vi.fn(), isFetching: false };
    const { rerender } = render(
      <SelectionBar
        selection={selectionOf(1)}
        pageItemCount={20}
        maxSelected={2000}
        allMatching={allMatching}
        actions={actionsOf(1)}
      />
    );
    expect(
      screen.getByRole("button", { name: "Selecionar os primeiros 2.000 de 3.500" })
    ).toBeTruthy();

    rerender(
      <SelectionBar
        selection={selectionOf(2000)}
        pageItemCount={20}
        maxSelected={2000}
        allMatching={allMatching}
        actions={actionsOf(1)}
      />
    );
    expect(screen.getByText("2.000 de 3.500 selecionados: máximo por vez")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Selecionar/ })).toBeNull();
  });

  it("marks the first ones when the page alone is over the cap", () => {
    mount({ pageItemCount: 250, maxSelected: 200 });
    expect(screen.getByRole("button", { name: "Selecionar os primeiros 200" })).toBeTruthy();
  });

  it("has no 'Mais' while every action has a button on the narrow bar", () => {
    mount({ actions: actionsOf(2) });
    expect(screen.queryByRole("button", { name: /^Mais/ })).toBeNull();
  });

  it("'Mais (N)' lists ALL actions and closes before the chosen one runs", () => {
    const actions = actionsOf(6);
    let wasListOpenWhenRun: boolean | null = null;
    actions[5]!.onSelect = vi.fn(() => {
      wasListOpenWhenRun = screen.queryByRole("dialog") !== null;
    });
    mount({ selection: selectionOf(3), actions });
    // Narrow: 6 - 2 buttons; wide: 6 - 4 buttons.
    expect(screen.getByRole("button", { name: "Mais (4)" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Mais (2)" }));

    const list = within(screen.getByRole("dialog"));
    expect(list.getAllByRole("listitem")).toHaveLength(6);
    expect(list.getByText("Descrição 1")).toBeTruthy();
    fireEvent.click(list.getByRole("button", { name: /Ação 6/ }));

    expect(actions[5]!.onSelect).toHaveBeenCalledOnce();
    expect(wasListOpenWhenRun).toBe(false);
  });

  it("clears from the X", () => {
    const { selection } = mount();
    fireEvent.click(screen.getByRole("button", { name: "Limpar seleção" }));
    expect(selection.clear).toHaveBeenCalledOnce();
  });

  it("a button carries the description as title and aria-description", () => {
    mount();
    const button = screen.getByRole("button", { name: "Ação 1" });
    expect(button.getAttribute("title")).toBe("Descrição 1");
    expect(button.getAttribute("aria-description")).toBe("Descrição 1");
  });

  it("a disabled action without a reason is a plain disabled button", () => {
    const actions = actionsOf(2, { disabled: true, description: undefined });
    mount({ actions });
    const inline = screen.getByRole("button", { name: "Ação 2" }) as HTMLButtonElement;
    expect(inline.disabled).toBe(true);
    fireEvent.click(inline);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(actions[1]!.onSelect).not.toHaveBeenCalled();
  });

  it("a disabled action with a reason does not run: the tap opens the list that shows why", () => {
    const actions = actionsOf(3, { disabled: true, description: "Nenhum está em estoque" });
    mount({ actions });
    const inline = screen.getByRole("button", { name: "Ação 3" });
    expect(inline.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(inline);

    expect(within(screen.getByRole("dialog")).getByText("Nenhum está em estoque")).toBeTruthy();
    const inList = within(screen.getByRole("dialog")).getByRole("button", { name: /Ação 3/ });
    expect((inList as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(inList);
    expect(actions[2]!.onSelect).not.toHaveBeenCalled();
  });

  it("hides while the soft keyboard is open (text field focused on a touch screen)", () => {
    stubPointer(true);
    render(
      <>
        <input aria-label="busca" />
        <SelectionBar selection={selectionOf(2)} pageItemCount={24} actions={actionsOf(1)} />
      </>
    );
    expect(screen.getByRole("region", { name: "Seleção" })).toBeTruthy();
    act(() => screen.getByLabelText("busca").focus());
    expect(screen.queryByRole("region", { name: "Seleção" })).toBeNull();
    act(() => screen.getByLabelText("busca").blur());
    expect(screen.getByRole("region", { name: "Seleção" })).toBeTruthy();
  });

  it("announces the count in the host's persistent live region and clears it at 0", () => {
    const props = { pageItemCount: 24, actions: actionsOf(1) };
    const { rerender } = render(
      <>
        <SelectionBarHost />
        <SelectionBar selection={selectionOf(0)} {...props} />
      </>
    );
    const region = document.querySelector("[data-selection-bar-live]")!;
    expect(region.getAttribute("aria-live")).toBe("polite");
    expect(region.textContent).toBe("");
    const withCount = (count: number) => (
      <>
        <SelectionBarHost />
        <SelectionBar selection={selectionOf(count)} {...props} />
      </>
    );
    rerender(withCount(1));
    expect(region.textContent).toBe("1 selecionado");
    rerender(withCount(3));
    expect(region.textContent).toBe("3 selecionados");
    rerender(withCount(0));
    expect(region.textContent).toBe("");
  });

  it("writes its real height into --selection-bar-h and removes it when it leaves", () => {
    let notifyResize: () => void = () => {};
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: () => void) {
          notifyResize = callback;
        }
        observe() {}
        disconnect() {}
      }
    );
    const { unmount } = render(
      <SelectionBar selection={selectionOf(1)} pageItemCount={24} actions={actionsOf(1)} />
    );
    const bar = screen.getByRole("region", { name: "Seleção" });
    Object.defineProperty(bar, "offsetHeight", { value: 132 });
    notifyResize();
    const rootStyle = document.documentElement.style;
    expect(rootStyle.getPropertyValue("--selection-bar-h")).toBe("calc(132px + 1.25rem)");
    unmount();
    expect(rootStyle.getPropertyValue("--selection-bar-h")).toBe("");
    vi.unstubAllGlobals();
  });

  it("styles a destructive action as destructive", () => {
    mount({ actions: actionsOf(2, { destructive: true }) });
    const remove = screen.getByRole("button", { name: "Ação 2" });
    expect(remove.getAttribute("data-variant")).toBe("destructive");
  });
});
