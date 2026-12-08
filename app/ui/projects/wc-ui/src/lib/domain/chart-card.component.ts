import { WcLabelPipe } from '../core/text';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, computed, effect, inject, input, model, output, signal } from '@angular/core';
import { MatMenu, MatMenuItem, MatMenuTrigger } from '@angular/material/menu';
import { Router, RouterLink } from '@angular/router';
import { LucideEllipsis, LucideTriangleAlert } from '@lucide/angular';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import type { AxisLabelsFormatterContextObject, Chart, Options, Point, SeriesOptionsType } from 'highcharts';
import { HighchartsChartModule } from 'highcharts-angular';
import { WcButtonGroup } from '../actions/button-group.component';
import { WcIconButton } from '../actions/icon-button.component';
import { WcBreakpoints } from '../core/breakpoints';
import { WcIcon } from '../core/icon.component';
import { WcTone } from '../core/types';
import type { WcSegment } from '../actions/button-group.component';
import { WcStatusChip } from '../data/status-chip.component';
import { WcAsAt } from '../data/as-at.component';
import { WcSkeleton } from '../feedback/skeleton.component';
import { WcState } from '../feedback/state.component';
import { formatDate, formatPercent, wcIsNewFromNearZero } from '../format/format';
import { WcBulletBar } from './bullet-bar.component';
import { WcChartValueFormat, wcAxisTick, wcBaseOptions, wcCharsFor, wcChartValue, wcEscapeHtml, wcIsMoney, wcLabelStep, wcDropSharedLead, wcMonthRun, wcMonthTick, wcRtlOptions, wcTooltipHtml, wcWrapLabel } from './chart-options';
import { WcChartPalette, wcChartPalette } from './chart-theme';
import { WcHighcharts, wcLoadHighchartsFor } from './highcharts-setup';
import { WcAxisLabels, WcDayValue, WcDistribution, WcFlowLink, WcChartMenuItem, WcPointRef, WcTableModel, WcTreeNode, WcXYPoint, wcLatestAt, wcNiceStep } from './chart-data';
import { WcKindContext, wcKindHasData, wcKindOmitted, wcKindOptions, wcKindTable, wcTopNodes } from './chart-kinds';
import { WcSparkline } from './sparkline.component';

export interface WcSeries {
  name: string;
  data: (number | null)[];
  /** The grouped "Other" series takes Brown (colour 11). */
  other?: boolean;
  /**
   * Role on a `fan` chart (04 §9.4 B, CR-F6-01): `low` and `high` bound the percentile band (Blue Olympus
   * at 20%), `median` is the solid 2 px line, `line` a further labelled line (e.g. a deterministic path)
   * and `reference` a dashed goal or need line. Ignored on the other kinds.
   */
  role?: 'low' | 'high' | 'median' | 'line' | 'reference';
  /** A reference line (target, need, goal): dashed Slate 950, no markers (`line`, `area` and `fan`). */
  reference?: boolean;
  /** The benchmark (g4 dataviz, D-012): grey and dashed, no markers, so the strategy stays the point (`line`, `area`). */
  benchmark?: boolean;
  /** `waterfall`: indices of the points drawn as running totals (the closing AUM); their `data` value may be null. */
  totals?: number[];
  /** `combo`: the line's own value format; a second, titled axis is drawn only when it differs from the card's. */
  format?: WcChartValueFormat;
  /**
   * 4-Dec-2026: the series' place in the full set (colour, dash and marker), when the host leaves some series out (a
   * trend grid's tick boxes). Colour follows the series, never its rank: hiding one never repaints the others.
   */
  slot?: number;
}

/** One row of a `bullet` chart (04 §9.4 A allocation against target; §9.4 F goal progress). */
export interface WcBulletRow {
  /** Row label (already resolved text). */
  label: string;
  /** The measured value: current weight, or funded amount. */
  value: number;
  /** The target: a 2 px Slate 950 tick. */
  target?: number | null;
  /** The tolerance band (Slate 100), from target − tolerance to target + tolerance. */
  bandMin?: number | null;
  bandMax?: number | null;
  /** The bar's fixed colour as a CSS custom property name (asset-class colours, 04 §9.2); default series 1. */
  colour?: string;
  /** A 1 px border token for the fill-only palette slots (7–10). */
  border?: string;
  /** Shown under the label with the Warning icon, e.g. "Outside tolerance +4.1 pp". */
  warning?: string;
  /** Text at the end of the bar; default "current · target". */
  endLabel?: string;
  /** Table-view cells by column id (`bulletColumns`). */
  cells?: Record<string, WcBulletCell>;
  /**
   * Router link for the row (PMS 7 Oct 2026, CR-STR-04: drift row → its drawer). The label becomes a link, the
   * table view's row header too, and Enter on the keyboard-focused row follows it.
   */
  link?: string | null;
}

/** A table cell of a bullet chart: text, or a status chip. */
export type WcBulletCell = string | { label: string; tone: WcTone };

export interface WcBulletColumn {
  id: string;
  /** Text or a text key. */
  header: string;
  numeric?: boolean;
}

/**
 * `bar` and `column` are vertical columns, `stacked-bar` and `stacked-column` stacked columns, `bar-horizontal`
 * horizontal bars (Highcharts names in brackets): line, area, stacked-area, donut (pie), bullet, fan (arearange),
 * dumbbell, waterfall.
 */
export type WcChartKind =
  | 'line'
  | 'area'
  | 'stacked-area'
  | 'bar'
  | 'column'
  | 'bar-horizontal'
  | 'stacked-bar'
  | 'stacked-column'
  | 'donut'
  | 'bullet'
  | 'fan'
  | 'dumbbell'
  | 'waterfall'
  // Chart gallery (26 Nov 2026): the kinds below take the data inputs named on each (chart-data.ts, chart-kinds.ts).
  | 'pie'
  | 'treemap'
  | 'sunburst'
  | 'sankey'
  | 'heatmap'
  | 'calendar-heatmap'
  | 'funnel'
  | 'gauge'
  | 'scatter'
  | 'bubble'
  | 'radar'
  | 'histogram'
  | 'boxplot'
  | 'cohort'
  | 'combo'
  | 'pareto'
  | 'small-multiples'
  | 'sparkline-table';

/** The kinds drawn by chart-kinds.ts (the rest by the card itself). */
const GALLERY_KINDS = new Set<WcChartKind>(['pie', 'treemap', 'sunburst', 'sankey', 'heatmap', 'calendar-heatmap', 'funnel', 'gauge', 'scatter', 'bubble', 'radar', 'histogram', 'boxplot', 'cohort', 'combo', 'pareto']);
/** Kinds laid out in HTML (several small charts, or a table with inline trends). */
const HTML_KINDS = new Set<WcChartKind>(['small-multiples', 'sparkline-table']);

const DASHES = ['Solid', 'ShortDash', 'ShortDot', 'DashDot', 'Dot', 'LongDash'] as const;
const SYMBOLS = ['circle', 'square', 'triangle', 'diamond', 'triangle-down', 'circle'] as const;

interface LegendItem {
  name: string;
  colour: string;
  shape: string;
  dash?: number;
  /** 30-Nov-2026 UX fix 13: a part-of-whole item's value and share ("AED 720M · 49.7%"). */
  value?: string;
}

