import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { Options, SeriesOptionsType } from 'highcharts';
import { HighchartsChartModule } from 'highcharts-angular';
import { wcBaseOptions } from './chart-options';
import { wcChartPalette } from './chart-theme';
import { wcHighchartsWhenSized, wcReducedMotion } from './highcharts-setup';

/**
 * B9.33c Sparkline (D-012): "a sparkline where the answer is a shape" — a small Highcharts `line` with no axes, legend
 * or tooltip, in the first chart colour, an optional dotted zero line and an optional benchmark (grey, dashed, as on
 * `wc-chart-card`). Gaps (null) break the line. From the shared options (`wcBaseOptions`), so the tokens and the
 * reduced-motion rule are the library's.
 *
 * It is never the only carrier of a figure: the card's headline and line say it, and the card's view has the chart
 * with its table. With `label` it is an image with that accessible name; without, it is hidden from assistive
 * technology. It is not a tab stop (the accessibility module's keyboard navigation stays off at this size).
 *
 * Highcharts loads only once the host has a width, so a jsdom spec never draws it; specs read `options()`.
 */
@Component({
  selector: 'wc-sparkline',
  imports: [HighchartsChartModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wc-sparkline', '[style.height.px]': 'height()', '[attr.role]': 'label() ? "img" : null', '[attr.aria-label]': 'label() || null', '[attr.aria-hidden]': 'label() ? null : "true"' },
  template: `
    @if (hc(); as H) {
      <highcharts-chart class="wc-sp__chart" aria-hidden="true" [Highcharts]="H" [options]="options()" [oneToOne]="true" />
    }
  `,
  styles: `
    :host { display: block; width: 100%; max-width: 240px; }
    .wc-sp__chart { display: block; width: 100%; height: 100%; }
  `,
})
export class WcSparkline {
  readonly values = input.required<readonly (number | null)[]>();
  /** A second line to read the first against (the benchmark): grey and dashed. */
  readonly benchmark = input<readonly (number | null)[] | null>(null);
  /** Draw the zero baseline (and keep zero in range). */
  readonly zero = input(false);
  readonly height = input(36);
  /** The accessible name; empty when the surrounding text already says what the shape shows. */
  readonly label = input('');

  protected readonly hc = wcHighchartsWhenSized();

  /** The Highcharts options (read by the specs; jsdom never draws). */
  readonly options = computed<Options>(() => {
    const p = wcChartPalette();
    const clean = (v: readonly (number | null)[]) => v.map((x) => (x === null || !Number.isFinite(x) ? null : x));
    const values = clean(this.values());
    const bench = this.benchmark() ? clean(this.benchmark()!) : null;
    const all = [...values, ...(bench ?? [])].filter((x): x is number => x !== null);
    const lo = Math.min(...all, this.zero() ? 0 : Infinity);
    const hi0 = Math.max(...all, this.zero() ? 0 : -Infinity);
    const hi = hi0 === lo ? lo + 1 : hi0;
    const base = wcBaseOptions({ palette: p, height: this.height(), reducedMotion: wcReducedMotion(), decorative: true });
    const line = { type: 'line' as const, lineWidth: 2, marker: { enabled: false }, enableMouseTracking: false, connectNulls: false, states: { hover: { enabled: false } } };
    const series: SeriesOptionsType[] = [
      ...(bench ? [{ ...line, name: 'benchmark', data: bench, color: p.benchmark, dashStyle: 'Dash' as const, lineWidth: 1.5, zIndex: 1 }] : []),
      { ...line, name: 'value', data: values, color: p.series[0], zIndex: 2 },
    ];
    return {
      ...base,
      chart: { ...base.chart, type: 'line', margin: [2, 1, 2, 1], spacing: [0, 0, 0, 0] },
      tooltip: { enabled: false },
      xAxis: { visible: false, minPadding: 0, maxPadding: 0 },
      yAxis: {
        min: lo,
        max: hi,
        startOnTick: false,
        endOnTick: false,
        gridLineWidth: 0,
        labels: { enabled: false },
        title: { text: undefined },
        plotLines: this.zero() && all.length ? [{ value: 0, color: p.axis, width: 1, dashStyle: 'Dot', zIndex: 0 }] : [],
      },
      series,
    } as Options;
  });
}
