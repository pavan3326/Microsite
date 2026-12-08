import type { Options, Point } from 'highcharts';
import type { WcChartKind, WcSeries } from './chart-card.component';
import { WcAxisLabels, WcDayValue, WcDistribution, WcFlowLink, WcPointRef, WcTableModel, WcTreeNode, WcXYPoint, wcAlpha, wcBins, wcMix, wcNiceStep, wcQuartiles } from './chart-data';
import { WcChartValueFormat, wcAxisTick, wcCharsFor, wcChartValue, wcEscapeHtml, wcMonthRun, wcMonthTick, wcTooltipHtml, wcWrapLabel } from './chart-options';
import type { WcChartPalette } from './chart-theme';
import { formatDate, formatMonthShort, formatMonthYear } from '../format/format';

/**
 * Chart gallery (26 Nov 2026): the Highcharts options, table view and screen-reader rows of the kinds added to
 * `wc-chart-card` — pie, treemap, sunburst, sankey, heatmap, calendar-heatmap, cohort, funnel, gauge, scatter, bubble,
 * radar, histogram, boxplot, combo and pareto (small-multiples and sparkline-table are HTML layouts in the card).
 *
 * Every builder starts from the card's shared base (Symphony palette from `chart-theme.ts`, Lato, the accessibility
 * module with keyboard navigation, no animation) and gives each point a stable `custom.key` and a `className` of
 * `wc-pt-sel` / `wc-pt-dim`, so a host can select and cross-filter on any kind. Colours are the resolved palette tokens
 * only: categorical slots in fixed order, one-hue sequential ramps (`wcMix` towards the surface) for magnitude and order.
 * Nulls stay null: a heatmap cell with no value is drawn as "no data" (the track colour), never as zero, and a part with
 * no value is left out of a part-of-whole form and counted in the card's footnote.
 */

type Obj = Record<string, unknown>;

export interface WcKindContext {
  readonly kind: WcChartKind;
  readonly title: string;
  readonly categories: readonly string[];
  readonly series: readonly WcSeries[];
  readonly nodes: readonly WcTreeNode[];
  readonly links: readonly WcFlowLink[];
  readonly points: readonly WcXYPoint[];
  readonly days: readonly WcDayValue[];
  readonly distributions: readonly WcDistribution[];
  readonly target: number | null;
  readonly axis: WcAxisLabels;
  readonly formats: { readonly x?: WcChartValueFormat; readonly y2?: WcChartValueFormat; readonly z?: WcChartValueFormat };
  readonly fmt: WcChartValueFormat;
  readonly p: WcChartPalette;
  readonly pal: readonly string[];
  readonly base: Options;
  readonly xs: boolean;
  readonly height: number;
  /** 30-Nov-2026 (chart showcase): the card's width in px (0 or absent until measured), for label room and cell size. */
  readonly width?: number;
  readonly locale: string;
  readonly t: (key: string, params?: Record<string, unknown>) => string;
  readonly classOf: (key: string) => string;
  readonly onClick: (ref: WcPointRef) => void;
}

const SEQ_LIGHT = 0.9;

/** The value text in a given format: short for axes and labels, full for tooltips, tables and screen readers. */
const val = (c: WcKindContext, v: number | null | undefined, fmt: WcChartValueFormat = c.fmt, mode: 'axis' | 'full' = 'full') => wcChartValue(v, fmt, mode, c.t('wc.chartCard.noValue'));
const pct = (v: number | null) => wcChartValue(v, 'percent', 'full');

/** A value axis in a format, with an optional title (the axis titles say what a measure axis is). */
function valueAxis(c: WcKindContext, fmt: WcChartValueFormat, title?: string, extra: Obj = {}): Obj {
  const y = c.base.yAxis as Obj & { labels: Obj };
  return {
    ...y,
    title: title ? { text: title, style: { color: c.p.text, fontSize: '12px', fontWeight: '700' } } : { text: undefined },
    labels: {
      ...y.labels,
      style: { ...((y.labels['style'] as Obj) ?? {}), textOverflow: 'none', whiteSpace: 'nowrap' },
      formatter(this: { value: number; axis: { tickPositions?: number[] } }) {
        const tp = this.axis.tickPositions ?? [];
        return wcAxisTick(Number(this.value), fmt, tp.length > 1 ? tp[1] - tp[0] : undefined);
      },
    },
    ...extra,
  };
}

/** Click and keyboard (Enter on a focused point) report the point's key; the key comes from `custom.key`. */
function events(c: WcKindContext, nameOf?: (pt: Point) => string, valueOf?: (pt: Point) => number | null): Obj {
  return {
    cursor: 'pointer',
    point: {
      events: {
        click(this: Point) {
          const custom = (this.options as { custom?: { key?: string } }).custom;
          const key = custom?.key ?? String(this.name ?? this.category ?? this.index);
          c.onClick({ key, name: nameOf ? nameOf(this) : key, value: valueOf ? valueOf(this) : (this.y ?? null), series: this.series.name });
        },
      },
    },
  };
}

const pointOf = (c: WcKindContext, key: string, o: Obj): Obj => ({ ...o, custom: { key }, className: c.classOf(key) || undefined });

function tooltip(c: WcKindContext, html: (pt: Point) => string): Obj {
  return { ...c.base.tooltip, shared: false, formatter(this: Point) { return html(this); } };
}

/** A single-hue ramp for magnitude: the first palette slot, from nearly the surface to full. */
function ramp(c: WcKindContext): { minColor: string; maxColor: string } {
  return { minColor: wcMix(c.pal[0] ?? c.p.ink, c.p.surface, SEQ_LIGHT), maxColor: c.pal[0] ?? c.p.ink };
}

/** The Highcharts colour-scale legend (heatmap kinds only): right of the plot, under it on phones. */
function scaleLegend(c: WcKindContext): Obj {
  const label = { color: c.p.text, fontSize: '12px', fontWeight: '400' };
  return c.xs
    ? { enabled: true, align: 'center', verticalAlign: 'bottom', layout: 'horizontal', symbolWidth: 220, itemStyle: label, margin: 8 }
    : { enabled: true, align: 'right', verticalAlign: 'middle', layout: 'vertical', symbolHeight: Math.max(80, c.height - 90), itemStyle: label };
}

function colourAxis(c: WcKindContext, fmt: WcChartValueFormat, values: readonly (number | null)[]): Obj {
  const nums = values.filter((v): v is number => v !== null);
  // A cohort's retention sits close to 100%: its scale spans the data (the legend says where it starts); others from 0.
  const min = c.kind === 'cohort' && nums.length ? Math.floor(Math.min(...nums) / 5) * 5 : Math.min(0, ...nums);
  return {
    ...ramp(c),
    min,
    tickPixelInterval: c.xs ? 110 : 72,
    // 30-Nov-2026 (chart showcase): money ticks are wide ("AED 200MAED 300M" collided under a phone's heatmap): on a
    // phone the scale takes whole steps of about half its range, three labels at most (0, AED 200M, AED 400M).
    ...(c.xs && nums.length ? { tickInterval: wcNiceStep((Math.max(...nums) - min || 1) / 2) } : {}),
    labels: { style: { color: c.p.text, fontSize: '12px', textOverflow: 'none', whiteSpace: 'nowrap' }, formatter(this: { value: number }) { return wcChartValue(this.value, fmt, 'axis'); } },
  };
}

/**
 * 30-Nov-2026 (chart showcase): category labels that never run into each other: a month run names the year only where
 * it changes (house style), any other name wraps onto up to three lines in the room its slot has (the card's width less
 * `reserved` px of axes, shared by the labels shown). Before the card is measured the names show as given.
 */
