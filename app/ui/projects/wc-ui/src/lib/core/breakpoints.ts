import { BreakpointObserver } from '@angular/cdk/layout';
import { Injectable, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';

/** Width bands (01 D11 / 04 section 21). Same values as the `--bp-*` tokens. */
export const WC_BREAKPOINTS = {
  sm: 600,
  md: 1024,
  lg: 1440,
} as const;

export type WcBand = 'xs' | 'sm' | 'md' | 'lg';

/** Media queries for each band, for CDK BreakpointObserver and for tests. */
export const WC_MEDIA = {
  xs: '(max-width: 599.98px)',
  sm: '(min-width: 600px) and (max-width: 1023.98px)',
  md: '(min-width: 1024px) and (max-width: 1439.98px)',
  lg: '(min-width: 1440px)',
  belowMd: '(max-width: 1023.98px)',
  coarse: '(pointer: coarse)',
  /** Short viewport (typical 1366 × 768 laptop): vertical space is the constraint. */
  short: '(max-height: 859.98px)',
} as const;

/**
 * The current width band as signals, via CDK layout. Components use it only where the DOM must
 * change between bands (cards vs table, sheet vs popover); pure styling uses media queries.
 */
@Injectable({ providedIn: 'root' })
export class WcBreakpoints {
  private readonly observer = inject(BreakpointObserver);

  private readonly state = toSignal(
    this.observer.observe(Object.values(WC_MEDIA)).pipe(map((s) => s.breakpoints)),
    { initialValue: {} as Record<string, boolean> },
  );

  /** The current band: xs, sm, md or lg. */
  readonly band = computed<WcBand>(() => {
    const s = this.state();
    if (s[WC_MEDIA.xs]) {
      return 'xs';
    }
    if (s[WC_MEDIA.sm]) {
      return 'sm';
    }
    if (s[WC_MEDIA.md]) {
      return 'md';
    }
    return 'lg';
  });

  /** Phone (< 600 px). */
  readonly isXs = computed(() => this.band() === 'xs');
  /** Phone or tablet portrait (< 1024 px): compact stepper, sections selector, condensed header. */
  readonly belowMd = computed(() => this.band() === 'xs' || this.band() === 'sm');
  /** Touch device (pointer: coarse). */
  readonly coarse = computed(() => !!this.state()[WC_MEDIA.coarse]);
  /** Short viewport (< 860 px tall): headers condense so forms start above the fold. */
  readonly short = computed(() => !!this.state()[WC_MEDIA.short]);
}
