---
name: frontend
description: PORTÃO obrigatório antes de QUALQUER construção/edição de UI (React 19 + TanStack + Tailwind 4 + shadcn) — layout, página, componente, overlay/dialog, form, tabela/lista/CRUD, abas, barra de filtros, upload de mídia, impressão/PDF, estados vazio/erro/offline, máscaras, casca de app, PWA, telas canônicas (Equipes, inbox WhatsApp, config de agente de IA), estilos/temas do app (seletor de estilo, modo escuro, base escura GitHub). Checklist ordenado de invariantes — layout dita a largura (1440 centrado, página sem max-w), Dialog-first sem Sheet lateral, grid p/ peers e 1 coluna p/ sequencial, onde mora o state, React 19, performance, Tailwind/shadcn semânticos, EntityPicker p/ FK, FormDialog (teclado do celular cobrindo campo ou botão salvar, dialog que sai da tela no mobile), ListToolbar+DataList (tabela vira card, modo por tela: rolagem contínua default + páginas numeradas no ⋮, totais no topo, busca/filtros/ordenação na URL em UMA linha), 3+ abas viram Select no celular, responsivo por CSS (nunca useIsMobile), mobile-first bloqueante — e roteia pros skills profundos. MODO AUDITORIA: varrer/consertar a consistência de UI de um projeto (larguras divergentes, chat bugado, Sheet lateral, logo gigante, quebra no mobile, filtro torto ou em 2ª linha, tabela ilegível no celular, lista sem filtro/ordenação). QA VISUAL de seção nova grande: benchmark nas melhores telas da frota + screenshots em celular/tablet/PC (`bun run qa:visual`) olhados e corrigidos antes de entregar.
---

# Frontend — O Portão

Ponto de entrada único de frontend (é o que o gate MUST do `frontend.md` exige). **NUNCA construa
UI sem passar por aqui.** Dois modos:

- **Modo 1 — Checklist de build:** antes de escrever/editar UI, passe por cada item EM ORDEM e marque.
  Cada item carrega a regra; o `deep:` aponta o detalhe completo só quando você precisar do "como".
- **Modo 2 — Auditoria & Fix:** runbook para varrer e consertar a divergência de um projeto numa
  sessão limpa.

Os build-invariants vivem aqui (em `references/`). Os skills profundos com gatilho próprio ficam
standalone e são linkados no roteamento (fim do arquivo).

---

## Modo 1 — Checklist de build (em ordem; marque cada quesito)

- [ ] **1. Layout & largura.** O layout dita a largura — a página **NUNCA** seta `max-w` próprio.
  Layouts nomeados donos do macro UI/UX: `AuthLayout` (card central) · `SidebarLayout` (conteúdo
  **`max-w-[1440px]` centrado** + gutter fluido `px-[clamp(1rem,2vw,2rem)] py-4 md:py-6`, o MESMO
  gutter no header) · `SidebarChatLayout`
  (full-bleed, sidebar/header intactos, header também full-bleed). Complexidade → **Página → Abas →
  Dialogs**, nunca largura/layout novo por página. A escolha de qual rota usa qual layout fica em UM
  lugar (constante no `_authenticated.tsx`). **Largura útil, não viewport:** o wrapper de conteúdo do
  shell é `@container/main`; layout dentro da página responde a ele (`sm:`→`@xl/main:`, `md:`→
  `@2xl/main:`, `lg:`→`@4xl/main:`, `xl:`→`@6xl/main:`), porque com a sidebar aberta o notebook tem só
  ~700–1100px úteis. Viewport só p/ shell/overlays/trocas mobile canônicas. `@container` só em caixa
  real: `display: contents` não carrega container e os `@…:` de baixo caem no `/main` (2026-12-01,
  skill `tailwind-4-setup` §4). **Header:** título
  `min-w-0`, `h1 truncate`, subtítulo `truncate max-sm:hidden`. **Texto secundário** (descrição de
  card/seção, ajuda) nunca vira altura no celular: `max-sm:hidden` ou 1 linha `truncate`.
  *deep: `references/layouts.tsx`.*
- [ ] **2. Overlays.** Dialog-first para tudo (form, detalhe, confirm, picker). **ZERO Sheet lateral
  no app.** Mobile nav/filtro → Dialog ou Drawer (vaul). Tamanho por necessidade; a **geometria** é
  da base do `DialogContent` (`max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] overflow-y-auto` — capa
  a altura e contém os DOIS eixos; sem isso o dialog alto sai pela borda de cima, fora do alcance de
  qualquer scroll, e o conteúdo largo faz a página inteira panar) **+ a trava
  `max-md:max-h-[calc(100svh-3rem)] max-md:max-w-[calc(100%-2rem)]`**, que impede o call site de vazar
  medida de desktop (`max-w-4xl`) pro celular — no iOS `vh` é a viewport GRANDE. **PROIBIDO
  `vh`/`vw`/`h-[Nvh]`/`max-h-[Nvh]`/`w-[Nvw]` no call site** (altura grande = `h-[calc(100dvh-2rem)]`).
  Campo nativo dentro do overlay vai a **`text-base` no celular** (< 16px = auto-zoom do iOS, que pana
  a visual viewport e leva o dialog pra fora da tela). Overlay bookmarkável (hub de settings, inspector) →
  **deep-link via search param**; 2+ itens de config na sidebar → consolidar no hub (`?settings=<seção>`, padrão em todos os apps menos optimuslar). Confirmação
  destrutiva → **`ConfirmDialog`** central (NUNCA tira inline/accordion/button-swap/`window.confirm`).
  **Aninhamento:** dialog sobre dialog só hub→ação, nunca 3º nível (2026-11-30). Casos de 2026-12-01:
  (1) informação de função no detalhe do membro = `RoleInfoPanel` inline no lugar do picker
  (`references/permissions-display.md`);
  (2) etapa de um `FormDialog` troca o CORPO do mesmo dialog, nunca desmonta um e monta outro
  (`references/overlays.md` §Etapa);
  (3) quick-create "Novo…" do picker DESLIGADO em dialog de nível 2, `emptyText` diz onde cadastrar
  (`references/entity-picker.md`).
  *deep: `references/overlays.md` + `references/settings-dialog.md` + `references/confirm-dialog.tsx`.*
- [ ] **3. Grid vs Stack.** Itens paralelos/peers → **grid** responsivo à largura útil
  (`grid-cols-1 @xl/main:grid-cols-2 @4xl/main:grid-cols-3`, ou `auto-fill minmax`; KPI/dinheiro
  `tabular-nums whitespace-nowrap`, nunca cortado). Conteúdo sequencial/dependente (datas início→fim, logo→banner, passos) → **1
  coluna mesmo no desktop**, com a largura do GRUPO contida (`max-w-2xl` no fieldgroup, nunca na
  página). Logo+banner = empilhado full-width (nunca `sm:grid-cols-2`). *deep: `references/grid-vs-stack.md`.*
