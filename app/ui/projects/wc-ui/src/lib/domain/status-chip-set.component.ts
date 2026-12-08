import { WcLabelPipe } from '../core/text';
import { TranslocoPipe } from '@jsverse/transloco';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { WcTone } from '../core/types';
import { WcStatusChip } from '../data/status-chip.component';

export interface WcStatusItem {
  term: string;
  /** Chip label; omit to show `detail` as plain text (e.g. money). */
  label?: string;
  tone?: WcTone;
  detail?: string;
  /** Internal-only item: no effect since Present mode was removed (eMACH PMS, 6 Oct 2026); kept so callers' data still type-checks. */
  internalOnly?: boolean;
  /** The chip is internal but the detail is not: no effect since Present mode was removed (eMACH PMS, 6 Oct 2026); kept so callers' data still type-checks. */
  internalLabel?: boolean;
  /** The chip opens its section (PP-REC-01 row action "status chip → its section", CR-F2-02). */
  route?: string;
}

/**
 * B9.3 Status chip set: the record header's row of client statuses (risk profile + expiry,
 * vulnerability, due diligence, next review, assets under advice). `dl` of term + chip. Items the user
 * is not entitled to are simply not passed.
 */
@Component({
  selector: 'wc-status-chip-set',
  imports: [WcStatusChip, RouterLink, TranslocoPipe, WcLabelPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wc-status-set' },
  template: `
    <dl class="wc-ss__list">
      @for (i of visible(); track i.term) {
        <div class="wc-ss__item">
          <dt class="wc-ss__term">{{ i.term | wcLabel }}</dt>
          <dd class="wc-ss__value">
            @if (i.label && i.route) {
              <a class="wc-ss__link wc-hit" [routerLink]="i.route" [attr.aria-label]="'wc.statusChipSet.open' | transloco: { term: (i.term | wcLabel), label: i.label }">
                <wc-status-chip [label]="i.label" [tone]="i.tone ?? null" />
              </a>
            } @else if (i.label) {
              <wc-status-chip [label]="i.label" [tone]="i.tone ?? null" />
            }
            @if (i.detail) {
              <span class="wc-ss__detail">{{ i.detail }}</span>
            }
            @if (!i.label && !i.detail) {
              <wc-status-chip [label]="'wc.statusChipSet.notRecorded' | transloco" tone="neutral" />
            }
          </dd>
        </div>
      }
    </dl>
  `,
  styles: `
    :host { display: block; }
    .wc-ss__list { display: flex; flex-wrap: wrap; gap: 8px 24px; margin: 0; }
    .wc-ss__item { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
    .wc-ss__term { font: var(--wc-type-body-s); color: var(--wc-color-text-secondary); }
    .wc-ss__value { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; margin: 0; }
    .wc-ss__link { display: inline-flex; border-radius: var(--wc-radius-pill); text-decoration: none; cursor: pointer; }
    .wc-ss__link:hover wc-status-chip { filter: brightness(0.96); }
    .wc-ss__detail { font: var(--wc-type-body-s); color: var(--color-body-m); font-variant-numeric: var(--wc-numeric); }
  `,
})
export class WcStatusChipSet {
  readonly items = input.required<WcStatusItem[]>();
  protected readonly visible = computed(() => this.items());
}
