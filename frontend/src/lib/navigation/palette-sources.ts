/**
 * Sources of the Ctrl+K palette (the generic widget is `components/ui/command-palette`): "Ir para"
 * (the nav items), "Ações" and the conversations search. Conversations come from the SAME query
 * the sidebar list uses (`useThreadsQuery`, deduped by key): the endpoint has no server `search`,
 * so the filter is local. No auth in the template, hence no permission gates.
 */
import { useThreadsQuery } from "@/components/chat/use-threads-query";
import type { PaletteGroup, PaletteItem } from "@/components/ui/command-palette";
import { useUserId } from "@/hooks/useUserId";
import { DEFAULT_AGENT_ID, newChatLocation } from "@/lib/navigation/new-chat";
import { NAV_ITEMS } from "@/lib/navigation/nav-items";
import { useNavigate } from "@tanstack/react-router";
import { LuMessageSquare } from "react-icons/lu";

const MIN_REMOTE_QUERY_LENGTH = 3;
const REMOTE_RESULT_LIMIT = 5;

const stripAccents = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function useTemplatePaletteGroups(query: string, open: boolean): PaletteGroup[] {
  const [userId] = useUserId();
  const navigate = useNavigate();
  const searching = open && query.length >= MIN_REMOTE_QUERY_LENGTH;
  const threads = useThreadsQuery(searching ? userId : undefined);
  const normalizedQuery = stripAccents(query);

  const goTo: PaletteItem[] = NAV_ITEMS.filter(
    (item) => !normalizedQuery || stripAccents(item.label).includes(normalizedQuery)
  ).map((item) => ({
    id: item.id,
    label: item.label,
    icon: item.icon,
    // "new-chat" carries a fresh session: its location is built at selection time, not render time.
    ...(item.to ? { href: item.to } : { onSelect: () => void navigate(newChatLocation()) }),
  }));

  const conversations = searching
    ? (threads.data ?? [])
        .filter((thread) => stripAccents(thread.preview ?? "").includes(normalizedQuery))
        .slice(0, REMOTE_RESULT_LIMIT)
        .map((thread) => ({
          id: thread.thread_id,
          label: thread.preview || "Nova conversa",
          icon: LuMessageSquare,
          href: `/chat/${thread.agent_id || DEFAULT_AGENT_ID}?session=${thread.thread_id}`,
        }))
    : [];

  return [
    { id: "go-to", heading: "Ir para", items: goTo },
    {
      id: "threads",
      heading: "Conversas",
      isLoading: searching && threads.isFetching,
      items: conversations,
    },
  ];
}