function wrappedLabels(c: WcKindContext, cats: readonly string[], step: number, reserved: number): Obj {
  const base = (c.base.xAxis as Obj)['labels'] as Obj;
  const run = wcMonthRun(cats);
  const room = (c.width ?? 0) > 0 ? (((c.width ?? 0) - reserved) / Math.max(1, cats.length)) * step : 0;
  return {
    ...base,
    rotation: 0,
    autoRotation: false,
    step,
    style: { ...((base['style'] as Obj) ?? {}), textOverflow: 'none', whiteSpace: 'nowrap' },
    formatter(this: { pos: number; value: unknown }) {
      if (run) return wcMonthTick(run, this.pos, this.pos - step);
      const v = String(this.value);
      return room > 0 ? wcWrapLabel(v, wcCharsFor(room)) : wcEscapeHtml(v);
    },
  };
}

// ------------------------------------------------------------------ the options per kind

export function wcKindOptions(c: WcKindContext): Options {
  const b = c.base as Obj;
  const done = (o: Obj): Options => ({ ...b, ...o }) as unknown as Options;
  switch (c.kind) {
    case 'pie': {
      const s = c.series[0];
      const sum = (s?.data ?? []).reduce<number>((n, v) => n + (v ?? 0), 0);
      return done({
        chart: { ...(b['chart'] as Obj), type: 'pie' },
        tooltip: tooltip(c, (pt) => wcTooltipHtml(s?.name ?? '', [{ name: String(pt.name), colour: String(pt.color), value: `${val(c, pt.y)}${sum > 0 && c.fmt !== 'percent' ? ` (${wcChartValue(((pt.y ?? 0) / sum) * 100, 'percent', 'axis')})` : ''}` }])),
        series: [
          {
            type: 'pie',
            name: s?.name ?? '',
            size: '92%',
            borderColor: c.p.surface,
            borderWidth: 2,
            dataLabels: { enabled: false },
            ...events(c),
            data: (s?.data ?? []).map((v, i) => (v === null ? null : pointOf(c, c.categories[i] ?? String(i), { name: c.categories[i], y: v, color: c.pal[i] }))).filter((x) => x !== null),
          },
        ],
      });
    }
    case 'treemap':
    case 'sunburst':
      return hierarchyOptions(c, done);
    case 'sankey':
      return sankeyOptions(c, done);
    case 'heatmap':
    case 'cohort':
      return heatmapOptions(c, done);
    case 'calendar-heatmap':
      return calendarOptions(c, done);
    case 'funnel':
      return funnelOptions(c, done);
    case 'gauge':
      return gaugeOptions(c, done);
    case 'scatter':
    case 'bubble':
      return scatterOptions(c, done);
    case 'radar':
      return radarOptions(c, done);
    case 'histogram':
      return histogramOptions(c, done);
    case 'boxplot':
      return boxplotOptions(c, done);
    case 'combo':
      return comboOptions(c, done);
    case 'pareto':
      return paretoOptions(c, done);
    default:
      return done({});
  }
}

/** The top-level ancestor of every node (a node's colour is its top-level node's palette slot). */
function topOf(nodes: readonly WcTreeNode[]): Map<string, string> {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const out = new Map<string, string>();
  for (const n of nodes) {
    let cur: WcTreeNode | undefined = n;
    let guard = 0;
    while (cur?.parent && byId.has(cur.parent) && guard++ < 20) cur = byId.get(cur.parent);
    out.set(n.id, cur?.id ?? n.id);
  }
  return out;
}

export function wcTopNodes(nodes: readonly WcTreeNode[]): WcTreeNode[] {
  const ids = new Set(nodes.map((n) => n.id));
  return nodes.filter((n) => !n.parent || !ids.has(n.parent));
}

/** Leaf values summed up to every node. */
export function wcNodeTotals(nodes: readonly WcTreeNode[]): Map<string, number> {
  const kids = new Map<string, WcTreeNode[]>();
  for (const n of nodes) if (n.parent) (kids.get(n.parent) ?? kids.set(n.parent, []).get(n.parent)!).push(n);
  const memo = new Map<string, number>();
  const total = (n: WcTreeNode, depth = 0): number => {
    if (memo.has(n.id)) return memo.get(n.id)!;
    const ch = kids.get(n.id) ?? [];
    const v = ch.length && depth < 20 ? ch.reduce((s, k) => s + total(k, depth + 1), 0) : (n.value ?? 0);
    memo.set(n.id, v);
    return v;
  };
  for (const n of nodes) total(n);
  return memo;
}

function hierarchyOptions(c: WcKindContext, done: (o: Obj) => Options): Options {
  const tops = wcTopNodes(c.nodes);
  const slot = new Map(tops.map((n, i) => [n.id, i]));
  const top = topOf(c.nodes);
  const totals = wcNodeTotals(c.nodes);
  const grand = tops.reduce((s, n) => s + (totals.get(n.id) ?? 0), 0);
  const colourOf = (n: WcTreeNode) => {
    const i = slot.get(top.get(n.id) ?? n.id) ?? 0;
    return i < 8 ? (c.pal[i] ?? c.p.other) : c.p.other;
  };
  const byId = new Map(c.nodes.map((n) => [n.id, n]));
  const path = (id: string): string => {
    const out: string[] = [];
    let cur = byId.get(id);
    let guard = 0;
    while (cur && guard++ < 20) {
      out.unshift(cur.name);
      cur = cur.parent ? byId.get(cur.parent) : undefined;
    }
    return out.join(' › ');
  };
  const tip = tooltip(c, (pt) => {
    const id = String((pt.options as { id?: string }).id ?? '');
    const v = totals.get(id) ?? null;
    return wcTooltipHtml(path(id), [{ name: c.series[0]?.name || c.title, colour: String(pt.color), value: `${val(c, v)}${grand > 0 ? ` (${wcChartValue(((v ?? 0) / grand) * 100, 'percent', 'axis')})` : ''}` }]);
  });
  const label = { color: 'contrast', textOutline: 'none', fontWeight: '400', fontSize: '12px', textOverflow: 'ellipsis' };
  const clickName = (pt: Point) => path(String((pt.options as { id?: string }).id ?? ''));
  const clickValue = (pt: Point) => totals.get(String((pt.options as { id?: string }).id ?? '')) ?? null;
  const usable = c.nodes.filter((n) => (totals.get(n.id) ?? 0) > 0);
  if (c.kind === 'treemap') {
    return done({
      tooltip: tip,
      series: [
        {
          type: 'treemap',
          name: c.series[0]?.name || c.title,
          layoutAlgorithm: 'squarified',
          allowTraversingTree: true,
          levelIsConstant: false,
          animationLimit: 0,
          borderColor: c.p.surface,
          borderWidth: 2,
          ...events(c, clickName, clickValue),
          breadcrumbs: { showFullPath: true, style: { color: c.p.text }, buttonTheme: { style: { color: c.p.text } } },
          dataLabels: { enabled: true, style: label },
          levels: [
            { level: 1, borderWidth: 3, borderColor: c.p.surface, dataLabels: { enabled: true, style: { ...label, fontWeight: '700' } } },
            { level: 2, borderWidth: 1, dataLabels: { enabled: false } },
          ],
          data: usable.map((n) => pointOf(c, n.id, { id: n.id, parent: n.parent && byId.has(n.parent) ? n.parent : undefined, name: n.name, value: n.value ?? undefined, color: colourOf(n) })),
        },
      ],
    });
  }
  const ROOT = '__root';
  return done({
    tooltip: tip,
    series: [
      {
        type: 'sunburst',
        name: c.series[0]?.name || c.title,
        allowTraversingTree: true,
        borderColor: c.p.surface,
        borderWidth: 2,
        size: '100%',
        ...events(c, clickName, clickValue),
        breadcrumbs: { showFullPath: true, style: { color: c.p.text }, buttonTheme: { style: { color: c.p.text } } },
        // A label only where the wedge has room for it (no "Alter…" slivers); every wedge is in the tooltip and table.
        // Phones: no wedge labels at all (the legend names the rings' colours; the tooltip and table every wedge).
        dataLabels: { enabled: !c.xs, style: label, rotationMode: 'circular', filter: { property: 'outerArcLength', operator: '>', value: 72 } },
        levels: [
          { level: 1, levelIsConstant: false, dataLabels: { enabled: false } },
          { level: 2, dataLabels: { enabled: !c.xs, style: { ...label, fontWeight: '700' }, filter: { property: 'outerArcLength', operator: '>', value: 72 } } },
          // Deeper rings are labelled once zoomed in (a click on a wedge), never as cut-off slivers.
          { level: 3, colorVariation: { key: 'brightness', to: 0.3 }, dataLabels: { enabled: false } },
        ],
        data: [
          { id: ROOT, parent: '', name: c.series[0]?.name || c.title, color: c.p.surface },
          ...usable.map((n) => pointOf(c, n.id, { id: n.id, parent: n.parent && byId.has(n.parent) ? n.parent : ROOT, name: n.name, value: n.value ?? undefined, color: colourOf(n) })),
        ],
      },
    ],
  });
}

