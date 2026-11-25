// @vitest-environment node
import { BOTTOM_NAV_SLOTS, bottomNavShortcuts } from "@/lib/navigation/bottom-nav";
import { AGENT_CONFIG_ITEM, NAV_ITEMS, NEW_CHAT_ITEM } from "@/lib/navigation/nav-items";
import { describe, expect, it } from "vitest";

const idsOf = (input: Parameters<typeof bottomNavShortcuts>[0]) =>
  bottomNavShortcuts(input).map((shortcut) =>
    shortcut.kind === "search" ? "search" : shortcut.id
  );

describe("atalhos da barra do celular (template)", () => {
  it("o papel do template recebe nova conversa, instruções e busca", () => {
    expect(idsOf({ roles: ["member"] })).toEqual(["new-chat", "agent-config", "search"]);
  });

  it("sem papel conhecido cai na lista reserva", () => {
    expect(idsOf({ roles: [] })).toEqual(["new-chat", "agent-config", "search"]);
    expect(idsOf({ roles: ["desconhecido"] })).toEqual(["new-chat", "agent-config", "search"]);
  });

  it("dois papéis se intercalam na ordem, sem repetir, no máximo 4", () => {
    const roleShortcuts = {
      a: ["new-chat", "agent-config"],
      b: ["search", "new-chat"],
    };
    const ids = idsOf({ roles: ["a", "b"], roleShortcuts });
    expect(ids).toEqual(["new-chat", "search", "agent-config"]);
    expect(ids.length).toBeLessThanOrEqual(BOTTOM_NAV_SLOTS);
  });

  it("o que a pessoa não pode abrir sai e a reserva preenche", () => {
    const withoutConfig = NAV_ITEMS.filter((item) => item.id !== AGENT_CONFIG_ITEM.id);
    expect(idsOf({ roles: ["member"], items: withoutConfig })).toEqual(["new-chat", "search"]);
    expect(idsOf({ roles: ["member"], items: [NEW_CHAT_ITEM] })).toEqual(["new-chat", "search"]);
  });
});
