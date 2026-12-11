import { HttpEvent, HttpEventType } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { LucideArrowLeft, LucideCircleCheck, LucideMerge, LucidePencil, LucidePlus, LucideScale, LucideScissors, LucideTable2, LucideTrash2 } from '@lucide/angular';
import { BidSetupApi } from '@wc/api/lib/domains/bid-setup/bid-setup.api';
import type { ColumnMapping, ImportRow, RfpImport, SectionCount, SplitPart } from '@wc/api/lib/domains/bid-setup/bid-setup.models';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcIconButton } from '@wc/ui/lib/actions/icon-button.component';
import { WcStatusChip } from '@wc/ui/lib/data/status-chip.component';
import { WcBanner, WcProgressBar, WcSkeleton, WcState, WcToastService } from '@wc/ui/lib/feedback';
import { WcField, WcFileUpload, WcInput, WcSegmented, WcSelect, type WcUploadedFile } from '@wc/ui/lib/forms';
import type { WcStep } from '@wc/ui/lib/navigation/stepper.component';
import { WcStepper } from '@wc/ui/lib/navigation/stepper.component';
import { WcPageHeader } from '@wc/ui/lib/shell';
import type { WcOption, WcTone } from '@wc/ui/lib/core/types';
import { Observable, Subject, catchError, finalize, firstValueFrom, takeUntil, tap, throwError } from 'rxjs';
import { screenById, taskOn } from '../../core/consoles';
import { BidLifecycleBar } from './bid-lifecycle-bar.component';
import { BidPicker } from './bid-picker.component';
import { BID, bidSetupContext, edits, fieldLabel, problemCode, problemText, shows } from './bid-setup-context';

const ACCEPT = [
  '.xlsx', '.xls', '.csv',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/vnd.ms-excel', 'text/csv',
];
type StepId = 'upload' | 'map' | 'check' | 'done';
const STEPS: readonly StepId[] = ['upload', 'map', 'check', 'done'];
type MapKey = 'reference' | 'section' | 'requirement' | 'priority';
const BLOCKING = new Set(['noReference', 'duplicateReference', 'longReference', 'noRequirement', 'unknownSection', 'longPriority']);

interface SplitDraft {
  rowId: number;
  original: string;
  parts: { ref: string; text: string }[];
}

/**
 * DS-BID-02 RFP import and line split. One page in four steps, following the import's own status: upload the bank's
 * spreadsheet; map its columns (we guess from the headings); check the lines against the RFP's own count per section,
 * splitting a cell that holds two requirements and joining a requirement that ran onto a second row; then create the
 * lines, which land with each section's owner in the workbench.
 *
 * The functional lead reads the checked lines (lineCountBySection) but changes nothing; what shows follows `access`.
 *
 * 10 Dec 2026: Change reference. A line whose reference the bank used twice (Excel turns 2.10 into 2.1) or left blank
 * gets a one-part edit: the bank's words stay exactly, only the reference changes.
 */
