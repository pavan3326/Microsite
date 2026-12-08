import { DestroyRef, InjectionToken, Signal, effect, inject, signal, untracked } from '@angular/core';

/** LD-03: an indicator appears only after this long, so fast answers show nothing. */
export const WC_INDICATOR_DELAY_MS = 300;
/** LD-03: once shown, an indicator stays at least this long, so it never blinks. */
export const WC_INDICATOR_MIN_MS = 500;

/**
 * The timing wcIndicator uses when not given one. PMS (D-014): the desk feature tests provide { delay: 300, min: 0 },
 * since their first loads run past 300 ms of real time and they read the content at once; the rule itself is tested in
 * indicator-timing.spec.ts with the defaults.
 */
export const WC_INDICATOR_TIMING = new InjectionToken<{ readonly delay: number; readonly min: number }>('WC_INDICATOR_TIMING', {
  factory: () => ({ delay: WC_INDICATOR_DELAY_MS, min: WC_INDICATOR_MIN_MS }),
});

/**
 * LD-03 "No spinner flash" for an indicator that sits beside content (a button spinner, a table's refresh bar,
 * held skeleton rows): true only once `active` has lasted `delay` ms, and then kept true for at least `min` ms
 * even if the work finishes sooner. Call in an injection context.
 */
export function wcIndicator(active: () => boolean, delayMs?: number, minMs?: number): Signal<boolean> {
  const timing = inject(WC_INDICATOR_TIMING);
  const delay = delayMs ?? timing.delay;
  const min = minMs ?? timing.min;
  const visible = signal(false);
  let shownAt = 0;
  let showTimer: ReturnType<typeof setTimeout> | undefined;
  let hideTimer: ReturnType<typeof setTimeout> | undefined;
  const show = () => {
    shownAt = Date.now();
    visible.set(true);
  };

  effect(() => {
    const on = active();
    untracked(() => {
      if (on) {
        clearTimeout(hideTimer);
        hideTimer = undefined;
        if (!visible() && showTimer === undefined) {
          if (delay <= 0) show();
          else showTimer = setTimeout(() => ((showTimer = undefined), show()), delay);
        }
        return;
      }
      clearTimeout(showTimer);
      showTimer = undefined;
      if (!visible()) return;
      const remaining = min - (Date.now() - shownAt);
      if (remaining <= 0) visible.set(false);
      else if (hideTimer === undefined) hideTimer = setTimeout(() => ((hideTimer = undefined), visible.set(false)), remaining);
    });
  });

  inject(DestroyRef).onDestroy(() => {
    clearTimeout(showTimer);
    clearTimeout(hideTimer);
  });
  return visible.asReadonly();
}
