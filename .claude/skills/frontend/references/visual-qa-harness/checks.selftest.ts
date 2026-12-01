/**
 * Self-test of the visual QA harness (2026-11-30). Each check added after the phone review of
 * that day is proven on a minimal reproduction of the real bug AND on the correct layout next to
 * it, so a check can neither go blind nor start crying wolf. Also covers the warning ratchet.
 * Run: `bun run qa:visual:selftest` (own config `selftest.config.ts`: no dev server, ~5 s).
 */
import { expect, test, type Page } from "@playwright/test";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { MAX_FINDINGS_PER_KIND, runChecks, type Finding } from "./checks";
import {
  emulateCoarsePointer,
  hideFixedBottomChrome,
  measureAnchorOffsets,
  measureFiltersDialog,
  restoreFixedBottomChrome,
  shootFindingsBelowCapture,
  type ShotTarget,
} from "./overlay-states";
import {
  clearPreviousRun,
  compareWithBaseline,
  rebuildBaseline,
  TODO_REASON,
  type RunPart,
  type WarningsBaseline,
} from "./warnings-baseline";

const VIEWPORT_META = `<meta name="viewport" content="width=device-width, initial-scale=1" />`;
const BASE_CSS = `
  * { box-sizing: border-box; }
  body { margin: 0; padding: 16px; font: 14px sans-serif; }
  button, select, input { font: inherit; height: 40px; }
  .card { border: 1px solid #999; border-radius: 8px; padding: 12px; }
  .chip { padding: 0 12px; border-radius: 999px; white-space: nowrap; }
  .dialog { position: fixed; inset: 24px 16px; background: #fff; border: 1px solid #333; }
  .dialog-body { padding: 16px; overflow-y: auto; }
  label { display: block; margin-top: 12px; }
  /* What Tailwind's \`sr-only\` computes to, under a name the checks cannot match by class. */
  .visually-hidden { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px;
    overflow: hidden; clip-path: inset(50%); white-space: nowrap; border-width: 0; }
`;
// Worst-case filter chips: 10 options, 4-digit counts (the Bolsão block of 2026-11-30).
const CHIP_LABELS = [
  "Todos 1.234",
  "Sem dono 1.087",
  "Aguardando retorno 2.310",
  "Em negociação 1.004",
  "Visita marcada 1.560",
  "Proposta enviada 1.999",
  "Financiamento 3.021",
  "Perdidos 4.100",
  "Vendidos 1.432",
  "Arquivados 9.999",
];
const chips = CHIP_LABELS.map(
  (label, index) => `<button class="chip" aria-pressed="${index === 0}">${label}</button>`
).join("");
const HEATMAP_CELLS = Array.from({ length: 7 * 4 }, (_, index) => `<div>${index}</div>`).join("");

async function kindsFiredOn(page: Page, body: string): Promise<string[]> {
  // Without the viewport meta, phone emulation lays the page out 980px wide and nothing wraps.
  await page.setContent(`${VIEWPORT_META}<style>${BASE_CSS}</style>${body}`);
  const findings = await runChecks(page, "selftest", "mobile", true);
  return findings.map((finding) => finding.kind);
}

test.describe("ragged-control-wrap", () => {
  test("fires once on content-width chips wrapping into uneven rows", async ({ page }) => {
    const kinds = await kindsFiredOn(
      page,
      `<div style="display:flex;flex-wrap:wrap;gap:8px">${chips}</div>`
    );
    expect(kinds.filter((kind) => kind === "ragged-control-wrap")).toHaveLength(1);
    // One block, one report: the sibling-button warnings stay out of it.
    expect(kinds).not.toContain("uneven-wrapped-buttons");
    expect(kinds).not.toContain("uneven-sibling-buttons");
  });

  test("stays quiet on a grid of equal columns", async ({ page }) => {
    const kinds = await kindsFiredOn(
      page,
      // `minmax(0, 1fr)`: a bare `1fr` grows with the longest chip and the columns stop being equal.
      `<style>.chip { overflow: hidden; text-overflow: ellipsis; }</style>
       <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px">${chips}</div>`
    );
    expect(kinds).not.toContain("ragged-control-wrap");
  });

  test("stays quiet on a fixed-track grid mixing static cells and controls", async ({ page }) => {
    // kailos VehiclePortalStrip (2026-11-30): row 0 holds static `<span role="img">` cells, and
    // the buttons of row 1 sit under them. Every item is on the grid, so nothing is ragged.
    const cells = Array.from({ length: 12 }, (_, index) =>
      index % 3 === 0
        ? `<span role="img" aria-label="Fila" style="width:36px;height:36px"></span>`
        : `<button style="width:36px;height:36px;padding:0">P</button>`
    ).join("");
    const kinds = await kindsFiredOn(
      page,
      `<div style="display:grid;grid-template-columns:repeat(auto-fill,36px);gap:4px;width:200px">${cells}</div>`
    );
    expect(kinds).not.toContain("ragged-control-wrap");
  });

  test("stays quiet on one scrolling strip marked data-scroll-x", async ({ page }) => {
    const kinds = await kindsFiredOn(
      page,
      `<div data-scroll-x="filter chips" style="display:flex;gap:8px;overflow-x:auto">${chips}</div>`
    );
    expect(kinds).not.toContain("ragged-control-wrap");
    expect(kinds).not.toContain("unexpected-horizontal-scroll");
  });
});

