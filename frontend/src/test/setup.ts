import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// jsdom has no `matchMedia`; the shell (sidebar, MobileBottomNav's soft-keyboard check on focusin)
// calls it, and a focused input in a route test threw "window.matchMedia is not a function"
// (nexarena check.sh 2026-12-01). Guarded: `@vitest-environment node` specs have no window.
if (typeof window !== "undefined" && !window.matchMedia) {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
}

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
