import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/ui/form-dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ToolbarMenuActionsContext,
  ToolbarOverflowMenu,
  type ToolbarMenuAction,
} from "@/components/ui/list-options";
import {
  AdvancedFiltersPopover,
  AdvancedFiltersSection,
  FiltersButton,
  StackedFilters,
  ToolbarFilter,
} from "@/components/ui/toolbar-filters";
import { cn } from "@/lib/utils";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from "react";
import { LuSearch, LuX } from "react-icons/lu";

/** Espelha `MIN_SEARCH_LENGTH` do backend — abaixo disso não há busca nenhuma. */
export const MIN_SEARCH_LENGTH = 3;
/** Janela do debounce. Cada tecla commitada na URL = uma entrada de histórico. */
const SEARCH_DEBOUNCE_MS = 300;

export type SortOrder = "asc" | "desc";

export interface SortOption {
  /** Valor do Select — `"{sort}:{order}"`. */
  value: string;
  label: string;
  sort: string;
  order: SortOrder;
}

/**
 * As 5 opções canônicas cross-projeto. São apresentadas como opções concretas e
 * rotuladas, NÃO como chave + toggle de direção: uma combinação ilegal a menos e
 * um controle a menos no celular.
 *
 * `alphaKey` é a coluna alfabética da entidade e precisa ser `NOT NULL` (regra do
 * whitelist do backend) — `name` em clientes, `plate` em veículos, `number` em OS.
 * Entidade SEM coluna alfabética `NOT NULL` (manutenção, contagem de inventário —
 * identificadas por quando aconteceram) chama `makeSortOptions()` sem argumento e
 * fica só com as opções de data; inventar uma chave nullable aqui quebraria o
 * whitelist do backend e cairia calado no default.
 */
export function makeSortOptions(alpha?: { alphaKey: string; alphaLabel: string }): SortOption[] {
  return [
    { value: "created_at:desc", label: "Mais recentes", sort: "created_at", order: "desc" },
    { value: "created_at:asc", label: "Mais antigos", sort: "created_at", order: "asc" },
    ...(alpha
      ? ([
          {
            value: `${alpha.alphaKey}:asc`,
            label: `${alpha.alphaLabel} (A → Z)`,
            sort: alpha.alphaKey,
            order: "asc",
          },
          {
            value: `${alpha.alphaKey}:desc`,
            label: `${alpha.alphaLabel} (Z → A)`,
            sort: alpha.alphaKey,
            order: "desc",
          },
        ] satisfies SortOption[])
      : []),
    {
      value: "updated_at:desc",
      label: "Atualizados por último",
      sort: "updated_at",
      order: "desc",
    },
  ];
}

/**
 * Campo de busca com debounce.
 *
 * O texto em digitação é o ÚNICO `useState` legítimo de uma tela de lista — é
 * buffer transitório de teclas, não estado de filtro. O filtro commitado mora na
 * URL.
 */
export function SearchInput({
  value,
  onCommit,
  placeholder,
  minLength = MIN_SEARCH_LENGTH,
  delay = SEARCH_DEBOUNCE_MS,
  className,
}: {
  value: string | undefined;
  /** DEVE ser estável (`useCallback`) — entra nas deps do debounce. */
  onCommit: (next: string | undefined) => void;
  placeholder: string;
  minLength?: number;
  delay?: number;
  className?: string;
}) {
  const [draft, setDraft] = useState(value ?? "");
  // Última string que ESTE input mandou pra URL. Se `value` divergir dela, a
  // mudança veio de fora (voltar do browser, "limpar filtros") → ressincroniza.
  // `key={value}` no Input resolveria também, mas remonta e perde o foco digitando.
  const committed = useRef(value ?? "");

  useEffect(() => {
    const next = value ?? "";
    if (next !== committed.current) {
      committed.current = next;
      setDraft(next);
    }
  }, [value]);

  useEffect(() => {
    const term = draft.trim();
    const next = term.length >= minLength ? term : "";
    if (next === committed.current) return;
    const timer = setTimeout(() => {
      committed.current = next;
      onCommit(next || undefined);
    }, delay);
    return () => clearTimeout(timer);
  }, [draft, minLength, delay, onCommit]);

  return (
    <div className={cn("relative w-full @3xl/main:max-w-sm", className)}>
      <LuSearch className="text-muted-foreground absolute top-1/2 left-3 size-4 -translate-y-1/2" />
      <Input
        className="pl-9"
        type="search"
        placeholder={placeholder}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
      />
      {draft && (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Limpar busca"
          className="absolute top-1/2 right-1 -translate-y-1/2"
          onClick={() => setDraft("")}
        >
          <LuX className="size-4" />
        </Button>
      )}
    </div>
  );
}

