/**
 * Warning ratchet of the visual QA harness (2026-11-30; app-agnostic, shared byte-for-byte).
 *
 * Until now the `warn` findings were triaged by hand on every run (21 dismissed as false positives
 * in one sweep) and a new one drowned in the old ones. Same design as the fleet's other ratchets
 * (`mutation-refresh-guard.test.ts`, `write_route_coverage.py`): what is accepted today is written
 * down WITH A REASON in `e2e/visual/warnings-baseline.json`, and a run fails when
 *  - a warning is not in the baseline, or happens more often than accepted (new debt);
 *  - a baseline entry is no longer produced, or less often (lower the baseline: it only shrinks);
 *  - an entry has no real reason (empty or the `TODO` placeholder);
 *  - an entry sits at `MAX_FINDINGS_PER_KIND`: the checks stop collecting there, so "12 accepted"
 *    hid any number of findings behind one reason (revisão independente 2026-12-01). Such an entry
 *    cannot be accepted, with any reason or after an update: fix the cause until it drops below.
 * Only the routes that RAN are compared, so a `--grep` run never calls the rest stale.
 * `hard` findings never enter the baseline: they fail the test itself.
 *
 * Key = `<routeId>|<state>|<kind>`; `state` is the finding's viewport (`mobile`, `mobile-xl`,
 * `tablet`, `desktop`, plus `-filters` / `-more-filters` for the states the harness opens).
 * The selector is not part of the key (it carries text and class names, too unstable); `count`
 * holds how many times the kind fires there. `*` as routeId accepts a warning of the shell chrome
 * on every route (count = the most on any single route); it is only checked for staleness on a
 * full run.
 */
import { existsSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { MAX_FINDINGS_PER_KIND, type Finding } from "./checks";

export const BASELINE_PATH = "e2e/visual/warnings-baseline.json";
export const VISUAL_OUT_DIR = "test-results/visual";
export const PARTS_DIR = `${VISUAL_OUT_DIR}/_parts`;
export const TODO_REASON = "TODO: motivo";
const ANY_ROUTE = "*";

export interface BaselineEntry {
  count: number;
  reason: string;
}
export type WarningsBaseline = Record<string, BaselineEntry>;

/** What one test (route x project) wrote: the states it measured and what it found. */
export interface RunPart {
  routeId: string;
  /** Every state this test owns, opened or not: a baseline entry for one of them is comparable. */
  states: string[];
  findings: Finding[];
  /** `<viewport>-part-N.png` of a page taller than the capped full-page shot (the first state). */
  pageParts?: string[];
}

/**
 * A FULL run starts from an empty output folder: PNGs of routes that no longer exist (emporion
 * 2026-11-30: `style-emporion-escuro/` and `tablet-scroll-*` from weeks before) were read as
 * fresh evidence next to the new ones. A filtered run (`--grep`) keeps everything: the report
 * still needs the parts and PNGs of the routes that did not run now.
 */
export function clearPreviousRun(outDir: string, isFullRun: boolean): void {
  if (isFullRun) rmSync(outDir, { recursive: true, force: true });
}

export function readRunParts(sinceMs = 0): RunPart[] {
  if (!existsSync(PARTS_DIR)) return [];
  return (
    readdirSync(PARTS_DIR)
      .filter((file) => file.endsWith(".json"))
      .sort()
      .map((file) => `${PARTS_DIR}/${file}`)
      .filter((path) => statSync(path).mtimeMs >= sinceMs)
      .map((path) => JSON.parse(readFileSync(path, "utf8")) as RunPart)
      // A filtered run keeps older parts: the ones written before 2026-11-30 are bare arrays.
      .filter((part) => !Array.isArray(part))
  );
}

export function readBaseline(): WarningsBaseline {
  if (!existsSync(BASELINE_PATH)) return {};
  return JSON.parse(readFileSync(BASELINE_PATH, "utf8")) as WarningsBaseline;
}

export function writeBaseline(baseline: WarningsBaseline): void {
  const sorted = Object.fromEntries(
    Object.entries(baseline).sort(([a], [b]) => a.localeCompare(b))
  );
  writeFileSync(BASELINE_PATH, JSON.stringify(sorted, null, 2) + "\n");
}

const keyOf = (routeId: string, state: string, kind: string) => `${routeId}|${state}|${kind}`;
const wildcardOf = (key: string) => [ANY_ROUTE, ...key.split("|").slice(1)].join("|");
const isWildcard = (key: string) => key.startsWith(`${ANY_ROUTE}|`);
const hasRealReason = (entry: BaselineEntry) =>
  entry.reason.trim() !== "" && !entry.reason.startsWith("TODO");

export function countWarnings(parts: RunPart[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const part of parts) {
    for (const finding of part.findings) {
      if (finding.severity !== "warn") continue;
      const key = keyOf(finding.routeId, finding.viewport, finding.kind);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  return counts;
}

/** `<routeId>|<state>|` prefixes of everything that ran. */
function ranPrefixes(parts: RunPart[]): Set<string> {
  return new Set(parts.flatMap((part) => part.states.map((state) => `${part.routeId}|${state}|`)));
}

function mostOnAnyRoute(counts: Map<string, number>, wildcardKey: string): number {
  const onRoutes = [...counts].filter(([key]) => wildcardOf(key) === wildcardKey);
  return Math.max(0, ...onRoutes.map(([, count]) => count));
}

/**
 * Problems that make the run fail (empty = clean). `isFullRun` = no `--grep`: only then a `*`
 * entry can be called stale.
 */
export function compareWithBaseline(
  baseline: WarningsBaseline,
  parts: RunPart[],
  isFullRun: boolean
): string[] {
  const counts = countWarnings(parts);
  const ran = ranPrefixes(parts);
  const problems: string[] = [];
  for (const [key, count] of counts) {
    const accepted = Math.max(baseline[key]?.count ?? 0, baseline[wildcardOf(key)]?.count ?? 0);
    if (count > accepted)
      problems.push(`new warning: ${key} fired ${count}x, baseline accepts ${accepted}`);
  }
  for (const [key, entry] of Object.entries(baseline)) {
    if (!hasRealReason(entry)) problems.push(`baseline entry without a real reason: ${key}`);
    if (entry.count >= MAX_FINDINGS_PER_KIND)
      problems.push(
        `count at the per-kind cap: ${key} accepts ${entry.count}x (cap ${MAX_FINDINGS_PER_KIND}): fix the cause, the cap hides the real number`
      );
    const comparable = isWildcard(key)
      ? isFullRun
      : ran.has(key.slice(0, key.lastIndexOf("|") + 1));
    if (!comparable) continue;
    const produced = isWildcard(key) ? mostOnAnyRoute(counts, key) : (counts.get(key) ?? 0);
    if (produced < entry.count)
      problems.push(
        `baseline is stale: ${key} accepts ${entry.count}x but the run produced ${produced}x (lower it: UPDATE_VISUAL_BASELINE=1)`
      );
  }
  return problems;
}

/**
 * The baseline after this run: counts follow the run for the routes that ran, reasons are kept,
 * new entries get `TODO_REASON` (which still fails until a person writes the real reason), and
 * entries of routes that did not run stay untouched. An entry at the per-kind cap is written as
 * produced and keeps failing in `compareWithBaseline`: an update never launders it.
 */
export function rebuildBaseline(
  baseline: WarningsBaseline,
  parts: RunPart[],
  isFullRun: boolean
): WarningsBaseline {
  const counts = countWarnings(parts);
  const ran = ranPrefixes(parts);
  const next: WarningsBaseline = {};
  for (const [key, entry] of Object.entries(baseline)) {
    if (isWildcard(key)) {
      const produced = isFullRun ? mostOnAnyRoute(counts, key) : entry.count;
      if (produced > 0)
        next[key] = { count: Math.min(entry.count, produced), reason: entry.reason };
    } else if (!ran.has(key.slice(0, key.lastIndexOf("|") + 1))) {
      next[key] = entry;
    }
  }
  for (const [key, count] of counts) {
    if (count <= (next[wildcardOf(key)]?.count ?? 0)) continue;
    next[key] = { count, reason: baseline[key]?.reason ?? TODO_REASON };
  }
  return next;
}
