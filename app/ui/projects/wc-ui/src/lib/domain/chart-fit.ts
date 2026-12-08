import type { WcChartKind } from './chart-card.component';

/**
 * Chart gallery (26 Nov 2026): the data-shape rule of every chart kind, in one place. A picker (Report Studio, a
 * dashboard tile editor) describes the shape of the query it has — how many measures and in which units, whether they
 * add up, whether there is a trend, how many breakdowns and how they relate — and asks `wcChartFit` whether a kind can
 * show it honestly. A kind that cannot is shown disabled with the plain reason this returns, never hidden.
 *
 * Additivity follows the semantic catalogue (`Additivity` on every measure and query column):
 * - `additive` (flows: NNM, revenue, order counts) adds up across categories and across time;
 * - `semi_additive` (point-in-time balances: AUM, active clients) adds up across categories, never across time;
 * - `non_additive` (ratios, averages, rates, scores) never adds up — so no part-of-whole form (pie, treemap, sunburst,
 *   sankey, stacked, waterfall, pareto) accepts it, whatever the unit.
 *
 * The rules are deliberately the form heuristic of the dataviz method: one axis per unit (a second axis only on `combo`
 * and `pareto`, both labelled), at most 6 coloured groups, part-of-whole only for things that sum, a donut or pie for
 * at most 6 parts, and a table when there is more than can be read.
 */

export type WcGalleryKind = WcChartKind | 'table' | 'pivot' | 'kpi';
export type WcGalleryGroup = 'compare' | 'trend' | 'part' | 'flow' | 'distribution' | 'relationship' | 'target' | 'table';
export type WcAdditivity = 'additive' | 'semi_additive' | 'non_additive';

export const WC_GALLERY_GROUPS: readonly WcGalleryGroup[] = ['compare', 'trend', 'part', 'flow', 'distribution', 'relationship', 'target', 'table'];

/** One measure as the picker sees it (catalogue name, unit and additivity). */
export interface WcShapeMeasure {
  readonly name: string;
  readonly unit: string;
  readonly additivity: WcAdditivity;
}

/** The shape of a query, as far as choosing a chart needs it. */
export interface WcDataShape {
  readonly measures: readonly WcShapeMeasure[];
  /** A trend over time and its grain; null = one figure for the whole period. */
  readonly trend: 'day' | 'week' | 'month' | 'quarter' | 'year' | null;
  /** Category breakdowns (time is `trend`, not a breakdown). */
  readonly breakdowns: number;
  /** The breakdowns are levels of one catalogue hierarchy, parent first (asset class → product, region → branch). */
  readonly hierarchy: boolean;
  /** The two breakdowns are a from / to pair of one dimension (switched from → switched to). */
  readonly fromTo: boolean;
  /** The breakdown is a start-date attribute (onboarding month), so a monthly trend reads as cohorts. */
  readonly cohort: boolean;
  /** A comparison period is on (this quarter vs last). */
  readonly compare: boolean;
  /** Points along the category axis in the last result, when known: time buckets with a trend, else the first breakdown's values. */
  readonly categories: number | null;
  /** The coloured or faceted groups, when known: the breakdown's values with a trend, else the second breakdown's values. */
  readonly groups: number | null;
  /** Any negative value in the last result. */
  readonly negatives: boolean;
  /** Any missing (null) value in the last result: missing is not zero, so a part-of-whole form says so. */
  readonly nulls?: boolean;
  /** Rows in the last result, when known. */
  readonly rows?: number | null;
  /** A target exists: a % of target / attainment measure, or an actual and its target in one unit. */
  readonly target?: boolean;
  /** The first breakdown is an ordered stage (a funnel or status stage, a band), not a nominal category. */
  readonly ordered?: boolean;
  /** Several measures whose totals never increase in order (stages of one journey: leads, converted, funded). */
  readonly decreasing?: boolean;
  /**
   * The breakdown is a BRIDGE: ordered opening → movements → closing (an AUM walk: opening, inflows, outflows, market
   * movement, closing). Only then is a waterfall honest; a plain category list (regions, asset classes) is not a bridge.
   */
  readonly bridge?: boolean;
  /**
   * The second breakdown is the individual item (client, account, order), so each group holds a spread of values: a
   * real distribution. A from / to pair or a second category of a few values is not one.
   */
  readonly distribution?: boolean;
}

/** Why a kind does not fit: a text key under `wc.chartKinds.reason` with its parameters. */
export interface WcFitReason {
  readonly key: string;
  readonly params: Readonly<Record<string, string | number>>;
}

export interface WcFit {
  readonly fits: boolean;
  readonly reason: WcFitReason | null;
}

