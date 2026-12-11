import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { NgTemplateOutlet } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import {
  LucideArrowRight,
  LucideBadgeCheck,
  LucideBell,
  LucideBookOpen,
  LucideCalendarClock,
  LucideCheck,
  LucideChevronDown,
  LucideChevronLeft,
  LucideChevronUp,
  LucideCoins,
  LucideFileDiff,
  LucideHand,
  LucideInbox,
  LucideHourglass,
  LucideLayers,
  LucideList,
  LucideLock,
  LucideMessageSquare,
  LucidePencil,
  LucideShieldAlert,
  LucideSparkles,
  LucideTriangleAlert,
  LucideUndo2,
} from '@lucide/angular';
import { ApiError, WcEntitlementService, WcFieldPolicyDirective, WcFieldPolicyScope, WcPreferencesService, WcSessionService, personasFromCapabilities, provideWcFieldPolicy } from '@wc/core';
import { BidApi } from '@wc/api/lib/domains/bid/bid.api';
import type { Bid, BidLine, BidLineUpdate, BidScale, Fit } from '@wc/api/lib/domains/bid/bid.models';
import { FITS } from '@wc/api/lib/domains/bid/bid.models';
import { BID_DEMO } from '@wc/api/lib/domains/bid/bid.seed';
import { LibraryApi } from '@wc/api/lib/domains/library/library.api';
import type { AnswerMatch } from '@wc/api/lib/domains/library/library.models';
import { BidLifecycleBar } from '../bid-setup/bid-lifecycle-bar.component';
import { OpportunityContextBar } from '../pursuit/opportunity-context-bar.component';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcIcon } from '@wc/ui/lib/core/icon.component';
import { WcStatusChip } from '@wc/ui/lib/data/status-chip.component';
import { WcBanner, WcToastService } from '@wc/ui/lib/feedback';
import { WC_TOAST_DURATION_WITH_ACTION } from '@wc/ui/lib/feedback/toast-queue';
import { WcSkeleton } from '@wc/ui/lib/feedback/skeleton.component';
import { WcSegmented } from '@wc/ui/lib/forms';
import { formatDate, formatMoney } from '@wc/ui/lib/format/format';
import { WcDialog } from '@wc/ui/lib/overlays';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { firstValueFrom } from 'rxjs';
import { demoPersonById } from '../../core/auth/demo-directory';
import { screenById, taskOn } from '../../core/consoles';
import { DS_BID_04_POLICY } from '../../policy/DS-BID-04.policy';
import { BulkAcceptDialog, BulkAcceptDialogData } from './bulk-accept.dialog';
import { DowngradeDialog, DowngradeDialogData } from './downgrade.dialog';
import { WorkbenchGrid } from './workbench-grid.component';
import {
  BulkHold,
  LANES,
  READER_LANES,
  LaneId,
  ageDays,
  bidFigures,
  bulkEligible,
  codeFor,
  edits,
  firstName,
  fourEyesOf,
  hasFlag,
  heldBack,
  holders,
  isDowngrade,
  laneLines,
  laneOf,
  nextAfter,
  pendingView,
  releaseWords,
  rowTag,
  sees,
} from './workbench.model';

type View = 'focus' | 'grid';
const SCREEN = { workbench: 'DS-BID-04', bulk: 'DS-BID-05', grid: 'DS-BID-07' } as const;
const LANE_ICONS = { needs: LucideInbox, held: LucideHourglass, costs: LucideCoins, confident: LucideBadgeCheck, done: LucideCheck, all: LucideList } as const;

/**
 * DS-BID-04 Requirements workbench, DS-BID-07 its grid with totals, and DS-BID-05 bulk accept (slice 1b, 8 Dec 2026).
 * The reviewed prototype (design/options_workbench/workbench.html), ported onto the bid service:
 *
 * - Lanes sort the lines by what they need; the focus pane shows one line, the source panel what it rests on, and the
 *   verdict bar the one next step. The grid is the same lines as a table, with days and money by fit.
 * - What a person may do is the server's answer on each line (`actions`); what they may see or change is its `access`
 *   map, handed to the screen's field-policy scope. No component checks a persona; the screen policy decides which
 *   of these screens a person opens (Grid, bulk accept).
 * - Bulk accept holds the approvals for the undo window and only then sends them, because the service has no way to
 *   take an approval back. Closing the tab inside the window sends nothing.
 *
 * Address: `?bid=` (default the demo bid), `?line=`, `?lane=`, `?view=grid|focus`, so a link lands on the same line.
 */