test.describe("inner-overflow-clipped", () => {
  test("fires on a centred heatmap wider than its scrolling card", async ({ page }) => {
    // 7 fixed 60px columns (420px) centred in a ~330px card: the first columns are unreachable.
    const kinds = await kindsFiredOn(
      page,
      `<div class="card" style="display:flex;justify-content:center;overflow-x:auto">
         <div style="display:grid;grid-template-columns:repeat(7,60px);flex:none">${HEATMAP_CELLS}</div>
       </div>`
    );
    expect(kinds).toContain("inner-overflow-clipped");
  });

  test("stays quiet on a fluid grid heatmap", async ({ page }) => {
    const kinds = await kindsFiredOn(
      page,
      `<div class="card" style="overflow-x:auto">
         <div style="display:grid;grid-template-columns:repeat(7,minmax(0,1fr))">${HEATMAP_CELLS}</div>
       </div>`
    );
    expect(kinds).not.toContain("inner-overflow-clipped");
    expect(kinds).not.toContain("unexpected-horizontal-scroll");
  });

  test("a start-aligned strip that scrolls is reachable: only the undeclared-scroll warning", async ({
    page,
  }) => {
    const kinds = await kindsFiredOn(
      page,
      `<div class="card" style="overflow-x:auto">
         <div style="display:grid;grid-template-columns:repeat(7,60px);width:max-content">${HEATMAP_CELLS}</div>
       </div>`
    );
    expect(kinds).not.toContain("inner-overflow-clipped");
    expect(kinds).toContain("unexpected-horizontal-scroll");
  });
});

test.describe("nested-dialog", () => {
  const dialog = (attributes: string, text: string) =>
    `<div class="dialog" ${attributes}><div class="dialog-body">${text}</div></div>`;

  test("fires on a second modal dialog that is not a confirmation", async ({ page }) => {
    const kinds = await kindsFiredOn(
      page,
      dialog(`role="dialog" aria-modal="true"`, "Filtros") +
        dialog(`role="dialog" aria-modal="true"`, "Mais filtros")
    );
    expect(kinds).toContain("nested-dialog");
  });

  test("stays quiet on a confirmation over a dialog and on a declared hub", async ({ page }) => {
    const confirmation = await kindsFiredOn(
      page,
      dialog(`role="dialog" aria-modal="true"`, "Editar") +
        dialog(`role="alertdialog" aria-modal="true"`, "Excluir?")
    );
    expect(confirmation).not.toContain("nested-dialog");
    const hub = await kindsFiredOn(
      page,
      dialog(`role="dialog" aria-modal="true" data-nested-ok`, "Configurações") +
        dialog(`role="dialog" aria-modal="true"`, "Editar equipe")
    );
    expect(hub).not.toContain("nested-dialog");
  });
});

test.describe("filter-dialog-uneven", () => {
  const filterDialog = (fields: string) =>
    `<div class="dialog" role="dialog" aria-modal="true" data-slot="form-dialog">
       <div class="dialog-body" data-slot="form-dialog-body">
         <div data-slot="list-toolbar-filters">${fields}</div>
       </div>
     </div>`;
  const field = (id: string, style: string) =>
    `<label for="${id}">Filtro ${id}</label><select id="${id}" style="${style}"><option>Todos</option></select>`;

  test("fires on fields left in inline flow with their desktop width", async ({ page }) => {
    const kinds = await kindsFiredOn(
      page,
      filterDialog(field("status", "width:160px") + field("origem", "width:224px"))
    );
    expect(kinds).toContain("filter-dialog-uneven");
  });

  test("fires on a label that does not start where its field starts", async ({ page }) => {
    const kinds = await kindsFiredOn(
      page,
      filterDialog(
        `<label for="status" style="text-align:center">Status</label>
         <select id="status" style="display:block;width:100%"><option>Todos</option></select>`
      )
    );
    expect(kinds).toContain("filter-dialog-uneven");
  });

  test("stays quiet on stacked full-width fields and on a horizontal toggle row", async ({
    page,
  }) => {
    const kinds = await kindsFiredOn(
      page,
      filterDialog(
        field("status", "display:block;width:100%") +
          field("origem", "display:block;width:100%") +
          `<div data-orientation="horizontal" style="display:flex;align-items:center;justify-content:space-between;margin-top:12px">
             <label for="so-meus" style="margin:0">Só os meus</label>
             <input id="so-meus" style="width:80px" />
           </div>`
      )
    );
    expect(kinds).not.toContain("filter-dialog-uneven");
  });
});

