import { useCallback, useMemo, useRef, useState } from "react";

/**
 * Seleção múltipla de uma lista paginada por número.
 *
 * O estado mora na TELA, não no `DataList` — mesmo princípio do `ListToolbar`:
 * quem seleciona é quem age sobre a seleção, e a lista só desenha o checkbox.
 *
 * **A seleção atravessa páginas.** Guarda o ITEM, não só o id: marcar 5 na página 1
 * e 3 na página 2 publica os 8, e a ação em lote precisa do rótulo de quem já saiu
 * da tela. "Selecionar a página" vale para a página visível — o rótulo na
 * `SelectionBar` diz isso ("os N desta página").
 *
 * **"Selecionar todos da lista" (`replaceAll`).** A tela busca o filtro INTEIRO (todas as
 * páginas, `useSelectAllMatching`) e entrega aqui; a seleção vira exatamente esse conjunto, até o
 * teto. Pedido do usuário 2026-11-25 no Bolsão: "Parou de responder" tinha 210 e só dava para
 * marcar os 20 carregados.
 *
 * **Teto opcional (`maxSelected`).** Telas com ação em lote limitada (CRM:
 * `MAX_SELECTED_ATTENDANCES`) passam o teto aqui: "selecionar a página" marca os PRIMEIROS que
 * cabem, na ordem da lista, e marcar à mão além do teto não faz nada. Antes marcava tudo e
 * travava as ações, e o usuário tinha de desmarcar o excedente um a um (user report 2026-11-25,
 * Bolsão: 209 → "Máximo de 200").
 *
 * `selectedItems` devolve a cópia MAIS NOVA de cada item que ainda está na lista visível: o item
 * guardado no clique envelhece a cada refetch/SSE, e ações otimistas (`version`) voltavam
 * `stale_version` para o que o usuário acabou de ver na tela.
 *
 * Limpar é responsabilidade do call site, chamado DENTRO dos próprios handlers de
 * busca/filtro. Um `useEffect` observando os filtros faria a limpeza acontecer um
 * render DEPOIS, e nesse intervalo a barra ofereceria ação sobre item que já
 * saiu do filtro.
 *
 * Toda tela que chama este hook renderiza a `SelectionBar` (`ui/selection-bar.tsx`), que recebe
 * o retorno inteiro em `selection`. Multi-escolha DENTRO de form/picker/dialog não é ação em
 * lote: o arquivo declara `// selection-ok: <motivo>` (trava `selection-guard.test.ts`).
 */
export function useListSelection<T>(
  pageItems: T[],
  getId: (item: T) => string,
  maxSelected: number = Number.POSITIVE_INFINITY
) {
  const [selected, setSelected] = useState<ReadonlyMap<string, T>>(() => new Map<string, T>());

  // Ref-espelho: `pageItems` e `getId` mudam de identidade a cada render da tela, e
  // como dependência recriariam os callbacks em todo render.
  const pageRef = useRef({ pageItems, getId, maxSelected });
  pageRef.current = { pageItems, getId, maxSelected };

  const toggle = useCallback((id: string) => {
    setSelected((prev) => {
      const next = new Map(prev);
      if (next.delete(id)) return next;
      const { pageItems: items, getId: idOf, maxSelected: cap } = pageRef.current;
      if (next.size >= cap) return prev;
      const item = items.find((candidate) => idOf(candidate) === id);
      if (item !== undefined) next.set(id, item);
      return next;
    });
  }, []);

  const clear = useCallback(() => setSelected(new Map<string, T>()), []);

  /** Selection becomes `items` (the whole filter, in list order), cut at the cap. */
  const replaceAll = useCallback((items: readonly T[]) => {
    const { getId: idOf, maxSelected: cap } = pageRef.current;
    setSelected(new Map(items.slice(0, cap).map((item) => [idOf(item), item] as const)));
  }, []);

  const togglePage = useCallback(() => {
    setSelected((prev) => {
      const { pageItems: items, getId: idOf, maxSelected: cap } = pageRef.current;
      const next = new Map(prev);
      if (isPageFullySelected(items, idOf, prev, cap)) {
        for (const item of items) next.delete(idOf(item));
        return next;
      }
      for (const item of items) {
        if (next.size >= cap) break;
        next.set(idOf(item), item);
      }
      return next;
    });
  }, []);

  const allOnPageSelected = isPageFullySelected(pageItems, getId, selected, maxSelected);
  const selectedIds = useMemo<ReadonlySet<string>>(() => new Set(selected.keys()), [selected]);
  // Ordem de clique entre páginas; é a ordem em que a ação em lote vai processar.
  const selectedItems = useMemo(() => {
    const fresh = new Map(pageItems.map((item) => [getId(item), item]));
    return [...selected].map(([id, stored]) => fresh.get(id) ?? stored);
  }, [selected, pageItems, getId]);

  return {
    selectedIds,
    selectedItems,
    count: selected.size,
    limitReached: selected.size >= maxSelected,
    allOnPageSelected,
    toggle,
    togglePage,
    clear,
    replaceAll,
  };
}

/**
 * "Select page" has nothing left to add: every item is marked, or the cap is reached with at
 * least one page item marked. Without the cap clause a capped page could never be deselected
 * from the header (it would stay "not all selected" and keep trying to add).
 */
function isPageFullySelected<T>(
  items: T[],
  getId: (item: T) => string,
  selected: ReadonlyMap<string, T>,
  cap: number
): boolean {
  const markedOnPage = items.filter((item) => selected.has(getId(item))).length;
  if (markedOnPage === 0) return false;
  return markedOnPage === items.length || selected.size >= cap;
}
