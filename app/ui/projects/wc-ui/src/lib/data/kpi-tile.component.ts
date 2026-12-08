import { WcLabelPipe } from '../core/text';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { MatTooltip } from '@angular/material/tooltip';
import { RouterLink } from '@angular/router';
import { LucideMinus, LucideRotateCw, LucideTrendingDown, LucideTrendingUp } from '@lucide/angular';
import { WcIcon } from '../core/icon.component';
import {
  formatDate,
  formatMoney,
  formatMoneyShort,
  formatNumber,
  formatPercent,
  formatPercentagePoints,
  WC_MINUS,
} from '../format/format';
import { WcSkeleton } from '../feedback/skeleton.component';
import { WcAsAt } from './as-at.component';

export interface WcKpiDelta {
  abs: number;
  rel?: number;
  /** "since 31 Aug", "this quarter", "on last tax year". */
  period: string;
}

/**
 * B9.4 KPI tile: a headline metric with period, comparison and as-at. Money shows abbreviated
 * in the market's short form (£48.2m; India ₹4.52 L, ₹1.25 Cr) with the exact value in the tooltip and accessible name. The delta is the one place a
 * change may be green: Success 600 + trending-up when good for the business, Error 600 +
 * trending-down when bad (`higherIsBetter` decides - FD-06), Slate 700 + minus when flat.
 *
 * PMS 7 Oct 2026 (CR-STR-03, CR-PERF-01): `format: 'percent'` takes `decimals` (default 1) and `signed`
 * (`+14.20%`); `format: 'pp'` shows percentage points (`0.23 pp`, signed `+2.40 pp`); `display` is preformatted
 * text ("6.00% (4 months)") used as the value, its tooltip and in the accessible name. Unset, nothing changes.
 */
