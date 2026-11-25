/**
 * "Selecionar todos os N da lista": fetches EVERY item that matches the screen's current
 * filter/search/sort, so a bulk action can reach past the page loaded on screen.
 *
 * User request 2026-11-25 (Bolsão): "Parou de responder" had 210 attendances and only the 20
 * loaded could be marked. Reads the SAME list endpoint with the SAME params as the screen
 * (`useCollectionList`), in pages of the server maximum, up to `max`, and hands the result to
 * `onSelect` (the screen's `useListSelection.replaceAll`).
 */
import { useDataProvider } from "@/lib/api/context";
import { notifyError, notifyWarning } from "@/lib/api/notify";
import { formatDecimal } from "@/lib/utils/money";
import type { PagedResponse } from "@/lib/api/types";
import type { PagedListParams } from "@/hooks/usePagedList";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo, useRef, useState } from "react";

/** Backend `MAX_PAGE_LIMIT` (`routes/shared/list_params.py`): fewest requests per selection. */
export const SELECT_ALL_PAGE_SIZE = 200;

export interface MatchingItems<T> {
  items: T[];
  /** Everything the filter matches; above `items.length` when `max` cut it. */
  total: number;
}

interface SelectAllOptions<T> {
  max: number;
  onSelect: (items: T[]) => void;
}

export function useSelectAllMatching<T>(
  endpoint: string,
  params: PagedListParams | undefined,
  { max, onSelect }: SelectAllOptions<T>
) {
  const { createCrudService } = useDataProvider();
  const service = useMemo(() => createCrudService<T>(endpoint), [createCrudService, endpoint]);
  const queryClient = useQueryClient();
  const [isFetching, setIsFetching] = useState(false);
  // The filter may change while the pages load; the answer of an old filter is discarded.
  const paramsKey = JSON.stringify({ endpoint, params });
  const latestKey = useRef(paramsKey);
  latestKey.current = paramsKey;

  const fetchPage = useCallback(
    (skip: number): Promise<PagedResponse<T>> =>
      queryClient.fetchQuery({
        queryKey: [
          endpoint,
          "list",
          "select-all",
          { ...params, skip, limit: SELECT_ALL_PAGE_SIZE },
        ],
        queryFn: () => service.list({ ...params, skip, limit: SELECT_ALL_PAGE_SIZE }),
        staleTime: 0,
      }),
    [queryClient, endpoint, params, service]
  );

  /** `null` when the filter changed before the pages arrived (nothing to select). */
  const fetchAll = useCallback(async (): Promise<MatchingItems<T> | null> => {
    const startKey = paramsKey;
    setIsFetching(true);
    try {
      const first = await fetchPage(0);
      const wanted = Math.min(first.total, max);
      const skips: number[] = [];
      for (let skip = SELECT_ALL_PAGE_SIZE; skip < wanted; skip += SELECT_ALL_PAGE_SIZE) {
        skips.push(skip);
      }
      const rest = await Promise.all(skips.map(fetchPage));
      const items = [first, ...rest].flatMap((page) => page.items).slice(0, max);
      return latestKey.current === startKey ? { items, total: first.total } : null;
    } finally {
      setIsFetching(false);
    }
  }, [paramsKey, fetchPage, max]);

  const selectAll = useCallback(async () => {
    try {
      const matching = await fetchAll();
      if (matching === null) return;
      onSelect(matching.items);
      if (matching.total > matching.items.length) {
        notifyWarning(
          `${formatDecimal(matching.items.length, 0)} de ${formatDecimal(matching.total, 0)} selecionados`,
          "É o máximo por vez. Aplique a ação e selecione de novo para os demais."
        );
      }
    } catch (error) {
      notifyError("Não foi possível selecionar todos da lista", error);
    }
  }, [fetchAll, onSelect]);

  return { selectAll, isFetching };
}
