import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { TranslocoTestingModule } from '@jsverse/transloco';
import type { Options } from 'highcharts';
import { resetWcMarket, setWcMarket, wcIndiaMarket } from '../format/market';
import { WcBulletBar } from './bullet-bar.component';
import { WcChartCard, WcBulletRow, WcChartKind, WcSeries } from './chart-card.component';
import { wcChartValue, wcTooltipHtml } from './chart-options';
import rootBundle from '../../../../studio/public/i18n/en-GB.json';

/** D-012 (B2): wc-chart-card on Highcharts. jsdom has no layout, so Highcharts never loads; the specs read the options. */
const setup = () =>
  TestBed.configureTestingModule({
    imports: [TranslocoTestingModule.forRoot({ langs: { 'en-GB': rootBundle }, translocoConfig: { availableLangs: ['en-GB'], defaultLang: 'en-GB' }, preloadLangs: true })],
  });

type Opt = Omit<Options, 'series' | 'yAxis'> & { series: Record<string, unknown>[] };
const asOpt = <T = object>(o: Options) => o as unknown as Opt & T;
const optionsOf = (f: { componentInstance: WcChartCard }) => asOpt(f.componentInstance.options());

const rows: WcBulletRow[] = [
  { label: 'Equity', value: 59.1, target: 55, bandMin: 50, bandMax: 60, colour: '--graph-color-1', cells: { cls: 'Equity', w: '59.1', st: { label: 'Within tolerance', tone: 'success' } } },
  { label: 'Fixed income', value: 21.2, target: 30, bandMin: 25, bandMax: 35, warning: 'Outside tolerance −8.8 pp', cells: { cls: 'Fixed income', w: '21.2', st: { label: 'Outside tolerance', tone: 'warning' } } },
];

describe('wc-chart-card bullet kind (CR-F8-02, CR-F6-06)', () => {
  beforeEach(setup);

  const make = () => {
    const f = TestBed.createComponent(WcChartCard);
    f.componentRef.setInput('title', '1 asset class is outside tolerance');
    f.componentRef.setInput('kind', 'bullet');
    f.componentRef.setInput('series', []);
    f.componentRef.setInput('valueFormat', 'percent');
    f.componentRef.setInput('bullets', rows);
    return f;
  };

  it('draws one Highcharts bullet bar per row (target, tolerance band, axis 0-70) with the warning and end label', async () => {
    const f = make();
    f.detectChanges();
    await f.whenStable();
    const el = f.nativeElement as HTMLElement;
    const bars = f.debugElement.queryAll(By.directive(WcBulletBar)).map((d) => d.componentInstance as WcBulletBar);
    expect(bars).toHaveLength(2);
    const opt = asOpt<{ yAxis: { max: number; plotBands: { from: number; to: number }[] } }>(bars[0].options());
    // Axis 0–70 % (the next 10 above the largest band edge, 60); band 50–60; target 55.
    expect(opt.yAxis.max).toBe(70);
    expect(opt.yAxis.plotBands.map((b) => [b.from, b.to])).toEqual([[0, 70], [50, 60]]);
    expect(opt.series[0]['type']).toBe('bullet');
    expect(opt.series[0]['data']).toEqual([{ y: 59.1, target: 55 }]);
    expect(opt.accessibility?.enabled).toBe(false);
    expect(el.querySelectorAll('.wc-cc__brow')[1].querySelector('.wc-cc__bwarn')?.textContent).toContain('Outside tolerance −8.8 pp');
    expect(el.querySelector('.wc-cc__bend')?.textContent).toContain('target');
    expect([...el.querySelectorAll('.wc-cc__legend li')].map((l) => l.textContent?.trim())).toEqual(['Tolerance band', 'Target']);
  });

  it('is one tab stop: arrows move between rows and announce each; the table view shows the host columns and chips', async () => {
    const f = make();
    f.componentRef.setInput('bulletColumns', [
      { id: 'cls', header: 'Asset class' },
      { id: 'w', header: 'Weight (%)', numeric: true },
      { id: 'st', header: 'Status' },
    ]);
    f.detectChanges();
    await f.whenStable();
    const el = f.nativeElement as HTMLElement;
    const plot = el.querySelector<HTMLElement>('.wc-cc__bullets')!;
    expect(plot.getAttribute('tabindex')).toBe('0');
    expect(plot.getAttribute('aria-label')).toContain('Fixed income');
    plot.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
    plot.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
    f.detectChanges();
    expect(el.querySelector('.wc-cc__brow.is-focus .wc-cc__bname')?.textContent).toBe('Fixed income');
    expect(el.querySelector('[aria-live]')?.textContent).toContain('Outside tolerance −8.8 pp');

    f.componentInstance.view.set('table');
    f.detectChanges();
    const heads = [...el.querySelectorAll('thead th')].map((t) => t.textContent?.trim());
    expect(heads).toEqual(['Asset class', 'Weight (%)', 'Status']);
    expect(el.querySelectorAll('tbody wc-status-chip')).toHaveLength(2);
  });

  it('a diverging bullet bar (the drift bar, CR-STR-11) runs from −scale to +scale with the model mark at 0', () => {
    const f = TestBed.createComponent(WcBulletBar);
    f.componentRef.setInput('value', -1.2);
    f.componentRef.setInput('min', -2);
    f.componentRef.setInput('max', 2);
    f.componentRef.setInput('target', 0);
    f.detectChanges();
    const opt = asOpt<{ yAxis: { min: number; max: number } }>(f.componentInstance.options());
    expect([opt.yAxis.min, opt.yAxis.max]).toEqual([-2, 2]);
    expect(opt.series[0]['data']).toEqual([{ y: -1.2, target: 0 }]);
    expect(opt.series[0]['threshold']).toBe(0);
    expect((f.nativeElement as HTMLElement).getAttribute('aria-hidden')).toBe('true');
  });
});