export interface WcChartSpec {
  readonly kind: WcGalleryKind;
  readonly group: WcGalleryGroup;
  /** Measures, inclusive. */
  readonly measures: readonly [number, number];
  /** Trend: none allowed, required, optional, or a daily / monthly trend specifically. */
  readonly trend: 'none' | 'required' | 'optional' | 'day' | 'month';
  /** Category breakdowns, inclusive. */
  readonly breakdowns: readonly [number, number];
  /** All measures share one unit (one value axis). */
  readonly sameUnit?: boolean;
  /** What must add up: the parts across categories (semi-additive or additive), or nothing. */
  readonly additive?: 'categories';
  readonly relation?: 'hierarchy' | 'cohort';
  readonly compare?: boolean;
  /** Gauge, bullet: one % measure (target 100%) or an actual and a target in one unit. */
  readonly target?: boolean;
  readonly minCategories?: number;
  readonly maxCategories?: number;
  readonly maxGroups?: number;
  readonly noNegatives?: boolean;
  /** Units a measure must be in (funnel: things that are counted or amounts). */
  readonly units?: readonly string[];
}

const S = (s: WcChartSpec) => s;

/** A box plot summarises a spread: fewer distinct items than this in the second breakdown is not a distribution. */
const BOX_MIN_ITEMS = 8;

/** The registry, in gallery order within each group. */
export const WC_CHART_SPECS: readonly WcChartSpec[] = [
  // Compare
  S({ kind: 'bar', group: 'compare', measures: [1, 4], trend: 'optional', breakdowns: [0, 2], sameUnit: true, maxGroups: 6 }),
  S({ kind: 'stacked-column', group: 'compare', measures: [1, 1], trend: 'optional', breakdowns: [1, 2], additive: 'categories', maxCategories: 25, maxGroups: 6 }),
  S({ kind: 'dumbbell', group: 'compare', measures: [1, 2], trend: 'none', breakdowns: [1, 1], sameUnit: true, maxCategories: 25 }),
  S({ kind: 'radar', group: 'compare', measures: [1, 1], trend: 'none', breakdowns: [2, 2], minCategories: 3, maxCategories: 12, maxGroups: 3 }),
  S({ kind: 'heatmap', group: 'compare', measures: [1, 1], trend: 'optional', breakdowns: [1, 2], maxCategories: 31, maxGroups: 25 }),
  S({ kind: 'small-multiples', group: 'compare', measures: [1, 1], trend: 'required', breakdowns: [1, 1], maxGroups: 12 }),
  // Trend
  S({ kind: 'line', group: 'trend', measures: [1, 4], trend: 'required', breakdowns: [0, 1], sameUnit: true, maxGroups: 6 }),
  S({ kind: 'area', group: 'trend', measures: [1, 1], trend: 'required', breakdowns: [0, 0] }),
  S({ kind: 'stacked-area', group: 'trend', measures: [1, 1], trend: 'required', breakdowns: [1, 1], additive: 'categories', maxGroups: 6 }),
  S({ kind: 'combo', group: 'trend', measures: [2, 2], trend: 'optional', breakdowns: [0, 1], maxCategories: 25 }),
  S({ kind: 'calendar-heatmap', group: 'trend', measures: [1, 1], trend: 'day', breakdowns: [0, 0] }),
  S({ kind: 'cohort', group: 'trend', measures: [1, 1], trend: 'month', breakdowns: [1, 1], relation: 'cohort', maxGroups: 24 }),
  // Part of whole
  S({ kind: 'pie', group: 'part', measures: [1, 1], trend: 'none', breakdowns: [1, 1], additive: 'categories', maxCategories: 6, noNegatives: true }),
  S({ kind: 'donut', group: 'part', measures: [1, 1], trend: 'none', breakdowns: [1, 1], additive: 'categories', maxCategories: 6, noNegatives: true }),
  S({ kind: 'treemap', group: 'part', measures: [1, 1], trend: 'none', breakdowns: [1, 2], additive: 'categories', maxCategories: 200, noNegatives: true }),
  S({ kind: 'sunburst', group: 'part', measures: [1, 1], trend: 'none', breakdowns: [2, 3], additive: 'categories', relation: 'hierarchy', noNegatives: true }),
  S({ kind: 'pareto', group: 'part', measures: [1, 1], trend: 'none', breakdowns: [1, 1], additive: 'categories', minCategories: 3, maxCategories: 30, noNegatives: true }),
  // Flow
  S({ kind: 'sankey', group: 'flow', measures: [1, 1], trend: 'none', breakdowns: [2, 2], additive: 'categories', noNegatives: true, maxCategories: 20, maxGroups: 20 }),
  S({ kind: 'funnel', group: 'flow', measures: [1, 8], trend: 'none', breakdowns: [0, 1], sameUnit: true, units: ['count', 'amount', 'units'], maxCategories: 8, noNegatives: true }),
  S({ kind: 'waterfall', group: 'flow', measures: [1, 1], trend: 'none', breakdowns: [1, 1], additive: 'categories', maxCategories: 12 }),
  // Distribution
  S({ kind: 'histogram', group: 'distribution', measures: [1, 1], trend: 'none', breakdowns: [1, 1], minCategories: 20 }),
  S({ kind: 'boxplot', group: 'distribution', measures: [1, 1], trend: 'none', breakdowns: [2, 2], maxCategories: 12 }),
  // Relationship
  S({ kind: 'scatter', group: 'relationship', measures: [2, 2], trend: 'none', breakdowns: [1, 1], minCategories: 3, maxCategories: 500 }),
  S({ kind: 'bubble', group: 'relationship', measures: [3, 3], trend: 'none', breakdowns: [1, 1], minCategories: 3, maxCategories: 200 }),
  // Target
  S({ kind: 'kpi', group: 'target', measures: [1, 4], trend: 'none', breakdowns: [0, 0] }),
  S({ kind: 'gauge', group: 'target', measures: [1, 2], trend: 'none', breakdowns: [0, 0], target: true }),
  S({ kind: 'bullet', group: 'target', measures: [1, 2], trend: 'none', breakdowns: [0, 1], target: true, maxCategories: 15 }),
  // Table
  S({ kind: 'table', group: 'table', measures: [1, 99], trend: 'optional', breakdowns: [0, 99] }),
  S({ kind: 'pivot', group: 'table', measures: [1, 99], trend: 'optional', breakdowns: [1, 99] }),
  S({ kind: 'sparkline-table', group: 'table', measures: [1, 1], trend: 'required', breakdowns: [0, 1], maxGroups: 50 }),
];

