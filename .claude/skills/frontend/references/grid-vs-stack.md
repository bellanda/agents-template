# Grid vs Stack — quando quebrar linha mesmo no desktop

A pergunta NÃO é "mobile ou desktop". É **a natureza do conteúdo**. Decida primeiro se os itens
são _paralelos_ (peers, independentes) ou _sequenciais_ (dependentes, lidos em ordem).

## Peers (independentes) → GRID

Cards de eventos, KPIs, métricas, campos sem relação de ordem entre si. Escalam em colunas
conforme a **largura útil** (não a viewport: com a sidebar aberta o notebook tem ~700–1100px). O
wrapper do shell é `@container/main`; mapa `sm:`→`@xl/main:` · `md:`→`@2xl/main:` · `lg:`→
`@4xl/main:` · `xl:`→`@6xl/main:`. Componente reusável usa `@container` próprio sem nome, sempre numa caixa real: `display: contents`
não carrega `@container` (2026-12-01, skill `tailwind-4-setup` §4).

```tsx
// cards / itens de lista
<div className="grid grid-cols-1 gap-4 @xl/main:grid-cols-2 @4xl/main:grid-cols-3">{items}</div>

// KPIs / escada de preço: auto-fill, nunca corta valor (tabular-nums whitespace-nowrap no número)
<div className="grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-3">{kpis}</div>

// par de campos independentes (cidade / estado)
<div className="grid grid-cols-1 gap-4 @xl/main:grid-cols-2">
  <Field label="Cidade" />
  <Field label="Estado" />
</div>
```

Tudo dentro do cap do layout (1440) — não esparrama em ultrawide.

## Sequencial (dependentes) → 1 COLUNA, mesmo no desktop

Conteúdo lido de cima pra baixo como uma sequência. Colocar lado a lado quebra a lógica visual e
fica feio. **Mantenha 1 coluna em qualquer tela** e **contenha a largura do GRUPO** (no fieldgroup,
nunca na página).

Casos clássicos:

- **Intervalos de data**: início → data do evento → encerramento. São dependentes (um vem depois
  do outro no tempo). 1 por linha, mesmo em xl.
- **Logo → Banner**: ordem + aspect ratios diferentes. Empilhado full-width (ver abaixo).
- **Passos / etapas ordenadas**, **endereço** (logradouro → número → complemento), qualquer
  "preencha nesta ordem".

```tsx
// datas dependentes — 1 coluna contida, NUNCA grid lado a lado
<div className="flex max-w-2xl flex-col gap-4">
  <Field label="Início das inscrições" type="datetime-local" />
  <Field label="Data do evento" type="datetime-local" />
  <Field label="Encerramento" type="datetime-local" />
</div>
```

A largura curta (`max-w-2xl`) vai no **grupo/form**, deixando a página inteira na largura do layout.

## Logo + Banner → empilhado full-width

Anti-padrão real (deixa o banner minúsculo e o logo proporcionalmente gigante):

```tsx
// ERRADO — colunas iguais; banner 16:9 espremido em metade da largura
<div className="grid gap-4 sm:grid-cols-2">
  <AssetSlot aspect="aspect-square" /> {/* logo */}
  <AssetSlot aspect="aspect-video" /> {/* banner espremido */}
</div>
```

Certo — empilhado, cada um full-width, preview no aspect ratio real:

```tsx
<div className="flex max-w-2xl flex-col gap-6">
  <AssetSlot label="Logo" aspect="aspect-square" className="w-40" />{" "}
  {/* logo contido */}
  <AssetSlot label="Banner" aspect="aspect-video" className="w-full" />{" "}
  {/* banner full-width */}
</div>
```

## Alinhamento na linha: rótulo + controle, e botões irmãos (2026-11-30)

Pedido do usuário em 2026-11-30, a partir de prints do Marcelo no celular (kailos, Pendências e
aba Preparação): o rótulo "Ações" ficava colado no topo ao lado do botão "Publicar", "Onde está" ao
lado do select "Na loja", e os botões "Imprimir" / "Adicionar serviço" / "Enviar para aprovação"
saíam com três larguras. Cada tela parecia torta sem nenhum erro "de verdade", e a correção tela a
tela não segura: por isso a regra tem primitiva e medição automática.

### 1. Rótulo + controle na mesma linha ficam no mesmo eixo

Por quê: o controle (botão 36px, select, chip) é mais alto que o texto do rótulo (16px). Sem
alinhamento no eixo cruzado, a grade/flex estica a linha e o rótulo fica no topo.