test.describe("filter surface: visible label and in-dialog section", () => {
  // The surface a ListToolbar INSIDE a dialog opens in place: no second dialog, no harness mark.
  const stackedSurface = (fields: string) =>
    `<div class="dialog" role="dialog" aria-modal="true" data-slot="form-dialog">
       <div class="dialog-body"><div data-toolbar-surface="stacked">${fields}</div></div>
     </div>`;
  const FULL_WIDTH_SELECT = `<select style="display:block;width:100%"><option>Todos os status</option></select>`;

  test("fires on a field with no visible label (aria-label or sr-only title only)", async ({
    page,
  }) => {
    const bare = await kindsFiredOn(
      page,
      stackedSurface(`<div aria-label="Status">${FULL_WIDTH_SELECT}</div>`)
    );
    expect(bare).toContain("filter-dialog-uneven");
    const hiddenTitle = await kindsFiredOn(
      page,
      stackedSurface(
        `<div data-slot="toolbar-filter"><div data-slot="field-title" class="visually-hidden">Status</div>${FULL_WIDTH_SELECT}</div>`
      )
    );
    expect(hiddenTitle).toContain("filter-dialog-uneven");
  });

  test("a FilterChips select is labelled by its own label only while that label is shown", async ({
    page,
  }) => {
    // Canonical `ui/filter-chips.tsx` markup: the sighted label is `aria-hidden` (both forms
    // carry `aria-label`) and `hidden` outside a stacked surface. Visibility is what counts.
    const filterChips = (labelDisplay: string) =>
      stackedSurface(
        `<div data-slot="filter-chips" style="display:flex;flex-direction:column;gap:6px">
           <span data-slot="filter-chips-label" aria-hidden="true" style="display:${labelDisplay};width:fit-content">Etapa</span>
           <select aria-label="Etapa" style="display:block;width:100%"><option>Todas</option></select>
         </div>`
      );
    expect(await kindsFiredOn(page, filterChips("none"))).toContain("filter-dialog-uneven");
    expect(await kindsFiredOn(page, filterChips("block"))).not.toContain("filter-dialog-uneven");
  });

  test("stays quiet on ToolbarFilter fields with a visible title, sort select included", async ({
    page,
  }) => {
    const labelled = (title: string) =>
      `<div data-slot="toolbar-filter" style="margin-top:12px"><div data-slot="field-title">${title}</div>${FULL_WIDTH_SELECT}</div>`;
    const kinds = await kindsFiredOn(
      page,
      stackedSurface(labelled("Status") + labelled("Ordenar por"))
    );
    expect(kinds).not.toContain("filter-dialog-uneven");
  });
});

test.describe("false positives of the 2026-11-30 fleet audit", () => {
  const CLIPPED_TEXT_STYLE = "width:80px;overflow:hidden;white-space:nowrap";

  test("text-clipped-no-ellipsis: quiet on computed sr-only, fires on a real cut", async ({
    page,
  }) => {
    // `max-md:sr-only` has no literal `sr-only` class: only the computed style tells.
    const hidden = await kindsFiredOn(
      page,
      `<button style="width:44px"><span class="visually-hidden">Ausência do vendedor</span>+</button>`
    );
    expect(hidden).not.toContain("text-clipped-no-ellipsis");
    const cut = await kindsFiredOn(
      page,
      `<div style="${CLIPPED_TEXT_STYLE}">Ausência do vendedor até segunda-feira</div>`
    );
    expect(cut).toContain("text-clipped-no-ellipsis");
  });

  test("overlapping-siblings: quiet on a sticky save bar, fires on boxes in flow", async ({
    page,
  }) => {
    const row = (secondStyle: string) =>
      `<div role="toolbar" style="display:flex;flex-direction:column">
         <div style="height:1600px">Formulário</div>
         <div style="height:56px;${secondStyle}">Salvar</div>
       </div>`;
    expect(await kindsFiredOn(page, row("position:sticky;bottom:0"))).not.toContain(
      "overlapping-siblings"
    );
    expect(await kindsFiredOn(page, row("margin-top:-40px"))).toContain("overlapping-siblings");
  });

  test("the page Radix aria-hides behind a modal is not measured again", async ({ page }) => {
    const unevenButtons = `<div style="display:flex;gap:8px">
        <button style="height:40px;width:150px">Exportar</button>
        <button style="height:64px;width:150px">Importar planilha</button>
      </div>`;
    const dialog = `<div class="dialog" role="dialog" aria-modal="true"><div class="dialog-body">Envios</div></div>`;
    expect(await kindsFiredOn(page, unevenButtons)).toContain("uneven-sibling-buttons");
    const behindModal = await kindsFiredOn(
      page,
      `<div aria-hidden="true">${unevenButtons}</div>${dialog}`
    );
    expect(behindModal).not.toContain("uneven-sibling-buttons");
  });
});