/**
 * B9.33 Chart card: a chart with its title-summary ("Assets under advice up 4.2% since January"),
 * subtitle (metric, unit, period), as-at, a Chart | Table toggle and an HTML legend (markers match
 * the mark shape; below the plot on phones). Highcharts 12.2 through highcharts-angular (D-012, the eMACH RM
 * Office's stack), loaded lazily once the card has a width; the shared options (`wcBaseOptions`) give Symphony
 * tokens, Lato, ₹ lakh / crore axes, credits and exporting off, the accessibility module with keyboard navigation
 * (Tab to the chart, arrows along the points, each announced) and no animation under reduced motion. Every series
 * has a second channel (dash / marker for lines); at most 6 named series + "Other".
 *
 * `fan` (04 §9.4 B, CR-F6-01): the `low`–`high` percentile band in Blue Olympus at 20%, the solid median, further
 * labelled lines and dashed `reference` lines; an optional money-basis toggle. `benchmark` series draw grey and
 * dashed. `dumbbell`: series 0 is the hollow ring (the benchmark, the start), series 1 the solid dot. `waterfall`
 * (the AUM bridge): one series of changes, `totals` marking the running-total bars. `bullet` (04 §9.4 A and F):
 * one row per category — label, warning and link in HTML, the bar, target tick and tolerance band a `wc-bullet-bar`
 * (one small Highcharts bullet per row, as the RM Office) — and below 480 px it opens on the table (CH-13).
 */
