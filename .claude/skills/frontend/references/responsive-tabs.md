# Abas — um visual só, sempre com ícone, cheio → compacto → só-ícone → `Select`

> Reference do gate `frontend` (item 8g). `ui/tabs.tsx` é **widget compartilhado** (byte-idêntico
> nos 6 apps + template, `shared-widgets.json`), e `ui/section-nav.tsx` também (seções por rota,
> montado com as peças de `tabs.tsx`). Canônicos nesta pasta: `tabs.tsx`, `section-nav.tsx`,
> `tabs.test.tsx`, `tabs-shimmer.css`, `tabs-guard.test.ts`. Mudou a primitiva? Edite o canônico e rode
> `rules.py --shared-apply` + `rules.py`. Nunca edite a cópia do app.

## O visual (decisão do usuário 2026-12-01)

"Fundo transparente, sempre ícones, somente a seleção com destaque, um pouco maior, shimmer estilo
IA pensando, em todos os apps." Não existe mais `variant` (`default` cinza, `ghost`, `line` saíram).

| Parte          | Como é                                                                                    |
| -------------- | ----------------------------------------------------------------------------------------- |
| Lista          | sempre `bg-transparent`, `min-h-9`, `flex-nowrap`, `gap-1`                                 |
| Aba inativa    | ícone + rótulo em `text-muted-foreground`; hover `bg-primary/5`                            |
| Aba ativa      | pílula `bg-primary/10`, `font-semibold`, cor `--tabs-ink`                                  |
| Tipo           | `text-[0.875rem]` (era `text-xs`), ícone `size-4`, altura mínima 36px (`min-h-9`)          |
| Shimmer        | só no RÓTULO da aba ativa: faixa translúcida da cor da marca passando a cada 2,5 s         |

- **`--tabs-ink`** = `color-mix(in oklab, var(--primary) 60%, var(--foreground))`. `text-primary`
  puro reprova contraste onde a marca é clara (laranja/verde sobre branco, ~2,7:1). A mistura puxa
  a marca para a cor do texto e acompanha o tema de cada app sozinha. Não troque por `text-primary`.
- **Shimmer é CSS puro** (`styles/tabs-shimmer.css`, `@keyframes tabs-shimmer-sweep`): sem `motion`,
  sem timer. Desliga em `prefers-reduced-motion`, sem suporte a `background-clip: text` e no estilo
  "Alto contraste". O `index.css` do app importa uma vez: `@import "./styles/tabs-shimmer.css";`.
  Sem o import a aba funciona igual, só não anima (a trava cobra o import).
- **Só o ativo anima.** Nunca aplique o shimmer em aba inativa, badge ou ícone.

## API

```tsx
import { LuCamera, LuClipboardCheck, LuGlobe } from "react-icons/lu";

<Tabs value={tab} onValueChange={setTab}>
  <TabsList>
    <TabsTrigger value="avaliacoes" icon={LuClipboardCheck} badge={<CountBadge value={3} />}>
      Avaliações
    </TabsTrigger>
    <TabsTrigger value="fotos" icon={LuCamera}>Fotos</TabsTrigger>
    <TabsTrigger value="portais" icon={LuGlobe}>Portais</TabsTrigger>
  </TabsList>
  <TabsContent value="avaliacoes">…</TabsContent>
</Tabs>
```

