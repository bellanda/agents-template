/**
 * Phone bottom bar shortcuts (padrão da frota, 2026-11-24). Pure: the component resolves hooks,
 * this decides which shortcuts a person gets. Ids are the ones of `nav-items` plus `search`
 * (opens Ctrl+K). A person with two roles follows both: lists merge round-robin in role order,
 * no repeats, capped at 4. The template has no auth, so everyone is a "member"; a real app maps
 * its roles/functions here.
 */
import { NAV_ITEMS, type NavItem } from "@/lib/navigation/nav-items";

export const BOTTOM_NAV_SLOTS = 4;
export const SEARCH_SHORTCUT_ID = "search";

export type AppRole = "member";

export const ROLE_SHORTCUTS: Readonly<Record<AppRole, readonly string[]>> = {
  member: ["new-chat", "agent-config", SEARCH_SHORTCUT_ID],
};

/** Fills the slots a person's roles leave empty (no role, or something they cannot open). */
export const FALLBACK_SHORTCUTS: readonly string[] = [
  "new-chat",
  "agent-config",
  SEARCH_SHORTCUT_ID,
];

export interface BottomNavInput {
  roles: readonly string[];
  /** Entries the person may open; defaults to every nav item (no gates in the template). */
  items?: readonly NavItem[];
  /** Override of `ROLE_SHORTCUTS` (tests; an app with several roles keeps it in the constant). */
  roleShortcuts?: Readonly<Record<string, readonly string[] | undefined>>;
}

export type BottomNavShortcut = { kind: "search" } | { kind: "link"; id: string; item: NavItem };

/** Round-robin by position: first of each role, then second of each, ... */
function interleave(lists: readonly (readonly string[])[]): string[] {
  const longest = Math.max(0, ...lists.map((list) => list.length));
  const merged: string[] = [];
  for (let index = 0; index < longest; index += 1) {
    for (const list of lists) {
      if (index < list.length) merged.push(list[index]);
    }
  }
  return merged;
}

/** The shortcuts of the bar (the last item, "Menu", belongs to the component). */
export function bottomNavShortcuts(input: BottomNavInput): BottomNavShortcut[] {
  const items = input.items ?? NAV_ITEMS;
  const table: Readonly<Record<string, readonly string[] | undefined>> =
    input.roleShortcuts ?? ROLE_SHORTCUTS;
  const roleLists = input.roles.map((role) => table[role] ?? []);
  const wanted = [...interleave(roleLists), ...FALLBACK_SHORTCUTS];
  const picked: BottomNavShortcut[] = [];
  const seen = new Set<string>();
  for (const id of wanted) {
    if (picked.length === BOTTOM_NAV_SLOTS) break;
    if (seen.has(id)) continue;
    seen.add(id);
    if (id === SEARCH_SHORTCUT_ID) {
      picked.push({ kind: "search" });
      continue;
    }
    const item = items.find((candidate) => candidate.id === id);
    if (item) picked.push({ kind: "link", id, item });
  }
  return picked;
}
