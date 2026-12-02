---
name: integrations
description: PORTÃO obrigatório de integrações com plataformas externas (hoje Meta — Facebook Login for Business, WhatsApp Business Cloud API, Instagram Graph; e Mercado Pago — API de Orders, OAuth da conta do lojista, Pix/Checkout Pro, webhook de pagamento, estorno, varredura de pagamentos; depois Stripe). INVOCAR ANTES de criar/alterar QUALQUER integração — `/webhooks/meta/{deauthorize,data-deletion}` ou `/webhooks/whatsapp`, `FB.login`/Embedded Signup e exchange de `code`, HMAC de webhook (`signed_request`, `X-Hub-Signature-256`), `facebook_user_id` em `portal_connections`, `META_APP_SECRET`/`WHATSAPP_WEBHOOK_VERIFY_TOKEN`/`meta_app_id`/`meta_es_config_id`. INVOCAR TAMBÉM para ENVIO de mensagem e política de plataforma — janela de 24h, templates, campanha/disparo em massa, opt-in/opt-out, quality rating e teto do número, CUSTO por mensagem (`pricing` do webhook de status, `whatsapp_message_charges`, teto mensal de campanha), LIGAÇÕES DE VOZ do WhatsApp (Calling API, webhook `calls`, WebRTC, `pre_accept`/`accept`), App Review, prompt de agente de IA que fala com cliente final (disclosure), e ORDEM/PRONTIDÃO do setup WhatsApp + IA (`setup-readiness`, atendente sem linha). Checklist de invariantes (1 Meta App por SaaS, HMAC com `compare_digest`, webhook 200 em <10s, opt-in e janela de 24h, nada de segredo em log) + roteia pras references. NÃO confundir com o gate `auth` (login do usuário) — aqui é SaaS↔plataforma externa.
---

# Integrations — O Portão (plataformas externas)

Ponto de entrada único de integração com terceiros. **NUNCA toque numa integração externa sem
passar por aqui.** Distinto do gate `auth` (que é login do usuário no SaaS): aqui o SaaS é cliente
de uma plataforma externa (Meta hoje). Os invariantes vivem nas references; a implementação completa
também.

## Checklist (em ordem; desça o que a tarefa exige)

- [ ] **1. Invariantes da plataforma** — 1 Meta App por SaaS, separação `.env` (2 secrets) vs yaml
  (públicos), tabela canônica de endpoints de webhook, regra 200<10s (503 se o enfileiramento falha),
  `facebook_user_id` obrigatório, pipeline WhatsApp (mídia, ticks, opt-out por botão, SSE, ES só-`code`),
  Don'ts → **`references/meta-invariants.md`** (leitura curta, sempre primeiro em trabalho Meta).
- [ ] **2. Implementação Meta** — runbook de código: Settings pydantic, WhatsApp client (exchange ES,
  get_facebook_user_id, subscribe, register), endpoint `/embedded-signup`, `decode_signed_request`,
  webhooks Deauth/Data-Deletion, `X-Hub-Signature-256`, botão `FB.login` no front, data-deletion page,
  smoke test, troubleshooting → **`references/meta-app-setup.md`**.
- [ ] **3. Política de plataforma** — janela de 24h, categorias de template, opt-in/opt-out, qualidade
  e teto do número, disclosure de IA, e o que a submissão ao App Review pode declarar. OBRIGATÓRIO em
  qualquer trabalho que envie mensagem, construa disparo/campanha, mexa em prompt de agente que fala
  com cliente final, ou prepare submissão → **`references/meta-policy.md`**.
- [ ] **4. Equipes (filas humanas) e handoff do agente** — schema de `queues` (descrição, gatilhos, prazo por
  fila), FK `assigned_queue_id`, tool `handoff_to_human(queue_name, …)`, bloco `## EQUIPES DE
  ATENDIMENTO` em runtime, SLA em horário comercial + rodízio, permissões `queue:*`, UI (texto visível diz "Equipes") →
  **`references/human-handoff-queues.md`**.
  Transferências de SEGURANÇA (flood/mensagem gigante `abuse_*`, teto de gasto, manipulação
  `manipulation_suspected`) usam o mesmo caminho de handoff, com nota interna e rótulo próprio no
  inbox → skill `ai-agents` → `references/chatbot-security.md`.
