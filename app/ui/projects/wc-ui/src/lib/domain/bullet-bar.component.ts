import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, computed, inject, input, signal } from '@angular/core';
import type { Options } from 'highcharts';
import { HighchartsChartModule } from 'highcharts-angular';
import { wcBaseOptions } from './chart-options';
import { wcChartPalette, wcCssVar } from './chart-theme';
import { WcHighcharts, wcLoadHighcharts } from './highcharts-setup';

/**
 * B9.33a Bullet bar: one row of a bullet graph drawn with the Highcharts `bullet` series, as the RM Office's
 * `chartprovider/bulletchart` draws one small inverted chart per row. The bar in its colour from the axis zero, a 2 px
 * Slate 950 target tick, the Slate 100 tolerance band on the Slate 50 track. With a negative `min` it diverges from
 * zero (the drift bar, CR-STR-11: overweight right, underweight left of the model mark).
 *
 * Decorative (aria-hidden): the row or the table cell beside it carries the figures. Highcharts loads only once the
 * host has a width, so a jsdom spec or a collapsed panel never draws it.
 */
@Component({
  selector: 'wc-bullet-bar',
  imports: [HighchartsChartModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wc-bullet-bar', 'aria-hidden': 'true', '[style.height.px]': 'height()' },
  template: `
    @if (hc(); as H) {
      <highcharts-chart class="wc-bb__chart" [Highcharts]="H" [options]="options()" [oneToOne]="true" />
    }
  `,
  styles: `
    :host { display: block; position: relative; min-width: 48px; }
    .wc-bb__chart { display: block; width: 100%; height: 100%; }
  `,
})
export class WcBulletBar {
  /** The measured value (weight, funded amount, drift). */
  readonly value = input.required<number>();
  /** Axis range: 0 to the next step above the largest value by default; a negative `min` diverges from zero. */
  readonly min = input<number>(0);
  readonly max = input.required<number>();
  /** The target tick (the model weight, the goal); for a drift bar, 0 (the model mark). */
  readonly target = input<number | null>(null);
  readonly bandMin = input<number | null>(null);
  readonly bandMax = input<number | null>(null);
  /** The bar's colour as a CSS custom property name; default series 1. */
  readonly colour = input<string>('--graph-color-1');
  /** A 1 px border token for the fill-only palette slots (7-10). */
  readonly border = input<string>('');
  readonly height = input<number>(24);
  /** Bar thickness in px (default half the height). */
  readonly thickness = input<number | null>(null);
  /** Draw the Slate 50 track behind the bar (off for a compact table-cell bar). */
  readonly track = input<boolean>(true);

  protected readonly hc = signal<WcHighcharts | null>(null);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** The Highcharts options (read by the specs; jsdom never draws). */
  readonly options = computed<Options>(() => {
    const p = wcChartPalette();
    const min = this.min();
    const max = Math.max(this.max(), min + 1e-9);
    const h = this.height();
    const thick = this.thickness() ?? Math.round(h / 2);
    const bands: { from: number; to: number; color: string }[] = [];
    if (this.track()) bands.push({ from: min, to: max, color: p.track });
    const bMin = this.bandMin();
    const bMax = this.bandMax();
    if (bMin !== null && bMax !== null) bands.push({ from: bMin, to: bMax, color: p.band });
    const border = this.border() ? wcCssVar(this.border()) : '';
    const target = this.target();
    // 30-Nov-2026 (chart showcase, SHOW-7): no animation, first draw or redraw. The bar grew from zero on every reflow
    // (a column settling, a full-page capture), so a reader caught slivers beside "20 · target 57" on a 0–60 axis and
    // no target tick yet. Like the chart card (fix wave 2), a bullet now draws its final length at once.
    const base = wcBaseOptions({ palette: p, height: h, reducedMotion: true, decorative: true });
    return {
      ...base,
      chart: { ...base.chart, type: 'bullet', inverted: true, animation: false, margin: [0, 0, 0, 0], spacing: [0, 0, 0, 0] },
      tooltip: { enabled: false },
      xAxis: { visible: false, categories: [''] },
      yAxis: {
        min,
        max,
        startOnTick: false,
        endOnTick: false,
        gridLineWidth: 0,
        labels: { enabled: false },
        title: { text: undefined },
        plotBands: bands,
      },
      plotOptions: { series: { ...base.plotOptions?.series, animation: false, enableMouseTracking: false } },
      series: [
        {
          type: 'bullet',
          data: [{ y: this.value(), ...(target !== null ? { target } : {}) }],
          color: wcCssVar(this.colour()) || p.series[0],
          borderColor: border || undefined,
          borderWidth: border ? 1 : 0,
          borderRadius: 2,
          pointWidth: thick,
          threshold: 0,
          targetOptions: { width: Math.round((h / thick) * 100) + '%', height: 2, color: p.ink, borderWidth: 0 },
        },
      ],
    } as Options;
  });

  constructor() {
    let ro: ResizeObserver | null = null;
    const load = (): boolean => {
      if (this.host.nativeElement.getBoundingClientRect().width <= 0) return false;
      ro?.disconnect();
      void wcLoadHighcharts().then((H) => this.hc.set(H));
      return true;
    };
    afterNextRender(() => {
      if (load() || typeof ResizeObserver === 'undefined') return;
      ro = new ResizeObserver(() => load());
      ro.observe(this.host.nativeElement);
    });
    inject(DestroyRef).onDestroy(() => ro?.disconnect());
  }
}
