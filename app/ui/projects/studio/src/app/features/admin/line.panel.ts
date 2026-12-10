import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { AdminApi, newIdempotencyKey } from '@wc/api/lib/domains/admin/admin.api';
import type { AccessOptions, ConfigList, Line, LineChange, Scope } from '@wc/api/lib/domains/admin/admin.models';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import type { WcOption } from '@wc/ui/lib/core/types';
import { WcBanner } from '@wc/ui/lib/feedback';
import { WcField, WcInput, WcMultiSelect, WcSegmented, WcSelect } from '@wc/ui/lib/forms';
import { WC_SIDE_PANEL_DATA, WcSidePanelRef, WcSidePanelShell } from '@wc/ui/lib/overlays';
import { firstValueFrom } from 'rxjs';
import { isStale, problemText } from './admin.shared';

export interface LinePanelData {
  /** Absent: register a new line. */
  readonly code?: string;
  readonly options: AccessOptions | null;
  readonly types: ConfigList | null;
  readonly releases: ConfigList | null;
}

export type LinePanelResult = { readonly kind: 'saved'; readonly line: Line } | { readonly kind: 'stale' };

/**
 * One product line (DS-ADM-11, side panel). Registering asks for the name, business unit, regions and opportunity
 * types; the line's own administrator then completes the summary, the release we quote against and where its
 * knowledge comes from. Each field is editable only where the service says so; the rest reads.
 */
@Component({
  selector: 'ds-adm-line',
  imports: [WcSidePanelShell, WcButton, WcBanner, WcField, WcInput, WcSelect, WcMultiSelect, WcSegmented, FormsModule, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './line.panel.html',
  styleUrl: './person.panel.scss',
})
export class LinePanel {
  protected readonly data = inject<LinePanelData>(WC_SIDE_PANEL_DATA);
  protected readonly ref = inject<WcSidePanelRef<LinePanelResult>>(WcSidePanelRef);
  private readonly api = inject(AdminApi);
  private readonly i18n = inject(TranslocoService);
  private readonly key = newIdempotencyKey();

  protected readonly isNew = !this.data.code;
  protected readonly line = signal<Line | null>(null);
  protected readonly loadError = signal('');
  protected readonly error = signal('');
  protected readonly busy = signal(false);

  protected readonly name = signal('');
  protected readonly bu = signal<string | null>(null);
  protected readonly regions = signal<string[]>([]);
  protected readonly types = signal<string[]>([]);
  protected readonly summary = signal('');
  protected readonly release = signal<string | null>(null);
  protected readonly source = signal<string | null>(null);

  protected readonly edits = (f: string) => (this.isNew ? true : this.line()?.access[f] === 'edit');
  protected readonly anyEdit = computed(() => this.isNew || Object.values(this.line()?.access ?? {}).includes('edit'));

  protected readonly buOptions = computed<WcOption<string>[]>(() => (this.data.options?.scopes.businessUnits ?? []).map((b) => ({ value: b.code, label: b.name })));
  protected readonly regionOptions = computed<WcOption<string>[]>(() => {
    // 10-Dec-2026 write sweep: regions are geography. Today every seeded region is tagged to Wealth, which left a
    // Capital Markets line with no region to pick (the server accepts any region). Narrow to the unit's own regions
    // only when it has some; otherwise offer them all.
    const bu = this.isNew ? this.bu() : this.line()?.businessUnit.code;
    const all = this.data.options?.scopes.regions ?? [];
    const own = all.filter((r) => !bu || !r.businessUnit || r.businessUnit === bu);
    return (own.length ? own : all).map((r) => ({ value: r.code, label: r.name }));
  });
  protected readonly typeOptions = computed<WcOption<string>[]>(() => (this.data.types?.values ?? []).filter((v) => !v.retired).map((v) => ({ value: v.code, label: v.label })));
  protected readonly regionName = (r: Scope) => r.name;
  protected readonly typeLabel = (code: string) => this.data.types?.values.find((v) => v.code === code)?.label ?? code;
  protected readonly releaseOptions = computed<WcOption<string>[]>(() => {
    const code = this.line()?.code;
    return (this.data.releases?.values ?? [])
      .filter((v) => !v.retired && (!v.scope || v.scope.value === code))
      .map((v) => ({ value: v.code, label: v.label }));
  });
  protected readonly releaseLabel = computed(() => this.data.releases?.values.find((v) => v.code === this.line()?.currentRelease)?.label ?? this.line()?.currentRelease ?? '');
  protected readonly sourceOptions = computed<WcOption<string>[]>(() => [
    { value: 'MSOCK', label: this.t('lines.source.MSOCK') },
    { value: 'TEMPLATE', label: this.t('lines.source.TEMPLATE') },
  ]);

  protected readonly reason = computed(() => {
    if (!this.name().trim()) return this.t('lines.fillName');
    if (this.isNew && !this.bu()) return this.t('lines.fillBu');
    if (!this.regions().length) return this.t('lines.fillRegions');
    if (!this.types().length) return this.t('lines.fillTypes');
    return '';
  });

  constructor() {
    if (this.data.code) void this.load();
  }

  protected t(key: string, params?: Record<string, unknown>): string {
    return this.i18n.translate(`admin.${key}`, params);
  }

  protected retry(): void {
    void this.load();
  }

  private async load(): Promise<void> {
    this.loadError.set('');
    try {
      const l = await firstValueFrom(this.api.line(this.data.code!));
      this.line.set(l);
      this.name.set(l.name);
      this.regions.set(l.regions.map((r) => r.code ?? ''));
      this.types.set([...l.opportunityTypes]);
      this.summary.set(l.summary ?? '');
      this.release.set(l.currentRelease ?? null);
      this.source.set(l.knowledgeSource ?? null);
    } catch (e) {
      this.loadError.set(problemText(e, this.t('loadError')));
    }
  }

  protected async save(): Promise<void> {
    if (this.busy() || this.reason()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      if (this.isNew) {
        const l = await firstValueFrom(this.api.registerLine({ name: this.name().trim(), businessUnit: this.bu()!, regions: this.regions(), opportunityTypes: this.types() }, this.key));
        this.ref.forceClose({ kind: 'saved', line: l });
        return;
      }
      const l = this.line()!;
      const body: LineChange = {};
      const w = body as Record<string, unknown>;
      if (this.edits('name') && this.name().trim() !== l.name) w['name'] = this.name().trim();
      if (this.edits('regions')) w['regions'] = this.regions();
      if (this.edits('opportunityTypes')) w['opportunityTypes'] = this.types();
      if (this.edits('summary')) w['summary'] = this.summary().trim() || null;
      if (this.edits('currentRelease')) w['currentRelease'] = this.release();
      if (this.edits('knowledgeSource')) w['knowledgeSource'] = this.source();
      this.ref.forceClose({ kind: 'saved', line: await firstValueFrom(this.api.updateLine(l.code, l.version, body)) });
    } catch (e) {
      if (isStale(e)) this.ref.forceClose({ kind: 'stale' });
      else this.error.set(problemText(e, this.t('failed')));
    } finally {
      this.busy.set(false);
    }
  }
}
