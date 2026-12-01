# Seção nova grande: benchmark antes + QA visual em 3 larguras depois

Decisão do usuário (2026-11-05, durante o CRM 2030 do kailos): "sempre que faço novas seções
grandes, sempre tenho que ficar corrigindo bugs visuais". Daqui em diante, **quem constrói é quem
testa visualmente**: o agente abre a tela no navegador em celular, tablet e PC, olha os screenshots,
roda as checagens automáticas e corrige até ficar limpo, ANTES de entregar. Custa mais tempo; vale.

## Quando se aplica

| Situação | O que fazer |
|---|---|
| Rota/tela nova, redesign de tela, fluxo multi-tela, dialog grande novo (form com 2+ seções, hub, quadro/kanban, painel lateral) | **Benchmark + QA visual completos** (esta reference) |
| Ajuste de 1 componente, texto, cor, bug pontual | Só o item 10 do gate (mobile-first em 375px) |
| Auditoria de consistência de um app inteiro | `audit-checklist.md` (Modo 2) + o harness desta reference para as telas varridas |

## Política de execução (decisão do usuário 2026-11-30)

- **Rodada completa** (`bun run qa:visual` sem filtro, todas as rotas): uma vez na varredura da
  frota de 2026-11-30 e de novo em toda **onda da stack**.
- **No dia a dia é pontual**: só as telas novas ou redesenhadas
  (`bun run qa:visual -- --grep <rota>`), sempre comparando com a baseline de avisos das rotas que
  rodaram (seção "Catraca de avisos").
- Mexeu em `checks*.ts` ou `warnings-baseline.ts`: `bun run qa:visual:selftest` (sem dev server,
  ~10 s).

## 1. Antes de construir: benchmark (~10 min)

1. **Padrão da tela.** Lista/CRUD · detalhe com abas · dashboard de KPI · quadro/kanban ·
   chat/inbox · wizard · hub de configurações · impressão.
2. **Abra o melhor exemplo da frota** do mesmo padrão:
   - o código canônico da tabela "Telas canônicas" do `SKILL.md`;
   - a **galeria** `/mnt/c/Users/gusta/OneDrive/Config Files/agents/gallery/<padrão>/` (PNG em 390 e
     1440 das melhores telas da frota; ver `gallery/README.md`).

   Padrão fora da galeria → capture a tela mais próxima com o harness do app (mock), em 390 e 1440,
   e olhe antes de desenhar.
3. **Contrato visual** (5 linhas, no plano ou no brief do subagente):
   - casca (`SidebarLayout` ou `SidebarChatLayout`);
   - overlay (Dialog, FormDialog, nenhum);
   - modo de lista;
   - o que colapsa no celular (tabela→card, abas→Select, colunas→1);
   - onde fica a ação principal.

## 2. Depois de construir: QA visual (obrigatório antes de entregar)

Harness por app em `frontend/e2e/visual/` (canônico: kailos). Os arquivos portáveis moram em
`references/visual-qa-harness/` e são byte-idênticos nos 6 apps (shared-widgets):
- `checks.ts` + `checks-containers.ts` + `checks-details.ts` (checagens), `visual-qa.spec.ts`
  (screenshots) + `overlay-states.ts` (rolagem do dialog, estados abertos sozinhos, PNG do achado
  fora da captura), `build-report.ts`, `run.ts` (`bun run qa:visual`),
  `warnings-baseline.ts` (catraca), `checks.selftest.ts` + `selftest.config.ts` (autoteste),
  `README.md` (uso, definições exatas, gotchas, como portar);
- `playwright-projects.ts`: os 4 projetos, IMPORTADOS pelo `playwright.config.ts` do app
  (`...VISUAL_PROJECTS`; `VISUAL_GLOB` como `testIgnore` nos projetos funcionais).

