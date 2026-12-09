import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { LucideArrowLeft, LucideCheck, LucideClockAlert, LucidePencil, LucidePlus, LucideSend, LucideShieldCheck, LucideUndo2, LucideArchive, LucideRefreshCw } from '@lucide/angular';
import { WcSessionService } from '@wc/core';
import { LibraryApi, newIdempotencyKey } from '@wc/api/lib/domains/library/library.api';
import type { Answer, AnswerAction, AnswerChange, AnswerKind, AnswerList, AnswerView } from '@wc/api/lib/domains/library/library.models';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcIcon } from '@wc/ui/lib/core/icon.component';
import { WcStatusChip } from '@wc/ui/lib/data/status-chip.component';
import { WcBanner, WcToastService } from '@wc/ui/lib/feedback';
import { WcSkeleton } from '@wc/ui/lib/feedback/skeleton.component';
import { WcState } from '@wc/ui/lib/feedback/state.component';
import { WcField } from '@wc/ui/lib/forms/field.component';
import { WcInput } from '@wc/ui/lib/forms/input.directive';
import { WcSelect } from '@wc/ui/lib/forms/select.component';
import type { WcOption } from '@wc/ui/lib/core/types';
import { formatDate } from '@wc/ui/lib/format/format';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { firstValueFrom } from 'rxjs';
import { ANSWER_TONE, AnswerState, answerState, canEdit, canSee, daysBetween, problemStatus, problemText } from './library.shared';

type Mode = 'view' | 'edit' | 'new';
const VIEWS: readonly AnswerView[] = ['all', 'current', 'stale', 'in_review', 'draft', 'retired', 'mine'];

/**
 * DS-KNW-06 Answer and security library (SC-B08).
 *
 * Architecture (ui-ux-master, 8 Dec 2026): one master-detail page. Search and the status filters (with their counts)
 * sit above the list; the chosen answer opens beside the list on a wide screen and in place of it on a phone, with a
 * way back. Content editors and the technical lead write and curate; the product line approver approves or returns;
 * a functional lead finds approved answers only (the service decides). A stale answer shows as stale everywhere and
 * says who must review it. Rejected: one page per answer (loses the list while reading) and a grid (answers are prose).
 *
 * What a person may do is the server's answer (`actions`); what they see is its field policy. Address: `?q=`,
 * `?view=`, `?kind=` and `?answer=`.
 */
