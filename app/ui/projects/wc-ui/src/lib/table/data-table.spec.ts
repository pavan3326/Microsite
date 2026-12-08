import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { WcMenuItem } from '../core/types';
import { WcDataTable, WcRowAction } from './data-table.component';
import { WcColumn, WcTableFooter } from './table.models';
import { WcBreakpoints } from '../core/breakpoints';
import { formatMoney, formatPercent } from '../format/format';
import rootBundle from '../../../../studio/public/i18n/en-GB.json';

interface Row {
  id: string;
  name: string;
  carried: boolean;
}

const ROWS: Row[] = [
  { id: 'a', name: 'Retire at 60', carried: false },
  { id: 'b', name: 'Help parents', carried: true },
];

@Component({
  imports: [WcDataTable],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <wc-data-table
      [columns]="columns"
      [rows]="rows()"
      [trackBy]="trackBy"
      caption="Objectives"
      [state]="state()"
      [mobileMode]="mode()"
      [expandable]="detail"
      [inlineAction]="inline()"
      (rowAction)="acted.push($event)"
    />
    <ng-template #detail let-row><p class="detail">Detail for {{ row.name }}</p></ng-template>
  `,
})
class TableHost {
  readonly columns: WcColumn<Row>[] = [{ id: 'name', header: 'Objective', type: 'text', value: (r) => r.name, priority: 'title' }];
  readonly rows = signal<Row[]>(ROWS);
  readonly state = signal<'ready' | 'empty'>('ready');
  readonly mode = signal<'cards' | 'scroll'>('cards');
  readonly inline = signal<WcMenuItem | ((row: Row) => WcMenuItem | null) | null>(null);
  readonly trackBy = (r: Row) => r.id;
  readonly acted: WcRowAction<Row>[] = [];
}

describe('wc-data-table (CR-F1-16, CR-F5-01, CR-F6-08)', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter([])],
      imports: [TranslocoTestingModule.forRoot({ langs: { 'en-GB': rootBundle }, translocoConfig: { availableLangs: ['en-GB'], defaultLang: 'en-GB' }, preloadLangs: true })],
    });
  });

  async function render() {
    const fixture = TestBed.createComponent(TableHost);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement, settle: async () => { fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges(); } };
  }

  it('CR-F1-16: renders the expanded row on toggle without the rows changing, and removes it on collapse', async () => {
    const { el, settle } = await render();
    expect(el.querySelector('.detail')).toBeNull();
    const toggle = el.querySelector<HTMLButtonElement>('.wc-dt__narrow button')!;
    toggle.click();
    await settle();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(el.querySelector('.detail')?.textContent).toContain('Detail for Retire at 60');
    toggle.click();
    await settle();
    expect(el.querySelector('.detail')).toBeNull();
  });

  it('CR-F5-01: in scroll mode the empty state sits outside the horizontal scroller', async () => {
    const { fixture, el, settle } = await render();
    fixture.componentInstance.mode.set('scroll');
    fixture.componentInstance.state.set('empty');
    await settle();
    const state = el.querySelector('wc-state');
    expect(state).not.toBeNull();
    expect(state!.closest('.wc-dt__scroll')).toBeNull();
    expect(el.querySelectorAll('wc-state')).toHaveLength(1);
    // Cards mode keeps the state in the table on a wide screen; still exactly one state.
    fixture.componentInstance.mode.set('cards');
    await settle();
    expect(el.querySelectorAll('wc-state')).toHaveLength(1);
  });

  it('CR-F6-08: a row-dependent inline action shows per row, and a disabled one does not act', async () => {
    const { fixture, el, settle } = await render();
    fixture.componentInstance.inline.set((r: Row) => (r.carried ? null : { id: 'promote', label: 'Promote' }));
    await settle();
    const rows = [...el.querySelectorAll('tr.wc-dt__row')];
    expect(rows.map((r) => r.querySelector('.wc-dt__actions button')?.textContent?.trim() ?? '')).toEqual(['Promote', '']);
    (rows[0].querySelector('.wc-dt__actions button') as HTMLButtonElement).click();
    expect(fixture.componentInstance.acted.map((a) => `${a.id}:${a.row.id}`)).toEqual(['promote:a']);

    fixture.componentInstance.inline.set((r: Row) => ({ id: 'promote', label: 'Promote', disabledReason: r.carried ? 'Already carried into a goal' : undefined }));
    await settle();
    const second = el.querySelectorAll('tr.wc-dt__row')[1].querySelector('.wc-dt__actions button') as HTMLButtonElement;
    expect(second.getAttribute('aria-disabled')).toBe('true');
    second.click();
    expect(fixture.componentInstance.acted).toHaveLength(1);
  });
});

interface Holding {
  id: string;
  security: string;
  value: number;
  weight: number;
}

const HOLDINGS: Holding[] = [
  { id: 'h1', security: 'Infosys', value: 1250000.5, weight: 60 },
  { id: 'h2', security: 'HDFC Bank', value: 833333.25, weight: 40 },
];

@Component({
  imports: [WcDataTable],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <wc-data-table
      [columns]="columns"
      [rows]="rows"
      [trackBy]="trackBy"
      caption="Holdings"
      [state]="state()"
      [mobileMode]="'cards'"
      [footer]="footer()"
    />
  `,
})
class FooterHost {
  readonly columns: WcColumn<Holding>[] = [
    { id: 'security', header: 'Security', type: 'text', value: (r) => r.security, priority: 'title' },
    { id: 'value', header: 'Market value', type: 'money', value: (r) => r.value, priority: 'key' },
    { id: 'weight', header: 'Weight', type: 'percent', value: (r) => r.weight, decimals: 1 },
  ];
  readonly rows = HOLDINGS;
  readonly state = signal<'ready' | 'empty'>('ready');
  readonly footer = signal<WcTableFooter | null>({ label: 'Total of 2 securities', values: { value: '2083333.75', weight: 100 } });
  readonly trackBy = (r: Holding) => r.id;
}

