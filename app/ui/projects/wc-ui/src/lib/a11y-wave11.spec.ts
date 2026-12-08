/**
 * Wave 11 (28 Oct 2026) — accessibility of the shared library (WCAG 2.1 AA; axe-core over every route, see
 * docs/dev/MERGE_LOG.md "Wave 11"). What the scan and the keyboard checks rest on:
 *  - data table: sortable headers announce their sort (aria-sort), the row expander its state (aria-expanded), the
 *    horizontal scroller is a named, focusable region, and on phones the open card is aria-current (never
 *    aria-selected on an element whose role does not take it — axe aria-allowed-attr, critical); the phone-card
 *    layout comes from the table's second stylesheet (data-table.layouts.scss), still encapsulated;
 *  - side panel: a body with nothing focusable in it is still reachable — a named region in the Tab order (axe
 *    scrollable-region-focusable, serious, on the breach drawer);
 *  - dialog: role and a name from its title; focus moves in, Escape closes it, focus returns to the opener.
 */
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import rootBundle from '../../../studio/public/i18n/en-GB.json';
import { WcBreakpoints } from './core/breakpoints';
import { WcDataTable } from './table/data-table.component';
import { WcColumn } from './table/table.models';
import { WcSidePanelShell } from './overlays/side-panel';
import { WcDialog, WcDialogShell } from './overlays/dialog';

interface Row {
  id: string;
  name: string;
  aum: number;
}
const ROWS: Row[] = [
  { id: 'a', name: 'Bharat Growth Equity', aum: 120 },
  { id: 'b', name: 'Dividend Yield Value', aum: 80 },
];

@Component({
  imports: [WcDataTable],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <wc-data-table
      [columns]="columns"
      [rows]="rows"
      [trackBy]="trackBy"
      caption="Strategies"
      [mobileMode]="'cards'"
      [expandable]="detail"
      [activeId]="active()"
    />
    <ng-template #detail let-row><p class="detail">{{ row.name }}</p></ng-template>
  `,
})
class TableHost {
  readonly columns: WcColumn<Row>[] = [
    { id: 'name', header: 'Strategy', type: 'text', value: (r) => r.name, priority: 'title', sortable: true },
    { id: 'aum', header: 'AUM', type: 'number', value: (r) => r.aum, priority: 'key', sortable: true },
  ];
  readonly rows = ROWS;
  /** undefined = no single selection (the scroller is the tab stop); an id = N13 selection (the rows are). */
  readonly active = signal<string | null | undefined>(undefined);
  readonly trackBy = (r: Row) => r.id;
}

@Component({
  imports: [WcSidePanelShell],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<wc-side-panel title="Passive breach PB-2026-0044"><p>Market blocked · 28 days left</p></wc-side-panel>`,
})
class PanelHost {}

