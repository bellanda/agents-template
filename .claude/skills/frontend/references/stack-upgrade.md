# Onda da stack: subir a stack do frontend na frota inteira (2026-11-30)

Decisão do usuário (2026-11-30): os padrões da frota são escritos **em cima da nossa stack**; quando
a stack atualiza, a atualização é **propagada para todos e os padrões são reajustados** no mesmo
movimento. Daí:

- **Onda da stack** = um bump coordenado nos 7 repos (kailos, emporion, nexarena, akmeo,
  promoservice, optimuslar + `agents-template`), disparado pelo usuário. Nunca por iniciativa
  própria, nunca um pacote num app só (`bun add x@latest` isolado quebra o teste `stack-versions`).
- Dependência NOVA num app continua sendo decisão de arquitetura (proponha antes); aprovada, entra
  em `stack-versions.json` na mesma mudança.

## Peças (tudo em `Config Files/agents/stack/`)

| Arquivo | Papel |
|---|---|
| `stack-versions.json` | Faixas exatas da frota. `core` = todo app tem; `domain` = se tem, é esta faixa; `overrides` (`null` = proibido). |
| `shadcn-deviations.json` | Desvios deliberados nas primitivas `components/ui/*` (o porquê: `shadcn-v4-primitives.md`). |
| `*.test.ts` | Os dois testes vitest, copiados sem edição para `src/test/__tests__/` de cada app. |
| `ui_upstream_diff.py` | Diff read-only das primitivas do app contra o registry do style dele. |

`rules.py` copia os dois JSON (com o `repo` do app) e os dois testes para `frontend/src/test/` a cada
execução. Nunca edite a cópia no app.

## Passo a passo

1. **Alvo.** Em um app: `bun outdated`. Para cada MAJOR (e minor de Vite, Vitest, Tailwind, TanStack
   Router, React, shadcn CLI, tsgo): leia o changelog / guia de migração antes de aceitar. Major
   que exige reescrita sai da onda e vira tarefa própria (anote no `note` do pacote).
2. **Central.** Atualize as faixas em `stack/stack-versions.json` (`^` + última estável; pin exato e
   `note` são preservados) e o campo `updated`. Reavalie cada `overrides`: tente remover
   (`bun install` sem ele + `bun audit` limpo = apaga a entrada dos apps e do JSON).
3. **Propagar.** `python3 rules.py`. A partir daqui `stack-versions.test.ts` fica vermelho em todo
   app, e a mensagem dele traz o `bun add …` exato de cada um.
4. **Instalar, nos 7.** Rode o `bun add` / `bun add -d` que o teste imprime, depois `bun update`
   (transitivas) e `bunx playwright install chromium webkit`. Um repo por vez.
5. **Primitivas shadcn, por app.**
   `python3 stack/ui_upstream_diff.py ~/code/<app> -o <scratch>/upstream-diff/<app>.md`
   - hunk **"sem desvio catalogado"**: novidade do upstream a absorver, ou customização nossa de
     identidade (tamanhos do style); decida olhando o diff;
   - hunk **"TOCA DESVIO"**: absorva o resto da linha e mantenha os tokens do desvio;
   - tabela por primitiva: **"JA TRAZ"** = o upstream alcançou o desvio (aposente-o, abaixo);
     **"REGREDIU"** = o upstream largou um invariante (decida: vira desvio ou cai).
   Absorver = editar a primitiva à mão, ou `bunx shadcn add <c> --overwrite` e reaplicar o que
   `shadcn-deviations.test.ts` acusar. Faça a MESMA absorção nos apps do mesmo style. Flags do CLI
   (4.23): `add <c> --dry-run`, `--diff [path]`, `--view [path]`; `shadcn diff` está obsoleto.
6. **Componentes novos do registry.** O relatório lista "No registry e ausentes no app". Pergunte de
   cada um: substitui um componente NOSSO (hoje os candidatos conhecidos: `field`, `input-group`,
   `button-group`, `toggle-group`, `empty`, `spinner`, `native-select`, `pagination`)? Se sim, a
   troca é padronização central (uma vez, propagada), não parte silenciosa do bump.
7. **Verificar, nos 6 + template.** `check.sh` de cada repo (serial) e o **`bun run qa:visual`
   completo** em cada app, olhando 390 e 1440 das telas principais. Política: QA visual completo só
   em onda da stack (e na varredura que a criou); fora dela, só para tela nova (`visual-qa.md`).
8. **Registrar.** Nota de memória com data, versões que mudaram, o que foi absorvido / aposentado e
   pendências. Commit e deploy só no prompt de commit, como sempre.

## Adicionar um desvio

1. Mude a primitiva nos 6 apps (formas diferentes por style são aceitas; o `new-york` costuma pedir
   a variante por pseudo-elemento).
2. Entrada nova em `shadcn-deviations.json`: `id`, `kind: "deviation"`, `file`, `within` (nome da
   declaração top-level), `must_contain` / `must_not_contain` (UM token de classe por regex,
   subconjunto comum JS/Python, lookbehind de largura fixa), `reason`, `since`, `ref`.
   `families` só quando a entrada não vale para um dos styles; `exceptions: {repo: motivo}` em
   último caso.
3. O porquê em `shadcn-v4-primitives.md`, na seção que o `ref` aponta.
4. Confira sem rede: `python3 stack/ui_upstream_diff.py ~/code/<app> --check-only` em cada app.
5. `python3 rules.py` e o teste `shadcn-deviations` verde nos 6.

## Aposentar um desvio

Quando o diff mostrar "JA TRAZ" (ou o desvio deixar de fazer sentido): apague a entrada do JSON e a
seção/parágrafo do porquê, rode `rules.py`, e deixe a primitiva igual ao upstream nos apps na mesma
onda. Não deixe entrada "desligada".

## Gotchas

- Os JSON do central são propagados byte a byte (só entra a linha `repo`); `rules.py` os formata com
  `stack/.prettierrc.json` (printWidth 100, o mesmo dos apps) para o `prettier . --write` do
  `check.sh` não reescrever a cópia. Com `--no-format`, formate à mão antes.
- O teste compara a FAIXA como string, de propósito: `^19.3.0` e `^19.3.1` resolvem igual hoje e
  diferente amanhã.
- `ui_upstream_diff.py` roda o CLI do próprio app (`node_modules/.bin/shadcn`) com `--dry-run` sobre
  uma cópia descartável; nada é escrito no app. Leva ~1 min por app (uma chamada por primitiva).
- Desde o CLI 4.23 o registry importa `cn` de `"cn"` (dependência de registry); o script reescreve
  para o alias. Não instale um pacote `cn`. O `bunx shadcn add` de verdade (componente novo) CAI
  nisso em todo app (1ª onda, 2026-11-30, 7 de 7): ele põe `cn` no `package.json` e escreve
  `import { cn } from "cn"`. Depois de todo `add`: `bun remove cn` e troque o import por
  `@/lib/utils`. No `bun.lock` o `cn` segue só como transitiva do próprio CLI, e isso é normal.
- Dependência que nenhum arquivo importa sai na onda (`rg` em `src/`, `e2e/` e configs), em vez de
  ser subida: na 1ª onda o `@xyflow/react` estava no `package.json` de kailos, nexarena e optimuslar
  sem nenhum uso (só o template usa, em `ai-elements/`).
- `xlsx` (nexarena, tarball do CDN SheetJS) fica fora de `stack-versions.json`.