@Component({
  selector: 'wc-chart-card',
  imports: [WcButtonGroup, WcAsAt, WcSkeleton, WcState, WcIconButton, WcIcon, WcStatusChip, WcBulletBar, WcSparkline, MatMenu, MatMenuItem, MatMenuTrigger, RouterLink, TranslocoPipe, WcLabelPipe, HighchartsChartModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wc-chart-card' },
  templateUrl: './chart-card.component.html',
  styleUrl: './chart-card.component.scss',
})
export class WcChartCard {
  readonly title = input.required<string>();
  readonly subtitle = input<string>('');
  readonly asAt = input<Date | string | null>(null);
  readonly kind = input.required<WcChartKind>();
  readonly series = input.required<WcSeries[]>();
  readonly categories = input<string[]>([]);
  /**
   * 4-Dec-2026: columns the table view shows after the series but the chart never plots (a rank, a % of total, a
   * running total), as display text, one cell per category. The Chart | Table toggle used to drop them.
   */
  readonly tableExtras = input<readonly { readonly name: string; readonly cells: readonly string[] }[]>([]);
  /**
   * 01-Dec-2026 (release gate, chart polish): the name of what the categories are ("Branch name", "Month"), the table
   * view's first header. Without it the header said "Period" over branch names.
   */
  readonly categoryLabel = input<string>('');
  readonly valueFormat = input<WcChartValueFormat>('number');
  readonly view = model<'chart' | 'table'>('chart');
  readonly state = input<'loading' | 'ready' | 'empty' | 'error'>('ready');
  /** Empty-state heading; defaults to the library's "No data in this period". */
  readonly emptyText = input<string>('');
  readonly footnote = input<string>('');
  readonly height = input<number>(260);
  /** `bullet`: the rows, the table-view columns and an optional total row (CR-F8-02, CR-F6-06). */
  readonly bullets = input<WcBulletRow[]>([]);
  readonly bulletColumns = input<WcBulletColumn[]>([]);
  readonly bulletTotal = input<Record<string, WcBulletCell> | null>(null);
  /** `bullet` axis maximum; default the next 10 above the largest value or band edge (percent), else a 1–2–5 step. */
  readonly bulletMax = input<number | null>(null);
  /**
   * Value-axis minimum for `line`, `area`, the bar and column kinds (CR-PERF-06). Null (default): from 0 (negative
   * values still show). `'auto'`: fitted to the data (a growth-of-100 index between 90 and 130). A number: that minimum.
   */
  readonly yMin = input<number | 'auto' | null>(null);
  /** Legend wording for the band and the target (text or keys); library defaults when empty. */
  readonly bandLabel = input<string>('');
  readonly targetLabel = input<string>('');
  /** Money-basis toggle (04 §9.4 B "Today's money / Future money"), shown when options are given; the host restates the basis in the subtitle. */
  readonly basisOptions = input<WcSegment[]>([]);
  readonly basis = model<string>('');

  // ---- Chart gallery (26 Nov 2026): data shapes of the added kinds, selection and host menu items.
  /** `treemap`, `sunburst`: the hierarchy (leaves carry values; a click on a parent drills into it). */
  readonly nodes = input<readonly WcTreeNode[]>([]);
  /** `sankey`: from → to flows. */
  readonly links = input<readonly WcFlowLink[]>([]);
  /** `scatter`, `bubble`: one point per category. */
  readonly points = input<readonly WcXYPoint[]>([]);
  /** `calendar-heatmap`: one value per day. */
  readonly days = input<readonly WcDayValue[]>([]);
  /** `histogram` (the first group), `boxplot` (one box per group): raw values. */
  readonly distributions = input<readonly WcDistribution[]>([]);
  /** `gauge` target; default series 1's first value, or 100 for a percent. */
  readonly target = input<number | null>(null);
  /** Axis titles for measure axes (`scatter`, `bubble`, `combo`, `pareto`, `histogram`, `heatmap`). */
  readonly axisLabels = input<WcAxisLabels>({});
  /** Formats of the other measure axes: `x` (scatter / bubble), `z` (bubble size), `y2` (combo line). */
  readonly axisFormats = input<{ x?: WcChartValueFormat; z?: WcChartValueFormat; y2?: WcChartValueFormat }>({});
  /** Keys of the selected points (outlined); with any selected, every other point is dimmed. */
  readonly selected = input<readonly string[]>([]);
  /** Keys of points to dim (35% opacity), e.g. outside a dashboard's cross-filter. */
  readonly dimmed = input<readonly string[]>([]);
  /** Items a host adds to the "More" menu, above the card's own downloads. */
  readonly menuItems = input<readonly WcChartMenuItem[]>([]);
  /** A point (or panel, row, cell, node, link) was clicked or chosen with Enter. */
  readonly pointClick = output<WcPointRef>();
  /** A host menu item was chosen (its id). */
  readonly menuAction = output<string>();

  private readonly bp = inject(WcBreakpoints);
  private readonly router = inject(Router);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  /** Highcharts, once loaded (only when the card has a width: jsdom specs never load it). */
  protected readonly hc = signal<WcHighcharts | null>(null);
  /** The kind whose modules are registered (the chart waits for its own kind's modules). */
  protected readonly hcKind = signal<WcChartKind | null>(null);
  private readonly sized = signal(false);
  /**
   * 30-Nov-2026 (chart showcase): the card's width in 40 px steps, so category labels can wrap to the room a slot has
   * (the waterfall's long bar names ran into each other; column names collided on phones). 0 until measured.
   */
  protected readonly cardWidth = signal(0);
  private chart: Chart | null = null;
  protected readonly more = LucideEllipsis;
  protected readonly warnIcon = LucideTriangleAlert;
  /** The user's own Chart | Table choice; until made, a bullet chart opens on its table on phones (CH-13). */
  private readonly chosen = signal(false);
  protected readonly shownView = computed<'chart' | 'table'>(() =>
    !this.chosen() && this.kind() === 'bullet' && this.bp.isXs() ? 'table' : this.view(),
  );
  protected readonly focusRow = signal<number | null>(null);
  protected readonly announcement = signal('');
  protected readonly palette = signal<string[]>([]);
  protected readonly otherColour = signal('');
  private readonly theme = signal<WcChartPalette | null>(null);

  private readonly i18n = inject(TranslocoService);
  protected readonly viewOptions = [
    { value: 'chart', label: this.i18n.translate('wc.chartCard.view.chart') },
    { value: 'table', label: this.i18n.translate('wc.chartCard.view.table') },
  ];

  protected readonly legend = computed<LegendItem[]>(() => {
    const kind = this.kind();
    const pal = this.palette();
    if (kind === 'donut' || kind === 'pie') {
      // 30-Nov-2026 UX fix 13 (dataviz): a slice under ~1% has no visible arc, so the legend listed five parts while
      // three showed. Each legend item now carries its value and share, so a sliver is still read ("< 0.1%").
      const data = this.series()[0]?.data ?? [];
      const sum = this.partTotal();
      return this.categories().map((c, i) => ({ name: c, colour: pal[i] ?? '', shape: 'square', value: this.partValue(data[i] ?? null, sum) }));
    }
    if (kind === 'treemap' || kind === 'sunburst') {
      const tops = wcTopNodes(this.nodes());
      return tops.length <= 8 ? tops.map((n, i) => ({ name: n.name, colour: pal[i] ?? '', shape: 'square' })) : [];
    }
    if (kind === 'radar') return this.series().slice(0, 3).map((s, i) => ({ name: s.name, colour: pal[i] ?? '', shape: 'line', dash: i }));
    if (kind === 'combo') return this.series().slice(0, 2).map((s, i) => ({ name: s.name, colour: pal[i] ?? '', shape: i === 0 ? 'square' : 'line', dash: i }));
    if (kind === 'pareto') return [{ name: this.series()[0]?.name ?? '', colour: pal[0] ?? '', shape: 'square' }, { name: this.axisLabels().y2 || 'wc.chartCard.pareto.cumulative', colour: this.theme()?.ink ?? '', shape: 'line', dash: 0 }];
    if (GALLERY_KINDS.has(kind) || HTML_KINDS.has(kind)) return [];
    if (kind === 'bullet') {
      const rows = this.bullets();
      return [
        ...(rows.some((r) => r.bandMin != null && r.bandMax != null) ? [{ name: this.bandLabel() || 'wc.chartCard.bullet.band', colour: '', shape: 'band' }] : []),
        ...(rows.some((r) => r.target != null) ? [{ name: this.targetLabel() || 'wc.chartCard.bullet.target', colour: '', shape: 'tick' }] : []),
      ];
    }
    if (kind === 'waterfall') {
      return [
        { name: 'wc.chartCard.waterfall.increase', colour: pal[1] ?? '', shape: 'square' },
        { name: 'wc.chartCard.waterfall.decrease', colour: pal[2] ?? '', shape: 'square' },
        { name: 'wc.chartCard.waterfall.total', colour: pal[0] ?? '', shape: 'square' },
      ];
    }
    if (kind === 'dumbbell') {
      return this.series()
        .slice(0, 2)
        .map((s, i) => ({ name: s.name, colour: i === 0 ? (this.theme()?.benchmark ?? '') : (pal[0] ?? ''), shape: i === 0 ? 'ring' : 'dot' }));
    }
    if (kind === 'fan') {
      const out: LegendItem[] = [];
      if (this.series().some((s) => s.role === 'high')) out.push({ name: this.bandLabel() || 'wc.chartCard.fan.band', colour: pal[3] ?? '', shape: 'fan-band' });
      this.series().forEach((s, i) => {
        if (s.role === 'low' || s.role === 'high') return;
        if (s.role === 'reference' || s.reference) out.push({ name: s.name, colour: '', shape: 'reference' });
        else out.push({ name: s.name, colour: s.role === 'median' ? (pal[3] ?? '') : this.lineColour(i), shape: 'line', dash: s.role === 'median' ? 0 : 1 });
      });
      return out;
    }
    const lines = kind === 'line' || kind === 'area' || kind === 'stacked-area';
    return this.series().map((s, i) => {
      if (s.reference) return { name: s.name, colour: '', shape: 'reference' };
      if (s.benchmark) return { name: s.name, colour: this.theme()?.benchmark ?? '', shape: lines ? 'line' : 'square', dash: 1 };
      return { name: s.name, colour: this.seriesColour(s, i), shape: lines ? 'line' : 'square', dash: s.slot ?? i };
    });
  });

  /** 30-Nov-2026 UX fix 13: the whole of a part-of-whole chart (null parts left out), null when nothing adds up. */
  protected readonly partTotal = computed<number | null>(() => {
    if (this.kind() !== 'donut' && this.kind() !== 'pie') return null;
    const vals = (this.series()[0]?.data ?? []).filter((v): v is number => v !== null && v !== undefined && Number.isFinite(v));
    return vals.length ? vals.reduce((a, b) => a + b, 0) : null;
  });

  /** The total line under a donut / pie legend ("Total AED 1.4B"); a percent measure has no meaningful total. */
  protected readonly totalText = computed(() => {
    const t = this.partTotal();
    return t === null || this.valueFormat() === 'percent' ? '' : this.short(t);
  });

  /** "AED 720M · 49.7%"; a part too small to show as a share reads "< 0.1%", a missing part "No value". */
  private partValue(v: number | null, sum: number | null): string {
    if (v === null || v === undefined) return this.i18n.translate('wc.chartCard.noValue');
    if (this.valueFormat() === 'percent' || !sum || sum <= 0) return this.short(v);
    const share = (v / sum) * 100;
    const pct = v === 0 ? wcChartValue(0, 'percent', 'axis') : share < 0.1 ? `< ${wcChartValue(0.1, 'percent', 'axis')}` : wcChartValue(share, 'percent', 'axis');
    return `${this.short(v)} · ${pct}`;
  }

  private seriesColour(s: WcSeries, i: number): string {
    if (s.benchmark) return this.theme()?.benchmark ?? '';
    return s.other ? this.otherColour() : (this.palette()[s.slot ?? i] ?? '');
  }

  /** Fan: the colour of a further line (series order, skipping Blue Olympus, which the band and median hold). */
  private lineColour(i: number): string {
    const free = this.palette().filter((_, k) => k !== 3);
    return free[i % Math.max(1, free.length)] ?? '';
  }

  /** Bullet axis maximum (04 §9.4 A: 0% to the next 10% above the largest value or band edge). */
  protected readonly bulletAxis = computed(() => {
    const given = this.bulletMax();
    if (given) return given;
    const max = Math.max(...this.bullets().map((r) => Math.max(r.value, r.target ?? 0, r.bandMax ?? 0)), 0);
    if (this.valueFormat() === 'percent') return Math.max(10, Math.ceil((max + 0.01) / 10) * 10);
    const step = niceStep(max / 4);
    return Math.max(step, Math.ceil(max / step) * step);
  });
  protected readonly bulletTicks = computed(() => {
    const m = this.bulletAxis();
    const step = this.valueFormat() === 'percent' ? (m <= 60 ? 10 : m <= 120 ? 20 : niceStep(m / 5)) : niceStep(m / 4);
    return Array.from({ length: Math.floor(m / step + 1e-9) + 1 }, (_, i) => i * step);
  });

  protected isSet(v: number | null | undefined): v is number {
    return v !== null && v !== undefined;
  }

  protected pos(v: number | null | undefined): number {
    return Math.max(0, Math.min(100, ((v ?? 0) / this.bulletAxis()) * 100));
  }

  /** A tick at the right edge of the track: its label is right-aligned so it stays inside the card. */
  protected atEnd(t: number): boolean {
    return this.pos(t) > 95;
  }

  /** Axis tick text: whole percentages, else the short form. */
  protected tickLabel(t: number): string {
    return this.valueFormat() === 'percent' ? formatPercent(t, 0) : this.short(t);
  }

  protected endLabel(r: WcBulletRow): string {
    if (r.endLabel) return r.endLabel;
    return r.target != null ? this.i18n.translate('wc.chartCard.bullet.end', { value: this.short(r.value), target: this.short(r.target) }) : this.short(r.value);
  }

  protected cellText(c: WcBulletCell | undefined): string {
    return c === undefined ? '' : typeof c === 'string' ? c : c.label;
  }

  protected cellChip(c: WcBulletCell | undefined): { label: string; tone: WcTone } | null {
    return c !== undefined && typeof c !== 'string' ? c : null;
  }

  private bulletRowText(r: WcBulletRow): string {
    const base = this.i18n.translate(r.target != null ? 'wc.chartCard.bullet.row' : 'wc.chartCard.bullet.rowNoTarget', {
      label: r.label,
      value: this.full(r.value),
      target: this.full(r.target ?? null),
    });
    return r.warning ? `${base}, ${r.warning}` : base;
  }

  protected toggleView(v: string): void {
    this.chosen.set(true);
    this.view.set(v === 'table' ? 'table' : 'chart');
  }

  /** The series as the table and the description read them: waterfall totals filled with the running sum. */
  protected readonly tableSeries = computed<WcSeries[]>(() => {
    if (this.kind() !== 'waterfall') return this.series();
    return this.series().map((s) => {
      const totals = new Set(s.totals ?? []);
      let run = 0;
      return { ...s, data: s.data.map((v, i) => (totals.has(i) ? run : ((run += v ?? 0), v))) };
    });
  });

  protected readonly description = computed(() => {
    if (this.kind() === 'bullet') {
      return this.i18n.translate('wc.chartCard.description', { title: this.title(), series: this.bullets().map((r) => this.bulletRowText(r)).join('; ') });
    }
    const model = this.kindTable();
    if (model) {
      // The first rows of the table view, read out as "row: column value, …" (the full table is one toggle away).
      const rows = model.rows.slice(0, 8).map((r) => `${r.cells[0]}: ${r.cells.slice(1).map((c, i) => `${model.head[i + 1]} ${c}`).join(', ')}`);
      return this.i18n.translate('wc.chartCard.description', { title: this.title(), series: rows.join('; ') });
    }
    const cats = this.categories();
    const parts = this.tableSeries().map((s) => {
      // 02-Dec-2026 (re-gate P1-1): the value at the as-at period, never the last earlier one.
      return this.i18n.translate('wc.chartCard.seriesLatest', { series: s.name, value: this.latestFull(wcLatestAt(s.data, cats.length)) });
    });
    return this.i18n.translate(cats.length ? 'wc.chartCard.descriptionRange' : 'wc.chartCard.description', {
      title: this.title(),
      from: cats[0] ?? '',
      to: cats[cats.length - 1] ?? '',
      series: parts.join('; '),
    });
  });

  constructor() {
    let ro: ResizeObserver | null = null;
    const load = (): boolean => {
      if (this.host.nativeElement.getBoundingClientRect().width <= 0) return false;
      ro?.disconnect();
      this.sized.set(true);
      return true;
    };
    let wro: ResizeObserver | null = null;
    afterNextRender(() => {
      const measure = () => this.cardWidth.set(Math.round(this.host.nativeElement.getBoundingClientRect().width / 40) * 40);
      measure();
      if (typeof ResizeObserver !== 'undefined') {
        wro = new ResizeObserver(() => measure());
        wro.observe(this.host.nativeElement);
      }
      const p = wcChartPalette();
      this.theme.set(p);
      this.palette.set(p.series);
      this.otherColour.set(p.other);
      if (load() || typeof ResizeObserver === 'undefined') return;
      ro = new ResizeObserver(() => load());
      ro.observe(this.host.nativeElement);
    });
    // The kind's own series modules load lazily on first use (highcharts-setup.ts); the chart draws once they are in.
    effect(() => {
      const k = this.kind();
      if (!this.sized()) return;
      void wcLoadHighchartsFor(k).then((H) => {
        this.hc.set(H);
        this.hcKind.set(k);
      });
    });
    inject(DestroyRef).onDestroy(() => {
      ro?.disconnect();
      wro?.disconnect();
      this.plotRo?.disconnect();
      this.chart = null;
    });
  }

  /**
   * Fix wave 2 (review 15 Oct, Leadership High: the dumbbell's axis ran 0–17% while its points sat at 0.78× their
   * values). Highcharts lays out the axes and points for the width it measured on its first draw and reflows only on a
   * window resize; a card whose column settles after that draw (deferred render, the rail, a scrollbar) kept the first
   * layout inside a resized box. The plot is now watched and the chart reflowed to its real size whenever it changes,
   * so ticks and points are always laid out for the same width.
   */
  private plotRo: ResizeObserver | null = null;
  private plotWidth = 0;

  protected onChart(c: Chart): void {
    this.chart = c;
    const plot = this.host.nativeElement.querySelector<HTMLElement>('.wc-cc__plot');
    if (!plot || typeof ResizeObserver === 'undefined') return;
    this.plotRo?.disconnect();
    this.plotWidth = Math.round(plot.getBoundingClientRect().width);
    // The box's settled width (a ResizeObserver entry is measured after layout), set exactly — never a mid-layout read.
    const fit = (w: number) => {
      if (!this.chart || w <= 0 || Math.abs(w - (this.chart.chartWidth ?? 0)) < 1) return;
      this.plotWidth = w;
      this.chart.setSize(w, undefined, false);
    };
    this.plotRo = new ResizeObserver((entries) => {
      const w = Math.round(entries[entries.length - 1]?.contentRect.width ?? 0);
      if (w !== this.plotWidth) fit(w);
    });
    this.plotRo.observe(plot);
    // The first draw can precede the column's final width by a frame: settle once more on the next frame.
    requestAnimationFrame(() => fit(Math.round(plot.getBoundingClientRect().width)));
  }

  protected short(v: number | null): string {
    return wcChartValue(v, this.valueFormat(), 'axis');
  }

  protected full(v: number | null): string {
    return wcChartValue(v, this.valueFormat(), 'full', this.i18n.translate('wc.chartCard.noValue'));
  }

  /**
   * The Highcharts options. The added kinds come from chart-kinds.ts on the same shared base; the original kinds from
   * `legacyOptions`, with click-to-select and the selected / dimmed point classes layered on.
   */
  readonly options = computed<Options>(() => {
    const kind = this.kind();
    // Mirrored for a right-to-left page (wcRtlOptions); the page reloads on a language change, so this is read once.
    if (GALLERY_KINDS.has(kind)) return wcRtlOptions(wcKindOptions(this.kindContext()));
    return wcRtlOptions(this.withSelection(this.legacyOptions(), kind));
  });

  /** Point class for a key: outlined when selected, 35% when dimmed or when another point is selected. */
  private readonly classOf = computed(() => {
    const sel = new Set(this.selected());
    const dim = new Set(this.dimmed());
    return (key: string): string => (sel.has(key) ? 'wc-pt-sel' : dim.has(key) || sel.size ? 'wc-pt-dim' : '');
  });

  /** The data side of the added kinds' context (no palette or base): enough for the table view and the description. */
  private readonly dataContext = computed<WcKindContext>(() => {
    const p = this.theme() ?? wcChartPalette();
    return {
      kind: this.kind(),
      title: this.title(),
      categories: this.categories(),
      series: this.series(),
      nodes: this.nodes(),
      links: this.links(),
      points: this.points(),
      days: this.days(),
      distributions: this.distributions(),
      target: this.target(),
      axis: this.axisLabels(),
      formats: this.axisFormats(),
      fmt: this.valueFormat(),
      p,
      pal: p.series,
      base: {},
      xs: this.bp.isXs(),
      height: this.height(),
      width: this.cardWidth(),
      locale: this.i18n.getActiveLang() || 'en-GB',
      t: (key, params) => this.i18n.translate(key, params),
      classOf: this.classOf(),
      onClick: (ref) => this.pointClick.emit(ref),
    };
  });

  private readonly kindContext = computed<WcKindContext>(() => {
    const d = this.dataContext();
    const pal = this.palette().length ? this.palette() : d.p.series;
    const base0 = wcBaseOptions({ palette: d.p, height: this.height(), reducedMotion: true, description: this.description() });
    const base = { ...base0, chart: { ...base0.chart, animation: false, reflow: false }, plotOptions: { ...base0.plotOptions, series: { ...(base0.plotOptions?.series ?? {}), animation: false } } } as Options;
    return { ...d, pal, base };
  });

  /** The added kinds' table view (null for the original kinds, which keep their period × series table). */
  protected readonly kindTable = computed<WcTableModel | null>(() => (GALLERY_KINDS.has(this.kind()) ? wcKindTable(this.dataContext()) : null));
  protected readonly isHtmlKind = computed(() => HTML_KINDS.has(this.kind()));
  /** Ready but nothing to draw (every value missing): the empty state, never a blank plot or a row of zeros. */
  protected readonly noData = computed(() => {
    const k = this.kind();
    if (k === 'bullet') return !this.bullets().length;
    return !wcKindHasData({ kind: k, series: this.series(), nodes: this.nodes(), links: this.links(), points: this.points(), days: this.days(), distributions: this.distributions() });
  });
  /** Parts with no value a part-of-whole form leaves out (stated under the chart: missing is not zero). */
  protected readonly omittedCount = computed(() => wcKindOmitted({ kind: this.kind(), series: this.series(), nodes: this.nodes(), links: this.links() }));

  /** A panel, row or HTML mark chosen by click or keyboard. */
  protected pick(key: string, value: number | null): void {
    this.pointClick.emit({ key, name: key, value, series: key });
  }

  /**
   * 02-Dec-2026 (re-gate P1-1, stale value shown as latest): the value at the as-at period (the last period on the
   * axis), or null when that period has no value. It used to walk back to the last non-empty value, so a series with
   * no value at the as-at date showed an older figure as "latest" (wcLatestAt).
   */
  private latestOf(s: WcSeries): number | null {
    return wcLatestAt(s.data, this.categories().length);
  }

  /** The as-at period in words: the card's as-at date ("7 Sep 2026"), else the last period on the axis ("Sep 2026"). */
  private asAtPeriod(): string {
    const at = this.asAt();
    if (at) return formatDate(at);
    const cats = this.categories();
    return cats[cats.length - 1] ?? '';
  }

  /** 02-Dec-2026 (re-gate P1-1): a latest value in the short scale, or "No value at 7 Sep 2026" when the as-at period is empty. */
  protected latestShort(v: number | null): string {
    if (v !== null) return this.short(v);
    const at = this.asAtPeriod();
    return at ? this.i18n.translate('wc.chartCard.noValueAt', { date: at }) : this.i18n.translate('wc.chartCard.noValue');
  }

  /** 02-Dec-2026 (re-gate P1-1): the full latest value, or "No value at 7 Sep 2026" (tooltips, screen-reader text). */
  protected latestFull(v: number | null): string {
    return v !== null ? this.full(v) : this.latestShort(null);
  }

  /**
   * `small-multiples`: one small line per series (a category value) on one shared value scale, so the panels compare
   * honestly; one hue (the panel title carries the identity), first and last period labelled.
   */
  protected readonly multiples = computed(() => {
    if (this.kind() !== 'small-multiples') return [];
    const p = this.theme() ?? wcChartPalette();
    const pal = this.palette().length ? this.palette() : p.series;
    const cats = this.categories();
    const all = this.series().flatMap((s) => s.data.filter((v): v is number => v !== null && v !== undefined));
    const scale = wcSharedScale(all);
    const fmt = this.valueFormat();
    const cls = this.classOf();
    const emit = (ref: WcPointRef) => this.pointClick.emit(ref);
    return this.series().map((s) => {
      const base = wcBaseOptions({ palette: p, height: 120, reducedMotion: true, description: this.i18n.translate('wc.chartCard.seriesLatest', { series: s.name, value: this.latestFull(this.latestOf(s)) }) });
      const options = {
        ...base,
        // 30-Nov-2026 (chart showcase): the panels read "AED…" and "Sept 202": the tick text was ellipsised to a slot.
        // Ticks are now whole short-scale steps on the shared scale (0, AED 250M, AED 500M), never cut, and the two
        // period labels sit inside the plot's ends (first left-aligned, last right-aligned) in the house month style.
        chart: { ...base.chart, animation: false, reflow: true, spacing: [4, 28, 4, 0] },
        xAxis: {
          ...base.xAxis,
          categories: cats,
          crosshair: false,
          labels: {
            ...(base.xAxis as { labels: { style: object } }).labels,
            rotation: 0,
            // rotation 0 keeps Highcharts from rotating them (autoRotation applies only without a rotation).
            overflow: 'justify',
            style: { ...(base.xAxis as { labels: { style: object } }).labels.style, textOverflow: 'none', whiteSpace: 'nowrap' },
            step: 1,
            formatter(this: { pos: number; value: unknown }) {
              return this.pos === 0 || this.pos === cats.length - 1 ? wcEscapeHtml(String(this.value)) : '';
            },
          },
        },
        yAxis: {
          ...base.yAxis,
          min: scale.min,
          max: scale.max,
          tickInterval: scale.step,
          startOnTick: false,
          endOnTick: false,
          labels: { ...(base.yAxis as { labels: { style: object } }).labels, style: { ...(base.yAxis as { labels: { style: object } }).labels.style, textOverflow: 'none', whiteSpace: 'nowrap' }, formatter(this: { value: number }) { return wcChartValue(this.value, fmt, 'axis'); } },
        },
        tooltip: { ...base.tooltip, shared: false, formatter(this: Point) { return wcTooltipHtml(cats[this.index] ?? '', [{ name: s.name, colour: pal[0] ?? '', value: wcChartValue(this.y, fmt, 'full') }]); } },
        plotOptions: { ...base.plotOptions, series: { ...(base.plotOptions?.series ?? {}), animation: false } },
        series: [
          {
            type: 'area',
            name: s.name,
            data: s.data.map((v) => (v === undefined ? null : v)),
            color: pal[0],
            lineWidth: 2,
            fillOpacity: 0.12,
            marker: { enabled: false },
            cursor: 'pointer',
            point: { events: { click(this: Point) { emit({ key: s.name, name: s.name, value: this.y ?? null, series: cats[this.index] }); } } },
          },
        ],
      } as Options;
      return { key: s.name, name: s.name, latest: this.latestOf(s), cls: cls(s.name), options };
    });
  });

  /** `sparkline-table`: one row per series — the latest value, the change over the window and the trend inline. */
  protected readonly sparkRows = computed(() => {
    if (this.kind() !== 'sparkline-table') return [];
    const cls = this.classOf();
    return this.series().map((s) => {
      const first = s.data.find((v) => v !== null && v !== undefined) ?? null;
      const latest = this.latestOf(s);
      const change = first !== null && latest !== null && first !== 0 ? ((latest - first) / Math.abs(first)) * 100 : null;
      // 02-Dec-2026 (usability re-gate T1): from a near-zero start ("+88,050.1%") the change reads "New" (shared rule).
      const fresh = first !== null && latest !== null && wcIsNewFromNearZero(first, latest);
      const text = fresh ? this.i18n.translate('wc.chartCard.newValue') : change === null ? '—' : `${change > 0 ? '+' : ''}${wcChartValue(change, 'percent', 'axis')}`;
      return { key: s.name, name: s.name, values: s.data.map((v) => (v === undefined ? null : v)), latest, change: text, cls: cls(s.name) };
    });
  });

  /** Original kinds: point clicks report the category; with a selection, each point carries its class. */
  private withSelection(o: Options, kind: WcChartKind): Options {
    const cats = this.categories();
    const emit = (ref: WcPointRef) => this.pointClick.emit(ref);
    const click = {
      cursor: 'pointer' as const,
      point: {
        events: {
          click(this: Point) {
            const key = cats[this.index] ?? String(this.name ?? this.index);
            emit({ key, name: key, value: this.y ?? null, series: this.series.name });
          },
        },
      },
    };
    const plotOptions = { ...(o.plotOptions ?? {}), series: { ...(o.plotOptions?.series ?? {}), ...click } } as Options['plotOptions'];
    if ((!this.selected().length && !this.dimmed().length) || kind === 'fan') return { ...o, plotOptions };
    const cls = this.classOf();
    const series = (o.series ?? []).map((s) => {
      const data = (s as { data?: unknown[] }).data;
      if (!Array.isArray(data)) return s;
      return {
        ...s,
        data: data.map((d, i) => {
          const className = cls(cats[i] ?? String(i)) || undefined;
          if (d === null || typeof d === 'number') return { y: d, className };
          return typeof d === 'object' && !Array.isArray(d) ? { ...(d as object), className } : d;
        }),
      } as SeriesOptionsType;
    });
    return { ...o, plotOptions, series };
  }

  private readonly legacyOptions = computed<Options>(() => {
    const kind = this.kind();
    const cats = this.categories();
    const p = this.theme() ?? wcChartPalette();
    const pal = this.palette().length ? this.palette() : p.series;
    const xs = this.bp.isXs();
    // Fix wave 2 (review 15 Oct, Leadership High): a figure chart never shows an in-between frame. With animation on,
    // a capture or a reader caught the points part-way to their values (0.78× on the dumbbell) under the final axis, or
    // the axis mid-change after a reflow. Charts on this card draw their final state at once, first draw and redraw.
    const base0 = wcBaseOptions({ palette: p, height: this.height(), reducedMotion: true, description: this.description() });
    // Sizing is the card's own (`onChart`): Highcharts' window-resize reflow measured the container mid-layout and drew
    // the chart wider than its box (the right of the axis cut off, Emerging Leaders' 21.60% off the chart).
    const base = { ...base0, chart: { ...base0.chart, animation: false, reflow: false }, plotOptions: { ...base0.plotOptions, series: { ...(base0.plotOptions?.series ?? {}), animation: false } } } as typeof base0;
    const fmt = this.valueFormat();
    const axisFormatter = (v: unknown, interval: number | undefined) => wcAxisTick(typeof v === 'number' ? v : Number(v), fmt, interval);
    const tooltipFor = (i: number): string => this.tooltip(i, kind, pal, p);
    const tooltip = { ...base.tooltip, formatter(this: Point) { return tooltipFor(this.index); } };
    const accessibility = {
      ...base.accessibility,
      point: { descriptionFormatter: (pt: Point) => `${cats[pt.index] ?? pt.name ?? ''}, ${pt.series.name}, ${this.full(this.pointValue(kind, pt.series.index, pt.index))}` },
    };
    if (kind === 'donut') {
      const s = this.series()[0];
      return {
        ...base,
        accessibility,
        tooltip: { ...tooltip, shared: false },
        // 30-Nov-2026 (re-critique: "AED 602.6M" ran past the hole on the RM book): after each render the centre total
        // is scaled down to fit the hole (never up), so a long amount or a narrow phone card keeps it inside the ring.
        chart: { ...base.chart, type: 'pie', events: { render(this: Chart) { fitDonutTitle(this); } } },
        series: [
          {
            type: 'pie',
            name: s?.name ?? '',
            innerSize: '60%',
            size: '92%',
            borderColor: p.surface,
            borderWidth: 1,
            dataLabels: { enabled: false },
            data: (s?.data ?? []).map((v, i) => ({ name: cats[i], y: v, color: pal[i] })),
          },
        ],
        // 30-Nov-2026 UX fix 13 (dataviz hero number): the whole sits in the hole of the donut, label over value.
        ...(this.totalText()
          ? {
              title: {
                text: `<span style="font-size:12px;font-weight:400">${wcEscapeHtml(this.i18n.translate('wc.chartCard.total'))}</span><br/><span style="font-size:18px;font-weight:700">${wcEscapeHtml(this.totalText())}</span>`,
                align: 'center',
                verticalAlign: 'middle',
                floating: true,
                y: 6,
                style: { color: p.ink, fontFamily: p.font, textAlign: 'center' },
              },
            }
          : {}),
      };
    }
    const yMin = this.yMin();
    const valueAxis = {
      ...base.yAxis,
      labels: { ...(base.yAxis as { labels: object }).labels, formatter(this: AxisLabelsFormatterContextObject) { const tp = this.axis.tickPositions ?? []; return axisFormatter(this.value, tp.length > 1 ? tp[1] - tp[0] : undefined); } },
      tickAmount: xs ? 4 : undefined,
      ...(yMin === 'auto' ? {} : typeof yMin === 'number' ? { min: yMin } : { softMin: 0 }),
      plotLines: this.hasNegative() ? [{ value: 0, color: p.axis, width: 1, zIndex: 3 }] : [],
    };
    // 30-Nov-2026 (chart showcase): a narrow card shows fewer labels (about one per 64 px), so "Sep 2025NovJan 2026"
    // no longer runs together on a half-width card.
    const fits = this.cardWidth() > 0 ? Math.max(2, Math.floor((this.cardWidth() - 110) / 64)) : xs ? 3 : 7;
    const step = kind === 'bar-horizontal' || kind === 'dumbbell' ? 1 : wcLabelStep(cats.length, Math.min(xs ? 3 : 7, fits));
    // 30-Nov-2026 (chart showcase): a month run names the year only where it changes (one house month style, the
    // categories themselves stay "Oct 2025" for the tooltip and table); other names wrap onto up to three lines in the
    // room their slot has (the waterfall's "AUM (all asset families) · Previous" ran into its neighbours, and column
    // names collided at phone width). The room is the card's width less the value axis, shared by the labels shown.
    const run = wcMonthRun(cats);
    // A waterfall's bars often repeat the measure ("AUM (all asset families) · Previous period", "… · Change", then the
    // closing "AUM (all asset families)"): the axis drops the shared "measure · " lead, the tooltip and table keep it.
    const shown = kind === 'waterfall' ? wcDropSharedLead(cats) : (v: string) => v;
    const room = this.cardWidth() > 0 ? ((this.cardWidth() - 110) / Math.max(1, cats.length)) * step : 0;
    const catAxis = {
      ...base.xAxis,
      categories: cats,
      labels: {
        ...(base.xAxis as { labels: { style: object } }).labels,
        rotation: 0,
        // rotation 0 keeps Highcharts from rotating them (autoRotation applies only without a rotation).
        step,
        style: { ...(base.xAxis as { labels: { style: object } }).labels.style, textOverflow: 'none', whiteSpace: 'nowrap' },
        formatter(this: AxisLabelsFormatterContextObject) {
          if (run) return wcMonthTick(run, this.pos, this.pos - step);
          const v = shown(String(this.value));
          return room > 0 ? wcWrapLabel(v, wcCharsFor(room)) : wcEscapeHtml(v);
        },
      },
    };
    const inverted = kind === 'bar-horizontal' || kind === 'dumbbell';
    // B3 (MERGE_LOG): on a horizontal chart the category labels wrap instead of ending in an ellipsis ("Consumer…"), and
    // the value-axis ticks keep their full text, the last one moved inside the plot (it read "+3.0…").
    const labelStyle = (base.yAxis as { labels: { style: object } }).labels.style;
    // A long name breaks onto two lines at the space nearest its middle (no Highcharts width-wrap: it re-laid the axis
    // after the bars were placed). Phones break above 14 characters, wider screens above 26.
    // 30-Nov-2026 (chart showcase): a name longer than two lines of that width ("Aggregation maker (block awaiting
    // authorisation)" at 390 px) was re-wrapped by Highcharts onto four lines that ran into the next bar's label. It is
    // now two lines at most (lines of up to 17 characters on phones, 26 on wider screens), the second ending "…"; the
    // tooltip and the table keep the full name.
    const wrapAt = xs ? 14 : 26;
    const twoLines = (v: string): string => {
      if (v.length <= wrapAt || !v.includes(' ')) return wcEscapeHtml(v);
      const spaces = [...v.matchAll(/ /g)].map((m) => m.index ?? 0);
      const cut = spaces.reduce((b, i) => (Math.abs(i - v.length / 2) < Math.abs(b - v.length / 2) ? i : b), spaces[0]);
      const line = xs ? 17 : 26;
      if (cut <= line && v.length - cut - 1 <= line) return `${wcEscapeHtml(v.slice(0, cut))}<br>${wcEscapeHtml(v.slice(cut + 1))}`;
      return wcWrapLabel(v, line, 2);
    };
    const invertedCat = {
      ...catAxis,
      lineWidth: 0,
      crosshair: false,
      labels: { ...catAxis.labels, style: { ...labelStyle, textOverflow: 'none', whiteSpace: 'nowrap' }, formatter(this: AxisLabelsFormatterContextObject) { return twoLines(String(this.value)); } },
    };
    // Fix wave 2: money ticks on a horizontal axis ("₹1.25 Cr") are wide; space them so they never overlap.
    // Long plain numbers (12 digits) need room too: the spacing follows the widest tick's length.
    const widest = Math.max(0, ...this.tableSeries().flatMap((s) => s.data.map((v) => (v === null ? 0 : this.short(v).length))));
    // 01-Dec-2026 (release gate): at phone width three ticks at most for a money axis ("AED 500MAED 750M" collided).
    const invertedValue = { ...valueAxis, tickAmount: xs ? (widest > 10 ? 2 : 3) : widest > 8 ? undefined : valueAxis.tickAmount, tickPixelInterval: Math.max(wcIsMoney(fmt) ? 110 : 72, widest * 9 + 40), labels: { ...valueAxis.labels, overflow: 'justify' as const, style: { ...labelStyle, textOverflow: 'none', whiteSpace: 'nowrap' } } };
    return {
      ...base,
      accessibility,
      tooltip,
      chart: { ...base.chart, inverted },
      xAxis: inverted ? invertedCat : catAxis,
      yAxis: inverted ? invertedValue : valueAxis,
      series: this.seriesFor(kind, pal, p),
    };
  });

  private hasNegative(): boolean {
    return this.tableSeries().some((s) => s.data.some((v) => v !== null && v < 0));
  }

  /** The value a point stands for (waterfall totals resolved), for the tooltip and the screen-reader text. */
  private pointValue(kind: WcChartKind, s: number, i: number): number | null {
    if (kind === 'fan' || kind === 'dumbbell') return null;
    return this.tableSeries()[s]?.data[i] ?? null;
  }

  private tooltip(i: number, kind: WcChartKind, pal: string[], p: WcChartPalette): string {
    const cats = this.categories();
    const all = this.tableSeries();
    if (kind === 'donut') {
      const s = all[0];
      const v = s?.data[i] ?? null;
      const sum = (s?.data ?? []).reduce<number>((n, x) => n + (x ?? 0), 0);
      const share = v !== null && sum > 0 && this.valueFormat() !== 'percent' ? ` (${wcChartValue((v / sum) * 100, 'percent', 'axis')})` : '';
      return wcTooltipHtml(s?.name ?? '', [{ name: cats[i] ?? '', colour: pal[i] ?? '', value: this.full(v) + share }]);
    }
    const rows = all
      .map((s, k) => ({ s, k }))
      .filter(({ s }) => s.data[i] !== null && s.data[i] !== undefined)
      .map(({ s, k }) => ({
        name: s.name,
        colour: s.reference || s.role === 'reference' ? p.ink : kind === 'dumbbell' ? (k === 0 ? p.benchmark : pal[0]) : kind === 'fan' ? (pal[3] ?? '') : this.seriesColour(s, k),
        value: this.full(s.data[i] ?? null),
      }));
    return wcTooltipHtml(cats[i] ?? '', rows);
  }

  private seriesFor(kind: WcChartKind, pal: string[], p: WcChartPalette): SeriesOptionsType[] {
    if (kind === 'fan') return this.fanSeries(pal, p);
    const all = this.series();
    if (kind === 'dumbbell') {
      const [a, b] = all;
      return [
        {
          type: 'dumbbell',
          name: b ? `${a?.name ?? ''} / ${b.name}` : (a?.name ?? ''),
          data: (a?.data ?? []).map((low, i) => ({ low: low ?? undefined, high: b?.data[i] ?? undefined })),
          connectorColor: p.axis,
          connectorWidth: 2,
          lowColor: p.benchmark,
          color: pal[0],
          marker: { symbol: 'circle', radius: 6, fillColor: pal[0], lineColor: pal[0], lineWidth: 0 },
          lowMarker: { symbol: 'circle', radius: 5, fillColor: p.surface, lineColor: p.benchmark, lineWidth: 2 },
        },
      ];
    }
    if (kind === 'waterfall') {
      const s = all[0];
      const totals = new Set(s?.totals ?? []);
      return [
        {
          type: 'waterfall',
          name: s?.name ?? '',
          data: (s?.data ?? []).map((v, i) =>
            // The first bar is the opening balance and a sum the closing one: both are balances and take the total colour.
            // Only the movements between them are an increase or a decrease (B5, the lead's review of B4).
            totals.has(i) ? { name: this.categories()[i], isSum: true, color: pal[0] } : { name: this.categories()[i], y: v ?? 0, color: i === 0 ? pal[0] : (v ?? 0) < 0 ? pal[2] : pal[1] },
          ),
          lineColor: p.axis,
          dashStyle: 'Dot',
          borderWidth: 0,
          borderRadius: 2,
          maxPointWidth: 48,
          dataLabels: { enabled: true, inside: false, crop: false, overflow: 'allow', formatter: this.waterfallLabel(), style: { color: p.text, fontWeight: '700', fontSize: '12px', textOutline: 'none' } },
        },
      ];
    }
    const lines = kind === 'line' || kind === 'area' || kind === 'stacked-area';
    const columnType = kind === 'bar-horizontal' ? 'bar' : 'column';
    const stacked = kind === 'stacked-bar' || kind === 'stacked-column' || kind === 'stacked-area';
    return all.map((s, i): SeriesOptionsType => {
      const colour = this.seriesColour(s, i) || pal[i];
      if (lines && s.reference) return this.referenceSeries(s, p);
      if (lines) {
        const bench = !!s.benchmark;
        return {
          type: kind === 'line' ? 'line' : 'area',
          name: s.name,
          data: s.data,
          color: bench ? p.benchmark : colour,
          lineWidth: 2,
          dashStyle: bench ? 'Dash' : DASHES[(s.slot ?? i) % DASHES.length],
          marker: bench ? { enabled: false } : { symbol: SYMBOLS[(s.slot ?? i) % SYMBOLS.length], radius: 3, enabledThreshold: 8 },
          fillOpacity: kind === 'line' ? undefined : bench ? 0 : 0.12,
          stacking: stacked ? 'normal' : undefined,
          zIndex: bench ? 1 : 2,
        } as SeriesOptionsType;
      }
      return {
        type: columnType,
        name: s.name,
        data: s.data,
        color: colour,
        stacking: stacked ? 'normal' : undefined,
        maxPointWidth: 36,
        pointPadding: 0.08,
        groupPadding: 0.16,
        borderRadius: 2,
        borderWidth: stacked ? 1 : 0,
        borderColor: p.surface,
      } as SeriesOptionsType;
    });
  }

  /** Waterfall data labels: the short signed change, the total plain (colour never carries direction alone). */
  private waterfallLabel(): (this: Point) => string {
    const short = (v: number) => this.short(v);
    return function (this: Point) {
      const y = this.y ?? 0;
      // The first bar is the opening amount and a sum the closing one: plain. Every other bar is a signed change.
      const plain = (this as Point & { isSum?: boolean }).isSum || this.index === 0;
      return plain ? short(y) : `${y > 0 ? '+' : ''}${short(y)}`;
    };
  }

  /** A dashed Slate 950 reference line with no markers (CR-F6-01). */
  private referenceSeries(s: WcSeries, p: WcChartPalette): SeriesOptionsType {
    return { type: 'line', name: s.name, data: s.data, color: p.ink, lineWidth: 2, dashStyle: 'Dash', marker: { enabled: false }, states: { hover: { enabled: false } }, zIndex: 3 };
  }

  /** Fan (04 §9.4 B): the band an arearange from `low` to `high`, the median solid, further lines and references. */
  private fanSeries(pal: string[], p: WcChartPalette): SeriesOptionsType[] {
    const all = this.series();
    const blue = pal[3];
    const low = all.find((s) => s.role === 'low');
    const high = all.find((s) => s.role === 'high');
    const out: SeriesOptionsType[] = [];
    if (low && high) {
      out.push({
        type: 'arearange',
        name: this.bandLabel() || this.i18n.translate('wc.chartCard.fan.band'),
        data: low.data.map((v, i) => (v === null || high.data[i] == null ? null : [v, high.data[i] as number])) as [number, number][],
        color: blue,
        fillOpacity: 0.2,
        lineWidth: 0,
        marker: { enabled: false },
        enableMouseTracking: true,
        zIndex: 0,
      });
    }
    all.forEach((s, i) => {
      if (s.role === 'low' || s.role === 'high') return;
      if (s.role === 'reference' || s.reference) {
        out.push(this.referenceSeries(s, p));
        return;
      }
      const median = s.role === 'median';
      out.push({
        type: 'line',
        name: s.name,
        data: s.data,
        color: median ? blue : this.lineColour(i),
        lineWidth: 2,
        dashStyle: median ? 'Solid' : 'Dash',
        marker: { symbol: median ? 'circle' : SYMBOLS[(i % (SYMBOLS.length - 1)) + 1], radius: median ? 2.5 : 3, enabledThreshold: 8 },
        zIndex: 2,
      });
    });
    return out;
  }

  /** Bullet: one tab stop; ↑/↓ (or ←/→) move between rows, Home/End to the ends; each row announced (CH-09). */
  protected onKey(e: KeyboardEvent): void {
    const n = this.bullets().length;
    const cur = this.focusRow();
    let next: number | null;
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') next = cur === null ? 0 : Math.min(n - 1, cur + 1);
    else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') next = cur === null ? 0 : Math.max(0, cur - 1);
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = n - 1;
    else if (e.key === 'Escape') next = null;
    else if (e.key === 'Enter' && cur !== null && this.bullets()[cur]?.link) {
      e.preventDefault();
      void this.router.navigateByUrl(this.bullets()[cur].link!);
      return;
    } else return;
    e.preventDefault();
    this.focusRow.set(next);
    const row = next === null ? null : this.bullets()[next];
    this.announcement.set(!row ? '' : row.link ? `${this.bulletRowText(row)}, ${this.i18n.translate('wc.chartCard.bullet.openHint')}` : this.bulletRowText(row));
  }

  protected downloadCsv(): void {
    if (this.kind() === 'bullet') {
      this.downloadBulletCsv();
      return;
    }
    const model = this.kindTable();
    if (model) {
      this.saveCsv([[...model.head], ...model.rows.map((r) => [...r.cells])]);
      return;
    }
    const rows = [[this.i18n.translate('wc.chartCard.category'), ...this.tableSeries().map((s) => s.name)]];
    this.categories().forEach((c, i) => rows.push([c, ...this.tableSeries().map((s) => String(s.data[i] ?? ''))]));
    this.saveCsv(rows);
  }

  private downloadBulletCsv(): void {
    const cols = this.bulletColumns();
    const rows: string[][] = cols.length
      ? [cols.map((c) => this.i18n.translate(c.header)), ...this.bullets().map((r) => cols.map((c) => this.cellText(r.cells?.[c.id])))]
      : [
          [this.i18n.translate('wc.chartCard.category'), this.i18n.translate('wc.chartCard.bullet.value'), this.i18n.translate('wc.chartCard.bullet.target')],
          ...this.bullets().map((r) => [r.label, String(r.value), String(r.target ?? '')]),
        ];
    this.saveCsv(rows);
  }

  private saveCsv(rows: string[][]): void {
    const blob = new Blob([rows.map((r) => r.map((x) => `"${x.replace(/"/g, '""')}"`).join(',')).join('\n')], { type: 'text/csv' });
    this.save(URL.createObjectURL(blob), 'csv');
  }

  /** The chart as an SVG file (the exporting module stays off, as in the RM Office; the drawn SVG is saved as is). */
  protected downloadPng(): void {
    const svg = this.chart?.container?.querySelector('svg');
    if (!svg) {
      return;
    }
    this.save(URL.createObjectURL(new Blob([svg.outerHTML], { type: 'image/svg+xml' })), 'svg');
  }

  private save(href: string, ext: string): void {
    const a = document.createElement('a');
    a.href = href;
    a.download = `${this.title().toLowerCase().replace(/[^a-z0-9]+/g, '-')}.${ext}`;
    a.click();
    URL.revokeObjectURL(href);
  }
}

/**
 * 30-Nov-2026 (chart showcase): the one value scale small multiples share: from 0 (or the lowest negative) to the
 * next whole 1-2-2.5-5 step above the largest value, in two steps, so the ticks are short-scale round numbers.
 */
export function wcSharedScale(values: readonly number[]): { min: number; max: number; step: number } {
  const hi = Math.max(0, ...values);
  const lo = Math.min(0, ...values);
  const raw = (hi - lo || 1) / 2;
  // A 1-2-2.5-5 step: 420M over two steps is 250M (0, 250M, 500M), not 500M (0, 500M) with half the panel empty.
  const pw = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((f) => f * pw).find((x) => x >= raw - 1e-9) ?? wcNiceStep(raw);
  return { min: Math.floor(lo / step) * step, max: Math.max(step, Math.ceil(hi / step) * step), step };
}

/** A 1–2–5 step at or above `raw` (CH-02). */
function niceStep(raw: number): number {
  if (!(raw > 0)) return 1;
  const pw = Math.pow(10, Math.floor(Math.log10(raw)));
  const f = raw / pw;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * pw;
}

/**
 * 30-Nov-2026 (re-critique): shrink a donut's centre title until it fits the hole (85 % of its diameter). The title's
 * spans carry their own font sizes; each is scaled from its first-seen size, so repeated renders never compound.
 */
export function fitDonutTitle(chart: Chart): void {
  const series = chart.series?.[0] as unknown as { center?: number[] } | undefined;
  const hole = series?.center?.[3] ?? 0;
  const el = (chart.title as unknown as { element?: SVGTextElement } | undefined)?.element;
  if (!hole || !el || typeof el.getBBox !== 'function') return;
  const spans = Array.from(el.querySelectorAll<SVGTSpanElement>('tspan')).filter((t) => !!t.style.fontSize);
  for (const t of spans) {
    t.dataset['wcFs'] ??= t.style.fontSize;
    t.style.fontSize = t.dataset['wcFs']!;
  }
  const width = el.getBBox().width;
  const k = width > 0 ? Math.min(1, (hole * 0.85) / width) : 1;
  if (k >= 1) return;
  for (const t of spans) t.style.fontSize = `${Math.max(9, Math.floor(parseFloat(t.dataset['wcFs']!) * k))}px`;
}