@Component({
  selector: 'ds-workbench',
  imports: [FormsModule, NgTemplateOutlet, TranslocoPipe, WcPageHeader, WcButton, WcIcon, WcStatusChip, WcBanner, WcSkeleton, WcSegmented, WcFieldPolicyDirective, WorkbenchGrid, BidLifecycleBar, OpportunityContextBar],
  providers: [provideWcFieldPolicy(DS_BID_04_POLICY)],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './workbench.page.html',
  styleUrls: ['./workbench.page.scss', './workbench-focus.scss', './workbench-side.scss', './workbench-layout.scss'],
  host: { '(document:keydown)': 'onKey($event)' },
})
export class WorkbenchPage {
  private readonly api = inject(BidApi);
  private readonly library = inject(LibraryApi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly session = inject(WcSessionService);
  private readonly entitlement = inject(WcEntitlementService);
  private readonly prefs = inject(WcPreferencesService);
  private readonly toast = inject(WcToastService);
  private readonly dialog = inject(WcDialog);
  private readonly i18n = inject(TranslocoService);
  protected readonly policy = inject(WcFieldPolicyScope);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly I = {
    arrow: LucideArrowRight, bell: LucideBell, book: LucideBookOpen, cal: LucideCalendarClock, check: LucideCheck, down: LucideChevronDown,
    left: LucideChevronLeft, up: LucideChevronUp, coins: LucideCoins, diff: LucideFileDiff, hand: LucideHand,
    layers: LucideLayers, lock: LucideLock, note: LucideMessageSquare, pencil: LucidePencil, shield: LucideShieldAlert,
    spark: LucideSparkles, alert: LucideTriangleAlert, undo: LucideUndo2,
  };
  protected readonly laneIcons = LANE_ICONS;
  protected readonly LANES = LANES;
  protected readonly FITS = FITS;

  // ------------------------------------------------------------------ address and who is looking
  private readonly params = toSignal(this.route.queryParamMap, { initialValue: this.route.snapshot.queryParamMap });
  private readonly screenId = (this.route.snapshot.data['screenId'] as string) ?? SCREEN.workbench;
  protected readonly bidRef = computed(() => this.params().get('bid') || BID_DEMO.bid.ref);
  private readonly personas = computed(() => personasFromCapabilities(this.entitlement.granted()));
  private readonly canOpen = (id: string) => {
    const s = screenById(id);
    return !!s && taskOn(s, this.personas()) !== null;
  };
  protected readonly canGrid = computed(() => this.canOpen(SCREEN.grid));
  protected readonly canBulk = computed(() => this.canOpen(SCREEN.bulk));
  protected readonly me = computed(() => {
    const u = this.session.user();
    const login = demoPersonById(u?.id)?.username ?? u?.id ?? '';
    return { login, name: u?.name ?? '' };
  });
  protected readonly today = computed(() => this.session.businessDate() ?? BID_DEMO.businessDate);

  // ------------------------------------------------------------------ data
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly error = signal('');
  protected readonly refused = signal(false);
  protected readonly bid = signal<Bid | null>(null);
  protected readonly scale = signal<BidScale | null>(null);
  private readonly stored = signal<readonly BidLine[]>([]);
  /** A bulk accept waiting out its undo window: nothing has gone to the service yet. */
  private readonly pending = signal<readonly BidLine[] | null>(null);
  private readonly bulk = new BulkHold<BidLine>((lines) => {
    this.pending.set(null);
    void this.commitBulk(lines);
  }, WC_TOAST_DURATION_WITH_ACTION);
  /** The lines as shown: a pending bulk accept already looks approved. */
  protected readonly lines = computed(() => {
    const p = this.pending();
    if (!p) return this.stored();
    const refs = new Set(p.map((l) => l.ref));
    return this.stored().map((l) => (refs.has(l.ref) ? pendingView(l, this.me()) : l));
  });

  // ------------------------------------------------------------------ what is on screen
  protected readonly view = computed<View>(() => {
    const v = this.params().get('view');
    const want: View = v === 'grid' || v === 'focus' ? v : this.screenId === SCREEN.grid ? 'grid' : 'focus';
    return want === 'grid' && !this.canGrid() ? 'focus' : want;
  });
  /** Read only on the workbench (bid manager, final approver): they hold no lines, so they work from "Held by". */
  protected readonly reader = computed(() => {
    const s = screenById(SCREEN.workbench);
    return !!s && taskOn(s, this.personas())?.mode === 'read';
  });
  protected readonly lanes = computed(() => (this.reader() ? READER_LANES : LANES));
  /** The person's own lane: "Needs you" for those who hold lines, "Held by" for readers. */
  private readonly homeLane = computed<LaneId>(() => (this.reader() ? 'held' : 'needs'));
  protected readonly lane = computed<LaneId>(() => {
    const l = this.params().get('lane') as LaneId | null;
    if (l && this.lanes().includes(l)) return l;
    if (this.screenId === SCREEN.bulk) return 'confident';
    return this.screenId === SCREEN.grid ? 'costs' : this.homeLane();
  });
  protected readonly scope = signal<'all' | 'mine'>('all');
  protected readonly heldBy = signal<string>('');
  protected readonly filter = computed(() => ({ me: this.me().login || null, mine: this.scope() === 'mine' ? this.me().login : null, heldBy: this.heldBy() || null }));
  /** "Mine" only for a person who holds at least one open line; a reader who holds none is not offered an empty view. */
  protected readonly holdsAny = computed(() => this.lines().some((l) => laneOf(l) !== 'done' && l.holder?.login === this.me().login));
  protected readonly filtered = computed(() => this.scope() !== 'all' || !!this.heldBy());
  protected readonly items = computed(() => laneLines(this.lines(), this.lane(), this.filter()));
  protected readonly counts = computed(() => Object.fromEntries([...LANES, 'held' as const].map((l) => [l, laneLines(this.lines(), l, this.filter()).length])) as Record<LaneId, number>);
  protected readonly holderList = computed(() => holders(this.lines(), this.today()));
  private readonly picked = computed(() => this.params().get('line'));
  protected readonly current = computed<BidLine | null>(() => {
    const ref = this.picked();
    const all = this.lines();
    return (ref && all.find((l) => l.ref === ref)) || this.items()[0] || null;
  });
  protected readonly position = computed(() => {
    const c = this.current();
    return c ? this.items().findIndex((l) => l.ref === c.ref) : -1;
  });
  protected readonly figures = computed(() => bidFigures(this.bid(), this.lines(), this.scale()));
  protected readonly eligible = computed(() => (this.pending() ? [] : bulkEligible(this.stored(), this.me().login)));
  protected readonly code = computed(() => codeFor(this.scale(), this.current()?.fit));
  protected readonly fourEyes = computed(() => {
    const c = this.current();
    return c ? fourEyesOf(c, this.me().login) : null;
  });
  /** Wave 3: four-eyes sign-off queue summary across the whole bid. */
  protected readonly signoffQueue = computed(() => {
    const login = this.me().login;
    const all = this.lines().filter((l) => l.status === 'signoff');
    const mine = all.filter((l) => l.holder?.login === login && !fourEyesOf(l, login));
    const others = all.filter((l) => !mine.includes(l));
    return { total: all.length, mine, others };
  });
  /** Wave 3: inline approved library reuse state for the active line. */
  protected readonly libraryOpen = signal(false);
  protected readonly libraryQuery = signal('');
  protected readonly libraryLoading = signal(false);
  protected readonly libraryMatches = signal<readonly AnswerMatch[]>([]);
  protected readonly libraryError = signal('');
  /** On a phone the list and the line are two views; this is which one shows. */
  /** A link that names a line (an alert, a colleague's link) opens on that line, not on the list. */
  protected readonly phoneLine = signal(!!this.route.snapshot.queryParamMap.get('line'));

  // ------------------------------------------------------------------ editing state
  protected readonly editing = signal(false);
  protected readonly draft = signal('');
  protected readonly returning = signal(false);
  protected readonly returnNote = signal('');
  protected readonly daysInput = signal<string>('');
  protected readonly daysOpen = signal(false);
  protected readonly releaseInput = signal<string>('');
  protected readonly busy = signal(false);
  private escArmed = false;

  private readonly editor = viewChild<ElementRef<HTMLTextAreaElement>>('editor');
  private readonly returnBox = viewChild<ElementRef<HTMLTextAreaElement>>('returnBox');
  private readonly focusPane = viewChild<ElementRef<HTMLElement>>('focusPane');

  constructor() {
    effect(() => {
      const ref = this.bidRef();
      untracked(() => void this.load(ref));
    });
    // The open line's access map decides every field on screen (the server's answer for this person on this line).
    effect(() => this.policy.setAccess(this.current()?.access ?? null));
    // A new line closes whatever was half done on the last one.
    effect(() => {
      this.current()?.ref;
      untracked(() => {
        this.editing.set(false);
        this.returning.set(false);
        this.daysOpen.set(false);
        this.daysInput.set('');
        this.releaseInput.set(Object.keys(this.scale()?.releases ?? {})[0] ?? '');
        this.escArmed = false;
        this.libraryOpen.set(false);
        this.libraryMatches.set([]);
        this.libraryQuery.set('');
        this.libraryError.set('');
      });
    });
    // Leaving the page inside the undo window keeps the person's decision: send it now.
    inject(DestroyRef).onDestroy(() => this.bulk.flush());
  }

  // ------------------------------------------------------------------ loading
  protected async load(ref: string): Promise<void> {
    this.state.set('loading');
    this.error.set('');
    try {
      // Slice-1 fix 5: the header fills as soon as the bid is in; only the lines' panels wait for the lines.
      const bidP = firstValueFrom(this.api.getBid(ref)).then((b) => (this.bid.set(b), b));
      const scaleP = firstValueFrom(this.api.getScale(ref)).then((s) => (this.scale.set(s), s));
      const [, , lines] = await Promise.all([bidP, scaleP, firstValueFrom(this.api.listLines(ref))]);
      this.stored.set(lines.items);
      this.state.set('ready');
      // A link that names a line but no lane opens the lane that line sits in, so the list and the line agree.
      const linked = this.picked() && !this.params().get('lane') ? lines.items.find((l) => l.ref === this.picked()) : undefined;
      if (linked) this.setParams({ lane: this.laneFor(linked) });
    } catch (e) {
      // A refusal (not on the deal team, no access to the screen, no such bid) is about access, not a fault: say so,
      // and offer no retry, because trying again changes nothing.
      this.refused.set(e instanceof ApiError && (e.status === 403 || e.status === 404));
      this.error.set(problemText(e, this.t('workbench.loadError')));
      this.state.set('error');
    }
  }

  private async refreshBid(): Promise<void> {
    try {
      this.bid.set(await firstValueFrom(this.api.getBid(this.bidRef())));
    } catch {
      // The header keeps its last figures; the lines themselves are current.
    }
  }

  private replace(next: BidLine): void {
    this.stored.update((ls) => ls.map((l) => (l.ref === next.ref ? next : l)));
  }

  // ------------------------------------------------------------------ navigation
  private setParams(p: Record<string, string | null>): void {
    void this.router.navigate([], { queryParams: p, queryParamsHandling: 'merge', replaceUrl: true });
  }

  protected setLane(lane: LaneId): void {
    const first = laneLines(this.lines(), lane, this.filter())[0];
    this.setParams({ lane, line: first?.ref ?? null });
    this.phoneLine.set(false);
  }

  /** Where each empty lane points next (the prototype's emptyCopy.go). */
  protected readonly emptyGo = computed<Record<LaneId, LaneId>>(() => {
    const home = this.homeLane();
    return { needs: 'confident', held: 'all', costs: home, confident: home, done: home, all: home };
  });

  /** The lane a linked line opens in: its own kind, except a line that needs someone else opens where the person can see it. */
  private laneFor(l: BidLine): LaneId {
    const kind = laneOf(l);
    if (kind !== 'needs') return kind;
    if (l.holder?.login === this.me().login && !this.reader()) return 'needs';
    return this.reader() ? 'held' : 'all';
  }

  protected readonly productLineName = computed(() => {
    const p = this.bid()?.productLine ?? '';
    return p === 'EMACH_WEALTH' ? 'eMACH Wealth' : p.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
  });

  protected goExposure(): void {
    this.setParams({ view: 'grid', lane: 'costs', line: laneLines(this.lines(), 'costs', this.filter())[0]?.ref ?? null });
  }

  protected setView(v: View | null): void {
    if (!v || v === this.view()) return;
    this.setParams({ view: v });
  }

  protected pick(ref: string, open = false): void {
    this.setParams({ line: ref });
    if (open) {
      this.phoneLine.set(true);
      queueMicrotask(() => this.focusPane()?.nativeElement.scrollTo?.({ top: 0 }));
    }
  }

  protected openInFocus(ref: string): void {
    this.setParams({ line: ref, view: 'focus' });
    this.phoneLine.set(true);
  }

  protected move(d: number): void {
    const items = this.items();
    if (!items.length) return;
    const i = this.position();
    const n = i < 0 ? 0 : Math.min(items.length - 1, Math.max(0, i + d));
    if (items[n].ref !== this.current()?.ref) this.pick(items[n].ref);
  }

  protected setScope(s: 'all' | 'mine' | null): void {
    this.scope.set(s ?? 'all');
    this.keepSelection();
  }

  protected setHeld(login: string): void {
    this.heldBy.set(login);
    this.keepSelection();
  }

  protected clearFilter(): void {
    this.scope.set('all');
    this.heldBy.set('');
    this.keepSelection();
  }

  private keepSelection(): void {
    const items = this.items();
    if (!items.find((l) => l.ref === this.current()?.ref)) this.setParams({ line: items[0]?.ref ?? null });
  }

  /** After a line leaves the lane (approved, sent, returned), select the next one, as the prototype does. */
  private advance(before: readonly BidLine[], ref: string): void {
    this.setParams({ line: nextAfter(before, this.items(), ref) });
  }

  // ------------------------------------------------------------------ the line's actions
  protected readonly scopeOptions = computed(() => [
    { value: 'all' as const, label: this.t('workbench.whose.all') },
    { value: 'mine' as const, label: this.t('workbench.whose.mine') },
  ]);
  protected readonly viewOptions = computed(() => [
    { value: 'focus' as const, label: this.t('workbench.view.focus') },
    { value: 'grid' as const, label: this.t('workbench.view.grid') },
  ]);

  protected approveLabel(l: BidLine | null): string {
    return l?.actions.approve.label ?? this.t('workbench.verdict.approve');
  }

  /** Why the main button cannot be pressed, as the server wrote it; empty when it can. */
  protected approveReason(l: BidLine | null): string {
    if (!l) return this.t('workbench.verdict.pick');
    if (this.editing()) return this.t('workbench.verdict.saveFirst');
    if (this.returning()) return this.t('workbench.verdict.returnFirst');
    return l.actions.approve.ok ? '' : (l.actions.approve.reason ?? '');
  }

  protected verdictNote(l: BidLine | null): string {
    if (!l) return '';
    const a = l.actions.approve;
    if (this.fourEyes()) return this.t('workbench.focus.fourEyesTitle', { name: this.fourEyes()!.signer });
    if (!a.ok) return a.reason ?? '';
    // The signer's name, from the line, before the person sends it (actions.approve.signer).
    if (a.outcome === 'signoff') return a.reason ?? (a.signer ? this.t('workbench.verdict.signoffGoesTo', { name: a.signer }) : this.t('workbench.verdict.signoffGoes'));
    return '';
  }

  protected editReason(l: BidLine | null): string {
    if (!l) return this.t('workbench.verdict.pick');
    if (!edits(l, 'answer')) return this.t('workbench.verdict.editReadOnly', { name: l.owner?.name ?? '' });
    return '';
  }

  protected async approve(): Promise<void> {
    const l = this.current();
    if (!l || this.busy() || this.editing()) return;
    const a = l.actions.approve;
    if (!a.ok) {
      if (a.reason) this.toast.show({ tone: 'info', message: this.fourEyes() ? this.t('workbench.focus.fourEyesTitle', { name: this.fourEyes()!.signer }) : a.reason });
      return;
    }
    const before = this.items();
    const sending = a.outcome === 'signoff' && a.label === 'Send for sign-off';
    await this.run(l, async () => {
      const next = await firstValueFrom(sending ? this.api.sendForSignoff(this.bidRef(), l.ref, l.version) : this.api.approveLine(this.bidRef(), l.ref, l.version));
      this.replace(next);
      this.advance(before, l.ref);
      void this.refreshBid();
      if (next.status === 'signoff') {
        const name = next.holder?.name;
        this.toast.show({ message: name ? this.t('workbench.toast.sent', { ref: l.ref, name }) : this.t('workbench.toast.sentNoName', { ref: l.ref }) });
      } else {
        this.toast.show({ message: this.t(a.label === 'Sign off' ? 'workbench.toast.signedOff' : 'workbench.toast.approved', { ref: l.ref }) });
      }
    });
  }

  protected startReturn(): void {
    const l = this.current();
    if (!l || !l.actions.return.ok) {
      if (l?.actions.return.reason) this.toast.show({ tone: 'info', message: l.actions.return.reason });
      return;
    }
    this.editing.set(false);
    this.returnNote.set('');
    this.returning.set(true);
    this.escArmed = false;
    queueMicrotask(() => this.returnBox()?.nativeElement.focus());
  }

  protected async sendReturn(): Promise<void> {
    const l = this.current();
    const note = this.returnNote().trim();
    if (!l) return;
    if (!note) {
      this.toast.show({ tone: 'info', message: this.t('workbench.verdict.returnNeedsNote') });
      this.returnBox()?.nativeElement.focus();
      return;
    }
    const before = this.items();
    await this.run(l, async () => {
      const next = await firstValueFrom(this.api.returnLine(this.bidRef(), l.ref, l.version, { note }));
      this.replace(next);
      this.returning.set(false);
      this.advance(before, l.ref);
      this.toast.show({ message: this.t('workbench.toast.returned', { ref: l.ref, name: l.owner?.name ?? '' }) });
    });
  }

  protected startEdit(): void {
    const l = this.current();
    if (!l || !edits(l, 'answer')) {
      if (l) this.toast.show({ tone: 'info', message: this.editReason(l) });
      return;
    }
    if (this.view() === 'grid') this.setParams({ view: 'focus' });
    this.returning.set(false);
    this.draft.set(l.answer ?? '');
    this.editing.set(true);
    this.escArmed = false;
    this.phoneLine.set(true);
    setTimeout(() => {
      const t = this.editor()?.nativeElement;
      if (t) {
        t.focus();
        t.setSelectionRange(t.value.length, t.value.length);
      }
    });
  }

  /** Esc never throws typed text away silently: the first press warns, the second discards. */
  protected cancelText(kind: 'edit' | 'return'): void {
    const typed = kind === 'edit' ? this.draft().trim() !== (this.current()?.answer ?? '').trim() : !!this.returnNote().trim();
    if (typed && !this.escArmed) {
      this.escArmed = true;
      this.toast.show({ tone: 'info', message: this.t('workbench.focus.discardWarn') });
      return;
    }
    this.escArmed = false;
    if (kind === 'edit') this.editing.set(false);
    else this.returning.set(false);
  }

  protected async saveEdit(): Promise<void> {
    const l = this.current();
    if (!l) return;
    const v = this.draft().trim();
    if (v === (l.answer ?? '').trim()) {
      this.editing.set(false);
      return;
    }
    await this.change(l, { answer: v }, this.t('workbench.toast.saved', { ref: l.ref }));
    this.editing.set(false);
  }

  protected async useSourceWording(): Promise<void> {
    const l = this.current();
    if (!l?.claim?.fix) return;
    await this.change(l, { answer: l.claim.fix }, this.t('workbench.toast.claim', { ref: l.ref }));
  }

  protected async setFit(f: Fit): Promise<void> {
    const l = this.current();
    if (!l || l.fit === f || !edits(l, 'fit') || this.busy()) return;
    if (isDowngrade(l.fit, f)) {
      const ref = this.dialog.open<DowngradeDialog, DowngradeDialogData, string>(DowngradeDialog, {
        data: { line: l, to: f, scale: this.scale() },
        size: 'medium',
      });
      const reason = await firstValueFrom(ref.afterClosed());
      if (!reason) return;
      await this.change(l, { fit: f, downgradeReason: reason }, this.t('workbench.toast.fit', { ref: l.ref, fit: f }));
      return;
    }
    const code = codeFor(this.scale(), f);
    await this.change(l, { fit: f }, code ? this.t('workbench.toast.fitCode', { ref: l.ref, fit: f, code: code.code }) : this.t('workbench.toast.fit', { ref: l.ref, fit: f }));
  }

  protected openDays(): void {
    const l = this.current();
    this.daysInput.set(l?.costDays != null ? String(l.costDays) : '');
    this.daysOpen.set(true);
  }

  protected async saveDays(): Promise<void> {
    const l = this.current();
    const n = Number(this.daysInput());
    if (!l) return;
    if (!this.daysInput().trim() || !Number.isFinite(n) || n <= 0) {
      this.toast.show({ tone: 'info', message: this.t('workbench.flag.daysInvalid') });
      return;
    }
    await this.change(l, { costDays: n }, this.t('workbench.toast.days', { ref: l.ref, days: n }));
    this.daysOpen.set(false);
  }

  protected async saveRelease(): Promise<void> {
    const l = this.current();
    const release = this.releaseInput();
    if (!l || !release) return;
    await this.change(l, { promise: { release } }, this.t('workbench.toast.release', { ref: l.ref, release: this.words(release) }));
  }

  /** One PUT with the line's version; the line comes back as the server now sees it. */
  private async change(l: BidLine, body: BidLineUpdate, done: string): Promise<void> {
    await this.run(l, async () => {
      const next = await firstValueFrom(this.api.updateLine(this.bidRef(), l.ref, l.version, body));
      this.replace(next);
      this.toast.show({ message: done });
    });
  }

  /** Runs a call on a line, once at a time, and turns refusals into words. A stale version reloads the line. */
  private async run(l: BidLine, call: () => Promise<void>): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    try {
      await call();
    } catch (e) {
      if (e instanceof ApiError && e.fieldErrors.some((x) => x.code === 'VERSION-STALE')) {
        await this.reloadLine(l.ref);
        this.toast.show({ tone: 'error', message: this.t('workbench.toast.stale', { ref: l.ref }) });
      } else if (e instanceof ApiError && e.fieldErrors.some((x) => x.code === 'LINE-FOUR-EYES')) {
        await this.reloadLine(l.ref);
        const f = this.fourEyes();
        this.toast.show({ tone: 'info', message: f ? this.t('workbench.focus.fourEyesTitle', { name: f.signer }) : problemText(e, this.t('workbench.toast.failed')) });
      } else {
        this.toast.show({ tone: 'error', message: problemText(e, this.t('workbench.toast.failed')) });
      }
    } finally {
      this.busy.set(false);
    }
  }