export const wcChartSpec = (kind: WcGalleryKind): WcChartSpec | undefined => WC_CHART_SPECS.find((s) => s.kind === kind);

const ok: WcFit = { fits: true, reason: null };
const no = (key: string, params: Record<string, string | number> = {}): WcFit => ({ fits: false, reason: { key, params } });

/** Can `kind` show a query of this shape? If not, the first reason a person would need to fix. */
export function wcChartFit(kind: WcGalleryKind, shape: WcDataShape): WcFit {
  const spec = wcChartSpec(kind);
  if (!spec) return no('unknown');
  const m = shape.measures;
  if (!m.length) return no('noMeasure');
  const needs = () => no(`needs.${kind}`);
  // ---- structure: measures, trend, breakdowns, relation, comparison
  if (m.length < spec.measures[0] || m.length > spec.measures[1]) return needs();
  const trend = shape.trend;
  if (spec.trend === 'none' && trend) return needs();
  if (spec.trend === 'required' && !trend) return needs();
  if (spec.trend === 'day' && trend !== 'day') return needs();
  if (spec.trend === 'month' && trend !== 'month') return needs();
  if (shape.breakdowns < spec.breakdowns[0] || shape.breakdowns > spec.breakdowns[1]) return needs();
  const dims = shape.breakdowns + (trend ? 1 : 0);
  // Kinds that read a trend and a breakdown as their two axes, or two breakdowns, never three.
  if ((kind === 'stacked-column' || kind === 'heatmap') && dims !== 2) return needs();
  if (kind === 'combo' && dims !== 1) return needs();
  if (kind === 'bar' && ((shape.breakdowns === 2 && m.length > 1) || dims === 0 || (trend && shape.breakdowns > 0))) return needs();
  if (kind === 'dumbbell' && m.length === 1 && !shape.compare) return needs();
  if (kind === 'dumbbell' && m.length === 2 && shape.compare) return needs();
  if (kind === 'treemap' && shape.breakdowns === 2 && !shape.hierarchy) return no('hierarchy', {});
  // A waterfall reads opening → movements → closing; on a plain category list it invents a running total.
  if (kind === 'waterfall' && !shape.bridge) return needs();
  // A box plot needs a spread of values in each group: never a from / to flow, a hierarchy, or one amount by a few
  // categories. Either the host says the second breakdown is the item, or the result shows many items per group.
  if (kind === 'boxplot' && (shape.fromTo || shape.hierarchy || !(shape.distribution ?? (shape.groups != null && shape.groups >= BOX_MIN_ITEMS)))) return needs();
  if (spec.relation === 'hierarchy' && !shape.hierarchy) return no('hierarchy', {});
  if (spec.relation === 'cohort' && !shape.cohort) return needs();
  if (spec.compare && !shape.compare) return needs();
  if (spec.target) {
    const pct = m.length === 1 && m[0].unit === 'pct';
    const pair = m.length === 2 && m[0].unit === m[1].unit;
    if (!shape.target || (!pct && !pair)) return needs();
  }
  // A funnel reads stages in order: an ordered stage breakdown, or measures that fall stage by stage.
  if (kind === 'funnel' && !(shape.breakdowns === 1 ? shape.ordered : shape.decreasing)) return needs();
  if (spec.sameUnit && new Set(m.map((x) => x.unit)).size > 1) return no('units', {});
  if (spec.units && m.some((x) => !spec.units!.includes(x.unit))) return needs();
  if (kind === 'funnel' && ((m.length > 1 && shape.breakdowns > 0) || (m.length === 1 && shape.breakdowns === 0))) return needs();
  // ---- additivity (the semantic catalogue): a part-of-whole form needs parts that add up
  if (spec.additive === 'categories') {
    const bad = m.find((x) => x.additivity === 'non_additive');
    if (bad) return no('notAdditive', { measure: bad.name });
  }
  // ---- values
  if (spec.noNegatives && shape.negatives) return no('negatives', {});
  const cats = shape.categories;
  if (cats != null) {
    if (spec.minCategories && cats < spec.minCategories) return no('tooFew', { n: cats, min: spec.minCategories });
    if (spec.maxCategories && cats > spec.maxCategories) return no('tooMany', { n: cats, max: spec.maxCategories });
  }
  const groups = shape.groups;
  if (groups != null && spec.maxGroups && dims >= 2 && groups > spec.maxGroups) return no('tooManyGroups', { n: groups, max: spec.maxGroups });
  return ok;
}

