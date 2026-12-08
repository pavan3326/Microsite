import { TranslocoPipe } from '@jsverse/transloco';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { MatTooltip } from '@angular/material/tooltip';
import { LucideClock, LucideClockAlert } from '@lucide/angular';
import { WcIcon } from '../core/icon.component';
import { formatDate, formatDateTime, toIsoDate } from '../format/format';
import { formatHijri, wcDisplayLocale } from '../format/display-locale';

/**
 * B9.6 As-at stamp: the date (and time) a derived value is valid for - nothing is "live".
 * Stale (older than `staleAfter` hours) turns Warning 700 with `clock-alert` and says so in text.
 */
@Component({
  selector: 'wc-as-at',
  imports: [WcIcon, MatTooltip, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wc-as-at', '[class.wc-as-at--stale]': 'stale() || !date()' },
  template: `
    @if (showIcon() || stale() || !date()) {
      <wc-icon [icon]="stale() || !date() ? alertIcon : clockIcon" [size]="12" />
    }
    @if (date()) {
      <time [attr.datetime]="iso()" [matTooltip]="stale() ? (staleReason() || ('wc.asAt.staleReason' | transloco)) : ''">
        {{ (stale() ? 'wc.asAt.stale' : 'wc.asAt.label') | transloco: { date: text() } }}
      </time>
      @if (hijri()) {
        <span class="wc-as-at__hijri" data-testid="wc-as-at__hijri">{{ hijri() }}</span>
      }
    } @else {
      <span>{{ 'wc.asAt.missing' | transloco }}</span>
    }
  `,
  styles: `
    :host {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font: var(--wc-type-body-s);
      color: var(--wc-color-text-secondary);
      font-variant-numeric: var(--wc-numeric);
    }
    :host(.wc-as-at--stale) { color: var(--color-status-warning); font-weight: 600; }
    .wc-as-at__hijri { font-weight: 400; }
    .wc-as-at__hijri::before { content: '·'; margin-inline-end: 4px; }
  `,
})
export class WcAsAt {
  readonly date = input.required<Date | string | null>();
  readonly withTime = input<boolean>(false);
  /** Hours after which the value is stale (e.g. 24 for valuations: one business day). */
  readonly staleAfter = input<number | null>(null);
  readonly now = input<Date>(new Date());
  readonly showIcon = input<boolean>(false);
  /** Tooltip on a stale stamp; defaults to the library's wording. */
  readonly staleReason = input<string>('');

  protected readonly clockIcon = LucideClock;
  protected readonly alertIcon = LucideClockAlert;
  protected readonly iso = computed(() => toIsoDate(this.date()));
  /** The Islamic (Umm al-Qura) date, secondary to the Gregorian one, when the person turned Hijri dates on. */
  protected readonly hijri = computed(() => (wcDisplayLocale().hijri && this.date() ? formatHijri(this.iso()) : ''));
  protected readonly text = computed(() => (this.withTime() ? formatDateTime(this.date()) : formatDate(this.date())));
  protected readonly stale = computed(() => {
    const d = this.date();
    const h = this.staleAfter();
    if (!d || h === null) {
      return false;
    }
    return this.now().getTime() - new Date(d).getTime() > h * 3_600_000;
  });
}
