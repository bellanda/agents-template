# Tela de lista — DataList, modo por tela, filtros e ordenação

> **Celular — ações em UMA linha (2026-10-09):** abaixo de 768px a linha de ações da
> `ListToolbar` é `flex-nowrap`: `[Filtros só-ícone + badge][CTA primário curto, flex-1][⋮]`.
> Secundárias (importar, exportar, sincronizar) entram no ⋮ via
> `mobileActions={{ primary, secondary: [{ label, icon, onSelect, disabled? }] }}` — `actions`
> (ReactNode) continua sendo o desktop. O toolbar publica `secondary` por
> `ToolbarMenuActionsContext`; `ListOptionsMenu` lista acima de "Exibição" (`@3xl/main:hidden`); tela sem
> `menu` ganha `ToolbarOverflowMenu` mobile-only. Antes Veículos empilhava 4 linhas de botões
> antes do conteúdo. Código canônico: `list-toolbar.tsx`, `list-options.tsx`.
> **Seleção/lote NUNCA entra no ⋮ nem no toolbar (2026-12-01):** é a `SelectionBar` do rodapé,
> seção "Seleção em lote".


> Reference do gate `frontend` (item 8f). Anatomia canônica de qualquer tela que lista registros.
> Componentes: `references/data-list.tsx`, `references/list-toolbar.tsx`,
> `references/list-options.tsx`, `references/list-pagination.tsx`,
> `references/use-collection-list.ts`, `references/use-infinite-list.ts`,
> `references/use-paged-list.ts`, `references/use-recently-opened.ts`,
> `references/selection-bar.tsx`, `references/use-list-selection.ts`,
> `references/use-select-all-matching.ts` (vendorados em
> `ui/data-list.tsx`, `ui/list-toolbar.tsx`, `ui/list-options.tsx`, `ui/list-pagination.tsx`,
> `hooks/useCollectionList.ts`, `hooks/useInfiniteList.ts`, `hooks/usePagedList.ts`,
> `hooks/useRecentlyOpened.ts`, `ui/selection-bar.tsx`, `hooks/useListSelection.ts`,
> `hooks/useSelectAllMatching.ts`).
> Consumidor canônico: kailos `routes/_authenticated/organizations/$id/vehicles/index.tsx`.
> Contrato de backend: gate `database` → `references/list-pagination.md`.

## Anatomia (não tem variação)

```
<ListToolbar>        busca + filtros + ordenação + botão "Novo…" + ⋮ (slot `menu`)
<RecentlyOpenedStrip> (opcional) últimas 5 aberturas da tela
<DataList>           totais no topo + tabela (≥ 24–48rem pelo nº de colunas) / cards (abaixo) + "Carregar mais" OU números de página
<ConfirmDialog>      exclusão
<XFormDialog>        criar/editar
<SelectionBar>       (só com ação em lote) brota no rodapé ao marcar 1 item
```

**Nada fica abaixo do `DataList`** — botão de criar, totalizadores e ações de página vivem no
`ListToolbar`/topo. O rodapé (números de página OU loader infinito) é parte do próprio `DataList`,
não "ação abaixo da lista". Sem pílula sticky nem contagem solta embaixo.

## Modo de lista — POR TELA, rolagem contínua é o default (decisão 2026-10-09)

Substitui o antigo "um modo por app" (2026-10-01). Os dois modos leem o MESMO endpoint
`PagedResponse` (total exato em toda página) e mostram "carregados de total"; muda só a navegação.

| | **Rolagem contínua** (DEFAULT de toda tela) | **Páginas numeradas** (opção 2, escolhida no ⋮) |
| --- | --- | --- |
| Hook | `useInfiniteList` (10 em 10; key `[endpoint,"list","infinite",params]`) | `usePagedList` (20/página; grade 24; key `[endpoint,"list","paged",{…params,page,limit}]`) |
| Total no topo | "48 de 1.355 veículos" | "21–40 de 1.355 veículos" |
| Rodapé | loader: botão "Carregar mais" + carga ao rolar até o fim | `ListPagination hideRange`: números com reticências; celular "‹ Página 2 de 68 ›" |
| URL | `q/sort/order` (+ filtros) | idem **+ `page`** (`validateSearch`) |
| Reset | filtro/sort/busca mudam a key → recomeça sozinho | busca/filtro/ordenação/aba voltam a `page: undefined` **no próprio handler** (nunca `useEffect`) |

- **A tela chama um hook só:** `useCollectionList<T>(endpoint, params, { mode, page, pageSize })` e
  espalha em `<DataList {...list} onPageChange={setPage}>`. Os dois hooks internos rodam sempre
  (regra dos hooks), só o do modo ativo fica `enabled`. A presença de `list.infinite` põe o `DataList`
  no modo rolagem. O `DataList` só escurece as linhas enquanto elas são da página/filtro ANTERIOR
  (`isPlaceholderData`, que chega no spread do `usePagedList`); buscar a próxima página e refetch de
  fundo (foco, invalidação, polling) NUNCA escurecem — a lista "piscava" no fim da rolagem (pedido do
  usuário 2026-11-30, Campanhas › Envios; teste `data-list-layout.test.tsx` › dimming).
- **A escolha é do usuário, no ⋮** (ver seção "Preferências da tela" abaixo). O código define só o
  default (`{ mode: "infinite", showRecents: true }`).
- **Sub-lista em aba/painel** (movimentações, notificações, timeline de auditoria) usa
  `useInfiniteList` direto: infinita, SEM ⋮ e SEM recentes. A vitrine pública é infinita pelo mesmo motivo.
- `ui/data-list.tsx` canônico traz também o `ErrorState` (query que falhou ≠ lista vazia —
  `isError/error/refetch/onRetry`, ver `feedback-states.md`) e o `EmptyState` standalone.
- No modo páginas, no mobile: `scrollIntoView({ block: "nearest" })` no topo da lista ao trocar de
  página; `placeholderData: keepPreviousData` segura a página anterior (escurecida); `staleTime: 30_000`.

## Preferências da tela (⋮), totais no topo e Abertos recentemente

O ⋮ é o ÚLTIMO item da linha da `ListToolbar` (slot `menu`). `ListOptionsMenu` = grupo radio
"Rolagem contínua / Páginas numeradas" (bolinhas sempre visíveis + dica de uma linha em cada) e
checkbox "Mostrar abertos recentemente". A preferência vive em localStorage por tela
(`useListPreferences(screenKey, defaults)`, falha de storage = fica nos defaults).

```tsx
const VEHICLES_SCREEN_KEY = "vehicles";
const DEFAULT_PREFERENCES: ListPreferences = { mode: "infinite", showRecents: true };

const [preferences, updatePreferences] = useListPreferences(VEHICLES_SCREEN_KEY, DEFAULT_PREFERENCES);
const list = useCollectionList<Vehicle>(
  `/organizations/${orgId}/vehicles`,
  { search: q, sort, order, filters: { stage, status } },
  { mode: preferences.mode, page, pageSize: GRID_PAGE_SIZE }
);
const { recentEntries, markOpened, clearRecents } = useRecentlyOpened(`${VEHICLES_SCREEN_KEY}:${orgId}`);

// `page` só existe no modo páginas — trocar de modo volta pro começo.
const changeListMode = (next: ListMode) => {
  updatePreferences({ mode: next });
  navigate({ search: (prev) => ({ ...prev, page: undefined }) });
};

<ListToolbar … menu={
  <ListOptionsMenu mode={preferences.mode} onModeChange={changeListMode}
    showRecents={preferences.showRecents}
    onShowRecentsChange={(showRecents) => updatePreferences({ showRecents })} />
} />
{preferences.showRecents && (
  <RecentlyOpenedStrip entries={recentEntries} onOpen={(e) => goToVehicle(e.id)} onClear={clearRecents} />
)}
<DataList {...list} onPageChange={setPage} … />
```

- **Totais no TOPO** (`ListSummary`, desenhado pelo `DataList`): páginas "21–40 de 1.355 veículos",
  rolagem "48 de 1.355 veículos" (`countLabel` dá o substantivo). Embaixo SÓ números de página
  (`ListPagination hideRange`) ou o loader — nada de pílula sticky, nada mais.
- **"Abertos recentemente"**: tira com as últimas 5 itens abertos DESTA tela
  (`useRecentlyOpened(screenKey + orgId)`, localStorage). A entrada `{id, title, subtitle?, imageUrl?}`
  é gravada via `markOpened` NO CLIQUE (sem fetch; o título é o que a lista já tem). Cards mínimos em
  grid 2/3/5 por breakpoint (sem scroll horizontal), "Limpar" no cabeçalho da própria tira.
  Só entra em tela onde abrir o item é a ação principal — rota de detalhe OU dialog de detalhe
  (o `onOpen` da tira navega ou reabre o dialog). Tela sem esse fluxo: `showRecents: false` e sem tira.