// ------------------------------------------------------------------ ranking: only what suits the result

/**
 * How well a fitting kind shows this shape: 0 = would mislead (not offered), 1–3 = works but not great ("More
 * options"), 4–6 = also good, 7 and above = a candidate for the recommendation.
 */
function score(kind: WcGalleryKind, x: WcDataShape): number {
  const m = x.measures;
  const units = new Set(m.map((v) => v.unit)).size;
  const cats = x.categories ?? 0;
  const groups = x.groups ?? 0;
  const trend = !!x.trend;
  const b = x.breakdowns;
  const additive = m.every((v) => v.additivity !== 'non_additive');
  switch (kind) {
    case 'kpi':
      return x.target ? 7 : 9;
    case 'gauge':
      return m.length === 1 ? 8 : 9;
    case 'bullet':
      return b === 1 ? 9 : 6;
    case 'bar':
      if (trend) return cats > 24 ? 3 : 5; // columns over time: fine for a few periods
      if (b === 2) return 5;
      if (m.length >= 2) return 8; // grouped bars
      return cats > 25 ? 7 : 9;
    case 'line':
      // 6-Dec-2026 (re-test, Ask trends): over time, two or three points still read as a change, so a line beats columns
      // (5); K1's AUM by quarter has two quarters and drew bars. Without a time axis a short line still says little.
      if (cats > 0 && cats < 4) return trend && cats >= 2 ? (b === 1 && groups > 6 ? 0 : 6) : 2;
      return b === 1 ? (groups <= 6 ? 8 : 0) : 9;
    case 'area':
      if (cats > 0 && cats < 4) return trend && cats >= 2 ? 4 : 1; // 6-Dec-2026 (re-test): also good over a short trend
      return 6;
    case 'sparkline-table':
      return b === 1 ? 6 : 3;
    case 'calendar-heatmap':
    case 'cohort':
      return 10;
    case 'small-multiples':
      return groups >= 2 && groups <= 12 ? 7 : 0;
    case 'stacked-area':
      return groups <= 6 ? 6 : 0;
    case 'stacked-column':
      return b === 2 ? 8 : 5;
    case 'heatmap':
      return b === 2 ? 6 : 4;
    case 'radar':
      return 3;
    case 'combo':
      return units > 1 ? 7 : 2;
    case 'dumbbell':
      return 6;
    case 'pie':
      return cats >= 2 && cats <= 6 ? 6 : 0;
    case 'donut':
      return cats >= 2 && cats <= 6 ? 5 : 0;
    case 'treemap':
      if (b === 2) return 6;
      return cats > 25 ? 6 : cats >= 3 ? 5 : 0;
    case 'sunburst':
      return 7;
    case 'pareto':
      return cats >= 7 ? 5 : 1;
    case 'sankey':
      return x.fromTo ? 10 : 3;
    case 'funnel':
      return m.length > 1 ? 10 : 8; // measures that fall stage by stage are a journey: the funnel says it best
    case 'waterfall':
      return additive && x.negatives ? 5 : 2;
    case 'histogram':
      return cats >= 50 ? 7 : 4;
    case 'boxplot':
      return 5;
    case 'scatter':
      return units > 1 ? 9 : 5;
    case 'bubble':
      return 10;
    default:
      return 0;
  }
}

