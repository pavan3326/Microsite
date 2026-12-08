import { Directive, computed, input, numberAttribute } from '@angular/core';

export type WcSpanCols = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12;

/**
 * Field width on a section's 12-column grid (08 §2): `<wc-field wcSpan="6">`. Match the width to the
 * expected content - postcode 4, name 6, free text 12. `wcSpanNewRow` starts the field on a new row.
 * Spans collapse to full width when the card is narrower than a phone (global `.wc-form-grid` rules).
 */
@Directive({
  selector: '[wcSpan]',
  host: { '[class]': 'classes()' },
})
export class WcSpan {
  readonly wcSpan = input<WcSpanCols, unknown>(12, { transform: (v) => clampSpan(numberAttribute(v, 12)) });
  readonly wcSpanNewRow = input<boolean>(false);
  protected readonly classes = computed(() => `wc-span-${this.wcSpan()}${this.wcSpanNewRow() ? ' wc-span-new-row' : ''}`);
}

function clampSpan(n: number): WcSpanCols {
  return Math.min(12, Math.max(1, Math.round(n))) as WcSpanCols;
}