@Component({
  selector: 'ds-rfp-import',
  imports: [
    FormsModule, RouterLink, TranslocoPipe, WcPageHeader, WcButton, WcIconButton, WcBanner, WcProgressBar, WcSkeleton, WcState, WcStatusChip, WcField, WcInput,
    WcSelect, WcSegmented, WcFileUpload, WcStepper, BidPicker, BidLifecycleBar,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './rfp-import.page.html',
  styleUrl: './rfp-import.page.scss',
})
export class RfpImportPage {
  private readonly api = inject(BidSetupApi);
  private readonly toast = inject(WcToastService);
  private readonly i18n = inject(TranslocoService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly cancelUpload$ = new Subject<void>();
  protected readonly ctx = bidSetupContext();
  protected readonly screen = screenById(BID.import);
  /** With no bid on the address: this screen's own route, and what the person comes here to do, for the bid picker. */
  protected readonly ownRoute = this.ctx.routeOf(BID.import);
  protected readonly purpose = (this.screen && taskOn(this.screen, this.ctx.personas())?.purpose) ?? '';
  protected readonly accept = ACCEPT;
  protected readonly icons = {
    back: LucideArrowLeft, split: LucideScissors, merge: LucideMerge, add: LucidePlus, remove: LucideTrash2, done: LucideCircleCheck,
    scale: LucideScale, workbench: LucideTable2, edit: LucidePencil,
  };
  protected readonly label = (field: string) => fieldLabel(BID.import, field);
  protected readonly shows = shows;
  protected readonly edits = edits;
  protected readonly MAP_KEYS: readonly MapKey[] = ['reference', 'section', 'requirement', 'priority'];

  protected readonly state = signal<'loading' | 'ready' | 'none' | 'error' | 'gone'>('loading');
  protected readonly error = signal('');
  protected readonly imp = signal<RfpImport | null>(null);
  protected readonly view = signal<StepId | null>(null);
  protected readonly busy = signal<string | null>(null);
  protected readonly actionError = signal('');
  protected readonly uploadError = signal('');
  protected readonly uploadFiles = signal<WcUploadedFile[]>([]);
  protected readonly uploading = signal(false);
  protected readonly uploadFileName = signal('');
  protected readonly uploadLoadedBytes = signal(0);
  protected readonly uploadTotalBytes = signal(0);
  protected readonly staleNote = signal(false);
  protected readonly mapping = signal<ColumnMapping>({});
  protected readonly counts = signal<Record<string, number | null>>({});
  protected readonly filter = signal<'all' | 'attention'>('attention');
  protected readonly split = signal<SplitDraft | null>(null);
  protected readonly acceptCounts = signal(false);

  protected readonly canUpload = computed(() => this.ctx.modeOn(BID.import) === 'work');
  protected readonly uploadPercent = computed(() => {
    const total = this.uploadTotalBytes();
    if (total <= 0) return 0;
    return Math.min(100, Math.round((this.uploadLoadedBytes() / total) * 100));
  });
  protected readonly uploadProgressLabel = computed(() => {
    const name = this.uploadFileName() || this.i18n.translate('bidSetup.import.uploadLabel');
    return this.uploadPercent() >= 100
      ? this.i18n.translate('bidSetup.import.finalisingFile', { name })
      : this.i18n.translate('bidSetup.import.uploadingFile', { name });
  });
  protected readonly uploadProgressValueText = computed(
    () => `${this.uploadPercent()}% · ${this.formatBytes(this.uploadLoadedBytes())} / ${this.formatBytes(this.uploadTotalBytes())}`,
  );
  /** The step the import is on, from its status; the person may step back to look at an earlier one. */
  protected readonly atStep = computed<StepId>(() => {
    const i = this.imp();
    if (!i) return 'upload';
    return i.status === 'committed' ? 'done' : i.status === 'mapped' ? 'check' : i.status === 'uploaded' ? 'map' : 'upload';
  });
  protected readonly step = computed<StepId>(() => this.view() ?? this.atStep());
  protected readonly steps = computed<WcStep[]>(() => {
    const at = STEPS.indexOf(this.atStep());
    const now = STEPS.indexOf(this.step());
    const done = this.imp()?.status === 'committed';
    return STEPS.map((id, i) => ({
      id,
      label: this.i18n.translate(`bidSetup.import.step.${id}`),
      state: i === now ? 'current' : done || i < at ? 'complete' : i === at ? 'available' : 'locked',
    }));
  });

  protected readonly columnOptions = computed<WcOption<number | null>[]>(() => [
    { value: null, label: this.i18n.translate('bidSetup.import.noColumn') },
    ...(this.imp()?.columns ?? []).map((c) => ({
      value: c.index,
      label: c.header ? this.i18n.translate('bidSetup.import.columnFull', { letter: c.letter, header: c.header }) : this.i18n.translate('bidSetup.import.column', { letter: c.letter }),
      hint: c.sample.slice(0, 60),
    })),
  ]);
  protected readonly filterOptions = computed<WcOption<'all' | 'attention'>[]>(() => [
    { value: 'attention', label: this.i18n.translate('bidSetup.import.filter.attention') },
    { value: 'all', label: this.i18n.translate('bidSetup.import.filter.all') },
  ]);
  protected readonly rows = computed<readonly ImportRow[]>(() => this.imp()?.rows ?? []);
  protected readonly shownRows = computed(() =>
    this.filter() === 'all' ? this.rows() : this.rows().filter((r) => r.problems.length || r.suggestion),
  );
  protected readonly offSections = computed(() => (this.imp()?.counts ?? []).filter((c) => c.status !== 'match'));
  protected readonly countsDirty = computed(() =>
    (this.imp()?.counts ?? []).some((c) => (this.counts()[c.code] ?? null) !== (c.expected ?? null)),
  );
  protected readonly canFix = computed(() => edits(this.imp()?.access, 'mergeOrSplit') && this.imp()?.status === 'mapped');
  protected readonly canCommit = computed(() => edits(this.imp()?.access, 'rfpFile') && this.imp()?.status === 'mapped');
  protected readonly commitBlock = computed(() => {
    const i = this.imp();
    if (!i) return '';
    if ((i.blockers ?? 0) > 0) return this.i18n.translate('bidSetup.import.blockersLeft', { n: i.blockers });
    if (this.countsDirty()) return this.i18n.translate('bidSetup.import.saveCountsFirst');
    if (this.offSections().length && !this.acceptCounts()) {
      return this.i18n.translate('bidSetup.import.countsOff', { sections: this.offSections().map((c) => c.code).join(', ') });
    }
    return '';
  });
  protected readonly mapBlock = computed(() => {
    const m = this.mapping();
    if (m.reference === undefined || m.reference === null) return this.i18n.translate('bidSetup.new.missing', { field: this.i18n.translate('bidSetup.import.reference') });
    if (m.requirement === undefined || m.requirement === null) return this.i18n.translate('bidSetup.new.missing', { field: this.i18n.translate('bidSetup.import.requirement') });
    return '';
  });

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.cancelUpload$.next();
      this.cancelUpload$.complete();
    });
    effect(() => {
      const ref = this.ctx.bid();
      untracked(() => (ref ? void this.load(ref) : this.state.set('gone')));
    });
  }

  protected async load(ref: string): Promise<void> {
    this.abortActiveUpload();
    this.state.set('loading');
    try {
      // Before any upload the service answers the current import with 404, which the browser logs as an error.
      // The bid plan already says whether a file was uploaded, so ask it first and skip that call when there is none.
      // If the plan cannot be read (another screen's access), fall through to the import call as before.
      const plan = await firstValueFrom(this.api.setup(ref)).catch(() => null);
      if (plan?.importStatus === 'none') {
        this.imp.set(null);
        this.state.set('none');
        return;
      }
      this.use(await firstValueFrom(this.api.currentImport(ref)));
      this.state.set('ready');
    } catch (e) {
      const code = problemCode(e);
      if (code === 'NOT-FOUND' && /RFP file/.test(problemText(e, ''))) {
        this.imp.set(null);
        this.state.set('none');
      } else if (code === 'NOT-FOUND' || code?.startsWith('ACCESS')) {
        this.error.set(problemText(e, ''));
        this.state.set('gone');
      } else {
        this.error.set(problemText(e, ''));
        this.state.set('error');
      }
    }
  }

  private use(i: RfpImport): void {
    this.imp.set(i);
    this.view.set(null);
    this.split.set(null);
    this.mapping.set({ ...(i.mapping ?? {}), headerRow: i.headerRow });
    this.counts.set(Object.fromEntries((i.counts ?? []).map((c) => [c.code, c.expected ?? null])));
    if (i.status === 'mapped' && !(i.rows ?? []).some((r) => r.problems.length || r.suggestion)) this.filter.set('all');
  }

  protected goTo(s: WcStep): void {
    const i = STEPS.indexOf(s.id as StepId);
    if (i <= STEPS.indexOf(this.atStep()) && this.imp()?.status !== 'committed') this.view.set(i === STEPS.indexOf(this.atStep()) ? null : STEPS[i]);
  }

  // ------------------------------------------------------------------ upload

  protected readonly uploadFile = (file: File): Observable<HttpEvent<unknown>> => {
    this.uploadError.set('');
    this.busy.set('upload');
    this.uploading.set(true);
    this.uploadFileName.set(file.name);
    this.uploadLoadedBytes.set(0);
    this.uploadTotalBytes.set(file.size);

    return this.api.upload(this.ctx.bid(), file).pipe(
      takeUntil(this.cancelUpload$),
      tap((event) => {
        if (event.type === HttpEventType.UploadProgress) {
          const total = event.total && event.total > 0 ? event.total : file.size;
          this.uploadTotalBytes.set(total);
          this.uploadLoadedBytes.set(Math.min(event.loaded, total));
        } else if (event.type === HttpEventType.Response) {
          this.resetUploadState();
        }
      }),
      catchError((e: unknown) => {
        this.resetUploadState();
        this.uploadError.set(problemText(e, this.i18n.translate('bidSetup.loadError')));
        return throwError(() => e);
      }),
      finalize(() => {
        if (this.uploading()) {
          this.resetUploadState();
        }
      }),
    );
  };

  protected cancelUpload(): void {
    if (!this.uploading()) return;
    this.abortActiveUpload();
    this.toast.show({ tone: 'info', message: this.i18n.translate('bidSetup.import.uploadCancelled') });
  }

  protected onFileRemoved(file: WcUploadedFile): void {
    if (file.status === 'uploading' || file.status === 'scanning') {
      this.resetUploadState();
      this.toast.show({ tone: 'info', message: this.i18n.translate('bidSetup.import.uploadCancelled') });
    }
  }

  private abortActiveUpload(): void {
    if (this.uploading()) {
      this.cancelUpload$.next();
    }
    this.uploadFiles.set([]);
    this.resetUploadState();
  }

  private resetUploadState(): void {
    this.uploading.set(false);
    this.uploadFileName.set('');
    this.uploadLoadedBytes.set(0);
    this.uploadTotalBytes.set(0);
    if (this.busy() === 'upload') {
      this.busy.set(null);
    }
  }

  protected uploaded(body: unknown): void {
    if (!body) return;
    this.uploadFiles.set([]);
    this.resetUploadState();
    this.use(body as RfpImport);
    this.state.set('ready');
  }

  private formatBytes(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  protected fileSize(bytes: number | undefined): string {
    const b = bytes ?? 0;
    return b >= 1024 * 1024
      ? this.i18n.translate('bidSetup.import.size.mb', { n: (b / 1024 / 1024).toFixed(1) })
      : this.i18n.translate('bidSetup.import.size.kb', { n: Math.max(1, Math.round(b / 1024)) });
  }

  // ------------------------------------------------------------------ map

  protected setMap(key: MapKey, col: number | null): void {
    this.mapping.update((m) => ({ ...m, [key]: col ?? undefined }));
  }

  protected setHeaderRow(v: string | number | null): void {
    const n = Number(v);
    this.mapping.update((m) => ({ ...m, headerRow: Number.isFinite(n) && n > 0 ? Math.floor(n) : undefined }));
  }

  protected async readLines(): Promise<void> {
    const i = this.imp();
    if (!i || this.mapBlock()) return;
    const m = this.mapping();
    const body: Record<string, number> = {};
    for (const k of ['headerRow', ...this.MAP_KEYS] as const) {
      const v = m[k];
      if (v !== undefined && v !== null) body[k] = v;
    }
    await this.run('map', () => this.api.mapColumns(this.ctx.bid(), i, body as ColumnMapping));
  }

  // ------------------------------------------------------------------ counts

  protected setCount(code: string, v: string | number | null): void {
    const raw = v === null || v === '' ? null : Number(v);
    this.counts.update((c) => ({ ...c, [code]: raw === null || !Number.isFinite(raw) ? null : Math.max(0, Math.floor(raw)) }));
  }

  protected async saveCounts(): Promise<void> {
    const i = this.imp();
    if (!i) return;
    await this.run('counts', () => this.api.setCounts(this.ctx.bid(), i, this.counts()));
  }

  protected countText(c: SectionCount): string {
    if (c.status === 'match' || c.status === 'missing') return this.i18n.translate(`bidSetup.import.countStatus.${c.status}`);
    return this.i18n.translate(`bidSetup.import.countStatus.${c.status}`, { n: Math.abs((c.expected ?? 0) - c.imported) });
  }

  protected countTone(c: SectionCount): WcTone {
    return c.status === 'match' ? 'success' : c.status === 'missing' ? 'neutral' : 'warning';
  }

  // ------------------------------------------------------------------ rows

  protected isBlocking(r: ImportRow): boolean {
    return r.problems.some((p) => BLOCKING.has(p));
  }

  protected problemTone(p: string): WcTone {
    return BLOCKING.has(p) ? 'error' : 'warning';
  }

  protected startSplit(r: ImportRow): void {
    const text = r.requirement ?? '';
    const s = r.suggestion?.kind === 'split' ? r.suggestion : null;
    const at = s?.at ?? Math.floor(text.length / 2);
    let rest = text.slice(at).trim();
    // The second part starts with its own reference; the parts carry it as a reference, not as text.
    if (s?.ref && rest.startsWith(s.ref)) rest = rest.slice(s.ref.length).trim();
    this.split.set({
      rowId: r.id,
      original: text,
      parts: [{ ref: r.ref ?? '', text: text.slice(0, at).trim() }, { ref: s?.ref ?? '', text: rest }],
    });
    setTimeout(() => document.querySelector<HTMLElement>(`[data-testid="DS-BID-02__split-part-0"]`)?.focus(), 30);
  }

  /** 10 Dec 2026: a one-part edit that keeps the bank's words and changes only the reference (duplicate or blank). */
  protected startRename(r: ImportRow): void {
    this.split.set({ rowId: r.id, original: r.requirement ?? '', parts: [{ ref: r.ref ?? '', text: r.requirement ?? '' }] });
    setTimeout(() => document.querySelector<HTMLElement>(`[data-testid="DS-BID-02__split-ref-0"]`)?.focus(), 30);
  }

  protected canRename(r: ImportRow): boolean {
    return !!r.requirement && r.problems.some((p) => p === 'duplicateReference' || p === 'noReference');
  }

  protected patchPart(i: number, patch: Partial<{ ref: string; text: string }>): void {
    this.split.update((d) => (d ? { ...d, parts: d.parts.map((p, k) => (k === i ? { ...p, ...patch } : p)) } : d));
  }

  protected addPart(): void {
    this.split.update((d) => (d && d.parts.length < 10 ? { ...d, parts: [...d.parts, { ref: '', text: '' }] } : d));
  }

  protected removePart(i: number): void {
    this.split.update((d) => (d && d.parts.length > 2 ? { ...d, parts: d.parts.filter((_, k) => k !== i) } : d));
  }

  protected async doSplit(): Promise<void> {
    const i = this.imp();
    const d = this.split();
    if (!i || !d) return;
    const parts: SplitPart[] = d.parts.map((p) => (p.ref.trim() ? { ref: p.ref.trim(), text: p.text } : { text: p.text }));
    if (await this.run('split', () => this.api.split(this.ctx.bid(), i, d.rowId, parts))) {
      this.toast.show({ tone: 'success', message: this.i18n.translate(parts.length === 1 ? 'bidSetup.import.renamed' : 'bidSetup.import.splitDone') });
    }
  }

  protected async join(r: ImportRow): Promise<void> {
    const i = this.imp();
    const idx = this.rows().findIndex((x) => x.id === r.id);
    const above = r.suggestion?.with ?? this.rows()[idx - 1]?.id;
    if (!i || above === undefined) return;
    if (await this.run('merge', () => this.api.merge(this.ctx.bid(), i, [above, r.id]))) {
      this.toast.show({ tone: 'success', message: this.i18n.translate('bidSetup.import.joined') });
    }
  }

  // ------------------------------------------------------------------ commit

  protected async commit(): Promise<void> {
    const i = this.imp();
    if (!i || this.commitBlock()) return;
    await this.run('commit', () => this.api.commit(this.ctx.bid(), i, this.offSections().length > 0 && this.acceptCounts()));
  }

  /** One step against the service: on a stale version reload and say so; otherwise show the service's words. */
  private async run(name: string, call: () => Observable<RfpImport>): Promise<boolean> {
    if (this.busy()) return false;
    this.busy.set(name);
    this.actionError.set('');
    this.staleNote.set(false);
    try {
      this.use(await firstValueFrom(call()));
      return true;
    } catch (e) {
      if (problemCode(e) === 'VERSION-STALE') {
        await this.load(this.ctx.bid());
        this.staleNote.set(true);
      } else {
        this.actionError.set(problemText(e, this.i18n.translate('bidSetup.loadError')));
      }
      return false;
    } finally {
      this.busy.set(null);
    }
  }

  protected linkTo(screenId: string): string {
    return this.ctx.routeOf(screenId);
  }

  protected opens(screenId: string): boolean {
    return this.ctx.modeOn(screenId) !== null;
  }
}
