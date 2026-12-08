import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { WcLabelPipe, isWcTextKey } from '../core/text';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  afterRenderEffect,
  TemplateRef,
  computed,
  effect,
  forwardRef,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { MatCheckbox } from '@angular/material/checkbox';
import { MatMenu, MatMenuContent, MatMenuItem, MatMenuTrigger } from '@angular/material/menu';
import { MatProgressBar } from '@angular/material/progress-bar';
import {
  MatCell,
  MatCellDef,
  MatColumnDef,
  MatFooterCell,
  MatFooterCellDef,
  MatFooterRow,
  MatFooterRowDef,
  MatHeaderCell,
  MatHeaderCellDef,
  MatHeaderRow,
  MatHeaderRowDef,
  MatNoDataRow,
  MatRow,
  MatRowDef,
  MatTable,
} from '@angular/material/table';
import { RouterLink } from '@angular/router';
import {
  LucideArrowDown,
  LucideArrowDownUp,
  LucideArrowUp,
  LucideChevronDown,
  LucideChevronRight,
  LucideEllipsis,
} from '@lucide/angular';
import { WcButton } from '../actions/button.component';
import { WcIconButton } from '../actions/icon-button.component';
import { WcBreakpoints } from '../core/breakpoints';
import { WcIcon } from '../core/icon.component';
import { WcMenuItem, WcSeverity } from '../core/types';
import { WcMoney } from '../data/money.component';
import { WcSeverityMarker } from '../data/severity.component';
import { WcStatusChip } from '../data/status-chip.component';
import { wcIndicator } from '../feedback/indicator-timing';
import { WcSkeleton } from '../feedback/skeleton.component';
import { WcState } from '../feedback/state.component';
import { formatDate, formatNumber, formatPercent, formatPercentagePoints } from '../format/format';
import { WC_MARKET } from '../format/market';
import { WcPageEvent, WcPagination } from '../navigation/pagination.component';
import { WcBulkActionBar } from './bulk-action-bar.component';
import { WcDataTableGroup } from './group-heading.component';
import { type WcColumnFilterState, type WcColumnFilterValue, wcActiveFilterCount, wcApplyColumnFilters, wcFilterSpecs } from './column-filter';
import {
  WcColumn,
  WcInlineActionStyle,
  WcRowGroup,
  wcConstantColumns,
  WcPage,
  WcSort,
  WcTableFooter,
  WcTableState,
  WC_COLUMN_MIN_WIDTH,
  WC_TABLE_CONTEXT,
  wcIsNumericColumn,
  wcNextSort,
  wcSelection,
  wcIsMoneyLike,
  wcSortRows,
} from './table.models';

/** A money value for `wc-money`: a number, a decimal string (exact), or a `Money`'s amount; anything else is missing. */
function moneyAmount(v: unknown): number | string | null {
  if (typeof v === 'number') {
    return Number.isNaN(v) ? null : v;
  }
  if (typeof v === 'string') {
    return v.trim() === '' ? null : v;
  }
  return wcIsMoneyLike(v) ? v.amount : null;
}

/** A total as a number: a number, or a decimal string ("1250000.00"); anything else is NaN. */
function toNumber(v: unknown): number {
  if (typeof v === 'number') {
    return v;
  }
  return typeof v === 'string' && v.trim() !== '' ? Number(v) : Number.NaN;
}

export interface WcRowAction<T> {
  id: string;
  row: T;
}

/** A row chosen under single selection (N13): by pointer, or by the arrow keys (the host may debounce its read). */
export interface WcRowActivation {
  id: string;
  via: 'pointer' | 'keyboard';
}

export interface WcBulkAction {
  id: string;
  ids: string[];
  allMatching: boolean;
}

/**
 * B6.1 Data table on mat-table (CDK table): sort with aria-sort (glyph before the label), sticky
 * header and first column, selection with a bulk bar, row actions (one inline + "More"), expandable
 * rows (one at a time), density, skeleton / refreshing / empty / no-results / error states, numeric
 * right-alignment and a caption. Client-side sorting and paging when `total` is not given.
 *
 * Phones (RS-04): `mobileMode="cards"` (lists) renders stacked cards from the column priorities
 * (title, key fields, status, row action); `mobileMode="scroll"` (data grids) keeps the table with
 * horizontal scroll and the sticky first column.
 */