function SortSelect({
  sort,
  order,
  options,
  onChange,
}: {
  sort: string | undefined;
  order: SortOrder | undefined;
  options: readonly SortOption[];
  onChange: (sort: string, order: SortOrder) => void;
}) {
  const current = options.find((o) => o.sort === sort && o.order === order) ?? options[0];
  return (
    <ToolbarFilter label="Ordenar por">
      <Select
        value={current?.value}
        onValueChange={(next) => {
          const option = options.find((o) => o.value === next);
          if (option) onChange(option.sort, option.order);
        }}
      >
        <SelectTrigger className="w-full sm:w-56" aria-label="Ordenar por">
          <SelectValue placeholder="Ordenar por" />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </ToolbarFilter>
  );
}

/** Where the collapsed filters are showing: the "Filtros" FormDialog, or a section in place. */
type FiltersSurface = "closed" | "dialog" | "section";
/** A toolbar under one of these is already inside a dialog (shadcn `data-slot`s + ARIA role). */
const HOST_DIALOG_SELECTOR = "[role=dialog], [data-slot=dialog-content], [data-slot=form-dialog]";

export interface ListToolbarProps {
  search?: string;
  /**
   * DEVE ser estável (`useCallback`). Omitir esconde o campo de busca — é o caso
   * da coleção sem `search` no backend (sessões de inventário, logs de execução),
   * onde um input que não filtra nada é pior que input nenhum.
   */
  onSearchChange?: (next: string | undefined) => void;
  searchPlaceholder?: string;

  sort?: string;
  order?: SortOrder;
  sortOptions?: readonly SortOption[];
  onSortChange?: (sort: string, order: SortOrder) => void;

  /**
   * Filtros da entidade, cada um dentro de `ToolbarFilter` (ou `ToolbarToggleFilter` se booleano).
   * No recolhido vão pro dialog "Filtros", empilhados com rótulo em cima.
   */
  filters?: ReactNode;
  /**
   * Filtros secundários (marca, faixa de ano/preço, vendedor…), também em `ToolbarFilter`. Linha
   * inline: botão "Mais filtros" que abre um Popover. Recolhido: seção recolhível DENTRO do mesmo
   * dialog de filtros. PROIBIDO abrir um dialog próprio para eles (dialog sobre dialog, 2026-11-30).
   */
  advancedFilters?: ReactNode;
  /** Quantos dos `advancedFilters` estão ativos — badge do "Mais filtros". */
  advancedFilterCount?: number;
  /** Quantos filtros estão ativos NO TOTAL (com os avançados) — badge do botão "Filtros". */
  activeFilterCount?: number;
  onClearFilters?: () => void;

  /**
   * Botão de criar e afins (desktop, e celular quando `mobileActions` é omitido). SEMPRE aqui,
   * nunca abaixo da lista (scroll infinito).
   */
  actions?: ReactNode;
  /**
   * Versão do celular (< 768px) de `actions`: a 2ª linha vira UMA linha sem quebra —
   * `[Filtros (ícone)] [primary] [⋮]`. `primary` = o CTA com rótulo curto ("Novo"), que ocupa o
   * espaço que sobra; `secondary` = o resto (importar, exportar, lote…), que vai pro ⋮ acima das
   * opções de exibição. Passar isto esconde `actions` abaixo de 768px (CSS, sem `useIsMobile`).
   * Decisão 2026-10-09: no 360px, 4 linhas de botões largos antes do 1º registro.
   */
  mobileActions?: { primary?: ReactNode; secondary?: ToolbarMenuAction[] };
  /**
   * ⋮ de preferências da tela (`ListOptionsMenu`: páginas ↔ rolagem, recentes). Sempre o
   * ÚLTIMO controle da linha, também no celular — configuração da tela mora no topo, nunca
   * no rodapé da lista (decisão do usuário, 2026-10-09).
   */
  menu?: ReactNode;
  className?: string;
}

/**
 * Toolbar canônica de tela de lista: busca + filtros + ordenação + ações.
 *
 * Presentational — recebe valores e callbacks; quem chama `navigate()` é a tela
 * (o `search` tipado do TanStack Router é por rota, não daria pra vendorar
 * genericamente nos 5 projetos).
 *
 * Fica ACIMA da lista. Numa rota de lista nada pode ficar abaixo dela: com
 * scroll infinito, o fim da página nunca chega.
 */