## Geometria do `ListToolbar` — UMA linha, controles à esquerda, ações à direita

```
≥768px   [ busca ][ filtro ][ filtro ][ ordenação ][ Limpar ]          [ ação ][ ação ]
         (⚠ "≥768px" aqui = LARGURA ÚTIL do `@container/main` ≥ `@3xl` (48rem), NÃO viewport —
          decisão 2026-11-06: a 820px com sidebar aberta sobram ~560px e o inline quebrava em 2–3
          linhas. Abaixo disso: o layout "Filtros" colapsado. Toolbar fora do `@container/main`
          (Dialog/portal) sempre sai colapsada. `DataList` segue no `md` de viewport.)
         └─ grupo da esquerda: flex-1 + flex-wrap (quebra controle a controle) ┘ └ ml-auto ┘
640–768  [ busca ]                                                  [ Filtros ][ ação ]
<640     [ busca ─────────────────────────────── ]
         [ Filtros ][ ação ][ ação ]              (flex-wrap; filtros+ordenação no dialog)
```

- **Controles de recorte (busca, filtros, ordenação) moram no canto superior ESQUERDO**, na mesma
  linha das ações. Sem busca, a ordenação sozinha abre a linha à esquerda.
- **Ações à direita** (`sm:ml-auto`), alinhadas no topo (`items-start`) — quando os filtros quebram
  em duas linhas, as ações não descem junto.
- Os controles do desktop ficam num wrapper `hidden @3xl/main:contents`: cada `Select` vira item do
  `flex-wrap` da linha e quebra sozinho, em vez de o bloco inteiro descer de uma vez.
- Sem busca, o grupo da esquerda é `@max-3xl/main:hidden` — grupo vazio numa coluna flex deixa o `gap` como
  espaço fantasma acima das ações no celular.
- **Filtro do toolbar é controle de UMA altura (`h-9`), sem `<Label>` empilhado.** A linha é
  `items-center`: o campo rotulado desce meia linha e fica torto. O rótulo visível mora DENTRO do
  controle — `InputGroup` + `InputGroupAddon` (`[De | dd/mm/aaaa]`) para data/texto, valor "Todos os
  status" para `Select` — e o nome acessível vai em `aria-label` contendo o texto visível ("De", não
  "Data inicial": leitor de voz e `getByLabelText` procuram pelo que está na tela). Nada de `id`/`htmlFor`: os filtros
  montam duas vezes (linha + dialog) e o `htmlFor` focaria a cópia escondida.

### Contrato de filtros (2026-11-30)

Relato do usuário em 2026-11-30, kailos num celular de 390px. Solicitações: o dialog "Filtros"
mostrava as peças do desktop (select de período, um botão "Paradas" fazendo papel de toggle, um
botão "Mais filtros") como texto corrido, desalinhadas, e "Mais filtros" abria um SEGUNDO dialog por
cima. Bolsão: ~10 chips de motivo com contagem viravam 5 linhas tortas antes do 1º cliente, e a
linha do toolbar ficava com dois quadradinhos e o resto vazio. Causa: o `ListToolbar` desenha o
MESMO nó `filters` em duas superfícies e nada dizia a cada filtro como se desenhar em cada uma. Agora
diz, e a tela não escolhe:

As peças de filtro vêm de `ui/toolbar-filters.tsx`; as props, do `ListToolbar`.

| O que a tela tem | Peça | Linha (inline) | Superfície empilhada (dialog "Filtros", popover "Mais filtros") |
|---|---|---|---|
| Select, picker, input, par de–até | `<ToolbarFilter label>` | só o controle, UMA altura | `Field`: rótulo em cima, controle na largura toda |
| Liga/desliga | `<ToolbarToggleFilter label pressed onPressedChange>` | `Toggle` `h-9` | linha rótulo + `Switch` |
| Filtros secundários | prop `advancedFilters` (+ `advancedFilterCount`) | botão "Mais filtros" + Popover | seção recolhível no MESMO dialog (abre sozinha se houver filtro ativo nela) |
| Ordenação | `sortOptions`/`onSortChange` | `Select` | `Field` "Ordenar por" |

```tsx
<ListToolbar
  filters={
    <>
      <ToolbarFilter label="Status">
        <Select …><SelectTrigger className="w-full sm:w-36" aria-label="Status">…</SelectTrigger>…</Select>
      </ToolbarFilter>
      <ToolbarToggleFilter label="Paradas" pressed={!!search.stale}
        onPressedChange={(stale) => patch({ stale: stale || undefined })} />
    </>
  }
  advancedFilters={
    <>
      <ToolbarFilter label="Marca"><CommitText … /></ToolbarFilter>
      <ToolbarFilter label="Ano"><div className="grid grid-cols-2 gap-2">…</div></ToolbarFilter>
    </>
  }
  advancedFilterCount={advancedCount(search)}
  activeFilterCount={totalCount(search)}   // TOTAL, avançados incluídos
/>
```

- A largura da linha continua no trigger (`w-full sm:w-36`); na superfície empilhada a peça força
  `w-full` em todo `select-trigger`/`input`. Não envolva o controle em `div` de largura.
- Sem `id`/`htmlFor` no call site: a árvore monta uma vez por superfície. O controle mantém o
  próprio `aria-label`; o estado de cada cópia é da URL (rascunho de digitação é local a cada cópia).
- O que vai para `advancedFilters`: tudo que faria a linha quebrar no desktop com a sidebar aberta.
  Regra prática: 1–2 filtros principais em `filters`, o resto em `advancedFilters`. Tela cujas ações
  já enchem a linha põe todos lá (Bolsão).
- **Toolbar recolhido sem CTA primário** (`mobileActions` sem `primary`, ou sem `actions`): o botão
  "Filtros" estica (`flex-1`) e mostra rótulo + contagem. Com CTA ele segue só-ícone com o badge no
  canto.
- **Toolbar dentro de dialog** (auditoria 2026-11-30, emporion/kailos `CampaignSendsDialog` →
  `CampaignRecipientsList`: o "Filtros" da lista abria um `FormDialog` por cima do dialog, em
  qualquer largura, porque lá o toolbar é sempre recolhido). O `ListToolbar` decide no clique: se o
  botão está dentro de `[role=dialog]`/`[data-slot=dialog-content]`/`[data-slot=form-dialog]`, os
  filtros (os mesmos `StackedFilters` + ordenação + "Mais filtros" recolhível + "Limpar filtros")
  abrem como **seção no lugar**, logo abaixo da linha do toolbar; o botão vira disclosure
  (`aria-expanded` + `aria-controls`) e o 2º clique fecha. Sem prop, sem `useIsMobile`. Slots
  estáveis (contrato com o QA visual): `list-toolbar-filters-trigger` (botão "Filtros"),
  `list-toolbar-filters-section` (seção no dialog), `list-toolbar-more-filters-trigger` /
  `list-toolbar-more-filters` (botão e conteúdo do popover "Mais filtros"),
  `list-toolbar-more-filters-section` (recolhível "Mais filtros" da superfície empilhada).
- **Busca**: largura total no recolhido, teto `max-w-sm` só na linha inline (`@3xl/main:max-w-sm`,
  o mesmo corte da troca inline↔recolhido). Era `sm:max-w-sm` (viewport): a 820px com a sidebar a
  busca parava em 384px num toolbar recolhido (auditoria 2026-11-30). Dentro de dialog, largura total.
- **Título da superfície recolhida**: "Filtros e ordenação" só quando a tela passa `sortOptions`;
  sem ordenação é "Filtros" (dialog e seção). O nome acessível do botão é ESSE MESMO título (uma
  string só, passada pelo `ListToolbar`), com `(N ativos)` no fim quando há filtro; `aria-expanded`
  é sempre `true`/`false`. Até 2026-12-01 o botão dizia "Filtros e ordenação" em tela sem
  ordenação e omitia `aria-expanded` fechado (revisão independente). Gancho de harness e teste: o
  slot `list-toolbar-filters-trigger` ou o nome `/^Filtros/`, nunca "Filtros e ordenação" fixo.
- **Busca + ⋮ e mais nada** (sem filtro, sem primário): os dois ficam na MESMA linha em toda largura.
  No recolhido o ⋮ caía sozinho numa 2ª linha (kailos Pendências a 390px, akmeo Agentes a 820px;
  auditoria 2026-11-30).
- Filtro secundário é sempre `advancedFilters` ("Mais filtros"); não existe popover de filtros
  próprio de tela.
