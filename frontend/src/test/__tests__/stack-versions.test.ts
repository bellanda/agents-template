// @vitest-environment node
// STACK VERSIONS LOCKSTEP CHECK. Shipped UNEDITED by `rules.py` (Config Files/agents/stack/) into
// every app at `frontend/src/test/__tests__/`; do not edit the propagated copy.
//
// Why: the fleet's standards (shared widgets, shadcn deviations, visual QA) are written on top of
// ONE stack. An app that bumps a package alone, or stays behind, silently forks them (user
// decision 2026-11-30: "padrões criados em cima da nossa Stack sempre, e sempre quando a Stack
// fizer atualizações propagamos"). Versions only move in a fleet-wide "onda da stack"; the
// runbook is `skills/frontend/references/stack-upgrade.md`.
//
// How: `../stack-versions.json` (written by `rules.py` from the central `stack/stack-versions.json`
// plus this app's `repo` name) holds the exact RANGE strings. This test compares them with the
// app's package.json and fails listing every mismatch with the command that fixes it. Ranges are
// compared as strings on purpose: `^19.3.0` vs `^19.3.1` resolve alike today and apart tomorrow.
// No network, no lockfile parsing. Never "fix" the propagated JSON by hand.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "vitest";

interface StackPackage {
  range: string;
  /** core = must exist in the app; domain = must match only when the app has it */
  tier: "core" | "domain";
  group: string;
  dev?: boolean;
  note?: string;
  /** repo -> why this app may lack a core package */
  absent_ok?: Record<string, string>;
}

interface StackOverride {
  /** null = the override is forbidden */
  range: string | null;
  note: string;
}

interface StackVersions {
  repo: string;
  updated: string;
  packages: Record<string, StackPackage>;
  overrides: Record<string, StackOverride>;
}

interface PackageJson {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  overrides?: Record<string, string>;
}

interface StackMismatch {
  problem: string;
  /** `bun add` argument, when the fix is an install */
  install?: { spec: string; dev: boolean };
}

// __dirname = <repo>/frontend/src/test/__tests__
const FRONTEND_ROOT = join(__dirname, "..", "..", "..");

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, "utf8")) as T;
}

function findPackageMismatches(stack: StackVersions, pkg: PackageJson): StackMismatch[] {
  const installed = { ...pkg.dependencies, ...pkg.devDependencies };
  return Object.entries(stack.packages).flatMap(([name, wanted]): StackMismatch[] => {
    const actual = installed[name];
    const install = { spec: `${name}@${wanted.range}`, dev: wanted.dev === true };
    if (actual === wanted.range) return [];
    if (actual !== undefined) {
      return [
        {
          problem: `${name}: package.json tem "${actual}", a frota usa "${wanted.range}"`,
          install,
        },
      ];
    }
    if (wanted.tier === "domain" || stack.repo in (wanted.absent_ok ?? {})) return [];
    return [{ problem: `${name}: ausente, e é pacote core da frota ("${wanted.range}")`, install }];
  });
}

function findOverrideMismatches(stack: StackVersions, pkg: PackageJson): StackMismatch[] {
  const overrides = pkg.overrides ?? {};
  return Object.entries(stack.overrides).flatMap(([name, wanted]): StackMismatch[] => {
    const actual = overrides[name];
    if (actual === undefined || actual === wanted.range) return [];
    const fix =
      wanted.range === null
        ? "remova a chave de `overrides` e rode `bun install`"
        : `troque para "${wanted.range}" e rode \`bun install\``;
    return [{ problem: `overrides."${name}" = "${actual}": ${fix}. ${wanted.note}` }];
  });
}

function formatInstallCommands(mismatches: StackMismatch[]): string[] {
  const specs = mismatches.flatMap((m) => (m.install ? [m.install] : []));
  const runtime = specs.filter((s) => !s.dev).map((s) => s.spec);
  const dev = specs.filter((s) => s.dev).map((s) => s.spec);
  return [
    ...(runtime.length ? [`bun add ${runtime.join(" ")}`] : []),
    ...(dev.length ? [`bun add -d ${dev.join(" ")}`] : []),
  ];
}

function formatStackReport(stack: StackVersions, mismatches: StackMismatch[]): string {
  return [
    `[${stack.repo}] ${mismatches.length} divergência(s) da stack da frota (stack-versions.json de ${stack.updated}):`,
    ...mismatches.map((m) => `  - ${m.problem}`),
    "",
    "Correção (em frontend/):",
    ...formatInstallCommands(mismatches).map((command) => `  ${command}`),
    "",
    "Versão só muda em onda da stack, nos 7 repos juntos (skills/frontend/references/stack-upgrade.md).",
    "Stack versions only move fleet-wide: change the central stack/stack-versions.json and run rules.py;",
    "never edit src/test/stack-versions.json or bump one app alone.",
  ].join("\n");
}

describe("stack da frota", () => {
  it("package.json usa exatamente as faixas de stack-versions.json", () => {
    const stack = readJson<StackVersions>(join(__dirname, "..", "stack-versions.json"));
    const pkg = readJson<PackageJson>(join(FRONTEND_ROOT, "package.json"));
    const mismatches = [
      ...findPackageMismatches(stack, pkg),
      ...findOverrideMismatches(stack, pkg),
    ];
    if (mismatches.length > 0) throw new Error(formatStackReport(stack, mismatches));
  });
});
