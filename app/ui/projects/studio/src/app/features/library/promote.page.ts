import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { LucideArrowLeft, LucideBookPlus, LucideTriangleAlert, LucideCircleCheck } from '@lucide/angular';
import { LibraryApi, newIdempotencyKey } from '@wc/api/lib/domains/library/library.api';
import { findNames, nameForms } from '@wc/api/lib/domains/library/library.names';
import type { AnswerKind, Candidate, CandidateList, PromotionList } from '@wc/api/lib/domains/library/library.models';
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
import { WcEntitlementService, personasFromCapabilities } from '@wc/core';
import { firstValueFrom } from 'rxjs';
import { taskOn } from '../../core/consoles';
import { DS_SCREENS } from '../../policy/policy.generated';
import { ANSWER_TONE, answerState, canEdit, problemStatus, problemText } from './library.shared';

type Tab = 'ready' | 'promoted';

/** A run of text, marked where it names a client. */
export interface Run {
  readonly text: string;
  readonly name: boolean;
}

/**
 * Splits text into runs, marking every client name in full or short form (case and spacing ignored), using the same
 * check as the service so what we mark is what it refuses.
 */
export function nameRuns(text: string, names: readonly string[]): Run[] {
  const forms = names.flatMap((n) => nameForms(n)).sort((x, y) => y.length - x.length)
    .map((f) => f.toLowerCase().split(' ').map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+'));
  if (!text || !forms.length) return [{ text, name: false }];
  const re = new RegExp(`(?<![\\p{L}\\p{N}])(${forms.join('|')})(?![\\p{L}\\p{N}])`, 'giu');
  const out: Run[] = [];
  let at = 0;
  for (const m of text.matchAll(re)) {
    if (m.index! > at) out.push({ text: text.slice(at, m.index), name: false });
    out.push({ text: m[0], name: true });
    at = m.index! + m[0].length;
  }
  if (at < text.length) out.push({ text: text.slice(at), name: false });
  return out;
}

/** The client names still in a text, by the service's own rule. */
export function namesLeft(text: string, names: readonly string[]): string[] {
  return findNames(text, names);
}

/**
 * DS-KNW-13 Promote good bid answers into the library (SC-D25).
 *
 * Architecture (ui-ux-master, 8 Dec 2026): one page, two views. "Ready to promote" lists approved and locked bid
 * answers, grouped by bid; choosing one opens it beside the list with the bid answer (client names marked), the
 * library wording already scrubbed, and the question it answers. Nothing is promoted while a name is left, and the
 * promoted answer waits for the product line approver. "Promoted" shows what made the library; a functional lead sees
 * only their own answers there. Rejected: promoting from the workbench line (it mixes winning a bid with curating).
 * Address: `?tab=`, `?bid=` and `?line=` (bid/line).
 */
@Component({
  selector: 'ds-library-promote',
  imports: [FormsModule, TranslocoPipe, WcPageHeader, WcButton, WcStatusChip, WcBanner, WcSkeleton, WcState, WcField, WcInput, WcSelect],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './promote.page.html',
  styleUrl: './library.scss',
})
export class PromotePage {
  private readonly api = inject(LibraryApi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly toast = inject(WcToastService);
  private readonly i18n = inject(TranslocoService);

  protected readonly I = { back: LucideArrowLeft, promote: LucideBookPlus, warn: LucideTriangleAlert, ok: LucideCircleCheck };
  protected readonly TONE = ANSWER_TONE;

  private readonly params = toSignal(this.route.queryParamMap, { initialValue: this.route.snapshot.queryParamMap });
  protected readonly bidFilter = computed(() => this.params().get('bid'));
  protected readonly lineKey = computed(() => this.params().get('line'));

  protected readonly state = signal<'loading' | 'ready' | 'error' | 'refused'>('loading');
  protected readonly error = signal('');
  protected readonly candidates = signal<CandidateList | null>(null);
  /** False when the person may not promote (a functional lead): only their promoted answers show. */
  protected readonly editor = signal(false);
  /**
   * 9 Dec 2026: whether this person works this screen, from the screen policy. Read-only people (a functional lead)
   * no longer ask for the candidate list just to be refused; the refusal showed as a console error on every visit.
   * A 403 is still handled below, in case the service and the policy disagree.
   */
  private readonly works = (() => {
    const screen = DS_SCREENS.find((s) => s.screenId === 'DS-KNW-13');
    const mine = personasFromCapabilities(inject(WcEntitlementService).granted());
    return !!screen && taskOn(screen, mine)?.mode === 'work';
  })();
  protected readonly promoted = signal<PromotionList | null>(null);
  protected readonly busy = signal(false);

  protected readonly f = { question: signal(''), wording: signal(''), topic: signal(''), kind: signal<AnswerKind>('STANDARD'), owner: signal(''), reviewDate: signal('') };
  protected readonly formError = signal('');
  private key = newIdempotencyKey();

  constructor() {
    void this.load();
    effect(() => {
      const c = this.chosen();
      untracked(() => this.fill(c));
    });
  }

  protected readonly tab = computed<Tab>(() => (this.editor() && this.params().get('tab') !== 'promoted' ? 'ready' : 'promoted'));

  protected async load(): Promise<void> {
    if (!this.promoted()) this.state.set('loading');
    this.error.set('');
    try {
      const [cands, done] = await Promise.all([
        !this.works ? Promise.resolve({ c: null, ok: false }) : firstValueFrom(this.api.candidates()).then((c) => ({ c, ok: true }), (e) => {
          if (problemStatus(e) === 403) return { c: null, ok: false };
          throw e;
        }),
        firstValueFrom(this.api.promotions()),
      ]);
      this.candidates.set(cands.c);
      this.editor.set(cands.ok);
      this.promoted.set(done);
      this.state.set('ready');
    } catch (e) {
      this.error.set(problemText(e, this.t('library.promote.loadError')));
      this.state.set(problemStatus(e) === 403 ? 'refused' : 'error');
    }
  }

  private go(params: Record<string, string | null>, replace = true): void {
    void this.router.navigate([], { queryParams: params, queryParamsHandling: 'merge', replaceUrl: replace });
  }

  protected setTab(t: Tab): void {
    this.go({ tab: t === 'ready' ? null : t, line: null });
  }

  protected setBid(ref: string | null): void {
    this.go({ bid: ref, line: null });
  }

  protected choose(c: Candidate): void {
    this.go({ line: `${c.bidRef}/${c.lineRef}` }, false);
  }

  protected close(): void {
    this.go({ line: null });
  }

  // ------------------------------------------------------------------ what is on screen
  protected readonly items = computed(() => {
    const all = this.candidates()?.items ?? [];
    const b = this.bidFilter();
    return b ? all.filter((c) => c.bidRef === b) : all;
  });
  protected readonly groups = computed(() => {
    const out: { ref: string; title: string; items: Candidate[] }[] = [];
    for (const c of this.items()) {
      let g = out.find((x) => x.ref === c.bidRef);
      if (!g) out.push((g = { ref: c.bidRef, title: c.bidTitle, items: [] }));
      g.items.push(c);
    }
    return out;
  });
  protected readonly chosen = computed(() => {
    const k = this.lineKey();
    return k ? (this.candidates()?.items ?? []).find((c) => `${c.bidRef}/${c.lineRef}` === k) ?? null : null;
  });
  protected readonly ownerOptions = computed<WcOption<string>[]>(() =>
    (this.candidates()?.owners[this.f.kind()] ?? []).map((o) => ({ value: o.login, label: o.name })));
  protected readonly kindOptions = computed<WcOption<AnswerKind>[]>(() => [
    { value: 'STANDARD', label: this.t('library.answers.kind.STANDARD') },
    { value: 'SECURITY', label: this.t('library.answers.kind.SECURITY') },
  ]);
  /** Names the wording or question still carries: the promote button explains itself until they are gone. */
  protected readonly left = computed(() => {
    const c = this.chosen();
    return c ? namesLeft(`${this.f.question()}\n${this.f.wording()}`, c.namesFound ?? []) : [];
  });

  /** Why the promote button cannot be pressed yet, or empty when it can. */
  protected readonly blocked = computed(() => {
    const names = this.left();
    if (names.length) return this.t('library.promote.stillNames', { names: names.join(', ') });
    return this.f.question().trim() ? '' : this.t('library.promote.needQuestion');
  });

  protected runs(c: Candidate) {
    return nameRuns(c.bidAnswer ?? '', c.namesFound ?? []);
  }

  protected edits(c: Candidate, key: string): boolean {
    return canEdit(c.access, key);
  }

  protected date(d: string | undefined): string {
    return d ? formatDate(d) : '';
  }

  protected stateOf(status: string | undefined) {
    return answerState({ status: (status ?? 'DRAFT') as never, stale: false });
  }

  private fill(c: Candidate | null): void {
    this.formError.set('');
    this.key = newIdempotencyKey();
    if (!c) return;
    const kind = c.suggested.kind;
    this.f.question.set('');
    this.f.wording.set(c.suggested.wording);
    this.f.topic.set(c.suggested.topic);
    this.f.kind.set(kind);
    this.f.owner.set(this.candidates()?.owners[kind]?.[0]?.login ?? '');
    this.f.reviewDate.set(this.candidates()?.reviewDates[kind] ?? '');
  }

  protected setKind(k: AnswerKind | null): void {
    const kind = k ?? 'STANDARD';
    this.f.kind.set(kind);
    const owners = this.candidates()?.owners[kind] ?? [];
    if (!owners.some((o) => o.login === this.f.owner())) this.f.owner.set(owners[0]?.login ?? '');
    this.f.reviewDate.set(this.candidates()?.reviewDates[kind] ?? this.f.reviewDate());
  }

  protected async promote(): Promise<void> {
    const c = this.chosen();
    if (!c || this.busy()) return;
    this.busy.set(true);
    this.formError.set('');
    try {
      const r = await firstValueFrom(this.api.promote({
        bidRef: c.bidRef, lineRef: c.lineRef, question: this.f.question().trim(), wording: this.f.wording().trim(),
        topic: this.f.topic().trim() || undefined, kind: this.f.kind(), owner: this.f.owner(), reviewDate: this.f.reviewDate() || undefined,
      }, this.key));
      this.toast.show({ tone: 'success', message: this.t('library.promote.toast.done', { ref: r.answer.ref }) });
      this.go({ line: null });
      await this.load();
    } catch (e) {
      this.formError.set(problemText(e, this.t('library.promote.toast.failed')));
    } finally {
      this.busy.set(false);
    }
  }

  protected t(key: string, params?: Record<string, unknown>): string {
    return this.i18n.translate(key, params);
  }
}
