import { ChangeDetectionStrategy, Component, signal, viewChild } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, RouterOutlet, provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import rootBundle from '../../../../studio/public/i18n/en-GB.json';
import { WcBreakpoints } from '../core/breakpoints';
import { WcDataTable } from '../table/data-table.component';
import { WcColumn } from '../table/table.models';
import { WcGalleryTables } from '../gallery/sections/tables.section';
import { WC_LINKED_KEY_DEBOUNCE_MS, WcLinkedDetail, WcLinkedDim, WcLinkedHint, WcLinkedView } from './linked-view.component';

interface Row {
  id: string;
  name: string;
}
const ROWS: Row[] = [
  { id: 'hdfc', name: 'HDFC Bank' },
  { id: 'icici', name: 'ICICI Bank' },
  { id: 'infy', name: 'Infosys' },
];

@Component({
  imports: [WcLinkedView, WcLinkedDetail, WcLinkedDim, WcLinkedHint, WcDataTable],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <wc-linked-view #lv [ids]="ids()" [nameOf]="nameOf" [busy]="busy()" [sentence]="'39 of 42 accounts are inside the band.'" (open)="opened.set($event)">
      <wc-data-table [columns]="columns" [rows]="rows()" [trackBy]="trackBy" caption="Securities" [paginate]="false" [activeId]="lv.selected()" (activate)="lv.select($event)" (openRow)="lv.open.emit($event)" [activeDetail]="lv.cardDetail()" />
      <wc-linked-hint open="or the name opens the record" />
      <ng-template wcLinkedDetail let-id>
        <h3 class="title">{{ nameOf(lv.selected() ?? '') }}</h3>
        <div class="chart" wcLinkedDim>chart of {{ id }}</div>
      </ng-template>
    </wc-linked-view>
  `,
})
class Page {
  readonly lv = viewChild.required(WcLinkedView);
  readonly rows = signal(ROWS);
  readonly ids = () => this.rows().map((r) => r.id);
  readonly busy = signal(false);
  readonly opened = signal<string | null>(null);
  readonly columns: WcColumn<Row>[] = [{ id: 'name', header: 'Security', type: 'text', value: (r) => r.name, priority: 'title' }];
  readonly trackBy = (r: Row) => r.id;
  readonly nameOf = (id: string) => ROWS.find((r) => r.id === id)?.name ?? id;
}

@Component({ imports: [RouterOutlet], template: '<router-outlet />' })
class Root {}

const wait = (ms = 0) => new Promise((r) => setTimeout(r, ms));

describe('wc-linked-view and wc-data-table single selection (N13)', () => {
  let fixture: ComponentFixture<Root>;
  let router: Router;
  let el: HTMLElement;
  const phone = signal(false);

  async function boot(url: string, isPhone = false) {
    phone.set(isPhone);
    TestBed.configureTestingModule({
      providers: [provideRouter([{ path: 'list', component: Page }]), { provide: WcBreakpoints, useValue: { isXs: phone, belowMd: phone, band: () => (phone() ? 'xs' : 'lg'), coarse: () => false, short: () => false } }],
      imports: [TranslocoTestingModule.forRoot({ langs: { 'en-GB': rootBundle }, translocoConfig: { availableLangs: ['en-GB'], defaultLang: 'en-GB' }, preloadLangs: true })],
    });
    fixture = TestBed.createComponent(Root);
    router = TestBed.inject(Router);
    await router.navigateByUrl(url);
    await settle();
    el = fixture.nativeElement;
  }
  async function settle(ms = 0) {
    fixture.detectChanges();
    await fixture.whenStable();
    await wait(ms);
    fixture.detectChanges();
    await fixture.whenStable();
  }
  const rows = () => [...el.querySelectorAll<HTMLElement>('tr.wc-dt__row')];
  const active = () => rows().filter((r) => r.getAttribute('aria-selected') === 'true').map((r) => r.dataset['rowId']);
  const key = (row: HTMLElement, k: string) => row.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));

  it('the first row is selected on arrival, marked, and the detail is drawn for it; the grid is one tab stop', async () => {
    await boot('/list');
    expect(active()).toEqual(['hdfc']);
    expect(rows()[0].classList.contains('is-active')).toBe(true);
    expect(el.querySelector('.chart')?.textContent).toBe('chart of hdfc');
    expect(el.querySelector('.title')?.textContent).toBe('HDFC Bank');
    expect(el.querySelector('table')?.getAttribute('role')).toBe('grid');
    expect(rows().map((r) => r.getAttribute('tabindex'))).toEqual(['0', '-1', '-1']);
    expect(el.querySelector('.wc-dt__scroll')?.hasAttribute('tabindex')).toBe(false);
    expect(router.url).toBe('/list');
    expect(el.querySelector('[data-testid="wc-linked-view__live"]')?.textContent).toBe('');
  });

  it('a click selects, writes ?sel= as a history entry, and is announced with the sentence once the read lands', async () => {
    await boot('/list');
    rows()[1].querySelector('td')!.click();
    await settle(5);
    expect(router.url).toBe('/list?sel=icici');
    expect(active()).toEqual(['icici']);
    expect(el.querySelector('.chart')?.textContent).toBe('chart of icici');
    // 4-Dec-2026 (sweep): the detail is not always a chart; the announcement says "details updated".
    expect(el.querySelector('[data-testid="wc-linked-view__live"]')?.textContent).toBe('ICICI Bank selected, details updated. 39 of 42 accounts are inside the band.');
    await router.navigateByUrl('/list?sel=infy');
    await settle();
    expect(active()).toEqual(['infy']);
  });

  it('a shared link opens on its row; a sel that is not in the list falls back to the first row and rewrites the URL', async () => {
    await boot('/list?sel=infy');
    expect(active()).toEqual(['infy']);
    TestBed.resetTestingModule();
    await boot('/list?sel=gone');
    await settle(5);
    expect(active()).toEqual(['hdfc']);
    expect(router.url).toBe('/list?sel=hdfc');
  });

  it('Down / Up / End / Home move the mark at once and the URL after the debounce; Enter opens the record', async () => {
    await boot('/list');
    const page = fixture.debugElement.query((d) => d.componentInstance instanceof Page).componentInstance as Page;
    key(rows()[0], 'ArrowDown');
    await settle();
    expect(active()).toEqual(['icici']);
    expect(router.url).toBe('/list'); // not yet
    key(rows()[1], 'ArrowDown');
    await settle();
    expect(active()).toEqual(['infy']);
    expect(el.querySelector('.chart')?.textContent).toBe('chart of hdfc'); // the read waits for the keys to stop
    await settle(WC_LINKED_KEY_DEBOUNCE_MS + 30);
    expect(router.url).toBe('/list?sel=infy');
    expect(el.querySelector('.chart')?.textContent).toBe('chart of infy');
    key(rows()[2], 'ArrowDown'); // the last row: nothing happens
    key(rows()[2], 'Home');
    await settle(WC_LINKED_KEY_DEBOUNCE_MS + 30);
    expect(router.url).toBe('/list?sel=hdfc');
    key(rows()[0], 'End');
    await settle();
    expect(active()).toEqual(['infy']);
    key(rows()[2], 'Enter');
    expect(page.opened()).toBe('infy');
  });

  it('while the read is in flight the previous chart stays, dimmed, under the new title', async () => {
    await boot('/list');
    const page = fixture.debugElement.query((d) => d.componentInstance instanceof Page).componentInstance as Page;
    page.busy.set(true);
    await settle();
    const chart = el.querySelector<HTMLElement>('.chart')!;
    expect(chart.style.opacity).toBe('0.4');
    expect(el.querySelector('.wc-lv__detail')?.classList.contains('is-busy')).toBe(true);
    expect(el.querySelector('.title')).not.toBeNull();
    page.busy.set(false);
    await settle();
    expect(chart.style.opacity).toBe('');
  });

  it('when the selected row leaves the list the first row is selected; a single row keeps the split view', async () => {
    await boot('/list?sel=infy');
    const page = fixture.debugElement.query((d) => d.componentInstance instanceof Page).componentInstance as Page;
    page.rows.set(ROWS.slice(0, 1));
    await settle(5);
    expect(active()).toEqual(['hdfc']);
    expect(router.url).toBe('/list?sel=hdfc');
    expect(el.querySelector('.wc-lv__detail')).not.toBeNull();
    key(rows()[0], 'ArrowDown');
    await settle(WC_LINKED_KEY_DEBOUNCE_MS + 30);
    expect(router.url).toBe('/list?sel=hdfc');
  });

  it('phone: cards, the detail under the selected card, tapping another card moves it', async () => {
    await boot('/list', true);
    expect(el.querySelector('wc-linked-view')?.classList.contains('wc-linked-view--phone')).toBe(true);
    expect(el.querySelector('.wc-lv__detail')).toBeNull();
    const cards = () => [...el.querySelectorAll<HTMLElement>('li.wc-dt__card')];
    expect(cards()[0].querySelector('.wc-dt__card-detail .chart')?.textContent).toBe('chart of hdfc');
    expect(cards()[0].getAttribute('aria-current')).toBe('true');
    cards()[2].click();
    await settle(5);
    expect(router.url).toBe('/list?sel=infy');
    expect(cards()[0].querySelector('.wc-dt__card-detail')).toBeNull();
    expect(cards()[2].querySelector('.wc-dt__card-detail .chart')?.textContent).toBe('chart of infy');
  });

  it('the gallery example (Tables) draws the linked view with its first holding selected', async () => {
    phone.set(false);
    TestBed.configureTestingModule({
      providers: [provideRouter([{ path: 'gallery', component: WcGalleryTables }])],
      imports: [TranslocoTestingModule.forRoot({ langs: { 'en-GB': rootBundle }, translocoConfig: { availableLangs: ['en-GB'], defaultLang: 'en-GB' }, preloadLangs: true })],
    });
    fixture = TestBed.createComponent(Root);
    router = TestBed.inject(Router);
    await router.navigateByUrl('/gallery');
    await settle();
    const view = (fixture.nativeElement as HTMLElement).querySelector('wc-linked-view')!;
    expect(view.querySelectorAll('tr[aria-selected="true"]').length).toBe(1);
    expect(view.querySelector('.wc-lv__detail')?.textContent).toContain('of the account.');
  });
});
