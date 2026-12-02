# Primitivas shadcn v4: desvios da frota e armadilhas

`components/ui/*` são primitivas stock do shadcn (cópia por app; o style é identidade do app). Sobre
elas a frota mantém uma lista curta de mudanças DELIBERADAS.

- **Fonte da lista:** `stack/shadcn-deviations.json` no central (arquivo, declaração, tokens exigidos
  ou proibidos, desde quando). Cada app recebe a cópia em `src/test/shadcn-deviations.json` e o teste
  `src/test/__tests__/shadcn-deviations.test.ts` falha quando um `shadcn add --overwrite` ou uma onda
  da stack derruba um desvio.
- **Este arquivo guarda só o PORQUÊ** (uma seção por `ref` do JSON) e as armadilhas de call site que
  nenhum teste de primitiva pega. Não liste classes aqui: a lista que vale é a do JSON.
- Mexeu numa primitiva de propósito, nos 6 apps? Registre o desvio (como: `stack-upgrade.md`).
  Mudança de primitiva é sempre na frota inteira, nunca tela a tela nem app a app.

## Card

No v4 a RAIZ do `Card` é dona do ritmo vertical (`flex flex-col` + `gap` + `py`) e os slots só têm
padding horizontal. No v2/v3 era o contrário (`Card` vazio, `CardContent` = `p-6 pt-0`). Escrever no
idioma antigo sobre a primitiva nova não substitui o padding, **soma**: `<CardContent className="pt-6">`
dá 48px entre header e conteúdo em vez de 24. O JSON trava a base (`kind: invariant`); no call site:

- **PROIBIDO** `p-*`/`py-*`/`pt-*`/`pb-*` em `CardContent`/`CardHeader`/`CardFooter`.
- Card mais compacto = `<Card className="gap-4 py-4">` + slots `px-4` (a raiz, uma vez).
- `CardFooter` com `border-t` já traz o `pt` condicional da base: repetir `py-*` dobra.
- `space-y-*` em `CardHeader` soma à `gap` do grid.
- `py-0` na raiz só em card com overlay absoluto (imagem full-bleed).

### CardAction

O `CardAction` da base é `row-span-2 self-start`. Sem `CardDescription`, o `row-span-2` cria uma 2ª
linha implícita e o título fica 9–11px acima do centro do botão. O desvio usa `:has()` no header e
no action (sem prop): título sozinho = uma linha centrada; título + descrição = comportamento
original.

As regras do header que dependem da descrição são `[:where(&:has(…))]:items-start` e
`[:where(&:not(:has(…)))]:items-center`/`:grid-rows-[auto]`: o `:where()` zera a especificidade,
então um `items-*` ou `grid-rows-*` do call site vence (`<CardHeader className="flex flex-col
items-stretch">`). Escritas como `[&:not(:has(…))]:` elas compilavam para `.x:not(:has(…))`,
especificidade (0,2,0), e nenhum call site conseguia tirar o `items-center` do título sozinho
(nexarena RegistrationChangesPanel centrado no celular, 2026-11-30). Pelo mesmo motivo a base não
tem `items-start` puro: com (0,1,0) ele venceria a regra do título sozinho. As duas condições são
mutuamente exclusivas, então a ordem no CSS não importa. O par do `CardAction` (`group-[…]`)
continua com especificidade normal: ele só mexe em `row-span`/`self-*` do próprio action.

### CardDescription

Texto secundário não pode virar altura no celular (decisão 2026-10-09): a base faz o clamp de uma
linha abaixo de `sm`, para o call site não repetir.

## Alvo de toque

Em ponteiro grosso nenhum controle tem menos de 36px (varredura `small-touch-target` do `qa:visual`,
2026-10-09 e 2026-11-30). Tudo com a variante `pointer-coarse:`, então o desktop não muda. Dois
jeitos, conforme a primitiva:

- **cresce a caixa** (`min-h-9`/`min-w-9`/`size-9`): botões pequenos, abas, item da sidebar, gatilho
  do `Select`, X de fechar do `Dialog`/`Sheet`, `CommandInput`;
- **cresce só a área de toque** (pseudo-elemento `after:` com inset negativo): `Checkbox` e `Switch`,
  cujo tamanho visual não pode mudar. O harness reconhece a área estendida e não acusa. Também os
  botões de limpar e de abrir do `Combobox` (`icon-xs`, 24px, dentro de um campo de 28px: a caixa não
  tem para onde crescer sem estourar o campo; `pointer-coarse:after:-inset-1.5` leva a área a 36px).

Base antiga do shadcn (style `new-york`, e o `sheet` do optimuslar): o X de fechar é um `Close` cru,
sem `Button`, e o checkbox não tem `after:` na base. Ali vale a forma por pseudo-elemento; as
entradas do JSON aceitam as duas. Escape no call site: `pointer-coarse:min-h-0 pointer-coarse:min-w-0`.

## Abas

