import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { LucideFileCheck, LucideShieldCheck, LucideUserCheck } from '@lucide/angular';
import { WcIcon } from '../core/icon.component';
import { WcActor, WcIconRef, WcTone } from '../core/types';
import { WcStatusChip } from '../data/status-chip.component';
import { formatDate, formatDateTime } from '../format/format';

export type WcMakerCheckerStatus = 'not-submitted' | 'awaiting' | 'approved' | 'returned' | 'rejected' | 'not-required';

export interface WcMakerCheckerDecision {
  title: string;
  maker: WcActor;
  checker: WcActor | null;
  status: WcMakerCheckerStatus;
  submittedAt?: Date | string;
  decidedAt?: Date | string;
  /** Return reason recorded by the checker for the maker (never a suspicion reason - no tipping-off). */
  reason?: string;
  next?: string;
  /** Fix wave 6a (M-RB-12): the chip in the page's own words (Awaiting compliance check) instead of the generic status. */
  statusLabel?: string;
  /** Fix wave 6a (M-RB-12): a note shown as itself (the maker's note), not as the next step. */
  note?: string;
}

/** `label` is a text key (wc.json). */
const MC: Record<WcMakerCheckerStatus, { label: string; tone: WcTone }> = {
  'not-submitted': { label: 'wc.makerChecker.status.notSubmitted', tone: 'neutral' },
  awaiting: { label: 'wc.makerChecker.status.awaiting', tone: 'pending' },
  approved: { label: 'wc.makerChecker.status.approved', tone: 'success' },
  returned: { label: 'wc.makerChecker.status.returned', tone: 'warning' },
  rejected: { label: 'wc.makerChecker.status.rejected', tone: 'error' },
  'not-required': { label: 'wc.makerChecker.status.notRequired', tone: 'neutral' },
};

/**
 * B9.16 Maker-checker status card (read-only; the maker never sees Approve, RG-01). Maker and checker
 * columns, outcome with the return reason, next step. Nothing about suspicious-activity consideration
 * is shown; a Rejected reason is withheld until compliance confirms it may be shown (03 E.3).
 * Defensive: the same person as maker and checker renders an error.
 */