| Caso | Como |
|---|---|
| Valor de UMA linha (botão, select, badge, texto) | `items-center` no container da linha |
| Valor que quebra em várias linhas (chips, tags) | container `items-start` e o rótulo com a altura de UMA linha do controle: `flex h-9 items-center` (chip `h-9`). Alinha com a 1ª linha e não "desce" quando os chips quebram |
| Card do `DataList` (coluna `role: "meta"`) | já vem pronto (`items-center` no `<dl>`); não reimplemente a linha num `renderCard` |

PROIBIDO `items-start` + `pt-2`/`mt-1` calibrado no olho: quebra quando o tamanho da letra muda
(`data-font-size`) ou o controle troca de `size`.

Linha feita à mão entra na medição marcando os slots (o `DataList` já marca os dele):

```tsx
<div data-slot="label-row" className="flex items-start gap-2">
  <span data-slot="label-row-label" className="flex h-9 w-16 shrink-0 items-center text-xs">
    Onde está
  </span>
  <div data-slot="label-row-value" className="flex min-w-0 flex-1 flex-wrap gap-2">{chips}</div>
</div>
```

### 2. Botões irmãos: `ActionRow`

Por quê: `flex flex-wrap gap-2` com botões de largura de conteúdo dá uma largura por rótulo e uma
quebra que depende do texto; no celular vira uma escada. Dois botões lado a lado só parecem um
grupo quando têm a mesma largura e a mesma altura.

```tsx
<ActionRow
  primary={<Button onClick={send}>Enviar para aprovação</Button>}
>
  <Button variant="outline">Imprimir</Button>
  <Button variant="outline">Adicionar serviço</Button>
</ActionRow>
```

- **Estreito** (container < 36rem): secundárias em 2 colunas iguais, no máximo 2 por linha; a
  ímpar que sobra no fim e a `primary` ocupam a linha inteira; a `primary` vem por último. Mesma
  altura na linha; rótulo comprido quebra dentro do botão.
- **Largo** (`@xl` do container ancestral: `@container/main` da casca, o `DialogContent`, o card
  `@container`): largura de conteúdo, à direita, `primary` por último, todos `h-9`.
- Cada filho é o PRÓPRIO botão (`<Button>` ou trigger `asChild`). Wrapper (`<span title>`, `<div>`)
  quebra a regra de largura e o `qa:visual` reprova. Ação condicional: `{cond && <Button/>}`.
- **Mais de 3 ações** no celular: as secundárias vão para um menu ⋮ (`DropdownMenu`), não para uma
  3ª linha de botões.
- Fora de qualquer `@container` (página pública sem casca) a linha fica sempre na forma estreita:
  ponha `@container` no bloco.

NÃO é `ActionRow`: toolbar de lista (`ListToolbar` + `mobileActions`), rodapé de `FormDialog`/
`ConfirmDialog` (o footer já empilha), chips de filtro (são `FilterChips`, §5), ação única na linha do título de uma seção, e `ui/button-group.tsx` (grupo
segmentado do shadcn, outra coisa).

### 3. O que o `qa:visual` mede (celular, 390px)

| Achado | Gravidade | Regra |
|---|---|---|
| `label-control-misaligned` | falha | centro do TEXTO do rótulo (linha medida com `Range.getClientRects()`, não a caixa: com `align-items: stretch` a caixa fica centrada e a letra no topo) a mais de 3px do centro do controle (1ª linha do valor) |
| `action-row-uneven` | falha | botões da mesma linha de um `ActionRow` com largura ou altura diferente (±1px) |
| `uneven-wrapped-buttons` | aviso | container `flex-wrap` com 2+ botões de texto que quebraram em 2+ linhas e diferem mais de 8px: é a lista de telas a migrar para `ActionRow` |
| `uneven-sibling-buttons` | aviso | qualquer linha flex/grid com 2+ botões de texto (mesmo dentro de wrapper de filho único) com largura diferindo mais de 8px NUMA linha só, mais de 2 por linha, alturas diferentes, ou faixa sem quebra mais larga que o container |

Os dois avisos ignoram: `ActionRow`, rodapé de dialog, header da casca, toolbar
(`role=toolbar`/`data-slot=toolbar|list-toolbar`), abas, menus, `nav`, `button-group`, chips/toggles
(`aria-pressed`/`aria-checked`), gatilho de select/menu (`role=combobox`, `aria-haspopup`), botão só
de ícone (< 48px) e toda subárvore `data-qa-ignore` (galeria de amostras, ex. `AppStyleSamples`;
não use para calar uma tela de verdade).

### 4. Título do card + ação (`CardHeader` + `CardAction`)