Só 3 arquivos são do app:
- `routes.ts`: exporta `ROUTES: VisualRoute[]` (id, path, `data`, `setup` que abre dialog/aba,
  `waitFor`), o tipo `VisualRoute` e `ORG_ID`. **Toda tela com seleção em lote registra também a
  rota `<tela>-selected`** (mesmo `path`; o `setup` marca o 1º item), porque a `SelectionBar` só
  existe com algo marcado:
  ```ts
  { id: "vehicles-selected", path: `/organizations/${ORG_ID}/vehicles`,
    setup: async (page) => {
      await page.getByRole("checkbox", { name: /^Selecionar (?!a página)/ }).first().check();
      await page.locator("[data-selection-bar]").waitFor();
    } },
  ```
  Olhe a barra em `<viewport>.png` (página de uma tela) ou `<viewport>-first-screen.png` (página
  longa): no 390 ela fica acima da barra de atalhos, no 1440 é a pílula centrada na coluna de
  conteúdo. A mesma rota `-selected` cobre o "Mais (N)" se o `setup` clicar nele;
- `fixtures.ts`: exporta `installVisualMocks(page, mode, route)` + `DataMode` (mock de pior caso
  em snake_case, montado sobre o `installApi` de `e2e/fixtures/session.ts`). Opção de rota do app
  (`anonymous`, `style`) é lida ali, nunca no spec;
- `warnings-baseline.json`: os avisos aceitos, cada um com motivo.

O spec só lê `APP.loginPath`/`APP.appShellControl` do `session.ts`, que todo app da frota já tem.

1. **Registre a tela nova** em `routes.ts`, com dados de **pior caso** (fixture suave escondeu os
   bugs de 2026-11-30):
   - 10 ou mais opções em todo grupo de chips/filtros, contagens de 4 dígitos ("1.234");
   - nomes de ~75 caracteres, valor `R$ 1.234.567,89`;
   - lista vazia e lista com centenas de itens;
   - os estados que importam (dialog aberto, aba, vazio, erro). O dialog de filtros NÃO precisa de
     rota: o harness abre sozinho.

   A tela entra no registro para sempre, como regressão.
2. **Rode** `E2E_PORT=<porta livre> bun run qa:visual`:
   - os projetos são `visual-mobile` (iPhone 390×844, app instalado), `visual-mobile-xl` (o mesmo
     celular com a maior letra, `data-font-size="muito-grande"`; roda em todas as rotas, custa
     +1/3 do tempo de uma rodada que é rara), `visual-tablet` (820×1180) e `visual-desktop`
     (1440×900, sidebar aberta);
   - **estados abertos sozinhos**, em toda rota que tem o gatilho: no celular o dialog de filtros
     da `ListToolbar` com a seção "Mais filtros" expandida (`<viewport>-filters.png`); no
     tablet/PC o popover "Mais filtros" (`<viewport>-more-filters.png`). Antes, 2 das 75 telas de
     lista da frota fotografavam o dialog de filtros;
   - a saída fica em `frontend/test-results/visual/<rota>/<viewport>.png` e `report.json`/`report.md`;
   - o comando sai com erro se houver falha dura OU aviso fora da baseline.