- [ ] **5. Ligações de voz do WhatsApp** — webhook `calls`, SDP só no Valkey, WebRTC no navegador
  (`pre_accept`+`accept` com o MESMO SDP), lista de quem atende, push tocando, `GET /active`,
  ajustes do número (`calling.status`, `call_icon_visibility`), botão de ligação, seção
  "Ligações" → **`references/whatsapp-calling.md`**.
- [ ] **6. Telefone (com ou sem WhatsApp)** — canônico único da frota (só dígitos com DDI, celular
  BR sempre com o 9), `core/phones.py` + `lib/utils/phone.ts` + `PhoneInput` copiados do kailos,
  webhook = `canonical_phone("+" + wa_id)`, busca por `phone_lookup_variants`, migration de
  normalização por app; ENVIO para o `wa_id` que a Meta conhece (`contacts.whatsapp_wa_id` +
  `whatsapp_recipient`, canônico só sem `wa_id`) → **`references/phone-numbers.md`**.

- [ ] **7. Setup do módulo WhatsApp + IA** — ordem canônica do hub (Empresa → domínio → Membros →
  Equipes → Atendente de IA → WhatsApp Business → Templates → Ligações), prontidão única no backend
  (`GET /setup-readiness`, 409 ao conectar o número ou ligar o agente sem os passos), "inativo = sem IA"
  (sem linha / desligado / instrução em branco → nenhuma chamada de modelo para atender), atendente de
  plataforma (nexarena) → **`references/whatsapp-ai-setup.md`**.
- [ ] **8. Pagamento online (Mercado Pago)** — Orders × Payments (integração nova nasce em Orders), OAuth da
  conta do lojista (refresh que gira), Pix inline + cartão por link, idempotência pelo id da linha, mapa de
  status, "a IA conversa, o servidor decide", ledger + porta única + varredura + estorno, testes obrigatórios,
  portão de sandbox, setup do painel → **`references/mercadopago-orders.md`**.

## Invariantes não negociáveis (sempre)

- **1 Meta App por SaaS** — NUNCA compartilhar entre produtos. Mesmo App em local/staging/prod (só URL muda).
- **2 secrets em `.env`**: `META_APP_SECRET` (HMAC das 3 surfaces) + `WHATSAPP_WEBHOOK_VERIFY_TOKEN`.
  NUNCA `WHATSAPP_APP_SECRET` separado. APP_ID/ES_CONFIG_ID/Graph version são **públicos** → yaml.
- Webhook `200` em <10s (Meta faz retry indefinido); trabalho pesado → NATS JetStream (gate `infra`). O 200 só
  sai **depois** do `publish` aceito — NATS fora do ar → **`503`** para a Meta retentar (nunca 200 engolindo o erro).
- **WhatsApp inbound/status:** download de mídia com retry por `num_delivered` (trigger do agente na última
  tentativa mesmo sem arquivo); status de entrega monotônico (`sent<delivered<read<failed`) com stash Valkey
  para status que chega antes da linha; mídia outbound por `media_id`; SSE com `no-transform` +
  `X-Accel-Buffering`; Embedded Signup conecta só com `code` (descobre WABA/número, recusa ambíguo) —
  detalhe em `meta-invariants.md` § "Pipeline do WhatsApp".
- HMAC **sempre** com `hmac.compare_digest` (timing-safe) — NUNCA `==`.
- **Gravar `facebook_user_id`** em `portal_connections.metadata_extra` no Embedded Signup — sem isso
  Deauth/Data-Deletion validam HMAC mas não acham a conexão.
- NUNCA logar `signed_request`/assinatura/body bruto em prod; NUNCA marcar Pages/Ads/Catalog/Pixel/IG como `required`.
- **Token de portal SEMPRE cifrado at rest** — nunca token vivo em coluna ou JSONB legível.
- **Inbound do WhatsApp: tipo desconhecido NUNCA derruba o persist.**
  - O toque em quick-reply de template chega como `type:"button"`; ele está no CHECK de `message_type`
    e na constante Python.
  - Qualquer tipo fora da lista vira `unsupported`, com o payload cru em `metadata`.
  - Sem isso a mensagem do cliente some: sem janela reaberta, sem IA/vendedor, e o opt-out por botão
    não registra (Kailos 2026-10-15).
  - Detalhe em `meta-invariants.md`.