  private async reloadLine(ref: string): Promise<void> {
    try {
      const r = await firstValueFrom(this.api.getLine(this.bidRef(), ref));
      if (r.body) this.replace(r.body);
    } catch {
      await this.load(this.bidRef());
    }
  }

  // ------------------------------------------------------------------ bulk accept (DS-BID-05)
  protected async openBulk(): Promise<void> {
    const el = this.eligible();
    if (!el.length || !this.canBulk()) return;
    const held = heldBack(this.stored(), el);
    const ref = this.dialog.open<BulkAcceptDialog, BulkAcceptDialogData, { accept: boolean; spot?: string }>(BulkAcceptDialog, {
      data: { lines: el, held, me: this.me().name },
      size: 'medium',
    });
    const out = await firstValueFrom(ref.afterClosed());
    if (out?.spot) {
      this.setParams({ lane: 'confident', line: out.spot, view: 'focus' });
      return;
    }
    if (!out?.accept) return;
    const before = this.items();
    this.bulk.hold(el);
    this.pending.set(el);
    this.advance(before, this.current()?.ref ?? '');
    this.toast.show({
      message: this.t('workbench.bulk.toast', { n: el.length, held: held.needs + held.costs + held.other }),
      undo: () => this.undo(),
    });
  }

  /** One-step undo: inside the window the approvals were never sent, so undo is exact. */
  protected undo(): void {
    const n = this.pending()?.length ?? 0;
    const r = this.bulk.undo();
    if (r === 'undone') this.pending.set(null);
    this.toast.show({
      tone: 'info',
      message: r === 'undone' ? this.t('workbench.bulk.undone', { n }) : r === 'too-late' ? this.t('workbench.bulk.tooLate') : this.t('workbench.toast.nothingToUndo'),
    });
  }