3. **Checagens automáticas** (falha dura):
   - scroll horizontal no documento ou no `main`;
   - elemento visível além da largura do viewport;
   - rodapé ou botão principal do dialog fora da tela;
   - erro no console ou exceção na página;
   - no celular, rótulo + controle da mesma linha fora do mesmo eixo (`label-control-misaligned`,
     centro a mais de 3px) e botões da mesma linha de um `ActionRow` com largura ou altura diferente
     (`action-row-uneven`). Regra do gate, item 10b (2026-11-30);
   - `ragged-control-wrap` (celular): 3 ou mais controles irmãos, **chips e toggles incluídos**
     (`aria-pressed`, `aria-checked`, radio), que quebram linha com a borda direita das linhas a
     mais de 8px uma da outra, ou em 3+ linhas. Não conta: grade de colunas iguais, `ActionRow`,
     abas, toolbar, menu, rodapé de dialog, faixa com `data-scroll-x`. Conserto: `grid
     grid-cols-2`, `Select` quando são muitas opções, ou UMA faixa rolável com `data-scroll-x`;
   - `inner-overflow-clipped`: conteúdo que começa mais de 2px ANTES do início do seu container de
     rolagem/corte, onde a rolagem não alcança. Caso clássico: `flex justify-center
     overflow-x-auto` em volta de conteúdo de largura fixa (heatmap sem Dom/Seg). Conserto:
     `justify-start`, `safe center`, `mx-auto w-fit` ou grade fluida;
   - `nested-dialog`: 2+ dialogs modais abertos e o de cima não é confirmação
     (`ConfirmDialog`/`role=alertdialog`). Escape só para hub → ação efêmera: `data-nested-ok` no
     dialog PAI;
   - `filter-dialog-uneven` (celular): em toda superfície empilhada de filtros
     (`data-toolbar-surface="stacked"`: dialog de filtros, popover "Mais filtros" e a seção que a
     toolbar DENTRO de um dialog abre no lugar), toda linha de campos ocupa a largura (tolerância
     4px; dois campos lado a lado valem juntos), rótulo e campo começam na mesma coluna (3px) e
     **todo campo tem rótulo visível** (`ToolbarFilter`; `aria-label`, placeholder ou título
     `sr-only` não contam). Linha horizontal de `Field` (`data-orientation="horizontal"`) e chips
     ficam fora da regra de largura.
   - `toolbar-row-wrapped` (tablet/PC): `ListToolbar` no layout inline (linha, sem o botão
     "Filtros" do celular) com busca, filtros, ordenação e ações em 2+ linhas. Conserto: filtro
     secundário vai para `advancedFilters` ("Mais filtros"), ação secundária para o ⋮. Nunca
     duplicar o controle (inline + "Mais filtros") trocando por container query: `list-screen.md`
     §Contrato de filtros, incidente 2026-12-01. O layout recolhido não é medido;
   - Toolbar dentro de dialog: o harness abre os filtros dela também. Se abrir um 2º dialog,
     dispara `nested-dialog`; se expandir no lugar, mede a seção.

   Avisos: alvo de toque menor que 36×36 no celular (`small-touch-target`; não conta input
   `sr-only`, link inline em texto corrido/célula de tabela, nem controle cuja área de toque é
   estendida por `::before`/`::after` com inset negativo, inclusive em controle desabilitado); sobreposição na linha do header/toolbar;
   botões de largura de conteúdo que quebraram linha num `flex-wrap` (`uneven-wrapped-buttons`) e
   botões irmãos desiguais em UMA linha, mais de 2 por linha, alturas diferentes ou faixa que
   estoura o container (`uneven-sibling-buttons`): troque por `ActionRow`; e
   `unexpected-horizontal-scroll`: container com rolagem horizontal que não é tabela, `pre`/`code`
   nem faixa declarada. Faixa de propósito (kanban, tira de chips, linha do tempo) declara:
   `data-scroll-x="<motivo>"`. Avisos de acabamento (`checks-details.ts`):
   `dialog-close-misaligned` (X do dialog a mais de 8px da linha do título E da primeira linha
   do `DialogHeader`, que pode ser uma linha de badge acima do título; dialog sem header cujo
   título não é o primeiro conteúdo, como um card centrado, não é medido; conserto em
   `ui/dialog.tsx`), `contents-container` (elemento `display: contents` que continua container
   de query, como `<CardHeader className="contents">`: sem caixa, as queries `@…:` dos
   descendentes nunca casam; conserto: wrapper `@container` próprio ou
   `[container-type:normal]`), `word-broken-mid` (palavra de 4 a 24 letras partida entre duas linhas;
   conserto: `min-w-0` + `truncate` ou largura mínima da coluna) e `filter-font-mixed` (campos da
   mesma superfície de filtros com tamanhos de fonte diferentes; conserto nas primitivas).

   Fora de toda medição: o que está `aria-hidden` (a página atrás de um modal) e o que está
   escondido por estilo computado (`sr-only`, `max-md:sr-only`). `small-touch-target` não conta
   o PRIMEIRO link de um card clicável (`cursor: pointer`, DataList com `onRowClick`);
   `overlapping-siblings` ignora irmão `sticky`/`fixed`; `uneven-sibling-buttons` compara largura
   e altura DENTRO da linha visual (pilha de 1 coluna e botão de linha inteira sob um par não
   contam), só entre vizinhos (voltar e ação em pontas opostas, a mais de 48px, não são grupo) e
   pula faixa `data-scroll-x`; `text-clipped-no-ellipsis` também acusa wrapper `truncate` cujo
   filho é caixa (flex/inline-flex/block): as reticências só valem para texto inline do wrapper;
   `inner-overflow-clipped` não mede o que está dentro de um `position: fixed`.
   `selection-bar-overlap` (HARD, toda largura; padrão de 2026-12-01): a barra de seleção em
   lote (`[data-selection-bar]`) cruza a barra de atalhos (`[data-mobile-bottom-nav]`), cruza a
   coluna da sidebar (`[data-sidebar="sidebar"]`, fora o sheet do celular) ou sai da tela;
   conserto: usar `ui/selection-bar.tsx` (portal no `<SelectionBarHost />` da casca), nunca
   barra `fixed` própria. Só mede em rota `<tela>-selected`. Falso positivo
   se conserta no harness central com caso no autoteste, nunca com entrada na baseline.
   `selection-bar-covers-list` (HARD, toda largura): rolando até o fim, o conteúdo do `<main>`
   ainda termina embaixo da barra. O `<main>` soma `--selection-bar-h` no padding de baixo, e a
   `ui/selection-bar.tsx` mede a própria altura real nessa variável (`ResizeObserver`).

   Os 4 projetos rodam com `prefers-reduced-motion: reduce` (trilho que gira sozinho fica
   parado). Rota com `setup` tem o triplo do timeout. Página mais alta que uma tela com barra
   fixa embaixo (barra de atalhos, `SelectionBar`): a PNG de página inteira sai SEM a barra e a
   primeira tela, com ela, sai em `<viewport>-first-screen.png`. Página mais alta que as 2 telas da PNG principal: o resto sai
   em `<viewport>-part-2.png` até `-part-6.png` (fatias da mesma altura, sem a barra) e o
   `report.md` lista em "Long pages". **Olhe também as partes**: as seções de baixo de um
   dashboard só aparecem nelas.

   Achado abaixo da área capturada (página com mais de 2 telas) ganha PNG próprio,
   `<viewport>-finding-N.png`, citado no `report.md`. Rodada completa (sem `--grep`) limpa
   `test-results/visual/` antes; rodada filtrada preserva.

   O rótulo é medido pela LINHA DE TEXTO (`Range.getClientRects()`), não pela caixa. Gatilho de
   select/menu (`role=combobox`, `aria-haspopup`) não é "botão" nessas checagens. Chip/toggle
   conta desde 2026-11-30 (altura igual e faixa que não estoura; a quebra de linha é do
   `ragged-control-wrap`). Subárvore com
   `data-qa-ignore` (galeria de amostras como `AppStyleSamples`) fica fora das checagens de toque,
   alinhamento e botões; overflow continua valendo. O ponteiro `coarse` é reaplicado antes de CADA
   captura, para o PNG mostrar os controles no tamanho que foi medido (auditoria 2026-11-30).