/** A kind the picker does not offer, and why (shown on the review page only). */
export interface WcHiddenKind {
  readonly kind: WcGalleryKind;
  readonly reason: WcFitReason;
}

export interface WcChartChoices {
  /** The one kind to draw by default; null when no chart suits (the plain views only). */
  readonly recommended: WcGalleryKind | null;
  /** Good alternatives, best first (at most 6). */
  readonly alsoGood: readonly WcGalleryKind[];
  /** Kinds that work but are not great (collapsed under "More options"). */
  readonly more: readonly WcGalleryKind[];
  /** Plain views, always available apart from the charts. */
  readonly views: readonly WcGalleryKind[];
  readonly hidden: readonly WcHiddenKind[];
}

const VIEWS: readonly WcGalleryKind[] = ['table', 'pivot'];

/**
 * The picker's list for a shape: only the kinds that suit the actual result, ranked. Unsuitable kinds are not offered
 * (they come back in `hidden` with the reason, for review pages). Table and pivot are separate plain views.
 */
export function wcChartChoices(shape: WcDataShape): WcChartChoices {
  const hidden: WcHiddenKind[] = [];
  const ranked: { kind: WcGalleryKind; s: number; i: number }[] = [];
  WC_CHART_SPECS.forEach((spec, i) => {
    if (VIEWS.includes(spec.kind)) return;
    const fit = wcChartFit(spec.kind, shape);
    if (!fit.fits) {
      hidden.push({ kind: spec.kind, reason: fit.reason ?? { key: 'unknown', params: {} } });
      return;
    }
    const s = score(spec.kind, shape);
    if (s <= 0) hidden.push({ kind: spec.kind, reason: { key: `weak.${spec.kind}`, params: { n: shape.categories ?? 0, g: shape.groups ?? 0 } } });
    else ranked.push({ kind: spec.kind, s, i });
  });
  ranked.sort((a, b) => b.s - a.s || a.i - b.i);
  const top = ranked[0] && ranked[0].s >= 4 ? ranked[0] : null;
  const rest = ranked.filter((r) => r !== top);
  const alsoGood = rest.filter((r) => r.s >= 4).slice(0, 6);
  const more = rest.filter((r) => !alsoGood.includes(r));
  const views = VIEWS.filter((k) => k !== 'pivot' || shape.breakdowns >= 1 || !!shape.trend);
  return { recommended: top?.kind ?? null, alsoGood: alsoGood.map((r) => r.kind), more: more.map((r) => r.kind), views, hidden };
}

/** Every kind the picker offers for a shape: recommended, also good, more, then the plain views. */
export const wcOfferedKinds = (c: WcChartChoices): WcGalleryKind[] => [...(c.recommended ? [c.recommended] : []), ...c.alsoGood, ...c.more, ...c.views];

/**
 * "Why only these?" for a picker: the data shape in one plain sentence, e.g. "1 amount by 4 Region — these charts fit."
 * `breakdownNames` are the hosts' display names of the breakdowns, in order; text keys under `wc.chartGallery`.
 */
export function wcWhyText(shape: WcDataShape, breakdownNames: readonly string[], t: (key: string, params?: Record<string, unknown>) => string): string {
  const m = shape.measures;
  if (!m.length) return '';
  const unit = (u: string) => t(`wc.chartGallery.unit.${u}`);
  const what = m.length === 1 ? t('wc.chartGallery.whatOne', { unit: unit(m[0].unit) }) : t('wc.chartGallery.whatMany', { n: m.length, units: [...new Set(m.map((x) => unit(x.unit)))].join(', ') });
  const parts: string[] = [];
  if (shape.trend) parts.push(t('wc.chartGallery.over', { n: shape.categories ?? '' }));
  breakdownNames.forEach((name, i) => {
    const n = shape.trend ? (i === 0 ? shape.groups : null) : i === 0 ? shape.categories : i === 1 ? shape.groups : null;
    parts.push(t('wc.chartGallery.by', { n: n ?? '', name }).replace(/ {2,}/g, ' '));
  });
  return t('wc.chartGallery.why', { what, by: parts.join(t('wc.chartGallery.and')) });
}