test.describe("false positives of the promoservice/optimuslar audit", () => {
  test("small-touch-target: an ::after with negative insets is the hit area", async ({ page }) => {
    // Fleet deviation COMBOBOX_TOUCH_AREA (`pointer-coarse:after:absolute after:-inset-1.5`),
    // also the Dialog close and the Switch: 24px box, 36px target.
    const button = (after: string, attributes = "") =>
      `<style>.hit { position: relative; width: 24px; height: 24px; padding: 0; border: 0; }
       .hit:disabled { pointer-events: none; }
       .hit::after { ${after} }</style>
       <button class="hit" ${attributes} aria-label="Limpar"></button>`;
    const firedOn = async (body: string) =>
      (await kindsFiredOn(page, body)).filter((kind) => kind === "small-touch-target").length;
    const extended = `content: ""; position: absolute; inset: -6px;`;
    expect(await firedOn(button(extended))).toBe(0);
    // Disabled: the pseudo inherits `pointer-events: none`, the enabled target is still 36px.
    expect(await firedOn(button(extended, "disabled"))).toBe(0);
    expect(await firedOn(button(""))).toBe(1);
    expect(await firedOn(button(`content: ""; position: absolute; inset: 0;`))).toBe(1);
    expect(await firedOn(button(`position: absolute; inset: -6px;`))).toBe(1);
    expect(await firedOn(button(`${extended} pointer-events: none;`))).toBe(1);
  });

  test("small-touch-target: quiet on the title link of a clickable card, fires on its 2nd link", async ({
    page,
  }) => {
    const titleLink = `<a href="/os/1" style="display:block;height:22px">OS 1.234</a>`;
    const card = (cursor: string, extra = "") =>
      `<div class="card" style="height:72px;cursor:${cursor}">${titleLink}${extra}</div>`;
    const firedOn = async (body: string) =>
      (await kindsFiredOn(page, body)).filter((kind) => kind === "small-touch-target").length;
    expect(await firedOn(card("pointer"))).toBe(0);
    expect(await firedOn(card("auto"))).toBe(1);
    const secondLink = `<a href="/clientes/9" style="display:block;height:22px">Cliente</a>`;
    expect(await firedOn(card("pointer", secondLink))).toBe(1);
    // Stock list: SKU and name both open the part. Same href = same target as the card.
    const sameTarget = `<a href="/os/1" style="display:block;height:22px">SKU-0042</a>`;
    expect(await firedOn(card("pointer", sameTarget))).toBe(0);
    // A custom card without the cursor declares itself.
    const declared = `<div data-row-clickable class="card" style="height:72px">${titleLink}</div>`;
    expect(await firedOn(declared)).toBe(0);
  });

  test("uneven-sibling-buttons: quiet on back + action at opposite ends, fires on a pair", async ({
    page,
  }) => {
    const header = (justify: string) =>
      `<div style="display:flex;justify-content:${justify};gap:8px">
         <button style="width:110px">Veículos</button><button style="width:70px">Editar</button>
       </div>`;
    expect(await kindsFiredOn(page, header("space-between"))).not.toContain(
      "uneven-sibling-buttons"
    );
    expect(await kindsFiredOn(page, header("flex-start"))).toContain("uneven-sibling-buttons");
  });

  test("uneven-sibling-buttons: quiet on cards stacked in one column, fires on one uneven row", async ({
    page,
  }) => {
    const radioCards = (columns: string) =>
      `<div style="display:grid;grid-template-columns:${columns};align-items:start;gap:8px">
         <button role="radio" aria-checked="true" style="height:auto;min-height:64px">Limitado</button>
         <button role="radio" aria-checked="false" style="height:auto;min-height:96px">Pleno, com acesso a tudo</button>
       </div>`;
    expect(await kindsFiredOn(page, radioCards("minmax(0,1fr)"))).not.toContain(
      "uneven-sibling-buttons"
    );
    expect(await kindsFiredOn(page, radioCards("repeat(2,minmax(0,1fr))"))).toContain(
      "uneven-sibling-buttons"
    );
  });

  test("uneven-sibling-buttons: quiet on a full-row button under a pair and on a data-scroll-x strip", async ({
    page,
  }) => {
    const pairAndFullRow = `<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px">
        <button>Recusar</button><button>Aprovar</button>
        <button style="grid-column:1/-1">Pedir mais informações</button>
      </div>`;
    expect(await kindsFiredOn(page, pairAndFullRow)).not.toContain("uneven-sibling-buttons");
    const strip = (declared: string) =>
      `<ul ${declared} style="display:flex;flex-wrap:nowrap;overflow-x:auto;list-style:none;padding:0;gap:8px">
         <li><button class="chip">Todas as conversas</button></li><li><button class="chip">Não lidas</button></li>
       </ul>`;
    expect(await kindsFiredOn(page, strip(`data-scroll-x="chips"`))).not.toContain(
      "uneven-sibling-buttons"
    );
    expect(await kindsFiredOn(page, strip(""))).toContain("uneven-sibling-buttons");
  });

  test("text-clipped-no-ellipsis: fires on a truncate wrapper around a box, quiet around inline text", async ({
    page,
  }) => {
    const TRUNCATE = "width:160px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap";
    const wrapper = (display: string) =>
      `<div style="${TRUNCATE}"><a href="#" style="display:${display}">Feirão de novembro: seminovos de entrada</a></div>`;
    expect(await kindsFiredOn(page, wrapper("inline-flex"))).toContain("text-clipped-no-ellipsis");
    expect(await kindsFiredOn(page, wrapper("inline"))).not.toContain("text-clipped-no-ellipsis");
  });

  test("a full-page shot hides the bar fixed to the bottom, keeps the top one, then restores", async ({
    page,
  }) => {
    await page.setContent(
      `${VIEWPORT_META}<style>${BASE_CSS}</style>
       <header id="top" style="position:fixed;top:0;left:0;right:0;height:56px">Topo</header>
       <div style="height:3000px"></div>
       <nav id="bottom" style="position:fixed;bottom:0;left:0;right:0;height:64px">Atalhos</nav>`
    );
    const visibilityOf = (id: string) =>
      page.evaluate((elementId) => document.getElementById(elementId)?.style.visibility, id);
    expect(await hideFixedBottomChrome(page)).toBe(1);
    expect([await visibilityOf("top"), await visibilityOf("bottom")]).toEqual(["", "hidden"]);
    await restoreFixedBottomChrome(page);
    expect(await visibilityOf("bottom")).toBe("");
  });

  test("a full-page shot hides the selection bar of a sticky host, then restores it", async ({
    page,
  }) => {
    await page.setContent(
      `${VIEWPORT_META}<style>${BASE_CSS}</style>
       <div style="height:3000px"></div>
       <div style="position:sticky;bottom:0;height:0">
         <section id="bar" data-selection-bar style="position:absolute;bottom:8px;left:16px;right:16px;height:56px;transition:all 5s">
           3 selecionados <button id="action" style="transition:all 5s">Publicar</button>
         </section>
       </div>`
    );
    // Computed, bar AND child: with `transition: all` the change used to lag behind the shot.
    const visibility = () =>
      page.evaluate(() =>
        ["bar", "action"].map((id) => getComputedStyle(document.getElementById(id)!).visibility)
      );
    expect(await hideFixedBottomChrome(page)).toBe(1);
    expect(await visibility()).toEqual(["hidden", "hidden"]);
    await restoreFixedBottomChrome(page);
    expect(await visibility()).toEqual(["visible", "visible"]);
  });

  test("the phone media emulation keeps prefers-reduced-motion", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await emulateCoarsePointer(page);
    const matches = await page.evaluate(() => ({
      reduced: matchMedia("(prefers-reduced-motion: reduce)").matches,
      coarse: matchMedia("(pointer: coarse)").matches,
    }));
    expect(matches).toEqual({ reduced: true, coarse: true });
  });

  test("inner-overflow-clipped: quiet inside a fixed nav over a page scroller", async ({
    page,
  }) => {
    const kinds = await kindsFiredOn(
      page,
      `<div style="height:100vh;overflow-y:auto">
         <div style="height:200vh"></div>
         <nav style="position:fixed;top:0;left:0;height:56px;display:flex;align-items:center">
           <div><img alt="" style="display:block;width:60px;height:60px;margin-top:20px" /></div>
         </nav>
       </div>`
    );
    expect(kinds).not.toContain("inner-overflow-clipped");
  });
});