- **Um controle de filtro, UM lugar** (incidente 2026-12-01, filtro de status de Veículos do
  kailos). NUNCA renderize o mesmo controle duas vezes, inline em `filters` e de novo em
  `advancedFilters`, alternando por container query (`@…/main:hidden` numa cópia, o inverso na
  outra):
  - o popover "Mais filtros" é portal, fica FORA do `@container/main`; lá dentro `@…/main:hidden`
    nunca casa, então em tela larga o controle aparece duas vezes (na linha e no popover);
  - no recolhido, um valor vindo por link (`?status=…`) fica escondido na seção "Mais filtros" sem
    entrar no `advancedFilterCount`: a seção abre fechada e o filtro aplicado some da vista.

  Filtro secundário mora SÓ em `advancedFilters` e CONTA no `advancedFilterCount` (e no
  `activeFilterCount`). Se precisa aparecer na linha em tela larga, ele é principal: vai em
  `filters` e sai de `advancedFilters`.
- **Coluna de texto livre com `truncate`** (slug, código, nome de uma linha): o `DataList` mantém a
  caixa de largura (`max-w-[22rem]`) e NÃO aplica a quebra de linha. A classe da coluna decide o
  overflow (`truncate`, `whitespace-nowrap`, `line-clamp-*`); sem ela a célula quebra e parte palavra.

### `FilterChips` — escolha única com contagem

Recorte de UM eixo com total por opção (motivo do Bolsão, etapa, situação da linha importada). Fica
numa linha própria logo abaixo do toolbar, ou como item `basis-full` de uma barra.

```tsx
<FilterChips
  label="Motivo"
  value={search.reason}                 // undefined = "Todos"
  onValueChange={(reason) => patch({ reason })}
  allCount={summary?.total}           // só se difere do total do ListSummary ("Limpeza visual" c)
  options={reasons.map((r) => ({ value: r, label: LABELS[r], count: summary?.byReason[r] }))}
/>
```

- **Largo:** grade `repeat(auto-fill,minmax(11rem,1fr))` de chips de largura igual
  (`ToggleGroup type="single"`), rótulo à esquerda (trunca com `title`), contagem `tabular-nums` à
  direita. Clicar no chip ativo limpa o filtro.
- **Estreito:** UM `Select` de largura total, "Motivo: Todos (1.211)".
- **`FilterChips` NUNCA vai dentro de `ToolbarFilter`** (2026-11-30): na superfície empilhada (dialog
  ou seção de filtros) a peça mostra o PRÓPRIO rótulo em cima (`data-slot="filter-chips-label"`, o
  mesmo tipo do título do `ToolbarFilter`) e o `Select` perde o prefixo "Motivo:". Embrulhar repetia
  o nome ("Status" em cima + "Status: Todos" dentro); solto e sem rótulo, o `qa:visual` acusava
  `filter-dialog-uneven`. Na linha/página fica como sempre (rótulo só acessível + prefixo no Select).
- **Dois ou mais grupos empilhados na página → `labelPlacement="above"`** em cada um (enum
  `"auto" | "above"`, default `auto`): o rótulo aparece em cima nas duas formas e em toda largura, e
  o `Select` sai sem o prefixo. Sem isso, como chips, são grades sem nome que começam todas em
  "Todos N" (kailos Pendências > Preparação, "Onde está" e "Serviço"; revisão independente
  2026-12-01). Grupo único na página segue `auto`.
- **Quem decide** é a largura do PRÓPRIO componente (`@container/chips`) e o nº de escolhas ("Todos"
  incluído), por mapa estático que garante no máximo 2 linhas: até 6 → chips a partir de 36rem; até
  8 → 48rem; até 10 → 64rem; até 12 → 72rem; **mais de 12 → sempre `Select`**.
- A tela filtra as opções que quer mostrar (ex.: esconder motivo zerado, menos o selecionado) e
  omite `count` enquanto o total carrega (o número some, nunca um `0` falso).
- Mais de um eixo com contagem agrupada por etapa continua sendo o `Select` agrupado de "Filtro de
  status com contagem" abaixo; `FilterChips` é para lista plana de opções.

**PROIBIDO:** dialog de filtro aberto de dentro do dialog de filtros · `Button` com `aria-pressed`
como toggle de filtro · chips em `flex flex-wrap` com largura de conteúdo · `overflow-x-auto` numa
tira de chips · filtro do toolbar fora de `ToolbarFilter`/`ToolbarToggleFilter`.

**PROIBIDO:** filtros/ordenação numa **2ª linha** abaixo das ações · `ml-auto` num controle de
recorte (empurra a ordenação pra direita, embaixo dos botões — a esquerda fica vazia e a tela parece
quebrada) · toolbar ad-hoc (`div` com `Select` + `Button`) ao lado ou em vez do `ListToolbar`.
Mesma regra para barra de filtros **sem lista** (dashboard, relatório): controles agrupados no topo
à esquerda, acima das abas; no celular viram um botão "Filtros" que abre `FormDialog` — troca por
CSS, nunca `useIsMobile()`.

## Invariantes

- **Tabela no desktop vira card no mobile.** UMA definição de coluna produz as duas renderizações.
  **O switch é pela LARGURA DO CONTAINER, não do viewport** (decisão 2026-11-13, auditoria):
  o `DataList` é seu próprio `@container/main` (`LIST_CONTAINER`) e troca tabela↔card numa largura
  que depende de QUANTAS COLUNAS a tabela desenha (dados + seleção + ações; `tableBreakpointFor`):
  até 2 → `@sm/main` (24rem), 3 → `@md/main` (28rem), 4 → `@2xl/main` (42rem), 5+ → `@3xl/main`
  (48rem). Antes era 48rem fixo e o ranking de 3 colunas da Gamificação, num dialog, virava card no
  PC (usuário 2026-11-16). Abaixo de 24rem (celular) é sempre card. Troca certo dentro de
  aba/dialog/sidebar aberta; dialog com lista curta precisa de largura para a tabela caber
  (`sm:max-w-lg` para 3 colunas). Densidade de coluna usa as
  variantes `@4xl/main:`, `@5xl/main:`, `@6xl/main:` (ex.: `hidden @4xl/main:table-cell`) — **nunca
  `lg:`/`xl:` de viewport**. **PROIBIDO esconder coluna de VALOR** (dinheiro, quantidade, status):
  se não cabe, vira linha do card; só coluna acessória (notas) usa `role: "hidden"`/column-collapse.
  O grid de cards é `repeat(auto-fill,minmax(min(100%,17rem),1fr))`; a linha `secondary` do card
  usa `line-clamp-2` (não `truncate`). Teste compartilhado, idêntico nos 6 apps:
  `components/ui/data-list-layout.test.tsx`. Cópia canônica: `data-list.tsx`/`list-toolbar.tsx`
  desta pasta (= kailos).
- **Rolagem contínua por default, páginas numeradas no ⋮** (`useCollectionList`) — nunca
  `limit: 500` "porque a tabela é pequena". Tela de lista sem `menu={<ListOptionsMenu …/>}` é regressão
  (exceto sub-lista em aba/painel).
- **Toda lista tem busca.** Toda lista com coluna de status tem filtro de status.
- **Toda lista tem ordenação** (`makeSortOptions`): mais recentes (default) · mais antigos · A→Z ·
  Z→A · atualizados por último.
- **`q`/`status`/`sort`/`order` moram na URL** (`validateSearch`). A única exceção é o texto em
  digitação, que é buffer de debounce dentro do `SearchInput`.

## `useInfiniteList`/`useInfinitePages` — três decisões que parecem erradas e não são

**1. A query key é `[endpoint, "list", "infinite", params]`** (e `[endpoint, "list", "paged", params]` no modo páginas)**.** O discriminador vai na posição 2,
*depois* de `"list"`. É o que faz o `invalidateQueries({ queryKey: [endpoint, "list"] })` das mutations
do `useCrud` casar por prefixo. Mover pro índice 1 (`[endpoint, "infinite", …]`) produz uma lista que
**nunca atualiza** depois de criar/excluir — falha silenciosa.

**2. `staleTime: 30_000`, não `0`.** A convenção do `useList` é `staleTime: 0` + `refetchOnMount:
"always"`, e ela existe pra garantir frescor pós-mutation. Mas quem garante isso é a **invalidação**,
que ignora `staleTime`. Com `0`, a navegação lista → detalhe → voltar refaz **todas** as páginas
carregadas, em sequência.

**3. Sem `placeholderData: keepPreviousData`.** Em infinite query isso segura as N páginas do filtro
anterior enquanto a nova página 1 carrega, e depois dá um snap. A troca de filtro muda a query key
e a lista volta ao skeleton; o `DataList` não escurece nada no modo rolagem.

`useInfinitePages({ queryKey, fetchPage: ({skip, limit}) => …, enabled })` é o mesmo motor para
endpoint fora do CrudService (usado pelos adapters do `EntityPicker`); `useInfiniteList` é o atalho
para endpoint de CrudService.

Mudança de filtro/sort/search **não precisa de reset manual** — está na key, então é outra query, que
começa no `initialPageParam`. Sem `useEffect`, sem ref.

