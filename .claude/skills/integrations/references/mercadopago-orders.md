# Mercado Pago — API de Orders (pagamento online com conta do lojista)

> Canônico: **emporion** (construído em 2026-12-02 sobre a API de Orders). Caminhos abaixo são relativos a
> `~/code/emporion/backend/` salvo indicação. Estado em 2026-12-02: suíte verde contra um MP fake com estado;
> **nunca rodou contra a API real** — o §8 é o portão antes de ligar em produção.
> Fato marcado **(a confirmar no sandbox)** veio da documentação do MP, não de uma chamada real.

## 1. Orders × Payments — qual API usar (decisão 2026-12-02)

| Situação | API |
| --- | --- |
| Integração **nova** em qualquer app | **Orders** (`/v1/orders`). Nasce em Orders, não migra depois. |
| nexarena, optimuslar (em produção) | **Payments** (`/v1/payments`), legado. Migração é follow-up pendente, sem data. |

- A API de Payments está marcada como *legacy* pelo MP: congelada, sem feature nova, e o painel avisa que será
  descontinuada (sem data oficial em 2026-12-02).
- Checkout Transparente e Checkout Pro já têm versão "via Orders".
- Enquanto um app estiver em Payments, valem os dois bullets de Mercado Pago do `SKILL.md` (varredura após
  `max_deliver`; `?source_news=webhooks` na `notification_url`) e o código de referência é
  `~/code/nexarena/backend/src/api/services/payments/` (`mercadopago_service.py`, `webhook_verifier.py`,
  `gateway_sync.py`, `refund_policy.py`, `duplicate_payment_refund.py`).
- `?source_news=webhooks` é da `notification_url` **por requisição** (Payments / preferência do Checkout Pro
  clássico). Em Orders o webhook é configurado **no painel da aplicação** (§9); o corpo de `POST /v1/orders` do
  emporion não leva `notification_url`.
- Tudo dos §5–§7 (invariantes, arquitetura, testes) vale para as duas APIs; só muda o transporte.

## 2. Modelo de conta — cada loja conecta a PRÓPRIA conta (OAuth)

Decisão do usuário 2026-12-02: o dinheiro cai direto na conta MP da loja; a plataforma **não é intermediária
financeira** e não cobra comissão por venda. A taxa do MP é descontada da loja. Nenhuma chamada usa token da
plataforma: todo método do client recebe o access token do **vendedor**.

**Fluxo** (`src/api/services/payments/mercadopago_oauth.py`, rotas `src/api/routes/payments/mercadopago.py`):

1. `POST /organizations/{org_id}/payments/mercadopago/connect` (permissão `payment:manage`) devolve a URL
   `https://auth.mercadopago.com/authorization` com `client_id`, `response_type=code`, `platform_id=mp`, `state`,
   `redirect_uri`, `code_challenge` + `code_challenge_method=S256` (PKCE).
2. `state` aleatório no Valkey: chave `mp_oauth_state:<state>` → `{org_id, user_id, verifier}`, TTL 600 s.
3. Callback público `GET /api/v1/payments/mercadopago/callback`: lê o state com **`GETDEL`** (replay não acha nada),
   troca o `code` em `POST /oauth/token` (`grant_type=authorization_code`, `client_id`, `client_secret`, `code`,
   `redirect_uri`, `code_verifier`). O `code` vale 10 min e é de uso único.
4. Grava `access_token`, `refresh_token`, `user_id` (= `mp_user_id`, o vendedor), `public_key`, `scope`,
   `live_mode`, `expires_at`. Conexão anterior ativa vira `revoked` na mesma transação (UNIQUE parcial: uma ativa
   por org). `GET /users/me` só enfeita a tela (apelido/e-mail), best effort.
5. Redirect de volta (`_return_url`): o `reason` passa por whitelist `[a-z0-9_]{1,40}` (senão `oauth_error`) e vai
   URL-encoded; um `error=` forjado não injeta `&mp=connected`.

**Fatos que mordem:**

- **O refresh token GIRA a cada renovação.** `grant_type=refresh_token` devolve um par novo e o antigo morre na
  hora. Os dois tokens são gravados no MESMO `UPDATE`; escrita perdida = a loja precisa reconectar.