@Component({
  selector: 'wc-kpi-tile',
  imports: [WcIcon, WcAsAt, WcSkeleton, MatTooltip, NgTemplateOutlet, RouterLink, TranslocoPipe, WcLabelPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'wc-kpi-tile',
    '[class.wc-kpi-tile--link]': '!!link()',
    '[class.wc-kpi-tile--compact]': "density() === 'compact'",
    '[attr.aria-busy]': 'state() === "loading" ? "true" : null',
  },
  template: `
    @if (link()) {
      <a class="wc-kpi__body" [routerLink]="link()" [attr.aria-label]="accessibleName()"><ng-container *ngTemplateOutlet="content" /></a>
    } @else {
      <section class="wc-kpi__body" [attr.aria-label]="accessibleName()"><ng-container *ngTemplateOutlet="content" /></section>
    }
    <!-- 4-Dec-2026: the exact value shows on hover only when it differs from the figure ("AED 2.9B"); a plain "5" had a "5" tooltip. -->
    <ng-template #content>
      <span class="wc-kpi__label">{{ label() | wcLabel }}</span>
      @switch (state()) {
        @case ('loading') {
          <wc-skeleton preset="card" />
        }
        @case ('error') {
          <span class="wc-kpi__error">
            {{ 'wc.kpiTile.error' | transloco }}
            <button type="button" class="wc-kpi__retry" [attr.aria-label]="'common.tryAgain' | transloco" (click)="$event.preventDefault(); retry.emit()">
              <wc-icon [icon]="retryIcon" size="xs" />
            </button>
          </span>
        }
        @default {
          <span class="wc-kpi__value" aria-hidden="true" [matTooltip]="missing() ? (missingReason() || ('wc.kpiTile.notAvailable' | transloco)) : fullValue() === shortValue() ? '' : fullValue()">{{ shortValue() }}</span>
          @if (delta(); as d) {
            <span class="wc-kpi__delta" [class]="'is-' + direction()" aria-hidden="true">
              <wc-icon [icon]="deltaIcon()" size="xs" />
              {{ deltaText() }}
            </span>
          }
          @if (asAt()) {
            <wc-as-at [date]="asAt()" [staleAfter]="staleAfter()" [withTime]="asAtTime()" />
          }
          @if (caption()) {
            <span class="wc-kpi__caption">{{ caption() | wcLabel }}</span>
          }
          <!-- 30-Nov-2026 (release gate, trust fix 4): one plain line on what drove the figure ("Biggest move: ..."). -->
          @if (note()) {
            <span class="wc-kpi__note" data-testid="wc-kpi-tile__note">{{ note() }}</span>
          }
        }
      }
    </ng-template>
  `,
  styles: `
    :host { display: block; min-width: 0; }
    .wc-kpi__body {
      display: flex; flex-direction: column; gap: 4px; height: 100%; min-height: 120px; padding: var(--wc-card-padding);
      border: 1px solid transparent; border-radius: var(--wc-radius-card); background: var(--color-container);
      color: inherit; text-decoration: none; transition: border-color var(--wc-motion-control) ease;
    }
    :host(.wc-kpi-tile--link) .wc-kpi__body:hover { border-color: var(--color-aurum-500); }
    .wc-kpi__label { font: var(--wc-type-body-m); font-weight: 600; color: var(--color-subheading); }
    .wc-kpi__value { font: var(--wc-type-kpi); color: var(--color-heading); font-variant-numeric: var(--wc-numeric); margin-top: 4px; }
    .wc-kpi__delta { display: inline-flex; align-items: center; gap: 4px; font: var(--wc-type-body-s-bold); }
    .wc-kpi__delta.is-good { color: var(--color-status-success); }
    .wc-kpi__delta.is-bad { color: var(--color-status-error); }
    .wc-kpi__delta.is-flat { color: var(--color-slate-700); }
    .wc-kpi__caption { font: var(--wc-type-body-s); color: var(--wc-color-text-secondary); }
    .wc-kpi__note { font: var(--wc-type-body-s); color: var(--color-body-m); overflow-wrap: anywhere; }
    .wc-kpi__error { display: inline-flex; align-items: center; gap: var(--wc-space-2); margin-top: 8px; color: var(--color-status-error); font-weight: 600; }
    /* 01-Dec-2026 (usability run, phone Home): compact density for a one-row KPI strip on a phone. Smaller padding and
       value, no fixed minimum height, the caption left out (the accessible name still carries the value and change). */
    :host(.wc-kpi-tile--compact) .wc-kpi__body { min-height: 0; padding: var(--wc-space-3); gap: 2px; }
    :host(.wc-kpi-tile--compact) .wc-kpi__label { font: var(--wc-type-body-s); font-weight: 600; }
    :host(.wc-kpi-tile--compact) .wc-kpi__value { font: var(--wc-type-h3); margin-top: 0; }
    :host(.wc-kpi-tile--compact) .wc-kpi__caption { display: none; }
    .wc-kpi__retry { display: inline-grid; place-items: center; width: 32px; height: 32px; border: 0; border-radius: var(--wc-radius-control); background: var(--color-aurum-50); color: var(--color-icon-action); cursor: pointer; }
  `,
})
export class WcKpiTile {
  readonly label = input.required<string>();
  /** The figure. May be omitted when `display` gives the text. */
  readonly value = input<number | null>(null);
  readonly format = input<'money' | 'number' | 'percent' | 'pp'>('number');
  /** ISO currency of a money value (r.precision: the value's own currency, not the market's); market currency when null. */
  readonly currency = input<string | null>(null);
  /** Decimal places for `percent` and `pp` (default 1) and `number` (default 0). */
  readonly decimals = input<number | null>(null);
  /** `percent` / `pp`: an explicit + on positive values (FD-04). `pp` unsigned reads `0.23 pp`. */
  readonly signed = input<boolean>(false);
  /** Preformatted value text (CR-STR-03): shown as the value, its tooltip and in the accessible name. */
  readonly display = input<string | null>(null);
  readonly delta = input<WcKpiDelta | null>(null);
  readonly higherIsBetter = input<boolean>(true);
  readonly asAt = input<Date | string | null>(null);
  readonly asAtTime = input<boolean>(false);
  readonly staleAfter = input<number | null>(null);
  readonly caption = input<string>('');
  /**
   * 30-Nov-2026 (release gate, trust fix 4): an optional second line under the caption that says what drove the
   * figure (Home's AUM: "Biggest move: Fixed income and sukuk +AED 30.1M"). Plain text, read in the accessible name.
   */
  readonly note = input<string>('');
  readonly link = input<string | null>(null);
  readonly state = input<'loading' | 'ready' | 'error'>('ready');
  /** Tooltip when the value is missing; defaults to the library's "Not available". */
  readonly missingReason = input<string>('');
  /** 'compact' for a one-row strip on a phone (01-Dec-2026). Unset, nothing changes. */
  readonly density = input<'regular' | 'compact'>('regular');
  readonly retry = output<void>();