  /**
   * Sends the held approvals in one call (bulk approve): each line goes with its version and comes back approved or
   * refused on its own, so one refusal never holds the others back. Refused lines are reloaded and reported.
   */
  private async commitBulk(lines: readonly BidLine[]): Promise<void> {
    try {
      const r = await firstValueFrom(this.api.bulkApprove(this.bidRef(), { lines: lines.map((l) => ({ ref: l.ref, version: l.version })) }));
      for (const it of r.items) if (it.ok && it.line) this.replace(it.line);
      const refused = r.items.filter((it) => !it.ok);
      for (const it of refused) await this.reloadLine(it.ref);
      void this.refreshBid();
      if (refused.length) {
        const reason = `${refused[0].ref}: ${refused[0].reason ?? this.t('workbench.toast.failed')}`;
        this.toast.show({ tone: 'error', message: this.t('workbench.bulk.partial', { ok: r.approved, n: r.total, failed: r.refused, reason }) });
      }
    } catch (e) {
      // The whole call was refused (the bid was locked, or the list was not valid): nothing was approved.
      await this.load(this.bidRef());
      this.toast.show({ tone: 'error', message: this.t('workbench.bulk.partial', { ok: 0, n: lines.length, failed: lines.length, reason: problemText(e, this.t('workbench.toast.failed')) }) });
    }
  }