describe('wc-chart-card fan kind and reference lines (CR-F6-01)', () => {
  beforeEach(setup);

  const series: WcSeries[] = [
    { name: '10th percentile', role: 'low', data: [100, 110, 120] },
    { name: '90th percentile', role: 'high', data: [100, 150, 200] },
    { name: 'Median', role: 'median', data: [100, 130, 160] },
    { name: 'Deterministic', role: 'line', data: [100, 128, 158] },
    { name: 'Goal', role: 'reference', data: [150, 150, 150] },
  ];

  it('builds the band as an arearange, a solid median and a dashed reference with no markers', () => {
    const f = TestBed.createComponent(WcChartCard);
    f.componentRef.setInput('title', 'Likely to meet the goal');
    f.componentRef.setInput('kind', 'fan');
    f.componentRef.setInput('series', series);
    f.componentRef.setInput('categories', ['2026', '2027', '2028']);
    f.detectChanges();
    const opt = optionsOf(f);
    const byName = (n: string) => opt.series.find((s) => s['name'] === n)!;
    const band = opt.series[0];
    expect(band['type']).toBe('arearange');
    expect(band['data']).toEqual([[100, 100], [110, 150], [120, 200]]);
    expect(byName('Median')['dashStyle']).toBe('Solid');
    expect((byName('Goal')['marker'] as { enabled: boolean }).enabled).toBe(false);
    expect(byName('Goal')['dashStyle']).toBe('Dash');
    const legend = [...(f.nativeElement as HTMLElement).querySelectorAll('.wc-cc__legend li')].map((l) => l.textContent?.trim());
    expect(legend).toEqual(['10th to 90th percentile range', 'Median', 'Deterministic', 'Goal']);
  });

  it('offers the money-basis toggle and a reference line on a plain line chart', () => {
    const f = TestBed.createComponent(WcChartCard);
    f.componentRef.setInput('title', 'Projection');
    f.componentRef.setInput('kind', 'line');
    f.componentRef.setInput('series', [{ name: 'Value', data: [1, 2] }, { name: 'Target', data: [2, 2], reference: true }]);
    f.componentRef.setInput('categories', ['a', 'b']);
    f.componentRef.setInput('basisOptions', [{ value: 'today', label: "Today's money" }, { value: 'future', label: 'Future money' }]);
    f.componentRef.setInput('basis', 'future');
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    expect(el.querySelector('.wc-cc__basis')).not.toBeNull();
    expect(el.querySelector('.wc-cc__marker.is-reference')).not.toBeNull();
    expect((optionsOf(f).series[1]['marker'] as { enabled: boolean }).enabled).toBe(false);
  });
});