  protected readonly retryIcon = LucideRotateCw;
  private readonly i18n = inject(TranslocoService);

  /** No figure and no preformatted text: the em dash with "Not available". */
  protected readonly missing = computed(() => this.display() === null && this.value() === null);

  protected readonly shortValue = computed(() => {
    const text = this.display();
    if (text !== null) {
      return text;
    }
    const v = this.value();
    if (v === null) {
      return '—';
    }
    const dp = this.decimals();
    switch (this.format()) {
      case 'money':
        return formatMoneyShort(v, this.currency() ?? undefined);
      case 'percent':
        return formatPercent(v, dp ?? 1, this.signed());
      case 'pp':
        return this.signed() ? formatPercentagePoints(v, dp ?? 1) : `${formatNumber(v, dp ?? 1)} pp`;
      default:
        return formatNumber(v, dp ?? 0);
    }
  });

  protected readonly fullValue = computed(() => {
    const v = this.value();
    return this.display() === null && this.format() === 'money' ? formatMoney(v, { currency: this.currency() ?? undefined }) : this.shortValue();
  });

  protected readonly direction = computed<'good' | 'bad' | 'flat'>(() => {
    const d = this.delta();
    if (!d || d.abs === 0) {
      return 'flat';
    }
    return d.abs > 0 === this.higherIsBetter() ? 'good' : 'bad';
  });

  protected readonly deltaIcon = computed(() => {
    const d = this.delta();
    if (!d || d.abs === 0) {
      return LucideMinus;
    }
    return d.abs > 0 ? LucideTrendingUp : LucideTrendingDown;
  });

  protected readonly deltaText = computed(() => {
    const d = this.delta();
    if (!d) {
      return '';
    }
    const abs =
      this.format() === 'money'
        ? (d.abs > 0 ? '+' : '') + formatMoneyShort(d.abs, this.currency() ?? undefined)
        : `${d.abs > 0 ? '+' : d.abs < 0 ? WC_MINUS : ''}${formatNumber(Math.abs(d.abs))}`;
    const rel = d.rel !== undefined ? ` (${formatPercent(d.rel, 1, true)})` : '';
    return `${abs}${rel} ${d.period}`;
  });

  protected readonly accessibleName = computed(() => {
    const t = (key: string, params?: Record<string, unknown>) => this.i18n.translate(key, params);
    const parts = [this.label(), this.missing() ? t('wc.kpiTile.notAvailable') : this.fullValue()];
    const d = this.delta();
    if (d) {
      const direction = d.abs > 0 ? 'up' : d.abs < 0 ? 'down' : 'unchanged';
      const amount = this.format() === 'money' ? formatMoney(Math.abs(d.abs), { currency: this.currency() ?? undefined }) : formatNumber(Math.abs(d.abs));
      const rel = d.rel !== undefined ? `, ${formatPercent(Math.abs(d.rel), 1)}` : '';
      parts.push(t(`wc.kpiTile.delta.${direction}`, { amount: `${amount}${rel}`, period: d.period }));
    }
    const a = this.asAt();
    if (a) {
      parts.push(t('wc.kpiTile.asAt', { date: formatDate(a, { long: true }) }));
    }
    if (this.note()) parts.push(this.note());
    return parts.join(', ');
  });
}
