import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, computed, inject, input, output, signal } from '@angular/core';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { LucideCircleCheck, LucideCircleDashed, LucideCircleMinus, LucideCircleX, LucideClock, LucideTriangleAlert } from '@lucide/angular';
import { WcButton } from '../actions/button.component';
import { WcBreakpoints } from '../core/breakpoints';
import { WcIcon } from '../core/icon.component';
import { wcUniqueId } from '../core/id';
import { WcLabelPipe, isWcTextKey } from '../core/text';
import { WcCheckbox } from '../forms/choice-controls.component';
import { formatDateTime } from '../format/format';

/** Where the panel sits (N6): a sticky right column, or a bar pinned to the bottom. Phones always get a bottom sheet. */
export type WcDecisionPlacement = 'side' | 'bar';

/** Who made the item and when (ISO date-time, or preformatted text). */
export interface WcDecisionMaker {
  readonly name: string;
  readonly role: string;
  readonly at: string | Date | null;
}

/**
 * A check's result (CR-APR-R01, CR-RB-S6-08; merge list A3). `fail` and `not-run` hold Approve — a check the engine has
 * not run never reads as passed; `warning` shows a warning icon and does not hold it; `not-applicable` is listed but
 * not counted.
 */
export type WcDecisionCheckState = 'pass' | 'warning' | 'fail' | 'not-run' | 'not-applicable';

/** One check and its result, listed compactly; `detail` is the one-line reason. Give `state`, or `passed` (pass / fail). */
export interface WcDecisionCheck {
  readonly label: string;
  readonly passed?: boolean;
  readonly state?: WcDecisionCheckState;
  readonly detail?: string | null;
}

/** A check's state: `state` when given, else pass / fail from `passed`. */
export function wcDecisionCheckState(c: WcDecisionCheck): WcDecisionCheckState {
  return c.state ?? (c.passed ? 'pass' : 'fail');
}

/** One leg of a multi-signer decision (deviation: PO and CO legs). */
export interface WcDecisionLeg {
  readonly role: string;
  readonly name?: string | null;
  readonly state: 'signed' | 'current' | 'waiting';
  readonly at?: string | Date | null;
  readonly note?: string | null;
}

/** The first-person attestation, with the registry id and version stored with the decision (catalogue README 6). */
export interface WcAttestation {
  readonly id: string;
  readonly version: string;
  readonly text: string;
}

export interface WcDecision {
  readonly attestationId: string;
  readonly attestationVersion: string;
  readonly note: string;
}

/**
 * The checker decision panel (N6, D-009 ruling 9): who made the item and when, the maker's note, what approval
 * releases, every check in a compact list, then the attestation directly above **Approve** and **Return with reason**.
 * Approve stays disabled until the attestation is ticked and while any check fails; nothing releases in one click.
 * One component, two placements: `side` (sticky right column: the body scrolls, the attestation and buttons stay
 * pinned) and `bar` (pinned to the bottom of the page, full width); on a phone it is a bottom sheet whose details
 * expand. `readOnlyReason` replaces the decision with a sentence (a maker never sees Approve on their own item).
 * Return emits `returned`; the page opens its reason dialog (or, with `returnInPanel`, the reason is asked in the panel).
 * Merge B (7 Oct 2026): `side` caps its height from where it sits, so the attestation and buttons are in the first
 * viewport before it sticks; a phone sheet starts collapsed to the two buttons (the primary opens it while the decision
 * is not ready); B7: the `bar` starts collapsed to one row and expands on Show details; `blockedReason`, check states, `allowReturn`, `releasesTitle`; the bar and sheet sit above sticky
 * table headers.
 */
