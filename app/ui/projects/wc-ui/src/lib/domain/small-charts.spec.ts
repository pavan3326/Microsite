import { TestBed } from '@angular/core/testing';
import type { Options } from 'highcharts';
import { WcDotStrip, WcStripDot } from './dot-strip.component';
import { WcDumbbellCell, wcDumbbellDomain } from './dumbbell-cell.component';
import { WcSparkline } from './sparkline.component';

type Opt = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const opt = (o: Options) => o as unknown as Opt;

/**
 * D-012, 13 Oct 2026: the dot strip, the sparkline and the dumbbell cell are Highcharts charts in the library (they
 * were hand-drawn in the application). jsdom has no layout, so Highcharts never loads; the specs read the options.
 */
describe('wc-dot-strip (Highcharts scatter)', () => {
  const dots: WcStripDot[] = [
    { id: 'a', left: 40, level: 0, outside: false, label: 'Asha Rao: 6.50%' },
    { id: 'b', left: 40, level: 1, outside: false, label: 'Bina Shah: 6.50%' },
    { id: 'c', left: 90, level: 0, outside: true, label: 'Manish Kapoor: 10.54%', tag: '10.54%' },
  ];
  const make = (extra: Record<string, unknown> = {}) => {
    const f = TestBed.createComponent(WcDotStrip);
    const inputs = { dots, strategy: 42, band: [30, 55], ticks: [{ left: 0, label: '4%' }, { left: 50, label: '7%' }, { left: 100, label: '10%' }], strategyLabel: 'Model 6.49%', withinLabel: 'Inside (2)', outsideLabel: 'Outside (1)', summary: '2 of 3 accounts are inside the band; 1 is above it.', ...extra };
    for (const [k, v] of Object.entries(inputs)) f.componentRef.setInput(k, v);
    f.detectChanges();
    return f;
  };

  it('draws one scatter point per account — hollow outside the band — on a band, with the model as a plot line and a label on the named outlier', () => {
    const f = make();
    const o = opt(f.componentInstance.options());
    expect(o['chart'].type).toBe('scatter');
    expect(o['series'].map((s: Opt) => [s['type'], s['data'].length])).toEqual([['scatter', 2], ['scatter', 1]]);
    const [inside, outside] = o['series'];
    expect(inside.marker.fillColor).toBe(inside.color);
    expect(outside.marker.lineWidth).toBeGreaterThan(0); // hollow: a ring, so shape as well as colour tells it apart
    expect(inside.marker.lineWidth).toBe(0);
    expect(outside.data[0]).toMatchObject({ x: 90, y: 0, id: 'c', name: 'Manish Kapoor: 10.54%', dataLabels: { enabled: true, format: '10.54%' } });
    expect(inside.data[1]).toMatchObject({ x: 40, y: 1 });
    expect(inside.data[0].dataLabels).toBeUndefined();
    expect(o['xAxis'].plotBands.map((b: Opt) => [b['from'], b['to']])).toEqual([[30, 55]]);
    expect(o['xAxis'].plotLines.map((l: Opt) => [l['value'], l['label'].text])).toEqual([[42, 'Model 6.49%']]);
    expect(o['xAxis'].tickPositions).toEqual([0, 50, 100]);
    expect(o['yAxis'].visible).toBe(false);
    expect(o['legend'].enabled).toBe(false);
    expect(o['credits'].enabled).toBe(false);
  });

  it('keeps the accessibility module on with the summary, announces each point by its label and has a tooltip per account', () => {
    const f = make();
    const o = opt(f.componentInstance.options());
    const host = f.nativeElement as HTMLElement;
    expect(host.getAttribute('role')).toBe('figure');
    expect(host.getAttribute('aria-label')).toBe('2 of 3 accounts are inside the band; 1 is above it.');
    expect(o['accessibility'].enabled).toBe(true);
    expect(o['accessibility'].description).toBe('2 of 3 accounts are inside the band; 1 is above it.');
    expect(o['accessibility'].keyboardNavigation.enabled).toBe(true);
    expect(o['accessibility'].point.descriptionFormatter({ name: 'Asha Rao: 6.50%' })).toBe('Asha Rao: 6.50%');
    expect(o['tooltip'].shared).toBe(false);
    expect(o['tooltip'].formatter.call({ name: 'Asha <b>Rao</b>: 6.50%' })).toBe('<b>Asha &lt;b&gt;Rao&lt;/b&gt;: 6.50%</b>');
    expect([...host.querySelectorAll('.wc-ds__legend span')].map((s) => s.textContent?.trim())).toEqual(['Inside (2)', 'Outside (1)']);
  });

  it('the second mark (the book weight) is a dashed plot line with a diamond; the compact strip keeps a 132 px plot and shrinks the dots', () => {
    const tall: WcStripDot[] = Array.from({ length: 14 }, (_, i) => ({ id: `d${i}`, left: 50, level: i, outside: false, label: `Account ${i}` }));
    const f = make({ dots: tall, marker: 60, markerLabel: 'Book 7.39%', markerLegend: 'Book', lineLegend: 'Model', bandLegend: 'Band ±2.00 pp', headroom: 30, plotHeight: 132 });
    const o = opt(f.componentInstance.options());
    expect(o['chart'].height).toBe(132 + WcDotStrip.AXIS);
    expect(o['xAxis'].plotLines.map((l: Opt) => [l['value'], l['dashStyle'], l['label'].text, l['label'].align])).toEqual([[42, 'Solid', 'Model 6.49%', 'right'], [60, 'ShortDash', 'Book 7.39%', 'left']]);
    expect(o['series'][2]).toMatchObject({ type: 'scatter', marker: { symbol: 'diamond' }, enableMouseTracking: false });
    expect(o['series'][2].data[0].x).toBe(60);
    expect(o['series'][0].marker.radius).toBeLessThan(4.5); // 14 levels in 132 px: the dots shrink
    expect(o['xAxis'].plotBands[0].label).toBeUndefined(); // the band is named in the legend
    expect([...(f.nativeElement as HTMLElement).querySelectorAll('.wc-ds__legend span')].map((s) => s.textContent?.trim())).toEqual(['Inside (2)', 'Outside (1)', 'Band ±2.00 pp', 'Model', 'Book']);
  });
});