@Component({
  selector: 'wc-data-table',
  providers: [{ provide: WC_TABLE_CONTEXT, useExisting: forwardRef(() => WcDataTable) }],
  imports: [
    MatTable,
    MatColumnDef,
    MatHeaderCell,
    MatHeaderCellDef,
    MatCell,
    MatCellDef,
    MatHeaderRow,
    MatHeaderRowDef,
    MatRow,
    MatRowDef,
    MatNoDataRow,
    MatFooterCell,
    MatFooterCellDef,
    MatFooterRow,
    MatFooterRowDef,
    MatCheckbox,
    MatMenu,
    MatMenuItem,
    MatMenuTrigger,
    MatMenuContent,
    MatProgressBar,
    RouterLink,
    NgTemplateOutlet,
    WcIcon,
    WcIconButton,
    WcButton,
    WcMoney,
    WcStatusChip,
    WcSeverityMarker,
    WcSkeleton,
    WcState,
    WcPagination,
    WcBulkActionBar,
    WcDataTableGroup,
    TranslocoPipe,
    WcLabelPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'wc-data-table',
    '[class.wc-density-compact]': 'density() === "compact"',
    '[class.wc-data-table--cards]': 'cards()',
    '[class.wc-data-table--wrap-headers]': 'wrapHeaders() || autoWrap()',
    // Diagnostics for the shots gate (fix wave 3): the columns dropped to fit, and the overflow mode.
    '[attr.data-fit-hidden]': 'fitHiddenIds()',
    '[attr.data-overflow]': 'overflow()',
    '[attr.aria-busy]': 'state() === "loading" || state() === "refreshing" ? "true" : null',
  },
  templateUrl: './data-table.component.html',
  styleUrls: ['./data-table.component.scss', './data-table.layouts.scss', './data-table.filters.scss'],
})
export class WcDataTable<T> {
  readonly columns = input.required<WcColumn<T>[]>();
  readonly rows = input.required<readonly T[]>();
  readonly trackBy = input.required<(row: T) => string>();
  readonly caption = input.required<string>();
  /** Server total; leave 0 for client-side sorting and paging of `rows`. */
  readonly total = input<number>(0);
  readonly sort = model<WcSort | null>(null);
  readonly page = model<WcPage>({ index: 0, size: 25 });
  readonly paginate = input<boolean>(true);
  readonly state = input<WcTableState>('ready');
  /**
   * LD-03 / LT-22 (ported from WealthConnect LS-01, D-014): skeleton rows once loading has lasted 300 ms, then held
   * at least 500 ms; before 300 ms the skeleton keeps its space but is invisible. The refresh bar and dimming follow
   * the same timing.
   */
  private readonly loadingHeld = wcIndicator(() => this.state() === 'loading');
  protected readonly loadingShown = computed(() => this.state() === 'loading' || this.loadingHeld());
  /** WcTableContext: the toolbar hides its row count while this is true (a loading list has no count yet). */
  readonly loadingNow = this.loadingShown;
  protected readonly refreshShown = wcIndicator(() => this.state() === 'refreshing');
  readonly density = input<'comfortable' | 'compact'>('comfortable');
  /** Visible column ids in display order (column chooser). Empty = the default set. */
  readonly visibleColumns = input<string[]>([]);
  readonly selectable = input<boolean>(false);
  readonly selection = model<string[]>([]);
  readonly allMatchingSelected = model<boolean>(false);
  readonly bulkActions = input<WcMenuItem[]>([]);
  readonly rowActions = input<WcMenuItem[] | ((row: T) => WcMenuItem[])>([]);
  /**
   * At most one inline row action (LT-11); the rest go into "More". A function decides it per row: return
   * null to show none on that row, or set `disabledReason` to show it disabled with the reason (CR-F6-08).
   */
  readonly inlineAction = input<WcMenuItem | ((row: T) => WcMenuItem | null) | null>(null);
  /** `next-action` (PMS N5, ruling 4): the inline action is the row's next step, primary on the first actionable row. */
  readonly inlineActionStyle = input<WcInlineActionStyle>('tertiary');
  /**
   * Fix wave 6b (M-APR-04; D-009 ruling 4): which rows may carry the primary next action. A row whose action is enabled but
   * cannot complete (a gate blocks the decision: it only opens the record to review) keeps its action, styled secondary,
   * and the primary goes to the first row the person can act on. Default: every row with an enabled action.
   */
  readonly nextActionEligible = input<((row: T) => boolean) | null>(null);
  readonly expandable = input<TemplateRef<{ $implicit: T }> | null>(null);
  /**
   * Group headings (ported from WealthConnect, UX review 6 Oct 2026): rows arrive ordered by group, and a heading row
   * (label and count) precedes each group's first row on the page, in the table and in phone cards. Null = no grouping.
   */
  readonly groupBy = input<((row: T) => WcRowGroup | null) | null>(null);
  /** Column ids the page hides (e.g. from `wcConstantColumns`), on top of the column chooser. */
  readonly hiddenColumns = input<readonly string[]>([]);
  /**
   * N7 / ruling 8: hide every column that is constant over the loaded rows, equals its row's group heading, or is
   * pinned by `pinnedFilters`. The page states the fact once in its header (`wcConstantColumns` gives the facts).
   */
  readonly hideConstantColumns = input<boolean>(false);
  /** Column id -> the value an active filter pins it to (used with `hideConstantColumns`). */
  readonly pinnedFilters = input<Readonly<Record<string, unknown>>>({});
  readonly mobileMode = input<'cards' | 'scroll'>('cards');
  /**
   * 02-Dec-2026 (re-gate P2, phone: an RM-books card showed 2 of its 4 measures). Phone cards show the 'key' columns
   * (at most 3) by default; 'all' shows every column the table shows, so a summary table never drops a measure silently.
   */
  readonly cardFields = input<'key' | 'all'>('key');
  /**
   * Too narrow for every column: 'priority' hides columns by their declared hidePriority into the
   * expandable row; 'scroll' keeps them all and scrolls inside the container (sticky identity column).
   */
  readonly overflow = input<'priority' | 'scroll'>('priority');
  /**
   * Columns dropped to fit appear in a row toggle (default). False where the record's own drawer or page is the detail
   * and the catalogue removed the row chevron (Orders, Approvals Done — X-12): the dropped columns are then simply not
   * shown at that width (they stay in the column chooser and the record).
   */
  readonly fitDetail = input<boolean>(true);
  /** Plural noun for counts ("accounts"); defaults to "rows". The headings below default to the library's wording. */
  readonly noun = input<string>('');
  /**
   * Fix wave 7 (final recheck Low: "1 items", "Effect on the book, 1 rows"): the singular for a count of one ("account");
   * defaults to "row" when no noun is given. A page that passes `noun` passes this too.
   */
  readonly nounOne = input<string>('');
  readonly emptyHeading = input<string>('');
  readonly emptyBody = input<string>('');
  readonly noResultsHeading = input<string>('');
  readonly errorHeading = input<string>('');
  readonly errorReference = input<string>('');
  /**
   * Totals row (03 B6.1 footer row, 04 LT-20): the label ("Total of 12 securities") in the first visible
   * column, each column's total formatted by its type. Shown only while there are rows to total.
   */
  readonly footer = input<WcTableFooter | null>(null);
  /**
   * Any value the page derives from data that arrives after the rows (reference lists loaded, a joined map): when it
   * changes every row is drawn again, so a host cell template that reads it shows the new text (CR-RB-S6-09). Values
   * read through a column's `value` are tracked without it.
   */
  readonly renderKey = input<unknown>(null);
  /**
   * Single selection (N13 linked list and chart; additive, B5). Set to the selected row's id (or null) to switch it on;
   * leave undefined for a plain table. The row then selects on click (links and buttons inside it keep their own
   * action), is marked (`aria-selected`, accent bar, tint, chevron), and the rows become one tab stop: Up / Down / Home
   * / End move the selection, Enter emits `openRow`. The table never changes `activeId` itself — the host does, from
   * `activate` (`wc-linked-view` keeps it in the URL).
   */
  readonly activeId = input<string | null | undefined>(undefined);
  /** Phone cards: drawn under the selected card with the row id as context (the chart panel on a phone, N13). */
  readonly activeDetail = input<TemplateRef<{ $implicit: string | null }> | null>(null);
  /** Column headers may break onto two lines (a list at 7/12 beside its chart, N13); default: one line. */
  readonly wrapHeaders = input<boolean>(false);
  /**
   * 4-Dec-2026: column filters (opt-in; tables without it are unchanged). A "Filter columns" button opens one control
   * per shown column, chosen by its values (column-filter.ts), with a results count ("12 of 60 rows") and Clear all.
   * Filtering runs on the rows the table holds.
   */
  readonly columnFilters = input<boolean>(false);
  /**
   * 4-Dec-2026: said under the filters while any is set, when the host knows its rows are not the whole result (the
   * query stopped at its row limit): "Filters apply to the 500 rows loaded."
   */
  readonly columnFilterNote = input<string>('');
  readonly activate = output<WcRowActivation>();
  readonly openRow = output<string>();

