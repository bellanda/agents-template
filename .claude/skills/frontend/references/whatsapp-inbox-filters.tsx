/**
 * InboxFilterBar — cabeçalho de UMA linha da lista de conversas do inbox WhatsApp (2026-11-30).
 *
 * Antes o topo da lista empilhava título + seletor de dono + busca + chips + filtro de campanha
 * (~40% da tela do celular). Agora: [busca] [Filtros ⓝ] [slot extra ⓝ] e, SÓ com filtro aplicado,
 * uma linha rolável de chips removíveis. Os controles de filtro vivem num `FormDialog`
 * (Limpar / Aplicar), nunca num popover aninhado.
 *
 * Puramente apresentacional e agnóstico de app: o `ChatSidebar` de cada app diverge, então quem
 * usa decide (a) quais chips existem, (b) o rascunho dos filtros dentro do dialog e (c) como o
 * Aplicar/Limpar grava na URL (`validateSearch`). Este arquivo não conhece rota, permissão nem API.
 *
 * Copiado byte a byte para `components/whatsapp/InboxFilterBar.tsx` de kailos e emporion.
 * Depende de `ui/button`, `ui/badge`, `ui/form-dialog` e `react-icons/lu`.
 */
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/ui/form-dialog";
import { cn } from "@/lib/utils";
import { useState, type ComponentProps, type ReactNode } from "react";
import { LuListFilter, LuX } from "react-icons/lu";

export interface InboxFilterChip {
  /** Estável (ex.: "owner", "unread", "campaign"): vira a key e o nome acessível do "×". */
  key: string;
  label: string;
  onRemove: () => void;
}

/**
 * Botão-ícone com badge de contagem, o mesmo desenho do botão de filtro do `ListToolbar`.
 * Exportado para o slot extra (kailos: "Perguntas"); aceita `ref` (o balão de onboarding ancora nele).
 */
export function InboxBadgeButton({
  icon,
  label,
  count = 0,
  isNew = false,
  className,
  ...props
}: Omit<ComponentProps<typeof Button>, "children"> & {
  icon: ReactNode;
  /** Nome acessível base; com `count > 0` vira "<label> (<count>)". */
  label: string;
  count?: number;
  /** Unseen content (kailos: escalação ainda não aberta): small dot beside the count. */
  isNew?: boolean;
}) {
  return (
    <Button
      type="button"
      variant="outline"
      size="icon"
      className={cn("relative size-9 shrink-0", className)}
      aria-label={count > 0 ? `${label} (${count})` : label}
      {...props}
    >
      {icon}
      {isNew ? (
        <span
          aria-hidden
          data-slot="inbox-new-dot"
          title="novo"
          className="bg-primary ring-background absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full ring-2"
        />
      ) : null}
      {count > 0 ? (
        <Badge
          variant="secondary"
          className="absolute -top-1.5 -right-1.5 h-4 min-w-4 justify-center px-1 text-[0.625rem] tabular-nums"
        >
          {count}
        </Badge>
      ) : null}
    </Button>
  );
}

export interface InboxFilterBarProps {
  /** O campo de busca (cada app injeta o seu `ChatSearchInput`). */
  search: ReactNode;
  /** Filtros aplicados (derivados da URL). Vazio → a linha de chips nem renderiza. */
  chips: InboxFilterChip[];
  /** Nº no badge; default = `chips.length`. */
  filterCount?: number;
  /** Controles do dialog (rascunho controlado pelo chamador). */
  children: ReactNode;
  /** O dialog abriu: o chamador reinicia o rascunho a partir da URL. */
  onOpen: () => void;
  /** Aplicar: grava o rascunho na URL. O dialog fecha sozinho. */
  onApply: () => void;
  /** Limpar: volta tudo ao padrão (também grava). O dialog fecha sozinho. */
  onClear: () => void;
  dialogTitle?: string;
  /** `false` quando o usuário não tem NENHUM controle de filtro (papel sem permissões): sem botão nem dialog vazio. */
  showFilters?: boolean;
  /** Slot depois do botão Filtros (ex.: `InboxBadgeButton` "Perguntas"). */
  trailing?: ReactNode;
  className?: string;
}

export function InboxFilterBar({
  search,
  chips,
  filterCount,
  children,
  onOpen,
  onApply,
  onClear,
  dialogTitle = "Filtros",
  showFilters = true,
  trailing,
  className,
}: InboxFilterBarProps) {
  const [open, setOpen] = useState(false);
  const count = filterCount ?? chips.length;

  const handleOpenChange = (next: boolean) => {
    if (next) onOpen();
    setOpen(next);
  };

  return (
    <div className={cn("space-y-2", className)}>
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">{search}</div>
        {showFilters ? (
          <InboxBadgeButton
            icon={<LuListFilter className="size-4" />}
            label="Filtros"
            count={count}
            onClick={() => handleOpenChange(true)}
          />
        ) : null}
        {trailing}
      </div>

      {chips.length > 0 ? (
        <ul
          aria-label="Filtros aplicados"
          data-scroll-x="filtros aplicados"
          className="-mx-3 flex [scrollbar-width:none] flex-nowrap gap-1.5 overflow-x-auto px-3 pb-0.5 [&::-webkit-scrollbar]:hidden"
        >
          {chips.map((chip) => (
            <li key={chip.key} className="shrink-0">
              {/* Unread tokens, not --wa-teal + white: small text on #00a884 is ~3:1; the unread pair is
                  >= 4.5:1 in light and dark (padrões de tela 2026-12-01). */}
              <button
                type="button"
                onClick={chip.onRemove}
                aria-label={`Remover filtro: ${chip.label}`}
                className="inline-flex h-7 max-w-[14rem] items-center gap-1 rounded-full border border-transparent bg-[var(--wa-unread-bg)] pr-2 pl-3 text-xs font-medium whitespace-nowrap text-[var(--wa-unread-fg)] pointer-coarse:min-h-9"
              >
                <span className="truncate">{chip.label}</span>
                <LuX className="size-3.5 shrink-0" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      <FormDialog
        open={open}
        onOpenChange={handleOpenChange}
        title={dialogTitle}
        size="sm"
        bodyClassName="space-y-4"
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                onClear();
                setOpen(false);
              }}
            >
              Limpar
            </Button>
            <Button
              type="button"
              onClick={() => {
                onApply();
                setOpen(false);
              }}
            >
              Aplicar
            </Button>
          </>
        }
      >
        {children}
      </FormDialog>
    </div>
  );
}
