import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { ToolbarMenuAction } from "@/components/ui/list-options";
import { formatDecimal } from "@/lib/utils/money";
import type { ReactNode } from "react";
import { LuListChecks, LuLoaderCircle } from "react-icons/lu";

interface BulkActionsMenuProps {
  /** Quantos itens estão marcados (em todas as páginas). */
  count: number;
  /** Itens da página visível — é o alcance real do "selecionar a página". */
  pageItemCount: number;
  allOnPageSelected: boolean;
  /** Teto da ação em lote (o mesmo passado ao `useListSelection`); sem ele, sem aviso de limite. */
  maxSelected?: number;
  /**
   * Alcance do "selecionar" dito no item: "desta página" em lista paginada por
   * número, "carregados" em scroll infinito (`useInfiniteList`).
   */
  scopeLabel?: string;
  onTogglePage: () => void;
  onClear: () => void;
  /**
   * Opcional — "Selecionar todos os N da lista": `matchingCount` = total do filtro atual
   * (`list.total`) e `onSelectAllMatching` busca todas as páginas (`useSelectAllMatching`) e
   * entrega ao `useListSelection.replaceAll`. Sem os dois, o menu só oferece a página.
   */
  matchingCount?: number;
  onSelectAllMatching?: () => void;
  /** Busca do "todos da lista" em andamento: spinner no botão e item travado. */
  isSelectingAll?: boolean;
  /**
   * As ações em lote, como `DropdownMenuItem`. Cada uma decide sozinha se está
   * habilitada (quantos dos marcados ela alcança). Ação nova = um item a mais.
   */
  children: ReactNode;
}

/**
 * Seleção múltipla como menu no slot `actions` do `ListToolbar`, ao lado de "Novo…".
 *
 * Puramente apresentacional: o estado vem do `useListSelection` da tela, e os
 * checkboxes ficam nos cards (`DataList.selection`). Substitui a barra que ficava
 * solta entre a toolbar e a lista.
 *
 * O item diz **"os N desta página"** (ou "carregados") de propósito: um "selecionar todos" que
 * marcasse só a página visível faria o usuário publicar 24 de 169 achando que publicou tudo. O
 * filtro inteiro é um item à parte, "Selecionar todos os N da lista" (`onSelectAllMatching`).
 */
export function BulkActionsMenu({
  count,
  pageItemCount,
  allOnPageSelected,
  maxSelected,
  scopeLabel = "desta página",
  onTogglePage,
  onClear,
  matchingCount,
  onSelectAllMatching,
  isSelectingAll = false,
  children,
}: BulkActionsMenuProps) {
  // Over the cap, "select page" marks only the first `maxSelected` (user report 2026-11-25).
  const isCapped = maxSelected !== undefined && pageItemCount > maxSelected;
  const pageLabel = isCapped
    ? `os primeiros ${maxSelected}`
    : pageItemCount === 1
      ? "o 1"
      : `os ${pageItemCount}`;
  const listTotal = Math.max(pageItemCount, matchingCount ?? 0);
  const isAtCap = maxSelected !== undefined && count >= maxSelected && listTotal > count;
  const allMatchingLabel = selectAllMatchingLabel(matchingCount, pageItemCount, maxSelected);
  const reachable = Math.min(matchingCount ?? 0, maxSelected ?? Number.POSITIVE_INFINITY);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline">
          {isSelectingAll ? (
            <LuLoaderCircle className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <LuListChecks className="mr-2 h-4 w-4" />
          )}
          Ações
          {count > 0 && (
            <Badge variant="secondary" className="ml-2 tabular-nums">
              {count}
            </Badge>
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel className="text-muted-foreground font-normal">
          {count === 0
            ? "Marque nos cards ou pela página"
            : isAtCap
              ? `${formatDecimal(count, 0)} de ${formatDecimal(listTotal, 0)} selecionados: máximo por vez`
              : `${count} selecionado${count === 1 ? "" : "s"}`}
        </DropdownMenuLabel>
        <DropdownMenuItem disabled={pageItemCount === 0} onClick={onTogglePage}>
          {allOnPageSelected ? "Desmarcar" : "Selecionar"} {pageLabel}{" "}
          {isCapped ? "da lista" : scopeLabel}
        </DropdownMenuItem>
        {onSelectAllMatching && allMatchingLabel && (
          <DropdownMenuItem
            disabled={isSelectingAll || count >= reachable}
            onClick={onSelectAllMatching}
          >
            {allMatchingLabel}
          </DropdownMenuItem>
        )}
        <DropdownMenuItem disabled={count === 0} onClick={onClear}>
          Limpar seleção
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * "Selecionar todos os 210 da lista" — or, past the cap, "os primeiros 2.000 de 3.500". Only
 * when the filter has more than what is on screen (otherwise the page item already covers it).
 */
export function selectAllMatchingLabel(
  matchingCount: number | undefined,
  pageItemCount: number,
  maxSelected: number | undefined
): string | null {
  if (matchingCount === undefined || matchingCount <= pageItemCount) return null;
  if (maxSelected !== undefined && matchingCount > maxSelected) {
    return `Selecionar os primeiros ${formatDecimal(maxSelected, 0)} de ${formatDecimal(matchingCount, 0)}`;
  }
  return `Selecionar todos os ${formatDecimal(matchingCount, 0)} da lista`;
}

/** The same "todos da lista" offer for the ⋮ of the collapsed toolbar (phone, `mobileActions`). */
export function selectAllMatchingMenuAction(
  matchingCount: number | undefined,
  pageItemCount: number,
  maxSelected: number | undefined,
  allMatching: { selectAll: () => void; isFetching: boolean }
): ToolbarMenuAction[] {
  const label = selectAllMatchingLabel(matchingCount, pageItemCount, maxSelected);
  if (label === null) return [];
  return [{ label, onSelect: allMatching.selectAll, disabled: allMatching.isFetching }];
}