  readonly rowAction = output<WcRowAction<T>>();
  readonly bulkAction = output<WcBulkAction>();
  readonly retry = output<void>();
  readonly clearFilters = output<void>();

  private readonly bp = inject(WcBreakpoints);
  /** Money cells without their own currency show the market's (D-003). */
  protected readonly marketCurrency = inject(WC_MARKET).currency.code;
  private readonly i18n = inject(TranslocoService);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly expandedId = signal<string | null>(null);
  protected readonly icons = {
    sortIdle: LucideArrowDownUp,
    up: LucideArrowUp,
    down: LucideArrowDown,
    more: LucideEllipsis,
    expand: LucideChevronRight,
    collapse: LucideChevronDown,
    chevron: LucideChevronRight,
  };

  protected readonly cards = computed(() => this.mobileMode() === 'cards' && this.bp.isXs());
  protected readonly clientSide = computed(() => this.total() === 0);
  /** In scroll mode an empty or no-results state renders outside the scroller, so it is never clipped (CR-F5-01). */
  protected readonly stateOutside = computed(() => this.mobileMode() === 'scroll' && !this.tableRows().length);

  /** Columns the user has chosen, in order (chooser order, minus hidden). */
  protected readonly chosenColumns = computed(() => {
    const all = this.columns();
    const vis = this.visibleColumns();
    if (!vis.length) {
      return all.filter((c) => !c.defaultHidden);
    }
    const map = new Map(all.map((c) => [c.id, c]));
    const locked = all.filter((c) => c.hideable === false && !vis.includes(c.id));
    return [...locked, ...vis.map((id) => map.get(id)).filter((c): c is WcColumn<T> => !!c)];
  });

