import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { Options } from 'highcharts';
import { HighchartsChartModule } from 'highcharts-angular';
import { wcBaseOptions } from './chart-options';
import { wcChartPalette } from './chart-theme';
import { wcHighchartsWhenSized, wcReducedMotion } from './highcharts-setup';

/**
 * B9.33d Dumbbell cell (D-012; PMS My team book, D-011 option A): the return-against-benchmark dumbbell inside a table
 * row — one Highcharts `dumbbell` point on an axis every row shares (`min`, `max`), so the rows read against each
 * other. The hollow ring is the benchmark, the solid dot the strategy, the line between them the gap: the same marks
 * and colours as `wc-chart-card` kind `dumbbell`. From the shared options (`wcBaseOptions`).
 *
 * Decorative (aria-hidden): the row carries both figures and the active return as text — that is its table.
 * Highcharts loads only once the host has a width, so a jsdom spec never draws it; specs read `options()`.
 */
@Component({
  selector: 'wc-dumbbell-cell',
  imports: [HighchartsChartModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wc-dumbbell-cell', 'aria-hidden': 'true', '[style.height.px]': 'height()' },
  template: `
    @if (hc(); as H) {
      @if (drawn()) {
        <highcharts-chart class="wc-dc__chart" [Highcharts]="H" [options]="options()" [oneToOne]="true" />
      }
    }
  `,
  styles: `
    :host { display: block; min-width: 80px; }
    .wc-dc__chart { display: block; width: 100%; height: 100%; }
  `,
})
export class WcDumbbellCell {
  /** The solid dot (the strategy) and the hollow ring (the benchmark), in the axis unit (percent: 14.2). */
  readonly value = input<number | null>(null);
  readonly benchmark = input<number | null>(null);
  /** The axis every row shares. */
  readonly min = input.required<number>();
  readonly max = input.required<number>();
  readonly height = input(16);

  protected readonly hc = wcHighchartsWhenSized();
  protected readonly drawn = computed(() => this.value() !== null && this.benchmark() !== null);

  /** The Highcharts options (read by the specs; jsdom never draws). */
  readonly options = computed<Options>(() => {
    const p = wcChartPalette();
    const min = this.min();
    const max = Math.max(this.max(), min + 1e-9);
    const base = wcBaseOptions({ palette: p, height: this.height(), reducedMotion: wcReducedMotion(), decorative: true });
    return {
      ...base,
      chart: { ...base.chart, type: 'dumbbell', inverted: true, margin: [0, 7, 0, 7], spacing: [0, 0, 0, 0] },
      tooltip: { enabled: false },
      // The row's baseline: one faint line across the cell.
      xAxis: { visible: true, categories: [''], lineWidth: 0, tickLength: 0, labels: { enabled: false }, gridLineWidth: 1, gridLineColor: p.grid, tickmarkPlacement: 'on' },
      yAxis: { min, max, startOnTick: false, endOnTick: false, gridLineWidth: 0, labels: { enabled: false }, title: { text: undefined } },
      plotOptions: { series: { ...base.plotOptions?.series, enableMouseTracking: false } },
      series: [
        {
          type: 'dumbbell',
          data: this.drawn() ? [{ low: this.benchmark()!, high: this.value()! }] : [],
          connectorColor: p.benchmark,
          connectorWidth: 1.5,
          lowColor: p.benchmark,
          color: p.series[0],
          marker: { symbol: 'circle', radius: 5, fillColor: p.series[0], lineColor: p.series[0], lineWidth: 0 },
          lowMarker: { symbol: 'circle', radius: 4, fillColor: p.surface, lineColor: p.benchmark, lineWidth: 1.5 },
        },
      ],
    } as Options;
  });
}

/** A padded axis over every figure a table shows (percent), shared by its dumbbell cells. */
export function wcDumbbellDomain(values: readonly (number | null)[]): { min: number; max: number } {
  const v = values.filter((x): x is number => x !== null);
  if (!v.length) return { min: 0, max: 1 };
  const lo = Math.min(...v);
  const hi = Math.max(...v);
  const pad = Math.max(1, (hi - lo) * 0.1);
  return { min: Math.floor(lo - pad), max: Math.ceil(hi + pad) };
}
