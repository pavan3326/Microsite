import { HttpEvent, HttpResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { LucideArrowLeft, LucideCircleCheck, LucidePlus, LucideTrash2 } from '@lucide/angular';
import { ApiError } from '@wc/core';
import { MeetingApi } from '@wc/api/lib/domains/meeting/meeting.api';
import type { Meeting, MinutesDraft } from '@wc/api/lib/domains/meeting/meeting.models';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcIconButton } from '@wc/ui/lib/actions/icon-button.component';
import { WcStatusChip } from '@wc/ui/lib/data/status-chip.component';
import { WcBanner, WcSkeleton, WcState, WcToastService } from '@wc/ui/lib/feedback';
import { WcAutosize, WcDateInput, WcField, WcFileUpload, WcInput, WcSegmented, WcSelect } from '@wc/ui/lib/forms';
import { WcDatePipe } from '@wc/ui/lib/format/pipes';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { Observable, catchError, firstValueFrom, from, map, switchMap, throwError } from 'rxjs';
import { screenById } from '../../core/consoles';
import { MTG, dealTeam, edits, fieldLabel, listLabel, meetingPageContext, problemText, toDate, toIsoDate } from './meeting-context';
import { SourceLine, linesFromFile, linesFromText, loadLines, saveLines } from './minutes-source';

interface EditDecision {
  readonly key: string;
  readonly id?: string;
  readonly text: string;
  readonly decidedById: number | null;
  readonly decidedByRaw?: string;
  readonly reason: string;
  readonly sourceLine?: number;
}

interface EditAction {
  readonly key: string;
  readonly id?: string;
  readonly text: string;
  readonly ownerId: number | null;
  readonly ownerRaw?: string;
  readonly dueDate: Date | null;
  readonly dueRaw?: string;
  readonly sourceLine?: number;
}

/** Something to fill before confirming: the words, and the row to take the person to. */
interface Blocker {
  readonly text: string;
  readonly target: string;
}

const ACCEPT = ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/pdf', 'text/plain', 'text/vtt'];

/**
 * DS-MTG-02 Upload minutes and check the draft (slice 1a). A step within one meeting (`?meeting=`).
 *
 * - No draft yet: upload a Word, PDF, text or transcript file (10 MB), or type the notes. The reader drafts a summary,
 *   decisions and actions, each tied to the line it came from.
 * - A draft: the source lines on the left, the draft on the right to correct. An owner or date the reader could not
 *   match is left empty and marked, with what the notes said. On a phone, one side at a time.
 * - Confirm stays unavailable, with the reason, until the summary and every action's owner and due date are in. It
 *   saves the draft first, then confirms against that version (If-Match), so nobody confirms what they did not see.
 * - Without a meeting on the address: the person's meetings still waiting for minutes.
 */
