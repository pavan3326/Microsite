/**
 * Chart gallery (26 Nov 2026): the data shapes `wc-chart-card` accepts besides `series` × `categories`, the event a
 * point click emits, host menu items, and the small numeric and colour helpers the kinds share. Pure, no Angular.
 */

/** A node of a hierarchy (`treemap`, `sunburst`): leaves carry the value, parents are sums. `parent` null = top level. */
export interface WcTreeNode {
  readonly id: string;
  readonly parent?: string | null;
  readonly name: string;
  readonly value?: number | null;
}

/** One flow (`sankey`): from a node to a node, with an amount that adds up. */
export interface WcFlowLink {
  readonly from: string;
  readonly to: string;
  readonly value: number | null;
  /**
   * Display names when the ids must differ from the names: a from / to pair of one dimension has "Equity" on both
   * sides, so the host passes ids `from:Equity` / `to:Equity` with the label "Equity" on each (one colour per name).
   */
  readonly fromLabel?: string;
  readonly toLabel?: string;
}

/** One point of a `scatter` or `bubble` (z = bubble size). `name` is the category it stands for (an RM, a branch). */
export interface WcXYPoint {
  readonly name: string;
  readonly x: number | null;
  readonly y: number | null;
  readonly z?: number | null;
}

/** One day of a `calendar-heatmap` (ISO date). */
export interface WcDayValue {
  readonly date: string;
  readonly value: number | null;
}

/** The raw values of one group, for a `histogram` (the first group) or a `boxplot` (one box per group). */
export interface WcDistribution {
  readonly name: string;
  readonly values: readonly number[];
}

/** Axis titles for the kinds whose axes are measures (`scatter`, `bubble`, `combo`, `pareto`). */
export interface WcAxisLabels {
  readonly x?: string;
  readonly y?: string;
  readonly z?: string;
  /** The second value axis (`combo` with two units, `pareto`'s cumulative share). */
  readonly y2?: string;
}

/**
 * What a point click reports, so a dashboard can cross-filter on any kind. `key` is stable per kind: the category for
 * category kinds, the node id for a hierarchy, `from → to` for a sankey link, `row · column` for a heatmap cell, the ISO
 * date for a calendar day, the series name for a small-multiples panel or a sparkline-table row.
 */
export interface WcPointRef {
  readonly key: string;
  readonly name: string;
  readonly value: number | null;
  readonly series?: string;
}

/** An item a host adds to the card's "More" menu; the card keeps its own CSV and image downloads. */
export interface WcChartMenuItem {
  readonly id: string;
  /** Text or a text key. */
  readonly label: string;
  readonly disabled?: boolean;
}

/** One cell of the generic table view (new kinds). */
export interface WcTableModel {
  readonly head: readonly string[];
  readonly numeric: readonly boolean[];
  readonly rows: readonly { readonly key: string; readonly cells: readonly string[] }[];
}

// ------------------------------------------------------------------ numbers

/** Quartiles (Tukey hinges by linear interpolation) of a list; null when empty. */
export function wcQuartiles(values: readonly number[]): { min: number; q1: number; median: number; q3: number; max: number; n: number } | null {
  const v = values.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const at = (p: number) => {
    const i = (v.length - 1) * p;
    const lo = Math.floor(i);
    const hi = Math.ceil(i);
    return v[lo] + (v[hi] - v[lo]) * (i - lo);
  };
  return { min: v[0], q1: at(0.25), median: at(0.5), q3: at(0.75), max: v[v.length - 1], n: v.length };
}

/** A 1–2–5 step at or above `raw`. */
export function wcNiceStep(raw: number): number {
  if (!(raw > 0)) return 1;
  const pw = Math.pow(10, Math.floor(Math.log10(raw)));
  const f = raw / pw;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * pw;
}

/**
 * Histogram bins on nice edges (about √n bins, 5 to 12): `[from, to)` with the count in each. A long tail (the largest
 * value more than 5× the 95th percentile, as with ticket sizes) gets one open last bin ("₹X and above", `open`) so the
 * body of the distribution is not squeezed into one bar.
 */
export function wcBins(values: readonly number[]): { from: number; to: number; count: number; open?: boolean }[] {
  const v = values.filter((x) => Number.isFinite(x));
  if (!v.length) return [];
  const sorted = [...v].sort((a, b) => a - b);
  const p95 = sorted[Math.floor((sorted.length - 1) * 0.95)];
  const min = sorted[0];
  const tail = sorted.length >= 20 && sorted[sorted.length - 1] > 5 * p95 && p95 > min;
  const max = tail ? p95 : sorted[sorted.length - 1];
  const target = Math.max(5, Math.min(12, Math.round(Math.sqrt(v.length))));
  const step = wcNiceStep((max - min || Math.abs(max) || 1) / target);
  const start = Math.floor(min / step) * step;
  const n = Math.max(1, Math.ceil((max - start) / step + 1e-9));
  const bins: { from: number; to: number; count: number; open?: boolean }[] = Array.from({ length: n }, (_, i) => ({ from: start + i * step, to: start + (i + 1) * step, count: 0 }));
  const end = start + n * step;
  if (tail) bins.push({ from: end, to: sorted[sorted.length - 1], count: 0, open: true });
  for (const x of v) {
    if (tail && x >= end) bins[bins.length - 1].count++;
    else bins[Math.min(n - 1, Math.floor((x - start) / step))].count++;
  }
  return bins;
}

// ------------------------------------------------------------------ colours (resolved token values, never literals)

function rgbOf(c: string): [number, number, number] | null {
  const s = c.trim();
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(s);
  if (hex) {
    const h = hex[1].length === 3 ? hex[1].replace(/./g, (x) => x + x) : hex[1];
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  const rgb = /^rgba?\(\s*(\d+)[ ,]+(\d+)[ ,]+(\d+)/i.exec(s);
  return rgb ? [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])] : null;
}

/** `a` mixed towards `b` by `t` (0 = a, 1 = b), as a hex colour; `a` unchanged when either cannot be read. */
export function wcMix(a: string, b: string, t: number): string {
  const x = rgbOf(a);
  const y = rgbOf(b);
  if (!x || !y) return a;
  const m = x.map((v, i) => Math.round(v + (y[i] - v) * t));
  return `#${m.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

/** A colour at an opacity, as rgba(); unchanged when it cannot be read. */
export function wcAlpha(c: string, a: number): string {
  const x = rgbOf(c);
  return x ? `rgba(${x[0]},${x[1]},${x[2]},${a})` : c;
}

/**
 * 02-Dec-2026 (re-gate P1-1, stale value shown as latest): the "latest" value of a series is its value AT the as-at
 * period, which is the last period on the axis. It used to be the last earlier non-empty value, so an "Not assigned"
 * panel with no value in Sep 2026 showed its April to August figure under "As at 7 Sep 2026", and the panels added up
 * to more than the bank. Now: the value at the last period, or null when that period has no value (the card then says
 * "No value at <as-at>"). Never carried forward. `periods` is the axis length; the series may be shorter.
 */
export function wcLatestAt(data: readonly (number | null | undefined)[], periods = 0): number | null {
  const n = Math.max(periods, data.length);
  if (!n) return null;
  const v = data[n - 1];
  return v === undefined || v === null || Number.isNaN(v) ? null : v;
}
