// @vitest-environment node
/**
 * SELECTION GUARD. Shipped UNEDITED to every app (shared-widgets); do not edit the propagated copy.
 *
 * Fleet standard (usuário, 2026-12-01): every bulk action of a list lives in the `SelectionBar`
 * (`ui/selection-bar.tsx`), which rises at the bottom when the 1st item is marked. The toolbar
 * "Ações" dropdown (`BulkActionsMenu`) is gone: the person marked items while scrolling and had
 * to go back to the top to act. This guard keeps a screen from bringing the old shapes back:
 *  1. `BulkActionsMenu` / `selectAllMatchingMenuAction` anywhere in `src`;
 *  2. the selection wording ("Limpar seleção", "Selecionar/Desmarcar … esta página", also as a
 *     template) or the bar's region label outside the bar: how a hand-made bar or a selection
 *     item in the "⋮" shows up;
 *  3. selection WITHOUT the bar: a file that calls `useListSelection(`, passes `selection=` to a
 *     `DataList`, or labels a row checkbox "Selecionar ${…}", and never uses `SelectionBar` in
 *     code (a comment that cites it does not count).
 * Escape for rule 3, in a comment of the file: `selection-ok: <reason>`. For multi-choice INSIDE
 * a form, picker or dialog (not a bulk action), or a piece whose bar is rendered by its parent.
 * `violationsOf` is exported and proven below with one bad and one good fixture per rule.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

// `process.cwd()`, not `import.meta.url`: vitest always runs from the frontend root.
const SRC_DIR = join(process.cwd(), "src");

const BANNED_IDENTIFIERS = [/\bBulkActionsMenu\b/, /\bselectAllMatchingMenuAction\b/];
/** The old page toggle was a template: `${all ? "Desmarcar" : "Selecionar"} esta página`. */
const BAR_ONLY_WORDING: ReadonlyArray<{ name: string; pattern: RegExp }> = [
  { name: "Limpar seleção", pattern: /Limpar seleção/ },
  {
    name: "Selecionar/Desmarcar esta página",
    pattern: /(Selecionar|Desmarcar)[^\n]{0,40}esta página/,
  },
  { name: 'aria-label "Seleção"', pattern: /aria-label=\{?\s*["'`]Seleção["'`]/ },
];
/** Rule 3 reads code only: a docstring that cites the hook or the bar is neither a call nor a bar. */
const COMMENTS = /\/\*[\s\S]*?\*\/|\/\/.*$/gm;
const SELECTION_SIGNS: ReadonlyArray<{ name: string; pattern: RegExp }> = [
  { name: "useListSelection(", pattern: /\buseListSelection\s*(<[^>()]*>)?\(/ },
  { name: "<DataList selection=", pattern: /<(Static)?DataList\b[\s\S]*?\bselection=\{/ },
  { name: "row checkbox 'Selecionar ${…}'", pattern: /Selecionar \$\{/ },
];
const SELECTION_BAR_REFERENCE = /\bSelectionBar\b/;
/** The reason is mandatory: a bare `selection-ok` does not count. */
const DECLARED_EXCEPTION = /selection-ok:[ \t]*\S.{2,}/;

const SELECTION_BAR_FILE = "src/components/ui/selection-bar.tsx";
/** The pieces of the standard itself: the hook and the list that draws the checkboxes. */
const SELECTION_OWNERS = [
  SELECTION_BAR_FILE,
  "src/hooks/useListSelection.ts",
  "src/components/ui/data-list.tsx",
];
const WORDING_ALLOWLIST: ReadonlyArray<{ file: string; reason: string }> = [
  {
    file: SELECTION_BAR_FILE,
    reason: "The bar itself: the only owner of the selection wording.",
  },
  {
    file: "src/components/ui/entity-picker.tsx",
    reason: "Clears the ONE value picked in a form field; not a list selection.",
  },
];

function collectSourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "__tests__" || entry.name === "test") continue;
      out.push(...collectSourceFiles(full));
      continue;
    }
    if (/\.(ts|tsx)$/.test(entry.name) && !/\.(test|spec)\.tsx?$/.test(entry.name)) out.push(full);
  }
  return out;
}

const projectPathOf = (file: string) => `src/${relative(SRC_DIR, file).split("\\").join("/")}`;

function selectionWithoutBar(projectPath: string, source: string): string[] {
  if (SELECTION_OWNERS.includes(projectPath) || DECLARED_EXCEPTION.test(source)) return [];
  const code = source.replace(COMMENTS, "");
  if (SELECTION_BAR_REFERENCE.test(code)) return [];
  return SELECTION_SIGNS.filter((sign) => sign.pattern.test(code)).map(
    (sign) => `${sign.name} without SelectionBar (or a \`selection-ok: <reason>\` comment)`
  );
}

export function violationsOf(projectPath: string, source: string): string[] {
  const found: string[] = [];
  for (const banned of BANNED_IDENTIFIERS) {
    if (banned.test(source))
      found.push(`${banned.source.replaceAll("\\b", "")} (use SelectionBar)`);
  }
  if (!WORDING_ALLOWLIST.some((entry) => entry.file === projectPath)) {
    for (const wording of BAR_ONLY_WORDING) {
      if (wording.pattern.test(source)) found.push(`'${wording.name}' outside the SelectionBar`);
    }
  }
  return [...found, ...selectionWithoutBar(projectPath, source)];
}

describe("bulk selection lives in the SelectionBar", () => {
  const files = collectSourceFiles(SRC_DIR);

  it("no toolbar 'Ações' menu, no hand-made bar, no selection without the bar", () => {
    const offenders = files.flatMap((file) => {
      const projectPath = projectPathOf(file);
      return violationsOf(projectPath, readFileSync(file, "utf8")).map(
        (violation) => `${projectPath} — ${violation}`
      );
    });

    // A scan that found no file would pass in silence.
    expect(files.length).toBeGreaterThan(0);
    expect(offenders).toEqual([]);
  });
});

describe("violationsOf (fixtures: one bad and one good per rule)", () => {
  const SCREEN = "src/routes/cars.tsx";
  const BAR = "<SelectionBar selection={selection} pageItemCount={1} actions={actions} />";
  const count = (source: string, file = SCREEN) => violationsOf(file, source).length;

  it("rule 1: the old menu is banned; its name inside a longer word is not", () => {
    expect(count("<BulkActionsMenu />")).toBe(1);
    expect(count("selectAllMatchingMenuAction(list)")).toBe(1);
    expect(count("const MyBulkActionsMenuLike = 1;")).toBe(0);
  });

  it("rule 2: the bar's wording outside the bar, literal or template", () => {
    expect(count('<Button aria-label="Limpar seleção" />')).toBe(1);
    expect(count('label: `${all ? "Desmarcar" : "Selecionar"} esta página`')).toBe(1);
    expect(count('label: "Desmarcar esta página"')).toBe(1);
    expect(count("<section aria-label={`Seleção`} />")).toBe(1);
    expect(count('<Button aria-label="Limpar seleção" />', SELECTION_BAR_FILE)).toBe(0);
    expect(count('<Button aria-label="Limpar filtros" />')).toBe(0);
  });

  it("rule 3: the hook without the bar; a comment citing the bar does not count", () => {
    const hook = "const selection = useListSelection<Car>(items, (car) => car.id);";
    expect(count(hook)).toBe(1);
    expect(count(`// actions live in the SelectionBar\n${hook}`)).toBe(1);
    expect(count(`${hook}\n${BAR}`)).toBe(0);
    expect(count(`// selection-ok: multi-choice inside the import form\n${hook}`)).toBe(0);
    expect(count(`// selection-ok:\n${hook}`)).toBe(1);
    expect(count("/** Pairs with useListSelection(items). */\nexport const A = 1;")).toBe(0);
  });

  it("rule 3: DataList selection and a row checkbox without the bar", () => {
    const list = "<DataList {...list} render={(c) => <Row car={c} />} selection={selection} />";
    const checkbox = "<Checkbox aria-label={`Selecionar ${car.name}`} />";
    expect(count(list)).toBe(1);
    expect(count(checkbox)).toBe(1);
    expect(count(`${list}\n${BAR}`)).toBe(0);
    expect(count(`${checkbox}\n${BAR}`)).toBe(0);
    expect(count("<DataList {...list} />")).toBe(0);
    expect(count(checkbox, "src/components/ui/data-list.tsx")).toBe(0);
  });
});