/** A sankey node's label: the from / to labels a host gave, else the id. */
export function wcFlowNames(links: readonly WcFlowLink[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const l of links) {
    out.set(l.from, l.fromLabel ?? out.get(l.from) ?? l.from);
    out.set(l.to, l.toLabel ?? out.get(l.to) ?? l.to);
  }
  return out;
}

function sankeyOptions(c: WcKindContext, done: (o: Obj) => Options): Options {
  const names = wcFlowNames(c.links);
  // One colour per entity name, in first-seen order: "Equity" keeps its hue on both sides of a switch.
  const order: string[] = [];
  for (const n of names.values()) if (!order.includes(n)) order.push(n);
  const colour = (name: string) => {
    const i = order.indexOf(name);
    return i < 8 ? (c.pal[i] ?? c.p.other) : c.p.other;
  };
  const used = c.links.filter((l) => l.value !== null && l.value > 0);
  const nodeIds = [...new Set(used.flatMap((l) => [l.from, l.to]))];
  const linkKey = (l: WcFlowLink) => `${names.get(l.from)} → ${names.get(l.to)}`;
  return done({
    tooltip: tooltip(c, (pt) => {
      const o = pt.options as { from?: string; to?: string; weight?: number; id?: string };
      const node = (pt as Point & { isNode?: boolean }).isNode;
      if (node) return wcTooltipHtml(String(pt.name), [{ name: c.series[0]?.name || c.title, colour: String(pt.color), value: val(c, (pt as Point & { sum?: number }).sum ?? null) }]);
      return wcTooltipHtml(`${names.get(o.from ?? '')} → ${names.get(o.to ?? '')}`, [{ name: c.series[0]?.name || c.title, colour: String(pt.color), value: val(c, o.weight ?? null) }]);
    }),
    series: [
      {
        type: 'sankey',
        name: c.series[0]?.name || c.title,
        keys: ['from', 'to', 'weight'],
        nodeWidth: 12,
        nodePadding: c.xs ? 8 : 12,
        linkOpacity: 0.35,
        borderColor: c.p.surface,
        borderWidth: 0,
        minLinkWidth: 1,
        ...events(
          c,
          (pt) => ((pt as Point & { isNode?: boolean }).isNode ? String(pt.name) : `${names.get(String((pt.options as { from?: string }).from))} → ${names.get(String((pt.options as { to?: string }).to))}`),
          (pt) => ((pt as Point & { isNode?: boolean }).isNode ? ((pt as Point & { sum?: number }).sum ?? null) : ((pt.options as { weight?: number }).weight ?? null)),
        ),
        // Long names wrap within a column's width instead of running across the links or off the chart.
        dataLabels: { style: { color: c.p.ink, textOutline: `2px ${c.p.surface}`, fontWeight: '400', fontSize: '12px', textOverflow: 'none', whiteSpace: 'normal', width: c.xs ? '96px' : '180px' }, nodeFormat: '{point.name}' },
        nodes: nodeIds.map((id) => ({ id, name: names.get(id) ?? id, color: colour(names.get(id) ?? id), custom: { key: names.get(id) ?? id }, className: c.classOf(names.get(id) ?? id) || undefined })),
        data: used.map((l) => pointOf(c, linkKey(l), { from: l.from, to: l.to, weight: l.value })),
      },
    ],
  });
}

function heatmapOptions(c: WcKindContext, done: (o: Obj) => Options): Options {
  const rows = c.series.map((s) => s.name);
  const cells: Obj[] = [];
  const all: (number | null)[] = [];
  c.series.forEach((s, y) =>
    c.categories.forEach((cat, x) => {
      const v = s.data[x] ?? null;
      all.push(v);
      if (v === null && c.kind === 'cohort') return;
      cells.push(pointOf(c, `${s.name} · ${cat}`, { x, y, value: v }));
    }),
  );
  const cohort = c.kind === 'cohort';
  // 30-Nov-2026 (chart showcase): a value label only where it fits its cell ("AED 241.1M" ran across five narrow cells at
  // 390 px); the colour scale, tooltip and table still carry every value.
  const cellPx = (c.width ?? 0) > 0 ? ((c.width ?? 0) - (c.xs ? 150 : 300)) / Math.max(1, c.categories.length) : Infinity;
  const widest = Math.max(0, ...all.map((v) => (v === null ? 0 : wcChartValue(v, c.fmt, 'axis').length)));
  const showLabels = cells.length <= (c.xs ? 30 : 72) && cellPx >= widest * 6.5 + 8;
  const fmt = c.fmt;
  return done({
    chart: { ...(c.base.chart as Obj), type: 'heatmap', spacing: [8, 8, 8, 4] },
    legend: scaleLegend(c),
    colorAxis: colourAxis(c, fmt, all),
    xAxis: { ...(c.base.xAxis as Obj), categories: [...c.categories], crosshair: false, lineWidth: 0, title: c.axis.x ? { text: c.axis.x, style: { color: c.p.text } } : { text: undefined } },
    yAxis: { ...(c.base.yAxis as Obj), categories: rows, reversed: true, gridLineWidth: 0, title: c.axis.y ? { text: c.axis.y, style: { color: c.p.text } } : { text: undefined } },
    tooltip: tooltip(c, (pt) => {
      const o = pt.options as { x: number; y: number; value: number | null };
      return wcTooltipHtml(`${rows[o.y]} · ${c.categories[o.x]}`, [{ name: c.series[0] ? c.title : '', colour: String(pt.color), value: val(c, o.value) }]);
    }),
    series: [
      {
        type: 'heatmap',
        name: c.title,
        borderColor: c.p.surface,
        borderWidth: 2,
        // A missing cell: "no data" (the track colour) on a heatmap, nothing at all on a cohort (the month has not happened).
        nullColor: cohort ? 'transparent' : c.p.track,
        ...events(c, (pt) => String((pt.options as { custom?: { key?: string } }).custom?.key ?? ''), (pt) => (pt.options as { value?: number | null }).value ?? null),
        dataLabels: {
          enabled: showLabels,
          style: { color: 'contrast', textOutline: 'none', fontWeight: '400', fontSize: '11px' },
          formatter(this: Point & { value?: number | null }) {
            return this.value === null || this.value === undefined ? '' : wcChartValue(this.value, fmt, 'axis');
          },
        },
        data: cells,
      },
    ],
  });
}