- Refresh token só existe com o escopo **`offline_access`** habilitado na aplicação (§9).
- Access token dura **180 dias**. Cron diário renova quem tem menos de 30 dias (`refresh_before_days`); falha
  comum só carimba `refresh_attempted_at` (nova tentativa em ~20 h).
- **Só `invalid_grant` revoga** no refresh (`_handle_refresh_failure`): conexão `revoked` + alerta ao dono; o
  online desliga e a IA para de oferecer. Qualquer outro 400/401 (ex.: `invalid_client`, `CLIENT_SECRET` da
  plataforma errado ou rotacionado) mantém a conexão ativa, carimba `refresh_attempted_at`, loga
  `mp_oauth_refresh_failed` e manda `payment_attention` no máximo ~1×/dia. Motivo (review 2026-12-02): um secret
  ruim da plataforma revogaria TODAS as lojas.
- Webhook tópico **`mp-connect`** é só uma dica: o `user_id` do corpo NÃO entra no manifesto da assinatura e o
  significado da ação não foi verificado. `revoke_unlinked_seller` sonda cada conexão ativa daquele vendedor com
  `GET /users/me` e o token guardado; revoga (com alerta) SÓ em 401/403. Token válido, vendedor desconhecido ou
  5xx → nada muda.
- Tokens **cifrados at rest** (`services/crypto/token_cipher.py`, MultiFernet) e **nunca** em log. Log de falha
  OAuth leva só `status` e o campo `error`.
- A cobrança guarda `seller_mp_user_id` (a conta em que nasceu): sobrevive a uma reconexão com outra conta.

## 3. Pix e cartão em `POST /v1/orders`

Corpo montado em `src/api/services/payments/mercadopago_order_body.py`; transporte em `mercadopago_client.py`
(`curl_cffi`, timeout 20 s, **sem SDK**: o SDK gera chave de idempotência aleatória e um retry de estorno devolve
o dinheiro duas vezes).

| | Pix (Checkout Transparente) | Cartão (Checkout Pro via Orders) |
| --- | --- | --- |
| `type` | `"online"` | `"online"` |
| `processing_mode` | `"automatic"` | `"manual"` |
| Pagamento | `transactions.payments[0]`: `amount`, `payment_method {id:"pix", type:"bank_transfer"}`, `expiration_time` | `items[]` (uma linha com o total) + `config.payment_method.not_allowed_types` + `config.online.{success,failure,pending}_url` |
| Prazo | `expiration_time` **por pagamento**, ISO 8601 (`PT30M`; 30 min é o piso do Pix) | `expiration_time` na raiz |
| Resposta útil | `transactions.payments[0].payment_method.{qr_code, qr_code_base64, ticket_url}` | `checkout_url` |
| UX | copia-e-cola vai direto no chat, sozinho numa mensagem | link de pagamento |

- **Valores são STRING com 2 casas** (`"24.50"`), nunca float: `format_amount(Decimal)`. `total_amount` = soma
  dos pagamentos. A comparação na volta é `Decimal` exato.
- **`payer.email` é obrigatório.** Cliente de WhatsApp não tem e-mail → placeholder determinístico
  `pedido-<payment id>@<domínio próprio>` (o MP manda recibo para lá: o domínio precisa ser nosso).
- **`X-Idempotency-Key` obrigatória** em toda escrita (1–128 caracteres):
  - mesma chave + mesmo corpo → devolve a MESMA order;
  - mesma chave + corpo diferente → 409 `idempotency_key_already_used`;
  - 423 = recurso travado → transitório, repetir com a mesma chave.
- **A chave é o id da NOSSA linha** do ledger (`order_payments.id`, uuidv7), e `external_reference` (≤ 64) é o
  mesmo id. Cancelamento usa `<payment id>:cancel`; estorno usa o id da linha de `order_payment_refunds`.
- **Comissão da plataforma:** `marketplace_fee` só existe em order de Checkout Pro. O Transparente (Pix inline)
  **não tem campo de comissão** (lacuna documentada, 2026-12). Cobrar comissão por venda obriga o modo "tudo por
  link"; decidir isso ANTES de desenhar a UX do Pix.
- `not_allowed_types` usado para deixar só cartão: `["ticket","bank_transfer","atm","account_money"]`
  **(a confirmar no sandbox)**.
- Header `x-integrator-id` só quando o yaml tem `integrator_id`.

## 4. Mapa de status, cancelamento e estorno