test.describe("selection-bar-overlap", () => {
  const NAV_HEIGHT_PX = 64;
  const SIDEBAR_WIDTH_PX = 120;
  const NAV = `<nav data-mobile-bottom-nav style="position:fixed;left:0;right:0;bottom:0;height:${NAV_HEIGHT_PX}px">Atalhos</nav>`;
  const SIDEBAR = `<aside data-sidebar="sidebar" style="position:fixed;left:0;top:0;bottom:0;width:${SIDEBAR_WIDTH_PX}px">Menu</aside>`;
  const bar = (style: string) =>
    `<section id="bar" role="region" aria-label="Seleção" data-selection-bar style="height:56px;${style}">3 selecionados</section>`;
  // The shell as the apps build it: a content column beside the sidebar, taller than the screen,
  // whose last child is the zero-height sticky host the bar hangs from (`SelectionBarHost`).
  const shell = (barStyle: string) =>
    `${SIDEBAR}${NAV}
     <div style="margin-left:${SIDEBAR_WIDTH_PX}px;min-height:100vh;display:flex;flex-direction:column;position:relative">
       <main style="flex:1"><div style="height:3000px">Lista</div></main>
       <div style="position:sticky;bottom:0;height:0">${bar(barStyle)}</div>
     </div>`;
  const HOSTED = `position:absolute;left:16px;right:16px;bottom:${NAV_HEIGHT_PX + 8}px`;

  test("fires over the bottom nav, over the sidebar and outside the screen", async ({ page }) => {
    const fixed = (style: string) => `${SIDEBAR}${NAV}${bar(`position:fixed;${style}`)}`;
    const overNav = fixed(`left:${SIDEBAR_WIDTH_PX + 16}px;right:16px;bottom:0`);
    const overSidebar = fixed(`left:0;right:16px;bottom:${NAV_HEIGHT_PX + 8}px`);
    const offScreen = fixed(
      `left:${SIDEBAR_WIDTH_PX + 16}px;right:-80px;bottom:${NAV_HEIGHT_PX + 8}px`
    );
    for (const body of [overNav, overSidebar, offScreen]) {
      expect(await kindsFiredOn(page, body)).toContain("selection-bar-overlap");
    }
  });

  test("stays quiet on a bar hung from the sticky host, which stays on screen while scrolling", async ({
    page,
  }) => {
    expect(await kindsFiredOn(page, shell(HOSTED))).not.toContain("selection-bar-overlap");
    const bottomGap = () =>
      page.evaluate(
        () =>
          window.innerHeight - (document.getElementById("bar")?.getBoundingClientRect().bottom ?? 0)
      );
    expect(await bottomGap()).toBe(NAV_HEIGHT_PX + 8);
    await page.evaluate(() => window.scrollTo(0, 1200));
    expect(await bottomGap()).toBe(NAV_HEIGHT_PX + 8);
  });

  test("the phone sidebar sheet and a hidden bottom nav are not measured", async ({ page }) => {
    const sheet = `<div data-sidebar="sidebar" data-mobile="true" style="position:fixed;inset:0 40% 0 0">Menu</div>`;
    const hiddenNav = NAV.replace("position:fixed", "display:none;position:fixed");
    const body = `${sheet}${hiddenNav}${bar("position:fixed;left:16px;right:16px;bottom:8px")}`;
    expect(await kindsFiredOn(page, body)).not.toContain("selection-bar-overlap");
  });

  test("selection-bar-covers-list: the end of the list must scroll clear of the bar", async ({
    page,
  }) => {
    const BAR_FOOTPRINT_PX = NAV_HEIGHT_PX + 8 + 56;
    const padded = (paddingPx: number) =>
      shell(HOSTED).replace('style="flex:1"', `style="flex:1;padding-bottom:${paddingPx}px"`);
    expect(await kindsFiredOn(page, padded(NAV_HEIGHT_PX))).toContain("selection-bar-covers-list");
    expect(await kindsFiredOn(page, padded(BAR_FOOTPRINT_PX))).not.toContain(
      "selection-bar-covers-list"
    );
  });
});