- **Telefone de pessoa = canônico de `core/phones.py`** em toda entrada (schema `PhoneNumber`,
  webhook `canonical_phone("+" + wa_id)`, planilha/lead) e busca por `phone_lookup_variants`. O
  `wa_id` de celular antigo vem SEM o 9 e a planilha COM: comparar o cru duplicou contato e tirou o
  template do contexto da IA (Kailos 2026-10-29). O ENVIO, ao contrário, vai para o `wa_id` cru
  que a Meta conhece (`whatsapp_recipient`): responder ao canônico deu 131030 no número de teste
  (emporion 2026-11-07). Detalhe em `phone-numbers.md`.
- **Origin de `postMessage`** (Embedded Signup): `new URL(origin).hostname` igual a `facebook.com`
  ou terminando em **`.facebook.com`** (com o ponto), `https:` — NUNCA `origin.endsWith("facebook.com")`
  cru (casa `evil-facebook.com`) e NUNCA lista fixa de 3 subdomínios (descartou o FINISH em prod,
  2026-10-09). `event.data` chega como **string JSON** (parse), e a ordem mensagem↔callback do
  `FB.login` **não é garantida** — o callback espera o desfecho (até ~5s); callback NUNCA `async`
  (o SDK rejeita).
- **Embedded Signup é v4** — `extras: { setup: {} }` e nada mais. `sessionInfoVersion` (v2) ou
  `version: "v3"` no `extras` = versão descontinuada em **15/10/2026**; `feature:
  "whatsapp_embedded_signup"` nunca foi parâmetro documentado. Em v4 a variação do fluxo
  (coexistência, Marketing Messages, CTWA) é marcada na **Configuration**, não no código — o
  `config_id` é que decide. Detalhe e o que NÃO converte sozinho → `meta-app-setup.md`.
- **Depois do FINISH, a tela NUNCA fica muda.** O `POST …/embedded-signup` leva ~25s (o
  `/register` da Meta sozinho levou ~24s, Kailos prod 2026-10-16). Durante esse tempo o
  botão recebe `connecting={connectES.isPending}`, que mostra spinner, "Ativando o número…" e
  um aviso `role="status"` ("pode levar até 1 minuto… não feche nem recarregue"). Também liga
  um `beforeunload` que pede confirmação para recarregar. Sem isso o lojista deu F5 em ~23s,
  a página voltou "Desconectado" e o número só apareceu 2s depois. É a primeira impressão do
  app. Canônico em `meta-app-setup.md` §7.

- **Rota que chama provedor externo (Meta/Google/TikTok/gateway) NUNCA segura `Depends(get_conn)` durante a chamada**:
  `Depends(get_conn_scope)` e `async with scope()` só nas fases de DB (skill `database` → `tenancy-and-writes.md` §3).
  Todo caminho que FECHA acesso (desconectar, desautorizar, desativar, liberar, apagar) libera os claims e cancela
  `agent_actions` abertas. `ad_accounts.synced_at` / `external_sources.synced_at` é o lease do cron: claim ou
  refresh de snapshot não escreve nele. Efeito de portal/fila disparado dentro de transação de rota roda só
  DEPOIS do COMMIT (lista `after_commit`).
- **Gateway de pagamento (Mercado Pago): webhook descartado após `max_deliver` NÃO é reenviado.** Todo app com
  pagamento tem varredura de pagamentos abertos que já têm id no gateway (`get_payment` + aplicar) e, se o cancel
  falhar no caminho de expiração, pergunta ao gateway o estado real. Varredura que engole exceção precisa de backoff
  persistido + lista de exclusão por ciclo (linha envenenada trava a fila). Consumer JetStream falha via
  `nak_or_exhaust` (skill `infra`). Arquitetura completa (porta única, varredura, estorno) →
  `references/mercadopago-orders.md` §6.
