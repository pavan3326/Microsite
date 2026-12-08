import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { WcDataTable } from './data-table.component';
import { WcColumn, WcTableFooter, wcSortRows } from './table.models';
import { resetWcMarket, setWcMarket, wcIndiaMarket } from '../format/market';
import rootBundle from '../../../../studio/public/i18n/en-GB.json';

/** PMS 7 Oct 2026: CR-PERF-02 (signed percent, `pp` unit) and CR-T2 (money columns take Money / decimal strings). */
interface Row {
  id: string;
  name: string;
  ret: number;
  excess: number;
  value: { amount: string; currency: string };
  cash: string;
}

const ROWS: Row[] = [
  { id: 'a', name: '1 year', ret: 14.2, excess: 2.4, value: { amount: '98765432109876.555', currency: 'INR' }, cash: '1250000.50' },
  { id: 'b', name: '3 years', ret: -1.05, excess: -0.3, value: { amount: '-1250.5', currency: 'USD' }, cash: '-20.00' },
];

const COLUMNS: WcColumn<Row>[] = [
  { id: 'name', header: 'Window', type: 'text', value: (r) => r.name, priority: 'title' },
  { id: 'ret', header: 'Return', type: 'percent', value: (r) => r.ret, signed: true, sortable: true },
  { id: 'excess', header: 'Excess', type: 'percent', value: (r) => r.excess, unit: 'pp', signed: true, sortable: true },
  { id: 'plain', header: 'Plain', type: 'percent', value: (r) => r.excess, unit: 'pp' },
  { id: 'value', header: 'Value', type: 'money', value: (r) => r.value, sortable: true },
  { id: 'cash', header: 'Cash', type: 'money', value: (r) => r.cash, signed: true },
];

@Component({
  imports: [WcDataTable],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<wc-data-table [columns]="columns" [rows]="rows" [trackBy]="trackBy" caption="Returns" mobileMode="scroll" [footer]="footer()" />`,
})
class Host {
  readonly columns = COLUMNS;
  readonly rows = ROWS;
  readonly footer = signal<WcTableFooter | null>({ label: 'Total', values: { cash: '1249980.50', value: { amount: '100.10', currency: 'INR' } } });
  readonly trackBy = (r: Row) => r.id;
}

describe('wc-data-table signed percent, pp and exact money (CR-PERF-02, CR-T2)', () => {
  beforeEach(() => {
    setWcMarket(wcIndiaMarket({ apiBasePath: '/api/pms/v1', recordNoun: 'client' }));
    TestBed.configureTestingModule({
      providers: [provideRouter([])],
      imports: [TranslocoTestingModule.forRoot({ langs: { 'en-GB': rootBundle }, translocoConfig: { availableLangs: ['en-GB'], defaultLang: 'en-GB' }, preloadLangs: true })],
    });
  });
  afterEach(() => resetWcMarket());

  async function cells() {
    const f = TestBed.createComponent(Host);
    f.detectChanges();
    await f.whenStable();
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    const rows = [...el.querySelectorAll('tbody tr')].map((tr) => [...tr.querySelectorAll('td, th')].map((c) => (c.querySelector('[aria-hidden="true"]') ?? c).textContent?.trim() ?? ''));
    const foot = [...el.querySelectorAll('tfoot td, tfoot th')].map((c) => (c.querySelector('[aria-hidden="true"]') ?? c).textContent?.trim() ?? '');
    return { el, rows, foot };
  }

  it('signs percent columns and renders the pp unit, keeping numeric alignment', async () => {
    const { el, rows } = await cells();
    const r1 = rows.find((r) => r.includes('1 year'))!;
    const r2 = rows.find((r) => r.includes('3 years'))!;
    expect(r1).toEqual(expect.arrayContaining(['+14.20%', '+2.40 pp', '2.40 pp']));
    expect(r2).toEqual(expect.arrayContaining(['−1.05%', '−0.30 pp', '−0.30 pp']));
    expect(el.querySelectorAll('td.is-num, td.wc-dt__num, td[class*="num"]').length).toBeGreaterThan(0);
  });

  it('formats Money and decimal-string money exactly, with the Money currency', async () => {
    const { rows, foot } = await cells();
    const r1 = rows.find((r) => r.includes('1 year'))!;
    const r2 = rows.find((r) => r.includes('3 years'))!;
    expect(r1).toEqual(expect.arrayContaining(['₹9,87,65,43,21,09,876.56', '+₹12,50,000.50']));
    expect(r2).toEqual(expect.arrayContaining(['−USD 1,250.50', '−₹20.00']));
    expect(foot).toEqual(expect.arrayContaining(['+₹12,49,980.50', '₹100.10']));
  });

  it('sorts Money and percent columns by value', () => {
    const value = COLUMNS.find((c) => c.id === 'value')!;
    const excess = COLUMNS.find((c) => c.id === 'excess')!;
    expect(wcSortRows(ROWS, value, 'asc', (r) => r.id).map((r) => r.id)).toEqual(['b', 'a']);
    expect(wcSortRows(ROWS, excess, 'desc', (r) => r.id).map((r) => r.id)).toEqual(['a', 'b']);
  });
});
