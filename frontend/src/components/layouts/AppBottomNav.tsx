/**
 * Template binding of the generic phone bottom bar: shortcuts from `bottom-nav.ts`, the last item
 * opens the sidebar. Hidden on an open conversation (`/chat/…`): the composer owns the bottom edge.
 */
import { useCommandPalette } from "@/components/ui/command-palette";
import { MobileBottomNav, type MobileBottomNavItem } from "@/components/ui/mobile-bottom-nav";
import { useSidebar } from "@/components/ui/sidebar";
import { bottomNavShortcuts } from "@/lib/navigation/bottom-nav";
import { isNavItemActive } from "@/lib/navigation/nav-items";
import { newChatLocation } from "@/lib/navigation/new-chat";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { LuMenu, LuSearch } from "react-icons/lu";

/** The template has no auth: every person is a "member". */
const TEMPLATE_ROLES = ["member"] as const;
const CHAT_PATH_PREFIX = "/chat/";

export function AppBottomNav() {
  const { setOpenMobile } = useSidebar();
  const { setOpen: setPaletteOpen } = useCommandPalette();
  const { pathname } = useLocation();
  const navigate = useNavigate();

  const entries: MobileBottomNavItem[] = bottomNavShortcuts({ roles: TEMPLATE_ROLES }).map(
    (shortcut) => {
      if (shortcut.kind === "search") {
        return {
          id: "search",
          label: "Buscar",
          icon: LuSearch,
          onSelect: () => setPaletteOpen(true),
          isActive: false,
        };
      }
      const { item } = shortcut;
      return {
        id: item.id,
        label: item.label,
        icon: item.icon,
        isActive: isNavItemActive(item, pathname),
        ...(item.to ? { href: item.to } : { onSelect: () => void navigate(newChatLocation()) }),
      };
    }
  );
  entries.push({
    id: "menu",
    label: "Menu",
    icon: LuMenu,
    onSelect: () => setOpenMobile(true),
    isActive: false,
  });

  return <MobileBottomNav items={entries} hidden={pathname.startsWith(CHAT_PATH_PREFIX)} />;
}
