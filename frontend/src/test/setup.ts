import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// jsdom gaps hit by cmdk/Radix (command palette, dialogs, tooltips): no `scrollIntoView`, no
// `ResizeObserver`. Same stubs as the other fleet apps (padrão da frota, 2026-11-24).
if (typeof Element !== "undefined" && !Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = () => {};
}
if (!("ResizeObserver" in globalThis)) {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
}

// Without vitest `globals`, Testing Library does not auto-clean between tests.
afterEach(() => {
  cleanup();
});