@Component({
  selector: 'ds-minutes-check',
  imports: [
    WcPageHeader, WcButton, WcIconButton, WcAutosize, WcStatusChip, WcBanner, WcSkeleton, WcState, WcField, WcInput, WcSelect, WcDateInput, WcFileUpload,
    WcSegmented, FormsModule, RouterLink, TranslocoPipe, WcDatePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './minutes-check.page.html',
  styleUrl: './minutes-check.page.scss',
})
export class MinutesCheckPage {
  private readonly api = inject(MeetingApi);
  private readonly router = inject(Router);
  private readonly toast = inject(WcToastService);
  private readonly i18n = inject(TranslocoService);
  protected readonly ctx = meetingPageContext();
  protected readonly icons = { back: LucideArrowLeft, add: LucidePlus, remove: LucideTrash2, confirm: LucideCircleCheck };
  protected readonly screen = screenById(MTG.minutes);
  protected readonly accept = ACCEPT;
  protected readonly listLabel = listLabel;

  protected readonly meetingId = computed(() => Number(this.ctx.params().get('meeting')) || null);
  protected readonly team = computed(() => dealTeam(this.ctx.deal()));
  protected readonly ownerOptions = computed(() => this.team().map((p) => ({ value: p.userId, label: p.name })));

  protected readonly state = signal<'loading' | 'pick' | 'upload' | 'check' | 'confirmed' | 'gone' | 'error'>('loading');
  protected readonly error = signal('');
  protected readonly meeting = signal<Meeting | null>(null);
  protected readonly waiting = signal<readonly Meeting[]>([]);
  protected readonly draft = signal<MinutesDraft | null>(null);
  protected readonly lines = signal<SourceLine[] | null>(null);
  protected readonly activeLine = signal<number | null>(null);
  protected readonly view = signal<'source' | 'draft'>('draft');
  protected readonly typed = signal('');
  protected readonly uploadError = signal('');
  protected readonly reading = signal(false);

  protected readonly summary = signal('');
  protected readonly decisions = signal<EditDecision[]>([]);
  protected readonly actions = signal<EditAction[]>([]);
  protected readonly dirty = signal(false);
  protected readonly busy = signal<'save' | 'confirm' | null>(null);
  protected readonly saveError = signal('');
  protected readonly attempted = signal(false);
  /** "Draft saved." in the confirm bar, until the next change (a toast would cover the bar). */
  protected readonly savedNote = signal(false);

  protected readonly canEdit = computed(() => edits(this.draft()?.access, 'summary') || edits(this.draft()?.access, 'actions'));
  protected readonly viewOptions = computed(() => [
    { value: 'source' as const, label: this.i18n.translate('meetings.minutes.viewSource') },
    { value: 'draft' as const, label: this.i18n.translate('meetings.minutes.viewDraft') },
  ]);

  /** What still needs filling, worked out here as the person types (the service checks the same on confirm). */
  protected readonly blockers = computed<Blocker[]>(() => {
    const t = (k: string, p?: Record<string, unknown>) => this.i18n.translate(k, p);
    const out: Blocker[] = [];
    if (!this.summary().trim()) out.push({ text: t('meetings.minutes.block.summary'), target: 'ds-min-summary' });
    this.actions().forEach((a, i) => {
      const n = { n: i + 1, line: a.sourceLine ?? '' };
      if (!a.text.trim()) out.push({ text: t('meetings.minutes.block.text', n), target: `ds-min-a-${a.key}-text` });
      if (a.ownerId == null) out.push({ text: t(a.sourceLine ? 'meetings.minutes.block.owner' : 'meetings.minutes.block.ownerNoLine', n), target: `ds-min-a-${a.key}-owner` });
      if (!a.dueDate) out.push({ text: t(a.sourceLine ? 'meetings.minutes.block.due' : 'meetings.minutes.block.dueNoLine', n), target: `ds-min-a-${a.key}-due` });
    });
    return out;
  });

  protected readonly confirmReason = computed(() => {
    if (!this.canEdit()) return this.i18n.translate('meetings.minutes.onlyRecorder');
    const n = this.blockers().length;
    return n ? this.i18n.translate('meetings.minutes.confirmBlocked', { count: n }) : '';
  });

  protected readonly label = (field: string) => fieldLabel(MTG.minutes, field);

  private keySeq = 0;

  constructor() {
    effect(() => {
      const id = this.meetingId();
      const deal = this.ctx.deal();
      untracked(() => void this.load(id, deal));
    });
  }

  protected async load(id: number | null, deal: string): Promise<void> {
    this.state.set('loading');
    this.error.set('');
    try {
      if (!id) {
        const page = await firstValueFrom(this.api.listMeetings(deal));
        this.waiting.set(page.items.filter((m) => m.status !== 'confirmed' && edits(m.access, 'summary')));
        this.state.set('pick');
        return;
      }
      const m = await firstValueFrom(this.api.getMeeting(id));
      this.meeting.set(m);
      if (m.status === 'confirmed') {
        this.state.set('confirmed');
        return;
      }
      if (m.status === 'recorded') {
        this.state.set('upload');
        return;
      }
      this.useDraft(await firstValueFrom(this.api.getDraft(id)));
    } catch (e) {
      if (e instanceof ApiError && (e.status === 404 || e.status === 403)) {
        this.state.set('gone');
      } else {
        this.error.set(problemText(e, ''));
        this.state.set('error');
      }
    }
  }

  /** Puts a draft from the service into the editable copy. */
  private useDraft(d: MinutesDraft): void {
    this.draft.set(d);
    this.lines.set(loadLines(d.meetingId));
    this.summary.set(d.summary ?? '');
    this.decisions.set(
      (d.decisions ?? []).map((x) => ({ key: this.key(), id: x.id, text: x.text, decidedById: x.decidedById ?? null, decidedByRaw: x.decidedByRaw, reason: x.reason ?? '', sourceLine: x.sourceLine })),
    );
    this.actions.set(
      (d.actions ?? []).map((x) => ({ key: this.key(), id: x.id, text: x.text, ownerId: x.ownerId ?? null, ownerRaw: x.ownerRaw, dueDate: toDate(x.dueDate), dueRaw: x.dueRaw, sourceLine: x.sourceLine })),
    );
    this.dirty.set(false);
    this.attempted.set(false);
    this.state.set('check');
  }

  private key(): string {
    return `r${++this.keySeq}`;
  }

  // ------------------------------------------------------------------ upload or type

  /** The house upload control's call: send the file, and read its lines here for the side-by-side view. */
  protected readonly uploadFile = (file: File): Observable<HttpEvent<unknown>> => {
    const id = this.meetingId()!;
    this.uploadError.set('');
    return from(linesFromFile(file)).pipe(
      switchMap((lines) => {
        saveLines(id, lines);
        return this.api.uploadMinutes(id, file);
      }),
      map((body) => new HttpResponse<unknown>({ body, status: 200 })),
      catchError((e: unknown) => {
        this.uploadError.set(problemText(e, this.i18n.translate('meetings.minutes.uploadFailed')));
        return throwError(() => e);
      }),
    );
  };

  protected uploaded(body: unknown): void {
    // No toast here: it would sit over the confirm bar, and the page heading already says what to do next.
    this.useDraft(body as MinutesDraft);
  }

  protected async readTyped(): Promise<void> {
    const id = this.meetingId();
    const text = this.typed().trim();
    if (!id || !text || this.reading()) return;
    this.reading.set(true);
    this.uploadError.set('');
    try {
      saveLines(id, linesFromText(text));
      this.uploaded(await firstValueFrom(this.api.typeMinutes(id, text)));
    } catch (e) {
      this.uploadError.set(problemText(e, this.i18n.translate('meetings.minutes.uploadFailed')));
    } finally {
      this.reading.set(false);
    }
  }

  // ------------------------------------------------------------------ editing

  protected setSummary(v: string): void {
    this.summary.set(v);
    this.dirty.set(true);
    this.savedNote.set(false);
  }

  /** A draft row has focus: mark the line it came from, scrolling only the source list (not the page). */
  protected focusLine(line: number | undefined): void {
    if (!line) return;
    this.activeLine.set(line);
    const el = document.getElementById(`ds-min-line-${line}`);
    const list = el?.closest('.ds-min__lines') as HTMLElement | null;
    if (el && list && list.offsetParent !== null) {
      const top = el.offsetTop - list.offsetTop;
      if (top < list.scrollTop || top > list.scrollTop + list.clientHeight - el.offsetHeight) list.scrollTop = Math.max(0, top - list.clientHeight / 3);
    }
  }

  protected patchDecision(key: string, change: Partial<EditDecision>): void {
    this.decisions.update((rows) => rows.map((r) => (r.key === key ? { ...r, ...change } : r)));
    this.dirty.set(true);
    this.savedNote.set(false);
  }

  protected patchAction(key: string, change: Partial<EditAction>): void {
    this.actions.update((rows) => rows.map((r) => (r.key === key ? { ...r, ...change } : r)));
    this.dirty.set(true);
    this.savedNote.set(false);
  }

  protected addDecision(): void {
    this.decisions.update((rows) => [...rows, { key: this.key(), text: '', decidedById: null, reason: '' }]);
    this.dirty.set(true);
    this.savedNote.set(false);
  }

  protected addAction(): void {
    this.actions.update((rows) => [...rows, { key: this.key(), text: '', ownerId: null, dueDate: null }]);
    this.dirty.set(true);
    this.savedNote.set(false);
  }

  protected removeDecision(key: string): void {
    this.decisions.update((rows) => rows.filter((r) => r.key !== key));
    this.dirty.set(true);
    this.savedNote.set(false);
  }

  protected removeAction(key: string): void {
    this.actions.update((rows) => rows.filter((r) => r.key !== key));
    this.dirty.set(true);
    this.savedNote.set(false);
  }

  /** Shows the line a row came from, on the source side. */
  protected showLine(line: number | undefined): void {
    if (!line) return;
    this.activeLine.set(line);
    this.view.set('source');
    queueMicrotask(() => document.getElementById(`ds-min-line-${line}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }));
  }

  protected goTo(target: string): void {
    this.view.set('draft');
    queueMicrotask(() => {
      const el = document.getElementById(target);
      const focusable = el?.matches('input, textarea, button') ? el : el?.querySelector<HTMLElement>('input, textarea, button, [tabindex]');
      el?.scrollIntoView({ block: 'center' });
      focusable?.focus();
    });
  }

  /** Under an empty owner: what the notes said, when they named someone we could not match. */
  protected ownerWarning(a: EditAction): string {
    if (a.ownerId !== null) return '';
    return a.ownerRaw ? this.i18n.translate('meetings.minutes.ownerUnmatched', { value: a.ownerRaw }) : this.i18n.translate('meetings.minutes.ownerMissing');
  }

  protected dueWarning(a: EditAction): string {
    if (a.dueDate) return '';
    return a.dueRaw ? this.i18n.translate('meetings.minutes.dueUnmatched', { value: a.dueRaw }) : this.i18n.translate('meetings.minutes.dueMissing');
  }

  // ------------------------------------------------------------------ save and confirm

  private body() {
    return {
      summary: this.summary().trim() || null,
      decisions: this.decisions()
        .filter((d) => d.text.trim())
        .map((d) => ({ ...(d.id ? { id: d.id } : {}), text: d.text.trim(), decidedById: d.decidedById, reason: d.reason.trim() || null })),
      actions: this.actions().map((a) => ({ ...(a.id ? { id: a.id } : {}), text: a.text.trim(), ownerId: a.ownerId, dueDate: toIsoDate(a.dueDate) })),
    };
  }

  protected async save(): Promise<MinutesDraft | null> {
    const d = this.draft();
    if (!d || this.busy()) return null;
    this.busy.set('save');
    this.saveError.set('');
    try {
      const saved = await firstValueFrom(this.api.editDraft(d.meetingId, d.version, this.body()));
      this.useDraft(saved);
      this.savedNote.set(true);
      return saved;
    } catch (e) {
      this.saveError.set(problemText(e, this.i18n.translate('meetings.minutes.saveFailed')));
      return null;
    } finally {
      this.busy.set(null);
    }
  }

  protected async confirm(): Promise<void> {
    this.attempted.set(true);
    const d = this.draft();
    if (!d || this.busy() || this.confirmReason()) return;
    this.busy.set('confirm');
    this.saveError.set('');
    try {
      const saved = this.dirty() ? await firstValueFrom(this.api.editDraft(d.meetingId, d.version, this.body())) : d;
      if (!saved.canConfirm) {
        this.useDraft(saved);
        this.attempted.set(true);
        return;
      }
      const m = await firstValueFrom(this.api.confirmMinutes(d.meetingId, saved.version));
      saveLines(d.meetingId, null);
      this.toast.show({
        tone: 'success',
        message: this.i18n.translate('meetings.minutes.confirmed', { decisions: m.decisions?.length ?? 0, actions: m.actions?.length ?? 0 }),
        action: { label: this.i18n.translate('meetings.minutes.seeActions'), run: () => void this.router.navigate([this.ctx.routeOf(MTG.actions)], { queryParams: { deal: this.ctx.deal() } }) },
      });
      void this.router.navigate([this.ctx.routeOf(MTG.list)], { queryParams: { deal: this.ctx.deal(), meeting: m.id } });
    } catch (e) {
      this.saveError.set(problemText(e, this.i18n.translate('meetings.minutes.confirmFailed')));
    } finally {
      this.busy.set(null);
    }
  }

  protected backLink() {
    return { route: this.ctx.routeOf(MTG.list), query: { deal: this.ctx.deal(), ...(this.meetingId() ? { meeting: String(this.meetingId()) } : {}) } };
  }

  protected checkLink(m: Meeting) {
    return { deal: this.ctx.deal(), meeting: String(m.id) };
  }
}