  /** Columns removed by the page (`hiddenColumns`) and by the constant-column rule (`hideConstantColumns`). */
  protected readonly ruleHidden = computed(() => {
    const out = new Set(this.hiddenColumns());
    if (this.hideConstantColumns()) {
      const rule = wcConstantColumns(this.columns(), this.rows(), { groupOf: this.groupBy() ?? undefined, filters: this.pinnedFilters() });
      rule.hide.forEach((id) => out.add(id));
    }
    return out;
  });

  /** Measured width of the table container (px); 0 until rendered. */
  private readonly containerWidth = signal(0);
  /** The cell's inline padding on one side (px), read from `--wc-dt-pad` with the width (16 comfortable, 12 compact). */
  private readonly cellPadding = signal(16);

  /**
   * Columns dropped to fit (overflow = 'priority', RS-13): highest `hidePriority` first, until the
   * minimum widths fit. They appear in the row's expandable detail - nothing is ever clipped.
   */
  protected readonly fitHidden = computed(() => this.fit().hidden);
  /**
   * Fix wave 3 (15 Oct 2026, element review: columns the catalogue shows were dropped at 1440 with room to spare): before
   * any column is dropped, the headers may break onto two lines (`autoWrap`), which is what most often frees the room — a
   * header such as "Running average" no longer sets its column's width. Then columns go by `hidePriority`, and a measured
   * check after render (`overflowExtra`) drops one more while the table still scrolls sideways under the sticky actions.
   */
  private readonly fit = computed(() => {
    const width = this.containerWidth();
    const none = { hidden: [] as WcColumn<T>[], wrap: false };
    if (this.overflow() !== 'priority' || !width) {
      return none;
    }
    const cols = this.chosenColumns().filter((c) => !this.ruleHidden().has(c.id));
    // A menu alone is one icon button; a worded inline action is wider (a next action wider still).
    const inline = !!this.inlineAction() && this.tableRows().some((r) => !!this.inlineFor(r));
    const actions = !this.hasActions() ? 0 : !inline ? 56 : this.inlineActionStyle() === 'next-action' ? 160 : 120;
    const fixed = (this.selectable() ? 48 : 0) + actions;
    const toggle = this.expandable() ? 48 : 0;
    // A type's minimum is its content width, so the cell's own inline padding (both sides, by density) is reserved on
    // top (CR-RB-S6-09). The header estimate: its text (one line, or its longest word when headers wrap), the sort glyph
    // and the padding. Conservative: cells run a little wider (chip, sort glyph).
    const pad = 2 * this.cellPadding();
    const headerMin = (c: WcColumn<T>, wrap: boolean) => {
      const t = this.headerText(c);
      const chars = wrap ? Math.max(...t.split(/\s+/).map((w) => w.length)) : t.length;
      return chars * 7 + pad + (c.sortable ? 24 : 0) + 8;
    };
    // No allowance on top: a short estimate is caught by the measured check after render (it drops one more).
    const minOf = (c: WcColumn<T>, wrap: boolean) => Math.max((c.minWidth ?? WC_COLUMN_MIN_WIDTH[c.type]) + pad, headerMin(c, wrap));
    const totalOf = (wrap: boolean) => fixed + toggle + cols.reduce((s, c) => s + minOf(c, wrap), 0);
    if (totalOf(false) <= width) {
      return none;
    }
    const wrap = true;
    let total = totalOf(wrap);
    const candidates = cols
      .filter((c) => c.hidePriority !== undefined && c.hideable !== false)
      .sort((a, b) => b.hidePriority! - a.hidePriority!);
    const hidden: WcColumn<T>[] = [];
    const extra = this.overflowExtra();
    for (const c of candidates) {
      if (total <= width && hidden.length >= extra) {
        break;
      }
      if (!hidden.length && !toggle && this.fitDetail()) total += 48; // the row toggle that shows the dropped columns
      hidden.push(c);
      total -= minOf(c, wrap);
    }
    return { hidden, wrap };
  });
  /** Headers wrap automatically when one-line headers would not fit (fix wave 3). */
  protected readonly autoWrap = computed(() => this.fit().wrap);
  /** Extra columns dropped after a measured overflow (the estimate was short); reset when the width or columns change. */
  private readonly overflowExtra = signal(0);
  protected readonly fitHiddenIds = computed(() => this.fitHidden().map((c) => c.id).join(',') || null);

  protected readonly shownColumns = computed(() => {
    const hidden = new Set([...this.fitHidden().map((c) => c.id), ...this.ruleHidden()]);
    return this.chosenColumns().filter((c) => !hidden.has(c.id));
  });

  protected readonly hasDetail = computed(() => !!this.expandable() || (this.fitDetail() && this.fitHidden().length > 0));
  /**
   * Fix wave 4 (16 Oct 2026): with no row detail (`fitDetail` false) a column dropped to fit would be nowhere on screen.
   * Its value is folded into a secondary line under the row's identity cell instead ("Strategy Momentum · Raised 09:42").
   */
  protected readonly folded = computed(() => (this.fitDetail() ? [] : this.fitHidden()));
  protected minWidth(c: WcColumn<T>): string {
    return `${c.minWidth ?? WC_COLUMN_MIN_WIDTH[c.type]}px`;
  }