- [ ] **4. State placement.** 5 níveis: local (`useState`) · URL (`useSearch` p/ filtros/pagination/
  tab) · server (TanStack Query p/ TODA API data — NUNCA duplicar em store/Context) · deep UI
  (Context com `value` memoizado) · outside React (Zustand p/ token/orgId lidos fora de hook).
  **Frescor (decisão 2026-11-13):** default = dado fresco (`createAppQueryClient`: `staleTime` 30 s,
  refetch ao focar/reconectar, mutation nunca repetida sozinha); cache longo só consciente
  (`staleTime` explícito + comentário); TODA mutation de escrita atualiza o cache via
  `invalidateEntity` (`lib/api/invalidation.ts` + `entity-dependencies.ts` do app); form que parte de
  query usa `useSyncedDraft`, NUNCA `useEffect(setForm(query.data))`. *deep:
  `references/state-management.md` §Frescor.*
- [ ] **5. React 19 idioms.** `use()`/`useActionState`/`useOptimistic`/Form Actions; `ref` como prop
  (sem `forwardRef`); `<Context value>` (sem `.Provider`); metadata inline. **NUNCA `useEffect +
  fetch`** (é TanStack Query) nem `useEffect + setState` p/ derived (é `useMemo`). *deep: skill
  `react-19-patterns`.*
- [ ] **6. Performance preventivo.** Context `value` em `useMemo`; polling/`setInterval` em leaf
  memoizado (nunca route component); heavy children com `React.memo` + props estáveis; sem `index`
  como key. Render budget: route load ≤15, polling tick ≤2. *deep: `references/performance-preventivo.md`
  (regressão já em prod → skill `frontend-performance-audit`).*
- [ ] **7. Tailwind semantic vars.** Cores via vars shadcn (`bg-background`, `text-muted-foreground`),
  **NUNCA hex cru**. CSS-first (`@theme inline`, OKLCH). *deep: skill `tailwind-4-setup`.*
- [ ] **8. shadcn semantic.** Use os componentes shadcn como base; semantic CSS vars only; composição
  correta (forms, inputs, variants). `Card` v4 sem padding vertical nos slots; `<Label>` sem
  `select-none`. Host externo novo → CSP no mesmo commit; falha de rede com mensagem única pt-BR.
  *deep: skill `shadcn` + `references/shadcn-v4-primitives.md` + `references/api-and-csp.md`.*
- [ ] **8a. Toggles — Switch-in-card PROIBIDO.** Qualquer on/off com rótulo visível → **`ToggleCard`**
  (`ui/toggle-card.tsx`: card todo clicável, chip Ativo/Desativado, liquid wash + hairline border
  beam sincronizado, CSS-only). Peers em grid `size="compact"`; único → grupo contido (`max-w-lg` no
  fieldgroup). Switch inline residual
  SÓ em célula de tabela densa. Multi-select → `CardCheckbox`. *deep: `references/toggle-card.md` +
  `references/toggle-card.tsx` (canônico).*
- [ ] **8b. Permissões/RBAC — nuvem de badges PROIBIDA.** Lista de permissões → **agrupada por
  domínio** (linha a linha: header pt-BR + count) com badges por VERBO (cor/ícone/ordem canônicos:
  read=sky/Eye, create=emerald/Plus, update=amber/Pencil, delete=rose/Trash2,
  manage=violet/Settings2…). Metadata (`group`/`group_pt`/`order`) mora no catálogo Pydantic;
  componente `PermissionGroupList`. Dialog de tabs = tamanho ÚNICO fixo (nunca `max-w` por aba).
  *deep: `references/permissions-display.md`.*
- [ ] **8c. Uploads & Mídia.** Upload de arquivo/imagem → **dropzone** (clique/arraste) no vazio;
  cheio = asset/card é o trigger do menu (visualizar/copiar/baixar/substituir/excluir, sem
  three-dots). Canônico = **promoservice** (`useFileUpload` + `ui/file-dropzone`/`image-dropzone`,
  `upload-error`, `file-types`) + **`DocumentSlot`** do emporion (slot predefinido com título fixo).
  **Progresso real de envio**: `ApiClient.upload(url, form, { onProgress })` (XHR) +
  `useUploadMutation({ mutationFn: (vars, onProgress) => … })` → `{ …mutation, progress: number|null }`
  alimenta `<UploadProgress value>` (100% = "Processando..."); `useFileUpload` segue sendo o
  **validador puro** (tipo/tamanho → `UploadError` pt-BR). **Arquivo > 8 MiB vai em chunks sozinho**
  (`ApiClient.upload` → `lib/api/chunked-upload.ts`, request ≤ 20 MB por causa do nginx/Cloudflare);
  tetos em `lib/api/upload-limits.ts` (imagem 20 MB, resto 500 MB); rota pública = `{ direct: true }`
  (decisão 2026-11-16). Dois fluxos de título (slot predefinido vs
  captura inline). **Criar com arquivos pendentes** (entidade ainda sem id — variante do nexarena):
  arquivos ficam em state local no form de criação e sobem em sequência após o `create` devolver o id.
  Preview `DocumentPreviewDialog`; delete via `ConfirmDialog`. Componentes apresentacionais
  (callbacks); dados por projeto. **Anexar pelo menu:** item que abre o file picker **NUNCA** chama
  `event.preventDefault()` no `onSelect` — o Radix mantém o menu aberto e modal (`pointer-events:
  none` na página + foco preso), e o sintoma sai como "não envia só com anexo"/"preciso clicar pra
  digitar". Depois que o anexo entra, o caret volta pro campo (crescimento da lista, em `rAF`), e
  **anexo sem texto é mensagem válida** (`hasText || hasAttachments`).
  Backend → gate `uploads-storage`. *deep: `references/file-upload.md`.*