@Component({
  selector: 'wc-maker-checker',
  imports: [WcStatusChip, WcIcon, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wc-mc' },
  template: `
    <section class="wc-sc" [attr.aria-labelledby]="'mc-' + decision().title">
      <header class="wc-sc__head">
        <wc-icon [icon]="icon" size="sm" class="wc-sc__icon" />
        <h3 class="wc-sc__title" [id]="'mc-' + decision().title">{{ decision().title }}</h3>
        <wc-status-chip [label]="decision().statusLabel ?? (meta().label | transloco)" [tone]="meta().tone" />
      </header>
      @if (sameperson()) {
        <p class="wc-sc__error">{{ 'wc.makerChecker.samePerson' | transloco }}</p>
      }
      <div class="wc-sc__cols">
        <div>
          <p class="wc-sc__role">{{ 'wc.makerChecker.maker' | transloco: { role: decision().maker.role } }}</p>
          <p>{{ decision().maker.name ?? ('wc.makerChecker.notAssigned' | transloco) }}</p>
          @if (decision().submittedAt) {
            <p class="wc-sc__meta">{{ 'wc.makerChecker.submitted' | transloco: { date: dt(decision().submittedAt) } }}</p>
          }
        </div>
        <div>
          <p class="wc-sc__role">{{ 'wc.makerChecker.checker' | transloco: { role: checkerRole() } }}</p>
          <p>{{ decision().checker?.name ?? ('wc.makerChecker.notYetAssigned' | transloco) }}</p>
          @if (decision().decidedAt) {
            <p class="wc-sc__meta">{{ 'wc.makerChecker.decided' | transloco: { date: dt(decision().decidedAt) } }}</p>
          }
        </div>
      </div>
      @if (decision().status === 'returned' && decision().reason) {
        <div class="wc-sc__outcome">
          <p class="wc-sc__role">{{ 'wc.makerChecker.returnReason' | transloco }}</p>
          <p>{{ decision().reason }}</p>
        </div>
      }
      @if (decision().status === 'rejected') {
        <div class="wc-sc__outcome"><p>{{ 'wc.makerChecker.rejectedBy' | transloco: { role: checkerRole() } }}</p></div>
      }
      @if (decision().note) {
        <p class="wc-sc__next" data-testid="wc-maker-checker__note">{{ decision().note }}</p>
      }
      @if (decision().next) {
        <p class="wc-sc__next">{{ 'wc.makerChecker.next' | transloco: { next: decision().next } }}</p>
      }
    </section>
  `,
  styleUrl: './status-cards.scss',
})
export class WcMakerChecker {
  readonly decision = input.required<WcMakerCheckerDecision>();
  protected readonly icon = LucideShieldCheck;
  protected readonly meta = computed(() => MC[this.decision().status]);
  private readonly i18n = inject(TranslocoService);
  /** The checker's role; the MLRO when none is given. */
  protected readonly checkerRole = computed(() => this.decision().checker?.role ?? this.i18n.translate('wc.makerChecker.defaultChecker'));
  protected readonly sameperson = computed(() => {
    const d = this.decision();
    return !!d.maker.name && d.maker.name === d.checker?.name;
  });
  protected dt(v: Date | string | undefined): string {
    return formatDateTime(v);
  }
}

export type WcApprovalStatus = 'not-required' | 'awaiting' | 'approved' | 'passed' | 'declined' | 'returned' | 'overdue';

export interface WcApproval {
  name: string;
  owner: WcActor;
  status: WcApprovalStatus;
  requestedAt?: Date | string;
  dueAt?: Date | string;
  decidedAt?: Date | string;
  reason?: string;
  /** "Overdue by 2 days" when overdue. */
  overdueText?: string;
  canChase?: boolean;
}

/** `label` is a text key (wc.json). */
const AP: Record<WcApprovalStatus, { label: string; tone: WcTone }> = {
  'not-required': { label: 'wc.approval.status.notRequired', tone: 'neutral' },
  awaiting: { label: 'wc.approval.status.awaiting', tone: 'pending' },
  approved: { label: 'wc.approval.status.approved', tone: 'success' },
  passed: { label: 'wc.approval.status.passed', tone: 'success' },
  declined: { label: 'wc.approval.status.declined', tone: 'error' },
  returned: { label: 'wc.approval.status.returned', tone: 'warning' },
  overdue: { label: 'wc.approval.status.overdue', tone: 'warning' },
};

/**
 * B9.17 Approval status card: one approval in a set (senior-management approval for PEP, supervisory
 * file check, pre-issue QA). Row variant for stacks; card variant standalone.
 * `showTime` (PMS 7 Oct 2026, CR-ORD-08): a timestamp that carries a time shows date and time in the market's
 * clock ("Signed 6 Oct 2026, 07:10"); a calendar date (`2026-10-06`) still shows the date alone.
 */
@Component({
  selector: 'wc-approval-status',
  imports: [WcStatusChip, WcIcon, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wc-approval', '[class]': '"wc-approval--" + variant()' },
  template: `
    <wc-icon [icon]="icon" size="sm" class="wc-ap__icon" />
    <div class="wc-ap__main">
      <p class="wc-ap__name">{{ approval().name }}</p>
      <p class="wc-ap__meta">
        {{ approval().owner.role }}@if (approval().owner.name) { · {{ approval().owner.name }} }
        @if (approval().requestedAt) { · {{ 'wc.approval.requested' | transloco: { date: d(approval().requestedAt) } }} }
        @if (approval().dueAt && approval().status === 'awaiting') { · {{ 'wc.approval.due' | transloco: { date: d(approval().dueAt) } }} }
        @if (approval().decidedAt) { · {{ 'wc.approval.decided' | transloco: { date: d(approval().decidedAt) } }} }
      </p>
      @if (approval().reason) {
        <p class="wc-ap__reason">{{ 'wc.approval.reason' | transloco: { reason: approval().reason } }}</p>
      }
    </div>
    <div class="wc-ap__status">
      <wc-status-chip [label]="approval().status === 'overdue' && approval().overdueText ? approval().overdueText! : (meta().label | transloco)" [tone]="meta().tone" />
      @if (approval().canChase && (approval().status === 'awaiting' || approval().status === 'overdue')) {
        <button type="button" class="wc-ap__chase" (click)="chase.emit()">{{ 'wc.approval.chase' | transloco }}</button>
      }
    </div>
  `,
  styleUrl: './status-cards.scss',
})
export class WcApprovalStatusCard {
  readonly approval = input.required<WcApproval>();
  readonly variant = input<'row' | 'card'>('row');
  /** Show the time as well as the date when a requested / due / decided timestamp carries one. */
  readonly showTime = input<boolean>(false);
  readonly chase = output<void>();
  protected readonly icon: WcIconRef = LucideUserCheck;
  protected readonly meta = computed(() => AP[this.approval().status]);
  protected d(v: Date | string | undefined): string {
    return this.showTime() && wcHasTime(v) ? formatDateTime(v) : formatDate(v);
  }
}

/** A Date, or an ISO string with a time part (`2026-10-06T01:40:00Z`); a bare calendar date has no time. */
function wcHasTime(v: Date | string | undefined): boolean {
  return v instanceof Date || (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(v));
}

/** Icon for document rows (kept here to share the status-card stylesheet). */
export const WC_DOC_ICON = LucideFileCheck;