@Component({
  selector: 'wc-decision-panel',
  imports: [WcButton, WcCheckbox, WcIcon, TranslocoPipe, WcLabelPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'wc-decision-panel',
    '[class.wc-decision-panel--side]': "mode() === 'side'",
    '[class.wc-decision-panel--bar]': "mode() === 'bar'",
    '[class.wc-decision-panel--sheet]': "mode() === 'sheet'",
    '[class.is-expanded]': 'expanded()',
    '[class.is-bar-collapsed]': 'barCollapsed()',
  },
  templateUrl: './decision-panel.component.html',
  styleUrls: ['./decision-panel.component.scss', './decision-panel.placements.scss'],
})
export class WcDecisionPanel {
  readonly title = input<string>('wc.decision.title');
  readonly placement = input<WcDecisionPlacement>('side');
  readonly maker = input<WcDecisionMaker | null>(null);
  readonly makerNote = input<string | null>(null);
  /** Fix wave 6c (M-ORD-12): the maker line's heading, when the maker did not "make" a request (a flag raised at block assembly). */
  readonly makerTitle = input<string>('wc.decision.madeBy');
  /** "Approving sends 10 orders to the order book: 3 sells ₹36,00,000.00 and 7 buys ₹21,00,000.00." */
  readonly releases = input<string>('');
  readonly legs = input<readonly WcDecisionLeg[]>([]);
  readonly checks = input<readonly WcDecisionCheck[]>([]);
  readonly attestation = input.required<WcAttestation>();
  /** False: the attestation's registry id and version stay out of sight (still emitted with the decision). Deal Studio
   *  fix 14, 9 Dec 2026: a bid's final approver reads a sentence, not a registry reference. Default true keeps every
   *  existing screen as it was. */
  readonly showAttestationRef = input(true);
  readonly approveLabel = input<string>('wc.decision.approve');
  readonly returnLabel = input<string>('wc.decision.returnWithReason');
  /** An optional note from the checker (up to 1,000 characters), returned with the decision. */
  readonly allowNote = input<boolean>(false);
  readonly busy = input<boolean>(false);
  /** Non-empty: no attestation and no buttons, only this sentence (own item, already decided, not your leg). */
  readonly readOnlyReason = input<string>('');
  /** The screen's own reason Approve is held ("Decide every lot to continue (3 left)"), shown under the buttons (CR-APR-R01). */
  readonly blockedReason = input<string>('');
  /** Heading over `releases` (CR-ORD-S6-02: "What happens when you acknowledge"). */
  readonly releasesTitle = input<string>('wc.decision.releases');
  /**
   * Fix wave 6a (M-ORD-13): the verb of this decision ("acknowledge", "sign off"), so the heading over `releases` reads
   * "What happens when you acknowledge" rather than "… approve" on a decision that is not an approval. Wins over
   * `releasesTitle`'s default; empty keeps `releasesTitle`.
   */
  readonly releasesVerb = input<string>('');
  /** False: no Return button — an acknowledgement that cannot be refused (SAST, CR-ORD-S6-01). */
  readonly allowReturn = input<boolean>(true);
  /**
   * True: Return opens a reason field in the panel (required, up to 1,000 characters) and `returnedWithReason` emits
   * it. False: Return emits `returned` and the page opens its own dialog (CR-RB-S6-08).
   */
  readonly returnInPanel = input<boolean>(false);

  readonly approve = output<WcDecision>();
  readonly returned = output<void>();
  readonly returnedWithReason = output<string>();

  private readonly bp = inject(WcBreakpoints);
  private readonly i18n = inject(TranslocoService);
  protected readonly id = wcUniqueId('wc-decision');
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly icons = {
    pass: LucideCircleCheck,
    fail: LucideCircleX,
    waiting: LucideClock,
    warning: LucideTriangleAlert,
    'not-run': LucideCircleDashed,
    'not-applicable': LucideCircleMinus,
  };
  protected readonly stateOf = wcDecisionCheckState;
  protected readonly blocks = (c: WcDecisionCheck) => ['fail', 'not-run'].includes(wcDecisionCheckState(c));
  /** Return in progress: the in-panel reason field is open. */
  protected readonly returning = signal(false);
  protected readonly reason = signal('');
  protected readonly attested = signal(false);
  protected readonly note = signal('');
  protected readonly expanded = signal(false);

