import type { Options } from 'highcharts';
import { formatMoney, formatMoneyShort, formatNumber, formatPercent, formatPercentagePoints } from '../format/format';
import type { WcChartPalette } from './chart-theme';

/**
 * How a chart's values read: money (₹ / £ per `WC_MARKET`), percent, percentage points or a plain number.
 * `money:<ISO>` is money in another currency (eMACH Insights 26 Nov 2026, a display currency such as `money:USD`):
 * ticks, labels and tooltips then read "USD 1.2M" instead of the market's own currency.
 */
export type WcChartValueFormat = 'money' | 'percent' | 'number' | 'pp' | `money:${string}`;

/** Is this a money format (with or without a currency)? */
export const wcIsMoney = (f: WcChartValueFormat | undefined): boolean => !!f && (f === 'money' || f.startsWith('money:'));

/** The currency a `money:<ISO>` format names (undefined = the market's). */
export const wcMoneyCurrency = (f: WcChartValueFormat): string | undefined => (f.startsWith('money:') ? f.slice(6) || undefined : undefined);

/**
 * One value as text. `axis` is the short form for ticks and data labels (India: ₹4.52 L, ₹1.25 Cr; FD-09); `full`
 * is the exact form for tooltips, tables and screen readers. Null is a dash on axes and `none` in full.
 */
export function wcChartValue(v: number | null | undefined, format: WcChartValueFormat, mode: 'axis' | 'full', none = '—'): string {
  if (v === null || v === undefined || Number.isNaN(v)) return mode === 'axis' ? '—' : none;
  if (wcIsMoney(format)) {
    const currency = wcMoneyCurrency(format);
    return mode === 'axis' ? formatMoneyShort(v, currency) : formatMoney(v, currency ? { currency } : {});
  }
  switch (format) {
    case 'percent':
      return formatPercent(v, mode === 'axis' ? 1 : 2);
    case 'pp':
      return formatPercentagePoints(v, mode === 'axis' ? 1 : 2);
    default:
      return mode === 'axis' ? formatNumber(v) : formatNumber(v, Number.isInteger(v) ? 0 : 2);
  }
}

/**
 * An axis tick: as `wcChartValue(…, 'axis')`, but percent, pp and plain numbers take just the decimals the tick
 * interval needs (0.25 steps read 0.25, 5 steps read 5%), so neighbouring ticks never round to the same text.
 */
export function wcAxisTick(v: number, format: WcChartValueFormat, interval: number | undefined): string {
  if (wcIsMoney(format)) return wcChartValue(v, format, 'axis');
  const step = Math.abs(interval ?? 1) || 1;
  const d = [0, 1, 2].find((k) => Math.abs(Math.round(step * 10 ** k) - step * 10 ** k) < 1e-6) ?? 2;
  if (format === 'percent') return formatPercent(v, d);
  if (format === 'pp') return formatPercentagePoints(v, d);
  return formatNumber(v, d);
}

/** A category-axis label step so at most `max` labels show (Highcharts would otherwise ellipsise unrotated labels). */
export function wcLabelStep(count: number, max: number): number {
  return Math.max(1, Math.ceil(count / Math.max(1, max)));
}

/**
 * 30-Nov-2026 (chart showcase): a category label broken onto lines of at most `maxChars` at word boundaries (HTML
 * `<br>`, escaped), at most `maxLines` lines, the last ending "…" when the name is longer still. The tooltip and the
 * table keep the full name. Used where category labels ran into each other (waterfall, columns and combo on phones).
 */
export function wcWrapLabel(text: string, maxChars: number, maxLines = 3): string {
  const words = String(text).split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    if (!cur) cur = w;
    else if (cur.length + 1 + w.length <= maxChars) cur += ` ${w}`;
    else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    kept[maxLines - 1] = `${kept[maxLines - 1]}…`;
    return kept.map(wcEscapeHtml).join('<br>');
  }
  return lines.map(wcEscapeHtml).join('<br>');
}

/**
 * 30-Nov-2026 (chart showcase): when two or more labels share a lead "X · " (a bridge's "AUM · Previous period",
 * "AUM · Change"), the axis shows what follows it; a label without the lead is shown as given.
 */