@Component({
  selector: 'ds-library-answers',
  imports: [FormsModule, TranslocoPipe, WcPageHeader, WcButton, WcIcon, WcStatusChip, WcBanner, WcSkeleton, WcState, WcField, WcInput, WcSelect],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './answers.page.html',
  styleUrl: './library.scss',
})
export class AnswersPage {
  private readonly api = inject(LibraryApi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly session = inject(WcSessionService);
  private readonly toast = inject(WcToastService);
  private readonly i18n = inject(TranslocoService);

  protected readonly I = {
    add: LucidePlus, back: LucideArrowLeft, edit: LucidePencil, send: LucideSend, approve: LucideCheck, ret: LucideUndo2,
    review: LucideRefreshCw, retire: LucideArchive, stale: LucideClockAlert, security: LucideShieldCheck,
  };
  protected readonly VIEWS = VIEWS;
  protected readonly TONE = ANSWER_TONE;

  private readonly params = toSignal(this.route.queryParamMap, { initialValue: this.route.snapshot.queryParamMap });
  protected readonly q = computed(() => this.params().get('q') ?? '');
  protected readonly view = computed<AnswerView>(() => {
    const v = this.params().get('view') as AnswerView | null;
    return v && VIEWS.includes(v) ? v : 'all';
  });
  protected readonly kind = computed<AnswerKind | null>(() => {
    const k = this.params().get('kind');
    return k === 'STANDARD' || k === 'SECURITY' ? k : null;
  });
  protected readonly selectedRef = computed(() => this.params().get('answer'));
  protected readonly today = computed(() => this.session.businessDate() ?? '2027-01-11');

  protected readonly state = signal<'loading' | 'ready' | 'error' | 'refused'>('loading');
  protected readonly error = signal('');
  protected readonly list = signal<AnswerList | null>(null);
  protected readonly detail = signal<Answer | null>(null);
  protected readonly detailState = signal<'idle' | 'loading' | 'ready' | 'gone'>('idle');
  protected readonly mode = signal<Mode>('view');
  protected readonly busy = signal(false);
  protected readonly searchText = signal('');

  /** The form, for a new answer or an edit. */
  protected readonly f = {
    topic: signal(''), question: signal(''), answerText: signal(''), source: signal(''), release: signal(''),
    reviewDate: signal(''), region: signal(''), owner: signal(''),
  };
  protected readonly formError = signal('');
  /** The decision that needs a note or a date before it is sent. */
  protected readonly pending = signal<AnswerAction | null>(null);
  protected readonly note = signal('');
  protected readonly nextReview = signal('');
  private createKey = newIdempotencyKey();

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

  // ------------------------------------------------------------------ loading
  protected async load(): Promise<void> {
    if (!this.list()) this.state.set('loading');
    this.error.set('');
    try {
      this.list.set(await firstValueFrom(this.api.listAnswers({ q: this.q() || undefined, status: this.view(), kind: this.kind() })));
      this.state.set('ready');
    } catch (e) {
      this.error.set(problemText(e, this.t('library.answers.loadError')));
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
      this.detail.set(await firstValueFrom(this.api.getAnswer(ref)));
      this.detailState.set('ready');
    } catch {
      this.detail.set(null);
      this.detailState.set('gone');
    }
  }

  // ------------------------------------------------------------------ navigation
  private go(params: Record<string, string | null>): void {
    void this.router.navigate([], { queryParams: params, queryParamsHandling: 'merge', replaceUrl: true });
  }

  protected search(text: string): void {
    this.go({ q: text.trim() || null });
  }

  protected setView(v: AnswerView): void {
    this.go({ view: v === 'all' ? null : v });
  }

  protected setKind(k: string): void {
    this.go({ kind: k || null });
  }

  protected select(ref: string): void {
    this.mode.set('view');
    void this.router.navigate([], { queryParams: { answer: ref }, queryParamsHandling: 'merge' });
  }

  protected close(): void {
    this.mode.set('view');
    this.go({ answer: null });
  }

  protected clearFilters(): void {
    this.go({ q: null, view: null, kind: null });
  }

  // ------------------------------------------------------------------ what is on screen
  protected readonly items = computed(() => this.list()?.items ?? []);
  protected readonly filtered = computed(() => !!this.q() || this.view() !== 'all' || !!this.kind());
  protected readonly create = computed(() => this.list()?.create ?? { ok: false });
  /** Readers (a functional lead) see approved answers only, so they get a plain explanation and no curation filters. */
  protected readonly reader = computed(() => !this.create().ok && !this.items().some((a) => a.status !== 'APPROVED') && (this.list()?.counts.in_review ?? 0) === 0 && (this.list()?.counts.draft ?? 0) === 0);
  protected readonly views = computed(() => (this.reader() ? VIEWS.filter((v) => v === 'all' || v === 'current' || v === 'stale') : VIEWS));
  protected readonly showDetail = computed(() => this.mode() === 'new' || !!this.selectedRef());

  protected stateOf(a: Answer): AnswerState {
    return answerState(a);
  }

  protected staleDays(a: Answer): number {
    return a.reviewDate ? daysBetween(a.reviewDate, this.today()) : 0;
  }

  protected date(d: string | undefined): string {
    return d ? formatDate(d) : '';
  }

  protected see(a: { access: Readonly<Record<string, string>> } | null | undefined, key: string): boolean {
    return canSee(a?.access, key);
  }

  protected edits(key: string): boolean {
    if (this.mode() === 'new') return canEdit(this.create().access, key);
    return canEdit(this.detail()?.access, key);
  }

  protected readonly regionOptions = computed<WcOption<string>[]>(() => [
    { value: '', label: this.t('library.answers.everyRegion') },
    ...(this.create().regions ?? []).map((r) => ({ value: r.code, label: r.name })),
  ]);
  protected readonly ownerOptions = computed<WcOption<string>[]>(() => (this.create().owners ?? []).map((o) => ({ value: o.login, label: o.name })));
  /**
   * The owner can be picked only from people who may own this answer. The choices we have are for a new answer of the
   * caller's own kind on their own line, so editing an answer of another kind or line keeps its owner (code review
   * 9 Dec 2026: offering the wrong people led to a refusal on save).
   */
  protected readonly ownerChoice = computed(() => {
    const c = this.create();
    if ((c.owners?.length ?? 0) < 2) return false;
    if (this.mode() === 'new') return true;
    const a = this.detail();
    return !!a && a.kind === c.kind && a.productLine === c.productLine && !!c.owners?.some((o) => o.login === a.owner?.login);
  });

  protected regionName(code: string | undefined): string {
    if (!code) return this.t('library.answers.everyRegion');
    return this.create().regions?.find((r) => r.code === code)?.name ?? code;
  }

  // ------------------------------------------------------------------ new and edit
  protected startNew(): void {
    const c = this.create();
    if (!c.ok) return;
    this.mode.set('new');
    this.formError.set('');
    this.createKey = newIdempotencyKey();
    this.f.topic.set('');
    this.f.question.set('');
    this.f.answerText.set('');
    this.f.source.set('');
    this.f.release.set('');
    this.f.reviewDate.set(c.reviewDate ?? '');
    this.f.region.set('');
    this.f.owner.set('');
    this.go({ answer: null });
  }

  protected startEdit(): void {
    const a = this.detail();
    if (!a?.actions.edit.ok) return;
    this.formError.set('');
    this.f.topic.set(a.topic ?? '');
    this.f.question.set(a.question ?? '');
    this.f.answerText.set(a.answerText ?? '');
    this.f.source.set(a.source?.text ?? '');
    this.f.release.set(a.source?.release ?? '');
    this.f.reviewDate.set(a.reviewDate ?? '');
    this.f.region.set(a.region ?? '');
    this.f.owner.set(a.owner?.login ?? '');
    this.mode.set('edit');
  }

  protected cancelForm(): void {
    this.mode.set('view');
    this.formError.set('');
  }

  /** Only the fields this person may change, and only those that changed. */
  private changes(a: Answer | null): AnswerChange {
    const out: Record<string, unknown> = {};
    const put = (key: string, value: unknown, was: unknown) => {
      if (this.edits(key) && value !== was) out[key] = value;
    };
    put('topic', this.f.topic().trim(), a?.topic ?? '');
    put('question', this.f.question().trim(), a?.question ?? '');
    put('answerText', this.f.answerText().trim(), a?.answerText ?? '');
    const src = this.f.source().trim();
    const rel = this.f.release().trim();
    if (this.edits('source') && (src !== (a?.source?.text ?? '') || rel !== (a?.source?.release ?? ''))) {
      out['source'] = src ? { text: src, ...(rel ? { release: rel } : {}) } : null;
    }
    if (!(a && a.status === 'APPROVED')) put('reviewDate', this.f.reviewDate() || undefined, a?.reviewDate);
    put('region', this.f.region() || null, a?.region ?? null);
    if (this.edits('owner') && this.f.owner() && this.f.owner() !== (a?.owner?.login ?? '')) out['owner'] = this.f.owner();
    for (const k of Object.keys(out)) if (out[k] === undefined || (out[k] === null && !a)) delete out[k];
    return out as AnswerChange;
  }

  protected async save(): Promise<void> {
    if (this.busy()) return;
    const isNew = this.mode() === 'new';
    const a = isNew ? null : this.detail();
    const body = this.changes(a);
    if (!isNew && !Object.keys(body).length) {
      this.mode.set('view');
      return;
    }
    this.busy.set(true);
    this.formError.set('');
    try {
      const saved = isNew ? await firstValueFrom(this.api.createAnswer(body, this.createKey)) : await firstValueFrom(this.api.updateAnswer(a!, body));
      this.toast.show({ tone: 'success', message: this.t(isNew ? 'library.answers.toast.created' : saved.status === 'DRAFT' && a?.status !== 'DRAFT' ? 'library.answers.toast.savedDraft' : 'library.answers.toast.saved') });
      this.mode.set('view');
      this.detail.set(saved);
      this.detailState.set('ready');
      if (isNew) this.select(saved.ref);
      await this.load();
    } catch (e) {
      this.formError.set(problemText(e, this.t('library.answers.toast.failed')));
    } finally {
      this.busy.set(false);
    }
  }

  // ------------------------------------------------------------------ decisions
  protected ask(action: AnswerAction): void {
    const a = this.detail();
    if (!a || !a.actions[action].ok) return;
    if (action === 'submit') {
      void this.act('submit', {});
      return;
    }
    this.note.set('');
    this.nextReview.set('');
    this.pending.set(action);
  }

  protected confirm(): void {
    const p = this.pending();
    if (!p) return;
    const body: { note?: string; reason?: string; reviewDate?: string } = {};
    if (p === 'approve' || p === 'return') body.note = this.note().trim() || undefined;
    if (p === 'retire') body.reason = this.note().trim();
    if (p === 'review' && this.nextReview()) body.reviewDate = this.nextReview();
    void this.act(p, body);
  }

  private async act(action: AnswerAction, body: { note?: string; reason?: string; reviewDate?: string }): Promise<void> {
    const a = this.detail();
    if (!a || this.busy()) return;
    this.busy.set(true);
    try {
      const next = await firstValueFrom(this.api.answerAction(a, action, body));
      this.detail.set(next);
      this.pending.set(null);
      this.toast.show({ tone: 'success', message: this.t(`library.answers.toast.${action}`) });
      await this.load();
    } catch (e) {
      this.toast.show({ tone: 'error', message: problemText(e, this.t('library.answers.toast.failed')) });
      if (problemStatus(e) === 412) await this.open(a.ref);
    } finally {
      this.busy.set(false);
    }
  }

  protected t(key: string, params?: Record<string, unknown>): string {
    return this.i18n.translate(key, params);
  }
}