  // ------------------------------------------------------------------ reopen an approved line
  /** The approver takes their approval back while the bid is open. The server checks who and when (actions.reopen). */
  protected async reopen(): Promise<void> {
    const l = this.current();
    const a = l?.actions.reopen;
    if (!l || !a) return;
    if (!a.ok) {
      if (a.reason) this.toast.show({ tone: 'info', message: a.reason });
      return;
    }
    await this.run(l, async () => {
      const next = await firstValueFrom(this.api.reopenLine(this.bidRef(), l.ref, l.version));
      this.replace(next);
      void this.refreshBid();
      this.toast.show({ message: this.t('workbench.toast.reopened', { ref: l.ref }) });
    });
  }

  // ------------------------------------------------------------------ display helpers
  protected t(key: string, params?: Record<string, unknown>): string {
    return this.i18n.translate(key, params);
  }

  protected tag(l: BidLine) {
    const t = rowTag(l);
    return { label: this.t('workbench.' + t.key, t.params), tone: t.tone, icon: t.icon === 'coins' ? LucideCoins : t.icon === 'calendar' ? LucideCalendarClock : null };
  }

  protected age(l: BidLine): { text: string; old: boolean } | null {
    if (laneOf(l) === 'done') return null;
    const a = ageDays(l.since, this.today());
    if (a === null) return null;
    return { text: this.ageText(a), old: a >= 3 };
  }

