import { cn } from "@/lib/utils";
import type { ReactNode } from "react";

/**
 * Linha de AÇÕES irmãs (2+ botões de uma seção, card, aba ou rodapé de bloco). Padrão da frota,
 * pedido do usuário em 2026-11-30 (prints do Marcelo, kailos › Preparação): o
 * `flex flex-wrap gap-2` com botões de largura de conteúdo deixava "Imprimir",
 * "Adicionar serviço" e "Enviar para aprovação" com três larguras diferentes no celular.
 *
 * ESTREITO (base): os `children` dividem a largura por igual, no MÁXIMO 2 por linha; o ímpar que
 * sobra no fim ocupa a linha inteira; a `primary` ocupa a linha inteira, por último (alcance do
 * polegar). Botões da mesma linha têm a mesma altura (a grade estica) e o rótulo comprido quebra
 * DENTRO do botão em vez de estourar a meia largura.
 *
 * LARGO (`@xl`, 36rem do container ANCESTRAL mais próximo): largura de conteúdo, à direita,
 * `primary` por último, todos com a mesma altura (`h-9`).
 * 36rem e não 28rem: a 28rem três botões de largura de conteúdo ainda não cabem numa linha e a
 * linha voltava a quebrar em escada (medido no kailos › Preparação a 820px, 2026-11-30).
 *
 * Por que o container é o ancestral e não o próprio ActionRow: um elemento `@container` não tem
 * largura intrínseca e colapsa para 0 quando o pai é uma linha flex (título à esquerda, ações à
 * direita). `@container/main` da casca, o `DialogContent` e todo card `@container` já servem.
 * Fora de qualquer container (página pública sem casca) a linha fica na forma estreita: envolva
 * o bloco num `@container`.
 *
 * Contrato:
 * - cada filho é O PRÓPRIO botão (`<Button>`, ou um trigger `asChild` que renderiza um), nunca um
 *   wrapper: a regra de largura/altura é aplicada ao filho direto;
 * - ação condicional = `{cond && <Button/>}` direto (a regra do ímpar é CSS, conta o que renderizou);
 * - mais de 3 ações no celular: as secundárias vão para um menu ⋮, não para mais linhas.
 *
 * `data-slot="action-row"` é o contrato da checagem `action-row-uneven` do QA visual
 * (`e2e/visual/checks.ts`). Regra escrita: gate `frontend` item 10b.
 */
export interface ActionRowProps {
  /** Ações secundárias, na ordem de leitura. */
  children?: ReactNode;
  /** A ação principal do bloco (no máximo uma). */
  primary?: ReactNode;
  className?: string;
}

/**
 * Forma do botão por largura. Base = meia largura no celular: altura mínima de toque (40px),
 * padding menor e rótulo que quebra. `@xl` devolve a forma normal do `Button` e iguala a altura
 * mesmo que os filhos tenham `size` diferentes.
 */
const ACTION_BUTTON_SHAPE = cn(
  "[&>*]:h-auto [&>*]:min-h-10 [&>*]:min-w-0 [&>*]:px-3 [&>*]:text-center [&>*]:whitespace-normal",
  "@xl:[&>*]:h-9 @xl:[&>*]:min-h-0 @xl:[&>*]:px-4 @xl:[&>*]:whitespace-nowrap"
);

export function ActionRow({ children, primary, className }: ActionRowProps) {
  return (
    <div
      data-slot="action-row"
      className={cn(
        "flex flex-col gap-2 @xl:flex-row @xl:flex-wrap @xl:items-center @xl:justify-end",
        className
      )}
    >
      {/* `empty:hidden`: sem secundárias (só a principal) o wrapper não pode virar um gap vazio. */}
      <div
        data-slot="action-row-secondary"
        className={cn(
          "grid grid-cols-2 gap-2 empty:hidden @xl:contents",
          "[&>*:nth-child(odd):last-child]:col-span-full",
          ACTION_BUTTON_SHAPE
        )}
      >
        {children}
      </div>
      {primary ? (
        <div
          data-slot="action-row-primary"
          className={cn("grid @xl:contents", ACTION_BUTTON_SHAPE)}
        >
          {primary}
        </div>
      ) : null}
    </div>
  );
}
