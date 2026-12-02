# Atendimento WhatsApp — inbox (`/chat`) com SSE

> Reference do gate `frontend`. Abra ANTES de construir/alterar a caixa de entrada de conversas de um
> canal de mensagens (WhatsApp) em qualquer app: lista de conversas + janela de chat + envio +
> tempo real. Backend (webhook, janela de 24h, política Meta, handoff, filas) → gate `integrations`.
> Decisão de **2026-10-01**: o inbox do **kailos** é o canônico. emporion alinha a ele (e corrige o
> SSE, abaixo); nexarena `/atendimento` adota o mesmo inbox **sem** filas/transferência.

## Canônico (onde copiar)

| Peça                                | Fonte (kailos `frontend/src/`)                                                                                                                  |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Rota                                | `routes/_authenticated/chat/index.tsx` (sem `$id`: a org vem do seletor global; `scope`/`userId` na URL via `validateSearch`)                    |
| UI                                  | `components/whatsapp/*` — `ChatSidebar`, `ChatSearchInput`, `ChatWindow`, `ChatWindowHeader`, `ChatWindowFooter`(+`WindowBanner`), `ChatTimeline`, `MessageBubble`, `EventCard`, `DaySeparator`, `Composer`, `MobileTabBar` |
| Dados + tempo real                  | `hooks/useWhatsAppChat.ts` (conversas infinitas, mensagens em páginas `before` → `lib/whatsapp/message-pages.ts`, envio otimista, retry, transferir, fechar, desbloquear, `useWhatsAppStream`)         |
| Transporte SSE                      | `lib/api/services/whatsapp-stream.ts` (`openWhatsAppStream`) · REST/tipos em `lib/api/services/whatsapp.ts`                                      |
| Bolhas otimistas                    | `stores/whatsapp-optimistic-store.ts` (por `contactId`, `useSyncExternalStore`)                                                                  |
| Tema                                | `index.css` → `.whatsapp-theme` + `.dark .whatsapp-theme` (vars `--wa-*`)                                                                         |

## Anatomia e layout

- **Layout `SidebarChatLayout`** (full-bleed, sidebar/header intactos). Raiz da página:
  `whatsapp-theme flex min-h-0 w-full flex-1 flex-col overflow-hidden bg-[var(--wa-panel)]` — altura
  por `flex-1 min-h-0`, nunca `h-[calc(100dvh-…)]`.
- **Desktop (≥md):** lista `md:w-[360px] lg:w-[400px]` + janela `flex-1`, lado a lado.
- **Mobile (<md):** UMA das duas visões por vez (`mobileView: "list" | "chat"`), trocada por CSS
  (`hidden md:flex` nos dois painéis — nunca `useIsMobile()`); selecionar conversa → `"chat"`, botão
  voltar do header → `"list"`. `MobileTabBar` (Conversas | Chat, badge de não-lidas, `safe-area`
  inferior) fecha a tela; "Chat" fica `disabled` sem conversa selecionada.
- **Estado de seleção:** `selectedContactId` em `useState` (efêmero); `scope` (`mine|all`) e
  `userId` (filtro de atendente, só com `read_all`) na **URL**; busca com debounce (250ms) em
  state local. O badge de não-lidas só zera DEPOIS que o `GET …/messages` deu certo
  (`useMarkReadAfterFetch` → `useMarkConversationReadOptimistic`; ver "Marcar como lida" abaixo).
- **Seletor de escopo** ("Minhas / Todas / Conversas de <pessoa>", só com `read_all`): NÃO é `Select`
  (decisão 2026-10-09: a equipe cresce). `ConversationScopePicker` = Popover modal + `Command`
  (`shouldFilter={false}`): busca no topo (sem acento), "Minhas"/"Todas" fixas primeiro, membros em ordem
  alfabética pt-BR (`localeCompare("pt-BR",{sensitivity:"base"})`, nome → e-mail) e rolagem incremental
  (lotes de 20 + `useInfiniteScrollSentinel` + "Carregar mais"). A rota de membros não é paginada → ordena/
  filtra/pagina no cliente; se virar `PagedResponse` com `search`/`sort`, trocar para `EntityPicker`.
  Contrato `onChange({scope, userId})` inalterado.
- **Lista:** scroll infinito de 20 (`useInfiniteQuery` + `useInfiniteScrollSentinel` + "Carregar mais"; sem `IntersectionObserver`, ver `list-screen.md`), estado da
  conversa em badge (IA · atendente · Finalizada), prévia por tipo de mídia, hora relativa.
- **Janela:** header (estado, atribuição, menu de transferência quando `canManage`), `WindowBanner`
  (aviso a ≤3h do fim da janela de 24h, vermelho quando expirou — envio livre bloqueado, só
  template), timeline (`DaySeparator`, `EventCard` = divisor de transição de estado entre as bolhas,
  não item de auditoria), `Composer` (texto, anexo com prévia, áudio por `MediaRecorder`; **anexo sem
  texto é mensagem válida**, ver `file-upload.md`).
- **Separador de dia** ("Hoje"/"Ontem"/data) vem de `lib/whatsapp/day-dividers.ts`
  (`computeDayDividerFlags`) e vale para TODA linha da timeline — mensagem, álbum E `EventCard`.
  Só dispara quando o dia AVANÇA (a timeline mistura por id, não estritamente por hora). Bug
  2026-10-23: evento (SLA, transferência, "Conversa iniciada") não ganhava separador mas contava
  como "dia anterior", e o "Hoje" sumia quando o dia começava com um alerta de SLA.
  A timeline é renderizada em UMA `<section>` por dia (`groupRowsIntoDaySections`) com o
  `DaySeparator` `sticky top-0` dentro dela (decisão do usuário 2026-10-23, como no WhatsApp): o dia
  atual fica fixo no topo ao rolar e o separador do dia seguinte o empurra para fora. Separador fora
  da seção (dentro do wrapper de cada bolha) não fica fixo — o sticky não sai do próprio pai.
  A `key` da `<section>` é o DIA (`dayKey`), nunca o `startIso` da 1ª linha (ver "Timeline paginada").
- **Papéis de leitura** (`accessRole`: `read_all | assigned | historic`): `read_all`/`historic` leem e
  **não escrevem**; cada botão pergunta pela permissão que o backend cobra (`whatsapp:read_all`,
  `whatsapp:manage`), não por "é gestor".