  protected ageText(a: number | null): string {
    if (a === null) return '';
    return a === 0 ? this.t('workbench.age.today') : a === 1 ? this.t('workbench.age.day') : this.t('workbench.age.days', { n: a });
  }

  protected money(pence: number | null, currency?: string | null): string {
    return pence === null ? '' : formatMoney(pence / 100, { currency: currency ?? this.scale()?.dayRate?.currency ?? undefined, variant: 'whole' });
  }

  protected amount(m: { amount: string; currency: string } | undefined): string {
    if (!m) return '';
    const n = Number(m.amount);
    return Number.isFinite(n) ? formatMoney(n, { currency: m.currency, variant: 'whole' }) : '';
  }

  protected dueLine = computed(() => {
    const b = this.bid();
    if (!b?.dueAt) return '';
    const left = ageDays(this.today(), b.dueAt.slice(0, 10));
    const back = ageDays(b.dueAt.slice(0, 10), this.today());
    const when = this.t('workbench.due', { date: formatDate(b.dueAt.slice(0, 10)) });
    if (back && back > 0) return `${when} · ${this.t('workbench.pastDue')}`;
    if (left === 0) return `${when} · ${this.t('workbench.dueToday')}`;
    return `${when} · ${left === 1 ? this.t('workbench.dayLeft') : this.t('workbench.daysLeft', { n: left })}`;
  });