export function wcDropSharedLead(cats: readonly string[]): (v: string) => string {
  const leads = cats.map((c) => (c.includes(' · ') ? c.slice(0, c.lastIndexOf(' · ')) : null));
  const first = leads.find((l) => l !== null);
  const shared = first !== undefined && first !== null && leads.filter((l) => l === first).length >= 2 ? `${first} · ` : null;
  return (v: string) => (shared && v.startsWith(shared) ? v.slice(shared.length) : v);
}

/** Characters that fit a category slot of `slotPx` at the 12 px axis font (about 6.5 px a character), at least 6. */
export function wcCharsFor(slotPx: number): number {
  return Math.max(6, Math.floor((slotPx - 8) / 6.5));
}

/**
 * 30-Nov-2026 (chart showcase, one house month style): when every category is a month ("Sep 2025", from
 * `formatMonthYear`), the axis names the year only on the first label shown and where the year changes
 * ("Sep 2025, Nov, Jan 2026, Mar …"), so twelve months fit a phone; tooltips and the table keep "Oct 2025".
 * Returns null when the categories are not a month run.
 */
export function wcMonthRun(cats: readonly string[]): { month: string; year: string }[] | null {
  if (!cats.length) return null;
  const out: { month: string; year: string }[] = [];
  for (const c of cats) {
    const m = /^(\S+) (\d{4}|[٠-٩]{4})$/.exec(String(c));
    if (!m) return null;
    out.push({ month: m[1], year: m[2] });
  }
  return out;
}

/** The axis text of month `pos`, where `prevPos` is the previous label shown (-1 for none; see `wcMonthRun`). */
export function wcMonthTick(run: readonly { month: string; year: string }[], pos: number, prevPos: number): string {
  const cur = run[pos];
  if (!cur) return '';
  const prev = prevPos >= 0 ? run[prevPos] : undefined;
  return !prev || prev.year !== cur.year ? `${cur.month} ${cur.year}` : cur.month;
}

/** HTML-escape a text before it goes into a tooltip (Highcharts renders `useHTML` tooltips as HTML). */
export function wcEscapeHtml(v: string): string {
  return v.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);
}

/**
 * The RM Office tooltip (`chartprovider/columnbarchart`): the category as a small header, then a table of
 * "series: **value**" rows. Here each row leads with a swatch in the series colour and the name stays in ink, so a
 * light palette slot never carries text.
 */
export function wcTooltipHtml(header: string, rows: { name: string; colour: string; value: string }[]): string {
  const body = rows
    .map(
      (r) =>
        `<tr><td style="padding:2px 8px 2px 0"><span style="display:inline-block;width:8px;height:8px;border-radius:2px;margin-right:6px;background:${r.colour}"></span>${wcEscapeHtml(r.name)}:</td>` +
        `<td style="padding:2px 0;text-align:right"><b>${wcEscapeHtml(r.value)}</b></td></tr>`,
    )
    .join('');
  return `<span style="font-size:12px;opacity:.8">${wcEscapeHtml(header)}</span><table>${body}</table>`;
}

export interface WcBaseChartConfig {
  palette: WcChartPalette;
  height: number;
  reducedMotion: boolean;
  /** The chart's long description for screen readers (the accessibility module's `description`). */
  description?: string;
  /** Turn the accessibility module off for a decorative chart (a bullet bar inside a described row). */
  decorative?: boolean;
}

/**
 * The shared options every wc chart starts from (D-012, the RM Office conventions): Lato 12 px Slate 800 axis labels,
 * no chart title (the card has it), no Highcharts legend (the card's HTML legend matches the mark shapes and moves
 * below the plot on phones), credits and exporting off, the accessibility module on with keyboard navigation,
 * animation off under reduced motion, and a white tooltip card in the RM Office layout.
 */
/** The page's direction (the html `dir`, set by the application's locale service). */
export function wcPageRtl(): boolean {
  return globalThis.document?.documentElement?.dir === 'rtl';
}

