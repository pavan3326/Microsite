import { ChangeDetectionStrategy, Component, TemplateRef, computed, inject, signal, viewChild } from '@angular/core';
import { Router } from '@angular/router';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { LucideUsers } from '@lucide/angular';
import { AdminApi } from '@wc/api/lib/domains/admin/admin.api';
import type { AccessOptions, ConfigList, LinePage, LineSummary } from '@wc/api/lib/domains/admin/admin.models';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import type { WcMenuItem } from '@wc/ui/lib/core/types';
import { WcStatusChip } from '@wc/ui/lib/data/status-chip.component';
import { WcBanner, WcToastService } from '@wc/ui/lib/feedback';
import { WcSidePanel } from '@wc/ui/lib/overlays';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { WcDataTable, WcRowAction } from '@wc/ui/lib/table/data-table.component';
import type { WcColumn, WcTableState } from '@wc/ui/lib/table/table.models';
import { firstValueFrom } from 'rxjs';
import { screenById, screenRoute } from '../../core/consoles';
import { problemText } from './admin.shared';
import { LinePanel, LinePanelData, LinePanelResult } from './line.panel';

type Load = 'loading' | 'ready' | 'error';

/**
 * DS-ADM-11 Product line registry (SC-B01).
 *
 * Strategy: an administrator registers a product line (its business unit, regions and opportunity types) so deals can
 * be raised against it; that line's own administrator completes what the studio needs to answer for it: a summary,
 * the release we quote against and where its knowledge comes from. A line is ready once those three are in.
 * Architecture: one list with a side panel per line, the same panel registering a new one. Rejected: a page per line,
 * which is too much for seven fields. The owner group is one click away, on its own page.
 * Interaction: lines by name; lines still missing details carry a chip saying so and the person who can finish them
 * sees a banner; each field in the panel is editable only where the service allows it.
 */
@Component({
  selector: 'ds-adm-lines',
  imports: [WcPageHeader, WcDataTable, WcStatusChip, WcBanner, WcButton, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './product-lines.page.html',
  styleUrl: './people-access.page.scss',
})
export class ProductLinesPage {
  private readonly api = inject(AdminApi);
  private readonly router = inject(Router);
  private readonly panel = inject(WcSidePanel);
  private readonly toast = inject(WcToastService);
  private readonly i18n = inject(TranslocoService);

  protected readonly load = signal<Load>('loading');
  protected readonly error = signal('');
  protected readonly stale = signal(false);
  protected readonly page = signal<LinePage | null>(null);
  private options: AccessOptions | null = null;
  private types: ConfigList | null = null;
  private releases: ConfigList | null = null;

  protected readonly rows = computed(() => this.page()?.items ?? []);
  protected readonly toFinish = computed(() => this.rows().filter((l) => l.canEdit && l.missing.length).length);
  protected readonly canRegister = computed(() => this.page()?.actions.includes('register') ?? false);

  private readonly lineCell = viewChild.required<TemplateRef<{ $implicit: LineSummary }>>('lineCell');
  private readonly statusCell = viewChild.required<TemplateRef<{ $implicit: LineSummary }>>('statusCell');
  protected readonly columns = computed<WcColumn<LineSummary>[]>(() => [
    { id: 'line', header: this.t('lines.col.line'), type: 'custom', value: (l) => l.name, cell: this.lineCell(), priority: 'title', width: '32%' },
    { id: 'regions', header: this.t('lines.col.regions'), type: 'text', value: (l) => l.regions.map((r) => r.name).join(', '), priority: 'key', hidePriority: 2 },
    { id: 'types', header: this.t('lines.col.types'), type: 'text', value: (l) => l.opportunityTypes.map((t) => this.typeLabel(t)).join(', '), priority: 'key', hidePriority: 3 },
    { id: 'status', header: this.t('lines.col.status'), type: 'custom', value: (l) => l.status, cell: this.statusCell(), priority: 'status', minWidth: 170 },
  ]);

  constructor() {
    void this.reload();
  }

  protected t(key: string, params?: Record<string, unknown>): string {
    return this.i18n.translate(`admin.${key}`, params);
  }

  protected readonly track = (l: LineSummary) => l.code;
  protected typeLabel(code: string): string {
    return this.types?.values.find((v) => v.code === code)?.label ?? code;
  }

  protected async reload(): Promise<void> {
    this.load.set('loading');
    try {
      const [page, opts, types, releases] = await Promise.all([
        firstValueFrom(this.api.lines()),
        firstValueFrom(this.api.options()).catch(() => null),
        firstValueFrom(this.api.configList('OPPORTUNITY_TYPE')).catch(() => null),
        firstValueFrom(this.api.configList('PRODUCT_RELEASE')).catch(() => null),
      ]);
      this.options = opts;
      this.types = types;
      this.releases = releases;
      this.page.set(page);
      this.load.set('ready');
    } catch (e) {
      this.error.set(problemText(e, ''));
      this.load.set('error');
    }
  }

  protected state(): WcTableState {
    const s = this.load();
    if (s === 'loading') return 'loading';
    if (s === 'error') return 'error';
    return this.rows().length ? 'ready' : 'empty';
  }

  protected readonly rowActions = (l: LineSummary): WcMenuItem[] =>
    l.mine || this.canRegister() ? [{ id: 'group', label: this.t('lines.openGroup'), icon: LucideUsers }] : [];

  protected onRowAction(e: WcRowAction<LineSummary>): void {
    if (e.id === 'group') this.openGroup(e.row.code);
  }

  protected openGroup(code: string): void {
    const s = screenById('DS-ADM-02');
    if (s) void this.router.navigate([screenRoute(s)], { queryParams: { line: code } });
  }

  protected open(code?: string): void {
    const ref = this.panel.open<LinePanel, LinePanelData, LinePanelResult>(LinePanel, {
      data: { code, options: this.options, types: this.types, releases: this.releases },
      modal: true,
      width: 'medium',
      surfaceName: 'admin.lines.surface',
    });
    ref.afterClosed().subscribe(async (r) => {
      if (!r) return;
      if (r.kind === 'stale') this.stale.set(true);
      else this.toast.show({ tone: 'success', message: this.t(code ? 'lines.saved' : 'lines.registered', { name: r.line.name }) });
      try {
        this.page.set(await firstValueFrom(this.api.lines()));
      } catch {
        /* the list keeps what it had */
      }
    });
  }
}