test.describe("toolbar-row-wrapped", () => {
  // Shape of the shared `ui/list-toolbar.tsx`: [search + filters (display: contents)] [actions].
  const FILTER = `<select style="width:180px"><option>Todos os status</option></select>`;
  const toolbar = (direction: string, filters: string, phoneFiltersButton = "") =>
    `<div data-slot="list-toolbar" style="display:flex;flex-direction:${direction};gap:12px">
       <div style="display:flex;flex:1;flex-wrap:wrap;align-items:center;gap:8px">
         <input placeholder="Buscar…" style="min-width:224px;flex:1" />
         <div style="display:contents">${filters}</div>
       </div>
       <div style="display:flex;align-items:center;gap:8px;margin-left:auto">
         ${phoneFiltersButton}<button>Novo pedido</button>
       </div>
     </div>`;
  const wideKinds = async (page: Page, body: string) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.setContent(`${VIEWPORT_META}<style>${BASE_CSS}</style>${body}`);
    return (await runChecks(page, "selftest", "desktop", false)).map((finding) => finding.kind);
  };

  test("fires when the inline row drops filters to a 2nd row", async ({ page }) => {
    expect(await wideKinds(page, toolbar("row", FILTER.repeat(7)))).toContain(
      "toolbar-row-wrapped"
    );
  });

  test("stays quiet on a one-line row and on the collapsed phone layout", async ({ page }) => {
    expect(await wideKinds(page, toolbar("row", FILTER.repeat(2)))).not.toContain(
      "toolbar-row-wrapped"
    );
    const collapsed = toolbar(
      "column",
      "",
      `<button aria-label="Filtros e ordenação">Filtros</button>`
    );
    expect(await wideKinds(page, collapsed)).not.toContain("toolbar-row-wrapped");
    expect(await kindsFiredOn(page, toolbar("row", FILTER.repeat(7)))).not.toContain(
      "toolbar-row-wrapped"
    );
  });
});

test.describe("finish checks seen by eye in the audit", () => {
  test("dialog-close-misaligned: fires on an X below the title line, quiet when aligned", async ({
    page,
  }) => {
    const dialog = (closeTop: number) =>
      `<div class="dialog" role="dialog" aria-modal="true">
         <h2 data-slot="dialog-title" style="margin:16px;font-size:18px;line-height:28px">Editar função</h2>
         <button data-slot="dialog-close" style="position:absolute;right:16px;top:${closeTop}px;width:28px;height:28px">
           <span class="visually-hidden">Fechar</span>
         </button>
       </div>`;
    expect(await kindsFiredOn(page, dialog(30))).toContain("dialog-close-misaligned");
    expect(await kindsFiredOn(page, dialog(16))).not.toContain("dialog-close-misaligned");
  });

  test("dialog-close-misaligned: quiet on a badge row above the title and on a headerless card", async ({
    page,
  }) => {
    const CLOSE_X = (top: number) =>
      `<button data-slot="dialog-close" style="position:absolute;right:16px;top:${top}px;width:28px;height:28px"><span class="visually-hidden">Fechar</span></button>`;
    const TITLE = `<h2 data-slot="dialog-title" style="margin:0;font-size:18px;line-height:28px">Pedido 1.234</h2>`;
    // Header whose first row is a status badge; the title is the 2nd row, ~44px lower.
    const badgeHeader = (closeTop: number) =>
      `<div class="dialog" role="dialog" aria-modal="true">
         <div data-slot="dialog-header" style="padding:16px;display:flex;flex-direction:column;gap:16px">
           <div style="height:28px;line-height:28px"><span>Aguardando pagamento</span></div>${TITLE}
         </div>${CLOSE_X(closeTop)}
       </div>`;
    expect(await kindsFiredOn(page, badgeHeader(16))).not.toContain("dialog-close-misaligned");
    // Between the two rows: belongs to neither.
    expect(await kindsFiredOn(page, badgeHeader(38))).toContain("dialog-close-misaligned");
    // Centred card without a header: countdown first, title lower, X in the corner.
    const countdownCard = `<div class="dialog" role="dialog" aria-modal="true" style="text-align:center;padding:24px">
        <div style="font-size:40px;line-height:48px">09:58</div>${TITLE}${CLOSE_X(8)}
      </div>`;
    expect(await kindsFiredOn(page, countdownCard)).not.toContain("dialog-close-misaligned");
  });

  test("contents-container: fires on display:contents that is a query container", async ({
    page,
  }) => {
    // The child's container query can never match: its nearest container has no box.
    const header = (style: string) =>
      `<style>@container (min-width: 200px) { .title { font-weight: 700; } }</style>
       <div class="card"><div style="${style}"><div class="title">Modalidade 10 km</div></div></div>`;
    expect(
      await kindsFiredOn(page, header("display:contents;container-type:inline-size"))
    ).toContain("contents-container");
    expect(await kindsFiredOn(page, header("display:contents"))).not.toContain(
      "contents-container"
    );
    expect(await kindsFiredOn(page, header("container-type:inline-size"))).not.toContain(
      "contents-container"
    );
  });

  test("word-broken-mid: fires on a name split mid-word, quiet when it wraps between words", async ({
    page,
  }) => {
    const cell = (style: string) =>
      `<div style="width:90px;font-size:16px;${style}">Administrador financeiro</div>`;
    expect(await kindsFiredOn(page, cell("word-break:break-all"))).toContain("word-broken-mid");
    expect(await kindsFiredOn(page, cell("width:130px;overflow-wrap:anywhere"))).not.toContain(
      "word-broken-mid"
    );
  });

  test("filter-font-mixed: fires on 16px next to 14px fields, quiet on one size", async ({
    page,
  }) => {
    const field = (tag: string, fontSize: number) =>
      `<div data-slot="toolbar-filter" style="margin-top:12px"><div data-slot="field-title">Campo</div><${tag} style="display:block;width:100%;font-size:${fontSize}px"></${tag}></div>`;
    const surface = (inputFontSize: number) =>
      `<div data-toolbar-surface="stacked">${field("select", 14)}${field("textarea", inputFontSize)}</div>`;
    expect(await kindsFiredOn(page, surface(16))).toContain("filter-font-mixed");
    expect(await kindsFiredOn(page, surface(14))).not.toContain("filter-font-mixed");
  });
});

