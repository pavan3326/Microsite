import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { WcDataTable } from './data-table.component';
import { WcColumn } from './table.models';
import rootBundle from '../../../../studio/public/i18n/en-GB.json';

/**
 * Fix wave 4 (16 Oct 2026; open item after wave 3): a table without row detail (`fitDetail` false) dropped columns with
 * nowhere else to show them (Deploy's Largest exposure). A dropped column's value now folds into a secondary line under
 * the row's identity cell; with row detail it stays in the detail, as before.
 */
interface Row {
  id: string;
  name: string;
  avg: string;
}
const COLUMNS: WcColumn<Row>[] = [
  { id: 'name', header: 'Block', type: 'text', value: (r) => r.name, minWidth: 60, priority: 'title', hideable: false },
  { id: 'strategy', header: 'Strategy name in full', type: 'text', value: () => 'Momentum', minWidth: 60, hidePriority: 1 },
  { id: 'accounts', header: 'Accounts in the block', type: 'text', value: () => '3', minWidth: 60 },
  { id: 'running', header: 'Running average price', type: 'text', value: (r) => r.avg, minWidth: 60, hidePriority: 2 },
  { id: 'status', header: 'Status of the block', type: 'text', value: () => 'Open', minWidth: 60 },
];

@Component({
  imports: [WcDataTable],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<wc-data-table [columns]="columns" [rows]="rows" [trackBy]="trackBy" caption="Blocks" mobileMode="scroll" [fitDetail]="detail()" />`,
})
class Host {
  readonly columns = COLUMNS;
  readonly rows: Row[] = [{ id: 'r1', name: 'Buy HDFC Bank', avg: '1,478.32' }];
  readonly detail = signal(false);
  readonly trackBy = (r: Row) => r.id;
}

describe('wc-data-table folded columns (fix wave 4)', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter([])],
      imports: [TranslocoTestingModule.forRoot({ langs: { 'en-GB': rootBundle }, translocoConfig: { availableLangs: ['en-GB'], defaultLang: 'en-GB' }, preloadLangs: true })],
    });
  });

  async function at(width: number, detail: boolean) {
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
    return f.nativeElement.querySelector('wc-data-table') as HTMLElement;
  }

  it('fitDetail false: a dropped column shows under the identity cell, with its header', async () => {
    const host = await at(420, false);
    expect(host.getAttribute('data-fit-hidden')).toBe('running');
    const first = host.querySelector('.wc-dt__row td.is-first') as HTMLElement;
    const folded = first.querySelector('[data-testid="wc-data-table__folded"]');
    expect(folded).not.toBeNull();
    expect(folded!.textContent).toContain('Running average price');
    expect(folded!.textContent).toContain('1,478.32');
  });

  it('fitDetail true: dropped columns stay in the row detail, not folded', async () => {
    const host = await at(420, true);
    expect(host.getAttribute('data-fit-hidden')).toBe('running,strategy');
    expect(host.querySelector('[data-testid="wc-data-table__folded"]')).toBeNull();
  });

  it('wide enough: nothing dropped, nothing folded', async () => {
    const host = await at(2000, false);
    expect(host.getAttribute('data-fit-hidden')).toBeNull();
    expect(host.querySelector('[data-testid="wc-data-table__folded"]')).toBeNull();
  });
});
