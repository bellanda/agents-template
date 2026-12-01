/**
 * Merges the per-test JSON parts into `test-results/visual/report.json` + `report.md`.
 * Run by `bun run qa:visual` after Playwright (pass or fail).
 */
import { mkdirSync, writeFileSync } from "node:fs";
import type { Finding } from "./checks";
import { readRunParts, VISUAL_OUT_DIR } from "./warnings-baseline";

const DIR = VISUAL_OUT_DIR;

const runParts = readRunParts();
const findings: Finding[] = runParts.flatMap((part) => part.findings);

// First run with zero executed tests: the folder does not exist yet.
mkdirSync(DIR, { recursive: true });
writeFileSync(`${DIR}/report.json`, JSON.stringify(findings, null, 2));

const hard = findings.filter((f) => f.severity === "hard");
const warn = findings.filter((f) => f.severity === "warn");
const lines = [
  "# Visual QA report",
  "",
  `${hard.length} hard, ${warn.length} warnings. Screenshots: \`${DIR}/<route-id>/<viewport>.png\``,
];
for (const [title, list] of [
  ["Hard (fail)", hard],
  ["Warnings", warn],
] as const) {
  lines.push("", `## ${title}`, "");
  if (list.length === 0) lines.push("none");
  // Same kind+selector+viewport on many routes = shell chrome: one line with the route list.
  const groups = new Map<string, Finding[]>();
  for (const f of list) {
    const key = `${f.viewport}|${f.kind}|${f.selector}`;
    groups.set(key, [...(groups.get(key) ?? []), f]);
  }
  for (const group of groups.values()) {
    const first = group[0];
    const where =
      group.length > 1
        ? `${group.length} routes (${group.map((f) => f.routeId).join(", ")})`
        : `\`${first.routeId}\``;
    // A finding below the captured area has its own PNG (`shootFindingsBelowCapture`).
    const shots = group.flatMap((f) => (f.shot ? [`\`${DIR}/${f.routeId}/${f.shot}\``] : []));
    const seeShot = shots.length > 0 ? ` - outside the route PNG, see ${shots[0]}` : "";
    lines.push(
      `- ${where} / ${first.viewport} / **${first.kind}** \`${first.selector}\` - ${first.detail}${seeShot}`
    );
  }
}
// Pages taller than the capped `<viewport>.png`: the rest is in these slices, to be LOOKED at.
const longPages = runParts.filter((part) => (part.pageParts ?? []).length > 0);
if (longPages.length > 0) lines.push("", "## Long pages (look at every part)", "");
for (const part of longPages) {
  const shots = (part.pageParts ?? []).map((name) => `\`${name}\``).join(", ");
  lines.push(`- \`${DIR}/${part.routeId}/\` / ${part.states[0]}: ${shots}`);
}
writeFileSync(`${DIR}/report.md`, lines.join("\n") + "\n");
console.log(`visual QA: ${hard.length} hard, ${warn.length} warnings -> ${DIR}/report.md`);