  protected readonly hasActions = computed(() => {
    const ra = this.rowActions();
    return !!this.inlineAction() || typeof ra === 'function' || ra.length > 0;
  });

  protected readonly displayed = computed(() => [
    ...(this.hasDetail() ? ['__expand'] : []),
    ...(this.selectable() ? ['__select'] : []),
    ...this.shownColumns().map((c) => c.id),
    ...(this.hasActions() ? ['__actions'] : []),
  ]);

  // ------------------------------------------------------------ column filters (4-Dec-2026)

  protected readonly filterState = signal<WcColumnFilterState>({});
  protected readonly filtersOpen = signal(false);
  /** The filter each shown column offers, from the rows the table holds. */
  protected readonly filterSpecs = computed(() => (this.columnFilters() ? wcFilterSpecs(this.chosenColumns().filter((c) => !this.ruleHidden().has(c.id)), this.rows(), (c) => this.headerText(c)) : []));
  protected readonly activeFilters = computed(() => (this.columnFilters() ? wcActiveFilterCount(this.filterState()) : 0));
  /** The rows that pass the column filters (all rows when none is set). */
  protected readonly filteredRows = computed(() => (this.activeFilters() ? wcApplyColumnFilters(this.rows(), this.columns(), this.filterSpecs(), this.filterState()) : this.rows()));
  /** Every row filtered away: the table says so and offers Clear all (never the "nothing here yet" empty state). */
  protected readonly colFilterEmpty = computed(() => this.activeFilters() > 0 && this.rows().length > 0 && this.filteredRows().length === 0);
  protected readonly filterCountText = computed(() =>
    this.i18n.translate('wc.dataTable.filter.count', { shown: formatNumber(this.filteredRows().length), all: formatNumber(this.rows().length), noun: this.noun() || this.i18n.translate('wc.dataTable.rows') }),
  );

  protected filterValue(id: string): WcColumnFilterValue {
    return this.filterState()[id] ?? {};
  }

  protected setFilter(id: string, patch: Partial<WcColumnFilterValue>): void {
    this.filterState.update((s) => ({ ...s, [id]: { ...s[id], ...patch } }));
    this.page.update((p) => ({ ...p, index: 0 }));
  }

  /** A from / to number box: empty is "not set"; anything that is not a number is ignored (the box shows it invalid). */
  protected setNumber(id: string, key: 'min' | 'max', raw: string): void {
    const n = raw.trim() === '' ? null : Number(raw);
    this.setFilter(id, { [key]: n !== null && Number.isFinite(n) ? n : null });
  }

  protected clearColumnFilters(): void {
    this.filterState.set({});
    this.page.update((p) => ({ ...p, index: 0 }));
  }

  protected readonly sorted = computed(() => {
    const rows = this.filteredRows();
    if (!this.clientSide()) {
      return rows;
    }
    const s = this.sort();
    const col = s ? this.columns().find((c) => c.id === s.active) : undefined;
    return s ? wcSortRows(rows, col, s.direction, this.trackBy()) : rows;
  });

  // 4-Dec-2026: with column filters set the count is of the rows that pass them (the table holds every row it filters).
  protected readonly length = computed(() => (this.clientSide() || this.activeFilters() ? this.filteredRows().length : this.total()));

  protected readonly pageRows = computed(() => {
    const rows = this.sorted();
    if (!this.clientSide() || !this.paginate()) {
      return rows;
    }
    const p = this.page();
    return rows.slice(p.index * p.size, p.index * p.size + p.size);
  });

  protected readonly tableRows = computed(() => {
    const st = this.state();
    return st === 'error' || st === 'empty' || st === 'no-results' ? [] : this.pageRows();
  });

  /**
   * The rows handed to mat-table. mat-table evaluates the detail row's `when` predicate only when its data
   * changes, so a new array (same rows, same trackBy ids) on each expand or collapse re-renders it (CR-F1-16).
   */
  protected readonly tableData = computed(() => {
    this.renderRevision();
    this.expandedId();
    this.groupBy(); // the group heading rows' `when` too, when grouping is switched on or off over the same rows
    return this.tableRows().slice();
  });

  /**
   * Bumps when a shown cell's value or `renderKey` changes for the same rows, e.g. a reference label that arrives after
   * the rows (CR-RB-S6-09). Rows are then drawn again (the revision is part of `trackFn`), so no cell keeps a raw code.
   */
  private readonly cellSignature = computed(() => {
    const key = (v: unknown) => (wcIsMoneyLike(v) ? `${v.amount}|${v.currency ?? ''}` : String(v));
    const cols = this.shownColumns();
    const sig = this.tableRows().map((r) => cols.map((c) => key(c.value(r))).join('\t')).join('\n');
    return `${String(this.renderKey())}\n${sig}`;
  });
  private renderCount = 0;
  private readonly renderRevision = computed(() => {
    this.cellSignature();
    return untracked(() => ++this.renderCount);
  });

