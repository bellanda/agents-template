import { useAppStyleMode } from "@/hooks/useAppStyle";
import { Toaster as Sonner, type ToasterProps } from "sonner";

/**
 * Toaster único do app. `richColors` (padrão da frota, 2026-10-22): erro vermelho, sucesso
 * verde, aviso amarelo, info azul. O tema vem do modo do estilo ativo (`useAppStyleMode`, sempre "light"/"dark").
 */
const Toaster = ({ ...props }: ToasterProps) => {
  const theme = useAppStyleMode();

  return (
    <Sonner
      theme={theme}
      richColors
      className="toaster group"
      position="top-right"
      // `--selection-bar-h`: the toast also rises above the bulk selection bar (2026-12-01).
      offset={{
        bottom:
          "calc(var(--app-safe-bottom) + var(--bottom-nav-h) + var(--selection-bar-h) + 1.5rem)",
      }}
      mobileOffset={{
        bottom:
          "calc(var(--app-safe-bottom) + var(--bottom-nav-h) + var(--selection-bar-h) + 1rem)",
      }}
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
          "--border-radius": "var(--radius)",
        } as React.CSSProperties
      }
      {...props}
    />
  );
};

export { Toaster };
