import type { Options } from 'highcharts';
import { wcBins, wcMix, wcQuartiles } from './chart-data';
import { type WcDataShape, type WcGalleryKind, type WcShapeMeasure, wcChartChoices, wcChartFit, wcOfferedKinds, wcWhyText } from './chart-fit';
import { type WcKindContext, wcCalendarCells, wcKindHasData, wcKindOmitted, wcKindOptions, wcKindTable, wcPareto } from './chart-kinds';
import type { WcChartPalette } from './chart-theme';

/** Chart gallery (26 Nov 2026): the one place that decides which chart kinds suit a result, with the product owner's worked examples. */

const amount = (name = 'AUM', additivity: WcShapeMeasure['additivity'] = 'semi_additive'): WcShapeMeasure => ({ name, unit: 'amount', additivity });
const flow = (name = 'Net new money'): WcShapeMeasure => ({ name, unit: 'amount', additivity: 'additive' });
const count = (name = 'Active clients'): WcShapeMeasure => ({ name, unit: 'count', additivity: 'semi_additive' });
const ratio = (name = 'Target attainment'): WcShapeMeasure => ({ name, unit: 'pct', additivity: 'non_additive' });

const shape = (s: Partial<WcDataShape>): WcDataShape => ({
  measures: [amount()],
  trend: null,
  breakdowns: 0,
  hierarchy: false,
  fromTo: false,
  cohort: false,
  compare: false,
  categories: null,
  groups: null,
  negatives: false,
  ...s,
});

const offered = (s: Partial<WcDataShape>) => new Set<WcGalleryKind>(wcOfferedKinds(wcChartChoices(shape(s))));
const expectOffers = (s: Partial<WcDataShape>, yes: WcGalleryKind[], no: WcGalleryKind[]) => {
  const o = offered(s);
  for (const k of yes) expect([k, o.has(k)]).toEqual([k, true]);
  for (const k of no) expect([k, o.has(k)]).toEqual([k, false]);
};

