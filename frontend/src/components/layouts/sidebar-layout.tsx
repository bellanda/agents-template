import { AppBottomNav } from "@/components/layouts/AppBottomNav";
import { AppSidebar } from "@/components/sidebar/app-sidebar";
import { InstallInstructionsDialog } from "@/components/pwa/InstallAppButton";
import { AppStyleWelcomeDialog, AppStylePicker } from "@/components/theme";
import { AppReloadButton } from "@/components/ui/app-reload-button";
import {
  CommandPalette,
  CommandPaletteProvider,
  CommandPaletteTrigger,
} from "@/components/ui/command-palette";
import { Separator } from "@/components/ui/separator";
import { SelectionBarHost } from "@/components/ui/selection-bar";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useAppStyleAccountSync } from "@/hooks/useAppStyle";
import { useTemplatePaletteGroups } from "@/lib/navigation/palette-sources";
import { Outlet } from "@tanstack/react-router";
import type { ReactNode } from "react";

interface SidebarLayoutProps {
  children?: ReactNode;
}

export function SidebarLayout({ children }: SidebarLayoutProps) {
  useAppStyleAccountSync();
  return (
    <TooltipProvider>
      <CommandPaletteProvider>
        <SidebarProvider>
          <AppSidebar />
          <SidebarInset className="h-dvh min-h-0">
            <header
              data-app-header
              className="flex min-h-12 shrink-0 items-center gap-2 border-b px-4 pt-[env(safe-area-inset-top)] transition-[width,height] ease-linear group-has-data-[collapsible=icon]/sidebar-wrapper:min-h-12"
            >
              <SidebarTrigger className="-ml-1" />
              <Separator orientation="vertical" />
              <span className="text-muted-foreground text-sm font-medium">Agents Template</span>
              <div className="ml-auto flex items-center gap-2">
                <CommandPaletteTrigger />
                <AppReloadButton />
                <AppStylePicker />
              </div>
            </header>
            {/* flex-1 + min-h-0 inside a `h-dvh` inset (not `100vh - 3rem`): with viewport-fit=cover the
              header grows by the safe-area inset, and `vh` is the LARGE viewport on iOS. */}
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden pb-[calc(max(env(safe-area-inset-bottom),var(--bottom-nav-h))+var(--selection-bar-h))]">
              {children || <Outlet />}
            </div>
            {/* Bulk selection bar slot (usuário, 2026-12-01): LAST child of the inset, outside the
              scroller, so the bar sticks to the bottom of the content column. See ui/selection-bar.tsx. */}
            <SelectionBarHost />
          </SidebarInset>
          {/* Só na casca de trabalho: tela operacional/kiosk/pública nunca monta este dialog. */}
          <AppStyleWelcomeDialog />
          {/* Passos de "Instalar app" no iOS. O item que o abre (`InstallAppMenuItem`) mora no menu do
            usuário do app real (o template não tem auth nem esse menu): ver `pwa-mobile.md` §6. */}
          <InstallInstructionsDialog />
          {/* Ctrl+K palette and the phone bottom bar (padrão da frota, 2026-11-24). */}
          <CommandPalette useGroups={useTemplatePaletteGroups} />
          <AppBottomNav />
        </SidebarProvider>
      </CommandPaletteProvider>
    </TooltipProvider>
  );
}