  /** The group heading to draw before a row: set only on the first row of each group on the page. */
  protected readonly groupStarts = computed(() => {
    const by = this.groupBy();
    const starts = new Map<string, WcRowGroup>();
    if (!by) {
      return starts;
    }
    let last: string | null = null;
    for (const row of this.tableRows()) {
      const g = by(row);
      if (g && g.id !== last) {
        starts.set(this.trackBy()(row), g);
      }
      last = g?.id ?? null;
    }
    return starts;
  });

  /** N5 / ruling 4: the id of the first row on the page whose inline action is enabled (styled primary). */
  protected readonly firstActionableId = computed(() => {
    if (this.inlineActionStyle() !== 'next-action') {
      return null;
    }
    const eligible = this.nextActionEligible();
    const row = this.tableRows().find((r) => {
      const a = this.inlineFor(r);
      return !!a && !a.disabledReason && (!eligible || eligible(r));
    });
    return row === undefined ? null : this.id(row);
  });

  protected readonly showFooter = computed(() => {
    const st = this.state();
    // 4-Dec-2026: a totals row is of every row; with column filters set it would not add up to the rows shown, so it hides.
    return !!this.footer() && !this.activeFilters() && (st === 'ready' || st === 'refreshing') && this.tableRows().length > 0;
  });

  /** Phone cards: the title and key columns that carry a total (shown in the summary block under the cards). */
  protected readonly footerCardColumns = computed(() => {
    const title = this.titleColumn();
    const cols = [...(title ? [title] : []), ...this.keyColumns().filter((c) => c !== title)];
    return cols.filter((c) => this.hasFooterValue(c));
  });

  protected readonly pageIds = computed(() => this.pageRows().map((r) => this.trackBy()(r)));
  protected readonly pageState = computed(() => wcSelection.pageState(this.selection(), this.pageIds()));
  protected readonly selectionActive = computed(() => this.selection().length > 0 || this.allMatchingSelected());

  protected readonly titleColumn = computed(
    () => this.shownColumns().find((c) => c.priority === 'title') ?? this.shownColumns()[0],
  );
  protected readonly keyColumns = computed(() => {
    // 02-Dec-2026 (re-gate P2): cardFields 'all' lists every shown column but the title and status ones.
    if (this.cardFields() === 'all') {
      const title = this.titleColumn();
      return this.shownColumns().filter((c) => c !== title && c.priority !== 'status');
    }
    return this.shownColumns()
      .filter((c) => c.priority === 'key')
      .slice(0, 3);
  });
  protected readonly statusColumn = computed(() => this.shownColumns().find((c) => c.priority === 'status'));

