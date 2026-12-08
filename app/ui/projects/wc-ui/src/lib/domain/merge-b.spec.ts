import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { WcBreakpoints } from '../core/breakpoints';
import { wcSidePanelWidth } from '../overlays/side-panel';
import { WcDecisionCheck, WcDecisionPanel } from './decision-panel.component';
import { WcQueueStrip, WcQueueStripItem } from './queue-strip.component';
import { resetWcMarket, setWcMarket, wcIndiaMarket } from '../format/market';
import rootBundle from '../../../../studio/public/i18n/en-GB.json';

/** Merge B (7 Oct 2026): decision panel states (CR-APR-R01, CR-ORD-S6-01/02, CR-RB-S6-08), queue strip (CR-TODAY-04), drawer 600 (CR-RB-S6-07). */
@Component({
  imports: [WcDecisionPanel],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <wc-decision-panel
      title="Your acknowledgement"
      releases="Approval releases the block to the dealer."
      releasesTitle="What happens when you acknowledge"
      [checks]="checks()"
      [attestation]="{ id: 'ATT-ORD-SAST', version: 'v1', text: 'I have read the SAST flag.' }"
      [allowReturn]="allowReturn()"
      [returnInPanel]="true"
      [blockedReason]="blocked()"
      (returnedWithReason)="reason.set($event)"
    />
  `,
})
class Host {
  readonly allowReturn = signal(true);
  readonly blocked = signal('');
  readonly reason = signal('');
  readonly checks = signal<WcDecisionCheck[]>([
    { label: 'Projected holding', state: 'pass' },
    { label: 'Client consent', state: 'warning', detail: 'Not yet captured' },
    { label: 'Fair value', state: 'not-run' },
    { label: 'Ramp-up tranche', state: 'not-applicable' },
  ]);
}

/** B7: the bar starts collapsed to one row so the evidence above it stays visible (N6 amended 7 Oct). */
@Component({
  imports: [WcDecisionPanel],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<wc-decision-panel placement="bar" title="Your check" releases="Approving sends 19 orders." [checks]="checks()" [attestation]="{ id: 'ATT-RB-CHK', version: 'v1', text: 'I have checked this corrective and I authorise it.' }" />`,
})
class BarHost {
  readonly checks = signal<WcDecisionCheck[]>([
    { label: 'Valuation', state: 'pass' },
    { label: 'Fair value', state: 'not-run' },
    { label: 'Consent', state: 'warning' },
  ]);
}

@Component({
  imports: [WcQueueStrip],
  template: `<wc-queue-strip [items]="items" label="Queues" />`,
})
class StripHost {
  readonly items: WcQueueStripItem[] = [
    { id: 'approvals', label: 'Approvals', qualifier: '1 due in 5 days', count: 4, tone: 'warning', link: '/approvals' },
    { id: 'breaches', label: 'Breaches', count: 2, tone: 'error', link: '/rebalance/breaches', query: { clock: 'open' } },
  ];
}

