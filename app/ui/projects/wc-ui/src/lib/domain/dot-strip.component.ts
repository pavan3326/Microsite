import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { Options, Point, SeriesOptionsType, XAxisPlotLinesOptions } from 'highcharts';
import { HighchartsChartModule } from 'highcharts-angular';
import { wcBaseOptions, wcEscapeHtml } from './chart-options';
import { wcChartPalette } from './chart-theme';
import { wcHighchartsWhenSized, wcReducedMotion } from './highcharts-setup';

/** One dot of a `wc-dot-strip`: an account at its place on the axis, stacked where dots would overlap. */
export interface WcStripDot {
  readonly id: string;
  /** Place on the axis, in percent of its width (0–100). */
  readonly left: number;
  /** Stack level: 0 on the axis, 1 above it, … */
  readonly level: number;
  /** Outside the band: drawn hollow (shape as well as colour). */
  readonly outside: boolean;
  /** The tooltip and the screen-reader text of the point: "Manish Kapoor: 10.54%". */
  readonly label: string;
  /** Printed above the dot (a named outlier). */
  readonly tag?: string;
}

/**
 * B9.33b Dot strip (D-012; PMS N13 drift panel, PMS-DSK-55 client returns): a distribution — one dot per account on a
 * value axis, the band shaded behind it, the model (or the strategy's return) as a labelled line and an optional second
 * mark (the book weight) as a diamond on a dashed line. Dots outside the band are hollow; named outliers carry a label.
 *
 * Drawn by Highcharts (a `scatter` series for the dots inside and one for the dots outside, an x-axis `plotBand` for
 * the band and `plotLines` for the two marks) from the shared options (`wcBaseOptions`): Symphony tokens, Lato, the
 * accessibility module with keyboard navigation along the points (each announced by its label) and a tooltip per
 * account. The axis is in percent of its width with the host's tick labels, so the host decides the scale and the
 * binning (0.25 pp bins on the drift strip). The legend is HTML above the plot, as on `wc-chart-card`. The figures are
 * in the host's table (its Chart | Table toggle): the strip is one image with a summary.
 *
 * Highcharts loads only once the host has a width, so a jsdom spec never draws it; specs read `options()`.
 */