@Component({
  imports: [WcDialogShell],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<wc-dialog title="Instruct a pledge"><input class="qty" aria-label="Quantity" /></wc-dialog>`,
})
class PledgeLikeDialog {}

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<button type="button" class="opener" (click)="open()">Instruct a pledge</button>`,
})
class DialogHost {
  private readonly dialog = inject(WcDialog);
  open(): void {
    this.dialog.open(PledgeLikeDialog, { size: 'medium' });
  }
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('wave 11 — library accessibility', () => {
  const xs = signal(false);

  beforeEach(() => {
    xs.set(false);
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: WcBreakpoints, useValue: { isXs: xs, band: signal('lg'), belowMd: signal(false), coarse: signal(false) } }],
      imports: [TranslocoTestingModule.forRoot({ langs: { 'en-GB': rootBundle }, translocoConfig: { availableLangs: ['en-GB'], defaultLang: 'en-GB' }, preloadLangs: true })],
    });
  });

  async function render<T>(cmp: new () => T) {
    const fixture = TestBed.createComponent(cmp);
    const settle = async () => {
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    };
    await settle();
    return { fixture, el: fixture.nativeElement as HTMLElement, settle };
  }

  it('data table: sortable headers carry aria-sort and change it when sorted; the expander carries aria-expanded', async () => {
    const { el, settle } = await render(TableHost);
    const ths = [...el.querySelectorAll<HTMLElement>('th.wc-dt__th')];
    expect(ths.length).toBe(2);
    for (const th of ths) expect(th.getAttribute('aria-sort')).toBe('none');
    ths[1].querySelector<HTMLButtonElement>('button.wc-dt__sort')!.click();
    await settle();
    expect(['ascending', 'descending']).toContain(ths[1].getAttribute('aria-sort'));
    expect(ths[0].getAttribute('aria-sort')).toBe('none');
    const expander = el.querySelector<HTMLButtonElement>('.wc-dt__narrow button')!;
    expect(expander.getAttribute('aria-expanded')).toBe('false');
    expander.click();
    await settle();
    expect(expander.getAttribute('aria-expanded')).toBe('true');
  });

  it('data table: the horizontal scroller is a named region in the Tab order', async () => {
    const { el } = await render(TableHost);
    const scroller = el.querySelector<HTMLElement>('.wc-dt__scroll')!;
    expect(scroller.getAttribute('role')).toBe('region');
    expect(scroller.getAttribute('aria-label')).toContain('Strategies'); // "Strategies, 2 rows"
    expect(scroller.getAttribute('tabindex')).toBe('0');
  });

  it('data table on a phone: cards are a named list, the open card is aria-current and nothing carries aria-selected', async () => {
    xs.set(true);
    const { fixture, el, settle } = await render(TableHost);
    fixture.componentInstance.active.set('b');
    await settle();
    const list = el.querySelector<HTMLElement>('ul.wc-dt__cards')!;
    expect(list.getAttribute('aria-label')).toContain('Strategies');
    const cards = [...list.querySelectorAll<HTMLElement>('li.wc-dt__card')];
    expect(cards.length).toBe(2);
    expect(cards.map((c) => c.getAttribute('aria-current'))).toEqual([null, 'true']);
    expect(el.querySelector('[aria-selected]')).toBeNull();
    // The phone layout's rules come from the second component stylesheet (data-table.layouts.scss).
    expect(getComputedStyle(list).display).toBe('flex');
  });

  it('side panel: the body is a focusable region named by the panel title', async () => {
    const { el } = await render(PanelHost);
    const body = el.querySelector<HTMLElement>('.wc-panel__body')!;
    expect(body.getAttribute('role')).toBe('region');
    expect(body.getAttribute('aria-label')).toBe('Passive breach PB-2026-0044');
    expect(body.tabIndex).toBe(0);
  });

  it('dialog: role and a name from its title; focus goes in, Escape closes, focus returns to the opener', async () => {
    const { el, settle } = await render(DialogHost);
    const opener = el.querySelector<HTMLButtonElement>('.opener')!;
    opener.focus();
    opener.click();
    await settle();
    await wait(50);
    const container = document.querySelector<HTMLElement>('mat-dialog-container, .mat-mdc-dialog-container')!;
    expect(container).not.toBeNull();
    expect(container.getAttribute('role')).toBe('dialog');
    // Material leaves aria-modal off by design and makes the dialog modal by setting aria-hidden on the rest of the page
    // (checked in the running application by pms_wave11_dialog_probe.mjs: <pms-root aria-hidden="true"> while open; the
    // test bed's root is not hidden the same way, so it is not asserted here).
    const labelledBy = container.getAttribute('aria-labelledby');
    expect(labelledBy).toBeTruthy();
    expect(document.getElementById(labelledBy!)?.textContent?.trim()).toBe('Instruct a pledge');
    // Focus moves in once the dialog has opened (Material focuses after its open animation).
    for (let i = 0; i < 40 && !container.contains(document.activeElement); i++) { await settle(); await wait(25); }
    expect(container.contains(document.activeElement)).toBe(true);
    document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await settle();
    await wait(300);
    expect(document.querySelector('mat-dialog-container, .mat-mdc-dialog-container')).toBeNull();
    expect(document.activeElement).toBe(opener);
  });
});