/**
 * The calendar grid: weeks as columns (Monday first), weekdays as rows, from the 1st of the first month with data to the
 * last day of the last month with data. Every day inside those months has a cell; a day with no value is a "no data"
 * cell (value null, drawn in the track colour), never zero. Days of the neighbouring months that fall in the first or
 * last week are left out, so each month starts and ends where it does.
 *
 * 30-Nov-2026 (chart showcase, SHOW-5): the grid ran only from the first to the last day given, so three order days
 * (2, 5 and 7 Sep) drew two stretched columns with the Monday and Tuesday of the first week missing (the rows looked
 * offset) under a single "Sept" label. It now spans whole months; `months` says where each month's label goes.
 */
export function wcCalendarCells(days: readonly WcDayValue[]): {
  weeks: string[];
  cells: { date: string; x: number; y: number; value: number | null }[];
  months: { x: number; iso: string }[];
} {
  const sorted = [...days].filter((d) => /^\d{4}-\d{2}-\d{2}/.test(d.date)).sort((a, b) => a.date.localeCompare(b.date));
  if (!sorted.length) return { weeks: [], cells: [], months: [] };
  const byDate = new Map(sorted.map((d) => [d.date.slice(0, 10), d.value]));
  const f = sorted[0].date;
  const l = sorted[sorted.length - 1].date;
  const first = new Date(Date.UTC(Number(f.slice(0, 4)), Number(f.slice(5, 7)) - 1, 1));
  const last = new Date(Date.UTC(Number(l.slice(0, 4)), Number(l.slice(5, 7)), 0));
  const start = new Date(first);
  start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7));
  const cells: { date: string; x: number; y: number; value: number | null }[] = [];
  const weeks: string[] = [];
  const months: { x: number; iso: string }[] = [];
  for (let d = new Date(start), i = 0; d <= last; d.setUTCDate(d.getUTCDate() + 1), i++) {
    const iso = d.toISOString().slice(0, 10);
    const x = Math.floor(i / 7);
    if (i % 7 === 0) weeks.push(iso);
    if (d < first) continue;
    if (d.getUTCDate() === 1) months.push({ x, iso: iso.slice(0, 7) });
    cells.push({ date: iso, x, y: i % 7, value: byDate.has(iso) ? (byDate.get(iso) ?? null) : null });
  }
  return { weeks, cells, months };
}

/** A day in the house style with its weekday: "Wed 2 Sep 2026" (tooltip and table of the calendar). */
function dayText(c: WcKindContext, iso: string): string {
  const weekday = new Intl.DateTimeFormat(c.locale, { weekday: 'short', timeZone: 'UTC' }).format(new Date(`${iso.slice(0, 10)}T00:00:00Z`));
  return `${weekday} ${formatDate(iso.slice(0, 10))}`;
}

function calendarOptions(c: WcKindContext, done: (o: Obj) => Options): Options {
  const { weeks, cells, months } = wcCalendarCells(c.days);
  const dayName = new Intl.DateTimeFormat(c.locale, { weekday: 'short', timeZone: 'UTC' });
  // 2024-01-01 was a Monday.
  const weekdays = Array.from({ length: 7 }, (_, i) => dayName.format(new Date(Date.UTC(2024, 0, 1 + i))));
  // A month is named over the week its 1st falls in, the year on the first label and where it changes (house style).
  const labelAt = new Map<number, string>();
  let year = '';
  for (const m of months) {
    const y = m.iso.slice(0, 4);
    labelAt.set(m.x, y !== year ? formatMonthYear(m.iso) : formatMonthShort(Number(m.iso.slice(5, 7))));
    year = y;
  }
  // Square-ish cells: a short span keeps its cells about as wide as they are tall and leaves the rest of the plot
  // empty, instead of stretching three weeks across the card. The plot's width is the card's less the legend.
  const legendW = c.xs ? 0 : 120;
  const plotW = (c.width ?? 0) > 0 ? (c.width ?? 0) - 40 - 44 - legendW : 0;
  const rowH = (c.height - (c.xs ? 90 : 40)) / 7;
  const fit = plotW > 0 ? Math.floor(plotW / Math.max(12, rowH * 1.25)) : 0;
  const cols = Math.max(weeks.length, fit);
  const fmt = c.fmt;
  const xLabels = (c.base.xAxis as Obj)['labels'] as Obj;
  return done({
    chart: { ...(c.base.chart as Obj), type: 'heatmap', spacing: [8, 8, 8, 4] },
    legend: scaleLegend(c),
    colorAxis: colourAxis(c, fmt, cells.map((x) => x.value)),
    xAxis: {
      ...(c.base.xAxis as Obj),
      categories: weeks,
      min: 0,
      max: cols - 1,
      crosshair: false,
      lineWidth: 0,
      gridLineWidth: 0,
      labels: {
        ...xLabels,
        step: 1,
        autoRotation: false,
        align: 'left',
        overflow: 'allow',
        style: { ...((xLabels['style'] as Obj) ?? {}), textOverflow: 'none', whiteSpace: 'nowrap' },
        formatter(this: { pos: number }) {
          return labelAt.get(this.pos) ?? '';
        },
      },
    },
    yAxis: { ...(c.base.yAxis as Obj), categories: weekdays, reversed: true, gridLineWidth: 0, min: 0, max: 6 },
    tooltip: tooltip(c, (pt) => {
      const o = pt.options as { custom?: { key?: string }; value: number | null };
      const iso = o.custom?.key ?? '';
      return wcTooltipHtml(iso ? dayText(c, iso) : '', [{ name: c.series[0]?.name || c.title, colour: String(pt.color), value: val(c, o.value) }]);
    }),
    series: [
      {
        type: 'heatmap',
        name: c.series[0]?.name || c.title,
        borderColor: c.p.surface,
        borderWidth: 2,
        nullColor: c.p.track,
        colsize: 1,
        ...events(c, (pt) => String((pt.options as { custom?: { key?: string } }).custom?.key ?? ''), (pt) => (pt.options as { value?: number | null }).value ?? null),
        data: cells.map((x) => pointOf(c, x.date, { x: x.x, y: x.y, value: x.value })),
      },
    ],
  });
}

/** Funnel stages: the categories with the first series, or one measure per stage (`series[i].data[0]`). */
export function wcFunnelStages(categories: readonly string[], series: readonly WcSeries[]): { name: string; value: number | null }[] {
  if (series.length > 1) return series.map((s) => ({ name: s.name, value: s.data[0] ?? null }));
  return categories.map((cat, i) => ({ name: cat, value: series[0]?.data[i] ?? null }));
}