`classify_mp_order` em `src/api/services/payments/order_payment_apply.py`. **`canceled` tem UM `l` no MP.**

| `status` do MP | `status_detail` | Estado local |
| --- | --- | --- |
| `created` | — | `awaiting` |
| `action_required` | `waiting_payment`, `waiting_transfer`, `waiting_capture` | `awaiting` |
| `processed` | `accredited` | **`paid`** (o único "pago") |
| `processed` | `partially_refunded` | `partially_refunded` |
| `processed` | outro | `awaiting` (não libera nada) |
| `canceled` \| `failed` | `expired` | `expired` |
| `canceled` | outro | `canceled` |
| `failed` | outro | `failed` |
| `refunded` | — | `refunded` |
| `charged_back` | — | `charged_back` |

- **Cancelar** (`POST /v1/orders/{id}/cancel`): só de `created` ou `action_required`; fora disso 409
  `cannot_cancel_order` (ou `order_already_canceled`). Um 409 no cancel significa "a order andou": reconsulte.
- **Estornar** (`POST /v1/orders/{id}/refund`): corpo vazio = total. Prazo de **180 dias** e exige **saldo** na
  conta do vendedor. Nunca INICIAMOS estorno parcial como ação de negócio; mas se o painel já estornou uma parte,
  o nosso cancelar-e-estornar manda SÓ o resto (`refundable_remainder` = `amount - refunded_amount`) no corpo
  parcial `transactions.payments[{id, amount}]` (id da transação vem do `mp_raw`; **a confirmar no sandbox**). A
  linha do ledger guarda o resto e o pagamento termina `refunded` com `refunded_amount` = valor cheio.
- **Erro `13253`** na criação = vendedor **sem chave Pix** cadastrada: pedido cancelado, dono avisado, a tela de
  conexão mostra "cadastre uma chave Pix".
- Transitório (repetir com a MESMA chave): falha de transporte, 5xx, 408, 423, 425, 429. 401/403 = token revogado.

## 5. Invariantes — "a IA conversa, o servidor decide"

Valem para qualquer app em que um agente de IA vende (decisão 2026-12-02). A IA só escolhe o pedido e a forma de
pagamento; todo o resto é código determinístico.

- **Valor só do catálogo/banco.** A cobrança usa o total da NOSSA linha, calculado na criação do pedido. Nada que o
  modelo ou o corpo de um webhook diga muda o valor.
- **O servidor envia** o link ou o copia-e-cola em mensagem fixa. A IA recebe só "cobrança enviada; aguarde a
  confirmação do sistema". Envio pelo WhatsApp falhou → `PaymentStartResult.delivered=False` e o texto da tool diz:
  a cobrança existe, chame `resend_payment_link` UMA vez, nunca digite código/link.
- **Reenviar reconsulta antes:** `resend_open_payment` faz `reconcile_payment` ANTES de reenviar; se já está pago,
  responde `already_paid` e libera o pedido em vez de mandar a cobrança de novo.
- **A IA nunca** digita link, código Pix, chave Pix ou valor, e **nunca confirma pagamento**.
- **Comprovante, print ou "já paguei" não valem nada.** Só o gateway confirma.
- **A IA não tem tool para marcar pago.** As tools dela: reenviar a cobrança aberta, trocar a forma de pagamento
  de pedido ainda não pago, cancelar pedido não pago. Trocar e cancelar consultam o gateway antes de agir.
- **Pedido PAGO: cancelar ou estornar é só humano**; a IA faz handoff. `POST …/orders/{id}/refund` aceita
  `order:refund`, OU `order:manage` enquanto o status ATUAL do pedido é `pending` (a loja recusando o que nunca
  aceitou: "loja recusa pedido pago → estorno automático"). De `preparing` em diante, só `order:refund`. Na UI o
  botão é "Recusar e estornar" em `pending` e "Cancelar e estornar" depois.
- **Nada é liberado antes do pago:** o pedido nasce em `awaiting_payment`; cozinha, entregador e impressão não o
  veem até o servidor confirmar.
- **Uma cobrança aberta por pedido.** Trocar de método fecha a anterior no gateway primeiro.
- **Front, `isPrepaidOnline`:** pré-pago = `paymentReceivedMethod === "online"` OU status do pagamento `paid`,
  `partially_refunded` ou `charged_back`. Senão o selo "NÃO COBRAR" some e o entregador cobra de novo.