## Invalidação × infinite query (mora no `useCrud`, invisível à tela)

Invalidar uma lista de 12 páginas dispara **12 requests sequenciais** (o TanStack refaz página por
página, re-derivando cada `pageParam`). `maxPages` **não** serve — descarta pela outra ponta e some
com o topo da lista.

| Mutation | Estratégia |
| --- | --- |
| **Delete** | Splice cirúrgico via `setQueriesData` + decrementa `pages[0].total`. **Zero request.** As listas paginadas continuam invalidando de verdade (`predicate: queryKey[2] !== "infinite"`) |
| **Create** | Trunca pra 1 página **antes** de invalidar (12 requests → 1). Sob o sort padrão `created_at DESC` a linha nova pertence ao topo de qualquer jeito |
| **Update** | Substitui no lugar + `refetchType: "none"`. Se a edição fez a linha deixar de casar o filtro, ela some no próximo mount — trade deliberado |

## `DataList` — roles de coluna

| `role` | Onde aparece no card |
| --- | --- |
| `primary` | Título (exatamente uma coluna). Renderize um `<Link>` de verdade aqui |
| `secondary` | Subtítulo muted abaixo do título |
| `badge` | Chip no canto superior direito (status) |
| `meta` *(default)* | Linha "rótulo \| valor" no corpo |
| `hidden` | Só desktop (coluna larga, notas) |

`renderCard` por coluna encurta uma célula larga; `renderCard` no componente ignora os roles e desenha
o card inteiro.

## `variant` — quando a tabela não é o container certo

| `variant` | Container | Quando |
| --- | --- | --- |
| `"table"` *(default)* | tabela ≥ 24–48rem (pelo nº de colunas), card abaixo | Coleção **textual**. É o caso de quase toda tela |
| `"grid"` | card em grade 1→2→3 colunas, todos os breakpoints | O conteúdo **é visual** (veículo com foto, pedido com miniatura) — espremer a imagem numa célula desperdiça exatamente o que se veio ver |
| `"stack"` | card full-width empilhado, todos os breakpoints | O item **expande no lugar** (fila de aprovação com documentos, log com payload): não cabe numa linha de tabela nem numa coluna de grade |

`columns` continua sendo a fonte dos roles do card nos três — o `variant` só troca o container. Numa
coleção textual, sair do default é regressão: a tabela é mais densa e mais escaneável no desktop.

### Quatro decisões estruturais

- **O switch desktop/mobile é CSS**, não `useIsMobile()`. O hook resolve em `useEffect` e devolve
  `undefined` no primeiro render → tabela pisca no celular, e a subárvore inteira remonta a cada resize
  cruzando o limiar, derrubando o listener de scroll do sentinel junto. Custo do CSS: as duas árvores no DOM e
  `cell(item)` chamado duas vezes. Em 10–200 linhas carregadas, irrelevante.
- **Permissão fica no caller** — `actions={[...(can(P.UPDATE) ? [edit] : [])]}`. Os 5 projetos têm
  hooks de permissão diferentes; o componente vendorado não pode acoplar na auth de nenhum.
- **Click na linha é conveniência; a coluna `primary` renderiza um `<Link>`.** Mantém o componente
  agnóstico de rota (5 route trees), preserva middle-click / copiar link, e dá alvo focável real.
- **Card é `<div>`, NUNCA `<a>`.** Envolver o card inteiro numa âncora aninha os `<button>` de ação
  dentro dela — HTML inválido, quebra no Safari.

## `StaticDataList` — a tabela BOUNDED (mesmo arquivo, mesmo contrato de coluna)

Nem toda tabela é coleção. Itens de um orçamento, parcelas de um título, ranking de mecânicos do mês,
versões de um agente, linhas de um inventário fechado: o conjunto **já veio inteiro** e o domínio limita
o tamanho. Essas não têm busca, nem filtro, nem `skip`/`limit` — mas continuam precisando virar **card
no mobile**, porque a regra é da tabela, não da paginação.

```tsx
<StaticDataList
  items={quote.items}
  columns={ITEM_COLUMNS}
  getRowId={(item) => item.id}
  emptyTitle="Nenhum item neste orçamento."
  tableFooter={<TableFooter>…</TableFooter>}   {/* linha de totais — só desktop */}
/>
```

Difere do `DataList` só no que sobra: sem `isFetching`/`hasNextPage`/`fetchNextPage`/`total`, sem
sentinela, sem "Carregar mais", sem contagem, sem `onClearFilters`. Ganha `tableFooter` (o
`<TableFooter>` de totais; o card mobile **não** tem equivalente — o total do mobile é do caller) e
`isLoading` opcional.

**Escolha errada é regressão nos dois sentidos:** usar `StaticDataList` numa coleção que cresce com o
uso é fetch-all disfarçado; usar `DataList` numa tabela de 6 itens de orçamento paga sentinela,
contagem e "Carregar mais" que nunca fazem sentido. O teste é uma pergunta só — **o número de linhas
cresce com o uso do sistema?** Sim → `DataList` + `useInfiniteList`. Não → `StaticDataList`.

## Filtro de status com contagem

Quando o status é o recorte principal da tela (estoque, funil), o `Select` de status diz **quantos
registros há em cada opção**, agrupado por etapa:

```
Todos os veículos · 212
── Em negociação ──────────        SelectGroup + SelectLabel por etapa; a 1ª opção do grupo
   Toda a negociação · 43          é a etapa inteira, depois os status dela
   Em avaliação · 12
── Estoque ────────────────
   Todo o estoque · 169
   Em estoque · 150
── Outros ─────────────────        status fora de etapa: só aparece com registro (ou selecionado)
```

- **Um controle só.** Abas por etapa + filtro de status em cima são dois recortes do mesmo eixo que se
  contradizem (aba "Estoque" com filtro "Em avaliação" = lista vazia sem motivo aparente).
- **Backend:** `GET …/{recurso}/status-counts?search=`, declarado ANTES de `/{id}`, mesma permissão de
  leitura da lista: `SELECT status, COUNT(*) {PREDICADO} GROUP BY status` reaproveitando o predicado
  `Final` da listagem com o filtro de status **nulo** — a contagem respeita a busca, não o próprio
  status (senão toda opção fora da escolhida marcaria 0).
- **Resposta é lista `[{status, total}]`, nunca dict com o status como chave:** o `ApiClient`
  camelcaseia chave de dict (`nova_proposta` chega como `novaProposta` e a contagem some).
- **Query key sob o prefixo da lista** (`[endpoint, "status-counts", { search }]`): toda invalidação
  de mutation já refresca a contagem. `keepPreviousData` para o número não piscar entre buscas.
- Totais de etapa e "Todos" somados no cliente a partir do mapa etapa→status (fonte única em
  `types/`). **O número some enquanto carrega** — nunca um `0` falso.
- Na URL, `stage` e `status` são exclusivos: `validateSearch` descarta `stage` quando há `status`.

## Seleção em lote: `SelectionBar` no rodapé (só quando a lista tem ação em lote)

Padrão da frota (usuário, 2026-12-01). Substitui o menu "Ações" do toolbar (`BulkActionsMenu`): no
kailos › Anúncios a pessoa marcava carros rolando a lista e tinha de voltar ao topo para agir.
Canônicos: `references/selection-bar.tsx` (→ `ui/selection-bar.tsx`; o "Mais" mora em
`selection-bar-action-list.tsx`, mesmo destino),
`references/use-list-selection.ts` (→ `hooks/useListSelection.ts`),
`references/use-select-all-matching.ts` (→ `hooks/useSelectAllMatching.ts`); os três são widgets
compartilhados (byte-idênticos). Trava: `references/selection-guard.test.ts`.

**Invariante:** nada marcado = nada na tela (nem barra, nem "Selecionar todos", nem botão de lote).
Marcou 1 item → a barra brota no rodapé da coluna de conteúdo e fica visível enquanto a pessoa rola.

```
CELULAR (barra estreita: card com o gutter da página, acima da barra de atalhos)
┌────────────────────────────────────────────┐
│ ✕  3 selecionados  Selecionar todos os 312 │   linha 1: limpar · contagem · UM "selecionar"
│ [ Publicar          ][ Remover       ][ ⋯ ]│   linha 2: até 2 ações + "Mais (N)" (só ícone)
└────────────────────────────────────────────┘
[ Início ][ Carros ][ Fila ][ Menu ]             barra de atalhos (`MobileBottomNav`)

PC (>= 48rem da própria barra: pílula centrada do tamanho do conteúdo, com 2 ações + "Mais (N)";
>= 64rem: até 4 ações. No celular a oferta "Selecionar todos…" quebra DENTRO da barra, nunca estoura)
        ╭───────────────────────────────────────────────────────────────────────────────╮
        │ ✕ 3 selecionados  Selecionar todos os 312   [Publicar][Pausar][Exportar][Remover] Mais (2) │
        ╰───────────────────────────────────────────────────────────────────────────────╯
"Mais (N)" → Dialog com a lista COMPLETA: ícone + rótulo + descrição de 1 linha por ação.
```