function funnelOptions(c: WcKindContext, done: (o: Obj) => Options): Options {
  const stages = wcFunnelStages(c.categories, c.series);
  const first = stages.find((s) => s.value !== null)?.value ?? null;
  const n = stages.length;
  const short = (v: number | null) => val(c, v, c.fmt, 'axis');
  // 4-Dec-2026 (dashboard sweep: "Customers holding Shariah-compliant produc" was cut at a half-width tile's edge): the
  // stage labels wrap within the room right of the funnel once the card's width is known, instead of a fixed 260 px
  // that ran past the card. The tooltip still names the stage in full.
  const labelWidth = c.width ? Math.max(90, Math.min(c.xs ? 110 : 260, Math.floor(c.width * (c.xs ? 0.36 : 0.42)) - 28)) : c.xs ? 110 : 260;
  return done({
    chart: { ...(c.base.chart as Obj), type: 'funnel', spacing: [8, 8, 8, 8] },
    tooltip: tooltip(c, (pt) => wcTooltipHtml(String(pt.name), [{ name: c.series[0]?.name || c.title, colour: String(pt.color), value: `${val(c, pt.y)}${first ? ` (${wcChartValue(((pt.y ?? 0) / first) * 100, 'percent', 'axis')})` : ''}` }])),
    series: [
      {
        type: 'funnel',
        name: c.series[0]?.name || c.title,
        neckWidth: '30%',
        neckHeight: '0%',
        width: c.xs ? '64%' : '56%',
        // 01-Dec-2026 (release gate): room under the last stage so its label is not clipped.
        height: '88%',
        center: c.xs ? ['32%', '46%'] : ['30%', '46%'],
        borderColor: c.p.surface,
        borderWidth: 2,
        ...events(c),
        dataLabels: {
          enabled: true,
          softConnector: false,
          connectorColor: c.p.axis,
          distance: 12,
          crop: false,
          overflow: 'allow',
          style: { color: c.p.text, textOutline: 'none', fontWeight: '400', fontSize: '12px', textOverflow: 'none', width: labelWidth },
          formatter(this: Point) {
            const share = first && this.y !== null && this.y !== undefined ? ` · ${wcChartValue((this.y / first) * 100, 'percent', 'axis')}` : '';
            return `<b>${String(this.name).replace(/[<>&]/g, '')}</b><br>${short(this.y ?? null)}${share}`;
          },
        },
        // Ordered stages: one hue, darkest first (the ordinal ramp), never a categorical rainbow.
        data: stages.filter((s) => s.value !== null).map((s, i) => pointOf(c, s.name, { name: s.name, y: s.value, color: wcMix(c.pal[0] ?? c.p.ink, c.p.surface, n > 1 ? (i / (n - 1)) * 0.55 : 0) })),
      },
    ],
  });
}

/** Gauge value and target: one % measure against 100%, or an actual (series 0) against a target (series 1 / `target`). */
export function wcGaugeValues(c: { series: readonly WcSeries[]; target: number | null; fmt: WcChartValueFormat }): { value: number | null; target: number | null } {
  const value = c.series[0]?.data[0] ?? null;
  const target = c.target ?? c.series[1]?.data[0] ?? (c.fmt === 'percent' ? 100 : null);
  return { value, target };
}

function gaugeOptions(c: WcKindContext, done: (o: Obj) => Options): Options {
  const { value, target } = wcGaugeValues(c);
  const top = Math.max(value ?? 0, target ?? 0) * 1.15 || 1;
  const step = wcNiceStep(top / 4);
  const max = Math.ceil(top / step) * step;
  const of = value !== null && target ? (value / target) * 100 : null;
  const label = c.t(of === null ? 'wc.chartCard.gauge.noTarget' : 'wc.chartCard.gauge.ofTarget', { pct: pct(of), target: val(c, target, c.fmt, 'axis') });
  return done({
    chart: { ...(c.base.chart as Obj), type: 'solidgauge', spacing: [8, 8, 8, 8] },
    // 30-Nov-2026 (chart showcase, SHOW-7): on a narrow desktop card the 140% arc ran past the sides, cutting the "0" and
    // "150" end labels to "1"; the arc now keeps to the card's width (120% when the card is narrower than 520 px).
    pane: { center: ['50%', '78%'], size: c.xs || ((c.width ?? 0) > 0 && (c.width ?? 0) < 520) ? '120%' : '140%', startAngle: -90, endAngle: 90, background: [{ innerRadius: '64%', outerRadius: '100%', shape: 'arc', backgroundColor: c.p.track, borderWidth: 0 }] },
    tooltip: { enabled: false },
    yAxis: {
      min: 0,
      max,
      lineWidth: 0,
      tickWidth: 0,
      minorTickInterval: null,
      tickPositions: [0, max],
      labels: { y: 16, distance: -12, style: { color: c.p.text, fontSize: '12px' }, formatter(this: { value: number }) { return wcChartValue(this.value, c.fmt, 'axis'); } },
      stops: [[1, c.pal[0] ?? c.p.ink]],
      plotLines: target !== null ? [{ value: target, color: c.p.ink, width: 3, zIndex: 6, label: { text: c.t('wc.chartCard.gauge.target', { target: val(c, target, c.fmt, 'axis') }), align: 'right', x: 10, y: -14, style: { color: c.p.text, fontSize: '12px', textOutline: `2px ${c.p.surface}` } } }] : [],
    },
    plotOptions: { ...(c.base.plotOptions as Obj), solidgauge: { innerRadius: '64%', rounded: false, dataLabels: { y: -36, borderWidth: 0, useHTML: true } } },
    series: [
      {
        type: 'solidgauge',
        name: c.series[0]?.name || c.title,
        ...events(c),
        dataLabels: {
          formatter() {
            const v = val(c, value, c.fmt, 'axis').replace(/[<>&]/g, '');
            return `<div style="text-align:center;font-family:inherit"><div style="font-size:24px;font-weight:700;color:${c.p.ink}">${v}</div><div style="font-size:12px;color:${c.p.text}">${label.replace(/[<>&]/g, '')}</div></div>`;
          },
        },
        data: value === null ? [] : [pointOf(c, c.series[0]?.name || c.title, { y: value, color: c.pal[0] })],
      },
    ],
  });
}

function scatterOptions(c: WcKindContext, done: (o: Obj) => Options): Options {
  const bubble = c.kind === 'bubble';
  const pts = c.points.filter((p) => p.x !== null && p.y !== null && (!bubble || (p.z ?? null) !== null));
  const fx = c.formats.x ?? 'number';
  const fz = c.formats.z ?? 'number';
  // Selective direct labels: the three largest (by size on a bubble, by y on a scatter); the rest by tooltip and table.
  const rank = [...pts].sort((a, b) => ((bubble ? b.z : b.y) ?? 0) - ((bubble ? a.z : a.y) ?? 0)).slice(0, 3).map((p) => p.name);
  // The x axis is a measure axis: the value-axis formatter in its own format, labels never ellipsised (wide money ticks spaced).
  const xBase = valueAxis(c, fx, c.axis.x);
  const xAxis = { ...xBase, gridLineWidth: 1, gridLineColor: c.p.grid, crosshair: false, lineColor: c.p.axis, lineWidth: 1, tickLength: 0, tickPixelInterval: c.xs ? 90 : 130, labels: { ...(xBase['labels'] as Obj), overflow: 'justify', style: { ...((xBase['labels'] as Obj)['style'] as Obj), textOverflow: 'none', whiteSpace: 'nowrap' } } };
  return done({
    chart: { ...(c.base.chart as Obj), type: bubble ? 'bubble' : 'scatter', zooming: { type: undefined } },
    xAxis,
    yAxis: valueAxis(c, c.fmt, c.axis.y),
    tooltip: tooltip(c, (pt) => {
      const o = pt.options as { x: number; y: number; z?: number; name?: string };
      const rows = [
        { name: c.axis.x ?? 'x', colour: String(pt.color), value: val(c, o.x, fx) },
        { name: c.axis.y ?? 'y', colour: String(pt.color), value: val(c, o.y) },
        ...(bubble ? [{ name: c.axis.z ?? 'z', colour: String(pt.color), value: val(c, o.z ?? null, fz) }] : []),
      ];
      return wcTooltipHtml(o.name ?? '', rows);
    }),
    series: [
      {
        type: bubble ? 'bubble' : 'scatter',
        name: c.series[0]?.name || c.title,
        color: bubble ? wcAlpha(c.pal[0] ?? c.p.ink, 0.6) : c.pal[0],
        marker: { radius: 5, lineWidth: 2, lineColor: c.p.surface, symbol: 'circle', fillOpacity: bubble ? 0.6 : 1 },
        minSize: 8,
        maxSize: c.xs ? '16%' : '14%',
        stickyTracking: false,
        findNearestPointBy: 'xy',
        ...events(c),
        // Phones: no direct labels (no room for names beside the points); the tooltip and the table carry them.
        dataLabels: {
          enabled: !c.xs,
          allowOverlap: false,
          crop: false,
          overflow: 'justify',
          style: { color: c.p.text, textOutline: 'none', fontWeight: '400', fontSize: '11px' },
          formatter(this: Point) {
            return rank.includes(String(this.name)) ? String(this.name) : '';
          },
        },
        data: pts.map((p) => pointOf(c, p.name, { x: p.x, y: p.y, z: p.z ?? undefined, name: p.name })),
      },
    ],
  });
}

