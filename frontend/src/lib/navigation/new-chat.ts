/**
 * Where "Nova conversa" goes: the last agent the person used, in a fresh session. Shared by the
 * sidebar button, Ctrl+K and the phone bottom bar so the three always agree (padrão da frota,
 * 2026-11-24).
 */
export const DEFAULT_AGENT_ID = "web-search-agent";
const LAST_AGENT_STORAGE_KEY = "lastSelectedAgentId";
const SESSION_ID_LENGTH = 8;

export interface NewChatLocation {
  to: "/chat/$agentId";
  params: { agentId: string };
  search: { session: string };
}

export function newChatLocation(): NewChatLocation {
  const agentId = localStorage.getItem(LAST_AGENT_STORAGE_KEY) || DEFAULT_AGENT_ID;
  return {
    to: "/chat/$agentId",
    params: { agentId },
    search: { session: `chat_${crypto.randomUUID().slice(0, SESSION_ID_LENGTH)}` },
  };
}