| Prop                        | Regra                                                                                                                                                             |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TabsTrigger icon`          | **Obrigatório** (o TypeScript reprova sem). O componente do ícone, não o elemento: `icon={LuCar}`, nunca `<LuCar />` nos filhos.                                    |
| `TabsTrigger` filhos        | Só o rótulo (texto). É o que brilha e o que vira `title`.                                                                                                          |
| `TabsTrigger badge`         | Contagem, ponto, status. Fica FORA do rótulo: não brilha e continua visível quando a aba vira só-ícone. Nunca ponha badge nos filhos.                              |
| `TabsList mobile="strip"`   | Nunca vira `Select`: para no degrau só-ícone. Só para troca curta (período, modo de visão) que divide a linha com outros controles.                                |
| `TabsList selectClassName`  | Classe do trigger do `Select`. Use quando a lista divide uma linha flex com um vizinho e o `w-full` padrão esmagaria o vizinho.                                    |
| `className`                 | Só layout (`mb-2`, `ml-auto`, `justify-start`). Fundo, raio, borda, sombra, fonte e padding são da primitiva; a trava reprova.                                    |
| `Tabs`                      | Só horizontal (`orientation` saiu do tipo). Sem `value` nem `defaultValue`, a 1ª aba é selecionada.                                                               |
| `TabsContent`               | Tamanho da fonte vem de `--tabs-content-text` / `--tabs-content-leading` (padrão `0.75rem` / `1.625`). App de base `text-sm` define os dois no próprio `index.css`. |

2 abas também são `Tabs` e também levam ícone ("A pagar / A receber", "Dia / Semana"). Elas têm
os degraus compacto e só-ícone (limiares próprios: 20rem e 15rem), mas nunca viram `Select`.

## Degraus (por largura da PRÓPRIA `Tabs`, nunca da viewport)

`Tabs` é `@container/tabs`. Com a sidebar aberta, um notebook de 1280 tem 700–1100px úteis, então
viewport erra. A lista escolhe a forma pelo nº exato de abas `n` (mapa estático `TABS_TIERS`,
2..16; o Tailwind só compila literal). Os limiares são em `rem`, então acompanham o tamanho de
letra que a pessoa escolheu (`data-font-size`):

| Degrau    | Quando                         | O que muda                                                              |
| --------- | ------------------------------ | ----------------------------------------------------------------------- |
| cheio     | largura ≥ ~7,5rem × n          | nada                                                                    |
| compacto  | abaixo disso                   | gap e padding menores; o ícone fica                                     |
| só-ícone  | abaixo de ~6,25rem × n         | inativas mostram só o ícone (+ `badge`); a ATIVA mantém o rótulo        |
| `Select`  | abaixo de ~2,75rem × (n−1) + 8 | a lista some, o `Select` aparece com ícone + rótulo + badge de cada aba |

- Nunca 2ª linha (decisão 2026-10-09: a 2ª linha sobrepunha o conteúdo). Nunca `overflow-x-auto`.
- No degrau só-ícone o rótulo vira `sr-only` (o nome acessível fica) e o `title` dá o texto no hover.
- Os limiares foram escalados dos medidos em 2026-10-09 para o tipo novo.

## Nunca vaza (rede de segurança sob os degraus, 2026-12-01)

Os degraus são uma ESTIMATIVA por nº de abas: não enxergam o comprimento do rótulo nem badge. O QA
de 2026-12-01 pegou "Caixa de entrada | Preferências" (2 abas, 393px, letra no máximo) empurrando a
página para 418px, e as 3 abas com contagem das entregas do emporion. Por baixo dos degraus há um
mecanismo que não depende de estimativa:

- a lista é `max-w-full min-w-0`: nunca passa da largura do container;
- os triggers encolhem (são itens flex com piso `min-w-8`). As **inativas** têm `flex-shrink`
  999999 e cedem primeiro: o rótulo trunca com reticências; **ícone e badge nunca encolhem**;
- a **ativa** tem `flex-shrink` 1: só começa a truncar depois que todas as inativas estão no piso
  (só o ícone). Com a razão 1:9999 ela perdia 1/64px e ganhava reticências junto; por isso 999999;
- o rótulo é `block truncate` com `::after` `block`. Não volte para `inline-flex`: `text-overflow`
  não desenha reticências no texto anônimo de um container flex/grid;
- `title` (hover) e o nome acessível continuam o rótulo inteiro.

Rótulo truncado é sinal de tela apertada, não de bug: se incomodar, encurte o rótulo ou tire o
badge das abas zeradas. Não há o que conferir "se vaza": não vaza.

## Como funciona (e por que assim)

1. **`TabsValueContext`**: `Tabs` guarda um espelho do valor ativo e **DIRIGE o Radix com ele**
   (`value={current ?? ""}`). O `Select` não é um `TabsTrigger`; ele chama o `setValue` do context.
   Se o Root ficasse em `defaultValue`, no call site não controlado o `Select` trocaria o rótulo e o
   painel continuaria na 1ª aba. Nunca passe a prop `value` crua para o `TabsPrimitive.Root`.
2. **`collectTabItems(children)`** lê `value`, filhos, `icon`, `badge` e `disabled` dos triggers para
   montar o `Select`. Desce em fragments, arrays e wrappers finos; o critério é ter `value` string.
   Wrapper de `TabsTrigger` precisa repassar `icon`/`badge` como props próprias.
3. **A troca é CSS** e as duas formas montam sempre. **NUNCA `useIsMobile()`**: resolve em
   `useEffect`, pisca no 1º frame e remonta o painel ativo (perde scroll, refaz query).

## Ações da página (⋮) na linha das abas

O menu de ações do detalhe divide a linha das abas; nunca ganha uma linha própria acima delas
(usuário 2026-11-16).

```tsx
<Tabs value={tab} onValueChange={setTab}>
  <div className="flex items-center gap-2">
    {/* container NOMEADO `tabs`: os degraus medem só esta fatia, sem o ⋮ */}
    <div className="@container/tabs min-w-0 flex-1">
      <TabsList selectClassName="min-w-0">{/* triggers */}</TabsList>
    </div>
    <PageActionsMenu />
  </div>
  <TabsContent … />
