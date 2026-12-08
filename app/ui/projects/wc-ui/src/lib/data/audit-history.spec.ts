import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { WcAuditEntry, WcAuditHistory } from './audit-history.component';
import rootBundle from '../../../../studio/public/i18n/en-GB.json';

const entries: WcAuditEntry[] = [
  { id: 'a', at: '2026-09-01T09:00:00Z', who: 'Jo Hart', role: 'Adviser', what: 'Report created', kind: 'person', source: 'Adviser' },
  { id: 'b', at: '2026-09-20T14:15:00Z', who: 'Priya Shah', role: 'Paraplanner', onBehalfOf: 'Jo Hart', what: 'Returned with comments', why: 'Charges table missing', kind: 'person', changes: [{ field: 'Status', from: 'Submitted', to: 'Returned' }] },
  { id: 'c', at: '2026-09-10T08:00:00Z', who: 'System', what: 'Reminder sent', kind: 'system' },
];

describe('wc-audit-history (WS-13, RG-07)', () => {
  beforeEach(() =>
    TestBed.configureTestingModule({
      imports: [TranslocoTestingModule.forRoot({ langs: { 'en-GB': rootBundle }, translocoConfig: { availableLangs: ['en-GB'], defaultLang: 'en-GB' }, preloadLangs: true })],
    }),
  );

  it('lists newest first with who, role, on behalf of, when, what changed, why and source — and nothing to edit', async () => {
    const f = TestBed.createComponent(WcAuditHistory);
    f.componentRef.setInput('entries', entries);
    f.detectChanges();
    await f.whenStable();
    const el = f.nativeElement as HTMLElement;
    const items = [...el.querySelectorAll('.wc-ah__entry')];
    expect(items.map((i) => i.querySelector('.wc-ah__what')?.textContent)).toEqual(['Returned with comments', 'Reminder sent', 'Report created']);
    const first = items[0].textContent!.replace(/\s+/g, ' ');
    expect(first).toContain('Priya Shah (Paraplanner) on behalf of Jo Hart');
    expect(first).toContain('20 Sep 2026');
    expect(first).toContain('Status: Submitted → Returned');
    expect(first).toContain('Reason: Charges table missing');
    expect(items[2].textContent).toContain('Source: Adviser');
    expect(el.querySelectorAll('input, textarea, [contenteditable]')).toHaveLength(0);
  });

  it('filters to people or system events', async () => {
    const f = TestBed.createComponent(WcAuditHistory);
    f.componentRef.setInput('entries', entries);
    f.detectChanges();
    await f.whenStable();
    const el = f.nativeElement as HTMLElement;
    const pick = (label: string) => [...el.querySelectorAll<HTMLButtonElement>('.wc-ah__filter button')].find((b) => b.textContent?.trim() === label)!.click();
    pick('System');
    f.detectChanges();
    expect([...el.querySelectorAll('.wc-ah__what')].map((w) => w.textContent)).toEqual(['Reminder sent']);
    pick('People');
    f.detectChanges();
    expect(el.querySelectorAll('.wc-ah__entry')).toHaveLength(2);
  });
});
