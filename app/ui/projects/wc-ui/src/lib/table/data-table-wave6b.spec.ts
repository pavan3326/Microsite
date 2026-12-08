import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { WcDataTable } from './data-table.component';
import { WcColumn } from './table.models';
import type { WcMenuItem } from '../core/types';
import rootBundle from '../../../../studio/public/i18n/en-GB.json';

/**
 * Fix wave 6b (22 Oct 2026; M-APR-04, D-009 ruling 4): `nextActionEligible` — a row whose next action only opens the
 * record (a gate blocks the decision) keeps it, styled secondary; the primary goes to the first row the person can act on.
 */
interface Row {
  id: string;
  blocked: boolean;
}
const COLUMNS: WcColumn<Row>[] = [{ id: 'id', header: 'Item', type: 'text', value: (r) => r.id, priority: 'title', hideable: false }];

@Component({
  imports: [WcDataTable],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<wc-data-table [columns]="columns" [rows]="rows" [trackBy]="trackBy" caption="Items" mobileMode="scroll" [inlineAction]="action" inlineActionStyle="next-action" [nextActionEligible]="eligible()" />`,
})
class Host {
  readonly columns = COLUMNS;
  readonly rows: Row[] = [
    { id: 'A', blocked: true },
    { id: 'B', blocked: false },
  ];
  readonly trackBy = (r: Row) => r.id;
  readonly action = (r: Row): WcMenuItem => ({ id: 'open', label: r.blocked ? 'Review' : 'Confirm' });
  readonly eligible = signal<((r: Row) => boolean) | null>(null);
}

describe('wc-data-table next action eligibility (fix wave 6b)', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter([])],
      imports: [TranslocoTestingModule.forRoot({ langs: { 'en-GB': rootBundle }, translocoConfig: { availableLangs: ['en-GB'], defaultLang: 'en-GB' }, preloadLangs: true })],
    });
  });

  async function render(eligible: ((r: Row) => boolean) | null) {
    const f = TestBed.createComponent(Host);
    f.componentInstance.eligible.set(eligible);
    f.detectChanges();
    await f.whenStable();
    f.detectChanges();
    const btn = (id: string) => f.nativeElement.querySelector(`[data-testid="wc-data-table__next-${id}"]`) as HTMLElement;
    return { a: btn('A'), b: btn('B') };
  }

  it('default: the first row with an enabled action is the primary', async () => {
    const { a, b } = await render(null);
    expect(a.className).toContain('wc-button--primary');
    expect(b.className).not.toContain('wc-button--primary');
  });

  it('with a predicate: the blocked row keeps its action, secondary; the first eligible row is the primary', async () => {
    const { a, b } = await render((r) => !r.blocked);
    expect(a.textContent?.trim()).toBe('Review');
    expect(a.className).not.toContain('wc-button--primary');
    expect(b.className).toContain('wc-button--primary');
  });
});