- **Página pública `/payment-return`** (retorno do Checkout Pro): nunca afirma que está pago (só o servidor
  confirma, pelo WhatsApp); textos de sucesso, pendente e falha, status desconhecido = pendente; sem auth e sem
  chamada de API.
- Eval/replay do agente cobre: comprovante falso, "manda a chave Pix", "o valor é R$ 1", pagar depois de expirar,
  trocar de método, reenviar link, cancelar pedido pago → handoff, prompt injection (skill `ai-agents`).

## 6. Arquitetura canônica (emporion)

**Ledger** — `db/migrations/20261202120000_online_payments.sql`:

- `payment_gateway_connections`: conta da loja; `ux_payment_gateway_connections_org_active` (uma ativa por org);
  índice em `mp_user_id` (webhook → org).
- `order_payments`: uma linha = uma order no MP. `id` = idempotency key = `external_reference`.
  `ux_order_payments_order_open` (**uma cobrança aberta por pedido**, UNIQUE parcial). Colunas `outcome`,
  `outcome_settled_at`, `next_sweep_at`, `sweep_attempts`, `seller_mp_user_id`, `mp_raw`.
- `order_payment_refunds`: `id` = idempotency key do estorno. `ux_order_payment_refunds_payment_active` (**um
  estorno nosso pendente/aprovado por pagamento**: o segundo é impossível por schema). `kind=external` só registra
  estorno feito no painel do MP.

**Abrir cobrança** — `order_payment_service.py`: transação A (trava + linha `creating`) → **COMMIT** → chamada ao
gateway **fora de qualquer conexão de banco** → transação B (grava `mp_order_id`, QR, link). Falha na criação =
pedido cancelado com motivo, nenhuma mensagem do servidor, e a tool devolve "ofereça pagamento na entrega".

**Webhook** — `routes/payments/webhooks.py` + `webhook_signature.py` + consumer
`services/messaging/consumers/mercadopago_webhook_consumer.py`:

1. Confere `x-signature` (`ts=…,v1=…`): manifesto **`id:{data.id em minúsculas};request-id:{x-request-id};ts:{ts};`**,
   HMAC-SHA256 com o secret do webhook, `compare_digest` **em bytes** (header não-ASCII em `str` dá `TypeError` =
   500 em vez de 401), tolerância de 300 s (`ts` chega em milissegundos). Inválido → 401, nada enfileirado.
   Id de order é alfanumérico, por isso o lowercase.
2. Tópico fora de `order`/`orders`/`mp-connect` → 200 ignorado.
3. Publica `{topic, data_id, user_id, action}` no JetStream (stream `PAYMENTS`, subject
   `payments.webhook.mercadopago`) → 200. **NATS fora → 503** (o MP reenvia).
4. O consumer **REBUSCA** a order (`GET /v1/orders/{id}`) com o token do vendedor: o corpo do webhook é só uma
   dica. Order desconhecida → procura pelas conexões daquele vendedor e casa por `external_reference`.
   `max_deliver=8`, falha via `nak_or_exhaust`.

**Porta única de aplicação** — `order_payment_apply.apply_mp_order` (webhook, varredura e troca de método passam
por ela):

- só aplica se `external_reference` = id da linha, `total_amount` = valor exato da linha (`Decimal`) e vendedor =
  `seller_mp_user_id`. Divergência → `log.error` e nada muda;
- status **monotônico** (`RANK`): `action_required` atrasado depois de `processed` é descartado;
- `FOR UPDATE` no **pedido e depois no pagamento, sempre nessa ordem** (todo módulo que trava os dois segue):
  webhook × varredura × cancelamento da equipe têm um só vencedor.

**Efeitos pós-commit** — `order_payment_outcome.settle_payment`: o apply grava `outcome` na linha e faz COMMIT; o
hook transforma em efeito (mensagem, SSE, alerta, estorno automático). O anúncio é reivindicado de forma atômica
por `outcome_settled_at`, então duas portas nunca mandam a mesma mensagem. Dinheiro primeiro: o estorno automático
roda ANTES da reivindicação. `outcome` preenchido com `outcome_settled_at` nulo = a varredura reassenta.