describe('wc-sparkline (Highcharts line)', () => {
  const make = (inputs: Record<string, unknown>) => {
    const f = TestBed.createComponent(WcSparkline);
    for (const [k, v] of Object.entries(inputs)) f.componentRef.setInput(k, v);
    f.detectChanges();
    return f;
  };

  it('is a line with no axes, legend or tooltip at a fixed small height; gaps break it; zero draws a dotted baseline', () => {
    const f = make({ values: [1, 2, null, -1, 3], zero: true, height: 36 });
    const o = opt(f.componentInstance.options());
    expect(o['chart']).toMatchObject({ type: 'line', height: 36 });
    expect([o['xAxis'].visible, o['yAxis'].labels.enabled, o['legend'].enabled, o['tooltip'].enabled]).toEqual([false, false, false, false]);
    expect(o['series']).toHaveLength(1);
    expect(o['series'][0]).toMatchObject({ type: 'line', data: [1, 2, null, -1, 3], connectNulls: false, enableMouseTracking: false, marker: { enabled: false } });
    expect([o['yAxis'].min, o['yAxis'].max]).toEqual([-1, 3]);
    expect(o['yAxis'].plotLines).toMatchObject([{ value: 0, dashStyle: 'Dot' }]);
    expect((f.nativeElement as HTMLElement).getAttribute('aria-hidden')).toBe('true'); // the card says the figure
  });

  it('draws an optional benchmark, grey and dashed, behind the line; with a label it is an image with that name', () => {
    const f = make({ values: [100, 104, 109], benchmark: [100, 102, 105], label: 'Growth of 100 against the benchmark' });
    const o = opt(f.componentInstance.options());
    expect(o['series'].map((s: Opt) => [s['name'], s['dashStyle'] ?? 'Solid'])).toEqual([['benchmark', 'Dash'], ['value', 'Solid']]);
    expect(o['yAxis'].plotLines).toEqual([]);
    const host = f.nativeElement as HTMLElement;
    expect([host.getAttribute('role'), host.getAttribute('aria-label'), host.getAttribute('aria-hidden')]).toEqual(['img', 'Growth of 100 against the benchmark', null]);
  });
});

describe('wc-dumbbell-cell (Highcharts dumbbell)', () => {
  it('is one inverted dumbbell point on the shared axis: the ring the benchmark, the dot the value; decorative', () => {
    const f = TestBed.createComponent(WcDumbbellCell);
    for (const [k, v] of Object.entries({ value: 14.2, benchmark: 11.8, min: 8, max: 16 })) f.componentRef.setInput(k, v);
    f.detectChanges();
    const o = opt(f.componentInstance.options());
    expect(o['chart']).toMatchObject({ type: 'dumbbell', inverted: true, height: 16 });
    expect(o['series']).toHaveLength(1);
    expect(o['series'][0]).toMatchObject({ type: 'dumbbell', data: [{ low: 11.8, high: 14.2 }] });
    expect(o['series'][0].lowMarker.lineWidth).toBeGreaterThan(0); // the hollow ring
    expect([o['yAxis'].min, o['yAxis'].max]).toEqual([8, 16]);
    expect(o['tooltip'].enabled).toBe(false);
    expect(o['accessibility'].enabled).toBe(false);
    expect((f.nativeElement as HTMLElement).getAttribute('aria-hidden')).toBe('true'); // the row has both figures as text
  });

  it('draws nothing without both figures; the shared axis pads the range', () => {
    const f = TestBed.createComponent(WcDumbbellCell);
    for (const [k, v] of Object.entries({ value: 9.7, benchmark: null, min: 8, max: 16 })) f.componentRef.setInput(k, v);
    f.detectChanges();
    expect(opt(f.componentInstance.options())['series'][0].data).toEqual([]);
    expect(wcDumbbellDomain([14.2, 11.8, null, 9.7, 10.4])).toEqual({ min: 8, max: 16 });
    expect(wcDumbbellDomain([])).toEqual({ min: 0, max: 1 });
  });
});
