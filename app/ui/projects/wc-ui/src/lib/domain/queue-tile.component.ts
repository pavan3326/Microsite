import { WcLabelPipe } from '../core/text';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { ChangeDetectionStrategy, Component, computed, input, inject, output } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { Params, RouterLink } from '@angular/router';
import { LucideBellOff, LucideChevronRight, LucideCircleAlert, LucideCircleCheck, LucideClock, LucideRotateCw } from '@lucide/angular';
import { WcIcon } from '../core/icon.component';
import { WcIconRef, WcTone } from '../core/types';
import { WC_TONE_ICON } from '../core/status';
import { WcSkeleton } from '../feedback/skeleton.component';

/**
 * B9.7 Queue tile: one of the six "Work to do" queues with its open count, then Overdue (Error 600),
 * Due now (warning) and Snoozed; the whole tile is one link. "Nothing due" with a success check when
 * nothing is open. `open` is the queue's own open count (it includes items due later, so it reconciles
 * with the queue and the day summary, WS BR-07); without it the tile shows overdue + due now (CR-F1-10).
 * Accessible name: "Reviews queue: 12 open, 3 overdue, 5 due now, none snoozed".
 *
 * PMS 7 Oct 2026 (CR-T1): `lines` (up to two `{ text, tone, icon? }`, already-worded text such as "₹3.2 Cr
 * investible") replace the overdue / due now / snoozed lines; the tone picks the icon unless `icon` is given.
 * The error state reads "Unavailable" with Try again (`retry`); the tile is then not a link (a button cannot sit in
 * a link). `query` adds query parameters to the tile's link.
 */
export interface WcQueueTileLine {
  readonly text: string;
  readonly tone: WcTone;
  readonly icon?: WcIconRef;
}

