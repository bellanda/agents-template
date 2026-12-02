/**
 * Where the chat timeline scroll sits across renders (paged chat, incident 2026-12-02, plus the
 * independent review of the same day).
 *
 * The rows change in three ways, and each one has its own move:
 * - another chat opens, the seller sends a message, or a NEWER row lands while the seller sits at
 *   the bottom → stick to the bottom;
 * - an older page lands above, or an SSE refetch shifts the loaded window (TanStack re-derives
 *   every page cursor, so a new message at the bottom drops the oldest row at the top) → the row
 *   being read stays at the same height ("reading anchor");
 * - a newer row lands while the seller reads history → nothing moves; `hasNewerBelow` lights the
 *   "Novas mensagens" button instead of throwing the seller to the end.
 *
 * The scroller must set `overflow-anchor: none`: Chrome's own scroll anchoring would also shift by
 * the prepended height and the page would jump twice, while Safari has no scroll anchoring at all.
 * The manual anchor is the one behaviour that holds on every browser.
 */
import { useCallback, useLayoutEffect, useRef, useState } from "react";

type ChatThreadId = number | string | null;

/** Within this distance from the end the seller is "at the bottom" and follows new rows. */
const FOLLOW_BOTTOM_PX = 80;
/** Marks each timeline row; the value is the row key the reading anchor restores. */
export const TIMELINE_ROW_KEY_ATTR = "data-row-key";

interface ReadingAnchor {
  rowKey: string;
  /** Row top minus the visible top of the scroller (negative = partly scrolled past). */
  topFromViewTop: number;
}

interface ScrollMemory {
  threadId: ChatThreadId;
  newestKey: string | undefined;
  isFollowingBottom: boolean;
  anchor: ReadingAnchor | null;
}

/** Newest row at the moment the seller left the bottom, per chat; `null` = at the bottom. */
interface LeftBottom {
  threadId: ChatThreadId;
  newestKey: string | undefined;
}

interface ChatScrollInput {
  /** Which chat is open (kailos/emporion: contact id; nexarena: conversation or case uuid). */
  threadId: ChatThreadId;
  /** Key of the newest row: it changes only when a NEWER row lands (or the album grows). */
  newestKey: string | undefined;
  /** The newest row is the seller's own message still on its way: always brought into view. */
  isNewestOwnSend: boolean;
  /** The rendered rows; a new identity means the DOM may have moved. */
  rows: unknown;
}

function distanceFromBottom(scroller: HTMLElement): number {
  return scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight;
}

function timelineRows(scroller: HTMLElement): HTMLElement[] {
  return Array.from(scroller.querySelectorAll<HTMLElement>(`[${TIMELINE_ROW_KEY_ATTR}]`));
}

/** First row still visible at the top (rows are in vertical order, so a binary search). */
function captureReadingAnchor(scroller: HTMLElement): ReadingAnchor | null {
  const rows = timelineRows(scroller);
  const viewTop = scroller.getBoundingClientRect().top;
  let low = 0;
  let high = rows.length - 1;
  let firstVisible: HTMLElement | null = null;
  while (low <= high) {
    const middle = (low + high) >> 1;
    if (rows[middle].getBoundingClientRect().bottom > viewTop) {
      firstVisible = rows[middle];
      high = middle - 1;
    } else {
      low = middle + 1;
    }
  }
  if (!firstVisible) return null;
  return {
    rowKey: firstVisible.getAttribute(TIMELINE_ROW_KEY_ATTR) ?? "",
    topFromViewTop: firstVisible.getBoundingClientRect().top - viewTop,
  };
}

function restoreReadingAnchor(scroller: HTMLElement, anchor: ReadingAnchor): void {
  const row = timelineRows(scroller).find(
    (candidate) => candidate.getAttribute(TIMELINE_ROW_KEY_ATTR) === anchor.rowKey
  );
  if (!row) return;
  const topFromViewTop = row.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
  scroller.scrollTop += topFromViewTop - anchor.topFromViewTop;
}

export function useChatScrollPosition({
  threadId,
  newestKey,
  isNewestOwnSend,
  rows,
}: ChatScrollInput) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const memory = useRef<ScrollMemory>({
    threadId,
    newestKey: undefined,
    isFollowingBottom: true,
    anchor: null,
  });
  const [leftBottom, setLeftBottom] = useState<LeftBottom | null>(null);

  const scrollToBottom = useCallback(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    memory.current.isFollowingBottom = true;
    // `scrollTop` by hand, never `scrollIntoView` (on iOS it scrolls the document and shifts the
    // visual viewport); one frame later so the rows just committed are laid out.
    requestAnimationFrame(() => {
      scroller.scrollTop = scroller.scrollHeight;
      memory.current.anchor = captureReadingAnchor(scroller);
    });
  }, []);

  const handleScroll = useCallback(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    const current = memory.current;
    const isFollowingBottom = distanceFromBottom(scroller) <= FOLLOW_BOTTOM_PX;
    current.isFollowingBottom = isFollowingBottom;
    current.anchor = captureReadingAnchor(scroller);
    setLeftBottom((previous) =>
      isFollowingBottom
        ? null
        : (previous ?? { threadId: current.threadId, newestKey: current.newestKey })
    );
  }, []);

  const jumpToNewest = useCallback(() => {
    setLeftBottom(null);
    scrollToBottom();
  }, [scrollToBottom]);

  useLayoutEffect(() => {
    const scroller = scrollRef.current;
    const current = memory.current;
    const hasThreadChanged = current.threadId !== threadId;
    const hasNewestChanged = current.newestKey !== newestKey;
    current.threadId = threadId;
    current.newestKey = newestKey;
    if (!scroller) return;
    const shouldStickToBottom =
      hasThreadChanged || (hasNewestChanged && (current.isFollowingBottom || isNewestOwnSend));
    if (shouldStickToBottom) {
      current.anchor = null;
      // Another chat: the "Novas mensagens" of the previous one does not carry over.
      if (hasThreadChanged) setLeftBottom(null);
      scrollToBottom();
      return;
    }
    if (current.anchor) restoreReadingAnchor(scroller, current.anchor);
    current.anchor = captureReadingAnchor(scroller);
  }, [rows, threadId, newestKey, isNewestOwnSend, scrollToBottom]);

  const hasNewerBelow =
    leftBottom !== null && leftBottom.threadId === threadId && leftBottom.newestKey !== newestKey;

  return { scrollRef, handleScroll, jumpToNewest, hasNewerBelow };
}