@Component({
  selector: 'wc-dot-strip',
  imports: [HighchartsChartModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wc-dot-strip', role: 'figure', '[attr.aria-label]': 'summary()', '[class.wc-dot-strip--compact]': 'plotHeight() !== null' },
  template: `
    <div class="wc-ds__legend" aria-hidden="true">
      <span><i class="wc-ds__dot"></i>{{ withinLabel() }}</span>
      <span><i class="wc-ds__dot wc-ds__dot--out"></i>{{ outsideLabel() }}</span>
      @if (bandLegend() && band()) {<span><i class="wc-ds__band"></i>{{ bandLegend() }}</span>}
      @if (lineLegend()) {<span><i class="wc-ds__line"></i>{{ lineLegend() }}</span>}
      @if (markerLegend()) {<span><i class="wc-ds__marker"></i>{{ markerLegend() }}</span>}
    </div>
    <div class="wc-ds__plot" [style.height.px]="height()">
      @if (hc(); as H) {
        <highcharts-chart class="wc-ds__chart" [Highcharts]="H" [options]="options()" [oneToOne]="true" />
      }
    </div>
  `,
  styles: `
    :host { display: block; min-width: 0; padding: 0 var(--wc-space-4); }
    :host(.wc-dot-strip--compact) { padding: 0 var(--wc-space-2); }
    :host(.wc-dot-strip--compact) .wc-ds__legend { font: var(--wc-type-body-xs); margin-bottom: var(--wc-space-1); gap: 2px var(--wc-space-3); }
    .wc-ds__legend { display: flex; flex-wrap: wrap; gap: var(--wc-space-1) var(--wc-space-3); font: var(--wc-type-body-s); color: var(--color-slate-800); margin-bottom: var(--wc-space-3); }
    .wc-ds__legend span { display: inline-flex; align-items: center; gap: var(--wc-space-1); }
    .wc-ds__dot { width: 9px; height: 9px; flex: none; border-radius: 50%; box-sizing: border-box; background: var(--wc-graph-color-1, var(--graph-color-1)); border: 2px solid var(--wc-graph-color-1, var(--graph-color-1)); }
    .wc-ds__dot--out { background: var(--color-container); }
    .wc-ds__band { display: inline-block; width: 14px; height: 10px; background: var(--color-slate-100); border: 1px solid var(--color-slate-300); }
    .wc-ds__line { display: inline-block; width: 0; height: 12px; border-inline-start: 2px solid var(--color-slate-950); }
    .wc-ds__marker { display: inline-block; width: 8px; height: 8px; background: var(--color-slate-950); transform: rotate(45deg); }
    .wc-ds__plot { position: relative; }
    .wc-ds__chart { display: block; width: 100%; height: 100%; }
  `,
})
export class WcDotStrip {
  readonly dots = input.required<readonly WcStripDot[]>();
  /** The line: the model weight, or the strategy's return (percent of the axis width). */
  readonly strategy = input<number | null>(null);
  readonly band = input<readonly [number, number] | null>(null);
  readonly ticks = input<readonly { left: number; label: string }[]>([]);
  readonly strategyLabel = input('');
  /** The band named inside the plot; leave empty and give `bandLegend` where the two marks' labels need the room. */
  readonly bandLabel = input('');
  readonly withinLabel = input('');
  readonly outsideLabel = input('');
  /** The one-sentence summary: the figure's accessible name and the chart's description. */
  readonly summary = input('');
  /** A second mark on the axis (the book weight), with its label and the legend entries for both marks. */
  readonly marker = input<number | null>(null);
  readonly markerLabel = input('');
  readonly markerLegend = input('');
  readonly lineLegend = input('');
  readonly bandLegend = input('');
  /** Room above the dots for the marks' labels, in px. */
  readonly headroom = input(24);
  /** A fixed plot height (the drift panel's compact strip, 132 px); the dots shrink to fit the tallest stack. */
  readonly plotHeight = input<number | null>(null);

  /** Height kept for the axis labels under the plot, in px. */
  static readonly AXIS = 24;
  protected readonly hc = wcHighchartsWhenSized();
  private readonly levels = computed(() => Math.max(0, ...this.dots().map((d) => d.level)));
  /** Vertical distance between two stacked dots, in px, and the dot's diameter. */
  protected readonly pitch = computed(() => {
    const h = this.plotHeight();
    return h === null ? 11 : Math.max(4, Math.min(11, (h - this.headroom() - 14) / Math.max(1, this.levels())));
  });
  protected readonly size = computed(() => Math.max(4, Math.min(9, Math.floor(this.pitch()) - 1)));
  /** The whole chart: the plot and its axis labels. */
  protected readonly height = computed(() => (this.plotHeight() ?? Math.max(96, 40 + this.levels() * 11 + this.headroom())) + WcDotStrip.AXIS);
  /** Labels sit on the side with room: past 60% of the width they turn; with both marks, each turns away from the other. */
  private readonly lineFlip = computed(() => (this.marker() === null ? (this.strategy() ?? 0) > 60 : this.marker()! >= (this.strategy() ?? 0)));
  private readonly markerFlip = computed(() => (this.strategy() === null ? (this.marker() ?? 0) > 60 : (this.marker() ?? 0) < this.strategy()!));

  /** The Highcharts options (read by the specs; jsdom never draws). */
  readonly options = computed<Options>(() => {
    const p = wcChartPalette();
    const colour = p.series[0];
    const size = this.size();
    const pitch = this.pitch();
    const plot = this.height() - WcDotStrip.AXIS;
    // One level is `pitch` px and level 0 sits 6 px above the axis, as the strip has always been drawn.
    const yMin = -(6 + size / 2) / pitch;
    const yMax = yMin + plot / pitch;
    const ticks = this.ticks();
    const tickText = new Map(ticks.map((t) => [t.left, t.label]));
    const labelStyle = { color: p.ink, fontFamily: p.font, fontSize: '11px', fontWeight: '700' };
    const base = wcBaseOptions({ palette: p, height: this.height(), reducedMotion: wcReducedMotion(), description: this.summary() });
    const band = this.band();
    const line = this.strategy();
    const marker = this.marker();
    const lines: XAxisPlotLinesOptions[] = [];
    const mark = (value: number, text: string, flip: boolean, y: number, width: number, dashStyle: 'Solid' | 'ShortDash'): XAxisPlotLinesOptions => ({
      value,
      color: p.ink,
      width,
      dashStyle,
      zIndex: 3,
      label: { text: wcEscapeHtml(text), rotation: 0, y, x: flip ? -5 : 5, align: flip ? 'right' : 'left', textAlign: flip ? 'right' : 'left', style: labelStyle },
    });
    if (line !== null) lines.push(mark(line, this.strategyLabel(), this.lineFlip(), 11, 2, 'Solid'));
    if (marker !== null) lines.push(mark(marker, this.markerLabel(), this.markerFlip(), 11, 1, 'ShortDash'));
    const point = (d: WcStripDot) => ({ x: d.left, y: d.level, id: d.id, name: d.label, dataLabels: d.tag ? { enabled: true, format: wcEscapeHtml(d.tag) } : undefined });
    const dots = this.dots();
    const common = { type: 'scatter' as const, color: colour, stickyTracking: false, dataLabels: { enabled: false, y: -2, padding: 1, allowOverlap: true, crop: false, overflow: 'allow' as const, style: { ...labelStyle, textOutline: 'none' } } };
    const series: SeriesOptionsType[] = [
      { ...common, name: this.withinLabel(), data: dots.filter((d) => !d.outside).map(point), marker: { symbol: 'circle', radius: size / 2, fillColor: colour, lineColor: colour, lineWidth: 0 } },
      { ...common, name: this.outsideLabel(), data: dots.filter((d) => d.outside).map(point), marker: { symbol: 'circle', radius: size / 2 - 1, fillColor: p.surface, lineColor: colour, lineWidth: this.plotHeight() === null ? 2 : 1.5 } },
    ];
    // The second mark: a diamond at the head of its dashed line (shape as well as position tells it from the model).
    if (marker !== null) series.push({ type: 'scatter', name: this.markerLegend() || this.markerLabel(), data: [{ x: marker, y: yMax - 22 / pitch, name: this.markerLabel() }], color: p.ink, marker: { symbol: 'diamond', radius: 5, fillColor: p.ink, lineWidth: 0 }, enableMouseTracking: false, accessibility: { enabled: false }, dataLabels: { enabled: false } });
    return {
      ...base,
      chart: { ...base.chart, type: 'scatter', margin: [0, 6, WcDotStrip.AXIS, 6], spacing: [0, 0, 0, 0] },
      accessibility: { ...base.accessibility, point: { descriptionFormatter: (pt: Point) => pt.name } },
      tooltip: { ...base.tooltip, shared: false, formatter(this: Point) { return `<b>${wcEscapeHtml(this.name ?? '')}</b>`; } },
      xAxis: {
        ...base.xAxis,
        min: 0,
        max: 100,
        startOnTick: false,
        endOnTick: false,
        crosshair: false,
        tickPositions: ticks.map((t) => t.left),
        labels: { style: { color: p.text, fontFamily: p.font, fontSize: '11px' }, y: 16, formatter() { return wcEscapeHtml(tickText.get(Number(this.value)) ?? ''); } },
        plotBands: band ? [{ from: band[0], to: band[1], color: p.band, zIndex: 0, label: this.bandLabel() ? { text: wcEscapeHtml(this.bandLabel()), align: 'left', x: 4, y: 11, style: { color: p.text, fontFamily: p.font, fontSize: '11px' } } : undefined }] : [],
        plotLines: lines,
      },
      yAxis: { visible: false, min: yMin, max: yMax, startOnTick: false, endOnTick: false },
      plotOptions: { series: { ...base.plotOptions?.series, states: { inactive: { opacity: 1 } } } },
      series,
    } as Options;
  });
}