4. **Olhe cada PNG** com a ferramenta Read. O automático não pega tudo. Procure:
   - texto ou valor cortado;
   - toolbar ou abas em 2 linhas;
   - card espremido;
   - rótulo fora do eixo do botão/select ao lado (o automático só mede as linhas com slot: card do
     `DataList` e `data-slot="label-row"`);
   - botões irmãos com larguras ou alturas diferentes, mais de 2 por linha no celular, ou um
     `flex-wrap` de botões em escada (`ActionRow`; o que sobra vai para o ⋮). O aviso
     `uneven-sibling-buttons` lista os candidatos, mas botões que NÃO são filhos diretos da mesma
     linha (cada um num card/coluna) só o olho pega;
   - título de card fora do eixo do botão de ação (a primitiva `CardAction` centra quando não há
     `CardDescription`; desalinhou = call site brigando com ela);
   - grid desalinhado ou buraco vazio;
   - espaçamento inconsistente com a tela de referência;
   - hierarquia confusa, botão principal escondido;
   - dialog alto demais;
   - X do dialog fora da linha do título quando o título não usa `data-slot="dialog-title"` nem
     heading (o aviso só mede esses);
   - palavra partida no meio em código, placa, e-mail ou palavra com mais de 24 letras (o aviso
     `word-broken-mid` só mede palavra simples), e quebra feia ENTRE palavras (título órfão);
   - tamanhos de fonte diferentes entre controles FORA de uma superfície de filtros (form comum,
     card): o aviso `filter-font-mixed` só mede os filtros;
   - teclado ou safe-area (quando der para simular).