Auditoria da frota de 2026-11-30: o `CardAction` do shadcn é `row-span-2 self-start`. Num header só
com título de 1 linha, o título ficava 9–11px acima do centro do botão (akmeo, detalhe do agente, e
dezenas de cards). Corrigido na primitiva `ui/card.tsx` dos 6 apps, só CSS:

- **Sem `CardDescription`:** o header vira UMA linha `items-center` e a ação `row-span-1
  self-center` → título de 1 linha no eixo vertical do botão.
- **Com `CardDescription`:** nada muda; a ação segue `row-span-2 self-start`, alinhada à linha do
  título.

NÃO corrija no call site (`items-center` no header, `mt-*` no título, `self-center` na ação): a
regra mora na primitiva. Subtítulo que não é `CardDescription` (um `<p>` solto) conta como "sem
descrição": use `CardDescription`. Detalhe do seletor em `shadcn-v4-primitives.md`.

### 5. Chips de filtro: grade de largura igual ou um `Select` (2026-11-30)

Relato do usuário em 2026-11-30 (kailos Bolsão, celular de 390px): ~10 chips de motivo com contagem,
cada um da largura do próprio texto, num `flex flex-wrap`, viravam um bloco de 5 linhas com a borda
direita em escada antes do 1º cliente. É o mesmo defeito dos botões irmãos (§2), com mais itens.

Chip que FILTRA (escolha única, com ou sem contagem) é `FilterChips` (`ui/filter-chips.tsx`):

- cabe em até 2 linhas → grade `repeat(auto-fill,minmax(11rem,1fr))`, todos da mesma largura e
  altura (`h-9`), contagem `tabular-nums` alinhada à direita;
- não cabe (container estreito, ou mais de 12 opções) → UM `Select` de largura total.

A troca é pela largura do próprio componente (`@container/chips`) e pelo nº de opções; detalhe e
limiares em `list-screen.md` §`FilterChips`. PROIBIDO: `flex flex-wrap` de chips-botão com largura
de conteúdo, `overflow-x-auto` na tira, 3ª linha de chips. Largura de conteúdo continua certa para
o que NÃO é controle: badge de status, tag, etiqueta dentro de um card.

## Grade densa (mapa de calor, matriz dia × hora) → grade fluida (2026-11-30)

Mesmo relato de 2026-11-30: o mapa "leads por dia × hora" tinha células `h-6 w-6` × 24 colunas
(~750px) dentro de um card de ~530px, embrulhado em `flex w-full justify-center overflow-x-auto`.
Conteúdo centrado que estoura transborda para os DOIS lados, e a rolagem só alcança o direito:
Dom/Seg ficavam cortados e inalcançáveis. Nenhum erro de tipo, de dado ou de cor.

Matriz linhas × colunas é `HeatmapGrid` (`ui/heatmap-grid.tsx`):

```tsx
<HeatmapGrid
  label="Leads por dia × hora"
  values={matrix}                       // values[linha][coluna]
  rowLabels={DAYS} columnLabels={HOURS} // "Dom".."Sáb" × "00h".."23h"
  formatValue={(n) => `${n} lead(s)`}
  tone="chart-2"                        // token: primary | chart-1..5
/>
```

- Grade `auto` (rótulo da linha) + N × `minmax(0,1fr)`, célula `aspect-square`: a matriz INTEIRA
  cabe em qualquer largura (390px: células de ~10px, os 7 dias à vista).
- Rótulo de coluna a cada 3 quando estreito, todos a partir de `@4xl` do próprio componente. O
  `span` do rótulo sempre ocupa a célula; esconder o `span` desloca a grade inteira.
- Intensidade = token misturado com transparente (`color-mix`), nunca `rgba()` no call site.
- Valor da célula: linha de leitura abaixo da grade (pico por padrão, célula apontada/tocada) +
  `title`/`aria-label` em cada célula. Tooltip do Radix por célula não abre no toque e monta 168
  instâncias por gráfico.

PROIBIDO em qualquer grade/gráfico: célula em px fixo · `overflow-x-auto` como "responsivo" ·
`justify-center`/`mx-auto` num filho que pode ser mais largo que o pai.

Auditoria rápida: `rg -n 'flex flex-wrap[^"]*"' src -A6 | rg '<Button'` e `rg -n 'items-start[^"]*"' src -A3 | rg 'pt-[12]'`.

## Regra de bolso

> Consigo trocar a ordem dos itens sem perder sentido? → **peers → grid**.
> A ordem importa / um depende do outro? → **sequencial → 1 coluna contida**.