/**
 * Right-to-left charts (eMACH Insights, 26 Nov 2026: Arabic). Highcharts does not mirror by itself, so a cartesian chart
 * is mirrored here: on a column / line / area chart the category axis runs right to left and the value axis sits on the
 * right; on an inverted (horizontal bar) chart the bars grow from the right and the category labels sit on the right.
 * The legend and tooltip read right to left. Non-cartesian kinds (pie, treemap, sankey, gauge …) keep their geometry
 * and get only the text direction. Numbers are unaffected: they stay left-to-right runs inside the text.
 */
export function wcRtlOptions(o: Options, rtl = wcPageRtl()): Options {
  if (!rtl) return o;
  const inverted = !!(o.chart as { inverted?: boolean } | undefined)?.inverted;
  const types = new Set([(o.chart as { type?: string } | undefined)?.type, ...((o.series ?? []) as { type?: string }[]).map((s) => s.type)].filter(Boolean));
  const cartesian = ![...types].some((t) => ['pie', 'variablepie', 'treemap', 'sunburst', 'sankey', 'gauge', 'solidgauge', 'funnel', 'pyramid', 'heatmap', 'networkgraph', 'dependencywheel', 'item', 'wordcloud'].includes(String(t))) && !(o.chart as { polar?: boolean } | undefined)?.polar;
  const mapAxes = <A>(a: A | A[] | undefined, f: (x: A, i: number) => A): A | A[] | undefined => (Array.isArray(a) ? a.map(f) : a === undefined ? a : f(a, 0));
  const out: Options = {
    ...o,
    legend: { ...(o.legend ?? {}), rtl: true },
    tooltip: { ...(o.tooltip ?? {}), style: { ...((o.tooltip?.style as object) ?? {}), direction: 'rtl' } as never },
  };
  if (!cartesian) return out;
  interface Ax { reversed?: boolean; opposite?: boolean }
  // Category (x) axis: reversed when it runs across the page; on an inverted chart it is vertical, so it moves to the right.
  out.xAxis = mapAxes(o.xAxis as Ax | Ax[] | undefined, (x) => (inverted ? { ...x, opposite: !x.opposite } : { ...x, reversed: !x.reversed })) as Options['xAxis'];
  // Value (y) axis: on the right for a vertical chart; reversed (bars grow right to left) on an inverted one.
  out.yAxis = mapAxes(o.yAxis as Ax | Ax[] | undefined, (y) => (inverted ? { ...y, reversed: !y.reversed } : { ...y, opposite: !y.opposite })) as Options['yAxis'];
  return out;
}

export function wcBaseOptions(c: WcBaseChartConfig): Options {
  const p = c.palette;
  const label = { color: p.text, fontFamily: p.font, fontSize: '12px', fontWeight: '400' };
  const animation = c.reducedMotion ? false : { duration: 400 };
  return {
    chart: { height: c.height, backgroundColor: 'transparent', style: { fontFamily: p.font }, animation, spacing: [8, 16, 8, 4] },
    colors: p.series,
    title: { text: undefined },
    subtitle: { text: undefined },
    credits: { enabled: false },
    exporting: { enabled: false },
    legend: { enabled: false },
    accessibility: c.decorative
      ? { enabled: false }
      : { enabled: true, description: c.description, keyboardNavigation: { enabled: true, focusBorder: { style: { color: p.focus, lineWidth: 2, borderRadius: 3 } } }, landmarkVerbosity: 'one' },
    tooltip: {
      useHTML: true,
      shared: true,
      outside: false,
      backgroundColor: p.tooltipBg,
      borderColor: p.tooltipBorder,
      borderRadius: 4,
      borderWidth: 1,
      shadow: { color: 'rgba(6,30,41,0.08)', offsetX: 0, offsetY: 2, width: 6 },
      style: { color: p.text, fontFamily: p.font, fontSize: '12px' },
      animation: !c.reducedMotion,
    },
    xAxis: {
      lineColor: p.axis,
      tickLength: 0,
      labels: { style: label },
      title: { text: undefined },
      crosshair: { color: p.grid, width: 1 },
    },
    yAxis: {
      gridLineColor: p.grid,
      reversedStacks: false,
      lineWidth: 0,
      labels: { style: label },
      title: { text: undefined },
    },
    plotOptions: {
      series: { animation, connectNulls: false, states: { inactive: { opacity: 0.4 } } },
    },
  };
}
