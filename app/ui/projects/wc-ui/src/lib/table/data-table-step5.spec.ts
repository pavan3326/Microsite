import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { WcMenuItem } from '../core/types';
import { WcDataTable } from './data-table.component';
import { WcColumn, WcRowGroup, wcConstantColumns } from './table.models';
import rootBundle from '../../../../studio/public/i18n/en-GB.json';

/** Step 5 (7 Oct 2026): grouped rows, the next-action column (N5, ruling 4) and the constant-column rule (N7, ruling 8). */
interface Block {
  id: string;
  name: string;
  strategy: string;
  status: string;
  group: 'needs' | 'exec';
  action: string | null;
  blocked?: string;
}

const ROWS: Block[] = [
  { id: 'b1', name: 'Sell Infosys', strategy: 'Bharat Growth Equity', status: 'Needs action', group: 'needs', action: 'Sign off', blocked: 'Your leg is signed' },
  { id: 'b2', name: 'Buy Kaynes', strategy: 'Bharat Growth Equity', status: 'Needs action', group: 'needs', action: 'Acknowledge' },
  { id: 'b3', name: 'Buy HDFC Bank', strategy: 'Bharat Growth Equity', status: 'Executing', group: 'exec', action: null },
];
const GROUPS: Record<Block['group'], WcRowGroup> = { needs: { id: 'needs', label: 'Needs action', count: 2, tone: 'warning' }, exec: { id: 'exec', label: 'Executing', count: 1 } };
const COLUMNS: WcColumn<Block>[] = [
  { id: 'name', header: 'Block', type: 'text', value: (r) => r.name, priority: 'title', hideable: false },
  { id: 'strategy', header: 'Strategy', type: 'text', value: (r) => r.strategy },
  { id: 'status', header: 'Status', type: 'status', value: (r) => r.status },
];

@Component({
  imports: [WcDataTable],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<wc-data-table [columns]="columns" [rows]="rows" [trackBy]="trackBy" caption="Blocks" mobileMode="scroll" [groupBy]="groupBy" [inlineAction]="next" inlineActionStyle="next-action" [hideConstantColumns]="hide()" />`,
})
class Host {
  readonly columns = COLUMNS;
  readonly rows = ROWS;
  readonly hide = signal(false);
  readonly trackBy = (r: Block) => r.id;
  readonly groupBy = (r: Block) => GROUPS[r.group];
  readonly next = (r: Block): WcMenuItem | null => (r.action ? { id: 'next', label: r.action, disabledReason: r.blocked } : null);
}

describe('wc-data-table groups, next action and constant columns (step 5)', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter([])],
      imports: [TranslocoTestingModule.forRoot({ langs: { 'en-GB': rootBundle }, translocoConfig: { availableLangs: ['en-GB'], defaultLang: 'en-GB' }, preloadLangs: true })],
    });
  });

  async function render(hide = false) {
    const f = TestBed.createComponent(Host);
    f.componentInstance.hide.set(hide);
    f.detectChanges();
    await f.whenStable();
    f.detectChanges();
    return f.nativeElement as HTMLElement;
  }

  it('draws a heading with its count before the first row of each group', async () => {
    const el = await render();
    const heads = [...el.querySelectorAll('wc-dt-group')].map((g) => g.textContent?.replace(/\s+/g, ' ').trim());
    expect(heads).toEqual(['Needs action 2', 'Executing 1']);
    const order = [...el.querySelectorAll('tr')].map((r) => (r.classList.contains('wc-dt__group-row') ? 'G' : r.classList.contains('wc-dt__row') ? 'R' : '')).filter(Boolean).join('');
    expect(order).toBe('GRRGR');
  });

  it('makes only the first actionable row primary; a disabled action is skipped, rows without one show none', async () => {
    const el = await render();
    const btn = (id: string) => el.querySelector<HTMLButtonElement>(`[data-testid="wc-data-table__next-${id}"]`);
    expect(btn('b1')?.textContent?.trim()).toBe('Sign off');
    expect(btn('b1')?.getAttribute('aria-disabled')).toBe('true');
    expect(btn('b1')?.className).not.toContain('primary');
    expect(btn('b2')?.className).toContain('primary');
    expect(btn('b3')).toBeNull();
  });

  it('hides a column constant over the list and one that repeats its group heading (ruling 8)', async () => {
    const el = await render(true);
    const headers = [...el.querySelectorAll('th')].map((h) => h.textContent?.trim()).filter(Boolean);
    expect(headers).toContain('Block');
    expect(headers).not.toContain('Strategy');
    expect(headers).not.toContain('Status');
  });

  it('wcConstantColumns reports the facts to state once, honours filters, minRows and hideable: false', () => {
    const r = wcConstantColumns(COLUMNS, ROWS, { groupOf: (x) => GROUPS[x.group] });
    expect(r.hide).toEqual(['strategy', 'status']);
    expect(r.facts).toEqual([{ columnId: 'strategy', value: 'Bharat Growth Equity' }]);
    expect(wcConstantColumns(COLUMNS, ROWS.slice(0, 1)).hide).toEqual([]);
    expect(wcConstantColumns(COLUMNS, ROWS.slice(0, 2), { filters: { status: 'Needs action' } }).hide).toEqual(['strategy', 'status']);
    expect(wcConstantColumns(COLUMNS, ROWS.slice(2)).hide).toEqual([]);
  });
});