export function ListToolbar({
  search,
  onSearchChange,
  searchPlaceholder,
  sort,
  order,
  sortOptions,
  onSortChange,
  filters,
  advancedFilters,
  advancedFilterCount = 0,
  activeFilterCount = 0,
  onClearFilters,
  actions,
  mobileActions,
  menu,
  className,
}: ListToolbarProps) {
  const [filtersSurface, setFiltersSurface] = useState<FiltersSurface>("closed");
  const filtersSectionId = useId();
  const hasSearch = Boolean(onSearchChange);
  const hasSort = Boolean(sortOptions?.length && onSortChange);
  const hasAdvanced = Boolean(advancedFilters);
  const hasCollapsible = Boolean(filters) || hasAdvanced || hasSort;

  // A screen with no sort must not promise one in the title (fleet audit 2026-11-30).
  const filtersTitle = hasSort ? "Filtros e ordenação" : "Filtros";
  // Search + ⋮ and nothing else: the ⋮ stays on the search row at every width. In the stacked
  // layout it dropped alone onto a 2nd row (akmeo agents-list at 820px, audit 2026-11-30).
  const isMenuOnlyRow = hasSearch && !hasCollapsible && !actions && !mobileActions && Boolean(menu);

  const closeFilters = useCallback(() => setFiltersSurface("closed"), []);
  // Decided at click time from the DOM, not with a prop or an effect: a toolbar that lives inside
  // a dialog (list of recipients inside a campaign dialog) must not open a 2nd dialog for its
  // filters, at any width (audit 2026-11-30, emporion CampaignSendsDialog). There the same
  // stacked fields unfold as a section under the toolbar; everywhere else it is the FormDialog.
  const toggleFilters = useCallback((event: MouseEvent<HTMLElement>) => {
    const isInsideDialog = Boolean(event.currentTarget.closest(HOST_DIALOG_SELECTOR));
    setFiltersSurface((current) =>
      current !== "closed" ? "closed" : isInsideDialog ? "section" : "dialog"
    );
  }, []);
  // One node for both collapsed surfaces: only one of them is mounted at a time.
  const stackedFilters = (
    <StackedFilters>
      {filters}
      {hasSort && (
        <SortSelect sort={sort} order={order} options={sortOptions!} onChange={onSortChange!} />
      )}
      {/* Last: what follows the section header reads as belonging to it. */}
      {hasAdvanced && (
        <AdvancedFiltersSection count={advancedFilterCount}>
          {advancedFilters}
        </AdvancedFiltersSection>
      )}
    </StackedFilters>
  );
  const secondaryActions = mobileActions?.secondary ?? [];
  const mobilePrimary = mobileActions?.primary;
  // Collapsed row with no CTA next to it (Bolsão, 2026-11-30): an icon-only "Filtros" left the row
  // as two small squares and empty space. Without a primary action the button takes the free width
  // and names itself.
  const isFiltersButtonWide = mobileActions ? !mobilePrimary : !actions;

  return (
    // Inline vs. collapsed ("Filtros" dialog) follows the USABLE width (`@container/main`, set by the
    // shell wrapper), not the viewport. 2026-11-06 incident: at 820px with the sidebar open only ~560px
    // are usable, so the viewport-`md` inline controls wrapped into 2-3 rows (kailos CRM Lista,
    // optimuslar admin lists). `@3xl` = 48rem (~816px at the 17px root) of content. A ListToolbar
    // outside `@container/main` (portal/Dialog/Sheet) always gets the collapsed variant.
    // Row vs. column also follows `@3xl/main` (was viewport `sm:`): at 820px with the sidebar open and
    // the XL font the row layout overflowed the page (audit 2026-11-13 kailos-v4-01).
    // UMA linha: busca + filtros + ordenação ancorados à ESQUERDA, ações à DIREITA. A versão
    // anterior jogava filtros/ordenação numa 2ª linha com a ordenação em `ml-auto` — sem busca,
    // a tela virava duas ilhas empilhadas à direita ("Mais recentes" embaixo dos botões) com a
    // esquerda vazia.
    <div
      data-slot="list-toolbar"
      className={cn(
        "flex gap-3",
        isMenuOnlyRow
          ? "flex-row items-center"
          : "flex-col @3xl/main:flex-row @3xl/main:items-start",
        className
      )}
    >
      {(hasSearch || hasCollapsible) && (
        // Sem busca, abaixo de 768px o grupo só teria controles escondidos: some inteiro para
        // não deixar o `gap` da coluna como espaço fantasma acima das ações.
        <div
          className={cn(
            "flex flex-1 flex-wrap items-center gap-2",
            !hasSearch && "@max-3xl/main:hidden"
          )}
        >
          {onSearchChange && (
            <SearchInput
              value={search}
              onCommit={onSearchChange}
              placeholder={searchPlaceholder ?? "Buscar…"}
              className="@3xl/main:min-w-56 @3xl/main:flex-1"
            />
          )}

          {/* Desktop: filtros e ordenação inline. Mobile: dentro do dialog. `@3xl/main:contents`
              promove cada controle a item do flex-wrap da linha — quebram um a um quando
              não cabem, em vez de o bloco inteiro descer de uma vez. */}
          {hasCollapsible && (
            <div className="hidden @3xl/main:contents">
              {filters}
              {hasAdvanced && (
                <AdvancedFiltersPopover count={advancedFilterCount}>
                  {advancedFilters}
                </AdvancedFiltersPopover>
              )}
              {hasSort && (
                <SortSelect
                  sort={sort}
                  order={order}
                  options={sortOptions!}
                  onChange={onSortChange!}
                />
              )}
              {activeFilterCount > 0 && onClearFilters && (
                <Button variant="ghost" size="sm" onClick={onClearFilters}>
                  Limpar filtros
                </Button>
              )}
            </div>
          )}
        </div>
      )}

      {(hasCollapsible || actions || menu || mobileActions) && (
        // Celular: UMA linha `nowrap` (Filtros ícone + CTA que estica + ⋮); o `Button` é
        // `shrink-0`, então qualquer botão largo a mais voltaria a empilhar linhas. Desktop:
        // `flex-wrap` como antes. `sm:ml-auto` mantém as ações à direita quando o grupo da
        // esquerda não existe ou está escondido.
        <div
          className={cn(
            "flex items-center gap-2 @max-3xl/main:flex-nowrap @3xl/main:ml-auto @3xl/main:flex-wrap @3xl/main:justify-end",
            !actions && !menu && !mobileActions && "@3xl/main:hidden"
          )}
        >
          {hasCollapsible && (
            <FiltersButton
              title={filtersTitle}
              activeCount={activeFilterCount}
              wide={isFiltersButtonWide}
              isExpanded={filtersSurface !== "closed"}
              expandedSectionId={filtersSurface === "section" ? filtersSectionId : undefined}
              onClick={toggleFilters}
            />
          )}
          {mobileActions ? (
            <>
              <div className="hidden @3xl/main:contents">{actions}</div>
              {mobilePrimary && (
                <div className="min-w-0 flex-1 @3xl/main:hidden [&>button]:w-full">
                  {mobilePrimary}
                </div>
              )}
            </>
          ) : (
            actions
          )}
          <ToolbarMenuActionsContext value={secondaryActions}>
            {menu ?? (secondaryActions.length > 0 ? <ToolbarOverflowMenu /> : null)}
          </ToolbarMenuActionsContext>
        </div>
      )}

      {hasCollapsible && filtersSurface === "section" && (
        <section
          id={filtersSectionId}
          data-slot="list-toolbar-filters-section"
          aria-label={filtersTitle}
          className="bg-muted/30 flex flex-col gap-3 rounded-lg border p-3"
        >
          {stackedFilters}
          {activeFilterCount > 0 && onClearFilters && (
            <Button variant="ghost" size="sm" className="self-start" onClick={onClearFilters}>
              Limpar filtros
            </Button>
          )}
        </section>
      )}

      {hasCollapsible && (
        // Dialog, não Sheet nem Drawer: `overlays.md` proíbe Sheet lateral no app
        // e `vaul` não é dependência de nenhum dos 5.
        <FormDialog
          open={filtersSurface === "dialog"}
          onOpenChange={(open) => setFiltersSurface(open ? "dialog" : "closed")}
          title={filtersTitle}
          size="sm"
          footer={
            <>
              {activeFilterCount > 0 && onClearFilters && (
                <Button
                  variant="outline"
                  onClick={() => {
                    onClearFilters();
                    closeFilters();
                  }}
                >
                  Limpar
                </Button>
              )}
              <Button onClick={closeFilters}>Aplicar</Button>
            </>
          }
        >
          {stackedFilters}
        </FormDialog>
      )}
    </div>
  );
}