describe('chart fit — only the kinds that suit the result (worked examples)', () => {
  it('one measure, no breakdown: KPI (gauge and bullet only with a target); no bar, pie or line', () => {
    expectOffers({ measures: [amount()], categories: 1 }, ['kpi'], ['bar', 'pie', 'line', 'gauge', 'bullet', 'treemap']);
    expect(wcChartChoices(shape({ measures: [amount()] })).recommended).toBe('kpi');
    expectOffers({ measures: [ratio()], target: true }, ['kpi', 'gauge', 'bullet'], ['bar', 'pie', 'line']);
  });

  it('one measure over time: line, area, column, table with trends; calendar heatmap only when daily; no KPI or pie', () => {
    expectOffers({ trend: 'month', categories: 12 }, ['line', 'area', 'bar', 'sparkline-table'], ['kpi', 'pie', 'calendar-heatmap']);
    expect(wcChartChoices(shape({ trend: 'month', categories: 12 })).recommended).toBe('line');
    expectOffers({ trend: 'day', categories: 40, measures: [flow('Meetings')] }, ['calendar-heatmap', 'line'], ['kpi', 'pie']);
  });

  it('one additive measure by a category with up to 6 values: bar, pie / donut, treemap; funnel only for ordered stages; no KPI or line', () => {
    const s = { measures: [flow()], breakdowns: 1, categories: 4 };
    expectOffers(s, ['bar', 'pie', 'donut', 'treemap'], ['kpi', 'line', 'funnel']);
    expect(wcChartChoices(shape(s)).recommended).toBe('bar');
    expectOffers({ ...s, ordered: true, measures: [{ name: 'Orders', unit: 'count', additivity: 'additive' }] }, ['funnel'], []);
  });

  it('7 to 25 values: bar, treemap, pareto; the pie is hidden', () => {
    expectOffers({ measures: [flow()], breakdowns: 1, categories: 12 }, ['bar', 'treemap', 'pareto'], ['pie', 'donut']);
  });

  it('past 25 values: horizontal bar (top 25), treemap, and the table', () => {
    const c = wcChartChoices(shape({ measures: [flow()], breakdowns: 1, categories: 40 }));
    expect(c.recommended).toBe('bar');
    expectOffers({ measures: [flow()], breakdowns: 1, categories: 40 }, ['bar', 'treemap', 'table'], ['pie']);
  });

  it('a point-in-time measure over time: line or area, never a stacked area summed across time', () => {
    expectOffers({ measures: [amount()], trend: 'month', categories: 12 }, ['line', 'area'], ['stacked-area', 'stacked-column']);
  });

  it('a ratio: no pie, treemap or stacked chart (parts must add up)', () => {
    expectOffers({ measures: [ratio()], breakdowns: 1, categories: 4 }, ['bar'], ['pie', 'donut', 'treemap', 'pareto', 'waterfall']);
    expectOffers({ measures: [ratio()], breakdowns: 2, categories: 4, groups: 3 }, [], ['stacked-column', 'sunburst', 'sankey']);
    expect(wcChartFit('treemap', shape({ measures: [ratio()], breakdowns: 1, categories: 4 })).reason).toEqual({ key: 'notAdditive', params: { measure: 'Target attainment' } });
  });

  it('two measures in one unit by a category: grouped bar and dumbbell', () => {
    const s = { measures: [amount('AUM this quarter'), amount('AUM last quarter')], breakdowns: 1, categories: 5 };
    expectOffers(s, ['bar', 'dumbbell'], ['pie', 'kpi']);
    expect(wcChartChoices(shape(s)).recommended).toBe('bar');
  });

  it('two measures in different units: scatter, or column and line with two labelled axes', () => {
    expectOffers({ measures: [amount(), count()], breakdowns: 1, categories: 10 }, ['scatter', 'combo'], ['bar', 'line', 'pie']);
    expectOffers({ measures: [amount(), count()], trend: 'month', categories: 12 }, ['combo'], ['line']);
  });

  it('three measures: bubble', () => {
    expect(wcChartChoices(shape({ measures: [amount(), { name: 'Yield', unit: 'bps', additivity: 'non_additive' }, count()], breakdowns: 1, categories: 30 })).recommended).toBe('bubble');
  });

  it('two categories and one additive measure: stacked bar, heatmap, two-level treemap, sunburst', () => {
    expectOffers({ measures: [amount()], breakdowns: 2, hierarchy: true, categories: 5, groups: 4 }, ['stacked-column', 'heatmap', 'treemap', 'sunburst'], ['pie', 'line', 'kpi']);
    // A treemap of two unrelated breakdowns would invent a hierarchy.
    expectOffers({ measures: [amount()], breakdowns: 2, hierarchy: false, categories: 5, groups: 4 }, ['stacked-column', 'heatmap'], ['treemap', 'sunburst']);
  });

  it('a from / to pair: sankey, recommended', () => {
    expect(wcChartChoices(shape({ measures: [flow('Switched value')], breakdowns: 2, fromTo: true, categories: 6, groups: 7 })).recommended).toBe('sankey');
  });

  it('a category over time: small multiples, stacked area if additive, multi-line up to 6 series', () => {
    expectOffers({ measures: [flow()], breakdowns: 1, trend: 'month', categories: 12, groups: 4 }, ['small-multiples', 'stacked-area', 'line'], ['pie', 'kpi']);
    expectOffers({ measures: [flow()], breakdowns: 1, trend: 'month', categories: 12, groups: 9 }, ['small-multiples'], ['line', 'stacked-area']);
  });

  it('a measure against its target: gauge and bullet', () => {
    expectOffers({ measures: [amount('NNM'), amount('NNM target')], target: true }, ['gauge', 'bullet'], ['pie']);
  });

  it('a value distribution: histogram for one detailed breakdown, box plot for groups of items', () => {
    expectOffers({ measures: [{ name: 'Average ticket', unit: 'amount', additivity: 'non_additive' }], breakdowns: 1, categories: 120 }, ['histogram'], ['pie', 'kpi']);
    expectOffers({ measures: [{ name: 'Average ticket', unit: 'amount', additivity: 'non_additive' }], breakdowns: 2, categories: 3, groups: 300 }, ['boxplot'], ['pie']);
  });

  it('keeps table and pivot as plain views apart from the charts; nothing to chart leaves no recommendation', () => {
    const c = wcChartChoices(shape({ measures: [flow()], breakdowns: 1, categories: 4 }));
    expect(c.views).toEqual(['table', 'pivot']);
    expect([c.recommended, ...c.alsoGood, ...c.more]).not.toContain('table');
    expect(c.alsoGood.length).toBeLessThanOrEqual(6);
    expect(wcChartChoices(shape({ measures: [] })).recommended).toBeNull();
  });

  it('says the shape in one sentence for "Why only these?"', () => {
    const text: Record<string, string> = { 'wc.chartGallery.why': '{{what}}{{by}}: fit', 'wc.chartGallery.whatOne': '1 {{unit}}', 'wc.chartGallery.unit.amount': 'amount', 'wc.chartGallery.by': ' by {{n}} {{name}}' };
    const t = (k: string, p: Record<string, unknown> = {}) => (text[k] ?? k).replace(/\{\{(\w+)\}\}/g, (_, x: string) => String(p[x] ?? ''));
    expect(wcWhyText(shape({ breakdowns: 1, categories: 4 }), ['Region'], t)).toBe('1 amount by 4 Region: fit');
  });
});

// ------------------------------------------------------------------ the added kinds (options, table view, selection)

