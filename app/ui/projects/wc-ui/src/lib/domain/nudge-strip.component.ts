import { TranslocoPipe } from '@jsverse/transloco';
import { ChangeDetectionStrategy, Component, computed, inject, input, model } from '@angular/core';
import { WC_SEVERITY_ORDER } from '../core/status';
import { WcNudgeClass, WcSeverity } from '../core/types';
import { WcChip } from '../data/chip.component';
import { WcSeverityMarker } from '../data/severity.component';
import { WcSkeleton } from '../feedback/skeleton.component';
import { WC_MARKET } from '../format/market';

export interface WcNudge {
  id: string;
  label: string;
  severity: WcSeverity;
  nudgeClass: WcNudgeClass;
  /** How many records the nudge affects. The field name is kept from WealthConnect (backlog); the noun shown is the market's. */
  households: number;
}

/**
 * B9.8 Nudge chip strip: one chip per nudge type with the records affected (the market's noun, D-003:
 * households, clients, accounts); selecting a chip
 * filters the book to that cohort (one at a time). Ordered by severity, then Compliance before
 * Commercial, then count. Scrolls horizontally when it overflows.
 */
@Component({
  selector: 'wc-nudge-strip',
  imports: [WcChip, WcSeverityMarker, WcSkeleton, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wc-nudge-strip' },
  template: `
    <span class="wc-ns__label" id="wc-ns-label">{{ 'wc.nudgeStrip.label' | transloco }}</span>
    @switch (state()) {
      @case ('loading') {
        <div class="wc-ns__row">
          @for (i of [1, 2, 3, 4]; track i) {
            <wc-skeleton shape="block" width="140px" height="30px" />
          }
        </div>
      }
      @case ('error') {
        <span class="wc-ns__none">{{ 'wc.nudgeStrip.error' | transloco }}</span>
      }
      @default {
        @if (!ordered().length) {
          <span class="wc-ns__none">{{ 'wc.nudgeStrip.empty' | transloco }}</span>
        } @else {
          <div class="wc-ns__row" role="group" aria-labelledby="wc-ns-label">
            @for (n of ordered(); track n.id) {
              <wc-chip
                variant="filter-toggle"
                [label]="n.label"
                [count]="n.households"
                [selected]="selected() === n.id"
                [accessibleLabel]="'wc.nudgeStrip.chipAria' | transloco: { label: n.label, severity: ('wc.severity.' + n.severity | transloco), nudgeClass: ('wc.severity.class.' + n.nudgeClass | transloco), count: n.households, noun: (nounKey(n.households) | transloco) }"
                (activate)="selected.set(selected() === n.id ? null : n.id)"
              >
                <wc-severity wcChipLead [severity]="n.severity" variant="dot" />
              </wc-chip>
            }
            @if (selected()) {
              <button type="button" class="wc-ns__clear" (click)="selected.set(null)">{{ 'wc.nudgeStrip.clear' | transloco }}</button>
            }
          </div>
        }
      }
    }
  `,
  styles: `
    :host { display: flex; align-items: center; gap: var(--wc-space-3); min-width: 0; }
    .wc-ns__label { flex: none; font: var(--wc-type-body-s-bold); color: var(--wc-color-text-secondary); text-transform: uppercase; letter-spacing: 0.04em; }
    .wc-ns__row { display: flex; align-items: center; gap: var(--wc-space-2); min-width: 0; overflow-x: auto; padding: 2px; scrollbar-width: thin; }
    .wc-ns__none { color: var(--wc-color-text-secondary); }
    .wc-ns__clear { flex: none; padding: 4px; border: 0; background: none; color: var(--color-text-link); font: var(--wc-type-body-s-bold); cursor: pointer; }
    @media (max-width: 599.98px) { :host { flex-direction: column; align-items: stretch; gap: var(--wc-space-2); } }
  `,
})
export class WcNudgeStrip {
  readonly nudges = input.required<WcNudge[]>();
  readonly selected = model<string | null>(null);
  readonly state = input<'loading' | 'ready' | 'error'>('ready');
  private readonly recordNoun = inject(WC_MARKET).recordNoun;

  /** `wc.recordNoun.<noun>.one|other` for a count (D-003: the record noun comes from the market). */
  protected nounKey(count: number): string {
    return `wc.recordNoun.${this.recordNoun}.${count === 1 ? 'one' : 'other'}`;
  }

  protected readonly ordered = computed(() =>
    [...this.nudges()].sort(
      (a, b) =>
        WC_SEVERITY_ORDER[a.severity] - WC_SEVERITY_ORDER[b.severity] ||
        (a.nudgeClass === 'compliance' ? 0 : 1) - (b.nudgeClass === 'compliance' ? 0 : 1) ||
        b.households - a.households,
    ),
  );
}