  protected readonly captionText = computed(() => {
    const s = this.sort();
    const col = s ? this.columns().find((c) => c.id === s.active) : undefined;
    const t = (key: string, params?: Record<string, unknown>) => this.i18n.translate(key, params);
    const base = t('wc.dataTable.caption', { caption: this.caption(), count: formatNumber(this.length()), noun: this.nounText() });
    if (!col) {
      return base;
    }
    const header = isWcTextKey(col.header) ? t(col.header) : col.header;
    return t(s!.direction === 'asc' ? 'wc.dataTable.captionSortedAsc' : 'wc.dataTable.captionSortedDesc', { base, column: header.toLowerCase() });
  });
  protected readonly nounText = computed(() => {
    if (this.length() === 1 && (this.nounOne() || !this.noun())) return this.nounOne() || this.i18n.translate('wc.dataTable.rowOne');
    return this.noun() || this.i18n.translate('wc.dataTable.rows');
  });

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef);
    afterNextRender(() => {
      const ro = new ResizeObserver(([e]) => {
        const pad = parseFloat(getComputedStyle(host.nativeElement).getPropertyValue('--wc-dt-pad'));
        this.cellPadding.set(Number.isFinite(pad) ? pad : 16);
        this.containerWidth.set(Math.floor(e.contentRect.width));
      });
      ro.observe(host.nativeElement);
      this.destroyRef.onDestroy(() => ro.disconnect());
    });
    // Fix wave 3: the width estimate can be short (a chip, a long figure). While the table still scrolls sideways under
    // its sticky actions and a droppable column is left, drop one more — a column is never cut at the right edge when
    // the page has declared one that may go. Reset when the width or the columns change.
    let fitKey = '';
    afterRenderEffect(() => {
      const key = `${this.containerWidth()}|${this.chosenColumns().map((c) => c.id).join()}|${[...this.ruleHidden()].join()}`;
      this.tableData();
      // Fix wave 4 (D-014): the skeleton may be held after the rows arrive, so the table renders later; measure then.
      if (this.loadingShown()) return;
      const hidden = this.fitHidden().length;
      if (key !== fitKey) {
        fitKey = key;
        if (untracked(this.overflowExtra)) {
          this.overflowExtra.set(0);
          return;
        }
      }
      if (this.cards() || this.overflow() !== 'priority' || !this.tableRows().length) return;
      const sc = host.nativeElement.querySelector<HTMLElement>('.wc-dt__scroll');
      if (!sc || sc.scrollWidth <= sc.clientWidth + 1) return;
      const droppable = this.chosenColumns().filter((c) => !this.ruleHidden().has(c.id) && c.hidePriority !== undefined && c.hideable !== false).length;
      if (hidden < droppable) this.overflowExtra.set(hidden + 1);
    });
    // N13: with single selection the rows are one tab stop, so links and buttons inside them leave the tab order
    // (Enter on the row opens the record; pointer users still click the name).
    afterRenderEffect(() => {
      this.tableData();
      this.shownColumns();
      if (!this.singleSelect() || this.cards()) return;
      host.nativeElement.querySelectorAll<HTMLElement>('.wc-dt__row a, .wc-dt__row button, .wc-dt__row [tabindex="0"]').forEach((el) => {
        if (!el.classList.contains('wc-dt__row')) el.tabIndex = -1;
      });
    });
    // Selection is cleared when the query (rows) changes identity set - LT-10.
    let lastIds = '';
    effect(() => {
      const ids = this.rows()
        .map((r) => this.trackBy()(r))
        .join('|');
      untracked(() => {
        if (lastIds && ids !== lastIds && this.clientSide() === false) {
          this.selection.set([]);
          this.allMatchingSelected.set(false);
        }
        lastIds = ids;
      });
    });
  }

  protected id(row: T): string {
    return this.trackBy()(row);
  }

  protected readonly singleSelect = computed(() => this.activeId() !== undefined);
  /** The row that holds the tab stop: the selected one, else the first on the page. */
  protected readonly rovingId = computed(() => {
    const ids = this.tableRows().map((r) => this.id(r));
    const a = this.activeId();
    return a && ids.includes(a) ? a : (ids[0] ?? null);
  });
  protected isActive(row: T): boolean {
    return this.singleSelect() && this.activeId() === this.id(row);
  }
  protected onRowClick(e: Event, row: T): void {
    if (!this.singleSelect() || (e.target as HTMLElement).closest('a, button, input, label, mat-checkbox, .wc-dt__card-detail')) return;
    this.activate.emit({ id: this.id(row), via: 'pointer' });
  }
  protected onRowKey(e: KeyboardEvent, row: T): void {
    if (!this.singleSelect() || e.target !== e.currentTarget) return;
    const rows = this.tableRows();
    const i = rows.indexOf(row);
    const to = e.key === 'ArrowDown' ? i + 1 : e.key === 'ArrowUp' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? rows.length - 1 : null;
    if (e.key === 'Enter') {
      e.preventDefault();
      this.openRow.emit(this.id(row));
    } else if (to !== null) {
      e.preventDefault();
      const next = rows[Math.max(0, Math.min(rows.length - 1, to))];
      if (!next || next === row) return;
      this.activate.emit({ id: this.id(next), via: 'keyboard' });
      const el = (e.currentTarget as HTMLElement).parentElement?.querySelector<HTMLElement>(`[data-row-id="${CSS.escape(this.id(next))}"]`);
      el?.focus();
      el?.scrollIntoView?.({ block: 'nearest' });
    }
  }
  protected onCardKey(e: KeyboardEvent, row: T): void {
    if (!this.singleSelect() || e.target !== e.currentTarget || (e.key !== 'Enter' && e.key !== ' ')) return;
    e.preventDefault();
    this.activate.emit({ id: this.id(row), via: 'keyboard' });
  }

  protected ariaSort(c: WcColumn<T>): string | null {
    const s = this.sort();
    if (!c.sortable) {
      return null;
    }
    if (!s || s.active !== c.id) {
      return 'none';
    }
    return s.direction === 'asc' ? 'ascending' : 'descending';
  }

  protected sortBy(c: WcColumn<T>): void {
    if (!c.sortable) {
      return;
    }
    this.sort.set(wcNextSort(this.sort(), c.id));
    this.page.update((p) => ({ ...p, index: 0 }));
  }

  /** Right-aligned with tabular figures: numeric types, or any column with `align: 'end'` (CR-TODAY-06). */
  protected isNumeric(c: WcColumn<T>): boolean {
    return c.align ? c.align === 'end' : wcIsNumericColumn(c.type);
  }

  /** Cells of a `whole` money column print whole units (N9); `signed` otherwise adds the + sign. */
  protected moneyVariant(c: WcColumn<T>): 'whole' | 'signed' | 'full' {
    return c.whole ? 'whole' : c.signed ? 'signed' : 'full';
  }

  protected text(c: WcColumn<T>, row: T): string {
    const v = c.value(row);
    if (v === null || v === undefined || v === '') {
      return '—';
    }
    switch (c.type) {
      case 'date':
        return formatDate(v as Date | string, { table: true });
      case 'number':
        return formatNumber(v as number, c.decimals ?? 0);
      case 'percent':
        return this.percentText(c, v as number);
      default:
        return String(v);
    }
  }

  /** Percent cells: `signed` adds + to positives and `unit: 'pp'` renders percentage points (CR-PERF-02). */
  private percentText(c: WcColumn<T>, n: number): string {
    const dp = c.decimals ?? 2;
    if (c.unit === 'pp') {
      return c.signed ? formatPercentagePoints(n, dp) : `${formatNumber(n, dp)} pp`;
    }
    return formatPercent(n, dp, !!c.signed);
  }

  /** A money cell: a number, a decimal string, or the contract's `Money` amount - strings stay exact (CR-T2). */
  protected money(c: WcColumn<T>, row: T): number | string | null {
    return moneyAmount(c.value(row));
  }

  protected moneyCurrency(c: WcColumn<T>, row: T): string {
    const v = c.value(row);
    return wcIsMoneyLike(v) && v.currency ? v.currency : this.marketCurrency;
  }

  protected hasFooterValue(c: WcColumn<T>): boolean {
    const v = this.footer()?.values[c.id];
    return v !== null && v !== undefined && v !== '';
  }

  /** A money total: a number, a decimal string such as "1250000.00" (kept exact), or a `Money`. */
  /** Wave 10: a footer keeps its paise (Merge B) unless it names the column in `wholeColumns` (N9 lists). */
  protected footerVariant(c: WcColumn<T>): 'whole' | 'signed' | 'full' {
    if (this.footer()?.wholeColumns?.includes(c.id)) return 'whole';
    return c.signed ? 'signed' : 'full';
  }

  protected footerMoney(c: WcColumn<T>): number | string | null {
    return moneyAmount(this.footer()?.values[c.id]);
  }

  protected footerCurrency(c: WcColumn<T>): string {
    const v = this.footer()?.values[c.id];
    return wcIsMoneyLike(v) && v.currency ? v.currency : this.marketCurrency;
  }

  protected footerText(c: WcColumn<T>): string {
    const v = this.footer()?.values[c.id];
    if (v === null || v === undefined || v === '') {
      return '';
    }
    const n = toNumber(v);
    switch (c.type) {
      case 'number':
        return Number.isFinite(n) ? formatNumber(n, c.decimals ?? 0) : String(v);
      case 'percent':
        return Number.isFinite(n) ? this.percentText(c, n) : String(v);
      default:
        return String(v);
    }
  }

  /** 4-Dec-2026: null for a value that is not one of the four levels (the server may send severity: null). */
  protected severity(c: WcColumn<T>, row: T): WcSeverity | null {
    const v = c.value(row);
    return v === 'critical' || v === 'high' || v === 'medium' || v === 'low' ? v : null;
  }

  protected link(c: WcColumn<T>, row: T): string | null {
    return c.link?.(row) ?? null;
  }

  protected isSelected(row: T): boolean {
    return this.allMatchingSelected() || this.selection().includes(this.id(row));
  }

  protected toggleRow(row: T): void {
    this.allMatchingSelected.set(false);
    this.selection.set(wcSelection.toggle(this.selection(), this.id(row)));
  }

  protected togglePage(): void {
    this.allMatchingSelected.set(false);
    this.selection.set(wcSelection.togglePage(this.selection(), this.pageIds()));
  }

  protected clearSelection(): void {
    this.selection.set([]);
    this.allMatchingSelected.set(false);
  }

  protected emitBulk(id: string): void {
    this.bulkAction.emit({ id, ids: this.selection(), allMatching: this.allMatchingSelected() });
  }

  /** The inline action for a row: the fixed one, or what the row-dependent function returns. */
  protected inlineFor(row: T): WcMenuItem | null {
    const ia = this.inlineAction();
    return typeof ia === 'function' ? ia(row) : ia;
  }

  /** The inline button's variant: tertiary by default; next-action rows are primary (first actionable) or secondary. */
  protected inlineVariant(row: T): 'primary' | 'ghost' | 'tertiary' {
    if (this.inlineActionStyle() !== 'next-action') {
      return 'tertiary';
    }
    return this.firstActionableId() === this.id(row) ? 'primary' : 'ghost';
  }

  protected isGroupStart = (_: number, row: T) => this.groupStarts().has(this.id(row));
  protected groupOf(row: T): WcRowGroup | null {
    return this.groupStarts().get(this.id(row)) ?? null;
  }

  protected runInline(ia: WcMenuItem, row: T): void {
    if (!ia.disabledReason) {
      this.rowAction.emit({ id: ia.id, row });
    }
  }

  protected actionsFor(row: T): WcMenuItem[] {
    const ra = this.rowActions();
    return typeof ra === 'function' ? ra(row) : ra;
  }

  /** A column header as shown (headers may be text keys). */
  private headerText(c: WcColumn<T>): string {
    return isWcTextKey(c.header) ? this.i18n.translate(c.header) : c.header;
  }

  protected rowLabel(row: T): string {
    const c = this.titleColumn();
    return c ? String(c.value(row) ?? '') : this.id(row);
  }

  protected toggleExpand(row: T): void {
    const id = this.id(row);
    this.expandedId.set(this.expandedId() === id ? null : id);
  }

  protected isExpanded = (_: number, row: T) => this.expandedId() === this.id(row);
  protected trackFn = (_: number, row: T) => `${this.trackBy()(row)}#${untracked(this.renderRevision)}`;

  protected onPage(e: WcPageEvent): void {
    this.page.set({ index: e.pageIndex, size: e.pageSize });
  }
}
