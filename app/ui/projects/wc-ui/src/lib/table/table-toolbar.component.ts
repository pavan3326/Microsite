import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { ChangeDetectionStrategy, Component, computed, inject, input, model, output, signal, viewChild } from '@angular/core';
import {
  LucideArrowDownUp,
  LucideListFilter,
  LucideRefreshCw,
  LucideRows3,
  LucideRows4,
} from '@lucide/angular';
import { WcButton } from '../actions/button.component';
import { WcIconButton } from '../actions/icon-button.component';
import { WcBreakpoints } from '../core/breakpoints';
import { WcChip } from '../data/chip.component';
import { WcLabelPipe, isWcTextKey } from '../core/text';
import { formatNumber } from '../format/format';
import { WcSearchField } from '../forms/search-field.component';
import { WcPopover } from '../overlays/popover.directive';
import { WcColumnChooser } from './column-chooser.component';
import { WcExportMenu, WcExportRequest } from './export-menu.component';
import { WC_TABLE_CONTEXT, WcActiveFilter, WcColumnInfo, WcSort, WcSortDirection } from './table.models';

export type WcToolbarFeature = 'search' | 'filters' | 'density' | 'columns' | 'export' | 'refresh' | 'views';

/**
 * B6.2 Table toolbar [M Symphony: title left, Aurum icon tiles right]: title and count
 * ("Showing 24 of 1,312"), scoped quick search (300 ms debounce, 2-character minimum), Filters with
 * the applied count, saved views (projected `[wcToolbarViews]`), density toggle, column chooser,
 * export and refresh; applied filters as removable chips with "Clear all" (LT-07).
 * Phones (RS-05): search stays; Filter and Sort open bottom sheets; chips scroll horizontally.
 */
@Component({
  selector: 'wc-table-toolbar',
  imports: [WcSearchField, WcIconButton, WcButton, WcChip, WcColumnChooser, WcExportMenu, WcPopover, TranslocoPipe, WcLabelPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wc-table-toolbar' },
  templateUrl: './table-toolbar.component.html',
  styleUrl: './table-toolbar.component.scss',
})
export class WcTableToolbar {
  readonly title = input<string>('');
  readonly count = input<{ shown: number; total: number } | null>(null);
  readonly noun = input<string>('');
  /** Fix wave 7 (final recheck Low, "1 items"): the singular for a count of one; defaults to the host table's. */
  readonly nounOne = input<string>('');
  readonly features = input<WcToolbarFeature[]>(['search', 'filters', 'density', 'columns', 'export', 'refresh']);
  /** Search placeholder and accessible name; defaults to the library's "Search". */
  readonly searchScope = input<string>('');
  readonly query = model<string>('');
  readonly filterCount = input<number>(0);
  readonly activeFilters = input<WcActiveFilter[]>([]);
  /** True when the filters differ from the list's declared default (shows "Reset to default"). */
  readonly filtersModified = input<boolean>(false);
  readonly density = model<'comfortable' | 'compact'>('comfortable');
  readonly columns = input<readonly WcColumnInfo[]>([]);
  readonly visibleColumns = model<string[]>([]);
  readonly columnOrder = model<string[]>([]);
  readonly sort = model<WcSort | null>(null);
  readonly exportScopes = input<{ selected: number; page: number; matching: number }>({ selected: 0, page: 0, matching: 0 });
  /** An export job is running (Decision WS-11 / I-03): the export menu shows "Preparing your export…". */
  readonly exporting = input<boolean>(false);
  readonly updatesAvailable = input<number>(0);
  readonly refreshing = input<boolean>(false);
  readonly updatedText = input<string>('');
  readonly label = input<string>('');

  readonly searched = output<string>();
  readonly openFilters = output<void>();
  readonly removeFilter = output<WcActiveFilter>();
  readonly clearFilters = output<void>();
  readonly resetFilters = output<void>();
  readonly refresh = output<void>();
  readonly export = output<WcExportRequest>();

  protected readonly bp = inject(WcBreakpoints);
  private readonly i18n = inject(TranslocoService);
  /** The table this toolbar sits in, if any: a list that is still loading shows no count (not "0 orders", D-014). */
  private readonly table = inject(WC_TABLE_CONTEXT, { optional: true });

  /** Chip text composed here, where text can be translated: facet and value may be keys (features pass keys). */
  protected chipText(f: WcActiveFilter): string {
    if (!f.parts) return isWcTextKey(f.label) ? this.i18n.translate(f.label) : f.label;
    const tr = (s: string) => (isWcTextKey(s) ? this.i18n.translate(s) : s);
    return f.parts.value ? this.i18n.translate('wc.tableToolbar.chip', { facet: tr(f.parts.facet), value: tr(f.parts.value) }) : tr(f.parts.facet);
  }
  protected readonly toolbarLabel = computed(() => {
    if (this.label()) {
      return this.label();
    }
    return this.title() ? this.i18n.translate('wc.tableToolbar.titleTools', { title: this.title() }) : this.i18n.translate('wc.tableToolbar.tools');
  });
  protected readonly refreshLabel = computed(() => {
    if (this.refreshing()) {
      return this.i18n.translate('wc.tableToolbar.refreshing');
    }
    return this.updatedText()
      ? this.i18n.translate('wc.tableToolbar.refreshUpdated', { updated: this.updatedText() })
      : this.i18n.translate('wc.tableToolbar.refresh');
  });
  protected readonly icons = {
    filter: LucideListFilter,
    sort: LucideArrowDownUp,
    refresh: LucideRefreshCw,
    rows3: LucideRows3,
    rows4: LucideRows4,
  };
  protected readonly has = (f: WcToolbarFeature) => this.features().includes(f);
  protected readonly countText = computed(() => {
    const c = this.count();
    if (!c || this.table?.loadingNow()) {
      return '';
    }
    const one = c.total === 1 ? this.nounOne() || this.table?.nounOne?.() || '' : '';
    const params = { shown: formatNumber(c.shown), total: formatNumber(c.total), noun: one || this.noun() };
    const key = c.shown === c.total ? 'wc.tableToolbar.count' : 'wc.tableToolbar.countShowing';
    return this.i18n.translate(this.noun() ? `${key}Noun` : key, params);
  });
  protected readonly sortable = computed(() => this.columns().filter((c) => c.sortable));
  protected readonly draftSort = signal<WcSort | null>(null);
  private readonly sortSheet = viewChild<WcPopover>('sortSheet');

  protected toggleDensity(): void {
    this.density.set(this.density() === 'compact' ? 'comfortable' : 'compact');
  }

  protected openSort(): void {
    this.draftSort.set(this.sort());
  }

  protected setSortColumn(id: string): void {
    this.draftSort.set({ active: id, direction: this.draftSort()?.direction ?? 'asc' });
  }

  protected setSortDirection(direction: WcSortDirection): void {
    const d = this.draftSort();
    if (d) {
      this.draftSort.set({ ...d, direction });
    }
  }

  protected applySort(): void {
    this.sort.set(this.draftSort());
    this.sortSheet()?.close();
  }

  protected clearSort(): void {
    this.draftSort.set(null);
    this.sort.set(null);
    this.sortSheet()?.close();
  }
}
