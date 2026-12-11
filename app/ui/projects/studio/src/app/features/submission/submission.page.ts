import { WcBreakpoints } from '@wc/ui/lib/core/breakpoints';
import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { LucideCircleCheck, LucideCircleX, LucideDownload, LucideLock, LucideShieldAlert, LucideTriangleAlert } from '@lucide/angular';
import { ApiError, WcSessionService } from '@wc/core';
import { BidApi } from '@wc/api/lib/domains/bid/bid.api';
import type { BidSummary } from '@wc/api/lib/domains/bid/bid.models';
import { BID_DEMO } from '@wc/api/lib/domains/bid/bid.seed';
import { SubmissionApi } from '@wc/api/lib/domains/submission/submission.api';
import type { BankLine, BankView, HolderGroup, Submission, SubmissionCheckItem } from '@wc/api/lib/domains/submission/submission.models';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcIcon } from '@wc/ui/lib/core/icon.component';
import { WcStatusChip } from '@wc/ui/lib/data/status-chip.component';
import { WcAttestation, WcDecision, WcDecisionPanel } from '@wc/ui/lib/domain/decision-panel.component';
import { WcBanner, WcToastService } from '@wc/ui/lib/feedback';
import { WcSkeleton } from '@wc/ui/lib/feedback/skeleton.component';
import { formatDate, formatDateTime, formatMoney } from '@wc/ui/lib/format/format';
import { WcTab, WcTabs } from '@wc/ui/lib/navigation/tabs.component';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { firstValueFrom } from 'rxjs';
import { WcEntitlementService, personasFromCapabilities } from '@wc/core';
import { screenById, screenRoute, taskOn } from '../../core/consoles';
import { BidLifecycleBar } from '../bid-setup/bid-lifecycle-bar.component';
import { OfflineUploadPanel } from '../../shared/offline-upload-panel.component';
import { Segment, answerRuns, blockingCount, daysSince, saveBlob, segments } from './submission.model';

type Tab = 'check' | 'bank';

/**
 * DS-BID-11 Submission check and read as the bank (SC-D21), with the final sign-off and the export (SC-D23).
 *
 * Architecture (ui-ux-master, 8 Dec 2026): one page, two tabs. "Check" is the readiness summary, the six checks and
 * the lines that still block, grouped by who holds them, oldest first; the final approver's decision sits beside it
 * on a wide screen and below it on a phone. "Read as the bank" is our answers in the bank's own codes and scores,
 * exactly what the bank receives. Export sits in the header once the final approver has signed the response off.
 * Rejected: the prototype's modal (design/options_workbench, checkHtml), which cannot hold the decision and the export.
 *
 * What a person may do is the server's answer (`actions`); what they see is its field policy (a field left out is not
 * shown). Address: `?bid=` (default the demo bid) and `?tab=check|bank`.
 */