5. **Corrija e rode de novo** até as checagens ficarem limpas e a passada visual não achar nada.
   Corrija pelas regras do gate: container query, `min-w-0`, FormDialog, DataList etc. Nunca
   `useIsMobile`.
6. **Relate** os caminhos dos screenshots finais e a lista do que foi corrigido, em uma linha por
   item.
7. **Galeria.** A tela virou o melhor exemplo do padrão? Copie o 390 e o 1440 para
   `gallery/<padrão>/<app>-<tela>-<largura>.png` e atualize `gallery/README.md`.

## Catraca de avisos (`warnings-baseline.json`)

Aviso triado à mão a cada rodada some no meio dos antigos (21 dispensados numa varredura). Agora o
que é aceito fica escrito, com motivo, em `frontend/e2e/visual/warnings-baseline.json`:

```json
{ "leads|mobile|small-touch-target": { "count": 2, "reason": "checkbox dentro de card clicável" } }
```

- Chave `<rota>|<estado>|<tipo>`; estado = viewport ou estado aberto (`mobile-filters`). O seletor
  fica fora da chave (instável); `count` guarda quantas vezes o tipo dispara ali. `*` no lugar da
  rota aceita aviso da casca em todas as telas.
- O `run.ts` compara **só as rotas que rodaram** e falha quando: surge aviso novo ou acima do
  `count`; uma linha da baseline não aparece mais ou caiu (baixe a baseline, ela só encolhe); uma
  linha está sem motivo de verdade; uma linha tem `count` no teto por tipo
  (`MAX_FINDINGS_PER_KIND`, 12). O harness para de coletar no teto, então "12 aceitos" escondia
  qualquer quantidade atrás de um motivo: essa linha falha com qualquer motivo e depois de
  `UPDATE_VISUAL_BASELINE`; conserte a causa até cair abaixo (revisão independente 2026-12-01).
- `UPDATE_VISUAL_BASELINE=1 bun run qa:visual [-- --grep <rota>]` reescreve as rotas que rodaram,
  preserva os motivos e põe `"TODO: motivo"` nas linhas novas, que continuam falhando até alguém
  escrever o motivo. Falha dura nunca entra na baseline.

## Autoteste do harness

`bun run qa:visual:selftest` roda `checks.selftest.ts` sem dev server: cada checagem nova contra
um HTML mínimo que TEM de disparar (chips em escada, heatmap centrado cortado, dialog sobre
dialog, dialog de filtros com campos em fluxo) e contra o layout certo, que NÃO pode disparar
(grade de colunas iguais, heatmap fluido, confirmação sobre dialog, campos empilhados de largura
total), mais as regras da catraca, os estados abertos sozinhos (toolbar dentro de dialog), o PNG
do achado fora da captura, a limpeza da pasta e um caso por falso positivo já relatado
(auditoria da frota de 2026-11-30).

## Subagentes e paralelo

- O orquestrador põe o passo 2 no brief de **todo** subagente que constrói tela. O Sonnet lê PNG
  normalmente.
- Na revisão final, o orquestrador abre pelo menos o 390 e o 1440 de cada tela nova.
- Cada agente usa sua `E2E_PORT` (dev servers em paralelo não podem colidir). O `check.sh` continua
  serial e sem agente vivo.

## Modo LIVE (opcional)

