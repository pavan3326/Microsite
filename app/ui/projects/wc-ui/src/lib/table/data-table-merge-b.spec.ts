import { ChangeDetectionStrategy, Component, TemplateRef, computed, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { WcDataTable } from './data-table.component';
import { WcColumn } from './table.models';
import { resetWcMarket, setWcMarket, wcIndiaMarket } from '../format/market';
import rootBundle from '../../../../studio/public/i18n/en-GB.json';

/** Merge B (7 Oct 2026): late reference labels re-render, `align: 'end'`, whole-rupee money (CR-RB-S6-09, CR-TODAY-06, CR-DEP-S6-11). */
interface Row {
  id: string;
  mandate: string;
  aum: string;
  value: string;
}

const labels = signal<Record<string, string>>({});

@Component({
  imports: [WcDataTable],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<wc-data-table [columns]="columns" [rows]="rows" [trackBy]="trackBy" caption="Accounts" mobileMode="scroll" [paginate]="false" [footer]="{ label: 'Total', values: { value: '1234567.89' } }" />`,
})
class Host {
  readonly columns: WcColumn<Row>[] = [
    { id: 'id', header: 'Account', type: 'text', value: (r) => r.id, priority: 'title' },
    // A host method that reads a signal (the reference-data label pattern): nothing tells the table it changed.
    { id: 'mandate', header: 'Mandate', type: 'text', value: (r) => labels()[r.mandate] ?? r.mandate },
    { id: 'aum', header: 'AUM', type: 'text', align: 'end', value: (r) => r.aum },
    { id: 'value', header: 'Value', type: 'money', whole: true, value: (r) => r.value },
  ];
  readonly rows: Row[] = [{ id: 'PMS0001', mandate: 'discretionary', aum: '₹145 Cr', value: '2200000.49' }];
  readonly trackBy = (r: Row) => r.id;
}

/** The rebalance pattern: a host cell template calls a host method that reads the late signal. */
@Component({
  imports: [WcDataTable],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<ng-template #mand let-r>{{ label(r.mandate) }}</ng-template>
    <wc-data-table [columns]="columns()" [rows]="rows" [trackBy]="trackBy" caption="Accounts" mobileMode="scroll" [paginate]="false" />`,
})
class TemplateHost {
  private readonly mand = viewChild.required<TemplateRef<{ $implicit: Row }>>('mand');
  readonly columns = computed<WcColumn<Row>[]>(() => [
    { id: 'id', header: 'Account', type: 'text', value: (r) => r.id, priority: 'title' },
    { id: 'mandate', header: 'Mandate', type: 'custom', value: (r) => r.mandate, cell: this.mand() },
  ]);
  readonly rows: Row[] = [{ id: 'PMS0001', mandate: 'discretionary', aum: '', value: '0' }];
  readonly trackBy = (r: Row) => r.id;
  label(code: string): string {
    return labels()[code] ?? code;
  }
}

describe('wc-data-table merge B', () => {
  beforeEach(() => {
    labels.set({});
    setWcMarket(wcIndiaMarket({ apiBasePath: '/api/pms/v1', recordNoun: 'client' }));
    TestBed.configureTestingModule({
      providers: [provideRouter([])],
      imports: [TranslocoTestingModule.forRoot({ langs: { 'en-GB': rootBundle }, translocoConfig: { availableLangs: ['en-GB'], defaultLang: 'en-GB' }, preloadLangs: true })],
    });
  });
  afterEach(() => resetWcMarket());

  async function render() {
    const f = TestBed.createComponent(Host);
    f.detectChanges();
    await f.whenStable();
    f.detectChanges();
    return { f, el: f.nativeElement as HTMLElement };
  }
  const cells = (el: HTMLElement) => [...el.querySelectorAll('tbody td')].map((c) => c.textContent?.replace(/\s+/g, ' ').trim());

  it('re-renders a cell when a signal read by its value changes (reference list loads late)', async () => {
    const { f, el } = await render();
    expect(cells(el)).toContain('discretionary');
    labels.set({ discretionary: 'Discretionary' });
    await f.whenStable();
    expect(cells(el)).toContain('Discretionary');
  });

  it('re-renders a host cell template whose host method reads a late signal', async () => {
    const f = TestBed.createComponent(TemplateHost);
    f.detectChanges();
    await f.whenStable();
    const el = f.nativeElement as HTMLElement;
    expect(cells(el)).toContain('discretionary');
    labels.set({ discretionary: 'Discretionary' });
    await f.whenStable();
    expect(cells(el)).toContain('Discretionary');
  });

  it('right-aligns a pre-formatted text column with align: end', async () => {
    const { el } = await render();
    const td = [...el.querySelectorAll<HTMLElement>('tbody td')].find((c) => c.textContent?.includes('₹145 Cr'));
    expect(td?.classList).toContain('is-num');
  });

  it('prints whole rupees in a money column with whole: true; the total keeps its paise', async () => {
    const { el } = await render();
    expect(cells(el).some((t) => t?.includes('22,00,000') && !t.includes('.49'))).toBe(true);
    expect(el.querySelector('tfoot, .mat-mdc-footer-row')?.textContent).toContain('12,34,567.89');
  });
});