- **Sem filas/transferência (nexarena):** não monte `useTransferConversationToQueue`/menu de equipe;
  o resto (lista, janela, composer, SSE) é idêntico.

## Tempo real — SSE keyed por ORG, não por contato ativo

```ts
useWhatsAppStream(orgId); // deps do effect: [accessToken, auth, queryClient, orgId] — NUNCA o contato aberto
```

**O bug do emporion (corrigir ao alinhar):** `useWhatsAppStream(activeContactId)` colocava o contato
aberto nas deps do `useEffect`. Cada clique na lista **derrubava e reabria o SSE**, e como não há
replay, os eventos da janela de reconexão se perdiam (mensagem nova que só aparece no próximo refetch). O
handler **não precisa** saber a conversa ativa: ele invalida `["whatsapp","conversations"]` e
`["whatsapp","messages", payload.contactId]` com o `contactId` do próprio evento, o que já cobre a
conversa aberta.

Invariantes do stream (todas já no canônico — não remova ao adaptar):

- **Resposta SSE do backend com `Cache-Control: no-cache, no-transform` + `X-Accel-Buffering: no`**
  (vale para TODO `text/event-stream`: inbox, chat de agente, quadro de pedidos). Sem o
  `no-transform` a **Cloudflare** comprime e bufferiza o stream: o nginx entrega os heartbeats, o
  browser não recebe nada, a conexão cai em ~125s e a tela "só atualiza com F5" (Kailos prod,
  2026-10-09). Diagnóstico: `body_bytes_sent` crescendo no log do nginx + nenhum evento no browser.
- **O nginx do app repassa o `X-Accel-Buffering`** (`proxy_pass_header X-Accel-Buffering;` em
  `config/nginx/snippets/api-proxy-pass.conf`). O nginx consome os headers `X-Accel-*` por
  default; em `INGRESS_MODE=gateway` o gateway central é OUTRO nginx com buffering ligado e, sem
  o header, segura o SSE inteiro até a conexão cair (~125s). Foi a causa real do "só atualiza com
  F5" no Kailos prod (2026-10-09) — o `no-transform` sozinho não resolveu. Local (loopback) não
  tem gateway e por isso funciona. Teste: stream direto em `http://<app>-nginx` entrega na hora;
  pelo domínio público, nada até ~125s.
- **Ressincroniza ao reconectar:** não há replay, então a cada reabertura (menos a primeira) o loop
  invalida `["whatsapp","conversations"]` e `["whatsapp","messages"]` — o que aconteceu com o
  stream fora do ar só aparece via REST (`onReconnect` do `useReconnectingStream` no emporion; loop
  inline no kailos).

- **Um stream por org**, aberto com `?org_id=` explícito. Sem isso o backend adivinha o primeiro
  vínculo e quem tem duas lojas via a caixa de uma com eventos da outra.
- **O evento é SINAL, não conteúdo** (`WhatsAppMessageSignal { contactId, conversationId }`): o
  stream diz "mudou algo na conversa X" e o REST (gateado por permissão) entrega o dado. Nunca
  carregar o texto no evento.
- **`fetch` + `ReadableStream` com `Authorization`** (EventSource não manda header); frames
  `data:` separados por `\n\n`, heartbeat `:` ignorado, chaves normalizadas p/ camelCase.
- **Token reativo:** `useSyncExternalStore(subscribeAccessToken, getAccessToken)` nas deps — rotação
  de token (local ou de outra aba) reabre o stream com o token novo; cobre o cold-load em que o
  token só chega depois do mount.
- **Reconexão:** loop `while (!closed)` com espera de 2s; falha **401/403** → `auth.refreshToken()`
  (single-flight, mesmo lock do `ApiClient`) e reconecta; refresh que também dá 401/403 = sessão
  morta → para (a dep reativa reabre quando houver login). O `status` viaja no erro justamente
  para o chamador distinguir "token expirou" de "backend caiu".
- **Cleanup:** `AbortController.abort()` + `closed = true` no return do effect.

## Timeline paginada — a mais nova primeiro, antigas por `before` (frota, 2026-12-02)

Incidente de prod 2026-12-02 (kailos): `GET /whatsapp/conversations/{contact_id}/messages` lia
`ORDER BY m.id ASC LIMIT 200` = as 200 mais ANTIGAS. Numa conversa de 211 mensagens a resposta nova do
vendedor aparecia na prévia da lista e não na janela. O nexarena tinha a outra forma do mesmo erro:
`limit` crescendo 20→40→60 (refaz tudo a cada rolagem e daria 422 depois de 200). Contrato único:

**Endpoint** (SQL, índice e janela dos eventos → gate `database` → `list-pagination.md`, "Timeline por
keyset `before`"): `GET …/messages?before=<id>&limit=50` (máx. 200) devolve as `limit` mais novas com
`id < before`, em ordem ASCENDENTE, + `has_more_before`. Sem offset, sem total. Os `events` vêm na
mesma página, pela mesma janela de ids. Só a página 1 (sem `before`) traz o cabeçalho (`conversation`
com SLA, `conversation_item`) e marca lida; página antiga devolve os dois `null` e não tem efeito colateral.

**Cache e hook** (`useWhatsAppMessages`):

- `useInfiniteQuery` com `initialPageParam: null` e
  `getNextPageParam: (page) => (page.hasMoreBefore ? page.items[0]?.id : undefined)`. O cache guarda
  `pages` da mais nova para a mais antiga, cada uma ascendente.
- `flattenChatPages` devolve o MESMO shape de antes (cabeçalho de `pages[0]`, `items`/`events` do mais
  antigo ao mais novo, `hasMoreBefore` da página mais antiga): janela, mark-read e merge otimista não
  mudam. O hook expõe `hasOlder`/`isFetchingOlder`/`isRefreshing`/`fetchOlder`.
- **`fetchOlder` = `fetchNextPage({ cancelRefetch: false })`** e a tela trava botão e sentinela
  enquanto `isRefreshing` (`isFetching && !isFetchingNextPage`). O default do TanStack CANCELA o
  refetch do SSE em voo e monta a página antiga sobre as páginas velhas: a mensagem nova sumia da
  janela até o próximo sinal (revisão independente 2026-12-02; teste
  `hooks/__tests__/whatsapp-message-pages-refetch.test.tsx`).
- Toda escrita direta no cache mira `pages[0]`: `stageOptimisticSend` lê dela, `appendSentMessage`
  anexa nela (sem duplicar um id que qualquer página já tenha). `setQueryData` com o shape antigo quebra.
- Invalidação do SSE por prefixo continua igual: o TanStack v5 refaz todas as páginas carregadas em
  sequência e re-deriva cada cursor da página mais nova recém-lida, então mensagem nova desloca a janela
  sem buraco nem duplicata. Custo aceito: N GETs por invalidação (N = páginas abertas).

**Tela** (`ChatTimeline`):

- Topo: `useScrollTopSentinel` (`hooks/useInfiniteList.ts`, espelho do `useInfiniteScrollSentinel`:
  listener de scroll do `document` em capture, tolerância de 24px, sem `IntersectionObserver`) num
  wrapper que contém o botão "Carregar mensagens anteriores", renderizado sempre que `hasOlder` —
  conversa que não enche a tela nunca dispara scroll.
- **Rolagem = `useChatScrollPosition`** (`hooks/`, cópia byte-idêntica de
  `references/use-chat-scroll-position.ts` nos 3 apps com inbox). Cada linha vai num
  `<div key data-row-key>`; o scroller tem `onScroll={handleScroll}` e `[overflow-anchor:none]`.
  - Gruda no fim SÓ quando troca a conversa, quando a pessoa estava a ≤ 80px do fim, ou quando a linha
    mais nova é o envio otimista dela (`tmp_`). A chave da mais nova inclui a ÚLTIMA foto do álbum.
  - Fora disso, a **âncora de leitura** (1ª linha visível + distância ao topo) mantém a linha lida no
    lugar: cobre página antiga entrando por cima E o refetch do SSE que desloca a janela (entra 1 linha
    embaixo, a mais antiga sai em cima). Mensagem nova vira o botão "Novas mensagens" (sticky, altura
    zero), nunca um pulo para o fim.
  - `overflow-anchor: none` é obrigatório: a ancoragem nativa do Chrome compensaria de novo (pulo
    duplo); o Safari não tem ancoragem, então só a manual vale nos dois.
  - Nunca rolar por `timeline.length` nem por `scrollHeight` guardado antes do pedido (o desenho
    anterior, trocado na revisão de 2026-12-02).
- `<section>` de dia com `key={section.dayKey}` (dia local), nunca `startIso`: no prepend a 1ª linha
  do dia muda e toda bolha/imagem remontaria.
- Item de outra fonte (ligações, lista própria) mais antigo que a mensagem mais antiga carregada fica
  oculto enquanto `hasOlder` (`callsInLoadedRange`), senão empilha no topo.

**Canônico (kailos):** backend `services/portals/whatsapp/chat_timeline_page.py`,
`whatsapp_message_repository.list_chat_page_by_contact`, `routes/whatsapp/chat.py#list_messages`,
teste `tests/whatsapp/test_chat_message_pages.py`; frontend `lib/whatsapp/message-pages.ts`,
`hooks/useWhatsAppChat.ts`, `hooks/useInfiniteList.ts`, `hooks/useChatScrollPosition.ts`,
`components/whatsapp/ChatTimeline.tsx`, `lib/whatsapp/day-dividers.ts`, testes
`message-pages.test.ts`, `ChatTimeline.paging.test.tsx` e `whatsapp-message-pages-refetch.test.tsx`.
Emporion = mesmo código; nexarena troca o `limit` crescente por este contrato.

## Envio otimista

`useWhatsAppSend`: `onMutate` cria bolha `tmp_<uuid>` (`status: "pending"`) no store otimista
(a key do cache usa o MESMO `orgId` da query, senão a bolha nasce sem conversa); `onError` marca
`failed` (a bolha fica para **retry** via `useRetryFailedMessage`); `onSuccess` grava a mensagem real
em `pages[0]` do cache paginado (`appendSentMessage`), remove a tmp e invalida mensagens + conversas. `useWhatsAppMessages` mescla servidor + tmp (mesma direção, mesmo
texto, `createdAt` ≤ 60s) para a invalidação do SSE não apagar a bolha antes da resposta.

**Reconciliação por `client_id` (kailos, prod 2026-10-19):** a janela de ≤ 60 s acima duplicava/trocava
bolhas (dois áudios iguais, resposta lenta). O envio gera um `clientId` (uuid), manda no POST como
campo do form e o backend devolve em `metadata.client_id`; o merge casa otimista↔servidor POR ID
(exato). Janela de tempo só como fallback para mensagem sem `client_id`.
**Ordem no áudio:** crie a bolha otimista ANTES de `voice.finish()` (que espera o encode e a
bolha ficava atrasada). **Duração:** o `<audio>` de blob WebM (Chrome) reporta `Infinity`/`NaN`; use
`mediaDurationSeconds` (segundos gravados, enviado e persistido) quando `duration` não é finita.
**Extensão do arquivo** derivada do mime gravado (iPhone grava `audio/mp4`, não `.webm`).

## Ticks de status — nunca regridem (kailos, 2026-10-09)

Os webhooks de status da Meta chegam **fora de ordem** e às vezes **antes** de a linha da mensagem
existir (a resposta do envio ainda não voltou). Três regras, no backend:

- **Monotônico:** `sent < delivered < read`; o UPDATE só avança (rank no SQL), nunca volta de lido
  para entregue.
- **Propagação:** lido/entregue numa mensagem vale para as **anteriores** enviadas ao mesmo contato
  (o WhatsApp só manda o status da última que o cliente viu).
- **Status sem linha:** vai para o Valkey (`cache:whatsapp:wa_status:{wamid}`, TTL 120s, guarda o
  maior rank) e é aplicado logo depois do `create_outbound`, com a mesma propagação.

Canônico: kailos `whatsapp_message_repository.apply_status` + `cache.stash_unmatched_status`/
`pop_stashed_status` + teste `tests/whatsapp/test_message_status_ticks.py`.

## Cabeçalho da lista = UMA linha (kailos + emporion, 2026-11-30)

O topo antigo (faixa "N perguntas" + título + seletor de dono + busca + chips Minhas/Sem dono/Não
lidas + selects de campanha/resposta) comia ~40% do celular. Padrão: **`InboxFilterBar`**
(`references/whatsapp-inbox-filters.tsx`, copiada byte a byte para `components/whatsapp/InboxFilterBar.tsx`).

- **Linha única:** `[busca] [Filtros ⓝ] [slot extra ⓝ]` (kailos: botão "Perguntas" do CRM com badge).
  Sem título "Conversas" (o header da página já diz WhatsApp); a dica de atalhos vai no `title` da busca.
- **Chips:** só com filtro aplicado, uma linha rolável de chips removíveis ("Paulo César ×", "Não lidas ×",
  "Campanha X ×"). Remover = navegar com aquela chave limpa.
- **Dialog (`FormDialog` sm, Limpar/Aplicar):** dono (lista pesquisável inline, nunca popover aninhado),
  "Não lidas" e campanha + resposta. O rascunho vive no wrapper do app; Aplicar grava na URL.
- **Estado continua na URL** (`validateSearch`); contagem e chips são derivados dela, sem estado paralelo.
- Apresentacional e agnóstico: cada app monta seus chips/rascunho (o `ChatSidebar` diverge). `InboxBadgeButton`
  (ícone + badge, mesmo desenho do filtro do `ListToolbar`) é exportado para o slot extra.
- **Kailos "Perguntas":** `CrmTopStrip` virou o botão com badge (escalação + perguntas pendentes) que abre
  um Dialog com as listas; `?crmq=` abre o dialog e destaca a pergunta; o `OnboardingBalloon` ancora no botão.
  Some quando não há escalação nem pergunta. `?crmq=` é de uso único: fechar o dialog limpa o param
  (senão todo F5 reabre) e `handleSelect` não o carrega para a conversa. Escalação não aberta = pontinho
  (`isNew`) no botão. Botões de resposta da pergunta = `ActionRow` (>3 opções: 2 + ⋮).
- Mesmo layout no celular e no desktop; nexarena já é 1 linha e não muda.

### Filtros do inbox: onde mora cada um (padrões de tela 2026-12-01)

| Filtro | Onde | URL |
| ------ | ---- | --- |
| Busca | prop `search` da barra (o `ChatSearchInput` do app), sempre visível | param de busca do app |
| Dono (Minhas / Sem dono / atendente) | `children` do dialog, 1º bloco | `scope`, `userId` |
| Não lidas | `children` do dialog | param do app |
| Campanha + Resposta | `children` do dialog (`ConversationCampaignFilter`, só com a permissão) | `campaign`, `reply` |

`InboxFilterBar` só desenha barra, chips e a casca do dialog; os controles são `children` do wrapper
do app (não existem como props). Regras dos controles:

- **A lista de dono é um radiogroup de verdade:** contêiner `role="radiogroup"` com nome acessível,
  cada opção `role="radio"` + `aria-checked`, **roving tabIndex** (uma única parada de Tab, na
  opção marcada) e setas ↑/↓ (←/→) que movem o foco E selecionam. Lista de botões soltos com N
  paradas de Tab é achado.
- **Vazio com filtro nomeia o filtro:** lista de conversas vazia por causa de um filtro mostra
  "Nenhuma conversa de <dono>" (ou o filtro ativo equivalente) + ação "Limpar filtro"; o vazio
  genérico ("Nenhuma conversa") só sem filtro aplicado (`feedback-states.md`).
- **Cor só por token:** `var(--wa-*)` ou semântico shadcn nos controles, chips e vazio; nunca
  `text-white`/cor crua (§Tema).

## Filtro da caixa lembrado por loja (kailos, 2026-10-09)

O escopo/atendente escolhido (`scope`, `userId`) é salvo em localStorage **por org** e aplicado no
`beforeLoad` da rota quando a URL chega sem filtro (a URL segue sendo a fonte de verdade; o lembrete
só preenche o vazio). Canônico: `lib/whatsapp/chat-filter-preference.ts`. O helper de teste de
route-guards precisa passar `search` ao `beforeLoad`. Só grave a preferência quando o DONO mudou
(2026-11-30): tirar o chip de campanha de um link `?scope=all&campaign=…` não pode virar "Todas" para sempre.

## Filtro por campanha e por resposta (kailos 33f6758 + emporion, 2026-10-30)

Pedido do usuário: navegar as conversas de uma campanha. `ConversationCampaignFilter` dentro do dialog
de Filtros (desde 2026-11-30; antes ficava no topo da lista), só para quem tem a permissão de campanha (o backend devolve 403 sem ela): "Campanha" (todas +
as 100 mais recentes) e, com uma escolhida, "Resposta" (cada botão do template / "Sem resposta" =
`__none__`). Mora na URL (`campaign`, `reply`) para o "Ver conversas" do detalhe da campanha abrir a
caixa já filtrada; trocar a campanha zera a resposta. Um campo por linha, largura toda, sob a legenda "Campanha" (no dialog de Filtros todo filtro ocupa a largura do corpo; as "duas colunas numa linha" de 2026-10-30 eram do topo da lista e saíram em 2026-12-01); o filtro aplicado aparece como chip "Campanha X ×" (e "Resposta ×").
Backend: `GET /whatsapp/conversations?campaign_id=&campaign_reply=` (`campaign_reply` sem
`campaign_id` = 400; campanha de outra org = lista vazia). Comportamento por botão: gate
`integrations` → `whatsapp-campaigns.md` §3b.

## Conversa que mudou de dono = estado, nunca erro (kailos, 2026-11-27)

Com rodízio a conversa troca de vendedor a cada poucos minutos; quem ainda a tinha aberta (ou chegou
por notificação/recentes) tomava 403 "Você não tem acesso às conversas deste contato" em mensagens,
histórico, ligações e atendimento (Promocar: 23 toasts em 14 dias). Agora:
- backend responde 403 com `code` `conversation_not_yours` + `details.assigned_user_name`
  (`ForbiddenWithCodeError`) e `attendance_not_yours` no atendimento do CRM;
- `lib/api/conversation-access-errors.ts` converte EXATAMENTE esses códigos em dado neutro
  (`noAccess`) nos hooks de mensagens/histórico/ligações/atendimento; as queries dependentes só rodam
  depois que as mensagens responderam sem `noAccess`;
- `ChatWindow` mostra "Esta conversa passou para {nome}" (neutro em gênero), sem composer, com voltar
  no celular; corrida no envio vira aviso informativo e a `MutationCache` só pula esse código;
- qualquer OUTRO 403 continua no toast global (regra "403 em leitura = gate esquecido").

## EventCard e contador do rodízio (kailos, 2026-10-09)

- Hora do `EventCard` **com segundos** (transições no mesmo minuto ficavam ambíguas).
- Handoff da IA mostra **por que** aquele atendente: `routing` no metadata do evento
  (`explicit_seller` "cliente pediu por ele" · `preferred` "atendente de sempre" · `rotation` "rodízio";
  o kailos tem também `sold_by` "vendeu o carro").
- **Contador no header da conversa** (só com equipes/SLA): o endpoint de mensagens devolve
  `sla_deadline_at` (instante projetado do próximo rodízio, `add_business_seconds` espelhando as regras
  do cron) e `sla_paused_until` (reabertura, quando a loja está fechada). Só para a conversa ABERTA —
  nunca na lista. `SlaCountdownChip` = folha memoizada com intervalo de 1s ("Passa para o próximo em
  03:12" / "Prazo pausado até 14:00" / "Transferindo…"; texto curto no celular). Lógica pura em
  `lib/whatsapp/sla-countdown.ts` (+ teste).
- **Chip `ai_wait_dismissed`** (2026-10-23, espera do cliente → `integrations` → `human-handoff-queues.md`):
  quando a IA decide que o cliente não espera resposta, o `EventCard` mostra "IA: sem resposta pendente —
  avisos pausados até o cliente escrever" + o motivo (`detail` no serializer). O contador do rodízio
  segue a MESMA definição de espera (janela 24h, `wait_dismissed_through`).
- **Chip do `EventCard` quebra linha** (`min-w-0 max-w-[calc(100%-1rem)] whitespace-normal
  break-words text-center`, divisores `min-w-4 flex-1`): `whitespace-nowrap` com "Transferido → nome
  (rodízio) (equipe) · data" saía da tela no celular (kailos, 2026-10-10).

## Fotos — álbum e visualizador (kailos, 2026-10-10)

- Imagens consecutivas viram **álbum** (`lib/whatsapp/album-grouping.ts` → `AlbumBubble`, grade 2×2
  com "+N"). A **bolha** tem a largura fixa (`w-[248px] md:w-[308px]`) e a grade é `w-full`: com a
  largura só na grade, uma legenda longa esticava a bolha até `max-w-[85%]` e sobrava espaço à direita.
  Foto única (`MessageBubble`) idem.
- `ImageViewer` (Radix Dialog cru, sem `DialogContent`) recebe `items`/`index`/`onIndexChange`: setas,
  teclado, swipe e **tira de miniaturas** embaixo como no WhatsApp (rolagem só dentro da tira, atual
  com anel e centralizada). Item único = sem tira nem setas.
- **Vídeo** (`whatsapp/bubbles/VideoBubble.tsx`, 2026-10-22): a bolha mostra SÓ o 1º quadro + play +
  duração (alvo de toque, sem `controls`), e o toque abre o player em **tela cheia** (mesma casca escura
  do `ImageViewer`: safe-area, X, baixar; `autoPlay playsInline controls`, montado só aberto). `<video
  controls>` dentro da bolha de 240px é PROIBIDO: no celular fica minúsculo e a tela cheia some no ⋮
  (relato do usuário). Quadro no iOS: `src` + `#t=0.1` (só `preload="metadata"` pinta preto); retrato
  cortado em 3:4 na bolha.
- **IA mandando fotos** (backend): preparar TODAS em paralelo (converter + `save_upload` + upload na
  Meta → `media_id`), depois enviar em rajada na ordem — só assim o WhatsApp do cliente agrupa em
  álbum; uma a uma (upload + envio por foto) chegava pingando. **Sem legenda nas fotos**: a ficha curta
  (título, km, preço) vai como texto ANTES do álbum; o comentário da IA vem depois.

## Texto com a formatação do WhatsApp (kailos, 2026-10-13)

- Corpo de mensagem e legenda de álbum renderizam por **`WhatsAppText`** (`components/whatsapp/`),
  que usa o parser puro `lib/whatsapp/whatsapp-format.ts` — o mesmo que o cliente vê no celular:
  `*negrito*`, `_itálico_`, `~tachado~`, ``` ```mono``` ```, `` `código` ``, `- `/`* ` lista,
  `1. ` numerada, `> ` citação, bloco ``` de várias linhas, links. Marcador só vale colado no texto
  e em fronteira de palavra (`2*3*4` e `a_b_c` ficam texto); URL é extraída antes (`_` de URL não
  vira itálico). Cor herda da bolha (`currentColor`). **NUNCA** `renderTextWithLinks`/texto cru.
- **IA → WhatsApp** (backend): a resposta do agente passa por `markdown_to_whatsapp`
  (`services/…/whatsapp/whatsapp_markup.py`) antes do envio — `**x**`/`__x__` → `*x*`, `~~x~~` →
  `~x~`, `# Título` → `*Título*`, `[t](url)` → `t: url`. O prompt pede a sintaxe do WhatsApp; isto é
  a rede de segurança (o WhatsApp não entende Markdown e o cliente veria os símbolos).

## Janela fechada, template e reenvio (kailos, 2026-10-14)

Pastas em `kailos/frontend/src/components/whatsapp/`. Política e travas de envio → `integrations`
(`whatsapp-campaigns.md` §3).

- **`WindowClosedFooter`** substitui o `Composer` quando a janela de 24h fechou (texto livre dá `131047`):
  aviso + botão "Enviar template" que abre **`templates/SendTemplateDialog`** (`orgId`, `contactId`,
  `defaultVehicleId?`, `defaultTemplateId?`). O dialog pede `/preview` ao backend (valores resolvidos +
  `blocking_reason`), mostra a prévia em `TemplateBubble` e só habilita enviar sem bloqueio. Sem opt-in
  abre `WhatsAppOptInDialog`. Mesmo dialog serve lista de leads e ficha do contato.
- **`TemplateBubble`** (`templates/`): prévia/bolha de template com cores semânticas shadcn (não `--wa-*`):
  foto do header (`headerImageUrl`) ou placeholder, corpo com `{{variável}}` ainda não resolvida destacada,
  rodapé e **chips de botão** (`quick_reply` / `url`). No timeline, `MessageBubble` renderiza
  `messageType: "template"` a partir de `metadata` (`headerImageUrl`, `buttons`, `templateId`, `vehicleId`).
- **`bubbles/ButtonReplyCard`**: `messageType: "button"` (toque no quick reply) = "Resposta ao botão do
  template" + `textBody`. Sem esse caso o tipo cai em placeholder (backend → `integrations/meta-invariants.md`).
- **Falha tardia + `Reenviar`:** `failureReason(message.error)` mostra `error.reason` (pt-BR, gravado pelo
  webhook de status) e, se faltar, `A Meta não entregou: <errors[0].title>`. `bubbles/ResendFailedMessage` +
  `canResendFailedMessage(message)`: só outbound com contato; **template** (com `metadata.templateId`) reabre
  `SendTemplateDialog` com o mesmo template/carro (prévia nova, mesmas travas); **texto** reenvia o mesmo
  texto (precisa de janela aberta); **mídia não** tem reenvio. A bolha falha fica como histórico; reenvio é
  mensagem nova. Falha OTIMISTA (nunca chegou ao servidor) usa o retry do store, não este botão.
- **Desbloquear contato** (anti-abuso bloqueia sozinho): no rodapé de `ChatWindowFooter`, só com
  `whatsapp:manage` (`canUnblock`), botão "Desbloquear contato" → `ConfirmDialog` explicando que o bloqueio é
  automático e pode ter pego cliente real → `useUnblockContact`.

## Transferir, linha do tempo e cabeçalho (kailos, 2026-10-09)

**Devolver à IA (2026-10-19):** botão no header quando a conversa está em atendimento humano,
atrás de `ConfirmDialog` (a IA volta a responder o cliente). Invalida conversa + mensagens.

- **Transferir** (`6c3cec1`, `37915a2`): `TransferPicker` = equipes ("próximo da vez") + pessoas A–Z com busca
  e `ConfirmDialog`. Regra espelha o backend: `showTransferButton = state !== "closed" && (canManage ||
  (canAssign && (minha || sem dono)))`; **equipe só com `manage`** (`canTransferToQueue`,
  `queue_transfer.py`); `useTransferConversationToQueue` → `POST /whatsapp/conversations/{id}/transfer-queue`, invalida
  `["whatsapp","conversations"|"messages"]`. `manage` transfere até a própria conversa (ADM não ficava
  preso nela).
- **Conversa na URL** (`?contact=`): o gesto de voltar do Android volta para a lista, não sai do app.
- **Ordem da timeline** (`ChatTimeline.buildTimeline`): mensagens por `createdAt` (desempate por id);
  eventos por id; merge por id, com a resposta da IA empurrada para antes do
  evento de transição que a segue (`senderKind === "agent"` na mesma conversa). `EventCard`: hora com
  segundos; `ROUTING_LABELS` (`explicit_seller`, `sold_by`, `preferred`, `rotation`) vira
  "Transferido → <quem> (<motivo>) (equipe)" — o destinatário, não o ator (parecia duplicado).
- **Cabeçalho mobile** estilo WhatsApp (nome + "com X", ações no ⋮; Finalizar com confirmação); sem barra
  Conversas|Chat — voltar = seta/gesto. nginx precisa de `geolocation=(self)` para o GPS (localização).

## Ações de andamento no cabeçalho (kailos canônico + emporion, decisão do usuário 2026-12-02)

O cabeçalho só tinha ações de CONVERSA (Transferir, Devolver à IA, Número de outra pessoa, Finalizar).
O que a IA registra sozinha (visita, venda, comprou em outro lugar, pedido, reclamação) ficava fora do
alcance do vendedor dentro do chat. Agora ele registra o andamento do cliente sem sair da conversa.

- **Toda ação manual é GÊMEA de uma ação da IA e grava pelo MESMO service/endpoint que a IA/CRM usa.**
  Nunca caminho paralelo (métrica e CRM divergem). Escritor que só a IA chamava ganha `actor`/`source`:
  kailos `schedule_visit_for_attendance(conn, attendance, *, actor, source, …)` em
  `services/crm/visit_scheduling.py` (IA passa `AI_ACTOR`; humano passa `"user"`/`user_actor(id)` pela
  rota `POST /organizations/{org}/crm/attendances/{id}/visits`). Efeito colateral que a IA aplica mora
  em UM lugar e vale para os dois: `close_attendance_as_lost` com motivo `comprou_outro_lugar` dá
  `ja_comprou`, igual à tool `mark_customer_already_bought`.
- **Um hook, duas superfícies:** `useConversationProgressActions(...)` em `components/whatsapp/progress/`
  devolve `{ items: { key, label, icon, disabledReason?, onSelect }[], dialogs: ReactNode }`. O
  cabeçalho desenha `items` nas duas superfícies e monta `dialogs` UMA vez; o estado de aberto é por
  ação, nunca por superfície; item de menu nunca dá `preventDefault` no `onSelect`.
- **A troca inline ↔ ⋮ segue a largura do PRÓPRIO cabeçalho** (`@container/chatheader` +
  `@4xl/chatheader`), não a da página: com lista de conversas + painel do cliente a coluna do chat tem
  ~450px mesmo em 1440px, e `@2xl/main` estourava (QA visual 2026-12-02).
  - Largo: dropdown `Registrar ▾` (ícone `LuClipboardCheck`) antes de Transferir.
  - Estreito (inclui 1440 com as colunas laterais): tudo no ⋮ "Ações da conversa", com a seção
    `DropdownMenuLabel` "Andamento do cliente" + separador ACIMA das ações de conversa.
  - Item `whitespace-nowrap pointer-coarse:min-h-9`; menu `min-w-52`.
- **Gate por item:** sem permissão = oculto; sem pré-requisito (ex.: "Sem atendimento aberto no CRM")
  = desabilitado com o motivo em `title` + `aria-description`. Kailos: atendimento aberto E
  (`crm:manage` OU dono), o mesmo do painel do cliente e do `authorize_edit` do backend.
- **Ação que encerra o atendimento** mostra "Finalizar a conversa também" (marcado por default, só
  para quem já pode finalizar a conversa) e chama o `/close` existente DEPOIS que a ação principal deu
  certo. Kailos: "Volta depois", "Não vai comprar", "Cliente comprou › Em outro lugar".
- **Reuse os dialogs que já existem** com props opcionais pequenas (`title`, `description`,
  `defaultReason`, `footerExtra`); nunca clone um dialog para mudar um texto.
- **Ação que só navega não grava:** kailos "Iniciar venda" vai para a aba Venda do carro com
  `?tab=venda&buyer=<contactId>`; o form preenche o comprador só se o rascunho não tem nenhum (nunca
  troca outro comprador; toast informativo) e depois tira o param da URL.

| App      | Item                | Grava por                                                                                           |
| -------- | ------------------- | --------------------------------------------------------------------------------------------------- |
| kailos   | Iniciar venda       | navegação (acima)                                                                                   |
| kailos   | Cliente comprou     | aqui: `PUT /vehicles/{id}/sale-buyer` em carro vendido há pouco sem comprador (também resolve a pergunta `who_bought` pendente) · do estoque → Iniciar venda · em outro lugar → perdido/`comprou_outro_lugar` |
| kailos   | Visita marcada      | `POST …/crm/attendances/{id}/visits`                                                                |
| kailos   | Volta depois        | Bolsão com data de retorno                                                                          |
| kailos   | Não vai comprar     | perdido com motivo                                                                                  |
| emporion | Novo pedido         | `POST /orgs/{org}/orders` existente, com `contact_id`/`conversation_id` provados na org             |
| emporion | Reclamação, Sugestão | POST novo nas notas do agente, mesmo repository do `_record_note` da IA                             |

Demais apps não têm inbox de vendas → não se aplica; app que ganhar inbox WhatsApp com IA que grava
registro de negócio adota o padrão.

**Verificação:** vitest com fake API por item (endpoint/corpo certos; oculto sem permissão;
desabilitado com motivo; finalizar chama `/close`) + rotas de QA visual `chat-registrar-*` em
390/820/1440 (menu aberto + um dialog aberto).

## Anexos, mural e mídia privada (kailos, 2026-10-09/13)

- **`AttachMenu`**: clipe → lista vertical no desktop (≥md) e grade de tiles redondos no celular (Popover
  largura total; sem `ui/drawer`). Opções com `accept` próprio: Documento, Fotos e vídeos (múltipla, até 30),
  **Câmera** (`capture`, só touch), Áudio; ações em diálogo: Localização (GPS atual), Pedir localização,
  Contato. Cada opção tem seu `<input>` escondido FORA do popover e o `.click()` roda síncrono no gesto.
- **Anexo grande e tetos da Meta** (2026-11-16, vídeo de 38 MB do iPhone tomava 413): o envio vai por
  `client.upload` (progresso), e arquivo > 8 MiB sobe em chunks (`file-upload.md` § Arquivo grande).
  **Vídeo** > 8 MiB: sessão → `POST /whatsapp/media/prepare` com `send {contact_id, client_id, caption,
  org_id}` (converte em background para H.264 ≤ 16 MB, bitrate pela duração; > ~5 min recusa antes) e
  **o SERVIDOR envia** ao terminar (kailos 2026-11-27: o PWA do iPhone recarregou nos ~49 s da conversão
  e o envio, que era do navegador, nunca saiu). O envio reconfere permissão + dono da conversa, passa
  por `run_idempotent` com o MESMO escopo/chave do POST normal (`whatsapp.send:{contact}` + `client_id`)
  e a falha vira mensagem `failed` visível (`outbound_send_failure.py`) com "Reenviar" pela sessão
  guardada; o cliente não consulta a sessão. A bolha otimista mostra "Enviando N%" e depois
  "Convertendo vídeo…" e é trocada pela mensagem do servidor (mesmo `client_id`) via SSE/refetch. Tetos no anexo
  (fail-fast no `Composer`): imagem 20 MB (o servidor recomprime para JPEG ≤ 5 MB da Meta), vídeo 500 MB,
  documento 100 MB (Meta), áudio 16 MB (Meta).
- **Mural/álbum** (`77a7373`, `8227a74`): seleção múltipla → faixa de miniaturas, legenda na primeira,
  envio sequencial na ordem, todas otimistas; casamento otimista↔servidor 1:1 (fotos iguais sem legenda
  apagavam o spinner das outras). Viewer: tira de miniaturas **centralizada** sob a foto, atual com anel.
- **Mensagens ricas** (`867400b`): `POST /conversations/{contact_id}/messages/rich` (location, contacts,
  location_request); recebidos: cartões `LocationCard`/`ContactsCard`/`LocationRequestCard`, `StickerBubble`
  e **reação** (`lib/whatsapp/reactions.foldReactions`: linha própria `reaction`, vence a mais recente por
  lado, `null` remove; some da lista e vira selo no canto do balão alvo). O agente recebe coordenadas/números
  (`describe_for_agent`).
- **Mídia privada** (`hooks/useAuthedMedia` + `useMessageMediaUrl`): mídia recebida é `tenant`; `<img>/<audio>/
  <video>/<a>` não mandam `Authorization` (token em memória) → `client.getBlob` e `blob:` revogado ao
  desmontar. URL absoluta pública (outbound) vai direto; preview local otimista fica até a mídia do servidor
  estar pronta (sem piscar). O `getBlob` segue o 302 do gate para URL assinada do B2 → CSP em `api-and-csp.md`.
- **Card de áudio** (`whatsapp/AudioPlayer.tsx`, 2026-10-16): igual ao WhatsApp — avatar à esquerda, play,
  ondas, e embaixo a duração à esquerda e **horário + tiques à direita na MESMA linha** (prop `meta`; o
  `MessageBubble` só omite o rodapé próprio quando o áudio não tem legenda, e o `MediaUnavailable` também
  mostra o meta). Depois que tocou, o avatar vira a pílula de **velocidade 1× → 1,5× → 2×**
  (`AUDIO_PLAYBACK_RATES`, rótulo pt-BR "1,5×"), reaplicada no `onPlay`. Usuário: "visualmente é estranho o
  horário e tick estarem fora do resto do conteúdo". Apps com player: kailos (canônico) e emporion.
- **Transcrição do áudio na bolha** (2026-10-23, kailos canônico, emporion e nexarena): todo áudio que
  chega ou sai vira tarefa `whatsapp.tasks.audio_transcribe` (Whisper via OpenRouter, single-flight por
  mensagem no Valkey — IA, tarefa e Insights nunca pagam duas vezes) e `whatsapp_messages.transcript_status`
  (`pending|done|failed`). `AudioTranscript.tsx` sob o player: `pending` = "Transcrevendo áudio…"
  (skeleton), `done` = texto sem o prefixo `(áudio transcrito)`, longo recolhe com "ver mais", `failed` =
  nada. O fim publica `message.updated` (SSE que o inbox já trata) — sem polling.

## Ligações de voz no inbox (kailos, 2026-10-27)

Fluxo, backend, push "tocando" e requisitos da Meta → gate `integrations` → `whatsapp-calling.md`.
Aqui só o que aparece dentro do inbox:

- **Marcador na timeline** (`calls/CallEventCard.tsx`): as ligações encerradas do contato
  (`GET .../whatsapp/calls/by-contact/{id}`, paginado) entram na timeline intercaladas por horário
  (ligação mais antiga que a mensagem mais antiga carregada fica oculta enquanto houver página anterior),
  no mesmo formato de chip do `EventCard`: "Ligação recebida · atendida por Fulano · 3:24" /
  "Ligação perdida" / "Ligação recusada". Ícone por status (`LuPhone`/`LuPhoneMissed`/`LuPhoneOff`).
- **Selo no cabeçalho da conversa** (`calls/ActiveCallBadge.tsx`): "Em ligação · Fulano · 01:23"
  enquanto a ligação daquele contato está em curso (vem do `active-call-store`, alimentado pelo SSE de
  ligações, não pelo do chat). O cronômetro é uma folha com intervalo próprio.
- **"Botão de ligação" no `AttachMenu`** (`CallButtonDialog.tsx`): manda `interactive.voice_call`
  (texto + rótulo do botão). Só com a janela de 24h aberta, como qualquer interactive. Serve para o
  vendedor pedir "me liga" (custa como mensagem de serviço; o ícone de ligar já está sempre visível). A bolha
  enviada é o `CallButtonCard` (texto + botão "Ligar" desenhado, sem ação no lado da loja).
- **Diálogo da ligação NÃO é do inbox**: o `CallProvider` fica montado no `SidebarShell` (toca em
  qualquer tela). O `IncomingCallDialog` é portal, então o `DialogContent` leva `whatsapp-theme` para
  as vars `--wa-*` existirem lá (sem a classe, o botão "Atender" ficava sem fundo).

## Tema — vars `--wa-*` (exceção deliberada a "sem cor crua")

O inbox imita a identidade do canal. As cores vivem **escopadas** em `.whatsapp-theme` (+ variante
`.dark`), com hex dentro da classe e `bg-[var(--wa-…)]` nos componentes: `--wa-brand`, `--wa-teal`,
`--wa-outbound-bg/fg`, `--wa-inbound-bg/fg/border`, `--wa-read-tick`, `--wa-panel` (fundo),
`--wa-panel-header/hover/active`, `--wa-day-chip-bg/fg`, `--wa-meta-fg`, `--wa-unread-bg/fg`.
Fora do escopo `.whatsapp-theme` vale a regra normal (vars semânticas shadcn). **NUNCA** hex cru
dentro de componente do inbox — sempre `var(--wa-*)`.

**Os valores derivam do tema do app** (kailos `f0f92069`, 2026-10-09; canônico = os dois blocos de
`kailos/frontend/src/index.css`): fundo, cabeçalho, hover, ativo, bolha de entrada, chip de dia e meta são
`color-mix` de `--background/--card/--muted/--accent/--border/--muted-foreground`, então o inbox segue a
paleta e o claro/escuro do app. Hex fixo SÓ na identidade do canal: verde da bolha de saída (misturado ao
fundo), tique azul `#53bdeb`, teal do envio e selo de não lidas `#008069` (branco sobre `#25d366` dá ~2:1).
Copiar os hex originais do WhatsApp (`#efeae2`, `#f0f2f5`, `#202c33`…) deixa o chat com cara de outro app —
emporion e nexarena ficaram assim até 2026-11-07.

## Marcar como lida — só depois do GET (emporion, 2026-11-13; kailos, 2026-11-16)

O backend marca a conversa lida DENTRO do `GET …/conversations/{id}/messages` — só na página 1
(sem `before`); página antiga não marca nada. Zerar o badge ao
selecionar (efeito com `selectedContactId` nas deps) escondia mensagem pendente do cliente quando o
cache estava velho ou o GET falhava. Padrão único: `hooks/useMarkReadAfterFetch.ts`
(`useMarkReadAfterFetch(contactId, messagesQuery, markRead, rerunOn?)`) — só chama `markRead` com
`isSuccess && !isFetching`, uma vez por `dataUpdatedAt`; `rerunOn` = `conversations.data`, porque o
ajuste otimista só age em itens já carregados. Teste: `hooks/__tests__/useMarkReadAfterFetch.test.ts`.
Canônico = emporion/kailos (copie os dois arquivos); notificações (`NotificationBell`,
`/notificacoes`) marcam por clique, não ao abrir — não usam este hook. Não vai no template (sem inbox).

## Anti-padrões

- **NUNCA** `activeContactId`/contato selecionado nas deps do stream (reconecta a cada clique).
- **NUNCA** polling (`refetchInterval`) no lugar do SSE (nexarena hoje faz 10s — migra; backend
  ganha o stream).
- **NUNCA** `EventSource` (sem `Authorization`) nem stream sem `org_id`.
- **NUNCA** `text/event-stream` sem `no-transform` no `Cache-Control` (Cloudflare bufferiza).
- **NUNCA** remover `proxy_pass_header X-Accel-Buffering;` do nginx do app (gateway central bufferiza).
- **NUNCA** `microphone=()` no `Permissions-Policy` do nginx (`security-headers-base.conf`): o
  composer grava áudio via `getUserMedia` e o browser recusa sem perguntar. Use `microphone=(self)`.
  Só aparece em prod — o `bun dev` não passa pelo nginx (Kailos, 2026-10-09).
- **NUNCA** conteúdo de mensagem no evento SSE; **NUNCA** `useIsMobile()` para trocar lista/chat.
- **NUNCA** `h-[calc(100dvh-Xrem)]` no chat; **NUNCA** botão de enviar desabilitado com anexo e sem texto.
- **NUNCA** `src` cru em mídia recebida (401) — `useAuthedMedia`; **NUNCA** `Reenviar` de mídia.
- **NUNCA** `markRead` num `useEffect` só com `selectedContactId` (zera badge sem o GET ter dado certo).
- **NUNCA** timeline lida com `ORDER BY … ASC LIMIT n` (mostra as n mais ANTIGAS) nem `limit` que
  cresce a cada rolagem (20→40→60: refaz tudo e bate no teto); é página por `before`.
- **NUNCA** rolar para o fim por `timeline.length`, nem `key` de seção de dia pelo horário da 1ª linha.
- **NUNCA** `fetchNextPage()` cru na timeline (cancela o refetch do SSE e a mensagem nova some), nem
  rolar para o fim quem está lendo o histórico: `useChatScrollPosition` + "Novas mensagens".
- **NUNCA** inbox próprio por app — copie o do kailos; diferença legítima é só a presença de equipes.