```tsx
const selection = useListSelection(list.items, (vehicle) => vehicle.id, MAX_SELECTED);
const allMatching = useSelectAllMatching<Vehicle>(endpoint, params, {
  max: MAX_SELECTED,
  onSelect: selection.replaceAll,
});

<ListToolbar … />   {/* busca, filtros, ordenação, CTA, ⋮: NADA de seleção aqui */}
<DataList
  {...list}
  selection={{
    selectedIds: selection.selectedIds,
    onToggle: selection.toggle,
    onTogglePage: selection.togglePage,
    label: (vehicle) => vehicle.title,
  }}
/>
<SelectionBar
  selection={selection}
  pageItemCount={list.items.length}
  scopeLabel="carregados"                       // rolagem contínua; páginas = default "desta página"
  maxSelected={MAX_SELECTED}                     // só quando a ação tem teto
  allMatching={{ count: list.total, ...allMatching }}   // só quando o filtro passa da tela
  summary={<MoneyText value={total} />}          // opcional: um número da seleção
  actions={[                                     // Veículos: fluxo, depois Editar, Excluir por ÚLTIMO
    { id: "publish", label: `Publicar ${publishable.length}`, icon: LuSend, onSelect: openPublish,
      disabled: publishable.length === 0,
      description: publishable.length === 0
        ? "Nenhum dos marcados está em estoque"       // desabilitada: a description diz o PORQUÊ
        : "Publica os que estão em estoque nos portais ligados" },
    { id: "location", label: "Local", icon: LuMapPin, onSelect: openBulkLocation,
      description: "Muda o local do estoque dos marcados" },
    { id: "edit", label: "Editar ficha", icon: LuPencil, onSelect: openBulkEdit,
      description: "Muda só os campos que você preencher" },
    { id: "delete", label: `Excluir ${deletable.length}`, icon: LuTrash2, onSelect: openBulkDelete,
      destructive: true, disabled: deletable.length === 0,
      description: soldCount > 0                      // parte fica de fora: a description diz por quê
        ? `${soldCount} têm venda registrada`
        : "Exclui os carros marcados" },
  ]}                                             // quem chama tira do array a ação sem permissão
/>
```

