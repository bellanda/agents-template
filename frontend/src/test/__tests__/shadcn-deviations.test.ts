// @vitest-environment node
// SHADCN DEVIATIONS CHECK. Shipped UNEDITED by `rules.py` (Config Files/agents/stack/) into every
// app at `frontend/src/test/__tests__/`; do not edit the propagated copy.
//
// Why: `components/ui/*` are stock shadcn primitives (per-app copies, style = app identity) on
// which the fleet keeps a short list of DELIBERATE changes (touch targets, dialog geometry, label
// selectable, ...). They used to live only in prose, so every `shadcn add --overwrite` and every
// stack upgrade could silently drop one (user decision 2026-11-30: standards are written on top
// of the stack and re-applied when the stack moves).
//
// How: `../shadcn-deviations.json` (written by `rules.py` from the central
// `stack/shadcn-deviations.json` plus this app's `repo` name) lists, per primitive file, regexes
// that must / must not match inside one top-level declaration. Each regex checks ONE class token,
// so prettier-plugin-tailwindcss reordering never breaks it. A primitive the app does not have is
// skipped. The WHY of each entry: `skills/frontend/references/shadcn-v4-primitives.md`.
// To add or retire a deviation: `skills/frontend/references/stack-upgrade.md`.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "vitest";

type StyleFamily = "radix" | "new-york";

interface ShadcnDeviation {
  id: string;
  /** deviation = absent upstream, re-apply after overwrite; invariant = upstream has it, guard only */
  kind: "deviation" | "invariant";
  /** relative to src/components/ui */
  file: string;
  /** top-level declaration name that scopes the check; absent = whole file */
  within?: string;
  families?: StyleFamily[];
  must_contain?: string[];
  must_not_contain?: string[];
  reason: string;
  since: string;
  ref: string;
  /** repo -> why this app skips the entry */
  exceptions?: Record<string, string>;
}

interface ShadcnDeviations {
  repo: string;
  deviations: ShadcnDeviation[];
}

// __dirname = <repo>/frontend/src/test/__tests__
const FRONTEND_ROOT = join(__dirname, "..", "..", "..");
const UI_DIR = join(FRONTEND_ROOT, "src", "components", "ui");
const NEXT_TOP_LEVEL_DECLARATION = /^(?:export|function|const|interface|type|class)\s/m;

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, "utf8")) as T;
}

/** `radix-mira`, `radix-maia`, `base-*` share the v4 base; `new-york`/`default` are the legacy one. */
function detectStyleFamily(): StyleFamily {
  const { style } = readJson<{ style: string }>(join(FRONTEND_ROOT, "components.json"));
  return /^(?:radix|base)-/.test(style) ? "radix" : "new-york";
}

/** Source of one top-level declaration: from its first line up to the next top-level one. */
function sliceTopLevelDeclaration(source: string, name: string): string | null {
  const start = source.search(new RegExp(`^(?:export\\s+)?(?:function|const)\\s+${name}\\b`, "m"));
  if (start < 0) return null;
  const afterFirstLine = source.indexOf("\n", start) + 1;
  const next = source.slice(afterFirstLine).search(NEXT_TOP_LEVEL_DECLARATION);
  return next < 0 ? source.slice(start) : source.slice(start, afterFirstLine + next);
}

function findDeviationProblems(deviation: ShadcnDeviation, source: string): string[] {
  const scope = deviation.within ? sliceTopLevelDeclaration(source, deviation.within) : source;
  if (scope === null) {
    return [
      `declaração \`${deviation.within}\` não encontrada (renomeada no upstream? ajuste \`within\`)`,
    ];
  }
  const missing = (deviation.must_contain ?? []).filter(
    (pattern) => !new RegExp(pattern, "m").test(scope)
  );
  const forbidden = (deviation.must_not_contain ?? []).filter((pattern) =>
    new RegExp(pattern, "m").test(scope)
  );
  return [
    ...missing.map((pattern) => `falta: /${pattern}/`),
    ...forbidden.map((pattern) => `proibido presente: /${pattern}/`),
  ];
}

const config = readJson<ShadcnDeviations>(join(__dirname, "..", "shadcn-deviations.json"));
const family = detectStyleFamily();
const applicable = config.deviations.filter(
  (deviation) =>
    (deviation.families ?? [family]).includes(family) &&
    !(config.repo in (deviation.exceptions ?? {}))
);

describe(`desvios da frota nas primitivas shadcn (${config.repo}, família ${family})`, () => {
  it.each(applicable.map((deviation) => [deviation.id, deviation] as const))(
    "%s",
    (_id, deviation) => {
      const path = join(UI_DIR, deviation.file);
      if (!existsSync(path)) return; // primitive not installed in this app
      const problems = findDeviationProblems(deviation, readFileSync(path, "utf8"));
      if (problems.length === 0) return;
      const where = `components/ui/${deviation.file}${deviation.within ? ` (${deviation.within})` : ""}`;
      throw new Error(
        [
          `[${config.repo}] ${where} perdeu o desvio "${deviation.id}" (desde ${deviation.since}):`,
          ...problems.map((problem) => `  - ${problem}`),
          `Por quê: ${deviation.reason}`,
          `Reaplique na primitiva (não no call site). Detalhe: skills/frontend/references/${deviation.ref}`,
          "The fleet deviation was dropped (shadcn overwrite or upgrade?): re-apply it in the primitive,",
          "or retire it in the central stack/shadcn-deviations.json if upstream now covers it.",
        ].join("\n")
      );
    }
  );
});
