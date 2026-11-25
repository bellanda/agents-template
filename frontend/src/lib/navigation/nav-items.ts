/**
 * Single source of the app's navigation entries (padrão da frota, 2026-11-24): the sidebar, the
 * Ctrl+K palette and the phone bottom bar all read this array, so a label or a gate changes in
 * ONE place. The template has no auth, so there are no gates; an app with permissions adds
 * `visibleNavItems(can)` here and mirrors its route `beforeLoad`s.
 */
import { PlusIcon, SlidersHorizontalIcon } from "@phosphor-icons/react";
import type { ComponentType } from "react";

export interface NavItem {
  id: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  /** Static path; absent for "new-chat", whose url carries a fresh session (`newChatHref`). */
  to?: string;
  /** Path prefix that makes the entry "active" (bottom bar highlight). */
  activePrefix: string;
}

export const NEW_CHAT_ITEM: NavItem = {
  id: "new-chat",
  label: "Nova conversa",
  icon: PlusIcon,
  activePrefix: "/chat/",
};

/** The sidebar renders this entry with its own button, from the same data. */
export const AGENT_CONFIG_ITEM = {
  id: "agent-config",
  label: "Instruções do agente",
  icon: SlidersHorizontalIcon,
  to: "/agent-config",
  activePrefix: "/agent-config",
} as const satisfies NavItem;

export const NAV_ITEMS: readonly NavItem[] = [NEW_CHAT_ITEM, AGENT_CONFIG_ITEM];

export function isNavItemActive(item: NavItem, pathname: string): boolean {
  return pathname.startsWith(item.activePrefix);
}