- [ ] **8d. FK / seleção de entidade relacionada — `EntityPicker` em TODA FK.** Campo de FK em form
  (cliente, veículo, fornecedor, produto, membro…) → **`EntityPicker`** (`ui/entity-picker.tsx`:
  Popover+Command `shouldFilter={false}`, busca **server-side** `?search=`, páginas de 10 **anexadas**
  (`useInfiniteList`/`useInfinitePages`, shape `EntityPickerSource`; nunca `limit` crescente na
  query key), `<Popover modal>`, popover sempre abaixo (`side="bottom"`, sem flip, encolhe no espaço livre), `enabled` só com popover aberto, rodapé fixo fora do scroll com
  "+ Novo…" à esquerda (abre o `*FormDialog` e auto-seleciona no `onSaved`) e "X de Y" à direita). **Um wrapper por entidade**
  (`CustomerPicker`, `VehiclePicker`…) que fixa `useList`/rótulo/`FormDialog`, e o form usa o wrapper
  + **`usePickerLabel`** (guarda o rótulo da seleção para o campo não mostrar UUID/"…" enquanto a
  lista carrega ou na edição). **PROIBIDO**: `Select` estático p/ FK (mesmo "lista pequena" — ela
  cresce); `Input` de ID/UUID cru; FK digitada solta. `Select` só para **enum fechado/catálogo de
  sistema que não é FK** (status, tipo, role de sistema); seletor de contexto global (trocar org
  ativa) segue `DropdownMenu`. Backend: o MESMO list endpoint paginado (`PagedResponse` + `search`
  ILIKE), sem endpoint de autocomplete. **FK limpa**: ao auditar, nenhum `<Select>`/`Input` de id
  para FK sobrando (receita `rg` em `entity-picker.md`). *deep: `references/entity-picker.md` +
  `references/entity-picker.tsx` (canônico).*
- [ ] **8e. Form dialog & teclado mobile — `DialogContent` cru é PROIBIDO em dialog com input.**
  Qualquer dialog com campo de formulário → **`FormDialog`** (`ui/form-dialog.tsx`: header fixo /
  corpo rolável / footer fixo, ancorado na **visual viewport** no mobile). No iOS o teclado **não**
  encolhe a layout viewport — `100vh`/`100dvh`/`svh` não mudam, e o WebKit ainda desloca a área
  visível (`visualViewport.offsetTop > 0`) com o body travado pelo Radix, jogando o `DialogContent`
  (`position: fixed`) pra fora pelo topo. `max-h-[85vh] overflow-y-auto` é o padrão ANTIGO e não
  resolve. Sem `autoFocus` no primeiro input; sem `overflow-y-auto` residual no `className`. Meta
  viewport com `viewport-fit=cover` + `interactive-widget=resizes-content`, e as compensações de
  safe-area junto. *deep: `references/mobile-keyboard.md` + `references/form-dialog.tsx` (canônico).*
- [ ] **8f. Tela de lista — tabela no PC vira card no mobile.** Lista de registros → **`ListToolbar`
  + `DataList`** (`ui/list-toolbar.tsx`, `ui/data-list.tsx`): UMA definição de coluna renderiza a
  tabela (a partir de 24–48rem da própria lista, pelo nº de colunas) e a pilha de cards (abaixo); busca com debounce + mínimo 3 chars; filtros e
  ordenação. **Modo POR TELA (decisão 2026-10-09): rolagem contínua é o DEFAULT, páginas numeradas é a
  opção 2**, escolhida no ⋮ no fim da toolbar (`ListOptionsMenu` no slot `menu`; preferência por
  tela em localStorage via `useListPreferences`). Tela = `useCollectionList(endpoint, params,
  {mode, page, pageSize})` espalhado em `<DataList {...list}>`. **Totais no topo** (`ListSummary`),
  embaixo só `ListPagination hideRange` ou o loader infinito; infinito carrega só ao rolar de verdade
  até o fim (listener de scroll, SEM `IntersectionObserver`) + botão "Carregar mais". Tela cujo
  clique principal abre o item ganha a tira **"Abertos recentemente"** (5 últimos, `useRecentlyOpened`).
  `q`/`status`/`sort`/`order` (e `page`, só no modo páginas) na URL (`validateSearch`) — nunca
  `useState`. **Toolbar = UMA linha: busca/filtros/ordenação no canto
  superior ESQUERDO, ações à direita** — nunca ordenação numa 2ª linha embaixo dos botões; filtro é
  controle de UMA altura (rótulo dentro via `InputGroupAddon`, nunca `<Label>` empilhado; as peças de
  filtro estão no item 8k); barra de
  filtros de dashboard segue o mesmo desenho (topo à esquerda, acima das abas). Query que falhou ≠
  lista vazia (`ErrorState`, 8i). **Criar/editar = `FormDialog`** aberto da lista; **detalhe = página
  com abas**; lista longa e filtrável DENTRO de um detalhe = dialog próprio com os filtros só lá
  (estado na URL, voltar fecha). **Ação em lote = `SelectionBar` (2026-12-01), só quando existir:**
  `useListSelection` na tela + `DataList.selection` + `<SelectionBar>` (`ui/selection-bar.tsx`).
  Marcou 1 → a barra brota no rodapé da coluna de conteúdo com ✕, contagem, "Selecionar todos os N"
  (só depois de marcar 1) e as ações (até 2 botões na barra estreita, até 4 na larga; o resto em
  "Mais (N)" → Dialog com a lista completa, que fecha antes de rodar a ação). NUNCA botão "Ações"
  no toolbar, item de seleção/lote no ⋮ ou em `mobileActions`, barra entre toolbar e lista, barra
  própria, "Selecionar todos" flutuante antes de marcar 1 (checkbox de cabeçalho da lista/grupo
  pode). Não é lote: multi-escolha dentro de form/picker/dialog (`// selection-ok: <motivo>`) e
  checkbox que persiste dado. Alcance da ação no RÓTULO ("Liquidar 3"); `description` = linha do
  "Mais" + `title` do botão + o motivo quando `disabled`. **Piso da barra (pedido do usuário
  2026-12-01):** entidade com excluir/editar de 1 item ganha Excluir e Editar em lote, com a mesma
  permissão da ação, as mesmas travas e a mesma confirmação; Editar só de atributo compartilhado,
  Excluir por último (`list-screen.md` § "Excluir e Editar em lote"). Casos de borda (elegível ≠ marcado, ação que vale sem seleção,
  permissão) em `list-screen.md` § "Seleção em lote".
  Rota `<tela>-selected` no QA visual. Ao tocar a tela, aplique a **limpeza visual**
  (`list-screen.md` § "Limpeza visual"). Backend: gate `database` (→ `list-pagination.md`). *deep:
  `references/list-screen.md` + `references/data-list.tsx` + `references/list-toolbar.tsx` +
  `references/list-options.tsx` + `references/list-pagination.tsx` +
  `references/use-collection-list.ts` + `references/use-infinite-list.ts` +
  `references/use-paged-list.ts` + `references/use-recently-opened.ts` + `references/list-page.ts` +
  `references/selection-bar.tsx` + `references/use-list-selection.ts` +
  `references/use-select-all-matching.ts` (canônicos).*
