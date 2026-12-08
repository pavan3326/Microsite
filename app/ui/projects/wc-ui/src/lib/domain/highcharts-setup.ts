/**
 * Highcharts 12.2 (D-012: the eMACH RM Office's chart stack), loaded lazily by wc-chart-card and wc-bullet-bar
 * (dynamic import) so the charting library never lands in an application's initial bundle. The ESM build is
 * used, so the modules register on the same instance without the RM Office's `window._Highcharts` shim:
 * highcharts-more (arearange, waterfall, dumbbell's base), dumbbell, bullet and accessibility (always on).
 * Credits and exporting stay off, as in every RM Office chart.
 */
import { DestroyRef, ElementRef, Signal, afterNextRender, inject, signal } from '@angular/core';
import type * as HighchartsNS from 'highcharts';
import { wcChartPalette } from './chart-theme';

export type WcHighcharts = typeof HighchartsNS;

let loading: Promise<WcHighcharts> | null = null;

/** Load Highcharts and its modules once; set the global options (Lato, no credits, no exporting). */
export function wcLoadHighcharts(): Promise<WcHighcharts> {
  loading ??= (async () => {
    const H = (await import('highcharts/esm/highcharts.js')).default as unknown as WcHighcharts;
    await import('highcharts/esm/highcharts-more.js');
    await import('highcharts/esm/modules/dumbbell.js');
    await import('highcharts/esm/modules/bullet.js');
    await import('highcharts/esm/modules/accessibility.js');
    const p = wcChartPalette();
    H.setOptions({
      lang: { thousandsSep: ',', numericSymbols: undefined },
      chart: { style: { fontFamily: p.font }, backgroundColor: 'transparent' },
      credits: { enabled: false },
      exporting: { enabled: false },
      accessibility: { enabled: true },
    });
    return H;
  })();
  return loading;
}

/**
 * Chart gallery (26 Nov 2026): the series modules a kind needs, each its own lazy chunk, loaded on first use only. The
 * base (`wcLoadHighcharts`) already carries highcharts-more (bubble, boxplot, polar / radar, arearange, waterfall),
 * dumbbell, bullet and accessibility.
 */
const KIND_MODULES: Readonly<Record<string, () => Promise<unknown>>> = {
  treemap: () => import('highcharts/esm/modules/treemap.js'),
  sunburst: () => import('highcharts/esm/modules/treemap.js').then(() => import('highcharts/esm/modules/sunburst.js')),
  sankey: () => import('highcharts/esm/modules/sankey.js'),
  heatmap: () => import('highcharts/esm/modules/heatmap.js'),
  'calendar-heatmap': () => import('highcharts/esm/modules/heatmap.js'),
  cohort: () => import('highcharts/esm/modules/heatmap.js'),
  funnel: () => import('highcharts/esm/modules/funnel.js'),
  gauge: () => import('highcharts/esm/modules/solid-gauge.js'),
  pareto: () => import('highcharts/esm/modules/pareto.js'),
};
const kindLoads = new Map<string, Promise<WcHighcharts>>();

/** Highcharts with the modules `kind` needs registered (the base alone for the kinds it already covers). */
export function wcLoadHighchartsFor(kind: string): Promise<WcHighcharts> {
  const mod = KIND_MODULES[kind];
  if (!mod) return wcLoadHighcharts();
  let p = kindLoads.get(kind);
  if (!p) {
    p = wcLoadHighcharts().then(async (H) => {
      await mod();
      return H;
    });
    kindLoads.set(kind, p);
  }
  return p;
}

/** True when the user asked the system for reduced motion: charts then draw without animation. */
export function wcReducedMotion(): boolean {
  return typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Highcharts for a small chart component (dot strip, sparkline, dumbbell cell): null until the host has a width, then
 * the loaded library. A host with no layout (jsdom in the specs, a collapsed panel) never loads or draws it. Call in
 * the component's injection context.
 */
export function wcHighchartsWhenSized(): Signal<WcHighcharts | null> {
  const host = inject<ElementRef<HTMLElement>>(ElementRef);
  const hc = signal<WcHighcharts | null>(null);
  let ro: ResizeObserver | null = null;
  const load = (): boolean => {
    if (host.nativeElement.getBoundingClientRect().width <= 0) return false;
    ro?.disconnect();
    void wcLoadHighcharts().then((H) => hc.set(H));
    return true;
  };
  afterNextRender(() => {
    if (load() || typeof ResizeObserver === 'undefined') return;
    ro = new ResizeObserver(() => load());
    ro.observe(host.nativeElement);
  });
  inject(DestroyRef).onDestroy(() => ro?.disconnect());
  return hc.asReadonly();
}