@Component({
  selector: 'ds-submission',
  imports: [RouterLink, TranslocoPipe, WcPageHeader, WcButton, WcIcon, WcStatusChip, WcBanner, WcSkeleton, WcTabs, WcDecisionPanel, BidLifecycleBar, OfflineUploadPanel],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './submission.page.html',
  styleUrls: ['./submission.page.scss', './submission-detail.scss'],
})
export class SubmissionPage {
  private readonly api = inject(SubmissionApi);
  private readonly bids = inject(BidApi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly session = inject(WcSessionService);
  private readonly toast = inject(WcToastService);
  private readonly i18n = inject(TranslocoService);
  private readonly bp = inject(WcBreakpoints);
  private readonly entitlement = inject(WcEntitlementService);

  protected readonly roomReviewRoute = computed(() => {
    const personas = personasFromCapabilities(this.entitlement.granted());
    const screen = screenById('DS-STU-02');
    return screen && taskOn(screen, personas) !== null ? screenRoute(screen) : null;
  });

  /**
   * Slice-1 fix 18: on a phone the sign-off starts as one bar (title, what holds it, Open) so the evidence above stays
   * readable; Open shows the panel's own bottom sheet. Larger screens keep the side column.
   */
  protected readonly phone = computed(() => this.bp.isXs());
  protected readonly sheetOpen = signal(false);

  protected readonly I = { pass: LucideCircleCheck, fail: LucideCircleX, download: LucideDownload, lock: LucideLock, shield: LucideShieldAlert, alert: LucideTriangleAlert };

  private readonly params = toSignal(this.route.queryParamMap, { initialValue: this.route.snapshot.queryParamMap });
  protected readonly bidRef = computed(() => this.params().get('bid') || BID_DEMO.bid.ref);
  protected readonly tab = computed<Tab>(() => (this.params().get('tab') === 'bank' && this.submission()?.actions.bankView.ok ? 'bank' : 'check'));
  protected readonly today = computed(() => this.session.businessDate() ?? BID_DEMO.businessDate);

  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly error = signal('');
  protected readonly submission = signal<Submission | null>(null);
  protected readonly bidList = signal<readonly BidSummary[]>([]);
  protected readonly bank = signal<BankView | null>(null);
  protected readonly bankState = signal<'idle' | 'loading' | 'ready' | 'error'>('idle');
  protected readonly busy = signal(false);
  protected readonly exporting = signal(false);

  constructor() {
    effect(() => {
      const ref = this.bidRef();
      untracked(() => void this.load(ref));
    });
    effect(() => {
      if (this.tab() === 'bank' && this.bankState() === 'idle') untracked(() => void this.loadBank());
    });
    void this.loadBids();
  }

  // ------------------------------------------------------------------ loading
  protected async load(ref: string): Promise<void> {
    this.state.set('loading');
    this.error.set('');
    this.bank.set(null);
    this.bankState.set('idle');
    try {
      this.submission.set(await firstValueFrom(this.api.getSubmission(ref)));
      this.state.set('ready');
    } catch (e) {
      this.error.set(problemText(e, this.t('submission.loadError')));
      this.state.set('error');
    }
  }

  protected async loadBank(): Promise<void> {
    this.bankState.set('loading');
    try {
      this.bank.set(await firstValueFrom(this.api.getBankView(this.bidRef())));
      this.bankState.set('ready');
    } catch (e) {
      this.error.set(problemText(e, this.t('submission.bank.loadError')));
      this.bankState.set('error');
    }
  }

  private async loadBids(): Promise<void> {
    try {
      this.bidList.set((await firstValueFrom(this.bids.listBids())).items);
    } catch {
      // The picker is a convenience; the page works on the bid in the address without it.
    }
  }

  // ------------------------------------------------------------------ navigation
  protected readonly tabs = computed<WcTab[]>(() => {
    const s = this.submission();
    const bank = s?.actions.bankView;
    return [
      { id: 'check', label: this.t('submission.tabs.check') },
      { id: 'bank', label: this.t('submission.tabs.bank'), disabled: bank && !bank.ok ? bank.reason ?? '' : undefined },
    ];
  });

  protected setTab(id: string): void {
    void this.router.navigate([], { queryParams: { tab: id === 'bank' ? 'bank' : null }, queryParamsHandling: 'merge', replaceUrl: true });
  }

  protected pickBid(ref: string): void {
    void this.router.navigate([], { queryParams: { bid: ref, tab: null }, queryParamsHandling: 'merge' });
  }

  /** The workbench on that line, where a blocker is cleared. */
  protected lineLink(ref: string) {
    return { bid: this.bidRef(), line: ref };
  }

  // ------------------------------------------------------------------ what is on screen
  protected readonly segs = computed<Segment[]>(() => {
    const s = this.submission();
    return s ? segments(s.progress) : [];
  });
  protected readonly blocking = computed(() => {
    const s = this.submission();
    return s ? blockingCount(s) : 0;
  });
  protected readonly submitted = computed(() => {
    const st = this.submission()?.status;
    return st === 'submitted' || st === 'locked';
  });

  protected readonly headline = computed(() => {
    const s = this.submission();
    if (!s) return '';
    if (this.submitted()) return this.t('submission.ready.submitted');
    if (s.ready) return this.t('submission.ready.yes');
    const p = s.progress;
    if (this.blocking() > 0) return this.t(this.blocking() === 1 ? 'submission.ready.blockOne' : 'submission.ready.block', { n: this.blocking() });
    return this.t(p.notLoaded === 1 ? 'submission.ready.loadOne' : 'submission.ready.load', { n: p.notLoaded });
  });

  protected readonly description = computed(() => {
    const s = this.submission();
    if (!s) return '';
    const due = s.dueAt ? this.t('submission.due', { date: formatDate(s.dueAt.slice(0, 10)) }) : '';
    // Fix 16: one pattern on every bid screen - the bank as the title, then the pursuit; no reference code in the header.
    return [this.bankName() ? s.title : '', due].filter(Boolean).join(' · ');
  });

  /** The bank for this bid, from the picker's list (fix 16). Falls back to the pursuit title when the list is not in. */
  protected readonly bankName = computed(() => this.bidList().find((b) => b.ref === this.bidRef())?.account ?? '');
  protected readonly headTitle = computed(() => this.bankName() || this.submission()?.title || this.t('submission.title'));

  /** Slice-1 fix 14: the sign-off panel shows a one-line count of the checks and a link to the checks card, not a
   *  second, cut-off copy of the list. Approve is still held by the server's reason while any check fails. */
  protected readonly checkCount = computed(() => {
    const c = this.submission()?.checks ?? [];
    return { passed: c.filter((x) => x.ok).length, total: c.length };
  });

  protected showChecks(): void {
    const go = () => document.getElementById('sb-checks-h')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    if (this.tab() === 'check') go();
    else void this.router.navigate([], { queryParams: { tab: null }, queryParamsHandling: 'merge', replaceUrl: true }).then(() => setTimeout(go));
  }

  /** The registry id and version are stored with the decision; the panel hides them from the reader (fix 14). */
  protected readonly attestation = computed<WcAttestation>(() => ({ id: 'response-signoff', version: '1', text: this.t('submission.signoff.attest') }));

  /** Shown instead of the buttons when this person may not decide (the server's reason, as written). */
  protected readonly readOnlyReason = computed(() => {
    const a = this.submission()?.actions;
    if (!a) return '';
    return a.return.ok ? '' : a.return.reason ?? this.t('submission.signoff.notYours');
  });

  protected readonly blockedReason = computed(() => {
    const a = this.submission()?.actions.approve;
    return !a || a.ok ? '' : a.reason ?? this.t('submission.signoff.blocked');
  });

  protected readonly releases = computed(() => {
    const s = this.submission();
    return s ? this.t('submission.signoff.releases', { n: s.progress.loaded }) : '';
  });

  protected checkDetail(c: SubmissionCheckItem): string {
    if (c.code === 'allLoaded') return this.t(c.count === 1 ? 'submission.checks.toLoadOne' : 'submission.checks.toLoad', { n: c.count });
    const refs = c.lines.slice(0, 4).join(', ') + (c.lines.length > 4 ? ` +${c.lines.length - 4}` : '');
    return this.t(c.count === 1 ? 'submission.checks.failOne' : 'submission.checks.fail', { n: c.count, refs });
  }

  protected holderName(g: HolderGroup): string {
    return g.holder?.name ?? this.t('submission.blockers.nobody');
  }

  protected waited(since: string | undefined): string {
    const d = daysSince(since, this.today());
    if (d === null) return '';
    return d === 0 ? this.t('submission.age.today') : d === 1 ? this.t('submission.age.day') : this.t('submission.age.days', { n: d });
  }

  protected old(since: string | undefined): boolean {
    return (daysSince(since, this.today()) ?? 0) >= 3;
  }

  protected money(m: { amount: string; currency: string } | undefined): string {
    if (!m) return '';
    const n = Number(m.amount);
    return Number.isFinite(n) ? formatMoney(n, { currency: m.currency, variant: 'whole' }) : '';
  }

  protected when(at: string): string {
    return formatDateTime(at);
  }

  protected runs = answerRuns;

  protected bankLines(b: BankView): number {
    return b.sections.reduce((n, s) => n + s.lines.length, 0);
  }

  protected trackLine = (_: number, l: BankLine) => l.ref;

  // ------------------------------------------------------------------ the final sign-off
  protected async approve(d: WcDecision): Promise<void> {
    await this.decide(() => this.api.approve(this.bidRef(), d.note.trim() ? { note: d.note.trim() } : {}), this.t('submission.toast.approved'));
  }

  protected async returnIt(note: string): Promise<void> {
    await this.decide(() => this.api.returnIt(this.bidRef(), { note }), this.t('submission.toast.returned'));
  }

  private async decide(call: () => ReturnType<SubmissionApi['approve']>, done: string): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    try {
      this.submission.set(await firstValueFrom(call()));
      this.bankState.set('idle');
      this.toast.show({ tone: 'success', message: done });
    } catch (e) {
      this.toast.show({ tone: 'error', message: problemText(e, this.t('submission.toast.failed')) });
      await this.load(this.bidRef());
    } finally {
      this.busy.set(false);
    }
  }

  // ------------------------------------------------------------------ export
  protected async export(): Promise<void> {
    const a = this.submission()?.actions.export;
    if (!a?.ok) {
      if (a?.reason) this.toast.show({ tone: 'info', message: a.reason });
      return;
    }
    if (this.exporting()) return;
    this.exporting.set(true);
    try {
      const f = await firstValueFrom(this.api.export(this.bidRef()));
      saveBlob(f.blob, f.fileName);
      this.toast.show({ tone: 'success', message: this.t(f.bankLayout ? 'submission.toast.exportedBank' : 'submission.toast.exported', { file: f.fileName }) });
    } catch (e) {
      this.toast.show({ tone: 'error', message: problemText(e, this.t('submission.toast.failed')) });
    } finally {
      this.exporting.set(false);
    }
  }

  protected t(key: string, params?: Record<string, unknown>): string {
    return this.i18n.translate(key, params);
  }
}

/** The text to show for a failed call: the problem's detail, which the service writes for people. */
function problemText(e: unknown, fallback: string): string {
  if (e instanceof ApiError) return e.detail || e.fieldErrors[0]?.message || e.title || fallback;
  return fallback;
}
