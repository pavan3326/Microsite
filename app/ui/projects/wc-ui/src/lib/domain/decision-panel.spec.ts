import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { WcDecision, WcDecisionCheck, WcDecisionPanel } from './decision-panel.component';
import { resetWcMarket, setWcMarket, wcIndiaMarket } from '../format/market';
import rootBundle from '../../../../studio/public/i18n/en-GB.json';

/** The checker decision panel (N6, ruling 9; step 5, 7 Oct 2026). */
@Component({
  imports: [WcDecisionPanel],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <wc-decision-panel
      title="Your check"
      [placement]="placement()"
      [maker]="{ name: 'Ananya Rao', role: 'Portfolio Manager', at: '2026-10-06T09:20:00+05:30' }"
      makerNote="Restoring the whole account before the quarterly review."
      releases="Authorising sends 10 orders to the order book for Meenakshi Iyer (PMS0001)."
      [checks]="checks()"
      [attestation]="{ id: 'ATT-RB-CHK', version: 'v1', text: 'I have checked this corrective and I authorise it.' }"
      approveLabel="Authorise"
      [allowNote]="true"
      [readOnlyReason]="readOnly()"
      (approve)="approved.set($event)"
      (returned)="returnedCount.set(returnedCount() + 1)"
    />
  `,
})
class Host {
  readonly placement = signal<'side' | 'bar'>('side');
  readonly readOnly = signal('');
  readonly checks = signal<WcDecisionCheck[]>([
    { label: 'Valuation', passed: true, detail: 'Computed on values as at 5 Oct 2026' },
    { label: 'Tax preview', passed: true },
    { label: 'Buffer', passed: true },
  ]);
  readonly approved = signal<WcDecision | null>(null);
  readonly returnedCount = signal(0);
}

describe('wc-decision-panel (N6)', () => {
  beforeEach(() => {
    setWcMarket(wcIndiaMarket({ apiBasePath: '/api/pms/v1', recordNoun: 'client' }));
    TestBed.configureTestingModule({
      imports: [TranslocoTestingModule.forRoot({ langs: { 'en-GB': rootBundle }, translocoConfig: { availableLangs: ['en-GB'], defaultLang: 'en-GB' }, preloadLangs: true })],
    });
  });
  afterEach(() => resetWcMarket());

  async function render(setup: (h: Host) => void = () => undefined) {
    const f = TestBed.createComponent(Host);
    setup(f.componentInstance);
    f.detectChanges();
    await f.whenStable();
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    const q = (id: string) => el.querySelector<HTMLElement>(`[data-testid="wc-decision-panel__${id}"]`);
    return { f, el, q };
  }

  it('shows the maker and time, the note, what approval releases and every check with its count', async () => {
    const { q } = await render();
    expect(q('maker')?.textContent).toContain('Ananya Rao, Portfolio Manager · 6 Oct 2026, 09:20');
    expect(q('note')?.textContent).toContain('Restoring the whole account');
    expect(q('releases')?.textContent).toContain('sends 10 orders');
    expect(q('checks')?.querySelectorAll('li').length).toBe(3);
    expect(q('checks')?.previousElementSibling?.textContent).toContain('3 of 3 pass');
    expect(q('attestation')?.textContent).toContain('ATT-RB-CHK v1');
  });

  it('keeps Approve disabled until the attestation is ticked, then emits the attestation id, version and note', async () => {
    const { f, el, q } = await render();
    const approve = q('approve') as HTMLButtonElement;
    expect(approve.getAttribute('aria-disabled')).toBe('true');
    approve.click();
    expect(f.componentInstance.approved()).toBeNull();
    const note = q('note-input') as HTMLTextAreaElement;
    note.value = 'Checked against the tax preview.';
    note.dispatchEvent(new Event('input'));
    el.querySelector<HTMLInputElement>('[data-testid="wc-decision-panel__attestation"] input[type="checkbox"]')!.click();
    f.detectChanges();
    await f.whenStable();
    expect(approve.getAttribute('aria-disabled')).toBeNull();
    approve.click();
    expect(f.componentInstance.approved()).toEqual({ attestationId: 'ATT-RB-CHK', attestationVersion: 'v1', note: 'Checked against the tax preview.' });
  });

  it('blocks Approve while a check has not passed, and Return emits for the page to ask the reason', async () => {
    const { f, el, q } = await render((h) => h.checks.update((c) => [...c, { label: 'Limits', passed: false, detail: 'Single-security limit 8.00% exceeded' }]));
    el.querySelector<HTMLInputElement>('[data-testid="wc-decision-panel__attestation"] input[type="checkbox"]')!.click();
    f.detectChanges();
    await f.whenStable();
    expect(q('approve')?.getAttribute('aria-disabled')).toBe('true');
    expect(el.textContent).toContain('A check has not passed');
    q('return')?.click();
    expect(f.componentInstance.returnedCount()).toBe(1);
  });

  it('shows only the reason, no attestation or buttons, when the person may not decide (a maker on their own item)', async () => {
    const { q } = await render((h) => h.readOnly.set('You made this corrective, so another person checks it.'));
    expect(q('read-only')?.textContent).toContain('another person checks it');
    expect(q('approve')).toBeNull();
    expect(q('attestation')).toBeNull();
  });

  it('takes the side or bar placement from its input', async () => {
    const side = await render();
    expect(side.f.nativeElement.querySelector('wc-decision-panel').classList).toContain('wc-decision-panel--side');
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [TranslocoTestingModule.forRoot({ langs: { 'en-GB': rootBundle }, translocoConfig: { availableLangs: ['en-GB'], defaultLang: 'en-GB' }, preloadLangs: true })],
    });
    const bar = await render((h) => h.placement.set('bar'));
    expect(bar.f.nativeElement.querySelector('wc-decision-panel').classList).toContain('wc-decision-panel--bar');
  });
});
