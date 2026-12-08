import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { WcDataTable } from './data-table.component';
import { WcColumn } from './table.models';
import rootBundle from '../../../../studio/public/i18n/en-GB.json';

/**
 * Fix wave 3 (element review 15 Oct 2026: catalogue columns dropped at 1440 with room to spare, row chevrons the
 * catalogue removed): before a column is dropped the headers wrap; columns then go by hidePriority; `fitDetail` false
 * drops them with no row toggle; the dropped ids are on the host for the shots gate.
 */
interface Row {
  id: string;
  name: string;
}
const col = (id: string, header: string, hidePriority?: number): WcColumn<Row> => ({ id, header, type: 'text', value: (r) => r.name, minWidth: 60, ...(hidePriority ? { hidePriority } : {}) });
const COLUMNS: WcColumn<Row>[] = [
  { ...col('name', 'Block'), priority: 'title', hideable: false },
  col('strategy', 'Strategy name in full', 1),
  col('accounts', 'Accounts in the block'),
  col('running', 'Running average price', 2),
  col('status', 'Status of the block'),
];

@Component({
  imports: [WcDataTable],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<wc-data-table [columns]="columns" [rows]="rows" [trackBy]="trackBy" caption="Blocks" mobileMode="scroll" [fitDetail]="detail()" />`,
})
class Host {
  readonly columns = COLUMNS;
  readonly rows: Row[] = [{ id: 'r1', name: 'Buy HDFC Bank' }];
  readonly detail = signal(true);
  readonly trackBy = (r: Row) => r.id;
}

describe('wc-data-table fit to width (fix wave 3)', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter([])],
      imports: [TranslocoTestingModule.forRoot({ langs: { 'en-GB': rootBundle }, translocoConfig: { availableLangs: ['en-GB'], defaultLang: 'en-GB' }, preloadLangs: true })],
    });
  });

  async function at(width: number, detail = true) {
    const f = TestBed.createComponent(Host);
    f.componentInstance.detail.set(detail);
    f.detectChanges();
    await f.whenStable();
    const table = f.debugElement.children[0].componentInstance as unknown as { containerWidth: { set(n: number): void }; cellPadding: { set(n: number): void } };
    (f.nativeElement.querySelector('wc-data-table') as HTMLElement).style.width = `${width}px`;
    table.cellPadding.set(16);
    table.containerWidth.set(width);
    f.detectChanges();
    await f.whenStable();
    f.detectChanges();
    const host = f.nativeElement.querySelector('wc-data-table') as HTMLElement;
    const headers = [...host.querySelectorAll('.wc-dt__header-row th')].map((th) => th.textContent!.trim());
    return { host, headers, toggles: host.querySelectorAll('.wc-dt__row td.wc-dt__narrow').length };
  }

  it('wide enough: every column, headers on one line, no row toggle', async () => {
    const { host, headers, toggles } = await at(2000);
    expect(headers.filter(Boolean)).toEqual(['Block', 'Strategy name in full', 'Accounts in the block', 'Running average price', 'Status of the block']);
    expect(host.classList.contains('wc-data-table--wrap-headers')).toBe(false);
    expect(host.getAttribute('data-fit-hidden')).toBeNull();
    expect(toggles).toBe(0);
  });

  it('headers wrap before any column is dropped', async () => {
    // One-line headers need ~800 px; wrapped to their longest word every column fits in 600.
    const { host, headers } = await at(600);
    expect(host.classList.contains('wc-data-table--wrap-headers')).toBe(true);
    expect(headers.filter(Boolean).length).toBe(5);
    expect(host.getAttribute('data-fit-hidden')).toBeNull();
  });

  it('too narrow: columns go by hidePriority (highest first), into the row toggle', async () => {
    const { host, headers, toggles } = await at(420);
    expect(host.getAttribute('data-fit-hidden')).toBe('running,strategy');
    expect(headers).not.toContain('Running average price');
    expect(toggles).toBe(1);
  });

  it('fitDetail false: the dropped columns have no row toggle (the record is the detail)', async () => {
    // Without the 48 px toggle one column is enough.
    const { host, toggles } = await at(420, false);
    expect(host.getAttribute('data-fit-hidden')).toBe('running');
    expect(toggles).toBe(0);
  });
});
