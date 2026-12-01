# WhatsApp — custo por mensagem (Meta) e teto mensal das campanhas

> Decisão do usuário (2026-11-30). Canônico = **kailos**, portado para **emporion** no mesmo dia.
> Vale para todo app que envia pelo WhatsApp Cloud API. Campanha em si → `whatsapp-campaigns.md`;
> política de cobrança/categorias → `meta-policy.md`.

## Por quê

A Meta cobra **por mensagem** (não mais por conversa) e só informa o que cobrou no webhook de
status. Sem capturar isso a loja descobre o gasto na fatura. Dado de prod (kailos, out–nov 2026): a
mensagem de **serviço** além da franquia grátis também é cobrada, e foto enviada pela IA é o maior
volume. O card "Custos do mês" mostra o gasto; o teto impede uma campanha de estourar o orçamento.

## Onde mora (kailos)

| Peça | Arquivo |
| --- | --- |
| Regra de custo, mês, teto | `backend/src/api/services/portals/whatsapp/costs.py` |
| Tabela `whatsapp_message_charges` | `repositories/portals/whatsapp_message_charge_repository.py`; migrations `20261130100000_whatsapp_message_charges.sql` + `20261130100100_campaign_cost_cap_pause_reason.sql` |
| Captura no webhook | `_capture_charge` em `services/portals/whatsapp/whatsapp_service.py` |
| Teto na campanha | `campaigns/campaign_service.py` (início) e `campaigns/tick.py` (cada lote) |
| Rotas | `routes/whatsapp/costs.py` (`GET /whatsapp/costs?month=YYYY-MM`, `PUT /whatsapp/costs/campaign-cap`), `POST /whatsapp/campaigns/pause-all` |
| Tarifas | `whatsapp_pricing` em `backend/config/settings.py` + `config/app/*.yaml` |
| Tela | `frontend/src/components/settings/sections/WhatsAppCostsCard.tsx` (Configurações > WhatsApp) |

## Captura — o webhook de status é a fonte

- Todo `statuses[]` passa por `_capture_charge(conn, wamid, status, status.pricing)` ANTES de
  aplicar o status. Grava `category`, `pricing.type` e `billable`.
- **Cobrada = `pricing.type == "regular"`.** `billable` foi descontinuado pela Meta no modelo por
  mensagem: só decide quando `type` vem ausente (fallback). `free_customer_service` = franquia de
  serviço; `free_entry_point` = grátis por anúncio/entrada (não conta na franquia).
- **Uma linha por wamid** (`ON CONFLICT (wa_message_id)`): o primeiro status com `pricing` vence;
  os seguintes só preenchem NULL (`COALESCE`), nunca reescrevem. `sent`/`delivered`/`read` repetem
  o mesmo `pricing`, então contar por status triplicaria.
- **Loja resolvida depois quando o status chega antes da mensagem.** O webhook só traz o wamid; a
  linha entra com `organization_id` vindo do nosso `whatsapp_messages` ou NULL, e
  `resolve_pending_organizations` preenche na leitura (janela de 3 dias; o que sobra é wamid de
  outro app). Nada de stash paralelo.
- **Captura nunca bloqueia o status.** Roda num savepoint (`async with conn.transaction()`) e
  qualquer exceção só loga `whatsapp_charge_capture_failed`. Se levantasse, o payload iria para
  retry/dead-letter e a loja perderia os tiques de entregue/lido/falhou.
- **`failed` anula** (`voided_at`): a Meta não cobra mensagem que falhou depois de precificada.
- **Origem sai de join, não é coluna:** `campaign` se o wamid está em
  `whatsapp_campaign_recipients`; senão `sender_kind` da mensagem (`agent` → `ai`, `human` →
  `seller`), resto `other`.

## Estimativa — contagem × tarifa da config

- Valor em R$ = nº de mensagens cobradas × tarifa da categoria (`marketing_brl`, `utility_brl`,
  `authentication_brl`, `service_brl`). Categoria desconhecida cai em marketing (a mais cara).
- **As tarifas são estimativas** digitadas no yaml: a Meta fatura em USD pelo rate card do país.
  Confira no rate card da Meta antes de mudar e diga "estimado" na tela. Nunca grave o R$ na linha:
  mudar a tarifa recalcula o mês inteiro.
- **Mês = calendário da LOJA** (`month_bounds_utc` com `LOCAL_TZ`), nunca o mês UTC. A coluna de
  janela é o `created_at` da cobrança.
- **Franquia de serviço:** a tela mostra "X de 1.000" (`free_service_per_number_month`, por número
  por mês) contando só `free_customer_service`. Passou disso, serviço entra como cobrado.
- O gasto de IA do mês (`monthly_spend_usd` × `usd_to_brl`) aparece ao lado só no mês corrente (o
  ledger de IA não tem número comparável para mês passado).
- `counting_since` é gravado em `organizations.settings` na primeira leitura com cobrança, para a
  tela dizer "contando desde" sem varrer o histórico.

## Teto mensal das campanhas

`organizations.settings.whatsapp_campaign_monthly_cap_brl` (ausente, lixo ou ≤ 0 = sem teto;
desligar grava `0`, porque `jsonb_set` com NULL apagaria o `settings`). Cobre **só campanhas**: o
template manual e o envio do funil não passam por ele.

- **Restante = teto − cobrado − em voo.** "Em voo" = templates de campanha enviados nas últimas
  6 h ainda sem linha de cobrança, valorados pela tarifa do template (`unpriced_campaign_sends`).
  Sem essa parte, webhook atrasado ou fila do JetStream deixam um lote furar o teto.
- **Lote ≤ `floor(restante / tarifa)`** no tick, com a maior tarifa entre o template e o de
  reserva; o restante é descontado em memória a cada campanha da mesma loja no tick.
- Restante ≤ 0 → `pause_running_of_org(..., "cost_cap")`: TODAS as campanhas da loja pausam com
  `pause_reason = cost_cap` (CHECK na migration `…100100`). Retomar com teto estourado = 409 pt-BR.
- **Início:** `assert_campaign_cap_not_reached` só quando o início é agora ou neste mês local.
  Início agendado para um mês POSTERIOR não é julgado pelo gasto deste mês; o tick julga na hora.
- **"Pausar todas"** (botão do card): `pause_all_campaigns` pausa com motivo `manual` e **grava o
  ator** no evento da campanha. Pausa automática mantém ator NULL.
- Permissões: ler o card = `portal:whatsapp`; mexer no teto e pausar = `whatsapp:campaign`. O
  servidor impõe; o front só esconde.

## Uma função para todo relatório

`campaign_charges_brl(conn, org_id, start, end)` é a ÚNICA conta de "quanto as campanhas custaram
num período" (mesma origem, mesma regra de cobrada, mesmas tarifas do card). Relatório novo
(no kailos, a Bússola) chama essa função. Reimplementar a soma em outro SQL faz dois números
diferentes para a mesma pergunta.

## Don'ts

- NUNCA tratar `billable == true` como "cobrada" quando há `pricing.type`.
- NUNCA deixar a captura de custo derrubar ou atrasar o processamento do status.
- NUNCA somar custo por evento de status (é por wamid).
- NUNCA usar mês UTC nem tarifa hardcoded no código.
- NUNCA calcular o teto só com o já cobrado (ignora o que está em voo).
