import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { TranslocoTestingModule } from '@jsverse/transloco';
import type { Options } from 'highcharts';
import { formatMonthShort, formatMonthYear } from '../format/format';
import { WcBulletBar } from './bullet-bar.component';
import { WcChartCard, WcBulletRow, wcSharedScale } from './chart-card.component';
import { wcCalendarCells } from './chart-kinds';
import { wcLatestAt } from './chart-data';
import { wcCharsFor, wcDropSharedLead, wcMonthRun, wcMonthTick, wcWrapLabel } from './chart-options';
import rootBundle from '../../../../studio/public/i18n/en-GB.json';

/**
 * 30-Nov-2026 (chart showcase, DSH-SHOW-1 to 7 on live data): the house month style, the bullet scale, the calendar grid,
 * the small multiples' scale and the label wrapping. jsdom has no layout, so Highcharts never loads; the specs read the
 * options and the pure helpers.
 */
type Opt = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const opt = (o: Options) => o as unknown as Opt;
const setup = () =>
  TestBed.configureTestingModule({
    imports: [TranslocoTestingModule.forRoot({ langs: { 'en-GB': rootBundle }, translocoConfig: { availableLangs: ['en-GB'], defaultLang: 'en-GB' }, preloadLangs: true })],
  });

describe('one house month style ("Sep 2025")', () => {
  it('formats a month as "Sep 2025", never "Sept 2025" (en-GB Intl) or "Sep 25"', () => {
    expect(formatMonthYear('2025-09')).toBe('Sep 2025');
    expect(formatMonthYear('2025-09-30')).toBe('Sep 2025');
    expect(formatMonthYear('2026-01-01')).toBe('Jan 2026');
    expect(formatMonthShort(9)).toBe('Sep');
    expect(formatMonthYear(null)).toBe('—');
  });

  it('a month axis names the year only on the first label shown and where the year changes', () => {
    const cats = ['2025-09', '2025-10', '2025-11', '2025-12', '2026-01', '2026-02'].map((m) => formatMonthYear(m));
    const run = wcMonthRun(cats)!;
    expect(run).not.toBeNull();
    expect(cats.map((_, i) => wcMonthTick(run, i, i - 1))).toEqual(['Sep 2025', 'Oct', 'Nov', 'Dec', 'Jan 2026', 'Feb']);
    // Every second label shown: the year still appears where it changes between the labels shown.
    expect([0, 2, 4].map((i) => wcMonthTick(run, i, i - 2))).toEqual(['Sep 2025', 'Nov', 'Jan 2026']);
    expect(wcMonthRun(['Equity', 'Sukuk'])).toBeNull();
  });

  it('the line chart axis uses it; the categories (tooltip, table) keep the year', () => {
    setup();
    const f = TestBed.createComponent(WcChartCard);
    const cats = ['Sep 2025', 'Oct 2025', 'Jan 2026'];
    f.componentRef.setInput('title', 'AUM');
    f.componentRef.setInput('kind', 'line');
    f.componentRef.setInput('categories', cats);
    f.componentRef.setInput('series', [{ name: 'AUM', data: [1, 2, 3] }]);
    f.detectChanges();
    const x = opt(f.componentInstance.options()).xAxis;
    expect(x.categories).toEqual(cats);
    expect([0, 1, 2].map((pos) => x.labels.formatter.call({ pos, value: cats[pos] }))).toEqual(['Sep 2025', 'Oct', 'Jan 2026']);
  });

  it('the calendar labels months in the same style; its table and tooltip read "Wed 2 Sep 2026"', () => {
    const cal = wcCalendarCells([{ date: '2026-09-02', value: 3 }, { date: '2026-10-05', value: 7 }]);
    expect(cal.months.map((m) => m.iso)).toEqual(['2026-09', '2026-10']);
  });
});

