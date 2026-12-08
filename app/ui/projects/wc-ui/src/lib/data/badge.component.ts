import { WcLabelPipe } from '../core/text';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/**
 * B5.3 Badge: a small count or a presence dot on another element (bell, rail item, tab).
 * Hidden when 0 unless `showZero`; "99+" above `max`. The badge is aria-hidden: the count belongs
 * in the host control's accessible name ("Notifications, 12 unread").
 */
@Component({
  imports: [WcLabelPipe],
  selector: 'wc-badge',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'wc-badge',
    'aria-hidden': 'true',
    '[class]': '"wc-badge--" + tone() + " wc-badge--" + variant()',
    '[class.wc-badge--overlay]': 'overlay()',
    '[hidden]': 'hidden()',
  },
  template: `@if (variant() === 'count') {<span>{{ text() | wcLabel }}</span>}`,
  styles: `
    :host {
      --_bg: var(--color-slate-100);
      --_fg: var(--color-slate-800);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 18px;
      height: 18px;
      padding: 0 6px;
      border-radius: var(--wc-radius-pill);
      background: var(--_bg);
      color: var(--_fg);
      font: 700 0.75rem/1.125rem var(--wc-font-family);
      font-variant-numeric: var(--wc-numeric);
      white-space: nowrap;
    }
    :host([hidden]) { display: none; }
    :host(.wc-badge--attention) { --_bg: var(--color-aurum-700); --_fg: var(--color-slate-0); }
    :host(.wc-badge--critical) { --_bg: var(--color-error-600); --_fg: var(--color-slate-0); }
    :host(.wc-badge--dot) { min-width: 8px; width: 8px; height: 8px; padding: 0; }
    :host(.wc-badge--overlay) {
      position: absolute;
      top: 0;
      inset-inline-end: 0;
      transform: translate(40%, -40%);
      box-shadow: 0 0 0 2px var(--color-container);
    }
  `,
})
export class WcBadge {
  readonly count = input<number>(0);
  readonly variant = input<'count' | 'dot'>('count');
  readonly tone = input<'neutral' | 'attention' | 'critical'>('neutral');
  readonly max = input<number>(99);
  readonly showZero = input<boolean>(false);
  /** Position over the top-right of a relatively positioned host. */
  readonly overlay = input<boolean>(false);

  protected readonly text = computed(() => (this.count() > this.max() ? `${this.max()}+` : String(this.count())));
  protected readonly hidden = computed(() => this.variant() === 'count' && this.count() === 0 && !this.showZero());
}
