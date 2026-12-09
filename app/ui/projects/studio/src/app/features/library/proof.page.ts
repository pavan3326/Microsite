import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { LucideArchive, LucideArrowLeft, LucideCheck, LucideHandshake, LucidePencil, LucidePlus, LucideScale, LucideUndo2 } from '@lucide/angular';
import { LibraryApi, newIdempotencyKey } from '@wc/api/lib/domains/library/library.api';
import type { Proof, ProofAction, ProofChange, ProofKind, ProofList, ProofView } from '@wc/api/lib/domains/library/library.models';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import type { WcOption } from '@wc/ui/lib/core/types';
import { WcStatusChip } from '@wc/ui/lib/data/status-chip.component';
import { WcBanner, WcToastService } from '@wc/ui/lib/feedback';
import { WcSkeleton } from '@wc/ui/lib/feedback/skeleton.component';
import { WcState } from '@wc/ui/lib/feedback/state.component';
import { WcField } from '@wc/ui/lib/forms/field.component';
import { WcInput } from '@wc/ui/lib/forms/input.directive';
import { WcSelect } from '@wc/ui/lib/forms/select.component';
import { formatDate } from '@wc/ui/lib/format/format';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { firstValueFrom } from 'rxjs';
import { PROOF_TONE, canEdit, canSee, problemStatus, problemText } from './library.shared';

type Mode = 'view' | 'edit' | 'new';
type Pending = ProofAction | 'pick';
const VIEWS: readonly ProofView[] = ['all', 'usable', 'with_legal', 'draft', 'not_covered', 'expired', 'retired'];
const KINDS: readonly ProofKind[] = ['CASE_STUDY', 'REFERENCE', 'AWARD'];

/**
 * DS-KNW-07 Proof library (SC-B10): case studies, references and awards, each with the client's consent and a date
 * after which it can no longer be used.
 *
 * Architecture (ui-ux-master, 8 Dec 2026): master-detail, as the answer library. Whether proof can be used today is
 * the first thing on every row. A content editor adds proof and sends it to legal; legal confirms the consent covers
 * the use or sends it back with a note, from the "With legal" filter; a seller sees only proof they can use and picks
 * it for a pursuit. Expired or unconfirmed proof is never offered to a seller (the service leaves it out and refuses a
 * pick). Rejected: a separate legal page (the same record, read with a different question). Address: `?q=`, `?view=`,
 * `?kind=` and `?proof=`.
 */