- **Quando usar:** só em lista com ação em lote real (publicar, arquivar, exportar os marcados). Sem
  ação em lote (ou sem permissão para nenhuma) → sem `selection` no `DataList` e sem barra. Barra
  que existe nunca fica só com a ação de fluxo: o piso é Excluir + Editar (subseção "Excluir e
  Editar em lote" abaixo).
- **Onde renderizar:** em qualquer ponto da TELA (uma barra por tela). Ela entra por portal no
  `<SelectionBarHost />` que a casca renderiza como último filho do `SidebarInset`; a tela não
  posiciona nada, não usa `fixed`/`sticky` nem lê `--bottom-nav-h`.
- **Ações:** `actions` em ordem de prioridade. Viram botão as 2 primeiras na barra estreita e as 4
  primeiras na larga (container query da barra, nunca `useIsMobile`); o resto fica em "Mais (N)". A
  lista "Mais" mostra TODAS (as visíveis também) e **fecha antes** de chamar `onSelect`: a ação pode
  abrir o próprio `FormDialog`/`ConfirmDialog` sem dialog sobre dialog. Rótulo de 1 a 2 palavras (o
  botão trunca) + o ALCANCE quando difere do marcado ("Liquidar 3"). `description` (1 linha) é a
  linha da lista "Mais" E o `title`/`aria-description` do botão; em ação `disabled` ela diz o
  motivo (lugar canônico do motivo), e tocar no botão desabilitado abre a lista "Mais", onde o
  motivo está escrito (celular não tem hover). Primeira ação = botão primário; `destructive` pinta
  de destrutivo.
- **"Selecionar todos" só depois de marcar 1**, e é UM controle: com `allMatching` e filtro maior
  que a tela, "Selecionar todos os 312" (acima do teto, "Selecionar os primeiros 2.000 de 3.500");
  senão "Selecionar os 24 desta página" / "os 24 carregados" (`scopeLabel`). Nunca um "Selecionar
  todos" que marca só o visível: o usuário publica 24 de 169 achando que foi tudo. Com tudo que dá
  para marcar já marcado, o controle some (limpar é o ✕). **Checkbox DENTRO da lista pode existir
  antes de marcar 1**: o "Selecionar a página" do cabeçalho do `DataList` e o checkbox de
  cabeçalho de grupo/seção (financeiro agrupado por pessoa, tabela por categoria, card de
  modalidade). Proibido antes de marcar 1 é o controle flutuante ou de toolbar. "Selecionar
  todos os N" (entre páginas) só existe na barra.
- **Tabela (`variant="table"`):** a 1ª coluna de checkbox e o "Selecionar a página" do cabeçalho
  (indeterminado quando parcial) continuam; marcar não abre a linha (2026-10-30). Não passe
  `variant="stack"` só para ter checkbox: tabela no PC, card no celular.
- **A seleção guarda o ITEM, não só o id:** atravessa página/scroll, e a ação precisa do rótulo de
  quem já saiu da tela. **`selectedItems` é a cópia FRESCA** do item ainda visível (não a do
  clique): ação otimista com `version` voltava `stale_version` depois de refetch/SSE.
- **Cada ação declara a elegibilidade.** A seleção vale para a lista toda; a ação filtra os marcados
  que ela alcança, diz o alcance NO RÓTULO ("Publicar 3", "Liquidar 3", "Confirmar pares 2";
  2026-12-01: o botão da barra não mostra a `description`), fica `disabled` com 0 com o motivo na
  `description` ("Nenhum dos marcados está em estoque"); com parte dos marcados de fora, a
  `description` diz por que o resto não entra ("2 têm venda registrada") e o dialog dela repete
  quantos ficaram de fora. **Elegível ≠ marcado:** a contagem da barra é o que está MARCADO; o
  alcance vai no rótulo da ação ou no `summary`.
- **Permissão filtra as ações:** quem chama filtra o array; os botões são os 2/4 primeiros que
  sobraram.
- **Ação que também vale sem seleção** ("Gerenciar lotes"; "Editar campos"/"Excluir" com
  "Aplicar em: evento"): o CTA normal fica onde está (seção/toolbar) e a barra leva a versão do
  escopo marcado. O CTA nunca muda de sentido conforme a seleção. Não é duplicata: o escopo difere.
- **Seleção em sub-lista de um card de detalhe** é estado local: limpa ao desmontar.
- **Limpar DENTRO dos handlers** de busca/filtro/ordenação (`selection.clear()`), nunca num
  `useEffect`: um render depois, a barra ainda ofereceria ação sobre item que o filtro já tirou da
  tela. Trocar de página não limpa. Ação concluída com sucesso limpa; se parte falhou, os que
  falharam CONTINUAM marcados (a pessoa corrige e repete só neles).
- **Seleção parcial se VÊ** (2026-11-25, Bolsão: 200 de 209 marcados parecia "tudo marcado"): o
  `ui/checkbox.tsx` desenha traço no `indeterminate` e ✓ só no `checked`.
- **Filtro inteiro** (2026-11-25, Bolsão: "Parou de responder" tinha 210 e só dava para marcar os
  20 carregados): `useSelectAllMatching(endpoint, params, { max, onSelect: selection.replaceAll })`
  relê o MESMO list endpoint com os MESMOS params da tela (`useCollectionList`), em páginas de 200,
  até o teto, e troca a seleção pelo conjunto. Enquanto busca, o controle gira e trava. Acima do
  teto um aviso pede para aplicar e selecionar de novo. Filtro trocado no meio = resposta descartada.
- **Ação com teto:** passe o teto ao hook (`useListSelection(items, getId, MAX)`) e à barra
  (`maxSelected`). "Selecionar" marca os PRIMEIROS N na ordem da lista e a barra diz "200 de 209
  selecionados: máximo por vez"; nunca marcar tudo e travar a ação. O teto é da SELEÇÃO, não do
  request: se o backend aceita N por chamada (CRM `BULK_MAX_IDS` = 200), o service do front manda em
  blocos sequenciais e soma os resultados (kailos `bulkUpdateAttendances`, teto da seleção
  `MAX_SELECTED_ATTENDANCES` = 2.000); bloco que falha para os seguintes e a tela relê no
  `onSettled`, porque os anteriores já gravaram. O cabeçalho do `DataList` vai pelo hook
  (`onTogglePage: selection.togglePage`): id a id ele não sabe do teto e o clique virava no-op.
- **Exceção, não é lote:** multi-escolha DENTRO de um formulário, picker ou dialog (marcar os
  portais de um anúncio, as parcelas de uma baixa dentro do dialog) é campo do formulário: o botão
  é o salvar do próprio dialog, sem `SelectionBar`. A trava acusa o arquivo SEM `SelectionBar` no
  código (comentário não conta) que chama `useListSelection`, passa `selection=` a um `DataList`
  ou rotula checkbox de linha com "Selecionar ${…}"; a exceção declara
  `// selection-ok: <motivo>`. O mesmo vale para a peça cuja barra é do pai (card com checkbox,
  hook de seleção da tela): `// selection-ok: barra em <arquivo do pai>`.
- **Checkbox que PERSISTE dado** ("Conferido", "Incluir na amostra") não é seleção: nunca usa
  `useListSelection`, a trava o ignora e não precisa de `selection-ok`.
- **Casca e CSS (já feitos nos apps; vale para app novo):** `<SelectionBarHost />` como último
  filho do `SidebarInset`, fora do `<main>` (`references/layouts.tsx`); `index.css` publica
  `--selection-bar-h` por `:root:has([data-selection-bar])` (7rem; 4.5rem a partir de 80rem); o
  `<main>` e o toaster somam a var. z-40: abaixo de dialog (z-50) e do `UpdateBanner` (z-100).
- **QA visual:** toda tela com seleção registra a rota `<tela>-selected` (`setup` marca o 1º item);
  o check `selection-bar-overlap` (hard) acusa barra sobre a barra de atalhos, sobre a sidebar ou
  fora da tela. Ver `visual-qa.md`.

### Excluir e Editar em lote: o piso de toda barra (pedido do usuário 2026-12-01)

"Verificar se as ações em massa dos Apps têm pelo menos Excluir e Editar algumas coisas, para não
ficar vazio." Barra só com a ação de fluxo (Veículos só tinha "Publicar N") é barra pela metade.

**Regra:** se a entidade da tela já tem excluir e/ou editar de 1 item, a barra oferece o mesmo em
lote. O lote é a ação de 1 item repetida, nunca um atalho por fora dela:

- **Mesma permissão da AÇÃO no backend** (`vehicle:delete`), não a da tela nem a do gate que hoje
  mostra a barra: o gate da barra passa a ser "tem permissão para alguma ação". Mesmas regras e
  travas do service, mesma confirmação, em escala.
- **Nunca invente exclusão que o domínio não tem.** Atendimento do CRM se encerra como "Perdido",
  não se exclui: a barra dele não ganha Excluir.
- **Se o "excluir" da tela é outro verbo, esse verbo É o excluir em lote.** Em Anúncios a entidade é
  o anúncio e o excluir dele é "Remover" dos portais; excluir o CARRO é da tela de Veículos.
- **Quem só PEDE aprovação para a ação de 1 item não recebe a ação em lote** (viraria N pedidos ao
  gestor): a ação sai do array, como qualquer outra sem permissão.

**O que entra no "Editar" em lote: só atributo COMPARTILHADO.**

| Entra                                                                 | Nunca entra                                                    |
| --------------------------------------------------------------------- | -------------------------------------------------------------- |
| Local, categoria, dono/responsável, vencimento, flag administrativa   | Identidade e campo único: placa, nome, documento               |
| Status com transição simples (sem rota nem regra própria por item)    | Valor que pede julgamento item a item: preço, km               |
|                                                                       | Mudança que, feita em 1 item, exigiria aprovação               |

- **O lote nunca cria N pedidos de aprovação.** Item travado (dado já preenchido que só muda com
  aprovação, registro fechado) volta como PULADO com o motivo; os outros gravam.
- **Booleano é tri-state: "Não altera / Sim / Não", e "Não altera" é o default** de todo campo. O
  form em lote parte vazio e grava só o que a pessoa mexeu; "Salvar" sem nenhum campo alterado fica
  desabilitado. Checkbox comum gravaria "Não" em todos os marcados sem ninguém ter pedido.
- Um atributo que se troca muito sozinho pode ser ação própria antes do "Editar" (`Local`); o resto
  vai num `FormDialog` único ("Editar ficha"). Nunca uma ação por campo.

**Mecanismo, nesta ordem de preferência:**

1. **(A) Endpoint de lote que já existe.**
2. **(C) Endpoint de lote novo no formato do CRM** (kailos `backend/src/api/services/crm/bulk_actions.py`
   + `schemas/crm/board.py`): cada id no PRÓPRIO savepoint, trava e relê a linha, grava pelo service
   normal de 1 item (auditoria, evento, SSE saem iguais); resposta
   `{updated, skipped: [{id, reason}]}` com `reason` de catálogo fechado (`Literal`); item recusado
   nunca derruba o lote. Até 200 ids por request (`BULK_MAX_IDS`); seleção maior, o front manda em
   blocos de 200 (bullet "Ação com teto" acima).
3. **(B) Loop no cliente sobre o endpoint de 1 item** (`runKeyed`, kailos
   `frontend/src/hooks/bulk-runner.ts`: concorrência baixa, 2 a 4, e teto de 200 na seleção). É o
   caminho quando cada item chama um terceiro de forma síncrona (excluir carro tira o anúncio da
   integração de portais na hora): um request de lote seguraria minutos de trabalho e uma conexão.

**Confirmação do destrutivo:** o MESMO `ConfirmDialog` e o MESMO texto de efeito do excluir de 1 item
(a mesma constante, não uma cópia), mais a lista dos afetados por rótulo (placa/nome; lista longa =
os primeiros N + "e mais 12"). Onde o excluir de 1 item exige digitar o nome/placa, o lote exige
digitar a QUANTIDADE ("Digite 5 para confirmar"): digitar N placas não escala, e o atrito não some.

**Elegibilidade e relatório:**

- O que o cliente sabe (status, permissão) decide antes: o rótulo leva os elegíveis ("Excluir 3") e
  a `description` diz por que o resto ficou de fora ("2 têm venda registrada").
- Trava que só o servidor conhece (título com baixa, mês fechado, portal recusou) volta DEPOIS, por
  item: o toast/relatório final lista rótulo + motivo ("ABC1D23: tem título com baixa"), com o
  `reason` traduzido. Nunca UUID, nunca só "2 falharam".
- Sucesso total limpa a seleção. Com falha parcial, os que deram certo saem e **os que falharam
  continuam marcados**.

**Ordem do array:** ações de fluxo primeiro, Editar depois, Excluir por ÚLTIMO e `destructive` (o
exemplo do topo desta seção). No celular ele cai sozinho no "Mais"; no PC é o 4º botão, pintado de
destrutivo.

**Fora do lote, ou só com trava explícita e relatório por item:** dinheiro e estado em terceiros.
Estorno, baixa/pagamento, aprovação de ação externa, pedido de aceite/opt-in de WhatsApp,
encaminhar conversa. Uma dessas só entra por decisão do usuário, nunca por simetria com esta regra.

**Lista com seleção = `DataList` com `selection`.** O `StaticDataList` não aceita `selection` hoje:
a tabela bounded que precisar de lote ganha a prop (mesmo contrato do `DataList`) ou passa a
`DataList`. Nunca checkbox avulso na célula com estado próprio.

**PROIBIDO** (a trava `selection-guard.test.ts` acusa os três primeiros):

- botão "Ações" no toolbar (`BulkActionsMenu`, `selectAllMatchingMenuAction`);
- item de seleção/lote no ⋮ ou em `mobileActions` ("Limpar seleção", "Selecionar esta página");
- `useListSelection` numa tela sem `SelectionBar`; barra própria (`fixed`/`sticky`) fora dela;
- barra de seleção entre o toolbar e a lista (empurra a grade e some no scroll);
- dialog de ação aberto por cima da lista "Mais";
- "Selecionar todos" flutuante ou de toolbar, contagem "0 selecionados" ou botão de lote visível
  antes de marcar 1 (o checkbox de cabeçalho da lista/grupo pode).
- barra sem Excluir/Editar numa entidade que tem os dois de 1 item; Excluir em lote por permissão
  ou confirmação mais fraca que a de 1 item; checkbox de 2 estados em form de edição em lote.

## Limpeza visual (2026-12-01): o que sai da tela ao tocá-la

Parte do mesmo padrão (usuário, 2026-12-01): toda tela migrada para a `SelectionBar`, e toda tela de
lista tocada daqui em diante, perde o conteúdo que não informa nem age. **Sai:**

- **(a)** linha de dica que só descreve a tela ("Marque os carros para publicar…") e bloco
  estático de passo a passo numerado. Dica com estado vivo + ação ("N categorias sem preço →
  Definir lotes") fica só como a ação. Balão de onboarding de uma vez, dispensável, NÃO é (a);
- **(b)** subtítulo do header que repete o título com outras palavras, linha pequena acima do
  título que o repete, e título de card/seção igual ao título do header. Subtítulo que define
  jargão ou declara regra de negócio FICA;
- **(c)** a mesma contagem em dois lugares (o total fica no `ListSummary`; chip, título, rodapé e
  card de KPI "Total" não repetem). O chip "Todos" do `FilterChips` só leva `allCount` quando
  difere do total do `ListSummary` por construção (a contagem dos chips ignora um filtro que a
  lista aplica); senão omita. Badge de aba ("Preparação 9") é navegação e fica;
- placeholder de coisa que não existe (quadradinho cinza de portal onde o item não está publicado,
  "—" em coluna inteira vazia): mostre só o que existe;
- controle de seleção flutuante/de toolbar visível antes de marcar 1 (botão "Ações", "Selecionar
  todos", contagem zerada);
- rótulo visível que só repete o que o controle já diz (um "Ordenar por:" ao lado de um select cujo
  valor é "Mais recentes"; título de seção igual ao da aba). O rótulo de FILTRO do contrato de
  filtros fica.

**Fica, sempre:** o total no topo (`ListSummary`), a tira "Abertos recentemente", as opções de
exibição no ⋮ (`ListOptionsMenu`), o rótulo de cada filtro e todo estado vazio/erro (`EmptyState`,
`ErrorState`). Na dúvida entre tirar e manter um dado de negócio (preço, status, prazo), mantém:
limpeza é de moldura, nunca de informação.

## Gatilho de carga do modo rolagem — `useInfiniteScrollSentinel` (SEM IntersectionObserver)

Carrega a próxima página **só quando o usuário rola de verdade até o fim do que já está carregado**:
listener de `scroll` no `document` em fase de captura (pega qualquer container rolável) com
tolerância de 24px. **Sempre** acompanhado do botão "Carregar mais" — lista que não enche a tela
nunca rola, então o botão é o caminho primário nela.

- **PROIBIDO** `IntersectionObserver`, `rootMargin` de prefetch e encadeamento automático
  ("sentinela ainda visível → carrega mais"). Motivo (incidente 2026-10-09): ancestral não rolável com
  `overflow-x-hidden` computa `overflow-y: auto`, o observer via o sentinel "dentro do root" e
  encadeava páginas sem o usuário rolar nada, até esgotar a lista.
- Um loader só, fora das duas árvores responsivas (tabela/cards), no rodapé do `DataList`
  (`InfiniteListLoader`).
- O backend precisa devolver `has_more` exato (sentinela `LIMIT+1`) — senão o botão aparece sobrando.

## Acessibilidade

- O `<Button>Carregar mais</Button>` sempre renderizado quando há próxima página; o scroll até o fim
  é só um atalho. É também o caminho quando o container não rola (viewport curta, zoom).
- `aria-live="polite"` na contagem ("40 de 128"), `aria-busy` no container.
- **Não** usar `role="feed"` — é especificado pra stream de artigos e conflita com semântica de
  `<table>`.

## F5 e voltar do browser

A URL carrega `q/sort/order` — **não** quantas páginas foram carregadas, de propósito.

- **Voltar (lista → detalhe → voltar):** o cache do TanStack ainda tem as N páginas → restaura
  completo, de graça. (É o `staleTime: 30_000` que evita o refetch de todas elas.)
- **F5 no meio do scroll:** volta pra página 1 (no modo páginas, `page` está na URL e reabre a mesma). Aceito: rolagem contínua é session-scoped, e quem dá F5
  na página 12 quer um registro específico — a busca serve isso melhor que replay de 12 fetches.

Persistir `?pages=12` produziria uma URL que mente assim que o dado muda, 12 requests sequenciais no
load, e um param que ninguém compartilharia.

## Modo páginas numeradas — regras

Pedida pela loja do kailos ("página + total"); hoje é a opção 2 de TODA tela. "Pular pra página N"
só é endereço estável se a página mora na **URL** (F5 e link abrem a mesma) e o backend devolve o
total exato em toda página. Regras:

- `page` em `validateSearch` (via `parsePageSearch`/`pageSearchValue`, inteiro ≥ 1, omitido na 1);
  `usePagedList` calcula `pageCount` de `total`/`pageSize`.
- Qualquer mudança de recorte (busca, filtro, ordenação, aba, **modo**) faz `page: undefined` **no
  mesmo `navigate`** do handler.
- Query key mantém o prefixo `[endpoint, "list"]` (as mutations do `useCrud` invalidam por prefixo).
- Export/auditoria que enumera tudo é **endpoint de export** (CSV/PDF streamado), não tela de lista.

## `useCrud` canônico — invariantes que não podem regredir

Fonte: kailos/promoservice `hooks/useCrud.ts` (idênticos; os demais apps sincronizam com eles).

- `useList(params, queryOptions)`: **`placeholderData: keepPreviousData`**, `staleTime: 0` +
  `refetchOnMount: "always"` (frescor pós-mutation; a invalidação ignora `staleTime`), aceita
  `enabled`. Sem `keepPreviousData` a tabela pisca.
  (Regressão de 2026-10-01 corrigida no nexarena: o `useCrud` dele tinha perdido os dois.)
- Mutations invalidam `[endpoint, "list"]` (prefixo); `useCreate` devolve a entidade criada (o
  quick-create do `EntityPicker` usa o objeto retornado).
- O service é `useMemo` por endpoint — sem isso a `queryFn` captura instância nova a cada render.

## CRUD: onde cada coisa vive (decisão 2026-10-01)

- **Criar/editar = `FormDialog`** aberto da lista (`entity={null}` cria; `entity={obj}` edita) —
  mesmo dialog usado pelo quick-create do `EntityPicker`. Nada de página `/novo` para entidade simples.
- **Detalhe = página com abas** (`TabsList` 3+ vira `Select` no mobile): kailos `vehicle/tabs/*`
  (Ficha, Avaliação, Preços, Portais, Histórico…). Complexidade → **Página → Abas → Dialogs**.
- Clique na linha/card navega ao detalhe (`primary` renderiza `<Link>`); excluir = `ConfirmDialog`.

## `EntityPicker` usa o mesmo motor

O picker consome `useInfiniteList`/`useInfinitePages` (páginas anexadas, `total` exato em toda
página para o "X de Y"). Contrato e adapters em `entity-picker.md`.

## Receita (before/after em `entity`)

```tsx
const SORT_OPTIONS = makeSortOptions({ alphaKey: "name", alphaLabel: "Nome" });

export const Route = createFileRoute("/…/clientes/")({
  validateSearch: (s: Record<string, unknown>): CustomersSearch => ({
    q: typeof s.q === "string" && s.q ? s.q : undefined,
    sort: SORT_OPTIONS.some((o) => o.sort === s.sort) ? (s.sort as string) : undefined,
    order: s.order === "asc" ? "asc" : s.order === "desc" ? "desc" : undefined,
  }),
  component: CustomersPage,
});

function CustomersPage() {
  const { q, sort, order } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const [preferences, updatePreferences] = useListPreferences("customers", DEFAULT_PREFERENCES);
  const list = useCollectionList<Customer>(
    endpoint, { search: q, sort, order }, { mode: preferences.mode, page, pageSize: LIST_PAGE_SIZE }
  );

  const columns = useMemo<DataListColumn<Customer>[]>(() => [
    { id: "name", header: "Nome", role: "primary",
      cell: (c) => <Link to="…" params={{ … }} className="font-medium hover:underline">{c.name}</Link> },
    { id: "company", header: "Empresa", role: "secondary",
      className: "hidden xl:table-cell", cell: (c) => c.company ?? "—" },
    { id: "document", header: "Documento", className: "hidden sm:table-cell", cell: formatDocument },
  ], [orgId]);

  const setSearch = useCallback(
    (next: string | undefined) => navigate({ search: (p) => ({ ...p, q: next }), replace: true }),
    [navigate]
  );

  return (
    <div className="space-y-4">
      <ListToolbar
        search={q} onSearchChange={setSearch} searchPlaceholder="Buscar por nome, documento…"
        sort={sort} order={order} sortOptions={SORT_OPTIONS}
        onSortChange={(s, o) => navigate({ search: (p) => ({ ...p, sort: s, order: o }) })}
        actions={can(P.CREATE) && <Button onClick={openCreate}>Novo cliente</Button>}
        menu={<ListOptionsMenu mode={preferences.mode} onModeChange={changeListMode} … />}
      />
      <DataList
        {...list}
        onPageChange={setPage}
        columns={columns} actions={actions} getRowId={(c) => c.id}
        onRowClick={(c) => navigate({ to: "…", params: { … } })}
        isFiltered={!!q}
        emptyTitle={q ? "Nenhum cliente encontrado." : "Nenhum cliente cadastrado."}
        onClearFilters={() => setSearch(undefined)}
        countLabel={(n) => `${n} cliente${n === 1 ? "" : "s"}`}
      />
      {/* dialogs */}
    </div>
  );
}
```

Some da tela anterior: `PAGE_SIZE`, o param `page`, a aritmética de `lastPage`, o bloco Prev/Next, o
`<Table>` inteiro, as `TableRow` de loading/empty e o `<Input>` de busca inline. ~250 → ~110 linhas.

## Sub-lista longa de um detalhe — dialog próprio, filtros só lá dentro (2026-11-30)

Canônico: kailos, detalhe da campanha (`routes/_authenticated/organizations/$id/campaigns/$campaignId.tsx`
+ `components/whatsapp/campaigns/CampaignSendsDialog.tsx`, `CampaignRecipientsList.tsx`,
`CampaignLiveSummary.tsx`); portado para emporion (`components/campaigns/CampaignSendsDialog.tsx`).

**Por quê:** a página do detalhe empilhava resumos + filtros + a lista de destinatários, com filtro
acima e abaixo; cada filtro ou tick de polling fazia a página longa piscar e pular (Marcelo,
2026-11-30). Página de detalhe mostra RESUMOS; a lista longa e seus filtros moram num dialog.

- **Página = só resumos** (estado vivo, respostas, funil, linha do tempo) + um card "Envios (N)"
  com o total e o botão "Ver envios". Nenhum filtro da lista aparece na página.
- **Dialog dedicado** via `FormDialog` (`size="2xl"`; tela cheia no celular vem da base, ver
  `overlays.md`). `ListToolbar` + `DataList` normais lá dentro. Fora de `@container/main` o toolbar
  fica sempre recolhido, e **dentro de um dialog o botão "Filtros" NÃO abre outro dialog**: desdobra
  os mesmos campos empilhados numa seção logo abaixo do toolbar (ver §Contrato de filtros,
  "Toolbar dentro de dialog"). Nada a fazer no call site.
- **Atalhos da página abrem o dialog já filtrado:** clicar num lote da linha do tempo ou numa
  resposta do resumo chama `openSends({ batch })` / `openSends({ reply })`.
- **Estado na URL do detalhe:** `?envios=true` + os filtros (`status`, `batch`, `reply`).
  - Abrir pela página = **push** (o voltar do celular fecha o dialog).
  - Mudar filtro dentro do dialog = `replace: true`.
  - Fechar pelo X: se FOI a página que empurrou a entrada (`openedByPushRef`), `window.history.back()`;
    em deep link/F5 não há entrada abaixo, então `navigate({ replace: true })` limpando `envios` E
    os filtros. Sem isso o primeiro "voltar" depois de fechar vira no-op. Mesmo padrão do inbox
    (`whatsapp-inbox.md`, conversa na URL).
  - Filtro não existe fora do dialog: fechar sempre limpa os params dele.
- **"Abrir conversa"** por linha: `/chat?contact=<id>`. Só existe com a permissão de leitura do
  inbox (`can(PERMISSIONS.WHATSAPP_READ)`; sem ela a ação nem é declarada) e some na linha sem
  contato.
- **Polling fica na folha** (`CampaignLiveSummary`, só enquanto `running`), para a lista não
  re-renderizar a cada tick.
- **Excluir** mora no ⋮ do cabeçalho vivo, só para status excluível
  (`DELETABLE_CAMPAIGN_STATUSES`), com `ConfirmDialog`; depois navega para a lista. Regra de backend
  (soft delete, o que continua contando) → gate `integrations`, `whatsapp-campaigns.md`.

Use o mesmo desenho sempre que um detalhe tiver uma lista filtrável com dezenas+ de linhas. Lista
curta e sem filtro continua inline (`StaticDataList`).

## Don'ts

- **NUNCA** `useState` pra filtro, busca commitada, sort ou página — é URL (`validateSearch`).
- **NUNCA** `IntersectionObserver`/`rootMargin`/auto-encadeamento no gatilho do modo rolagem.
- **NUNCA** tela de lista sem o ⋮ (`ListOptionsMenu`) nem contagem só no rodapé.
- **NUNCA** `<Table>` sem alternativa em card abaixo do limiar do `DataList`, nem coluna de valor escondida por breakpoint.
- **NUNCA** fixar um modo no código sem deixar o usuário trocar no ⋮ (o código só define o default).
- **NUNCA** `useCrud` sem `keepPreviousData` no `useList`.
- **NUNCA** `fetch-all` com `limit: 500` "porque a tabela é pequena" — ela não vai continuar pequena.
- **NUNCA** colocar botão de criar (ou qualquer ação) abaixo da lista (a `SelectionBar` flutua
  sobre a lista, não é ação abaixo dela).
- **NUNCA** ação em lote fora da `SelectionBar`: nem botão "Ações" no toolbar, nem item de
  seleção no ⋮/`mobileActions`, nem barra entre o toolbar e a lista, nem barra própria.
- **NUNCA** "Selecionar todos" (ou qualquer controle de seleção além do checkbox) antes de marcar 1.
- **NUNCA** filtro do toolbar fora de `ToolbarFilter`/`ToolbarToggleFilter`, nem dialog de filtro
  sobre dialog de filtro (secundários = `advancedFilters`).
- **NUNCA** chips de filtro em `flex-wrap` com largura de conteúdo — é `FilterChips`.
- **NUNCA** abas por etapa + filtro de status juntos — é um `Select` agrupado, com contagem.
- **NUNCA** sort key que não esteja no whitelist do backend, nem coluna nullable como sort key.

## Widgets compartilhados (byte-idênticos na frota, com gate de drift)

Estes arquivos são **o mesmo em todo app** (identidade = tokens, nunca o arquivo): `ui/error-state.tsx`
(+ `.test.tsx`), `ui/confirm-dialog.tsx`, `ui/data-list.tsx`, `ui/data-list-layout.test.tsx`,
`ui/list-toolbar.tsx` (+ test), `ui/toolbar-filters.tsx`, `ui/filter-chips.tsx` (+ test), `ui/heatmap-grid.tsx` (+ test),
`ui/action-row.tsx` (+ test; botões irmãos iguais no celular, ver
`grid-vs-stack.md` §Alinhamento), `ui/entity-picker.tsx` (+ test), `ui/currency-input.tsx` (+ test),
`forms/NumericField.tsx` (+ test), `forms/FieldHint.tsx` (o "(?)" do campo; Popover e não Tooltip, porque o
Tooltip do Radix abre e fecha no mesmo toque no celular — 2026-11-17),
`ui/selection-bar.tsx` + `ui/selection-bar-action-list.tsx` (+ test; seleção em lote), `hooks/useListSelection.ts`, `hooks/useSelectAllMatching.ts`,
`test/__tests__/selection-guard.test.ts` (trava da seleção em lote),
`ui/tabs.tsx` (+ test) + `styles/tabs-shimmer.css` + `test/__tests__/tabs-guard.test.ts` (abas da frota, 2026-12-01; ver `responsive-tabs.md`),
`notifications/NotificationPreferencesBoard.tsx` (mural de Preferências de notificação, 2026-12-02; contrato na skill `app-scaffold` §3; sem teste compartilhado, cada app cobre no seu `notifications-crud.test.tsx`; optimuslar fora, não tem o módulo),
`hooks/useUnsavedChangesGuard.tsx`, `hooks/useRecentlyOpened.ts`, `lib/realtime/{use-resilient-stream,resilient-stream,entity-changed}.ts` (+ 3 testes; ver `realtime-and-push-actions.md`). A lista e as exceções vivem em
`shared-widgets/shared-widgets.json` (central); o canônico de cada um é o arquivo de mesmo nome
nesta pasta `references/` (`useRecentlyOpened.ts` = `use-recently-opened.ts`,
`NotificationPreferencesBoard.tsx` = `notification-preferences-board.tsx`).

- **Gate:** `rules.py` grava em cada app `frontend/src/test/shared-widgets.manifest.json` (sha256 do
  canônico) + `frontend/src/test/__tests__/shared-widgets-drift.test.ts`. Roda no `vitest` normal
  (`check.sh`), sem rede e sem os outros repos; falha dizendo `[app] <arquivo> drifted`. Nunca edite
  esses dois arquivos no app nem "conserte" o manifest à mão.
- **Mudar um widget compartilhado:** (1) edite o canônico em `references/`; (2)
  `python3 rules.py --shared-apply` (copia o canônico para os apps, exceto exceções, e regrava
  manifests); (3) rode vitest/tsc nos apps. Precisa de prop nova para um app? Entra no canônico
  para todos, nunca fork. Widget novo na lista = canônico em `references/` + linha em `files` do JSON.
- **Exceções declaradas** (`exceptions` no JSON, com motivo; não são comparadas): nexarena
  `ui/data-list.tsx` (variante permitida) e agents-template `ui/error-state.tsx` (ícone lucide até o
  template ganhar `react-icons`). O template também pode não ter um arquivo (`optional_in`); se ele
  existir, tem que bater.