function radarOptions(c: WcKindContext, done: (o: Obj) => Options): Options {
  const dashes = ['Solid', 'ShortDash', 'ShortDot'];
  return done({
    chart: { ...(c.base.chart as Obj), polar: true, type: 'line', spacing: [8, 8, 8, 8] },
    pane: { size: c.xs ? '62%' : '78%' },
    xAxis: { ...(c.base.xAxis as Obj), categories: [...c.categories], tickmarkPlacement: 'on', lineWidth: 0, crosshair: false, gridLineColor: c.p.grid, labels: { ...((c.base.xAxis as Obj)['labels'] as Obj), distance: 10, style: { ...(((c.base.xAxis as Obj)['labels'] as Obj)['style'] as Obj), textOverflow: 'none', whiteSpace: 'normal', width: c.xs ? '64px' : '120px' } } },
    yAxis: valueAxis(c, c.fmt, undefined, { gridLineInterpolation: 'polygon', lineWidth: 0, min: 0, gridLineColor: c.p.grid, tickAmount: 4 }),
    tooltip: { ...c.base.tooltip, shared: true, formatter(this: { points?: Point[]; x?: unknown; point?: Point }) {
      const pts = this.points ?? (this.point ? [this.point] : []);
      const cat = c.categories[pts[0]?.index ?? 0] ?? '';
      return wcTooltipHtml(cat, pts.map((pt) => ({ name: pt.series.name, colour: String(pt.series.color), value: val(c, pt.y) })));
    } },
    series: c.series.slice(0, 3).map((s, i) => ({
      type: 'line',
      name: s.name,
      color: c.pal[i],
      lineWidth: 2,
      dashStyle: dashes[i],
      marker: { symbol: 'circle', radius: 4, lineWidth: 2, lineColor: c.p.surface },
      pointPlacement: 'on',
      ...events(c),
      data: s.data.map((v, k) => pointOf(c, c.categories[k] ?? String(k), { y: v })),
    })),
  });
}

/** Histogram bins of the first distribution, labelled in the card's format. */
export function wcHistogram(c: { distributions: readonly WcDistribution[]; fmt: WcChartValueFormat }): { label: string; count: number }[] {
  return wcBins(c.distributions[0]?.values ?? []).map((b) => ({ label: b.open ? `${wcChartValue(b.from, c.fmt, 'axis')}+` : `${wcChartValue(b.from, c.fmt, 'axis')}–${wcChartValue(b.to, c.fmt, 'axis')}`, count: b.count }));
}

function histogramOptions(c: WcKindContext, done: (o: Obj) => Options): Options {
  const bins = wcHistogram(c);
  const cats = bins.map((b) => b.label);
  return done({
    chart: { ...(c.base.chart as Obj), type: 'column' },
    xAxis: {
      ...(c.base.xAxis as Obj),
      categories: cats,
      crosshair: false,
      title: c.axis.x ? { text: c.axis.x, style: { color: c.p.text, fontWeight: '700' } } : { text: undefined },
      // Each bar is a range; the axis names its lower edge ("₹1 Cr"), the tooltip and table the full range.
      labels: { ...((c.base.xAxis as Obj)['labels'] as Obj), autoRotation: false, step: c.xs ? Math.ceil(cats.length / 3) : Math.ceil(cats.length / 6) /* 01-Dec-2026: bins overlapped at 8 */, style: { ...(((c.base.xAxis as Obj)['labels'] as Obj)['style'] as Obj), textOverflow: 'none', whiteSpace: 'nowrap' }, formatter(this: { value: unknown }) { return String(this.value).split('–')[0]; } },
    },
    yAxis: valueAxis(c, 'number', c.axis.y ?? c.t('wc.chartCard.histogram.count'), { allowDecimals: false }),
    tooltip: tooltip(c, (pt) => wcTooltipHtml(cats[pt.index] ?? '', [{ name: c.t('wc.chartCard.histogram.count'), colour: String(pt.color), value: wcChartValue(pt.y, 'number', 'full') }])),
    series: [
      {
        type: 'column',
        name: c.distributions[0]?.name || c.title,
        color: c.pal[0],
        pointPadding: 0,
        groupPadding: 0,
        borderWidth: 2,
        borderColor: c.p.surface,
        borderRadius: 2,
        ...events(c),
        data: bins.map((b) => pointOf(c, b.label, { y: b.count })),
      },
    ],
  });
}

function boxplotOptions(c: WcKindContext, done: (o: Obj) => Options): Options {
  const boxes = c.distributions.map((d) => ({ name: d.name, q: wcQuartiles(d.values) }));
  const cats = boxes.map((b) => b.name);
  const qs = boxes.map((b) => b.q).filter((q): q is NonNullable<typeof q> => !!q);
  const logScale = qs.length > 0 && qs.every((q) => q.min > 0) && Math.max(...qs.map((q) => q.max)) > 20 * Math.max(...qs.map((q) => q.q3));
  return done({
    chart: { ...(c.base.chart as Obj), type: 'boxplot' },
    xAxis: { ...(c.base.xAxis as Obj), categories: cats, crosshair: false, labels: { ...((c.base.xAxis as Obj)['labels'] as Obj), autoRotation: c.xs ? [-45] : false } },
    // A long tail (the highest value far above the boxes) would flatten every box at the baseline: a log scale instead.
    yAxis: valueAxis(c, c.fmt, c.axis.y, logScale ? { type: 'logarithmic' } : {}),
    tooltip: tooltip(c, (pt) => {
      const q = boxes[pt.index]?.q;
      return wcTooltipHtml(cats[pt.index] ?? '', q ? [
        { name: c.t('wc.chartCard.box.max'), colour: c.pal[0], value: val(c, q.max) },
        { name: c.t('wc.chartCard.box.q3'), colour: c.pal[0], value: val(c, q.q3) },
        { name: c.t('wc.chartCard.box.median'), colour: c.pal[0], value: val(c, q.median) },
        { name: c.t('wc.chartCard.box.q1'), colour: c.pal[0], value: val(c, q.q1) },
        { name: c.t('wc.chartCard.box.min'), colour: c.pal[0], value: val(c, q.min) },
        { name: c.t('wc.chartCard.box.n'), colour: c.pal[0], value: wcChartValue(q.n, 'number', 'full') },
      ] : []);
    }),
    series: [
      {
        type: 'boxplot',
        name: c.title,
        color: c.pal[0],
        fillColor: wcAlpha(c.pal[0] ?? c.p.ink, 0.18),
        lineWidth: 2,
        medianColor: c.p.ink,
        medianWidth: 2,
        whiskerLength: '40%',
        whiskerWidth: 2,
        stemWidth: 1,
        maxPointWidth: 48,
        ...events(c),
        data: boxes.map((b) => (b.q ? pointOf(c, b.name, { low: b.q.min, q1: b.q.q1, median: b.q.median, q3: b.q.q3, high: b.q.max }) : null)),
      },
    ],
  });
}