  protected readonly listTitle = computed(() => {
    const name = this.t('workbench.lanes.' + this.lane());
    return this.filtered() ? this.t('workbench.list.filtered', { lane: name }) : name;
  });

  protected readonly releaseOptions = computed(() => Object.entries(this.scale()?.releases ?? {}).map(([release, date]) => ({ release, date })));
  protected readonly dayRate = computed(() => this.amount(this.scale()?.dayRate));

  protected sees = sees;
  protected edits = edits;
  protected hasFlag = hasFlag;
  protected firstName = firstName;
  protected laneOf = laneOf;
  protected ageDays = ageDays;

  /**
   * Chase the person a line waits on (the bid manager's job on the workbench, DS-BID-04 "Follow progress, chase
   * holders"). Product decision: we do not send anything on the person's behalf; we put a short, ready reminder on the
   * clipboard to paste into email or chat, which is how a bid desk chases today. A sent-reminder record can come later.
   */
  protected async chase(l: BidLine): Promise<void> {
    const b = this.bid();
    const text = this.t('workbench.chase.message', {
      first: firstName(l.holder?.name), ref: l.ref, bank: b?.account ?? b?.title ?? '', due: this.dueLine(),
    });
    try {
      await navigator.clipboard.writeText(text);
      this.toast.show({ message: this.t('workbench.chase.copied', { name: l.holder?.name ?? '' }) });
    } catch {
      this.toast.show({ tone: 'info', message: text });
    }
  }

  /** The answer with the claim that goes beyond its source marked, as safe text runs. */
  protected answerRuns(l: BidLine): { text: string; mark: boolean }[] {
    const a = l.answer ?? '';
    const says = hasFlag(l, 'claim') ? l.claim?.says : undefined;
    const at = says ? a.indexOf(says) : -1;
    if (!says || at < 0) return [{ text: a, mark: false }];
    return [
      { text: a.slice(0, at), mark: false },
      { text: says, mark: true },
      { text: a.slice(at + says.length), mark: false },
    ].filter((r) => r.text);
  }