- [ ] **8g. Abas — um visual só, sempre com ícone, nunca 2ª linha** (decisão do usuário 2026-12-01).
  `ui/tabs.tsx` é widget compartilhado e não tem `variant`: lista transparente, só a aba ativa com
  destaque (pílula `bg-primary/10` + rótulo com **shimmer**, CSS puro em `styles/tabs-shimmer.css`).
  Todo `TabsTrigger` leva **`icon={Componente}`** (obrigatório no tipo); os filhos são só o rótulo;
  contagem/ponto vão em **`badge`**. `Tabs` é `@container/tabs` e a lista escolhe pela
  LARGURA da própria `Tabs`: cheio → compacto → inativas só-ícone → `Select`, **automaticamente**
  e por CSS (**NUNCA `useIsMobile()`**: pisca e remonta o painel). 2 abas param no só-ícone (nunca
  `Select`). **Nunca vaza**: por baixo dos degraus a lista é `max-w-full` e o rótulo das inativas
  trunca com reticências (ícone e badge não encolhem; a ativa só trunca por último), então rótulo
  comprido ou letra grande não estouram a página. Call site escreve `<TabsList>`
  puro; `className` é só layout. Escapes: `mobile="strip"` (troca curta, nunca vira `Select`) e
  `selectClassName` (lista dividindo linha com vizinho). **PROIBIDO** (trava `tabs-guard.test.ts`):
  `variant`/`iconTier`, classe de fundo/raio/borda/fonte/padding em lista ou trigger, Radix tabs
  fora de `ui/tabs.tsx`, `index.css` sem o import do shimmer; e também ícone como filho,
  `isMobile ? <Select…> : <TabsList…>`, reestilizar aba para fazer stepper/filtro. **Seções por
  rota** (rotas irmãs de um recurso) = **`SectionNav`** (`ui/section-nav.tsx`, compartilhado): mesmo
  visual e degraus das abas, mas `<nav>` com `<Link>` de verdade e `aria-current="page"`; um array
  `items` (`icon` obrigatório), `renderLink={(s, link) => <Link to={s.to} {...link} />}` e
  `onNavigate` para o `Select`. PROIBIDO a tira à mão `<Button asChild variant={ativa ? … : …}><Link>`
  com `flex-wrap`/`Select md:hidden` próprio (a trava reprova). Atalho de variante fixa ("Ver na
  agenda") continua botão. *deep: `references/responsive-tabs.md` + `references/tabs.tsx` +
  `references/section-nav.tsx` + `references/tabs-shimmer.css` + `references/tabs-guard.test.ts`
  (canônicos).*
- [ ] **8h. Máscaras de input — nunca `onChange` ad-hoc.** Campo pt-BR com formato (telefone, CPF,
  CNPJ, CEP, data, **placa**) → **`MaskedInput`** (`ui/masked-input.tsx`, `react-imask`) com
  `mask: "phone" | "cpf" | "cnpj" | "cep" | "date" | "plate"`. `value`/`onChange` trafegam o valor
  **cru** (dígitos; `plate` = A-Z/0-9, "ABC1D23"/"ABC1234") — `unmaskOnSubmit={false}` devolve o
  texto mascarado. Máscara nova = um caso em `getMaskOptions` + `unmaskValue` de
  `lib/utils/masks.ts` (+ `formatX`, `isValidCNPJ`, `isValidPlate`, `unmaskPlate`), nunca regex solta
  no call site. Canônico = kailos (`lib/utils/masks.ts` + `ui/masked-input.tsx`); os outros apps
  sincronizam com ele (placa entra em todos). Dinheiro **não** é máscara: valor, quantidade e percentual
  digitam em `CurrencyInput` (`ui/currency-input.tsx`) e convertem com `parseMoney`/`parseDecimalBR`
  de `lib/utils/currency.ts` (decisão 2026-11-13: `replace(",", ".")` perde o separador de milhar —
  "1.234,56" vira 1.234). PROIBIDO `replace(",", ".")` e `parseFloat` de input de usuário no call
  site; verificação `rg -n 'replace\(",", "\."\)' src`.
  **Número digitado (km, dias, minutos, %, quantidade, custo) — padrão 2026-11-17** (reunião da loja: o
  "0" não apagava e o iPhone sofria na Avaliação › "Lavar bancos"): PROIBIDO `type="number"` em valor
  digitado (spinner, teclado errado, mantém "0", vírgula do pt-BR quebra) e PROIBIDO `|| 0`/`?? 0` no
  `onChange` (reinsere o 0 a cada tecla). Use `CurrencyInput` (`decimals={0}` = inteiro, teclado
  `numeric`; `2` = dinheiro/%) ou `NumericField` (`forms/NumericField.tsx`: rótulo + dica, `onChange(number | null)`,
  vazio = `null`, quem usa decide). O estado do form é a STRING digitada; converte só no blur/submit
  (`parseDecimalBR`/`toDecimalInput`). O campo seleciona tudo ao tocar (iOS via `requestAnimationFrame`),
  `enterKeyHint="done"`, toque ≥ 40 px (`h-10`). Verificação: `rg -n 'type="number"' src` e `rg -n '\|\| 0\)' src`
  (`type="number"` de eixo Recharts é outra coisa).
  **Exibir número/dinheiro = `lib/utils/money.ts`** (padrão 2026-11-16, nasceu no optimuslar): `formatDecimal(value, digits)`
  (pt-BR, casas fixas, "0,874"; null/NaN → "—"; um `Intl.NumberFormat` por precisão) e
  `formatCurrencyShort(value)` (eixo/legenda "R$ 1,5M" / "R$ 850K"). PROIBIDO `toFixed`/`toLocaleString`/
  `Intl.NumberFormat` solto em tela (ponto decimal, sem milhar, locale do browser); valor que volta para
  input/backend (`toDecimalInput`, `amount.toFixed(2)` de payload) é a exceção. Mesmo arquivo+teste
  (`money.test.ts`) em todo app; formatters de moeda/contagem do app (`formatBrl`, `formatInteger`…) ficam no
  mesmo `money.ts`. Verificação `rg -n 'toFixed\(' src --glob '!*.test.*'`.
  **Telefone tem módulo próprio** (padrão 2026-10-29): digitar = `PhoneInput` (`ui/phone-input.tsx`),
  exibir = `formatPhone` de `lib/utils/phone.ts` em TODA tela (nunca o valor cru; o `formatPhone`
  antigo de `masks.ts` saiu), validar = `phoneFieldError`, link = `whatsAppUrl`/`telUrl`. A API
  devolve o canônico ("5535991107807") → skill `integrations` → `references/phone-numbers.md`.
- [ ] **8i. Estados de feedback — um componente por situação.** Vazio → **`EmptyState`**
  (`ui/empty-state.tsx`; o mesmo do `DataList`; nunca "Nenhum…" em `<p>` solto); **query que falhou
  ≠ vazio** (`ErrorState` + "Tentar novamente"; `RouteErrorFallback` p/ rota); tela de detalhe/seção
  usa `QueryBoundary` — `if (isLoading || !data)` é PROIBIDO (falha vira spinner eterno); sem rede →
  `NetworkStatusBanner` (+ `useOnlineStatus`) montado UMA vez no shell — faixa, nunca toast, nunca
  desloga; confirmação destrutiva → **`ConfirmDialog` único** (`AlertDialog` cru PROIBIDO fora de
  `ui/`); resultado de ação → toast sonner (`richColors`); **erro na tela = `notifyError(título,
  err)` ou `meta.errorTitle` na mutation** — título "Não foi possível …" + motivo do backend na
  descrição, um toast por falha (id por erro), e o erro vai para o log do backend; nunca
  `toast.error` no `catch`; primeira carga → `Skeleton` com a forma do conteúdo.
  *deep: `references/feedback-states.md`.*
- [ ] **8j. Impressão / PDF — `PrintSheet` + `Doc*`.** Documento imprimível (OS, orçamento,
  contrato, termo, check-list, rota pública por token com "Imprimir") → **`window.print()` sobre uma
  folha HTML**: `PrintSheet` (portal no `body`, A4 14mm, thead repetido, CSS embutido, rodapé de uma
  linha, `DocSignatures` no `footer`) + primitivos `DocSection/DocItem/DocFacts/DocTable/DocFieldGrid/
  DocTotals/DocPhotoGrid` (dados por props tipadas; kit em `components/print/` de kailos/promoservice) + `PrintableDocumentDialog` (`components/print/`) (prévia + "Imprimir / salvar PDF"). Zero lib de PDF
  no cliente; **NUNCA** `body * { visibility: hidden }`, `<iframe>`/`window.open` com HTML à mão,
  fonte variável na folha. Prévia no celular: a caixa da prévia rola de lado (`min-w-0 overflow-x-auto`)
  e o botão de imprimir fica sempre na tela. *deep: `references/printing.md`.*
- [ ] **8k. Filtros — peça sem escolha, nunca montagem à mão** (relato do usuário 2026-11-30, kailos
  no celular de 390px: chips de motivo em 5 linhas tortas no Bolsão; dialog de filtros de
  Solicitações com as peças do desktop soltas e um 2º dialog por cima). Quatro peças, em
  `ui/toolbar-filters.tsx`, `ui/list-toolbar.tsx` e `ui/filter-chips.tsx`:
  - **Todo filtro do `ListToolbar` vai dentro de `<ToolbarFilter label="…">`** (Select, picker,
    input, par de–até). Na linha: controle de UMA altura, nome dentro do controle. No dialog
    "Filtros" e no popover "Mais filtros": rótulo em cima + controle na largura toda. A troca é CSS
    da peça; o call site não escreve `w-full`, `<Label>` nem `div` de largura em volta.
  - **Booleano ("Paradas", "Só atrasados") → `ToolbarToggleFilter`**: `Toggle` na linha, linha com
    `Switch` no dialog. PROIBIDO `Button` com `aria-pressed` trocando `variant`. (É a exceção ao 8a:
    filtro efêmero de lista não é configuração; fora do toolbar segue `ToggleCard`.)
  - **Filtro secundário (3º em diante, faixas, vendedor) → prop `advancedFilters`** (+
    `advancedFilterCount`): botão "Mais filtros" com Popover na linha; seção recolhível DENTRO do
    mesmo dialog no recolhido. **NUNCA dialog de filtro sobre dialog de filtro**, nem sobre o dialog que hospeda a lista: `ListToolbar`
    dentro de um dialog desdobra os filtros numa seção no lugar (a peça detecta sozinha).
  - **Escolha única com contagem (motivo, etapa, situação) → `FilterChips`**: grade de chips de
    largura igual em até 2 linhas quando cabe; UM `Select` de largura total ("Motivo: Todos
    (1.211)") quando estreito ou com mais de 12 opções. PROIBIDO `flex flex-wrap` de botões-chip
    com largura de conteúdo e rolagem horizontal de chips.

  Toolbar recolhido sem CTA primário: o botão "Filtros" ocupa a largura livre com rótulo + contagem
  (a peça decide, nada a fazer no call site). *deep: `references/list-screen.md` §Contrato de
  filtros + `references/toolbar-filters.tsx` + `references/list-toolbar.tsx` + `references/filter-chips.tsx`
  (canônicos, com teste).*
- [ ] **8l. Grade densa / mapa de calor → `HeatmapGrid`** (`ui/heatmap-grid.tsx`; mesmo relato de
  2026-11-30: células `h-6 w-6` × 24 colunas dentro de `flex justify-center overflow-x-auto`
  cortavam Dom/Seg sem rolagem que alcançasse). Matriz linhas × colunas = grade FLUIDA
  (`auto` + N × `minmax(0,1fr)`, célula `aspect-square`), rótulo de coluna a cada 3 quando
  estreito, cor por token (`tone`), leitura do valor numa linha abaixo (pico por padrão, célula
  tocada) em vez de tooltip por célula. PROIBIDO: célula em px fixo · `overflow-x-auto` em grade ·
  centralizar conteúdo que pode estourar (`justify-center` corta o lado esquerdo) · cor crua
  (`rgba(...)`). *deep: `references/heatmap-grid.tsx` (canônico) + `references/grid-vs-stack.md`
  §Grade densa.*
- [ ] **9. Barra estética mínima.** Sem cara genérica de IA (nada de gradiente roxo + Inter + layout
  template); hierarquia/contraste/espaçamento; respeitar a identidade do projeto. *deep:
  `references/design-bar.md` (+ skill `ui-ux-pro-max` p/ paleta/fonte/estilo).*
- [ ] **10. Mobile-first (gate bloqueante).** Default 1 coluna; escala `sm/md/lg/xl`. Antes de polir
  desktop, garanta em **375px**: sem scroll horizontal, 1 coluna, touch ≥44px, chat preenche altura
  (`flex-1 min-h-0`, nunca `h-[calc(100dvh-Xrem)]` mágico), **tabela virou card** (8f) e **o teclado
  não esconde campo nem o botão de salvar** (8e). Mobile quebrado **bloqueia** o merge.
- [ ] **10a. PWA / instalado na tela de início.** App instalado não tem F5 nem barra de endereço →
  `manifest.json` com `display: "minimal-ui"` (o iOS ignora e abre standalone assim mesmo), `scope`,
  `name`/`short_name`/`theme_color` **reais** (placeholder do scaffold é o nome no celular do
  usuário) e ícone `maskable`; **afordância de recarga in-app obrigatória** — botão só quando
  instalado (`display-mode` + `navigator.standalone`) e pull-to-refresh próprio, ambos chamando
  `queryClient.invalidateQueries()` (**nunca `location.reload()`**, que descarta o bundle e o access
  em memória); metas `apple-mobile-web-app-*` + `apple-touch-icon`; `overscroll-behavior-y: contain`.
  **"Instalar app" obrigatório em app real, SÓ no menu do usuário (rodapé da sidebar, área
  logada — nunca login/landing/header)**: `beforeinstallprompt` capturado no boot + dialog de
  passos no iOS/iPadOS, dialog irmão do `DropdownMenu`. `sw.js` push-only (sem `fetch`/cache)
  registrado no boot; cache offline só com pedido explícito. **O template já traz o kit PWA**
  (`public/sw.js` + `manifest.json`, `lib/pwa/`, `components/ui/app-reload-button.tsx`,
  `hooks/usePullToRefresh.ts`, `components/pwa/InstallAppButton.tsx`) e o header com safe-area
  (`h-dvh` no `SidebarInset`, nunca `100vh - 3rem`): app novo herda, não reescreve. **Atualização pós-deploy obrigatória** (`version.json` no-store + watcher + `UpdateBanner`; exceção ao
  "nunca `location.reload()`" só p/ trocar bundle): `references/pwa-mobile.md` §8. *deep: `references/pwa-mobile.md` §6
  + `references/install-prompt.ts`/`pwa-platform.ts`/`install-app-button.tsx` (canônicos).*
- [ ] **10b. Alinhamento na linha e botões irmãos no celular** (pedido do usuário 2026-11-30,
  prints do Marcelo: Pendências/Preparação — rótulo colado no topo ao lado de um botão mais alto e
  três botões com três larguras). Quatro regras, as duas primeiras são falha dura do `qa:visual`:
  - **Rótulo + controle na mesma linha = mesmo eixo vertical** (`items-center`). Valor que quebra em
    várias linhas (chips): o rótulo ganha a altura de UMA linha do controle (`flex h-9 items-center`)
    e alinha com a 1ª. PROIBIDO `items-start` + `pt-*` "no olho". O card do `DataList` já faz; linha
    feita à mão marca `data-slot="label-row"` / `label-row-label` / `label-row-value` para ser medida.
  - **Botões irmãos no celular têm a MESMA largura e altura → `ActionRow`** (`ui/action-row.tsx`):
    `<ActionRow primary={<Button>…</Button>}>{secundárias}</ActionRow>`; cada filho é o próprio botão.
  - **NUNCA `flex flex-wrap` de botões com largura de conteúdo** (cada rótulo vira uma largura e a
    quebra é aleatória). **Vale para chips** (2026-11-30): chip de filtro é `FilterChips` (item
    8k), largura igual em grade; chip de largura de conteúdo só em tag/badge que não é controle.
  - **No máximo 2 botões por linha no celular**; a principal (ou a ímpar que sobra) ocupa a linha
    inteira; mais de 3 ações → as secundárias vão para um menu ⋮. A toolbar de lista continua sendo
    `ListToolbar` (`mobileActions`), não `ActionRow`.

  *deep: `references/grid-vs-stack.md` §Alinhamento + `references/action-row.tsx` (canônico).*
- [ ] **11. PADRÃO vs IDENTIDADE.** Padroniza (cross-projeto): layout, larguras (1440), enquadramento,
  overlays, grid-vs-stack, mobile-first, `react-icons`, `html { font-size: 17px }`. **NÃO** padroniza
  (por-projeto): font-**family**, **cores**, **estilo shadcn** (baseColor/new-york etc.). Nunca
  "unifique" marca entre apps. **Exceção decidida (2026-11-07, revista 2026-11-10):** os NEUTROS claros e escuros
  são padrão (`light-base.css` GitHub claro; `dark-base.css` = escada do Escuro suave) e todo app tem o seletor de **estilos** (Kailos
  canônico: catálogo + `data-style` + `ui_preferences.app_style`; Nítido é o default, o par de
  identidade saiu e todo estilo é suavizado — claros na base clara do GitHub, escuros na escada do
  Escuro suave, exceto Alto contraste, decisão 2026-11-10); primária/gráficos seguem identidade. Mesmo dialog: **tamanho da letra** por pessoa
  (`data-font-size`, escala no `<html>`, decisão 2026-11-09), por isso **texto sempre em `rem`, nunca
  `text-[Npx]`**. *deep: `references/app-styles.md` §7–8 + `references/app-styles/*.css` (canônicos).*
- [ ] **12. Seção nova grande → benchmark antes + QA visual em 3 larguras depois** (decisão
  2026-11-05). Rota/tela nova, redesign, fluxo multi-tela ou dialog grande:
  - **antes**, abra o melhor exemplo do mesmo padrão (telas canônicas + galeria
    `Config Files/agents/gallery/`) e escreva o contrato visual de 5 linhas;
  - **depois**, registre a tela em `frontend/e2e/visual/routes.ts` com dados de pior caso e rode
    `bun run qa:visual` (390 iPhone, 820, 1440; WebKit real com `VISUAL_WEBKIT=1`);
  - **olhe cada screenshot** e corrija até as checagens e a passada visual ficarem limpas.

  Entregar tela grande sem QA visual = não entregue. Aviso novo fora de
  `e2e/visual/warnings-baseline.json` também reprova; rodada completa só na varredura da frota e
  em cada onda da stack (2026-11-30). *deep: `references/visual-qa.md`.*

### Ícones
`react-icons` para ícones de app — import nomeado por set p/ tree-shake (`import { LuSearch } from
"react-icons/lu"`). Primitivos shadcn mantêm o icon lib vendored deles (não mexer).

---

## Modo 2 — Auditoria & Fix (sweep em sessão limpa)

Quando o pedido é varrer/consertar a consistência de UM projeto ("padroniza o app", "as abas têm
larguras diferentes", "o chat buga", "o logo tá gigante"). Roda inline (single-agent). O runbook
inteiro — inventário por `rg`, punch-list, receitas de fix, ordem e verificação — está em
**`references/audit-checklist.md`**: abra, copie e marque.

---

## Roteamento — abra o skill profundo quando…

| Quando                                                          | Skill                          |
| --------------------------------------------------------------- | ------------------------------ |
| Escrever/refatorar form async, optimistic, `use()`, ref-as-prop | `react-19-patterns`            |
| Adicionar/consertar/estilizar componente, charts, registry      | `shadcn`                       |
| Bootstrap do Tailwind, novos tokens/tema OKLCH                   | `tailwind-4-setup`             |
| Escolher paleta/fonte/estilo/direção estética de marca          | `ui-ux-pro-max`                |
| Cena 3D / shader / R3F                                          | `threejs-r3f-patterns`         |
| Montar casca de app autenticada (sidebar/auth/rotas/org-selector/notificações/push) ou landing | `app-scaffold`                 |
| "Fica lento depois de X min" / "preciso dar F5" / memória cresce | `frontend-performance-audit`   |
| Onda da stack (subir versão de React/TanStack/Tailwind/shadcn na frota) | `references/stack-upgrade.md` |

## Telas canônicas — abra a reference ANTES de desenhar

Padronizadas em 2026-10-01 (código canônico = kailos, salvo onde indicado). Não reinvente por app.

| Tela / peça                                                         | Reference                                         |
| ------------------------------------------------------------------- | ------------------------------------------------- |
| Hub de configurações `?settings=` (empresa, membros, equipes, IA…)  | `references/settings-dialog.md`                   |
| Módulo com muitas áreas → 1 item na sidebar + hub de cards          | `references/module-hub.md`                        |
| Equipes (filas humanas do atendente de IA): grid de cards + editor  | `references/queues-editor.md`                     |
| Horário de funcionamento semanal (grupos de dias com o mesmo horário) | `references/business-hours-editor.md` (+ `business-hours-groups.ts`) |
| Inbox WhatsApp `/chat` (conversas, janela, envio otimista, SSE, ações de andamento no cabeçalho) | `references/whatsapp-inbox.md`                    |
| Aparência do app (dialog de estilos + tamanho da letra, claro/escuro, bases suavizadas clara/escura, `data-style`, `data-font-size`) | `references/app-styles.md` (+ `app-styles/*.css`) |
| Tempo real SSE por usuário (patch com `setQueryData`) + push com botões de ação | `references/realtime-and-push-actions.md` |
| Quadro kanban (dnd-kit, colunas com keyset, lote, SLA ao vivo)      | `references/kanban-board.md`                      |
| Balão de onboarding "visto uma vez" por usuário (popover ancorado)  | `references/onboarding-balloon.md` (+ `onboarding-balloon.tsx`, `balloon-slot.ts`) |
| Ligação recebida do WhatsApp (diálogo, push tocando, seção Ligações) | skill `integrations` → `whatsapp-calling.md`      |
| Config do agente de IA do tenant (Markdown + ChatGPT + versões; tools como permissões) | `references/agent-instructions.md` (template `agent-config/`) |
| Chat de IA streaming (`ai-elements/`) — o `chat/` de app é só ref.  | skill `ai-agents` → `frontend-chat.md`            |
| Documento imprimível / PDF                                          | `references/printing.md`                          |
| Vazio / erro / offline / confirmação / toast / skeleton             | `references/feedback-states.md`                   |
| Dashboard de KPIs (**reference, não obrigatório**)                  | `references/dashboard-kpi.md`                     |
| Casca: org-selector + `NewOrgDialog`, `can()` + `beforeLoad`, notificações, push, `/auth/login`, landing | skill `app-scaffold` |

## Verificação pré-merge

Confirme cada item do Modo 1 satisfeito + `tsgo --noEmit` e build do projeto verdes. Seção nova
grande: `bun run qa:visual` limpo e os screenshots de 390/820/1440 olhados (item 12). Mexeu em
linha rótulo + controle ou em grupo de botões: rode o `qa:visual` da rota (item 10b é medido lá).

---

## References

- `references/visual-qa.md` — seção nova grande: benchmark (telas canônicas + galeria) e QA visual
  em 3 larguras com o harness `frontend/e2e/visual/` (`bun run qa:visual`, checagens automáticas +
  olhar os PNGs + loop de correção), modo LIVE opcional, gotchas.
- `references/layouts.tsx` — `SidebarShell` (flag `fullBleed`) + `SidebarLayout` (1440) + `SidebarChatLayout` (full-bleed).
- `references/grid-vs-stack.md` — heurística peers→grid / sequencial→stack, com exemplos; §Alinhamento:
  rótulo + controle no mesmo eixo e botões irmãos iguais no celular (`references/action-row.tsx`,
  `ActionRow`; checagens `label-control-misaligned`/`action-row-uneven`/`uneven-wrapped-buttons`).
- `references/overlays.md` — Dialog vs Sheet vs Drawer, tamanhos, geometria à prova de viewport na
  base do `DialogContent` (por que `max-h` + um único `overflow-y-auto` contêm os dois eixos),
  deep-link via search param, anti-padrões.
- `references/responsive-tabs.md` + `references/tabs.tsx` (+ `tabs.test.tsx`, `tabs-shimmer.css`,
  `tabs-guard.test.ts`) — abas da frota, widget compartilhado: um visual (transparente, ícone
  obrigatório, ativo em pílula com shimmer CSS), degraus cheio → compacto → só-ícone → `Select`
  pela largura da própria `Tabs`, props `icon`/`badge`, escapes `mobile="strip"`/`selectClassName`,
  trava de call site.
- `references/mobile-keyboard.md` + `references/form-dialog.tsx` — FormDialog (3 faixas ancoradas na
  visual viewport; por que `dvh` não resolve o teclado no iOS; meta viewport + safe-area; tabela de
  `size`; supressão dupla de autofocus; o que dá pra testar em jsdom/Playwright e o que exige device).
- `references/list-screen.md` + `references/data-list.tsx` + `references/list-toolbar.tsx` +
  `references/list-options.tsx` + `references/list-pagination.tsx` +
  `references/use-collection-list.ts` + `references/use-infinite-list.ts` +
  `references/use-paged-list.ts` + `references/use-recently-opened.ts` — tela de lista
  (tabela↔card por role de coluna, modo por tela — rolagem contínua default, páginas no ⋮ —, totais
  no topo, "Abertos recentemente", busca/filtro/ordenação na URL, prefixo de query key que mantém a
  invalidação, scroll sem `IntersectionObserver`; mata `<Table>` sem card no mobile e `limit: 500`). Filtro de
  status com contagem por opção (`…/status-counts`) e ações em lote na `SelectionBar` do rodapé
  (`references/selection-bar.tsx` + `references/use-list-selection.ts`; "Selecionar todos os N"
  = `references/use-select-all-matching.ts`; trava `references/selection-guard.test.ts`).
- `references/toolbar-filters.tsx` — `ToolbarFilter`, `ToolbarToggleFilter` e as duas formas de
  "Mais filtros" (Popover / seção do dialog); testado em `list-toolbar.test.tsx`.
- `references/filter-chips.tsx` (+ test) — `FilterChips`: escolha única com contagem; grade de
  chips iguais (`ToggleGroup`) ↔ `Select`, pela largura do próprio componente e pelo nº de opções.
- `references/heatmap-grid.tsx` (+ test) — `HeatmapGrid`: matriz fluida dia × hora (ou qualquer
  linhas × colunas), sem px fixo nem rolagem lateral.
- `references/agent-instructions.md` — config do agente de IA do tenant (Markdown único montado no
  ChatGPT por botão com pré-prompt do domínio, colado e mostrado renderizado + prévia; o que a
  plataforma injeta em runtime fica FORA do texto; versões com restaurar; tools como colunas de
  permissão no akmeo; template canônico `agent-config/`).
- `references/queues-editor.md` — Equipes: grid de cards + editor one-page (`FormDialog xl`, dados |
  membros com dnd-kit, rodapé Excluir/Salvar); kailos canônico, emporion alinha.
- `references/business-hours-editor.md` + `references/business-hours-groups.ts` — editor semanal agrupado
  (define o horário uma vez e aplica a vários dias; chips + presets + faixas; dado por dia inalterado,
  grupos derivados por helpers puros; validação pt-BR; emporion canônico, kailos portado).
- `references/app-styles.md` + `references/app-styles/*.css` — estilos visuais por pessoa (kailos
  canônico, frota 2026-11-07): catálogo `APP_STYLES`, store/hook/dialog/prévia, `PATCH
  /accounts/me/ui-preferences`, bases clara/escura suavizadas (`light-base.css`, `dark-base.css`) e os estilos genéricos (Nítido default).
- `references/whatsapp-inbox.md` — inbox `/chat` do kailos (layout lista/janela, SSE keyed por ORG e
  nunca pelo contato ativo, envio otimista, tema `--wa-*`, ações de andamento no cabeçalho = gêmeas das
  da IA pelo mesmo service); nexarena adota sem equipes.
- `references/realtime-and-push-actions.md` — um SSE por usuário na casca (reconexão com backoff+jitter,
  resync ao reabrir, patch por `setQueryData`, teto de frames + `batch`) e push com botões (token HMAC
  de uso único por botão, endpoint sem sessão sempre 204, iOS via deep link `?crmq=`).
- `references/kanban-board.md` — quadro dnd-kit (colunas droppable, `DragOverlay`, `decideDrop` puro,
  diálogo p/ coluna terminal, keyset por coluna, relógio único `useNow`, lote com `versions`).
- `references/onboarding-balloon.md` + `onboarding-balloon.tsx` + `balloon-slot.ts` — balão único por
  vez, visto-uma-vez por usuário em `ui_preferences.help_seen`, só a cópia visível abre.
- `references/feedback-states.md` — `EmptyState`, erro≠vazio (`ErrorState`), `NetworkStatusBanner`,
  `ConfirmDialog` único, toasts, skeletons.
- `references/printing.md` — `PrintSheet` + `Doc*` + `PrintableDocumentDialog` + rota pública por token.
- `references/dashboard-kpi.md` — filtro central de data (padrão da frota: "Dia recente", semana e mês passados) + `PeriodSelector`/`StatCard`/`ui/chart.tsx` (estes opcionais).
- `references/pwa-mobile.md` — PWA instalado no celular (`minimal-ui` vs standalone e por que o iOS
  ignora; afordância de recarga obrigatória via `invalidateQueries`; `useIsStandalone`/pull-to-refresh
  com as constantes reais; safe-area + `viewport-fit=cover`; metas apple-\*; checklist de manifest).
- `references/quick-navigation.md` + `references/command-palette.tsx` + `references/mobile-bottom-nav.tsx` —
  Ctrl+K (paleta: "Ir para" do array do menu + busca da entidade principal pelo list endpoint) e
  barra inferior do celular (4 atalhos por papel + Menu, round-robin p/ 2 papéis, `--bottom-nav-h`,
  esconde na conversa aberta e com teclado aberto). Padrão da frota desde 2026-11-24.
- `references/settings-dialog.md` — hub de Settings deep-linkado (kailos canônico: `sections-config`
  com `gate`+`render`, `?settings=`, anatomia `h-[calc(100dvh-2rem)] lg:max-w-[83rem]`, header com HelpButton nos dois
  tamanhos, nav com grupos+busca, mobile nav sobreposta, membros/convites, permission gating).
- `references/toggle-card.md` + `references/toggle-card.tsx` — ToggleCard (toggle boolean como card
  clicável; chip + liquid wash + beam sincronizado; tabela de decisão vs CardCheckbox/Switch residual; keyframes).
- `references/confirm-dialog.tsx` — ConfirmDialog (padrão ÚNICO de confirmação destrutiva: AlertDialog
  central, `busy` async; mata tira inline/accordion/button-swap/`window.confirm`). Doc na seção confirm de `overlays.md`.
- `references/file-upload.md` — padrão de UI de upload (dropzone, 2 fluxos de título, menu de ações,
  preview PDF/Office/imagem, progresso via XHR `useUploadMutation`/`UploadProgress`, `DocumentSlot`,
  variante "arquivos pendentes no form de criação", `useFileUpload`/`upload-error`/`file-types`
  canônicos). Espelha backend `uploads-storage`.
- `references/entity-picker.md` + `references/entity-picker.tsx` — EntityPicker (TODA FK em form
  como combobox pesquisável no servidor + quick-create "Novo…" que auto-seleciona; wrapper por
  entidade + `usePickerLabel`; regra "FK limpa" + `rg` de auditoria; contrato
  `useList`/`PagedResponse`+`search`; 3 adapters (CrudService / `useInfinitePages` / bounded), `Popover modal`, rodapé; mata Select estático e Input de ID cru).
- `references/permissions-display.md` — display de permissões agrupado por domínio + tabela canônica
  de verbos (ordem/cor/ícone); metadata no catálogo Pydantic; `PermissionGroupList`.
- `references/state-management.md` — os 5 níveis de state + anti-padrões.
- `references/performance-preventivo.md` — checklist preventivo de re-render/leak.
- `references/design-bar.md` — piso de qualidade estética (sem cara genérica de IA).
- `references/shadcn-v4-primitives.md` — `Card` v4 (raiz manda no ritmo vertical), `<Label>` selecionável,
  campo nativo ≥16px.
- `references/api-and-csp.md` — CSP por diretiva (host externo novo no mesmo commit), `fetch` cru só p/
  API externa, mensagem única de falha de rede (`instanceof TypeError`).
- `references/audit-checklist.md` — o Modo 2 inteiro: inventário `rg`, punch-list, receitas, ordem e
  verificação.