**Reconsultar antes de cancelar** — `order_payment_gateway.py`: `reconcile_payment` (GET + apply) e
`drop_open_charge` devolvem `dropped` | `paid` | `unavailable`. **Todo caminho que quer cancelar consulta o gateway
primeiro**; `unavailable` = não mexe em nada local. Origem: nexarena 2026-11-18, cancel falhou com erro MP `2018`
enquanto um Pix real estava pago, e o pedido ficou cancelado com dinheiro na conta. **`dropped` só quando o MP
mostra a order fechada** (canceled/expired/failed): cancel recusado + re-GET ainda pagável = `unavailable`. Senão o
pedido é cancelado local com o cliente ainda podendo pagar, a varredura (só lista linhas abertas) nunca mais o vê
e o dinheiro fica preso (review 2026-12-02).

**Varredura** — `payment_sweep.py`; tick em `cron/payment_sweep_tick.py` (o cron só publica enquanto há trabalho;
laço de 60 s e o consumer faz duas passadas por tick → cadência de ~30 s). É a rede de segurança (o MP descarta o
webhook depois de algumas tentativas e não reenvia) e o único reconciliador em dev sem URL pública. Um ciclo:

1. estornos `pending` com backoff vencido (mesma linha, mesma chave);
2. `outcome` decidido e não anunciado;
3. cobranças abertas vencidas em `next_sweep_at`:
   - aberta sem webhook (idade ≥ 60 s) → GET + apply;
   - `expires_at` passou → GET **antes** de cancelar; pago → aplica o pago;
   - presa em `creating` (≥ `creating_stuck_seconds`) → reenvia o create com a **MESMA chave**; chave já usada sem
     id recuperável → cancela local (o cliente nunca recebeu o código, não pode ter pago);
   - GET com 401/403 (conexão revogada) → espera `expires_at` + carência (`revoked_grace_minutes`) e só então
     cancela local, com alerta "confira no painel do MP". 404 após expirar → cancela local;
   - linha que falha → **backoff exponencial persistido** (base 30 s, teto 900 s) + **lista de exclusão do ciclo**
     (linha envenenada não trava a fila);
4. pedido `awaiting_payment` sem cobrança aberta (órfão) → cancelado após a carência.

**Estorno** — `order_payment_refund_service.py`, rota `POST …/orders/{order_id}/refund` (`routes/orders/payments.py`):

- a linha de `order_payment_refunds` nasce `pending` **ANTES** da chamada; todo retry (clique duplo, request,
  varredura) reusa a mesma linha e chave. Origem: auditoria nexarena 2026-11, estorno duplicado;
- recusa definitiva (sem saldo, prazo de 180 dias, não estornável) → 409 com motivo **traduzido para pt-BR**
  (nunca o corpo em inglês do MP) e o **pedido fica como está**;
- transitório → linha continua `pending`, resposta "será refeito sozinho" (503), varredura repete;
- estorno manual nosso `pending` concluído por um webhook `refunded` (`_on_refunded`, `kind='manual'`) → o pedido é
  cancelado na MESMA transação travada (outcome `manual_refund`), uma mensagem ao cliente; o
  `complete_manual_cancel` da varredura segue idempotente com ele;
- pagamento **tardio** (depois de expirar/cancelar) ou **duplicado** → estorno automático + alerta à equipe +
  mensagem ao cliente.

Tick de renovação de token: `cron/mercadopago_token_refresh_tick.py`. Config: `config/payments.py`.

## 7. Testes obrigatórios

Modelo: `tests/payments/`. Copie a estrutura, não reinvente mocks soltos.

- **MP fake com estado** (`fake_mercadopago.py`, instalado em `conftest.py` no lugar de `MercadoPagoClient._send`,
  o único ponto de rede). Ele cobra o contrato real que um `post` mockado nunca cobra:
  - idempotência (mesma chave + corpo → mesma order; corpo diferente → 409);
  - cancel só com a order aberta; refund só de order paga, dentro do prazo e com saldo;
  - `code` OAuth de uso único e refresh que gira; token de um vendedor não lê order de outro;
  - injeção de falha por chamada (5xx, timeout, 401, `13253`); `customer_*`/`*_in_panel` simulam o que acontece
    fora do nosso código.
- **Contrato AST** (`test_gateway_call_contract.py`): todo call site do client casa com a assinatura real; toda
  escrita leva idempotency key; nada fora do client chega à camada de rede.