@Component({
  selector: 'ds-library-proof',
  imports: [FormsModule, TranslocoPipe, WcPageHeader, WcButton, WcStatusChip, WcBanner, WcSkeleton, WcState, WcField, WcInput, WcSelect],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './proof.page.html',
  styleUrl: './library.scss',
})
export class ProofPage {
  private readonly api = inject(LibraryApi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly toast = inject(WcToastService);
  private readonly i18n = inject(TranslocoService);

  protected readonly I = { add: LucidePlus, back: LucideArrowLeft, edit: LucidePencil, legal: LucideScale, confirm: LucideCheck, decline: LucideUndo2, retire: LucideArchive, pick: LucideHandshake };
  protected readonly TONE = PROOF_TONE;
  protected readonly KINDS = KINDS;

  private readonly params = toSignal(this.route.queryParamMap, { initialValue: this.route.snapshot.queryParamMap });
  protected readonly q = computed(() => this.params().get('q') ?? '');
  protected readonly view = computed<ProofView>(() => {
    const v = this.params().get('view') as ProofView | null;
    return v && VIEWS.includes(v) ? v : 'all';
  });
  protected readonly kind = computed<ProofKind | null>(() => {
    const k = this.params().get('kind') as ProofKind | null;
    return k && KINDS.includes(k) ? k : null;
  });
  protected readonly selectedRef = computed(() => this.params().get('proof'));

  protected readonly state = signal<'loading' | 'ready' | 'error' | 'refused'>('loading');
  protected readonly error = signal('');
  protected readonly list = signal<ProofList | null>(null);
  protected readonly detail = signal<Proof | null>(null);
  protected readonly detailState = signal<'idle' | 'loading' | 'ready' | 'gone'>('idle');
  protected readonly mode = signal<Mode>('view');
  protected readonly busy = signal(false);
  protected readonly searchText = signal('');
  protected readonly pending = signal<Pending | null>(null);
  protected readonly note = signal('');
  protected readonly formError = signal('');
  protected readonly f = {
    kind: signal<ProofKind | ''>(''), title: signal(''), summary: signal(''), client: signal(''), clientLabel: signal(''), consent: signal(''),
    useUntil: signal(''), segment: signal(''), region: signal(''),
  };
  private key = newIdempotencyKey();

  constructor() {
    effect(() => {
      const query = { q: this.q(), view: this.view(), kind: this.kind() };
      untracked(() => {
        this.searchText.set(query.q);
        void this.load();
      });
    });
    effect(() => {
      const ref = this.selectedRef();
      untracked(() => void this.open(ref));
    });
  }

  protected async load(): Promise<void> {
    if (!this.list()) this.state.set('loading');
    this.error.set('');
    try {
      this.list.set(await firstValueFrom(this.api.listProof({ q: this.q() || undefined, state: this.view(), kind: this.kind() })));
      this.state.set('ready');
    } catch (e) {
      this.error.set(problemText(e, this.t('library.proof.loadError')));
      this.state.set(problemStatus(e) === 403 ? 'refused' : 'error');
    }
  }

  private async open(ref: string | null): Promise<void> {
    this.pending.set(null);
    if (this.mode() === 'new' && !ref) return;
    this.mode.set('view');
    if (!ref) {
      this.detail.set(null);
      this.detailState.set('idle');
      return;
    }
    this.detailState.set('loading');
    try {
      this.detail.set(await firstValueFrom(this.api.getProof(ref)));
      this.detailState.set('ready');
    } catch {
      this.detail.set(null);
      this.detailState.set('gone');
    }
  }

  private go(params: Record<string, string | null>, replace = true): void {
    void this.router.navigate([], { queryParams: params, queryParamsHandling: 'merge', replaceUrl: replace });
  }

  protected search(text: string): void {
    this.go({ q: text.trim() || null });
  }

  protected setView(v: ProofView): void {
    this.go({ view: v === 'all' ? null : v });
  }

  protected setKind(k: string): void {
    this.go({ kind: k || null });
  }

  protected select(ref: string): void {
    this.mode.set('view');
    this.go({ proof: ref }, false);
  }

  protected close(): void {
    this.mode.set('view');
    this.go({ proof: null });
  }

  protected clearFilters(): void {
    this.go({ q: null, view: null, kind: null });
  }

  // ------------------------------------------------------------------ what is on screen
  protected readonly create = computed(() => this.list()?.create ?? { ok: false });
  /** A seller (no editing, no legal review) sees only usable proof, so the state filters say nothing to them. */
  protected readonly seller = computed(() => {
    const l = this.list();
    if (!l || this.create().ok) return false;
    return l.items.some((p) => p.actions.pick.ok) || l.counts.all === l.counts.usable;
  });
  protected readonly legal = computed(() => !this.create().ok && !this.seller());
  protected readonly views = computed(() => (this.seller() ? [] : VIEWS));
  protected readonly filtered = computed(() => !!this.q() || this.view() !== 'all' || !!this.kind());
  protected readonly showDetail = computed(() => this.mode() === 'new' || !!this.selectedRef());
  protected readonly waitingLegal = computed(() => this.list()?.counts.with_legal ?? 0);
  protected readonly kindOptions = computed<WcOption<string>[]>(() => KINDS.map((k) => ({ value: k, label: this.t(`library.proof.kind.${k}`) })));
  protected readonly regionOptions = computed<WcOption<string>[]>(() => [
    { value: '', label: this.t('library.answers.everyRegion') },
    ...(this.create().regions ?? []).map((r) => ({ value: r.code, label: r.name })),
  ]);

  protected who(p: Proof): string {
    return p.clientLabel || p.client || this.t('library.proof.noClient');
  }

  protected date(d: string | undefined): string {
    return d ? formatDate(d) : '';
  }

  protected see(p: Proof, key: string): boolean {
    return canSee(p.access, key);
  }

  protected edits(key: string): boolean {
    return canEdit(this.mode() === 'new' ? this.create().access : this.detail()?.access, key);
  }

  protected regionName(code: string | undefined): string {
    if (!code) return this.t('library.answers.everyRegion');
    return this.create().regions?.find((r) => r.code === code)?.name ?? code;
  }

  // ------------------------------------------------------------------ new and edit
  protected startNew(): void {
    if (!this.create().ok) return;
    this.key = newIdempotencyKey();
    for (const s of Object.values(this.f)) (s as ReturnType<typeof signal<string>>).set('');
    this.formError.set('');
    this.mode.set('new');
    this.go({ proof: null });
  }

  protected startEdit(): void {
    const p = this.detail();
    if (!p?.actions.edit.ok) return;
    this.f.kind.set(p.kind ?? '');
    this.f.title.set(p.title ?? '');
    this.f.summary.set(p.summary ?? '');
    this.f.client.set(p.client ?? '');
    this.f.clientLabel.set(p.clientLabel ?? '');
    this.f.consent.set(p.consent ?? '');
    this.f.useUntil.set(p.useUntil ?? '');
    this.f.segment.set(p.segment ?? '');
    this.f.region.set(p.region ?? '');
    this.formError.set('');
    this.mode.set('edit');
  }

  protected cancelForm(): void {
    this.mode.set('view');
  }

  private changes(p: Proof | null): ProofChange {
    const out: Record<string, unknown> = {};
    const put = (key: keyof typeof this.f, was: string | undefined, nullable = false) => {
      if (!this.edits(key)) return;
      const v = String(this.f[key]()).trim();
      if (v === (was ?? '')) return;
      if (!v && !p) return;
      out[key] = v || (nullable ? null : v);
    };
    put('kind', p?.kind);
    put('title', p?.title);
    put('summary', p?.summary);
    put('client', p?.client, true);
    put('clientLabel', p?.clientLabel, true);
    put('consent', p?.consent, true);
    put('useUntil', p?.useUntil);
    put('segment', p?.segment, true);
    put('region', p?.region, true);
    return out as ProofChange;
  }

  protected async save(): Promise<void> {
    if (this.busy()) return;
    const isNew = this.mode() === 'new';
    const p = isNew ? null : this.detail();
    const body = this.changes(p);
    if (!isNew && !Object.keys(body).length) {
      this.mode.set('view');
      return;
    }
    this.busy.set(true);
    this.formError.set('');
    try {
      const saved = isNew ? await firstValueFrom(this.api.createProof(body, this.key)) : await firstValueFrom(this.api.updateProof(p!, body));
      const lost = !isNew && p && p.status !== 'DRAFT' && saved.status === 'DRAFT';
      this.toast.show({ tone: 'success', message: this.t(isNew ? 'library.proof.toast.created' : lost ? 'library.proof.toast.savedDraft' : 'library.proof.toast.saved') });
      this.mode.set('view');
      this.detail.set(saved);
      this.detailState.set('ready');
      if (isNew) this.select(saved.ref);
      await this.load();
    } catch (e) {
      this.formError.set(problemText(e, this.t('library.proof.toast.failed')));
    } finally {
      this.busy.set(false);
    }
  }

  // ------------------------------------------------------------------ decisions
  protected ask(action: Pending): void {
    const p = this.detail();
    if (!p) return;
    const key = action === 'send-to-legal' ? 'sendToLegal' : action;
    if (!p.actions[key as keyof Proof['actions']].ok) return;
    if (action === 'send-to-legal') {
      void this.act(action, {});
      return;
    }
    this.note.set('');
    this.pending.set(action);
  }

  protected confirm(): void {
    const a = this.pending();
    if (!a) return;
    if (a === 'pick') {
      void this.pick();
      return;
    }
    const text = this.note().trim();
    void this.act(a, a === 'retire' ? { reason: text } : { note: text || undefined });
  }

  private async act(action: ProofAction, body: { note?: string; reason?: string }): Promise<void> {
    const p = this.detail();
    if (!p || this.busy()) return;
    this.busy.set(true);
    try {
      this.detail.set(await firstValueFrom(this.api.proofAction(p, action, body)));
      this.pending.set(null);
      this.toast.show({ tone: 'success', message: this.t(`library.proof.toast.${action}`) });
      await this.load();
    } catch (e) {
      this.toast.show({ tone: 'error', message: problemText(e, this.t('library.proof.toast.failed')) });
      if (problemStatus(e) === 412) await this.open(p.ref);
    } finally {
      this.busy.set(false);
    }
  }

  private async pick(): Promise<void> {
    const p = this.detail();
    if (!p || this.busy()) return;
    this.busy.set(true);
    try {
      this.detail.set(await firstValueFrom(this.api.pickProof(p.ref, this.note().trim())));
      this.pending.set(null);
      this.toast.show({ tone: 'success', message: this.t('library.proof.toast.pick') });
      await this.load();
    } catch (e) {
      this.toast.show({ tone: 'error', message: problemText(e, this.t('library.proof.toast.failed')) });
    } finally {
      this.busy.set(false);
    }
  }

  protected t(key: string, params?: Record<string, unknown>): string {
    return this.i18n.translate(key, params);
  }
}
