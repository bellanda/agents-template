# Navegação rápida: Ctrl+K e barra inferior do celular (padrão da frota)

Origem: revisão de UX do Kailos para quem usa o app o dia todo, aprovada pelo Marcelo em
2026-11-24 (itens 19 e 20). O item 20 pediu que a barra do celular fosse o padrão de TODOS os apps.
Canônico: kailos (`components/ui/command-palette.tsx`, `components/ui/mobile-bottom-nav.tsx`,
`lib/navigation/{palette-sources,bottom-nav,use-nav-context}.ts`,
`components/layouts/AppBottomNav.tsx`, doc `docs/navigation.md`).

## 1. Duas peças genéricas (shared-widgets, byte-idênticas) e a config de cada app

| Peça | Arquivo (shared) | O app fornece |
| --- | --- | --- |
| Paleta Ctrl+K / ⌘K | `components/ui/command-palette.tsx` (+ `.test.tsx`): `CommandPaletteProvider`, `CommandPalette`, `CommandPaletteTrigger`, `useCommandPalette` | UM hook `useXPaletteGroups(query, open): PaletteGroup[]` em `lib/navigation/palette-sources.ts` |
| Barra inferior | `components/ui/mobile-bottom-nav.tsx` (+ `.test.tsx`): `MobileBottomNav({ items, hidden })` | `lib/navigation/bottom-nav.ts` (atalhos por papel, função pura) + `components/layouts/AppBottomNav.tsx` (liga hooks e esconde) |

PROIBIDO editar a cópia do widget no app (o `shared-widgets-drift.test.ts` falha). Comportamento
novo do widget = canônico em `references/` + `rules.py --shared-apply`. Tudo que é do app (rótulos,
permissões, endpoints, ícones) fica FORA do widget.

## 2. Paleta (Ctrl+K)

- **Montagem:** `CommandPaletteProvider` envolve a casca autenticada inteira (dono do atalho global,
  que funciona com foco em campo também); `<CommandPalette useGroups={useXPaletteGroups} />` uma vez;
  `<CommandPaletteTrigger />` no header (≥ lg: botão "Buscar… Ctrl K"/"⌘ K"; celular e tablet: ícone `size-9`; o corte é `lg` porque a 820 px com letra grande o campo `w-44` estourava o header, auditoria 2026-11-30).
- **`useGroups` é UM hook estável** passado como prop: o widget o chama a cada render da paleta
  aberta, então a contagem de hooks nunca varia. O corpo só monta com o dialog aberto: query e
  fontes zeram ao fechar, e nada é buscado com ela fechada.
- **Grupos, nesta ordem:**
  1. **"Ir para"**: os itens do MESMO array que desenha o menu lateral (gate e rótulo num lugar só),
     mais as seções do hub de Configurações que a pessoa vê (`?settings=<id>`). Filtro local sem
     acento; com a busca vazia, os primeiros ~8.
  2. **"Ações"**: criar a entidade principal, só com a permissão de criar.
  3. **Busca remota da entidade principal** (veículo, cliente, OS…): o list endpoint paginado que já
     existe, com `search`, a partir de 3 caracteres, 5 resultados, `enabled: open && can(read)`.
     Sem endpoint novo de autocomplete. Normalize o que o usuário digita como está gravado (placa
     sem traço, telefone só dígitos).
- **Leitura que exige permissão = gate no front:** sem a permissão, sem request (nada de 403 por
  digitar).
- `PaletteItem` tem `href` (navega pelo `router.history.push`, então query string funciona) ou
  `onSelect` (abrir seção do hub, ação local).

## 3. Barra inferior do celular

- **Só abaixo de 768px, por CSS** (`md:hidden` no widget; nunca `useIsMobile`).
- **4 atalhos por papel + "Menu"** (5º item, abre a sidebar: `useSidebar().setOpenMobile(true)`).
  "Buscar" é um atalho possível (abre a paleta).
- **Atalhos por papel = tabela pura em `bottom-nav.ts`**, com ids do array do menu. Pessoa com dois
  papéis acompanha os dois: as listas se intercalam (round-robin) na ordem dos papéis, sem repetir,
  até 4. O que a pessoa não pode abrir sai, e a vaga vai para o próximo item dos papéis dela e
  depois para uma lista reserva. Sem papel conhecido = lista reserva.
- **Badge** = o número da fila daquele atalho (o mesmo do menu; nunca uma 2ª query de contagem).
- **Esconde:**
  - quando a tela é dona da borda de baixo, decidido pelo `AppBottomNav` (`hidden`): conversa
    aberta no chat (o composer), editor de tela cheia;
  - sozinho, com campo de texto em foco em ponteiro grosso (teclado aberto): a barra nunca sobe
    junto com o teclado.