const P: WcChartPalette = { series: ['#111111', '#222222', '#333333', '#444444'], other: '#555555', text: '#384b54', axis: '#cccccc', grid: '#eeeeee', tooltipBg: '#ffffff', tooltipBorder: '#cccccc', ink: '#061e29', benchmark: '#777777', surface: '#ffffff', track: '#f5f5f5', band: '#eeeeee', focus: '#0000ff', font: 'Lato' };
const ctx = (c: Partial<WcKindContext>): WcKindContext => ({
  kind: 'pie',
  title: 'T',
  categories: [],
  series: [],
  nodes: [],
  links: [],
  points: [],
  days: [],
  distributions: [],
  target: null,
  axis: {},
  formats: {},
  fmt: 'number',
  p: P,
  pal: P.series,
  base: { chart: {}, xAxis: { labels: {} }, yAxis: { labels: {} }, tooltip: {}, plotOptions: {} } as Options,
  xs: false,
  height: 260,
  locale: 'en-GB',
  t: (k) => k,
  classOf: () => '',
  onClick: () => undefined,
  ...c,
});
interface S { type: string; data: Record<string, unknown>[]; nodes?: Record<string, unknown>[] }
const series0 = (o: Options) => (o.series as unknown as S[])[0];

describe('chart kinds — options, table view, selection', () => {
  it('treemap: hierarchy with drill, a stable key per node, the selected outlined and the rest dimmed', () => {
    const nodes = [{ id: 'Equity', name: 'Equity' }, { id: 'Equity › Fund A', parent: 'Equity', name: 'Fund A', value: 60 }, { id: 'Debt', name: 'Debt' }, { id: 'Debt › Bond B', parent: 'Debt', name: 'Bond B', value: 40 }];
    const o = wcKindOptions(ctx({ kind: 'treemap', nodes, classOf: (k) => (k === 'Equity' ? 'wc-pt-sel' : 'wc-pt-dim') }));
    const s = series0(o) as S & { allowTraversingTree: boolean };
    expect(s.type).toBe('treemap');
    expect(s.allowTraversingTree).toBe(true);
    expect(s.data.find((d) => d['id'] === 'Equity')?.['className']).toBe('wc-pt-sel');
    expect(s.data.find((d) => d['id'] === 'Debt')?.['className']).toBe('wc-pt-dim');
    expect(wcKindTable(ctx({ kind: 'treemap', nodes }))?.rows.map((r) => r.cells[0])).toEqual(['Equity › Fund A', 'Debt › Bond B']);
  });

  it('sankey: one colour per name on both sides of a switch; links keyed "from → to"; missing links counted, not drawn', () => {
    const links = [{ from: 'from:Equity', to: 'to:Debt', fromLabel: 'Equity', toLabel: 'Debt', value: 10 }, { from: 'from:Debt', to: 'to:Equity', fromLabel: 'Debt', toLabel: 'Equity', value: 5 }, { from: 'from:Gold', to: 'to:Equity', fromLabel: 'Gold', toLabel: 'Equity', value: null }];
    const s = series0(wcKindOptions(ctx({ kind: 'sankey', links })));
    const colour = (id: string) => s.nodes?.find((n) => n['id'] === id)?.['color'];
    expect(colour('from:Equity')).toBe(colour('to:Equity'));
    expect(s.data.map((d) => (d['custom'] as { key: string }).key)).toEqual(['Equity → Debt', 'Debt → Equity']);
    expect(wcKindOmitted({ kind: 'sankey', series: [], nodes: [], links })).toBe(1);
  });

  it('heatmap: a missing cell is "no data" (track colour), never zero; cohort leaves it blank', () => {
    const series = [{ name: 'North', data: [1, null] }, { name: 'South', data: [3, 4] }];
    const h = series0(wcKindOptions(ctx({ kind: 'heatmap', categories: ['Buy', 'Sell'], series }))) as S & { nullColor: string };
    expect(h.nullColor).toBe(P.track);
    expect(h.data[1]).toMatchObject({ x: 1, y: 0, value: null, custom: { key: 'North · Sell' } });
    expect((series0(wcKindOptions(ctx({ kind: 'cohort', categories: ['Buy', 'Sell'], series }))) as S & { nullColor: string }).nullColor).toBe('transparent');
  });

  it('pie, funnel, gauge, combo and pareto read and table their data', () => {
    expect(wcKindTable(ctx({ kind: 'pie', categories: ['A', 'B'], series: [{ name: 'AUM', data: [3, 1] }] }))?.rows[0].cells).toEqual(['A', '3', '75.00%']);
    expect(wcKindTable(ctx({ kind: 'funnel', categories: ['Leads', 'Clients'], series: [{ name: 'n', data: [200, 50] }] }))?.rows[1].cells.slice(2)).toEqual(['25.00%', '25.00%']);
    expect(wcKindTable(ctx({ kind: 'gauge', fmt: 'number', series: [{ name: 'NNM', data: [80] }, { name: 'Target', data: [100] }] }))?.rows[0].cells[3]).toBe('80.00%');
    const combo = wcKindOptions(ctx({ kind: 'combo', categories: ['Jan'], fmt: 'money', series: [{ name: 'AUM', data: [1] }, { name: 'Clients', data: [2], format: 'number' }], axis: { y: 'AUM', y2: 'Clients' } }));
    expect((combo.yAxis as { title: { text: string } }[]).map((a) => a.title.text)).toEqual(['AUM', 'Clients']);
    expect(wcPareto(['a', 'b', 'c'], [1, 3, null]).map((r) => [r.name, Math.round(r.cumulative)])).toEqual([['b', 75], ['a', 100]]);
  });

  it('empty when every value is missing; helpers bin, quartile, mix and lay out a calendar', () => {
    expect(wcKindHasData({ kind: 'scatter', series: [], nodes: [], links: [], points: [{ name: 'x', x: null, y: 1 }], days: [], distributions: [] })).toBe(false);
    expect(wcBins([1, 2, 3, 4, 50]).reduce((n, b) => n + b.count, 0)).toBe(5);
    expect(wcQuartiles([1, 2, 3, 4, 5])).toMatchObject({ min: 1, q1: 2, median: 3, q3: 4, max: 5, n: 5 });
    expect(wcMix('#000000', '#ffffff', 0.5)).toBe('#808080');
    // 30-Nov-2026 (chart showcase): the grid spans whole months (1 Nov 2026 is a Sunday, so the first week starts 26 Oct).
    const cal = wcCalendarCells([{ date: '2026-11-04', value: 2 }, { date: '2026-11-10', value: null }]);
    expect(cal.cells[0]).toMatchObject({ date: '2026-11-01', x: 0, y: 6, value: null });
    expect(cal.cells.find((c) => c.date === '2026-11-04')).toMatchObject({ x: 1, y: 2, value: 2 });
    expect(cal.weeks.slice(0, 2)).toEqual(['2026-10-26', '2026-11-02']);
  });
});