describe('wc-chart-card on Highcharts: every kind renders its series and its table (D-012)', () => {
  beforeEach(setup);

  const cats = ['Q1', 'Q2', 'Q3'];
  const two: WcSeries[] = [
    { name: 'Strategy', data: [4, -2, 6] },
    { name: 'Nifty 50 TRI', data: [3, 1, 5], benchmark: true },
  ];
  const cases: [WcChartKind, string, boolean | undefined][] = [
    ['line', 'line', false],
    ['area', 'area', false],
    ['stacked-area', 'area', false],
    ['bar', 'column', false],
    ['column', 'column', false],
    ['stacked-bar', 'column', false],
    ['stacked-column', 'column', false],
    ['bar-horizontal', 'bar', true],
  ];

  const make = (kind: WcChartKind, s: WcSeries[], c = cats) => {
    const f = TestBed.createComponent(WcChartCard);
    f.componentRef.setInput('title', 'Returns by quarter');
    f.componentRef.setInput('kind', kind);
    f.componentRef.setInput('series', s);
    f.componentRef.setInput('categories', c);
    f.componentRef.setInput('valueFormat', 'percent');
    f.detectChanges();
    return f;
  };
  const tableRows = (f: ReturnType<typeof make>) => {
    f.componentInstance.view.set('table');
    f.detectChanges();
    return [...(f.nativeElement as HTMLElement).querySelectorAll('tbody tr')].map((r) => [...r.children].map((c) => c.textContent?.trim()));
  };

  for (const [kind, type, inverted] of cases) {
    it(`${kind}: Highcharts ${type}, ${inverted ? 'inverted' : 'upright'}, with a table row per category`, () => {
      const f = make(kind, two);
      const opt = optionsOf(f);
      expect(opt.series.map((s) => s['type'])).toEqual([type, type]);
      expect(opt.series[0]['data']).toEqual([4, -2, 6]);
      expect(opt.chart?.inverted).toBe(inverted);
      expect(opt.series[0]['stacking']).toBe(kind.startsWith('stacked') ? 'normal' : undefined);
      expect(opt.credits?.enabled).toBe(false);
      expect(opt.exporting?.enabled).toBe(false);
      expect(opt.accessibility?.enabled).toBe(true);
      expect(opt.accessibility?.description).toContain('Returns by quarter');
      expect(tableRows(f)).toEqual([
        ['Q1', '4.00%', '3.00%'],
        ['Q2', '−2.00%', '1.00%'],
        ['Q3', '6.00%', '5.00%'],
      ]);
    });
  }

  it('the benchmark is grey and dashed with no markers; the strategy solid; a negative value adds the zero line', () => {
    const f = make('line', two);
    const opt = asOpt<{ yAxis: { plotLines: { value: number }[]; softMin?: number } }>(f.componentInstance.options());
    expect(opt.series[0]['dashStyle']).toBe('Solid');
    expect(opt.series[1]['dashStyle']).toBe('Dash');
    expect((opt.series[1]['marker'] as { enabled: boolean }).enabled).toBe(false);
    expect(opt.yAxis.plotLines.map((l) => l.value)).toEqual([0]);
    expect(opt.yAxis.softMin).toBe(0);
  });

  it('donut: a pie with a 60% hole, one slice per category, and a Part table', () => {
    const f = make('donut', [{ name: 'Allocation', data: [60, 30, 10] }], ['Equity', 'Debt', 'Cash']);
    const opt = optionsOf(f);
    expect(opt.series[0]['type']).toBe('pie');
    expect(opt.series[0]['innerSize']).toBe('60%');
    expect((opt.series[0]['data'] as { name: string; y: number }[]).map((d) => [d.name, d.y])).toEqual([['Equity', 60], ['Debt', 30], ['Cash', 10]]);
    expect(tableRows(f)).toEqual([['Equity', '60.00%'], ['Debt', '30.00%'], ['Cash', '10.00%']]);
  });

  // 30-Nov-2026 UX fix 13: a part-of-whole legend carries each part's value and share, and the donut names its total.
  it('donut: legend items carry value and share (a sliver reads "< 0.1%"), the hole shows the total', () => {
    const f = make('donut', [{ name: 'AUM', data: [700, 299.5, 0.4, 0] }], ['Fixed income', 'Equity', 'Takaful', 'Cash']);
    f.componentRef.setInput('valueFormat', 'number');
    f.detectChanges();
    const legend = [...(f.nativeElement as HTMLElement).querySelectorAll('.wc-cc__legend li')].map((l) => l.querySelector('.wc-cc__lgval')?.textContent?.trim());
    expect(legend[0]).toContain('70');
    expect(legend[0]).toContain('%');
    expect(legend[2]).toContain('< 0.1');
    expect(legend[3]).toMatch(/0/);
    const title = (optionsOf(f) as unknown as { title?: { text?: string } }).title?.text ?? '';
    expect(title).toContain('Total');
    expect(title).toContain('1,000');
  });

  it('dumbbell: series 0 the hollow ring (low), series 1 the solid dot (high), on inverted rows', () => {
    const f = make('dumbbell', [{ name: 'Benchmark', data: [8, 10] }, { name: 'Strategy', data: [11, 9] }], ['Bluechip', 'Emerging']);
    const opt = optionsOf(f);
    expect(opt.series[0]['type']).toBe('dumbbell');
    expect(opt.series[0]['data']).toEqual([{ low: 8, high: 11 }, { low: 10, high: 9 }]);
    expect(opt.chart?.inverted).toBe(true);
    expect([...(f.nativeElement as HTMLElement).querySelectorAll('.wc-cc__marker')].map((m) => m.classList.contains('is-ring'))).toEqual([true, false]);
    expect(tableRows(f)).toEqual([['Bluechip', '8.00%', '11.00%'], ['Emerging', '10.00%', '9.00%']]);
  });

  it('waterfall (the AUM bridge): changes as up / down bars, the closing bar a running total, the table fills the total', () => {
    // jsdom has no stylesheet: give the three palette slots the waterfall uses a value, so the colours can be told apart.
    ['#7c5cc4', '#008c9c', '#c0392b'].forEach((c, i) => document.documentElement.style.setProperty(`--graph-color-${i + 1}`, c));
    const f = TestBed.createComponent(WcChartCard);
    f.componentRef.setInput('title', 'AUM bridge');
    f.componentRef.setInput('kind', 'waterfall');
    f.componentRef.setInput('valueFormat', 'money');
    f.componentRef.setInput('categories', ['Opening', 'New money', 'Redemptions', 'Markets', 'Closing']);
    f.componentRef.setInput('series', [{ name: 'AUM', data: [1000, 200, -150, 50, null], totals: [4] }]);
    f.detectChanges();
    const data = optionsOf(f).series[0]['data'] as { y?: number; isSum?: boolean; color?: string }[];
    expect(optionsOf(f).series[0]['type']).toBe('waterfall');
    // B5: the opening and the closing bar are balances and share the total colour; only movements are up / down.
    expect(data[0].color).toBe(data[4].color);
    expect(data[1].color).toBe(data[3].color);
    expect(new Set([data[0].color, data[1].color, data[2].color]).size).toBe(3);
    expect(data[2].y).toBe(-150);
    expect(data[4].isSum).toBe(true);
    expect(tableRows(f).at(-1)).toEqual(['Closing', '£1,100.00']);
    expect([...(f.nativeElement as HTMLElement).querySelectorAll('.wc-cc__legend li')]).toHaveLength(0);
    [1, 2, 3].forEach((i) => document.documentElement.style.removeProperty(`--graph-color-${i}`));
  });
});