/** Combo: series 0 columns, series 1 a line; a second axis only when the line's unit differs, both axes titled. */
export function wcComboAxes(c: { series: readonly WcSeries[]; fmt: WcChartValueFormat; formats: { y2?: WcChartValueFormat } }): { second: boolean; lineFmt: WcChartValueFormat } {
  const lineFmt = c.series[1]?.format ?? c.formats.y2 ?? c.fmt;
  return { second: lineFmt !== c.fmt, lineFmt };
}

function comboOptions(c: WcKindContext, done: (o: Obj) => Options): Options {
  const [a, l] = c.series;
  const { second, lineFmt } = wcComboAxes(c);
  const cats = [...c.categories];
  return done({
    xAxis: { ...(c.base.xAxis as Obj), categories: cats, labels: wrappedLabels(c, cats, Math.max(1, Math.ceil(cats.length / (c.xs ? 3 : 7))), 130) },
    yAxis: second
      ? [valueAxis(c, c.fmt, c.axis.y ?? a?.name, { softMin: 0 }), valueAxis(c, lineFmt, c.axis.y2 ?? l?.name, { opposite: true, softMin: 0, gridLineWidth: 0 })]
      : [valueAxis(c, c.fmt, c.axis.y, { softMin: 0 })],
    tooltip: { ...c.base.tooltip, shared: true, formatter(this: { points?: Point[] }) {
      const pts = this.points ?? [];
      return wcTooltipHtml(cats[pts[0]?.index ?? 0] ?? '', pts.map((pt) => ({ name: pt.series.name, colour: String(pt.series.color), value: val(c, pt.y, pt.series.index === 1 ? lineFmt : c.fmt) })));
    } },
    series: [
      a ? { type: 'column', name: a.name, color: c.pal[0], yAxis: 0, maxPointWidth: 36, borderRadius: 2, borderWidth: 0, ...events(c), data: a.data.map((v, i) => pointOf(c, cats[i] ?? String(i), { y: v })) } : null,
      l ? { type: 'line', name: l.name, color: c.pal[1], yAxis: second ? 1 : 0, lineWidth: 2, dashStyle: 'ShortDash', marker: { symbol: 'square', radius: 3 }, zIndex: 2, ...events(c), data: l.data.map((v, i) => pointOf(c, cats[i] ?? String(i), { y: v })) } : null,
    ].filter((s) => s !== null),
  });
}

/** Pareto: categories largest first with their cumulative share. */
/**
 * The "everything else" bar of a top N ("Others", "Other", Arabic "أخرى"). 4-Dec-2026 (sweep fix 13): a Pareto ranks
 * the named parts; the remainder is not a part, so it always closes the chart even when it is the largest bar.
 */
export const WC_OTHER_NAME = /^(?:others?|the rest|all others?|أخرى|الباقي)$/i;

export function wcPareto(categories: readonly string[], data: readonly (number | null)[], isOther: (name: string) => boolean = (n) => WC_OTHER_NAME.test(n.trim())): { name: string; value: number; share: number; cumulative: number }[] {
  const rows = categories
    .map((name, i) => ({ name, value: data[i] ?? null }))
    .filter((r): r is { name: string; value: number } => r.value !== null)
    .sort((x, y) => Number(isOther(x.name)) - Number(isOther(y.name)) || y.value - x.value);
  const total = rows.reduce((s, r) => s + r.value, 0);
  let run = 0;
  return rows.map((r) => ((run += r.value), { ...r, share: total ? (r.value / total) * 100 : 0, cumulative: total ? (run / total) * 100 : 0 }));
}

function paretoOptions(c: WcKindContext, done: (o: Obj) => Options): Options {
  const rows = wcPareto(c.categories, c.series[0]?.data ?? []);
  const cats = rows.map((r) => r.name);
  const cum = c.axis.y2 ?? c.t('wc.chartCard.pareto.cumulative');
  // 30-Nov-2026 (chart showcase): the slanted names still touched at 27 categories on a half-width card: one label per
  // 48 px of plot at least; and the cumulative axis stops at 100% (it was aligned to the AUM ticks and ran to 120%).
  const plotW = (c.width ?? 0) > 0 ? (c.width ?? 0) - 170 : 0;
  const pStep = Math.max(1, Math.ceil(cats.length / (c.xs ? 5 : 10)), plotW > 0 ? Math.ceil((48 * cats.length) / plotW) : 1);
  // 4-Dec-2026 (sweep fix 13): a name slanted at -45 degrees runs left of its bar; the first one ran past the value axis
  // and off the card ("…ar Al Mansoori"). Room on the left for the longest of the first two names (about 6 px a character
  // across, less what the value axis already takes).
  const reach = Math.max(0, ...cats.slice(0, 2).map((n) => Math.round(n.length * 6 * 0.71)));
  const spacingLeft = Math.max(Number((c.base.chart as Obj)['spacingLeft'] ?? 10), Math.min(160, reach - 50));
  return done({
    chart: { ...(c.base.chart as Obj), alignTicks: false, spacingLeft },
    xAxis: { ...(c.base.xAxis as Obj), categories: cats, crosshair: false, labels: { ...((c.base.xAxis as Obj)['labels'] as Obj), rotation: -45, autoRotation: false, step: pStep /* 01-Dec-2026: 27 categories crowded at 15 */, style: { ...(((c.base.xAxis as Obj)['labels'] as Obj)['style'] as Obj), textOverflow: 'none', whiteSpace: 'nowrap' } } },
    yAxis: [valueAxis(c, c.fmt, c.axis.y ?? c.series[0]?.name, { softMin: 0 }), valueAxis(c, 'percent', cum, { opposite: true, min: 0, max: 100, tickInterval: 25, endOnTick: false, gridLineWidth: 0 })],
    tooltip: tooltip(c, (pt) => {
      const r = rows[pt.index];
      return wcTooltipHtml(r?.name ?? '', [
        { name: c.series[0]?.name ?? '', colour: c.pal[0], value: val(c, r?.value ?? null) },
        { name: cum, colour: c.p.ink, value: pct(r?.cumulative ?? null) },
      ]);
    }),
    series: [
      { type: 'column', id: 'base', name: c.series[0]?.name ?? '', color: c.pal[0], maxPointWidth: 36, borderRadius: 2, borderWidth: 0, zIndex: 1, ...events(c), data: rows.map((r) => pointOf(c, r.name, { y: r.value })) },
      { type: 'line', name: cum, yAxis: 1, color: c.p.ink, lineWidth: 2, marker: { radius: 3, symbol: 'circle' }, zIndex: 2, enableMouseTracking: false, data: rows.map((r) => r.cumulative) },
    ],
  });
}

// ------------------------------------------------------------------ table view and screen-reader rows

