// @vitest-environment node
/**
 * TABS GUARD. Shipped UNEDITED to every app (shared-widgets); do not edit the propagated copy.
 *
 * Fleet standard (user decision 2026-12-01): tabs have ONE look, owned by `ui/tabs.tsx`:
 * transparent list, an icon on every trigger, only the active tab highlighted, the active label
 * shimmering (`styles/tabs-shimmer.css`). TypeScript already refuses a `TabsTrigger` without
 * `icon`; this guard covers what the types cannot see:
 *  1. `variant=` / `iconTier` on `TabsList` (the old API: `default`/`ghost`/`line`);
 *  2. look-changing classes on `TabsList` (background, radius, border, shadow, `h-auto`,
 *     `flex-wrap`, `overflow-x-*`) or on `TabsTrigger` (those plus text, font and padding).
 *     Layout classes (`ml-auto`, `mb-2`, `justify-start`, `w-full`) are fine, and so is any
 *     class on an element passed in `badge={…}`: only the tag's own `className` is read;
 *  3. Radix tabs imported outside `ui/tabs.tsx`: a hand-made strip skips the whole standard;
 *  4. the app's CSS entry does not import `styles/tabs-shimmer.css`;
 *  5. a hand-made route-section strip: `<Button asChild variant={active ? … : …}><Link>`. A link
 *     button whose VARIANT depends on a condition is painting "you are here", which is section
 *     navigation: use `SectionNav` (`ui/section-nav.tsx`). A plain link button (one fixed
 *     variant: "Ver na agenda", "Voltar") is a shortcut and stays legal. This is the only shape
 *     of the strip that can be told apart from a shortcut by reading the source; a strip of
 *     same-variant link buttons is not detected.
 * `SectionNav` gets the list check of (2): its `className` is layout only.
 * There is no escape comment on purpose: a screen that needs another look needs another
 * component (a stepper, a segmented control), not a restyled tab.
 * `violationsOf` is exported and proven below with bad and good fixtures.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

// `process.cwd()`, not `import.meta.url`: vitest always runs from the frontend root.
const SRC_DIR = join(process.cwd(), "src");

const TABS_FILE = "src/components/ui/tabs.tsx";
/** The template names its CSS entry `styles.css`; the apps, `index.css`. */
const CSS_ENTRY_CANDIDATES = ["index.css", "styles.css"];
const SHIMMER_IMPORT = /@import\s+["']\.\/styles\/tabs-shimmer\.css["']/;

const COMMENTS = /\/\*[\s\S]*?\*\/|\/\/.*$/gm;
const TABS_TAG = /<(TabsList|TabsTrigger|SectionNav)\b/g;
const BUTTON_TAG = /<Button\b/g;
const AS_CHILD_PROP = /\basChild\b/;
/** `variant={cond ? "default" : "outline"}`: the variant is picked by a condition. */
const CONDITIONAL_VARIANT = /\bvariant=\{[^{}]*\?[^{}]*:[^{}]*\}/;
const LINK_CHILD = /^\s*<Link\b/;
const OLD_LIST_PROPS = /\b(variant|iconTier)\b\s*(=|\/?>|\s)/;
/** `(?<![\w-])` lets a variant prefix through (`hover:bg-…`) and keeps `flex-nowrap` legal. */
const LIST_LOOK_CLASSES = /(?<![\w-])(bg-|rounded|border|shadow|h-auto|flex-wrap|overflow-x-)/;
const TRIGGER_LOOK_CLASSES =
  /(?<![\w-])(bg-|rounded|border|shadow|text-|font-|p[xy]?-\d|data-active:|data-\[state=active\]:)/;
const RAW_RADIX_TABS =
  /@radix-ui\/react-tabs|import\s*\{[^}]*\bTabs\b[^}]*\}\s*from\s*["']radix-ui["']/;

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

/** The JSX opening tag that starts at `start`: up to the first `>` outside braces and strings. */
function readOpeningTag(source: string, start: number): string {
  let depth = 0;
  let quote = "";
  for (let index = start; index < source.length; index++) {
    const char = source[index];
    if (quote) {
      if (char === quote) quote = "";
      continue;
    }
    if (char === '"' || char === "'" || char === "`") quote = char;
    else if (char === "{") depth++;
    else if (char === "}") depth--;
    else if (char === ">" && depth === 0) return source.slice(start, index + 1);
  }
  return source.slice(start);
}

/** `{…}` starting at `start`, up to its matching brace. */
function readBraces(source: string, start: number): string {
  let depth = 0;
  for (let index = start; index < source.length; index++) {
    if (source[index] === "{") depth++;
    else if (source[index] === "}" && --depth === 0) return source.slice(start, index + 1);
  }
  return source.slice(start);
}

/** The value of the tag's OWN `className` ("" when absent): one nested in `badge={<X …/>}` is skipped. */
function ownClassName(tag: string): string {
  for (let index = 0; index < tag.length; index++) {
    if (tag[index] === "{") {
      index += readBraces(tag, index).length - 1;
      continue;
    }
    if (!tag.startsWith("className=", index)) continue;
    const valueStart = index + "className=".length;
    if (tag[valueStart] === "{") return readBraces(tag, valueStart);
    return tag.slice(valueStart, tag.indexOf(tag[valueStart], valueStart + 1) + 1);
  }
  return "";
}

function tagViolations(name: string, tag: string): string[] {
  const found: string[] = [];
  if (name === "TabsList" && OLD_LIST_PROPS.test(tag)) {
    found.push("<TabsList> with `variant`/`iconTier`: the list has one look, drop the prop");
  }
  const look = (name === "TabsTrigger" ? TRIGGER_LOOK_CLASSES : LIST_LOOK_CLASSES).exec(
    ownClassName(tag)
  );
  if (look) {
    found.push(`<${name}> restyled with \`${look[1]}…\`: the look belongs to ui/tabs.tsx`);
  }
  return found;
}

/** True when the `<Button>` opening at `start` is an "active" link button (rule 5 above). */
function isSectionLinkButton(code: string, start: number): boolean {
  const tag = readOpeningTag(code, start);
  if (!AS_CHILD_PROP.test(tag) || !CONDITIONAL_VARIANT.test(tag)) return false;
  return LINK_CHILD.test(code.slice(start + tag.length));
}

export function violationsOf(projectPath: string, source: string): string[] {
  if (projectPath === TABS_FILE) return [];
  const code = source.replace(COMMENTS, "");
  const found: string[] = [];
  if (RAW_RADIX_TABS.test(code)) {
    found.push("Radix tabs imported directly: use Tabs/TabsList/TabsTrigger from ui/tabs.tsx");
  }
  for (const match of code.matchAll(TABS_TAG)) {
    found.push(...tagViolations(match[1], readOpeningTag(code, match.index)));
  }
  if ([...code.matchAll(BUTTON_TAG)].some((match) => isSectionLinkButton(code, match.index))) {
    found.push(
      "<Button asChild variant={active ? …}><Link>: a route-section strip is <SectionNav> (ui/section-nav.tsx)"
    );
  }
  return found;
}

describe("tabs guard", () => {
  it("no screen restyles the tabs or brings the old API back", () => {
    const offenders = collectSourceFiles(SRC_DIR).flatMap((file) => {
      const projectPath = projectPathOf(file);
      return violationsOf(projectPath, readFileSync(file, "utf8")).map(
        (violation) => `${projectPath}: ${violation}`
      );
    });
    expect(offenders, offenders.join("\n")).toEqual([]);
  });

  it("the CSS entry imports the shared shimmer", () => {
    const entry = CSS_ENTRY_CANDIDATES.map((name) => join(SRC_DIR, name)).find(existsSync);
    expect(entry, `no CSS entry among ${CSS_ENTRY_CANDIDATES.join(", ")} in src/`).toBeDefined();
    expect(
      SHIMMER_IMPORT.test(readFileSync(entry as string, "utf8")),
      `${entry}: add \`@import "./styles/tabs-shimmer.css";\` (the active tab label shimmer)`
    ).toBe(true);
  });
});

describe("violationsOf", () => {
  const screenPath = "src/routes/example.tsx";

  it.each([
    ['<TabsList variant="ghost">', "variant"],
    ["<TabsList iconTier>", "variant"],
    ['<TabsList className="bg-muted rounded-lg">', "bg-"],
    ['<TabsList className={cn("mb-2", wide && "h-auto flex-wrap")}>', "h-auto"],
    [
      '<TabsTrigger value="a" icon={LuCar} className="data-[state=active]:bg-accent">',
      "data-[state=active]:",
    ],
    ['<TabsTrigger value="a" icon={LuCar} className="gap-2 text-xs">', "text-"],
    ['import * as TabsPrimitive from "@radix-ui/react-tabs";', "Radix"],
    ['import { Tabs as TabsPrimitive } from "radix-ui";', "Radix"],
    ['<SectionNav aria-label="Seções" className="rounded-lg bg-muted" items={sections}', "rounded"],
    [
      '<Button key={s.key} asChild variant={s.key === activeKey ? "default" : "outline"} size="sm">\n  <Link to={s.to} params={params}>{s.label}</Link></Button>',
      "SectionNav",
    ],
    [
      '<Button\n asChild\n size="sm"\n variant={isActive(s) ? "secondary" : "ghost"}\n>\n<Link to={s.to}>',
      "SectionNav",
    ],
  ])("flags %s", (source, hint) => {
    const violations = violationsOf(screenPath, source);
    expect(violations.join("\n")).toContain(hint);
  });

  it.each([
    "<TabsList>",
    '<TabsList mobile="strip" className="mb-2 ml-auto justify-start" selectClassName="min-w-0">',
    '<TabsTrigger value="a" icon={LuCar} badge={<Badge className="bg-primary px-1.5">{n}</Badge>}>',
    '<TabsTrigger value="border" icon={LuCar} className="w-full justify-start" title="text-x">',
    '<TabsList className={cn("mb-2", wide && "ml-auto")} selectClassName="rounded-md">',
    '<TabsTrigger value="a" icon={LuCar} disabled={steps.filter((s) => s.done).length > 2}>',
    '// <TabsList variant="ghost"> was the old API',
    'import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";',
    '<SectionNav aria-label="Seções" className="mb-4" items={sections} value={active} renderLink={(s, link) => <Link to={s.to} {...link} />} />',
    // A shortcut: one fixed variant, no "you are here".
    '<Button asChild variant="outline" size="sm"><Link to="/agenda">Ver na agenda</Link></Button>',
    // A conditional variant on a button that is not a link (a toggle, a wizard step).
    '<Button type="button" variant={current === id ? "default" : "outline"} onClick={go}>',
    // A conditional variant on an external anchor: not a route section.
    '<Button asChild variant={urgent ? "destructive" : "outline"}><a href={phoneHref}>Ligar</a></Button>',
  ])("accepts %s", (source) => {
    expect(violationsOf(screenPath, source)).toEqual([]);
  });

  it("the primitive itself is not scanned", () => {
    expect(violationsOf(TABS_FILE, 'import { Tabs as TabsPrimitive } from "radix-ui";')).toEqual(
      []
    );
  });
});