describe('chart fit — box plot and waterfall only where they are honest (demo review, 26 Nov 2026)', () => {
  const avg = { name: 'Average ticket', unit: 'amount', additivity: 'non_additive' } as const;
  it('box plot is NOT offered for a from / to flow', () => {
    expectOffers({ measures: [flow('Switched amount')], breakdowns: 2, fromTo: true, categories: 5, groups: 5 }, ['sankey'], ['boxplot']);
    expectOffers({ measures: [flow('Switched amount')], breakdowns: 2, fromTo: true, categories: 5, groups: 40 }, [], ['boxplot']);
  });
  it('box plot is NOT offered for one amount by categories (no spread inside a group)', () => {
    expectOffers({ measures: [amount()], breakdowns: 2, categories: 4, groups: 3 }, [], ['boxplot']);
    expectOffers({ measures: [amount()], breakdowns: 2, hierarchy: true, categories: 4, groups: 30 }, [], ['boxplot']);
    expectOffers({ measures: [amount()], breakdowns: 1, categories: 4 }, ['bar'], ['boxplot']);
  });
  it('box plot IS offered for a real distribution (many items per group, or the host says so)', () => {
    expectOffers({ measures: [avg], breakdowns: 2, categories: 3, groups: 300 }, ['boxplot'], []);
    expectOffers({ measures: [avg], breakdowns: 2, categories: 3, groups: 4, distribution: true }, ['boxplot'], []);
  });
  it('waterfall is NOT offered for a plain category list such as regions', () => {
    expectOffers({ measures: [flow()], breakdowns: 1, categories: 4 }, ['bar'], ['waterfall']);
    expectOffers({ measures: [flow()], breakdowns: 1, categories: 6, negatives: true }, ['bar'], ['waterfall']);
  });
  it('waterfall IS offered for a bridge (ordered opening → movements → closing)', () => {
    expectOffers({ measures: [flow('AUM movement')], breakdowns: 1, categories: 5, negatives: true, bridge: true }, ['waterfall'], []);
  });
});

// 6-Dec-2026 (re-test, Ask trends): a short trend (K1: AUM by quarter, two quarters) is a line, not columns.
describe('chart fit — short trends', () => {
  it('recommends a line over two or three periods, area also good', () => {
    for (const categories of [2, 3]) {
      const c = wcChartChoices(shape({ trend: 'quarter', categories }));
      expect(c.recommended).toBe('line');
      expect(c.alsoGood).toContain('area');
    }
  });
  it('a single period is not a line; without time a short series stays bars', () => {
    expect(wcChartChoices(shape({ trend: 'quarter', categories: 1 })).recommended).not.toBe('line');
    expect(wcChartChoices(shape({ breakdowns: 1, categories: 3 })).recommended).not.toBe('line');
  });
});
