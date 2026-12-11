import { ChangeDetectionStrategy, Component, TemplateRef, computed, inject, signal, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { LucideArchiveRestore, LucideArrowDown, LucideArrowUp, LucideArchive, LucidePencil } from '@lucide/angular';
import { AdminApi, newIdempotencyKey } from '@wc/api/lib/domains/admin/admin.api';
import type { AccessOptions, ListDetail, ListSummary, ListValue, ScopeKind } from '@wc/api/lib/domains/admin/admin.models';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import type { WcMenuItem, WcOption } from '@wc/ui/lib/core/types';
import { WcStatusChip } from '@wc/ui/lib/data/status-chip.component';
import { WcBanner, WcToastService } from '@wc/ui/lib/feedback';
import { WcField, WcInput, WcSelect } from '@wc/ui/lib/forms';
import { WcDialog } from '@wc/ui/lib/overlays';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { WcDataTable, WcRowAction } from '@wc/ui/lib/table/data-table.component';
import type { WcColumn, WcTableState } from '@wc/ui/lib/table/table.models';
import { Observable, firstValueFrom } from 'rxjs';
import { isStale, problemText } from './admin.shared';
import { NoteDialog, NoteDialogData, NoteDialogResult } from './note.dialog';

type Load = 'loading' | 'ready' | 'error';

/**
 * DS-ADM-03 Lists (SC-A05).
 *
 * Strategy: the pick lists the other screens offer (meeting types, outcome reasons, product releases and so on) are
 * kept here, by the role that owns each list: an administrator for all of them, sales operations for the sales lists,
 * a line administrator reads the values their line uses. A value is added, renamed, moved or retired at a scope. A
 * retired value stays readable on old records and is no longer offered on new ones.
 * Architecture: master and detail on one page: the lists down the side, the chosen list's values beside it, because a
 * person maintains one list at a time and moves between a few. Rejected: one long table of every value, which mixes
 * lists that have nothing to do with each other. Add sits above the values; rename asks in a dialog.
 * Interaction: values in the order the screens show them; retired values hidden until asked for; the "used by"
 * count says what a change touches; fixed lists can be renamed but not grown or shrunk, and say so.
 */
@Component({
  selector: 'ds-adm-lists',
  imports: [WcPageHeader, WcDataTable, WcStatusChip, WcBanner, WcButton, WcField, WcInput, WcSelect, FormsModule, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './lists.page.html',
  styleUrl: './lists.page.scss',
})
export class ListsPage {
  private readonly api = inject(AdminApi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly dialog = inject(WcDialog);
  private readonly toast = inject(WcToastService);
  private readonly i18n = inject(TranslocoService);
  private readonly params = toSignal(this.route.queryParamMap, { initialValue: this.route.snapshot.queryParamMap });

  protected readonly load = signal<Load>('loading');
  protected readonly detailLoad = signal<Load>('loading');
  protected readonly error = signal('');
  protected readonly stale = signal(false);
  protected readonly lists = signal<readonly ListSummary[]>([]);
  protected readonly detail = signal<ListDetail | null>(null);
  protected readonly options = signal<AccessOptions | null>(null);
  protected readonly showRetired = signal(false);
  protected readonly busy = signal(false);

  // add form
  private key = newIdempotencyKey();
  protected readonly label = signal('');
  protected readonly kind = signal<ScopeKind>('global');
  protected readonly code = signal<string | null>(null);
  protected readonly addError = signal('');

  protected readonly selected = computed(() => {
    const asked = this.params().get('list');
    const l = this.lists();
    return l.find((x) => x.code === asked)?.code ?? l[0]?.code ?? null;
  });
  protected readonly summary = computed(() => this.lists().find((l) => l.code === this.selected()) ?? null);
  protected readonly rows = computed(() => (this.detail()?.values ?? []).filter((v) => this.showRetired() || v.active));
  protected readonly retiredCount = computed(() => (this.detail()?.values ?? []).filter((v) => !v.active).length);
  protected readonly canAdd = computed(() => this.detail()?.actions.includes('addValue') ?? false);
  protected readonly showsUse = computed(() => !!this.detail()?.access['whereUsed']);
  protected readonly kindOptions = computed<WcOption<ScopeKind>[]>(() => {
    const kinds: ScopeKind[] = this.options() ? ['global', 'businessUnit', 'productLine', 'region'] : ['global'];
    return kinds.map((k) => ({ value: k, label: this.t(`scopeKind.${k}`) }));
  });
  protected readonly codeOptions = computed<WcOption<string>[]>(() => {
    const s = this.options()?.scopes;
    if (!s) return [];
    if (this.kind() === 'businessUnit') return s.businessUnits.map((x) => ({ value: x.code, label: x.name }));
    if (this.kind() === 'productLine') return s.productLines.map((x) => ({ value: x.code, label: x.name }));
    if (this.kind() === 'region') return s.regions.map((x) => ({ value: x.code, label: x.name }));
    return [];
  });
  protected readonly addReason = computed(() => {
    if (!this.label().trim()) return this.t('lists.fillLabel');
    if (this.kind() !== 'global' && !this.code()) return this.t('lists.fillScope');
    return '';
  });

  private readonly valueCell = viewChild.required<TemplateRef<{ $implicit: ListValue }>>('valueCell');
  private readonly stateCell = viewChild.required<TemplateRef<{ $implicit: ListValue }>>('stateCell');
  protected readonly columns = computed<WcColumn<ListValue>[]>(() => {
    const c: WcColumn<ListValue>[] = [
      { id: 'label', header: this.t('lists.col.label'), type: 'custom', value: (v) => v.label, cell: this.valueCell(), priority: 'title', width: '38%' },
      { id: 'scope', header: this.t('lists.col.scope'), type: 'text', value: (v) => v.scope.name, priority: 'key' },
    ];
    if (this.showsUse()) c.push({ id: 'used', header: this.t('lists.col.used'), type: 'number', value: (v) => v.usedBy ?? 0, priority: 'key', hidePriority: 2, minWidth: 90 });
    c.push({ id: 'state', header: this.t('lists.col.state'), type: 'custom', value: (v) => (v.active ? 1 : 0), cell: this.stateCell(), priority: 'status', minWidth: 120 });
    return c;
  });

  constructor() {
    void this.start();
  }

  protected t(key: string, params?: Record<string, unknown>): string {
    return this.i18n.translate(`admin.${key}`, params);
  }

  protected readonly trackValue = (v: ListValue) => String(v.id);

  private async start(): Promise<void> {
    this.load.set('loading');
    try {
      this.lists.set((await firstValueFrom(this.api.lists())).items);
      try {
        this.options.set(await firstValueFrom(this.api.options()));
      } catch {
        this.options.set(null); // values can still be added everywhere
      }
      this.load.set('ready');
      await this.openList();
    } catch (e) {
      this.error.set(problemText(e, ''));
      this.load.set('error');
    }
  }

  protected retry(): void {
    void this.start();
  }

  protected async openList(): Promise<void> {
    const code = this.selected();
    if (!code) return;
    this.detailLoad.set('loading');
    try {
      this.detail.set(await firstValueFrom(this.api.list(code)));
      this.detailLoad.set('ready');
    } catch (e) {
      this.error.set(problemText(e, ''));
      this.detailLoad.set('error');
    }
  }

  protected pick(code: string): void {
    if (code === this.selected()) return;
    this.resetAdd();
    this.showRetired.set(false);
    void this.router.navigate([], { queryParams: { list: code }, queryParamsHandling: 'merge', replaceUrl: true }).then(() => this.openList());
  }

  protected state(): WcTableState {
    const s = this.detailLoad();
    if (s === 'loading') return 'loading';
    if (s === 'error') return 'error';
    return this.rows().length ? 'ready' : 'empty';
  }

  private resetAdd(): void {
    this.label.set('');
    this.kind.set('global');
    this.code.set(null);
    this.addError.set('');
    this.key = newIdempotencyKey();
  }

  protected setKind(k: ScopeKind | null): void {
    this.kind.set(k ?? 'global');
    this.code.set(null);
  }

  /** Refreshes the open list and the counts beside it. */
  private async refresh(): Promise<void> {
    const code = this.selected();
    if (!code) return;
    const [l, d] = await Promise.all([firstValueFrom(this.api.lists()), firstValueFrom(this.api.list(code))]);
    this.lists.set(l.items);
    this.detail.set(d);
  }

  protected async add(): Promise<void> {
    const code = this.selected();
    if (!code || this.busy() || this.addReason()) return;
    this.busy.set(true);
    this.addError.set('');
    try {
      const k = this.kind();
      const v = await firstValueFrom(
        this.api.addValue(code, { label: this.label().trim(), ...(k === 'global' ? {} : { scope: { kind: k, code: this.code()! } }) }, this.key),
      );
      this.resetAdd();
      await this.refresh();
      this.toast.show({ tone: 'success', message: this.t('lists.added', { label: v.label }) });
    } catch (e) {
      this.addError.set(problemText(e, this.t('failed')));
    } finally {
      this.busy.set(false);
    }
  }

  protected readonly rowActions = (v: ListValue): WcMenuItem[] => {
    const m: WcMenuItem[] = [];
    if (v.actions.includes('rename')) m.push({ id: 'rename', label: this.t('lists.rename'), icon: LucidePencil });
    if (v.actions.includes('moveUp')) m.push({ id: 'moveUp', label: this.t('lists.moveUp'), icon: LucideArrowUp });
    if (v.actions.includes('moveDown')) m.push({ id: 'moveDown', label: this.t('lists.moveDown'), icon: LucideArrowDown });
    if (v.actions.includes('retire')) m.push({ id: 'retire', label: this.t('lists.retire'), icon: LucideArchive });
    if (v.actions.includes('restore')) m.push({ id: 'restore', label: this.t('lists.restore'), icon: LucideArchiveRestore });
    return m;
  };

  protected onRowAction(e: WcRowAction<ListValue>): void {
    const v = e.row;
    const code = this.selected()!;
    if (e.id === 'rename') void this.rename(v);
    else if (e.id === 'moveUp' || e.id === 'moveDown') {
      // the service reads `order` as a place among the active values (0 is the top), not the stored sort number
      const at = (this.detail()?.values ?? []).filter((x) => x.active).findIndex((x) => x.id === v.id);
      void this.change(() => this.api.updateValue(code, v.id, v.version, { order: at + (e.id === 'moveUp' ? -1 : 1) }), this.t('lists.moved', { label: v.label }));
    }
    else if (e.id === 'retire') void this.retire(v);
    else if (e.id === 'restore') void this.change(() => this.api.retireValue(code, v.id, v.version, false), this.t('lists.restored', { label: v.label }));
  }

  private async rename(v: ListValue): Promise<void> {
    const code = this.selected()!;
    const ref = this.dialog.open<NoteDialog<ListValue>, NoteDialogData<ListValue>, NoteDialogResult<ListValue>>(NoteDialog, {
      size: 'medium',
      data: {
        title: this.t('lists.renameTitle', { label: v.label }),
        subtitle: this.detail()?.name,
        body: v.usedBy ? this.t('lists.renameBodyUsed', { count: v.usedBy }) : this.t('lists.renameBody'),
        label: this.t('lists.col.label'),
        initial: v.label,
        required: true,
        multiline: false,
        maxLength: 200,
        confirmLabel: this.t('lists.renameDo'),
        fillReason: this.t('lists.fillLabel'),
        failed: this.t('failed'),
        send: (text) => this.api.updateValue(code, v.id, v.version, { label: text }),
        testId: 'DS-ADM-03__rename',
      },
    });
    const r = await firstValueFrom(ref.afterClosed());
    if (!r) return;
    if (r.kind === 'stale') return this.staleReload();
    await this.refresh();
    this.toast.show({ tone: 'success', message: this.t('lists.renamed', { label: r.value.label }) });
  }

  private async retire(v: ListValue): Promise<void> {
    const ok = await this.dialog.confirm({
      tone: 'warning',
      title: this.t('lists.retireTitle', { label: v.label }),
      body: v.usedBy ? this.t('lists.retireBodyUsed', { count: v.usedBy }) : this.t('lists.retireBody'),
      confirmLabel: this.t('lists.retireDo'),
    });
    if (!ok) return;
    await this.change(() => this.api.retireValue(this.selected()!, v.id, v.version, true), this.t('lists.retired', { label: v.label }));
  }

  private async change(call: () => Observable<ListValue>, done: string): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    try {
      await firstValueFrom(call());
      await this.refresh();
      this.toast.show({ tone: 'success', message: done });
    } catch (e) {
      if (isStale(e)) await this.staleReload();
      else this.toast.show({ tone: 'error', message: problemText(e, this.t('failed')) });
    } finally {
      this.busy.set(false);
    }
  }

  private async staleReload(): Promise<void> {
    await this.refresh();
    this.stale.set(true);
  }
}
