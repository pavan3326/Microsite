import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { LucideCalendarPlus, LucideSquarePen, LucideTrash2, LucideUserRoundCog } from '@lucide/angular';
import { WcButtonGroup } from '../../actions/button-group.component';
import { WcBanner } from '../../feedback/banner.component';
import { WcToastService } from '../../feedback/toast.service';
import { WcDescriptionList } from '../../data/description-list.component';
import { WcSidePanel } from '../../overlays/side-panel';
import { WcLinkedDetail, WcLinkedDim, WcLinkedHint, WcLinkedView } from '../../layout/linked-view.component';
import { WcDataTable } from '../../table/data-table.component';
import { wcOpenFilterDrawer } from '../../table/filter-panel.component';
import { WcSavedViews } from '../../table/saved-views.component';
import { WcTableToolbar } from '../../table/table-toolbar.component';
import { WcColumn, WcFilterValue, WcSort, WcTableState, wcActiveFilters, wcRemoveFilter } from '../../table/table.models';
import { WC_SEVERITY_ORDER } from '../../core/status';
import { G_CLIENTS, G_FACETS, G_STAGES, G_VALUATION_DATE, GClient } from '../gallery.data';
import { GALLERY_STYLES } from '../gallery.styles';
import { formatDate } from '../../format/format';

interface Holding {
  id: string;
  fund: string;
  wrapper: string;
  units: number;
  price: number;
  value: number;
  weight: number;
  change: number;
}

/** Gallery: B6 tables and lists. */
@Component({
  selector: 'wc-gallery-tables',
  imports: [WcDataTable, WcTableToolbar, WcSavedViews, WcButtonGroup, WcBanner, WcDescriptionList, WcLinkedView, WcLinkedDetail, WcLinkedDim, WcLinkedHint],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './tables.section.html',
  styles: [GALLERY_STYLES],
})
export class WcGalleryTables {
  private readonly panel = inject(WcSidePanel);
  private readonly toasts = inject(WcToastService);

  protected readonly states = [
    { value: 'ready', label: 'Ready' },
    { value: 'loading', label: 'Loading' },
    { value: 'refreshing', label: 'Refreshing' },
    { value: 'empty', label: 'Empty' },
    { value: 'error', label: 'Error' },
  ];
  protected readonly demoState = signal<string>('ready');
  protected readonly query = signal('');
  protected readonly filters = signal<WcFilterValue>({ mine: true });
  protected readonly sort = signal<WcSort | null>({ active: 'name', direction: 'asc' });
  protected readonly page = signal({ index: 0, size: 25 });
  protected readonly selection = signal<string[]>([]);
  protected readonly allMatching = signal(false);
  protected readonly density = signal<'comfortable' | 'compact'>('comfortable');
  protected readonly visibleColumns = signal<string[]>([]);
  protected readonly order = signal<string[]>([]);
  protected readonly view = signal('all');
  protected readonly views = [
    { id: 'all', name: 'All accounts', system: true },
    { id: 'overdue', name: 'My overdue reviews', system: true },
    { id: 'mine-docs', name: 'Documents expiring this quarter' },
  ];

  protected readonly columns: WcColumn<GClient>[] = [
    { id: 'name', header: 'Account', type: 'link', value: (r) => r.name, link: () => '/', sortable: true, hideable: false, priority: 'title' },
    { id: 'id', header: 'Reference', type: 'identifier', value: (r) => r.id, sortable: true, priority: 'none', hidePriority: 4 },
    { id: 'type', header: 'Client type', type: 'text', value: (r) => r.type, sortable: true, priority: 'key', hidePriority: 2, minWidth: 128 },
    { id: 'stage', header: 'Stage', type: 'text', value: (r) => r.stage, sortable: true, sortValue: (r) => G_STAGES.indexOf(r.stage), priority: 'key', minWidth: 128 },
    { id: 'aum', header: 'Assets under management', type: 'money', whole: true, value: (r) => r.aum, sortable: true, priority: 'key' },
    { id: 'change', header: 'Change (quarter)', type: 'money', value: (r) => r.change, sortable: true, adverse: true, signed: true, defaultHidden: true, hidePriority: 5 },
    { id: 'review', header: 'Next review', type: 'date', value: (r) => r.nextReview, sortable: true },
    { id: 'docs', header: 'Documents', type: 'status', value: (r) => r.documents, sortable: true, priority: 'status', hidePriority: 1 },
    { id: 'alert', header: 'Top alert', type: 'severity', value: (r) => r.severity, sortValue: (r) => WC_SEVERITY_ORDER[r.severity], sortable: true, hidePriority: 3 },
    { id: 'manager', header: 'Manager', type: 'text', value: (r) => r.manager, sortable: true, defaultHidden: true, hidePriority: 5 },
    { id: 'reference', header: 'External reference', type: 'text', value: (r) => r.reference, sortable: false, defaultHidden: true, hidePriority: 6 },
  ];

  protected readonly rowActions = [
    { id: 'meeting', label: 'Book meeting…', icon: LucideCalendarPlus },
    { id: 'task', label: 'Raise task…', icon: LucideSquarePen },
    { id: 'reassign', label: 'Reassign…', icon: LucideUserRoundCog },
    { id: 'remove', label: 'Remove from view', icon: LucideTrash2, destructive: true },
  ];
  protected readonly bulkActions = [
    { id: 'reassign', label: 'Reassign…' },
    { id: 'export', label: 'Export selected' },
    { id: 'remove', label: 'Remove from view', destructive: true },
  ];