</Tabs>
```

Conteúdo opcional acima das abas (badge, aviso) fica num wrapper `empty:hidden` com a margem no
próprio wrapper. Canônico: `$vehicleId.tsx` do kailos.

## Navegação por ROTA (seções de um recurso): `SectionNav`

Seções que são ROTAS irmãs (`/events/$id`, `/events/$id/dashboard`…) usam **`SectionNav`**
(`ui/section-nav.tsx`, compartilhado). É o mesmo visual e os mesmos degraus das abas (transparente,
ícone obrigatório, pílula + shimmer na ativa, cheio → compacto → só-ícone → `Select` com 3+ itens,
nunca 2ª linha, nunca vaza), mas com outra semântica: `<nav aria-label>` com `<a>` de verdade
(middle-click, abrir em nova aba, copiar link) e `aria-current="page"` na seção ativa. Não é
`role=tablist`, porque não troca painel: navega.

```tsx
const SECTIONS = [
  { value: "config", label: "Configuração", icon: LuSettings, to: "/organizations/$id/events/$eventId" },
  { value: "inscritos", label: "Inscritos", icon: LuUsers, to: "/organizations/$id/events/$eventId/registrations" },
] as const;

<SectionNav
  aria-label="Seções do evento"
  items={sections}                       // UM array: tira e Select
  value={activeKey}                      // seção da rota atual
  onNavigate={(section) => navigate({ to: section.to, params })}       // o Select navega
  renderLink={(section, link) => <Link to={section.to} params={params} {...link} />}
/>
```

| Prop              | Regra                                                                                                   |
| ----------------- | ------------------------------------------------------------------------------------------------------- |
| `items`           | `{ value, label, icon, badge? }` + o que o call site quiser (`to`). `icon` é obrigatório no tipo; `value` nunca é `""`. Filtre por permissão ANTES de passar. |
| `value`           | `value` da seção ativa, derivado do `pathname` no call site.                                            |
| `renderLink`      | Desenha o `<Link>` do roteador espalhando `{...link}` SEM mexer (classe, `aria-current`, `data-slot`, filhos). O roteador não entra na primitiva: o `to` tipado só existe no app. |
| `onNavigate`      | Recebe o item inteiro; chamado só pelo `Select`.                                                        |
| `className`       | Só layout (`mb-4`). `selectClassName` como em `TabsList`.                                               |

Quando NÃO é `SectionNav`: atalho para outra tela (`<Button asChild variant="outline"><Link>` "Ver
na agenda", "Voltar") continua botão; não tem "você está aqui". Troca de painel na mesma rota é
`Tabs`. Canônico de uso: `EventContextNav` do nexarena.

## Não é aba

Passo a passo numerado (onboarding), filtro de lista e escolha de um valor de formulário não são
abas. Use o componente certo (stepper, `FilterChips`, `Select`) em vez de reestilizar
`TabsTrigger`. A trava não tem comentário de escape de propósito.

## PROIBIDO (a trava `tabs-guard.test.ts` reprova os 5 primeiros)

- ❌ `variant=` ou `iconTier` em `TabsList` (API antiga).
- ❌ Classe de visual em `TabsList`/`TabsTrigger` (`bg-*`, `rounded*`, `border*`, `shadow*`,
  `h-auto`, `flex-wrap`, `overflow-x-*`; no trigger também `text-*`, `font-*`, `px-*`/`py-*`).
- ❌ `@radix-ui/react-tabs` ou `Tabs` de `radix-ui` fora de `ui/tabs.tsx`.
- ❌ `index.css` sem o import de `styles/tabs-shimmer.css`.
- ❌ Tira de seções feita à mão: `<Button asChild variant={ativa ? "default" : "outline"}><Link>`
  (+ `Select` `md:hidden` próprio). É `SectionNav`. A trava reconhece pelo `variant` condicional num
  botão-link; tira de botões-link de variante fixa ela não distingue de atalho, então não cobra.
- ❌ Classe de visual em `SectionNav` (mesma lista do `TabsList`), ou mexer nas props de `link`.
- ❌ Ícone como filho (`<Icon className="mr-1" /> Rótulo`): o ícone é a prop `icon`.
- ❌ `isMobile ? <Select…> : <TabsList…>` no call site: é o que o componente substitui.
- ❌ Duplicar a fonte de verdade das abas (um array para o `Select`, JSX para a tira).
- ❌ Shimmer com `motion`, `setInterval` ou em qualquer coisa além do rótulo ativo.
- ❌ `mobile="strip"` em tira de navegação de página (é só para troca curta).

## Auditoria

```bash
rg -n "<TabsList[^>]*(variant=|iconTier)" frontend/src            # API antiga
rg -n "<TabsTrigger" -A3 frontend/src --glob '!**/ui/**' | rg "<(Lu|Icon)\w* "  # ícone como filho
rg -n "isMobile \?" frontend/src --glob '!**/ui/sidebar.tsx'      # troca em JS
rg -n "tabs-shimmer" frontend/src/index.css                       # import do shimmer
rg -n -U "<Button[^>]*variant=\{[^}]*\?[^>]*>\s*<Link" frontend/src  # tira de seções à mão
cd frontend && bunx vitest run src/test/__tests__/tabs-guard.test.ts src/components/ui/tabs.test.tsx
```