`Tabs` é um container nomeado e a lista escolhe a forma (cheia, compacta, só-ícone, `Select`) pela
largura da PRÓPRIA `Tabs`. Nunca há 2ª linha: o `h-8` fixo do upstream fazia a 2ª linha sobrepor o
conteúdo, e triggers `flex-1` esticavam. Desde 2026-12-01 `ui/tabs.tsx` deixou de ser primitiva por
app: é **widget compartilhado** (um visual só, ícone obrigatório, shimmer no ativo), então
`shadcn add tabs --overwrite` é proibido; as entradas do JSON ficam como rede extra. A regra de uso
está em `responsive-tabs.md`.

## Sidebar

Menu mais denso para caber mais itens (usuário 2026-12-01). `sidebar.tsx` continua por app (ícone
do gatilho e raio são identidade; o nexarena está na base `new-york`), então a mudança é reaplicada
em cada um e travada pelo JSON:

| Onde                                    | Antes              | Agora                                                       |
| --------------------------------------- | ------------------ | ----------------------------------------------------------- |
| `sidebarMenuButtonVariants` base        | `text-xs`/`text-sm` | fonte densa (abaixo)                                        |
| `size.default`                          | `h-8 text-*`       | `h-7` + fonte densa + `pointer-coarse:min-h-9`              |
| `size.sm`                               | `h-7 text-xs`      | `h-6` + fonte densa + `pointer-coarse:min-h-9`              |
| `size.lg` (rodapé do usuário)           | `h-12`             | igual                                                       |
| `SidebarGroupLabel`                     | `h-8`, `-mt-8`     | `h-6`, `group-data-[collapsible=icon]:-mt-6`                |
| `SidebarMenuSubButton`                  | `h-7`              | `h-6` + fonte densa nos dois `size`                         |
| `SidebarMenuAction` / `SidebarMenuBadge` | `size=default` `top-1.5` | `peer-data-[size=default]/menu-button:top-1` (centra o quadrado de 20px em 28px) |
| `SidebarMenuSkeleton`                   | `h-8`              | `h-7`                                                       |

Fonte densa = um degrau abaixo da base do app: `text-[0.71875rem]` onde era `text-xs` (kailos,
akmeo, emporion, promoservice, template) e `text-[0.8125rem]` onde era `text-sm` (nexarena,
optimuslar). O trilho recolhido não muda (`group-data-[collapsible=icon]:size-8!`) e o toque
continua 36px.

## DialogContent

A geometria mora na BASE, nunca no call site: altura máxima em `dvh`, largura com margem, rolagem
interna com `overscroll-contain`, e uma trava `max-md:` que vence `max-w-*`/`h-*` vindos do call
site (lightbox full-bleed faz opt-out com `max-md:max-h-none max-md:max-w-none`). A base também é
`@container` sem nome: dentro do portal `@…/main:` nunca casa, então o conteúdo adapta à largura do
dialog com `@xl:`/`@2xl:`. Uso: `overlays.md`.

O X de fechar tem o centro na 1ª linha do título (harness `dialog-close-misaligned`). Na base
new-york (nexarena: header `p-6` + título `text-lg`) isso exige `top-[1.1875rem]`: `top-4` e `top-5`
desalinhavam outros dialogs (2026-11-30).

## Label

O shadcn marca o label como `select-none` para o duplo-clique num checkbox não pintar a legenda. O
custo: ninguém copia o rótulo de um campo, e arrastar sobre um bloco misto de label não-selecionável
e valor selecionável produz uma seleção que pula pedaços (lida como tela quebrada). `select-none`
legítimo é o de superfície inteira clicável (`ToggleCard`, `CardCheckbox`).

## Tooltip Popover

O default do Radix é `collisionPadding` 0: o flutuante encosta ou sai da tela no celular. As duas
primitivas trazem 8 por padrão, e o `TooltipContent` limita a largura pela viewport e quebra texto
(`max-w-xs` sozinho passa de uma tela de 360px). O call site só sobrescreve com motivo.

## Campo nativo

O gatilho do auto-zoom do iOS é a fonte computada do próprio campo: com `html { font-size: 17px }`,
`text-sm` = 14.875px, o Safari dá zoom ao focar e o dialog sai da tela. Todo `<input>`/`<textarea>`
de `components/ui/` é 16px no celular e só diminui com prefixo `md:`. O gatilho do `Select` do Radix
é um `<button>` e fica fora. Campo fora de `ui/` é coberto por `ios-input-zoom.test.ts`. Detalhe e o
que NÃO fazer: `mobile-keyboard.md`.

## Fora do JSON, de propósito

- `SidebarInset` com `min-w-0`: vive no call site do layout (`sidebar-layout.tsx`), não na primitiva.
- Tamanhos do style (ex.: `Select` `h-9` onde o `radix-mira` traz `h-7`) são identidade do app; o
  `ui_upstream_diff.py` os mostra como "sem desvio catalogado" e ficam como estão.