describe('chart options factory: India money and percentage points (D-012)', () => {
  afterEach(() => resetWcMarket());

  it('formats ₹ as lakh / crore on axes and in full in tooltips; pp signed', () => {
    setWcMarket(wcIndiaMarket({ apiBasePath: '/api/pms/v1', recordNoun: 'client' }));
    expect(wcChartValue(45_200_000, 'money', 'axis')).toBe('₹4.52 Cr');
    expect(wcChartValue(452_000, 'money', 'axis')).toBe('₹4.52 L');
    expect(wcChartValue(1_234_567.5, 'money', 'full')).toBe('₹12,34,567.50');
    expect(wcChartValue(2.4, 'pp', 'axis')).toBe('+2.4 pp');
    expect(wcChartValue(-0.25, 'pp', 'full')).toBe('−0.25 pp');
    expect(wcChartValue(null, 'pp', 'full', 'No value')).toBe('No value');
  });

  it('builds the RM Office tooltip: header, then a row per series with the full value, HTML escaped', () => {
    const html = wcTooltipHtml('Q1 <2026>', [{ name: 'Strategy & co', colour: '#7D57C1', value: '4.00%' }]);
    expect(html).toContain('Q1 &lt;2026&gt;');
    expect(html).toContain('Strategy &amp; co:');
    expect(html).toContain('<b>4.00%</b>');
  });
});
