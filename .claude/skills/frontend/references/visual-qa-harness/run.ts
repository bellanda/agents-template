/**
 * `bun run qa:visual [-- <playwright args>]`: runs the visual projects, merges the report and
 * checks the warnings against the baseline (`warnings-baseline.ts`). Exit code is non-zero when a
 * test failed (hard finding) OR the ratchet found a new/stale/unexplained warning.
 * Extra args go straight to Playwright, e.g. `bun run qa:visual -- --grep vehicle-sale`.
 * A run without `--grep`/`-g` clears the whole output folder (parts and the PNGs of every route,
 * so nothing stale sits next to the new shots); a filtered one keeps it all, so the report
 * then mixes fresh findings for the filtered routes with the previous run's for the others (the
 * ratchet only compares what ran now). Other args (`--workers=2`) do not count as a filter.
 * `UPDATE_VISUAL_BASELINE=1` rewrites `warnings-baseline.json` for the routes that ran: reasons
 * are kept, new entries get "TODO: motivo" and keep failing until a person writes the reason.
 */
import { spawnSync } from "node:child_process";
import {
  BASELINE_PATH,
  VISUAL_OUT_DIR,
  clearPreviousRun,
  compareWithBaseline,
  readBaseline,
  readRunParts,
  rebuildBaseline,
  writeBaseline,
} from "./warnings-baseline";

// `visual-mobile-xl` = the phone with the largest font size. It runs on every route: one more
// project of four (+1/3 runtime) on a sweep that by policy is rare, and a `--grep` run of one
// screen costs seconds either way; a per-route subset would be one more list to forget.
const VISUAL_PROJECTS = ["visual-mobile", "visual-mobile-xl", "visual-tablet", "visual-desktop"];

const extraArgs = process.argv.slice(2);
const isFullRun = !extraArgs.some((arg) => arg === "-g" || arg.startsWith("--grep"));
clearPreviousRun(VISUAL_OUT_DIR, isFullRun);

const startedAtMs = Date.now();
const playwright = spawnSync(
  "bunx",
  ["playwright", "test", ...VISUAL_PROJECTS.map((name) => `--project=${name}`), ...extraArgs],
  { stdio: "inherit" }
);
spawnSync("bun", ["e2e/visual/build-report.ts"], { stdio: "inherit" });

const ranParts = readRunParts(startedAtMs);
if (process.env.UPDATE_VISUAL_BASELINE === "1") {
  writeBaseline(rebuildBaseline(readBaseline(), ranParts, isFullRun));
  console.log(`visual QA: ${BASELINE_PATH} rewritten for ${ranParts.length} route x viewport runs`);
}
const ratchetProblems = compareWithBaseline(readBaseline(), ranParts, isFullRun);
if (ratchetProblems.length > 0) {
  console.error(
    `visual QA: ${ratchetProblems.length} warning(s) differ from ${BASELINE_PATH}:\n` +
      ratchetProblems.map((problem) => `  - ${problem}`).join("\n") +
      "\nFix the screen, or accept with a reason: UPDATE_VISUAL_BASELINE=1 bun run qa:visual -- --grep <route>"
  );
}
process.exit(
  playwright.status !== 0 ? (playwright.status ?? 1) : ratchetProblems.length > 0 ? 1 : 0
);