test("every finding carries an anchor that locates the flagged element", async ({ page }) => {
  await page.setContent(
    `${VIEWPORT_META}<style>${BASE_CSS}</style><div id="chips" style="display:flex;flex-wrap:wrap;gap:8px">${chips}</div>`
  );
  const findings = await runChecks(page, "selftest", "mobile", true);
  const ragged = findings.find((finding) => finding.kind === "ragged-control-wrap");
  expect(ragged?.anchor).toBeDefined();
  await expect(page.locator(ragged?.anchor ?? "")).toHaveAttribute("id", "chips");
});

test.describe("states the harness opens by itself", () => {
  const SHOTS_DIR = "test-results/visual-selftest";
  const target: ShotTarget = { routeId: "selftest", dir: SHOTS_DIR, viewport: "mobile" };
  const BARE_SELECT = `<select style="display:block;width:100%"><option>Todos</option></select>`;
  const LABELLED_SELECT = `<div data-slot="toolbar-filter"><div data-slot="field-title">Status</div>${BARE_SELECT}</div>`;
  /** A dialog holding a toolbar whose "Filtros" button runs `onFiltersClick` (inline script). */
  const dialogWithToolbar = (onFiltersClick: string, hiddenPart: string) =>
    `${VIEWPORT_META}<style>${BASE_CSS}</style>
     <div class="dialog" role="dialog" aria-modal="true" data-slot="form-dialog">
       <div class="dialog-body">
         <button aria-label="Filtros e ordenação" onclick="${onFiltersClick}">Filtros</button>
         ${hiddenPart}
       </div>
     </div>`;
  const inPlaceFilters = (field: string) =>
    dialogWithToolbar(
      "document.getElementById('filters').hidden = false",
      `<div id="filters" hidden data-toolbar-surface="stacked">${field}</div>`
    );
  const kindsOf = (findings: Finding[]) => findings.map((finding) => finding.kind);

  test("a toolbar inside a dialog that opens a second dialog: nested-dialog fires", async ({
    page,
  }) => {
    // Like Radix, the second dialog is mounted on <body> only when it opens.
    await page.setContent(
      dialogWithToolbar(
        "document.body.append(document.getElementById('second').content.cloneNode(true))",
        `<template id="second">
           <div class="dialog" role="dialog" aria-modal="true" data-slot="form-dialog">
             <div class="dialog-body" data-slot="form-dialog-body">${LABELLED_SELECT}</div>
           </div>
         </template>`
      )
    );
    // Radix closes the top dialog on Escape; the harness waits for that before going on.
    await page.evaluate(() =>
      document.addEventListener("keydown", (event) => {
        if (event.key === "Escape") document.body.lastElementChild?.remove();
      })
    );
    const findings = await measureFiltersDialog(page, target, []);
    expect(kindsOf(findings)).toContain("nested-dialog");
  });

  test("filters expanded in place inside the dialog: measured, never a nested dialog", async ({
    page,
  }) => {
    await page.setContent(inPlaceFilters(BARE_SELECT));
    const unlabelled = kindsOf(await measureFiltersDialog(page, target, []));
    expect(unlabelled).toContain("filter-dialog-uneven");
    expect(unlabelled).not.toContain("nested-dialog");

    await page.setContent(inPlaceFilters(LABELLED_SELECT));
    const labelled = kindsOf(await measureFiltersDialog(page, target, []));
    expect(labelled).not.toContain("filter-dialog-uneven");
  });

  test("a finding below the captured area gets its own PNG; one inside it does not", async ({
    page,
  }) => {
    const CAPTURED_HEIGHT_PX = 1_000;
    await page.setContent(
      `${VIEWPORT_META}<style>${BASE_CSS}</style>
       <div id="above" style="height:40px">Topo</div>
       <div style="height:3000px"></div>
       <div id="below" style="height:40px">Fim da página</div>`
    );
    const flag = (anchor: string): Finding => ({
      routeId: "selftest",
      viewport: "mobile",
      severity: "warn",
      kind: "selftest",
      selector: anchor,
      detail: "",
      anchor,
    });
    const findings = [flag("#above"), flag("#below")];
    const offsets = await measureAnchorOffsets(page, findings);
    await shootFindingsBelowCapture(page, target, findings, offsets, CAPTURED_HEIGHT_PX);
    expect(findings.map((finding) => finding.shot)).toEqual([undefined, "mobile-finding-1.png"]);
    expect(existsSync(`${SHOTS_DIR}/mobile-finding-1.png`)).toBe(true);
  });

  test("a full run empties the output folder, a filtered run keeps it", async () => {
    const staleShot = `${SHOTS_DIR}/stale-route/mobile.png`;
    for (const [isFullRun, survives] of [
      [false, true],
      [true, false],
    ] as const) {
      mkdirSync(`${SHOTS_DIR}/stale-route`, { recursive: true });
      writeFileSync(staleShot, "");
      clearPreviousRun(SHOTS_DIR, isFullRun);
      expect(existsSync(staleShot)).toBe(survives);
    }
  });
});