- **Mercado Pago: `notification_url` SEMPRE com `?source_news=webhooks`** (nexarena 2026-12-01). Sem o parâmetro,
  a mesma URL recebe o Webhook assinado (`MercadoPago WebHook v1.0`, `?data.id=…&type=payment`) e TAMBÉM o
  IPN legado (`MercadoPago Feed v2.0`, `?id=…&topic=payment`). O IPN não passa no `x-signature`: o MP toma 401 e
  reenvia, e o log enche de `mp_webhook_rejected` falso, que é o mesmo sinal de "secret errado". A aba IPN do
  painel fica vazia; nada é perdido, porque o Webhook traz o mesmo evento. Teste: o corpo do `POST /v1/payments`
  carrega a URL com o parâmetro (nexarena `test_payment_webhook_recovery.py`, optimuslar
  `test_purchase_checkout.py`). Vale para a `notification_url` por requisição da API de Payments (legado) e da
  preferência do Checkout Pro; na API de Orders o webhook é configurado no painel da aplicação →
  `references/mercadopago-orders.md` §1 e §9.
- **Consulta de terceiro por CPF** (modo carrinho): exige relacionamento aceito, responde igual para CPF
  desconhecido e não vinculado, e limita tentativas falhas por usuário.
- **Mídia que o cliente final manda no WhatsApp** é salva privada (`public=False`, visibility `tenant`) e o gate de
  arquivo exige também `conversation:read` ou `conversation:read_all` (`entity_type='whatsapp_conversation'`,
  emporion; kailos só membership). Skill `uploads-storage` §5b.

## Invariantes de política (quando o produto manda mensagem)

- **NUNCA** free-form fora da janela de 24h — fora dela, só template aprovado (a Graph recusa: `131047`).
- **NUNCA** mensagem business-initiated sem opt-in registrado com origem e evidência; flag nasce `false`.
- **NUNCA** guardrail de identidade do agente ANTES do texto configurável do tenant — é sobrescrevível.
- **NUNCA** declarar no App Review capacidade que existe no código mas não tem call site.
- Detalhe e o resto → `references/meta-policy.md`.

## References

- `references/meta-invariants.md` — invariantes Meta (App, secrets, endpoints, Don'ts) — antes era a rule always-on.
- `references/meta-app-setup.md` — runbook técnico completo (código backend + frontend, HMAC, troubleshooting).
- `references/meta-policy.md` — política de plataforma: janela 24h, categorias, opt-in/opt-out, qualidade do número, disclosure de IA, App Review.
- `references/whatsapp-campaigns.md` — template automático na chegada do lead + campanha em massa (declaração de opt-in da lista, ritmo pelo tier, pausa por qualidade, kill switch, exclusão por soft delete), criação/envio de template, classificação de erros da Meta. Canônico kailos.
- `references/whatsapp-costs.md` — custo por mensagem da Meta: captura do `pricing` no webhook de status (`whatsapp_message_charges`, 1 linha por wamid), estimativa por tarifa da config, mês da loja, franquia de serviço, teto mensal das campanhas (`cost_cap`), `campaign_charges_brl` como conta única. Canônico kailos (+ emporion), 2026-11-30.
- `references/phone-numbers.md` — telefone canônico da frota (com ou sem WhatsApp): regra, arquivos copiados do kailos (Python/TS/`PhoneInput`), entrada/busca/exibição, migration SQL de normalização do legado. Canônico kailos.
- `references/whatsapp-calling.md` — ligações de voz do WhatsApp (Calling API) atendidas no app via WebRTC: requisitos da Meta (teto ≥2K do portfólio, campo `calls` no webhook, sem coexistência), ajustes do número (só liga/desliga, ícone sempre `DEFAULT`), botão de ligação, fluxo connect→answer→terminate, lista de quem atende, push tocando (Android × iOS), seção "Ligações". Canônico kailos (v1 emporion).
- `references/whatsapp-ai-setup.md` — setup do módulo WhatsApp + IA: ordem do hub, prontidão/travas 409, "inativo = sem IA", atendente de plataforma (decisão 2026-11-07).
- `references/human-handoff-queues.md` — equipes (filas humanas) e handoff do agente de IA (schema, tool, bloco de prompt, SLA/rodízio, API, UI; "Equipes" na tela, `queue` no código).
- `references/mercadopago-orders.md` — pagamento online com Mercado Pago pela API de Orders: Orders × Payments (decisão 2026-12-02), OAuth da conta do lojista, Pix (Checkout Transparente) e cartão (Checkout Pro), idempotência, mapa de status, cancelamento/estorno, invariantes "a IA conversa, o servidor decide", arquitetura (ledger, porta única, varredura), testes obrigatórios, portão de sandbox e setup do painel. Canônico emporion.