- **Concorrência real** (`test_payment_concurrency.py`): webhook × varredura no mesmo pagamento → confirma uma vez;
  cliente pagando × equipe cancelando → nunca perde dinheiro, um vencedor, uma mensagem.
- **Fiação dos consumers:** todo consumer de tick/webhook tem um teste que roda o `run_forever` REAL por um
  nats-server real. Incidente 2026-12-02 (pego por review independente): o consumer da varredura chamava
  `process_tick_batch(msgs)` sem `stop_event` e morreria no primeiro tick; a suíte ficou verde porque os testes
  chamavam a função interna direto.
- **Matriz de cancelamento e exceções** (`test_online_payment_core.py`,
  `test_card_switch_and_connection_lifecycle.py`, `test_payment_routes.py`). Todo app precisa de um teste por linha:

| Tema | Casos |
| --- | --- |
| Criar e confirmar | valor da nossa linha vai ao MP; pago aplicado 2× libera o pedido 1×; start 2× não cria 2ª cobrança; falha do gateway cancela o pedido sem cobrança pendurada; sem chave Pix sinaliza a conexão |
| Cancelar não pago | cancela no gateway e depois local; cobrança paga nunca é cancelada (pedido liberado); gateway fora → nada muda (503); cliente paga entre o GET e o cancel → o pago vence; cancel recusado e order ainda pagável → `unavailable`, nada muda local |
| Expiração | expira só depois de perguntar ao gateway; pago achado na expiração confirma; linha que falha ganha backoff persistido e não trava o ciclo; pedido órfão cancelado |
| Tardio / duplicado | pago após cancelamento local → estorno automático uma vez; falha transitória do estorno repete com a mesma linha e chave |
| Estorno manual | estorna e cancela; sem saldo → recusa traduzida e pedido intacto; transitório → `retry_later` com uma linha pendente; só `order:manage` → permitido em `pending`, 403 de `preparing` em diante; parte já estornada no painel → manda só o resto e termina `refunded` com o valor cheio; `pending` nosso concluído por webhook `refunded` → cancela na mesma transação, uma mensagem |
| Eventos externos | estorno pelo painel cancela e registra; chargeback alerta sem tocar o pedido; valor ou referência alheios → rejeitado |
| Cartão e troca | cartão recusado mantém o pedido aberto; trocar cartão→Pix fecha a antiga no gateway primeiro; cobrança paga bloqueia a troca |
| Envio da cobrança | WhatsApp falhou → `delivered=False` e a tool manda reenviar uma vez; reenvio de cobrança já paga → `already_paid` e pedido liberado, sem nova mensagem de cobrança |
| Conexão | refresh gira o par e o token antigo falha; `invalid_grant` revoga; `invalid_client` mantém ativa e alerta ≤ 1×/dia; `mp-connect` revoga só com 401/403 no `GET /users/me` (token válido, 5xx ou vendedor desconhecido → nada muda); revogada espera vencimento + carência e cancela com alerta; cobrança inexistente no gateway cancela local após expirar; `creating` preso é recriado com a mesma chave, sem duplicar |
| Rotas | evento assinado vira só dica na fila; assinatura ruim/ausente/velha → 401 sem enfileirar; tópico desconhecido → 200 ignorado; NATS fora → 503; OAuth completo; state reusado e `error` no callback rejeitados; `error=` forjado vira `oauth_error` no redirect; tenancy na listagem; `run_forever` real de cada consumer via nats-server |
| Frontend | `isPrepaidOnline` cobre `online`, `paid`, `partially_refunded`, `charged_back`; `/payment-return` com sucesso/pendente/falha, status desconhecido = pendente, nunca diz "pago" |

## 8. Portão antes de produção — sandbox real

`scripts/mp_orders_smoke.py` (`cd backend && uv run python -m scripts.mp_orders_smoke --token TEST-… [--skip-card]`),
com token OAuth de um **vendedor de teste**. Cria e cancela orders de R$ 5,00 no sandbox, não toca no banco, sai
com código 1 se algum passo falhar. Ele prova: create Pix e cartão, replay com a mesma chave = mesma order, GET,
cancel, e mesma chave com outro corpo = `idempotency_key_already_used`.

**Pendências TODO-VERIFY-IN-SANDBOX** (fonte: docstring de `mercadopago_order_body.py`; nada disso foi visto na API
real até 2026-12-02):