test.describe("warning ratchet", () => {
  const warning = (routeId: string, kind: string) => ({
    routeId,
    viewport: "mobile",
    severity: "warn" as const,
    kind,
    selector: "div",
    detail: "",
  });
  const part = (routeId: string, kinds: string[]): RunPart => ({
    routeId,
    states: ["mobile", "mobile-filters"],
    findings: kinds.map((kind) => warning(routeId, kind)),
  });
  const ACCEPTED: WarningsBaseline = {
    "leads|mobile|small-touch-target": { count: 2, reason: "checkbox inside a clickable card" },
  };
  const TWO_TARGETS = ["small-touch-target", "small-touch-target"];

  test("passes when the run matches the baseline", () => {
    expect(compareWithBaseline(ACCEPTED, [part("leads", TWO_TARGETS)], false)).toEqual([]);
  });

  test("fails on a new warning and on one more of an accepted kind", () => {
    const run = [part("leads", [...TWO_TARGETS, "small-touch-target", "tablist-wraps"])];
    const problems = compareWithBaseline(ACCEPTED, run, false);
    expect(problems).toHaveLength(2);
    expect(problems.join("\n")).toMatch(/small-touch-target fired 3x, baseline accepts 2/);
    expect(problems.join("\n")).toMatch(/tablist-wraps fired 1x, baseline accepts 0/);
  });

  test("fails when the debt went down without lowering the baseline", () => {
    const problems = compareWithBaseline(ACCEPTED, [part("leads", ["small-touch-target"])], false);
    expect(problems).toEqual([expect.stringMatching(/baseline is stale/)]);
  });

  test("ignores baseline entries of routes that did not run", () => {
    expect(compareWithBaseline(ACCEPTED, [part("vehicles", [])], false)).toEqual([]);
  });

  test("fails on an entry without a real reason", () => {
    const baseline = { "leads|mobile|small-touch-target": { count: 2, reason: TODO_REASON } };
    const problems = compareWithBaseline(baseline, [part("leads", TWO_TARGETS)], false);
    expect(problems).toEqual([expect.stringMatching(/without a real reason/)]);
  });

  test("a `*` entry accepts the shell warning on every route, stale only on a full run", () => {
    const shell = { "*|mobile|small-touch-target": { count: 1, reason: "shell avatar" } };
    const run = [part("leads", ["small-touch-target"]), part("vehicles", ["small-touch-target"])];
    expect(compareWithBaseline(shell, run, true)).toEqual([]);
    expect(compareWithBaseline(shell, [part("leads", [])], false)).toEqual([]);
    expect(compareWithBaseline(shell, [part("leads", [])], true)).toEqual([
      expect.stringMatching(/baseline is stale/),
    ]);
  });

  test("update keeps reasons, lowers counts, adds TODO entries and leaves other routes alone", () => {
    const baseline: WarningsBaseline = {
      ...ACCEPTED,
      "vehicles|mobile|tablist-wraps": { count: 1, reason: "11 tabs, Select below 390" },
    };
    const run = [part("leads", ["small-touch-target", "overlapping-siblings"])];
    expect(rebuildBaseline(baseline, run, false)).toEqual({
      "leads|mobile|small-touch-target": { count: 1, reason: "checkbox inside a clickable card" },
      "leads|mobile|overlapping-siblings": { count: 1, reason: TODO_REASON },
      "vehicles|mobile|tablist-wraps": { count: 1, reason: "11 tabs, Select below 390" },
    });
  });

  test("an entry at the per-kind cap fails with any reason, and an update does not launder it", () => {
    // Revisão independente 2026-12-01: the checks stop collecting at the cap, so "12 accepted"
    // stood for 12 or 200 findings behind one reason.
    const key = "leads|mobile|small-touch-target";
    const capped: WarningsBaseline = {
      [key]: { count: MAX_FINDINGS_PER_KIND, reason: "icon buttons of a dense grid" },
    };
    const run = [part("leads", Array<string>(MAX_FINDINGS_PER_KIND).fill("small-touch-target"))];
    const atCap = [expect.stringMatching(/count at the per-kind cap: leads\|mobile\|small-touch/)];

    expect(compareWithBaseline(capped, run, false)).toEqual(atCap);
    const updated = rebuildBaseline(capped, run, false);
    expect(updated[key]?.count).toBe(MAX_FINDINGS_PER_KIND);
    expect(compareWithBaseline(updated, run, false)).toEqual(atCap);

    const justBelow = [
      part("leads", Array<string>(MAX_FINDINGS_PER_KIND - 1).fill("small-touch-target")),
    ];
    expect(
      compareWithBaseline(rebuildBaseline(capped, justBelow, false), justBelow, false)
    ).toEqual([]);
  });
});