## 4. Contrato de CSS (sem medir nada em JS)

Em `index.css`:

```css
:root {
  --bottom-nav-h: 0px;
  --app-safe-bottom: env(safe-area-inset-bottom);
}
@media (width < 48rem) {
  :root:has([data-mobile-bottom-nav]) {
    --bottom-nav-h: calc(3.5rem + env(safe-area-inset-bottom));
    --app-safe-bottom: 0px; /* a barra já cobre o indicador de início */
  }
}
```

- `<main>` da casca: `pb-[calc(max(env(safe-area-inset-bottom),var(--bottom-nav-h))+var(--selection-bar-h))]`.
- Todo elemento fixo embaixo sobe acima da barra: `bottom-[var(--bottom-nav-h)]` e o padding de
  safe-area dele com `var(--app-safe-bottom)`: `UpdateBanner` e o toaster (`offset`/`mobileOffset`
  do sonner com `calc(var(--app-safe-bottom) + var(--bottom-nav-h) + var(--selection-bar-h) +
  1rem)`).
- **Convivência com a `SelectionBar` (seleção em lote, 2026-12-01):** as duas barras ficam na tela
  juntas, a de seleção ACIMA da de atalhos (ela lê `--bottom-nav-h` sozinha) e as duas somem com o
  teclado aberto (`useSoftKeyboardOpen`, exportado de `ui/mobile-bottom-nav.tsx`). A barra de
  seleção publica `--selection-bar-h` (`:root:has([data-selection-bar])`), que o `<main>` soma ao
  padding de baixo: `pb-[calc(max(env(safe-area-inset-bottom),var(--bottom-nav-h))+var(--selection-bar-h))]`.
  Barra de seleção feita à mão (`fixed bottom-[var(--bottom-nav-h)]`) é PROIBIDA: cobria a
  coluna da sidebar e só existia no celular. Ver `list-screen.md` § "Seleção em lote".
- O widget só renderiza `data-mobile-bottom-nav` quando aparece: escondido = variáveis em 0.
- **Barra grudada no rodapé (`sticky bottom-0`: salvar, fechar mês, ações do painel):**
  - numa PÁGINA (dentro do `<main>`) usa `bottom-[var(--bottom-nav-h)]`, senão gruda atrás da barra no
    celular (kailos `ChecklistPanel` do Fechamento, 2026-11-24);
  - dentro de Dialog/FormDialog fica `bottom-0`: o overlay cobre a barra, e a variável continua valendo
    na raiz, então somá-la ali deixaria um buraco acima do rodapé do dialog;
  - varredura: `rg -n "sticky[^\"]*bottom-0" src` e conferir onde cada uma é montada.

## 5. Header do shell no celular

À vista: sino + **busca** + recarregar (standalone) + ⋮. A linha não quebra (guarda `header-wraps`
do QA visual). A busca é o `CommandPaletteTrigger`, que no celular é só o ícone.

## 5b. Qual item fica "ativo" (sidebar, barra inferior, Ctrl+K) — UMA regra

Relato do usuário em 2026-11-30 (kailos): em Solicitações (rota `crm/pedidos`) a linha "CRM" acendia
junto. A regra mora em `lib/navigation/nav-items.ts` (`isOnNavPath`, `isPathOwnedByMoreSpecificItem`,
usadas por `isNavItemActive`) e as três peças leem dela; nunca `pathname.startsWith(prefix)` na tela.

1. **Prefixo por segmento:** casa `prefix` ou `prefix/…`, nunca `prefixX` (`/crm` não casa `/crm-x`).
2. **O item MAIS ESPECÍFICO é dono do caminho.** Exceção: quando o mais específico é filho do próprio
   item (`parent === item.id`), o pai continua aceso nos subitens.
3. **Linha de grupo/accordion** (kailos `components/sidebar/crm-nav.tsx`) acende só nos caminhos dos
   SEUS subitens, nunca no prefixo cru do grupo (`/crm`).

Testes: kailos `lib/navigation/__tests__/nav-items.test.ts`; `nav-active.test.ts` nos outros 5 apps.

## 6. Testes e QA

- Widget: os testes genéricos vão junto (shared), não edite.
- App: `bottom-nav.test.ts` (`@vitest-environment node`): os atalhos de cada papel, o round-robin de
  dois papéis, a permissão faltando preenchida pela reserva, o badge. Fontes da paleta com o
  fake-api: o atalho abre, "Ir para" respeita `can()`, a busca normaliza e não dispara abaixo de 3
  caracteres.
- QA visual (`visual-qa.md`): uma tela com a barra no celular e a paleta aberta com resultados.