  protected readonly activeFilters = computed(() => wcActiveFilters(G_FACETS, this.filters()));
  protected readonly filtered = computed(() => {
    const q = this.query().trim().toLowerCase();
    const f = this.filters();
    return G_CLIENTS.filter((h) => {
      const stages = f['stage'] as string[] | undefined;
      if (stages?.length && !stages.includes(h.stage)) {
        return false;
      }
      if (f['documents'] && h.documents !== f['documents']) {
        return false;
      }
      if (f['mine'] && h.manager !== 'Sample Manager A') {
        return false;
      }
      return !q || h.name.toLowerCase().includes(q) || h.reference.toLowerCase().includes(q) || h.id.toLowerCase().includes(q);
    });
  });
  protected readonly tableState = computed<WcTableState>(() => {
    const s = this.demoState();
    if (s !== 'ready') {
      return s as WcTableState;
    }
    return this.filtered().length ? 'ready' : 'no-results';
  });
  protected readonly shown = computed(() => Math.min(this.page().size, this.filtered().length));
  protected readonly trackBy = (h: GClient) => h.id;

  // Holdings grid (data grid: horizontal scroll with a sticky first column on phones)
  protected readonly holdings: Holding[] = [
    ['Sample Hybrid 60/40 Fund', 'Discretionary', 41250.1234, 2.3456],
    ['Sample Global Equity Fund', 'Advisory', 18420.5, 6.9812],
    ['Sample Balanced Fund A', 'Advisory', 22040, 3.1175],
    ['Sample Liquid Fund', 'Discretionary', 84200, 1.0421],
    ['Sample Short Duration Bond Fund', 'Advisory', 30500.75, 0.5521],
    ['Sample Index Fund', 'Discretionary', 9120.3301, 2.4101],
  ].map(([fund, wrapper, units, price], i) => {
    const value = Math.round((units as number) * (price as number) * 100) / 100;
    return { id: `H${i}`, fund: fund as string, wrapper: wrapper as string, units: units as number, price: price as number, value, weight: 0, change: i === 4 ? -1204.4 : 820.15 * (i + 1) };
  });
  protected readonly holdingColumns: WcColumn<Holding>[] = [
    { id: 'fund', header: 'Fund', type: 'text', value: (r) => r.fund, sortable: true, priority: 'title', width: '320px' },
    { id: 'wrapper', header: 'Mandate', type: 'text', value: (r) => r.wrapper, sortable: true },
    { id: 'units', header: 'Units', type: 'number', value: (r) => r.units, decimals: 4, sortable: true },
    { id: 'price', header: 'Price', type: 'money', value: (r) => r.price, sortable: true },
    { id: 'value', header: 'Value', type: 'money', value: (r) => r.value, sortable: true },
    { id: 'change', header: 'Gain or loss', type: 'money', value: (r) => r.change, adverse: true, signed: true, sortable: true },
    // PMS 7 Oct 2026 (CR-PERF-02): a signed percentage-point column, numeric and sortable.
    { id: 'excess', header: 'Excess return', type: 'percent', unit: 'pp', signed: true, decimals: 2, value: (r) => r.change / 1000, sortable: true },
  ];
  protected readonly holdingSort = signal<WcSort | null>({ active: 'value', direction: 'desc' });
  protected readonly holdingTrack = (h: Holding) => h.id;
  protected readonly valuationText = `Values as at ${formatDate(G_VALUATION_DATE)}`;

  protected async openFilters(): Promise<void> {
    const v = await wcOpenFilterDrawer(this.panel, { facets: G_FACETS, value: this.filters(), title: 'Filter accounts' });
    if (v) {
      this.filters.set(v);
      this.page.set({ ...this.page(), index: 0 });
    }
  }

  protected removeFilter(chip: Parameters<typeof wcRemoveFilter>[1]): void {
    this.filters.set(wcRemoveFilter(this.filters(), chip));
  }

  protected onRow(e: { id: string; row: GClient }): void {
    this.toasts.show({ message: `${e.id === 'remove' ? 'Removed from view' : 'Opened ' + e.id + ' for'}: ${e.row.name}`, undo: e.id === 'remove' ? () => undefined : undefined });
  }

  protected onBulk(e: { id: string; ids: string[]; allMatching: boolean }): void {
    const n = e.allMatching ? this.filtered().length : e.ids.length;
    this.toasts.show({ message: `${n} accounts: ${e.id}`, tone: 'info' });
    this.selection.set([]);
  }

  // Linked list and chart (N13): the holdings as the list, a sentence as the detail; a short pause stands in for the read.
  protected readonly linkedIds = this.holdings.map((h) => h.id);
  protected readonly linkedColumns: WcColumn<Holding>[] = [
    { id: 'fund', header: 'Fund', type: 'text', value: (r) => r.fund, priority: 'title' },
    { id: 'weight', header: 'Weight', type: 'percent', value: (r) => r.weight, decimals: 2, priority: 'key' },
    { id: 'change', header: 'Change', type: 'percent', value: (r) => r.change, decimals: 2, signed: true, priority: 'key' },
  ];
  protected readonly linkedName = (id: string) => this.holdings.find((h) => h.id === id)?.fund ?? id;
  protected readonly linkedBusy = signal(false);
  protected readonly linkedOpened = signal<string | null>(null);
  private readonly linkedShown = signal<string | null>(null);
  protected readonly linkedSentence = computed(() => {
    const h = this.holdings.find((x) => x.id === (this.linkedShown() ?? this.linkedIds[0]));
    return h ? `${h.fund} is ${h.weight.toFixed(2)}% of the account.` : '';
  });
  protected linkedLoad(): void {
    this.linkedBusy.set(true);
    setTimeout(() => {
      this.linkedShown.set(new URLSearchParams(location.search).get('sel'));
      this.linkedBusy.set(false);
    }, 500);
  }
}