  protected readonly mode = computed<'side' | 'bar' | 'sheet'>(() => (this.bp.isXs() ? 'sheet' : this.placement()));
  /** Counted checks: not-applicable ones are listed but not counted. */
  protected readonly counted = computed(() => this.checks().filter((c) => wcDecisionCheckState(c) !== 'not-applicable').length);
  protected readonly passed = computed(() => this.checks().filter((c) => wcDecisionCheckState(c) === 'pass').length);
  protected readonly warnings = computed(() => this.checks().filter((c) => wcDecisionCheckState(c) === 'warning').length);
  protected readonly failed = computed(() => this.checks().filter((c) => ['fail', 'not-run'].includes(wcDecisionCheckState(c))).length);
  /**
   * A collapsed bar (N6 amended 7 Oct, merge list B7): one row — title, check summary, the attestation on one line (in
   * full on hover or focus) and the two buttons — so the evidence above stays visible. It opens only on Show details
   * (or Return in the panel); enabling Approve does not open it.
   */
  protected readonly barCollapsed = computed(() => this.mode() === 'bar' && !this.expanded());
  /** "Checks · 6 of 7 pass · 1 not run" — the one-line summary of the collapsed bar. */
  protected readonly checkSummary = computed(() => {
    const t = (k: string, p: Record<string, unknown>) => this.i18n.translate(k, p);
    const of = (st: WcDecisionCheckState) => this.checks().filter((c) => wcDecisionCheckState(c) === st).length;
    const parts = [t('wc.decision.checks', { passed: this.passed(), total: this.counted() })];
    if (of('fail')) parts.push(t('wc.decision.notPassed', { count: of('fail') }));
    if (of('not-run')) parts.push(t('wc.decision.notRun', { count: of('not-run') }));
    if (this.warnings()) parts.push(t('wc.decision.warnings', { count: this.warnings() }));
    return parts.join(' · ');
  });
  /** A collapsed phone sheet: only the title, Show details and the two buttons (CR-APR-R01 c). */
  protected readonly collapsed = computed(() => this.mode() === 'sheet' && !this.expanded());
  /** Why Approve is not available yet; empty when it is. */
  protected readonly approveBlocked = computed(() => {
    if (this.blockedReason()) {
      return this.text(this.blockedReason());
    }
    if (this.failed() > 0) {
      return this.i18n.translate('wc.decision.blockedCheck', { count: this.failed() });
    }
    return this.attested() ? '' : this.i18n.translate('wc.decision.blockedAttest', { action: this.text(this.approveLabel()) });
  });

  protected when(at: string | Date | null | undefined): string {
    if (!at) {
      return '';
    }
    return typeof at === 'string' && !/^\d{4}-\d{2}-\d{2}/.test(at) ? at : formatDateTime(at);
  }

  protected text(keyOrText: string): string {
    return isWcTextKey(keyOrText) ? this.i18n.translate(keyOrText) : keyOrText;
  }

  constructor() {
    // Side placement (ruling 9): the panel never runs past the viewport from where it sits. Before it sticks it starts
    // below its sticky top, so a height from the sticky top alone pushed the attestation and buttons below the fold.
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      let frame = 0;
      const fit = () => {
        frame = 0;
        this.fitSide();
      };
      const queue = () => {
        frame ||= requestAnimationFrame(fit);
      };
      document.addEventListener('scroll', queue, { capture: true, passive: true });
      window.addEventListener('resize', queue, { passive: true });
      const ro = new ResizeObserver(queue);
      ro.observe(document.body);
      fit();
      destroyRef.onDestroy(() => {
        cancelAnimationFrame(frame);
        document.removeEventListener('scroll', queue, { capture: true });
        window.removeEventListener('resize', queue);
        ro.disconnect();
      });
    });
  }

  /** Side placement: cap the panel at the viewport below its current top (or its sticky top once stuck). */
  private fitSide(): void {
    const el = this.host.nativeElement;
    if (this.mode() !== 'side') {
      el.style.removeProperty('--wc-dp-max-h');
      return;
    }
    const top = Math.max(el.getBoundingClientRect().top, parseFloat(getComputedStyle(el).top) || 0);
    el.style.setProperty('--wc-dp-max-h', `${Math.max(280, Math.floor(window.innerHeight - top - 16))}px`);
  }

  /** Primary: approve; on a collapsed phone sheet whose decision is not ready, open the sheet to finish it. */
  protected primary(): void {
    if (this.collapsed() && this.approveBlocked()) {
      this.expanded.set(true);
      return;
    }
    this.doApprove();
  }

  /** Return: emit for the page's dialog, or open the in-panel reason field (expanding a collapsed sheet). */
  protected startReturn(): void {
    if (!this.returnInPanel()) {
      this.returned.emit();
      return;
    }
    this.expanded.set(true);
    this.returning.set(true);
  }

  protected confirmReturn(): void {
    const reason = this.reason().trim();
    if (reason && !this.busy()) {
      this.returnedWithReason.emit(reason);
    }
  }

  protected cancelReturn(): void {
    this.returning.set(false);
    this.reason.set('');
  }

  protected onNote(value: string): void {
    this.note.set(value.slice(0, 1000));
  }

  protected doApprove(): void {
    if (this.approveBlocked() || this.busy()) {
      return;
    }
    const a = this.attestation();
    this.approve.emit({ attestationId: a.id, attestationVersion: a.version, note: this.note().trim() });
  }
}