describe('merge B library additions', () => {
  const setup = (phone = false) => {
    setWcMarket(wcIndiaMarket({ apiBasePath: '/api/pms/v1', recordNoun: 'client' }));
    TestBed.configureTestingModule({
      providers: [provideRouter([]), ...(phone ? [{ provide: WcBreakpoints, useValue: { isXs: signal(true) } }] : [])],
      imports: [TranslocoTestingModule.forRoot({ langs: { 'en-GB': rootBundle }, translocoConfig: { availableLangs: ['en-GB'], defaultLang: 'en-GB' }, preloadLangs: true })],
    });
  };
  afterEach(() => resetWcMarket());

  async function render(phone = false, init: (h: Host) => void = () => undefined) {
    setup(phone);
    const f = TestBed.createComponent(Host);
    init(f.componentInstance);
    f.detectChanges();
    await f.whenStable();
    const el = f.nativeElement as HTMLElement;
    return { f, el, q: (id: string) => el.querySelector<HTMLElement>(`[data-testid="wc-decision-panel__${id}"]`) };
  }

  it('shows each check state; a check not run holds Approve, a warning does not, not applicable is not counted', async () => {
    const { el, q } = await render();
    const states = [...el.querySelectorAll('.wc-dp__check')].map((li) => li.getAttribute('data-state'));
    expect(states).toEqual(['pass', 'warning', 'not-run', 'not-applicable']);
    expect(q('checks')?.previousElementSibling?.textContent).toContain('1 of 3 pass · 1 with a warning');
    expect(q('checks')?.textContent).toContain('Fair value — Not run');
    expect(q('hint')?.textContent).toContain('A check has not passed');
    expect(el.textContent).toContain('What happens when you acknowledge');
  });

  it('prints the screen’s blockedReason under the buttons, and hides Return when allowReturn is false', async () => {
    const { q } = await render(false, (h) => {
      h.blocked.set('Decide every lot to continue (3 left)');
      h.allowReturn.set(false);
    });
    expect(q('hint')?.textContent).toContain('Decide every lot to continue (3 left)');
    expect(q('return')).toBeNull();
  });

  it('asks the return reason in the panel and emits it', async () => {
    const { f, q } = await render();
    q('return')!.click();
    await f.whenStable();
    expect(q('confirm-return')?.getAttribute('aria-disabled')).toBe('true');
    const box = q('reason') as HTMLTextAreaElement;
    box.value = 'The tax preview is out of date.';
    box.dispatchEvent(new Event('input'));
    await f.whenStable();
    q('confirm-return')!.click();
    expect(f.componentInstance.reason()).toBe('The tax preview is out of date.');
  });

  // Fix wave 3 (N6, E15; review: phone sheets offered the decision with no attestation above it): the collapsed sheet
  // keeps the attestation above the two buttons; only the evidence is collapsed, and the primary waits for the tick.
  it('on a phone starts as a collapsed sheet: evidence hidden, the attestation above the two buttons', async () => {
    const { f, q } = await render(true);
    expect(q('attestation')).not.toBeNull();
    expect(q('return')).not.toBeNull();
    // The evidence stays in the DOM (the toggle's aria-controls target) but is hidden until Show details.
    expect(q('checks')?.closest('[hidden]')).not.toBeNull();
    expect(q('approve')?.getAttribute('aria-disabled')).toBe('true');
    const attest = q('attestation')!;
    expect(attest.compareDocumentPosition(q('approve')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Why the primary waits is said on the sheet itself (this host has a check not run).
    expect(q('hint')?.textContent).toBeTruthy();
    q('details')!.click();
    f.detectChanges();
    await f.whenStable();
    expect(q('checks')?.closest('[hidden]')).toBeNull();
  });

  it('wc-queue-strip draws one row per queue with its count, qualifier and tone', async () => {
    setup();
    const f = TestBed.createComponent(StripHost);
    f.detectChanges();
    await f.whenStable();
    const el = f.nativeElement as HTMLElement;
    const rows = el.querySelectorAll('.wc-qs__item');
    expect(rows.length).toBe(2);
    expect(rows[0].getAttribute('data-tone')).toBe('warning');
    expect(el.querySelector('[data-testid="wc-queue-strip__count-breaches"]')?.textContent).toBe('2');
    expect(el.querySelector('[data-testid="wc-queue-strip__breaches"]')?.getAttribute('href')).toBe('/rebalance/breaches?clock=open');
  });

  it('bar starts collapsed to one row, stays collapsed when Approve is enabled, and Show details expands it', async () => {
    setup();
    const f = TestBed.createComponent(BarHost);
    f.detectChanges();
    await f.whenStable();
    const el = f.nativeElement as HTMLElement;
    const q = (id: string) => el.querySelector<HTMLElement>(`[data-testid="wc-decision-panel__${id}"]`);
    const body = () => el.querySelector<HTMLElement>('.wc-dp__body')!;
    expect(el.querySelector('wc-decision-panel')?.classList).toContain('is-bar-collapsed');
    expect(body().hidden).toBe(true);
    // Every check but a not-applicable one is counted (pass, warning, not run): 1 of 3.
    expect(q('summary')?.textContent).toContain('Checks · 1 of 3 pass · 1 not run · 1 with a warning');
    // Fix wave 5 (N6, E15): the collapsed bar shows the whole attestation and its id — never cut with an ellipsis.
    expect(q('attestation')?.querySelector('wc-checkbox')?.classList).not.toContain('is-single-line');
    expect(q('attestation')?.textContent).toContain('I have checked this corrective');
    const attestId = q('attestation')?.querySelector<HTMLElement>('.wc-dp__attest-id');
    expect(attestId).not.toBeNull();
    expect(attestId!.hidden).toBe(false);
    expect(q('return')).not.toBeNull();
    expect(q('hint')).toBeNull();
    f.componentInstance.checks.set([{ label: 'Valuation', state: 'pass' }]);
    el.querySelector<HTMLInputElement>('[data-testid="wc-decision-panel__attestation"] input[type="checkbox"]')!.click();
    await f.whenStable();
    expect(q('approve')?.getAttribute('aria-disabled')).toBeNull();
    expect(body().hidden).toBe(true);
    q('details')!.click();
    await f.whenStable();
    expect(body().hidden).toBe(false);
    expect(q('summary')).toBeNull();
    expect(q('attestation')?.querySelector('wc-checkbox')?.classList).not.toContain('is-single-line');
  });

  it('drawer width medium is 600 px within the viewport', () => {
    expect(wcSidePanelWidth('medium', false)).toBe('min(600px, calc(100vw - 48px))');
  });
});