  protected whyText(l: BidLine): string {
    const c = this.code();
    if (!c) return '';
    if (hasFlag(l, 'costed')) {
      const cost = l.costDays != null && l.cost
        ? this.t('workbench.focus.whyExtendCost', { days: l.costDays, money: this.amount(l.cost), rate: this.dayRate() })
        : this.t('workbench.focus.whyExtendNoDays');
      return this.t('workbench.focus.whyExtend', { code: c.code, score: c.score, cost });
    }
    if (hasFlag(l, 'dated')) return this.t('workbench.focus.whyRoadmap', { code: c.code, score: c.score });
    return '';
  }

  protected releaseDate(release: string | undefined): string {
    return (release && this.scale()?.releases[release]) || '';
  }

  protected readonly lifecycleStatus = computed(() => {
    const f = this.figures();
    if (!f.total) return '';
    return f.toClear === 0
      ? `${f.approved}/${f.total} approved · Ready for submission`
      : `${f.approved}/${f.total} approved · ${f.toClear} to clear`;
  });

  protected jumpToSignoff(): void {
    const q = this.signoffQueue();
    const target = q.mine[0] ?? q.others[0];
    if (!target) return;
    this.setParams({ lane: this.laneFor(target), line: target.ref, view: 'focus' });
    this.phoneLine.set(true);
  }

  protected async openLibraryReuse(): Promise<void> {
    if (this.libraryOpen()) {
      this.libraryOpen.set(false);
      return;
    }
    this.libraryOpen.set(true);
    await this.searchLibrary();
  }

  protected async searchLibrary(): Promise<void> {
    const l = this.current();
    if (!l) return;
    this.libraryLoading.set(true);
    this.libraryError.set('');
    try {
      const q = this.libraryQuery().trim();
      const res = await firstValueFrom(
        this.library.findAnswers(q ? { q, limit: 5 } : { bidRef: this.bidRef(), lineRef: l.ref, limit: 5 }),
      );
      this.libraryMatches.set(res.items ?? []);
    } catch (e) {
      this.libraryMatches.set([]);
      this.libraryError.set(problemText(e, 'Could not search the approved answer library.'));
    } finally {
      this.libraryLoading.set(false);
    }
  }

  protected async applyLibraryAnswer(match: AnswerMatch): Promise<void> {
    const l = this.current();
    if (!l || !edits(l, 'answer') || this.busy() || !match.usable.ok) return;
    await this.run(l, async () => {
      const used = await firstValueFrom(this.library.useAnswer(match.ref, { bidRef: this.bidRef(), lineRef: l.ref }));
      const next = await firstValueFrom(this.api.updateLine(this.bidRef(), l.ref, l.version, { answer: used.answerText }));
      this.replace(next);
      this.editing.set(false);
      this.libraryOpen.set(false);
      this.toast.show({ tone: 'success', message: `Applied approved library answer ${match.ref} to ${l.ref}.` });
    });
  }

  /** A release in plain words (fix 16): "Jun 2027", or "26.3" when its month is not known. */
  protected words(release: string | undefined | null): string {
    return release ? releaseWords(release, this.scale()?.releases) : '';
  }

  // ------------------------------------------------------------------ keyboard (the prototype's keys)
  protected onKey(e: KeyboardEvent): void {
    if (this.state() !== 'ready' || e.defaultPrevented) return;
    const t = e.target as HTMLElement | null;
    if (document.querySelector('.cdk-overlay-container .cdk-overlay-pane')) return;
    if (t?.closest?.('input,textarea,select,[contenteditable="true"]')) {
      if (t.id === 'wb-editor') {
        if (e.key === 'Escape') { e.preventDefault(); this.cancelText('edit'); }
        else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void this.saveEdit(); }
      } else if (t.id === 'wb-return') {
        if (e.key === 'Escape') { e.preventDefault(); this.cancelText('return'); }
        else if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void this.sendReturn(); }
      }
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey || !this.prefs.preferences().singleKeyShortcuts) return;
    if (!this.host.nativeElement.isConnected) return;
    const k = e.key.toLowerCase();
    const act: Record<string, () => void> = {
      j: () => this.move(1),
      k: () => this.move(-1),
      a: () => void this.approve(),
      r: () => this.startReturn(),
      e: () => this.startEdit(),
      z: () => this.undo(),
      g: () => this.canGrid() && this.setView(this.view() === 'grid' ? 'focus' : 'grid'),
    };
    if (act[k]) {
      e.preventDefault();
      act[k]();
    } else if (/^[1-6]$/.test(k) && this.view() === 'focus') {
      e.preventDefault();
      void this.setFit(FITS[+k - 1]);
    }
  }
}

/** The text to show for a failed call: the problem's detail, which the service writes for people. */
export function problemText(e: unknown, fallback: string): string {
  if (e instanceof ApiError) return e.detail || e.fieldErrors[0]?.message || e.title || fallback;
  return fallback;
}