@Component({
  selector: 'wc-queue-tile',
  imports: [WcIcon, RouterLink, NgTemplateOutlet, WcSkeleton, TranslocoPipe, WcLabelPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wc-queue-tile', '[class.is-compact]': 'compact()' },
  template: `
    @if (state() === 'error') {
      <section class="wc-qt" [attr.aria-label]="accessibleName()"><ng-container *ngTemplateOutlet="content" /></section>
    } @else {
      <a class="wc-qt" [routerLink]="link()" [queryParams]="query()" [attr.aria-label]="accessibleName()"><ng-container *ngTemplateOutlet="content" /></a>
    }
    <ng-template #content>
      <span class="wc-qt__head" aria-hidden="true">
        <span class="wc-qt__icon"><wc-icon [icon]="queue().icon" size="sm" /></span>
        @if (state() !== 'error') {
          <wc-icon [icon]="icons.chevron" size="xs" class="wc-qt__chevron" />
        }
      </span>
      <span class="wc-qt__name" aria-hidden="true">{{ queue().label | wcLabel }}</span>
      @switch (state()) {
        @case ('loading') {
          <wc-skeleton shape="text" width="60%" height="28px" />
          <wc-skeleton shape="text" width="80%" />
        }
        @case ('error') {
          <span class="wc-qt__error">
            <span aria-hidden="true">{{ 'common.unavailable' | transloco }}</span>
            <button type="button" class="wc-qt__retry" (click)="retry.emit()">
              <wc-icon [icon]="icons.retry" size="xs" />{{ 'common.tryAgain' | transloco }}
            </button>
          </span>
        }
        @default {
          <span class="wc-qt__open" aria-hidden="true"><strong>{{ openCount() }}</strong> {{ 'wc.queueTile.open' | transloco }}</span>
          <span class="wc-qt__counts" aria-hidden="true">
            @if (shownLines(); as ls) {
              @for (l of ls; track $index) {
                <span class="wc-qt__line" [class]="'is-tone-' + l.tone"><wc-icon [icon]="l.icon ?? toneIcon[l.tone]" [size]="14" />{{ l.text }}</span>
              }
            } @else if (allClear()) {
              <span class="wc-qt__line is-ok"><wc-icon [icon]="icons.ok" [size]="14" />{{ 'wc.queueTile.nothingDue' | transloco }}</span>
            } @else {
              <span class="wc-qt__line" [class.is-overdue]="overdue() > 0">
                <wc-icon [icon]="icons.alert" [size]="14" />{{ (overdue() === 0 ? 'wc.queueTile.noneOverdue' : 'wc.queueTile.overdue') | transloco: { count: overdue() } }}
              </span>
              <span class="wc-qt__line" [class.is-due]="due() > 0"><wc-icon [icon]="icons.clock" [size]="14" />{{ (due() === 0 ? 'wc.queueTile.noneDueNow' : 'wc.queueTile.dueNow') | transloco: { count: due() } }}</span>
              @if (counts()?.snoozed !== undefined) {
                <span class="wc-qt__line is-muted"><wc-icon [icon]="icons.snoozed" [size]="14" />{{ (counts()?.snoozed === 0 ? 'wc.queueTile.noneSnoozed' : 'wc.queueTile.snoozed') | transloco: { count: counts()?.snoozed } }}</span>
              }
            }
          </span>
        }
      }
    </ng-template>
  `,
  styles: `
    :host { display: block; min-width: 0; }
    .wc-qt {
      display: flex; flex-direction: column; gap: var(--wc-space-1); height: 100%; min-height: 132px; padding: var(--wc-card-padding);
      border: 1px solid transparent; border-radius: var(--wc-radius-card); background: var(--color-container);
      color: var(--color-body-m); text-decoration: none; transition: border-color var(--wc-motion-control) ease;
    }
    a.wc-qt:hover { border-color: var(--color-aurum-500); }
    .wc-qt__head { display: flex; justify-content: space-between; align-items: center; margin-bottom: var(--wc-space-2); }
    .wc-qt__icon { display: grid; place-items: center; width: 32px; height: 32px; border-radius: var(--wc-radius-control); background: var(--color-aurum-100); color: var(--color-aurum-800); }
    .wc-qt__chevron { color: var(--color-icon-default); }
    .wc-qt__name { font: var(--wc-type-body-m-bold); color: var(--color-heading); }
    .wc-qt__open { font: var(--wc-type-body-s); color: var(--wc-color-text-secondary); }
    .wc-qt__open strong { margin-inline-end: var(--wc-space-1); font: var(--wc-type-kpi); color: var(--color-heading); font-variant-numeric: var(--wc-numeric); }
    .wc-qt__counts { display: flex; flex-direction: column; gap: 2px; margin-top: var(--wc-space-2); padding-top: var(--wc-space-2); border-top: 1px solid var(--color-divider); }
    .wc-qt__line { display: inline-flex; align-items: center; gap: var(--wc-space-1); font: var(--wc-type-body-s); color: var(--wc-color-text-secondary); font-variant-numeric: var(--wc-numeric); }
    .wc-qt__line.is-overdue { color: var(--color-status-error); font-weight: 700; }
    .wc-qt__line.is-due { color: var(--color-status-warning); font-weight: 700; }
    .wc-qt__line.is-ok { color: var(--color-status-success); font-weight: 700; }
    .wc-qt__line.is-muted { color: var(--wc-color-text-secondary); }
    .wc-qt__line.is-tone-error { color: var(--color-status-error); font-weight: 700; }
    .wc-qt__line.is-tone-warning { color: var(--color-status-warning); font-weight: 700; }
    .wc-qt__line.is-tone-success { color: var(--color-status-success); font-weight: 700; }
    .wc-qt__error { display: inline-flex; flex-wrap: wrap; align-items: center; gap: var(--wc-space-2); margin-top: var(--wc-space-2); color: var(--color-status-error); font-weight: 600; }
    .wc-qt__retry {
      display: inline-flex; align-items: center; gap: var(--wc-space-1); min-height: 32px; padding: 0 var(--wc-space-2); border: 0;
      border-radius: var(--wc-radius-control); background: var(--color-aurum-50); color: var(--color-text-link); font: var(--wc-type-body-s-bold); cursor: pointer;
    }
    :host(.is-compact) .wc-qt { min-height: 0; padding: var(--wc-space-3); }
    :host(.is-compact) .wc-qt__head { margin-bottom: 0; }
    :host(.is-compact) .wc-qt__icon { width: 28px; height: 28px; }
  `,
})
export class WcQueueTile {
  readonly queue = input.required<{ id: string; label: string; icon: WcIconRef }>();
  readonly counts = input<{ overdue: number; due: number; snoozed?: number } | null>(null);
  /** The queue's open count (includes items due later). Null: overdue + due now. */
  readonly open = input<number | null>(null);
  readonly link = input.required<string>();
  readonly state = input<'loading' | 'ready' | 'error'>('ready');
  /** Phone layout: tighter padding, no minimum height. */
  readonly compact = input<boolean>(false);
  /** Up to two worded lines in place of overdue / due now / snoozed (CR-T1). More than two: the first two show. */
  readonly lines = input<readonly WcQueueTileLine[] | null>(null);
  /** Query parameters for the tile's link. */
  readonly query = input<Params | null>(null);
  /** Try again in the error state. */
  readonly retry = output<void>();

  private readonly i18n = inject(TranslocoService);
  protected readonly icons = { chevron: LucideChevronRight, alert: LucideCircleAlert, ok: LucideCircleCheck, clock: LucideClock, snoozed: LucideBellOff, retry: LucideRotateCw };
  protected readonly toneIcon = WC_TONE_ICON;
  protected readonly shownLines = computed(() => {
    const ls = this.lines();
    return ls ? ls.slice(0, 2) : null;
  });
  protected readonly overdue = computed(() => this.counts()?.overdue ?? 0);
  protected readonly due = computed(() => this.counts()?.due ?? 0);
  protected readonly openCount = computed(() => this.open() ?? this.overdue() + this.due());
  protected readonly allClear = computed(() => this.openCount() === 0);
  protected readonly accessibleName = computed(() => {
    const c = this.counts();
    const t = (key: string, params?: Record<string, unknown>) => this.i18n.translate(key, params);
    const ls = this.shownLines();
    if (this.state() === 'error') {
      return t('wc.queueTile.nameCounts', { queue: this.queue().label, counts: t('common.unavailable') });
    }
    if (ls && this.state() === 'ready') {
      const counts = [t('wc.queueTile.openCount', { count: this.openCount() }), ...ls.map((l) => l.text)].join(', ');
      return t('wc.queueTile.nameCounts', { queue: this.queue().label, counts });
    }
    if (!c || this.state() !== 'ready') {
      return t('wc.queueTile.name', { queue: this.queue().label });
    }
    const n = (v: number, none: string, some: string) => (v === 0 ? t(none) : t(some, { count: v }));
    const parts = [
      t('wc.queueTile.openCount', { count: this.openCount() }),
      n(c.overdue, 'wc.queueTile.aria.noneOverdue', 'wc.queueTile.overdue'),
      n(c.due, 'wc.queueTile.aria.noneDueNow', 'wc.queueTile.dueNow'),
    ];
    if (c.snoozed !== undefined) {
      parts.push(n(c.snoozed, 'wc.queueTile.aria.noneSnoozed', 'wc.queueTile.snoozed'));
    }
    return t('wc.queueTile.nameCounts', { queue: this.queue().label, counts: parts.join(', ') });
  });
}