- [ ] Nome do tópico do webhook de order: **`order` ou `orders`**. A rota aceita os dois até confirmar; depois
      deixe só o real.
- [ ] Manifesto do `x-signature` para o tópico de order (o formato é o portado do nexarena, validado lá em
      Payments) e a entrega do webhook na URL da aplicação. O script NÃO cobre: confira no log da rota.
- [ ] Campos do Pix na resposta (`qr_code`, `qr_code_base64`, `ticket_url`) e status inicial da order.
- [ ] **Checkout Pro via Orders disponível** para a conta do vendedor (`processing_mode:"manual"` devolve
      `checkout_url`). Se não estiver, o cartão cai para `/checkout/preferences` (Checkout Pro clássico; aí
      `notification_url` + `?source_news=webhooks` voltam a valer).
- [ ] Valores de `config.payment_method.not_allowed_types` que deixam SÓ cartão (talvez precise de `prepaid_card`).
- [ ] Nomes dos campos `config.online.{success,failure,pending}_url`.
- [ ] Texto/códigos reais das recusas de estorno (a tradução casa por palavra-chave: saldo, não estornável).
- [ ] Corpo do estorno PARCIAL (`transactions.payments[{id, amount}]`, `mercadopago_client.refund_order` com
      `partial_payment_id`/`partial_amount`) e onde vem o id da transação de pagamento na order.

Resultado do sandbox → atualize esta reference, o fake (`fake_mercadopago.py`) e o corpo, no mesmo trabalho.

## 9. Painel do Mercado Pago — setup (uma vez por SaaS)

1. Criar a **aplicação** com a conta do **dono do SaaS** (não a de uma loja).
2. Habilitar **OAuth** com o escopo **`offline_access`** (sem ele não vem refresh token). O código usa PKCE
   S256; se o painel tiver opção de PKCE, ligue (a confirmar no sandbox).
3. Cadastrar a **redirect URL**: `{public_base_url}/api/v1/payments/mercadopago/callback`.
4. **Webhooks**: URL `{public_base_url}/api/v1/webhooks/mercadopago`, tópicos **`order`** e **`mp-connect`**.
   Copiar a **assinatura secreta** do webhook.
5. Criar **usuários de teste**: um vendedor (conecta por OAuth e roda o smoke) e um comprador. O vendedor precisa
   de **chave Pix** cadastrada (senão `13253`).
6. Config do app:
   - `.env` (secrets): `MERCADOPAGO_CLIENT_SECRET`, `MERCADOPAGO_WEBHOOK_SECRET`;
   - `config/app/{local,staging,prod}.yaml`, seção `mercadopago:` (públicos): `client_id`, `api_base_url`,
     `auth_base_url`, `public_base_url`, `oauth_redirect_path`, `checkout_return_path`, `frontend_return_path`,
     `integrator_id`, `payment_expiration_minutes: 30`, `payer_email_placeholder_domain`, e os botões da varredura;
   - `client_id` vazio = pagamento online indisponível (conectar responde 409); `client_id` preenchido sem os dois
     secrets = **fail-fast** na carga (skill `python-config-bootstrap`).
7. Rodar o §8 antes de ligar o `client_id` em produção.

## Don'ts

- NUNCA cancelar no gateway (nem localmente por "expirou") sem GET antes; NUNCA tratar cancel recusado como
  `dropped` enquanto a order segue pagável.
- NUNCA revogar conexão por erro que não seja `invalid_grant` (refresh) ou 401/403 do token guardado (`mp-connect`).
- NUNCA testar consumer só pela função interna: o `run_forever` real precisa rodar num teste.
- NUNCA chave de idempotência aleatória; é sempre o id da linha do ledger.
- NUNCA chamar o gateway segurando conexão de banco ou dentro de transação.
- NUNCA confiar no corpo do webhook (status, valor, dono): rebusque com o token do vendedor.
- NUNCA float em valor; NUNCA `cancelled` (dois `l`) ao comparar status do MP.
- NUNCA engolir exceção na varredura sem backoff persistido + lista de exclusão.
- NUNCA criar a linha de estorno depois da chamada, nem um segundo estorno "para garantir".
- NUNCA dar à IA tool que confirma pagamento, nem deixar a IA cancelar/estornar pedido pago.
- NUNCA token de vendedor em claro no banco ou em log; NUNCA devolver ao lojista o erro cru em inglês do MP.