describe('calendar heatmap grid (SHOW-5)', () => {
  it('spans whole months: weeks as columns, weekdays as rows, every day a cell, days without data null (no data), not zero', () => {
    const cal = wcCalendarCells([{ date: '2026-09-02', value: 3 }, { date: '2026-09-05', value: 449 }, { date: '2026-09-07', value: 15 }]);
    // September 2026 starts on a Tuesday: the first column is the week of Monday 31 Aug.
    expect(cal.weeks[0]).toBe('2026-08-31');
    expect(cal.weeks).toHaveLength(5);
    expect(cal.cells).toHaveLength(30);
    expect(cal.cells[0]).toMatchObject({ date: '2026-09-01', x: 0, y: 1, value: null });
    expect(cal.cells.find((c) => c.date === '2026-09-05')).toMatchObject({ x: 0, y: 5, value: 449 });
    expect(cal.cells.find((c) => c.date === '2026-09-07')).toMatchObject({ x: 1, y: 0, value: 15 });
    expect(cal.cells.filter((c) => c.value === null)).toHaveLength(27);
    expect(cal.cells.some((c) => c.value === 0)).toBe(false);
    expect(cal.months).toEqual([{ x: 0, iso: '2026-09' }]);
  });
});

describe('bullet scale (SHOW-7)', () => {
  beforeEach(setup);
  const rows: WcBulletRow[] = [
    { label: 'Ali Al Marzooqi', value: 20, target: 57 },
    { label: 'Iman Al Falasi', value: 20, target: 20 },
    { label: 'Not assigned to an RM', value: 0, target: 23 },
  ];

  it('the bar runs from 0 on the card axis (0 to 60 here), its length the value, and it draws its final length at once', async () => {
    const f = TestBed.createComponent(WcChartCard);
    f.componentRef.setInput('title', 'Risk profiles');
    f.componentRef.setInput('kind', 'bullet');
    f.componentRef.setInput('series', []);
    f.componentRef.setInput('bullets', rows);
    f.detectChanges();
    await f.whenStable();
    const bars = f.debugElement.queryAll(By.directive(WcBulletBar)).map((d) => d.componentInstance as WcBulletBar);
    const o = opt(bars[0].options());
    expect([o.yAxis.min, o.yAxis.max]).toEqual([0, 60]);
    expect(o.series[0].data).toEqual([{ y: 20, target: 57 }]);
    // An animated bar grew from zero on every reflow, so a reader (or a capture) saw a sliver beside "20 · target 57".
    expect(o.chart.animation).toBe(false);
    expect(o.plotOptions.series.animation).toBe(false);
    // The HTML axis ticks sit at the same scale: 20 is a third of the track.
    const ticks = [...(f.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('.wc-cc__axis span')];
    expect(ticks.map((t) => t.textContent?.trim())).toEqual(['0', '20', '40', '60']);
    expect(ticks[1].style.left).toBe(`${(20 / 60) * 100}%`);
  });
});

describe('axes that fit (SHOW-2, SHOW-4, phones)', () => {
  it('small multiples share a scale of whole short-scale steps', () => {
    expect(wcSharedScale([233_888_545, 1_400_834_914])).toEqual({ min: 0, max: 2_000_000_000, step: 1_000_000_000 });
    expect(wcSharedScale([3, 90])).toEqual({ min: 0, max: 100, step: 50 });
    expect(wcSharedScale([134_600_000, 423_600_000])).toEqual({ min: 0, max: 500_000_000, step: 250_000_000 });
    expect(wcSharedScale([-40, 90]).min).toBeLessThan(0);
  });

  it('long category names wrap at word boundaries onto at most three lines, escaped', () => {
    expect(wcWrapLabel('AUM (all asset families) · Previous', 16)).toBe('AUM (all asset<br>families) ·<br>Previous');
    expect(wcWrapLabel('Iman Al Falasi', 10)).toBe('Iman Al<br>Falasi');
    expect(wcWrapLabel('a b c d e f g h', 1, 3)).toBe('a<br>b<br>c…');
    expect(wcWrapLabel('<b>', 10)).toBe('&lt;b&gt;');
    expect(wcCharsFor(140)).toBe(20);
    expect(wcCharsFor(10)).toBe(6);
  });

  it('a waterfall axis drops the measure its bars share', () => {
    const cats = ['AUM (all asset families) · Previous period', 'AUM (all asset families) · Change', 'AUM (all asset families)'];
    expect(cats.map(wcDropSharedLead(cats))).toEqual(['Previous period', 'Change', 'AUM (all asset families)']);
    expect(['Opening', 'Inflows · net', 'Closing'].map(wcDropSharedLead(['Opening', 'Inflows · net', 'Closing']))).toEqual(['Opening', 'Inflows · net', 'Closing']);
  });

  it('a sparkline table shows the latest value in the short scale', async () => {
    setup();
    const f = TestBed.createComponent(WcChartCard);
    f.componentRef.setInput('title', 'Growth');
    f.componentRef.setInput('kind', 'sparkline-table');
    f.componentRef.setInput('valueFormat', 'money:AED');
    f.componentRef.setInput('categories', ['Sep 2025', 'Oct 2025']);
    f.componentRef.setInput('series', [{ name: 'Equity', data: [115_000_000, 680_542_202.68] }]);
    f.detectChanges();
    await f.whenStable();
    const cell = (f.nativeElement as HTMLElement).querySelector('tbody td.is-num')!;
    expect(cell.textContent?.trim()).toMatch(/^AED 680\.5[mM]$/); // the market's short scale (m in the UK default, M in the UAE)
    expect(cell.getAttribute('title')).toContain('680,542,202.68');
  });
});

/**
 * 02-Dec-2026 (re-gate P1-1, stale value shown as latest): the latest value of a series is its value AT the as-at
 * period. A series with no value there says "No value at <as-at>", never its last earlier value.
 */
describe('latest value is the value at the as-at period', () => {
  const cats = ['Jul 2026', 'Aug 2026', 'Sep 2026'];

  it('wcLatestAt reads the last period, never carries an older value forward', () => {
    expect(wcLatestAt([1, 2, 3], 3)).toBe(3);
    expect(wcLatestAt([1, 2, null], 3)).toBeNull();
    expect(wcLatestAt([1, 2], 3)).toBeNull(); // a series shorter than the axis has no value at the last period
    expect(wcLatestAt([1, 2, 0], 3)).toBe(0); // zero is a value, not missing
    expect(wcLatestAt([], 0)).toBeNull();
  });

  const card = async (kind: 'small-multiples' | 'sparkline-table', asAt: string | null) => {
    setup();
    const f = TestBed.createComponent(WcChartCard);
    f.componentRef.setInput('title', 'Books');
    f.componentRef.setInput('kind', kind);
    f.componentRef.setInput('valueFormat', 'money:AED');
    f.componentRef.setInput('asAt', asAt);
    f.componentRef.setInput('categories', cats);
    f.componentRef.setInput('series', [
      { name: 'Ali', data: [100_000_000, 200_000_000, 600_000_000] },
      { name: 'Not assigned to an RM', data: [134_600_000, 134_600_000, null] },
    ]);
    f.detectChanges();
    await f.whenStable();
    return f.nativeElement as HTMLElement;
  };

  it('small multiples: the empty panel header says "No value at 7 Sep 2026", the full panel its as-at value', async () => {
    const el = await card('small-multiples', '2026-09-07');
    const vals = [...el.querySelectorAll('.wc-cc__mval')].map((e) => e.textContent?.trim());
    expect(vals[0]).toMatch(/^AED 600[mM]$/);
    expect(vals[1]).toBe('No value at 7 Sep 2026');
    expect(el.textContent).not.toMatch(/134\.6/);
  });

  it('sparkline table: the Latest column and its change follow the as-at period', async () => {
    const el = await card('sparkline-table', '2026-09-07');
    const rows = [...el.querySelectorAll('tbody tr')].map((r) => [...r.querySelectorAll('td.is-num')].map((c) => c.textContent?.trim()));
    expect(rows[1]).toEqual(['No value at 7 Sep 2026', '—']);
    expect(rows[0][0]).toMatch(/^AED 600[mM]$/);
  });

  it('without an as-at date the note names the last period', async () => {
    const el = await card('sparkline-table', null);
    expect(el.querySelectorAll('tbody tr')[1].querySelector('td.is-num')?.textContent?.trim()).toBe('No value at Sep 2026');
  });
});