describe('wc-data-table totals row (03 B6.1 footer, 04 LT-20)', () => {
  const xs = signal(false);

  beforeEach(() => {
    xs.set(false);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: WcBreakpoints, useValue: { isXs: xs, band: signal('lg'), belowMd: signal(false), coarse: signal(false) } },
      ],
      imports: [TranslocoTestingModule.forRoot({ langs: { 'en-GB': rootBundle }, translocoConfig: { availableLangs: ['en-GB'], defaultLang: 'en-GB' }, preloadLangs: true })],
    });
  });

  async function render() {
    const fixture = TestBed.createComponent(FooterHost);
    const settle = async () => {
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    };
    await settle();
    return { fixture, el: fixture.nativeElement as HTMLElement, settle };
  }

  it('renders the label in the first column and each total formatted by its column, in the right column', async () => {
    const { el } = await render();
    const row = el.querySelector('tr.wc-dt__footer-row:not([hidden])');
    expect(row).not.toBeNull();
    const cells = [...row!.querySelectorAll('td')].map((td) => td.textContent?.replace(/\s+/g, ' ').trim() ?? '');
    expect(cells[0]).toBe('Total of 2 securities');
    // Money from a 2-dp decimal string, in the Market value column.
    expect(cells[1]).toContain(formatMoney(2083333.75).replace(/\s+/g, ' '));
    expect(row!.querySelectorAll('td')[1].querySelector('wc-money')).not.toBeNull();
    expect(cells[2]).toBe(formatPercent(100, 1));
  });

  it('shows no totals row when footer is null', async () => {
    const { fixture, el, settle } = await render();
    fixture.componentInstance.footer.set(null);
    await settle();
    expect(el.querySelector('tr.wc-dt__footer-row:not([hidden])')).toBeNull();
    expect(el.querySelector('.wc-dt__card-total')).toBeNull();
  });

  it('shows no totals row in the empty state', async () => {
    const { fixture, el, settle } = await render();
    fixture.componentInstance.state.set('empty');
    await settle();
    expect(el.querySelector('wc-state')).not.toBeNull();
    expect(el.querySelector('tr.wc-dt__footer-row:not([hidden])')).toBeNull();
  });

  it('phone cards: renders the totals as a summary block under the cards', async () => {
    xs.set(true);
    const { el } = await render();
    expect(el.querySelector('table')).toBeNull();
    const block = el.querySelector('.wc-dt__card-total');
    expect(block).not.toBeNull();
    expect(block!.previousElementSibling?.classList.contains('wc-dt__cards')).toBe(true);
    expect(block!.querySelector('.wc-dt__card-total-label')?.textContent?.trim()).toBe('Total of 2 securities');
    // Title column has no total; the key column (Market value) shows its total; Weight is not a card column.
    expect([...block!.querySelectorAll('dt')].map((d) => d.textContent?.trim())).toEqual(['Market value']);
    expect(block!.querySelector('dd wc-money')).not.toBeNull();
  });
});