`E2E_LIVE=1 E2E_LIVE_URL=… E2E_LIVE_EMAIL=… E2E_LIVE_PASSWORD=… E2E_LIVE_ORG_ID=…` roda o mesmo
registro contra um stack **local**, sem mocks e sem dev server, para ver dado real (é onde aparecem
os 10 chips com contagem de 4 dígitos que o mock suave não tinha). **Nunca contra prod.**
Credenciais só por env, nunca no repo. A baseline vale para o modo mock: rodada LIVE acusa aviso
novo com dado real; leia, não regrave a baseline a partir dela.

## Gotchas

- **Mock paginado que nunca acaba.** Fixture de lista que devolve os MESMOS ids com
  `has_more: true` em toda página faz a rolagem contínua acumular duplicatas e o React encher o
  relatório de `console-error` (chave duplicada; emporion 2026-11-30). Respeite `offset`/cursor
  e termine com `has_more: false`.
- Espere a rede assentar e os skeletons sumirem antes do screenshot (`waitForLoadState` + um
  seletor do conteúdo real). Screenshot de skeleton não testa nada.
- UI que depende de hora (SLA, contagem regressiva, "há 5 min") → `page.clock` fixo, senão o
  screenshot muda a cada execução.
- WebKit é obrigatório no celular: é o motor do iOS, o mais restritivo (zoom em input <16px,
  `100vh`, safe-area).
- O screenshot full-page esconde o problema de "rodapé fora da tela". Por isso a checagem do dialog
  mede o retângulo do viewport, não a página.
- **Locale do navegador.** `locale: "pt-BR"` só muda `Intl`/`navigator`. Input nativo de data/hora
  segue o locale do PROCESSO: no Chromium headless do Linux é a env `LANG`. Sem
  `LANG=pt_BR.UTF-8` o print mostra "08:00 AM" e "mm/dd/yyyy", que o usuário nunca vê
  (`VISUAL_LOCALE`, verificado em 2026-11-05).
- **Dialog aberto = print só do viewport.** Full-page com dialog mostra a lista vazando por baixo do
  overlay. A rolagem interna do dialog sai como `<viewport>-scroll-N.png`. O mesmo vale sem dialog
  quando o DOCUMENTO não rola e a página rola num container interno (casca do optimuslar,
  `flex-1 overflow-y-auto`): o full-page parava na dobra. App cujo documento rola não ganha shot
  extra (2026-11-05).
- **O mock espelha a API de verdade.** Telefone canônico (`5511987654321`, sem `+`), datas ISO com
  `Z`, snake_case. Mock "bonito" esconde bug: o valor cru no cabeçalho da conversa só apareceu
  quando o mock passou a mandar o canônico (kailos 2026-11-05). Leia o PNG procurando valor cru.
- **WebKit no WSL** deixa o XHR escapar do `page.route` (o mock não pega). O `visual-mobile` usa a
  emulação do Chromium por padrão; `VISUAL_WEBKIT=1` liga o WebKit real numa máquina que suporta.
- **Checkbox de 17px dentro de card clicável** (`CardCheckbox`) gera aviso de alvo de toque. É falso
  positivo: o alvo é o card inteiro.
- **Balão de onboarding intercepta clique.** Tela com `OnboardingBalloon` deve dispensá-lo ("Entendi") no
  `setup` da rota antes de interagir (cobre header/burger/menu do usuário e o clique estoura timeout).
  Ver `onboarding-balloon.md` (`dismissListBalloon` no kailos).
- **`getByRole('dialog')` é ambíguo com balão aberto**: o popover também é `role=dialog`. No strict
  mode o locator quebra; com `.first()` o desktop fotografou o balão como "superfície". Localize pelo
  slot (`[data-slot=form-dialog]`, `[data-slot=dialog-content]`).
- **Mock com shape errado derruba a tela no print.** Endpoint de coleção devolve `PagedResponse`
  (`{items,total,skip,limit,has_more}`), nunca `[]` cru: um `/members` mockado como lista solta deu
  "Cannot read properties of undefined (reading 'length')" e o print saiu com a tela de erro (kailos
  2026-11-05).