export function wcKindTable(c: WcKindContext): WcTableModel | null {
  const full = (v: number | null | undefined, f: WcChartValueFormat = c.fmt) => val(c, v, f);
  const t = c.t;
  switch (c.kind) {
    case 'pie': {
      const s = c.series[0];
      const sum = (s?.data ?? []).reduce<number>((n, v) => n + (v ?? 0), 0);
      return { head: [t('wc.chartCard.part'), s?.name ?? '', t('wc.chartCard.share')], numeric: [false, true, true], rows: c.categories.map((cat, i) => ({ key: cat, cells: [cat, full(s?.data[i]), s?.data[i] == null || !sum ? '—' : pct(((s?.data[i] ?? 0) / sum) * 100)] })) };
    }
    case 'treemap':
    case 'sunburst': {
      const totals = wcNodeTotals(c.nodes);
      const byId = new Map(c.nodes.map((n) => [n.id, n]));
      const parents = new Set(c.nodes.map((n) => n.parent).filter((x): x is string => !!x));
      const grand = wcTopNodes(c.nodes).reduce((s, n) => s + (totals.get(n.id) ?? 0), 0);
      const path = (n: WcTreeNode) => {
        const out: string[] = [];
        let cur: WcTreeNode | undefined = n;
        let g = 0;
        while (cur && g++ < 20) {
          out.unshift(cur.name);
          cur = cur.parent ? byId.get(cur.parent) : undefined;
        }
        return out.join(' › ');
      };
      const leaves = c.nodes.filter((n) => !parents.has(n.id));
      return { head: [t('wc.chartCard.path'), c.series[0]?.name || c.title, t('wc.chartCard.share')], numeric: [false, true, true], rows: leaves.map((n) => ({ key: n.id, cells: [path(n), full(n.value ?? null), n.value == null || !grand ? '—' : pct(((totals.get(n.id) ?? 0) / grand) * 100)] })) };
    }
    case 'sankey': {
      const names = wcFlowNames(c.links);
      return { head: [t('wc.chartCard.from'), t('wc.chartCard.to'), c.series[0]?.name || c.title], numeric: [false, false, true], rows: c.links.map((l) => ({ key: `${names.get(l.from)} → ${names.get(l.to)}`, cells: [names.get(l.from) ?? l.from, names.get(l.to) ?? l.to, full(l.value)] })) };
    }
    case 'heatmap':
    case 'cohort':
      return { head: [c.axis.y ?? t('wc.chartCard.category'), ...c.categories], numeric: [false, ...c.categories.map(() => true)], rows: c.series.map((s) => ({ key: s.name, cells: [s.name, ...c.categories.map((_, i) => full(s.data[i] ?? null))] })) };
    case 'calendar-heatmap': {
      // 30-Nov-2026 (chart showcase): the house date style ("Wed 2 Sep 2026"), not en-GB Intl's "Wed, 2 Sept 2026".
      return { head: [t('wc.chartCard.date'), c.series[0]?.name || c.title], numeric: [false, true], rows: [...c.days].sort((a, b) => a.date.localeCompare(b.date)).map((d) => ({ key: d.date, cells: [dayText(c, d.date), full(d.value)] })) };
    }
    case 'funnel': {
      const st = wcFunnelStages(c.categories, c.series);
      const first = st.find((s) => s.value !== null)?.value ?? null;
      return {
        head: [t('wc.chartCard.stage'), c.series.length > 1 ? t('wc.chartCard.value') : (c.series[0]?.name ?? ''), t('wc.chartCard.funnel.ofFirst'), t('wc.chartCard.funnel.ofPrevious')],
        numeric: [false, true, true, true],
        rows: st.map((s, i) => {
          const prev = i > 0 ? st[i - 1].value : null;
          return { key: s.name, cells: [s.name, full(s.value), first && s.value !== null ? pct((s.value / first) * 100) : '—', prev && s.value !== null ? pct((s.value / prev) * 100) : '—'] };
        }),
      };
    }
    case 'gauge': {
      const { value, target } = wcGaugeValues(c);
      return { head: [t('wc.chartCard.category'), t('wc.chartCard.value'), t('wc.chartCard.bullet.target'), t('wc.chartCard.gauge.share')], numeric: [false, true, true, true], rows: [{ key: c.series[0]?.name ?? '', cells: [c.series[0]?.name ?? c.title, full(value), full(target), value !== null && target ? pct((value / target) * 100) : '—'] }] };
    }
    case 'scatter':
    case 'bubble': {
      const bubble = c.kind === 'bubble';
      return {
        head: [t('wc.chartCard.category'), c.axis.x ?? 'x', c.axis.y ?? 'y', ...(bubble ? [c.axis.z ?? 'z'] : [])],
        numeric: [false, true, true, ...(bubble ? [true] : [])],
        rows: c.points.map((p) => ({ key: p.name, cells: [p.name, full(p.x, c.formats.x ?? 'number'), full(p.y), ...(bubble ? [full(p.z ?? null, c.formats.z ?? 'number')] : [])] })),
      };
    }
    case 'radar':
      return { head: [t('wc.chartCard.category'), ...c.series.map((s) => s.name)], numeric: [false, ...c.series.map(() => true)], rows: c.categories.map((cat, i) => ({ key: cat, cells: [cat, ...c.series.map((s) => full(s.data[i] ?? null))] })) };
    case 'histogram':
      return { head: [c.axis.x ?? t('wc.chartCard.range'), t('wc.chartCard.histogram.count')], numeric: [false, true], rows: wcHistogram(c).map((b) => ({ key: b.label, cells: [b.label, wcChartValue(b.count, 'number', 'full')] })) };
    case 'boxplot':
      return {
        head: [t('wc.chartCard.category'), t('wc.chartCard.box.n'), t('wc.chartCard.box.min'), t('wc.chartCard.box.q1'), t('wc.chartCard.box.median'), t('wc.chartCard.box.q3'), t('wc.chartCard.box.max')],
        numeric: [false, true, true, true, true, true, true],
        rows: c.distributions.map((d) => {
          const q = wcQuartiles(d.values);
          return { key: d.name, cells: [d.name, q ? wcChartValue(q.n, 'number', 'full') : '0', full(q?.min), full(q?.q1), full(q?.median), full(q?.q3), full(q?.max)] };
        }),
      };
    case 'combo': {
      const { lineFmt } = wcComboAxes(c);
      return { head: [c.axis.x || t('wc.chartCard.period'), ...c.series.slice(0, 2).map((s) => s.name)], numeric: [false, true, true], rows: c.categories.map((cat, i) => ({ key: cat, cells: [cat, full(c.series[0]?.data[i] ?? null), full(c.series[1]?.data[i] ?? null, lineFmt)] })) };
    }
    case 'pareto':
      return { head: [t('wc.chartCard.category'), c.series[0]?.name ?? '', t('wc.chartCard.share'), c.axis.y2 ?? t('wc.chartCard.pareto.cumulative')], numeric: [false, true, true, true], rows: wcPareto(c.categories, c.series[0]?.data ?? []).map((r) => ({ key: r.name, cells: [r.name, full(r.value), pct(r.share), pct(r.cumulative)] })) };
    default:
      return null;
  }
}

/** Whether a new kind has anything to draw (all-null or no rows → the card's empty state). */
export function wcKindHasData(c: Pick<WcKindContext, 'kind' | 'series' | 'nodes' | 'links' | 'points' | 'days' | 'distributions'>): boolean {
  switch (c.kind) {
    case 'treemap':
    case 'sunburst':
      return c.nodes.some((n) => (n.value ?? 0) > 0);
    case 'sankey':
      return c.links.some((l) => (l.value ?? 0) > 0);
    case 'calendar-heatmap':
      return c.days.some((d) => d.value !== null);
    case 'scatter':
    case 'bubble':
      return c.points.some((p) => p.x !== null && p.y !== null);
    case 'histogram':
    case 'boxplot':
      return c.distributions.some((d) => d.values.length > 0);
    default:
      return c.series.some((s) => s.data.some((v) => v !== null && v !== undefined));
  }
}

/** Parts with no value that a part-of-whole form leaves out (the card says how many in its footnote). */
export function wcKindOmitted(c: Pick<WcKindContext, 'kind' | 'series' | 'nodes' | 'links'>): number {
  switch (c.kind) {
    case 'pie':
    case 'funnel':
      return c.series.length > 1 && c.kind === 'funnel' ? c.series.filter((s) => s.data[0] == null).length : (c.series[0]?.data ?? []).filter((v) => v === null).length;
    case 'treemap':
    case 'sunburst':
      return c.nodes.filter((n) => n.value === null).length;
    case 'sankey':
      return c.links.filter((l) => l.value === null).length;
    default:
      return 0;
  }
}
