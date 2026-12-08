import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { resetWcMarket, setWcMarket, wcIndiaMarket } from '../format/market';
import { WcDecisionPanel } from './decision-panel.component';
import { WcMakerChecker, WcMakerCheckerDecision } from './status-cards.component';
import rootBundle from '../../../../studio/public/i18n/en-GB.json';

/**
 * Fix wave 6a (Medium triage, 17 Oct 2026): the decision panel takes the decision's verb (M-ORD-13) and prints no
 * maker's-note line when there is no note (M-ORD-19); the maker-checker card names the step and shows a note as a note,
 * not as "Next:" (M-RB-12).
 */
@Component({
  imports: [WcDecisionPanel],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <wc-decision-panel
      title="SAST acknowledgement"
      releases="The dealer can work the block."
      [releasesVerb]="verb()"
      [maker]="{ name: 'Sanjay Kulkarni', role: 'Dealer', at: '2026-10-06T09:16:00+05:30' }"
      [makerNote]="note()"
      [attestation]="{ id: 'ATT-ORD-SAST', version: 'v1', text: 'I have read the SAST flag.' }"
      [allowReturn]="false"
    />
  `,
})
class PanelHost {
  readonly verb = signal('acknowledge');
  readonly note = signal<string | null>(null);
}

@Component({
  imports: [WcMakerChecker],
  template: `<wc-maker-checker [decision]="d" />`,
})
class CardHost {
  readonly d: WcMakerCheckerDecision = {
    title: 'Compliance check',
    maker: { role: 'Portfolio Manager', name: 'Ananya Rao' },
    checker: { role: 'Compliance Officer' },
    status: 'awaiting',
    statusLabel: 'Awaiting compliance check',
    note: 'Your note: ICICI Bank is 2.60 pp under target.',
  };
}

describe('Fix wave 6a — decision panel and maker-checker card', () => {
  beforeEach(() => {
    setWcMarket(wcIndiaMarket({ apiBasePath: '/api/pms/v1', recordNoun: 'client' }));
    TestBed.configureTestingModule({
      providers: [provideRouter([])],
      imports: [TranslocoTestingModule.forRoot({ langs: { 'en-GB': rootBundle }, translocoConfig: { availableLangs: ['en-GB'], defaultLang: 'en-GB' }, preloadLangs: true })],
    });
  });
  afterEach(() => resetWcMarket());

  it('M-ORD-13: the heading over what happens takes the decision’s verb', async () => {
    const f = TestBed.createComponent(PanelHost);
    f.detectChanges();
    await f.whenStable();
    const el = f.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="wc-decision-panel__releases-title"]')?.textContent?.trim()).toBe('What happens when you acknowledge');
    expect(el.textContent).not.toContain('What happens when you approve');
  });

  it('M-ORD-19: no note — the maker’s-note heading and "No note was added." are absent from the DOM', async () => {
    const f = TestBed.createComponent(PanelHost);
    f.detectChanges();
    await f.whenStable();
    const el = f.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="wc-decision-panel__maker"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="wc-decision-panel__note"]')).toBeNull();
    expect(el.textContent).not.toContain('No note was added.');
    expect(el.textContent).not.toMatch(/maker'?s note/i);
  });

  it('M-ORD-19: with a note, the note is shown under its heading', async () => {
    const f = TestBed.createComponent(PanelHost);
    f.componentInstance.note.set('Flagged at block assembly.');
    f.detectChanges();
    await f.whenStable();
    const el = f.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="wc-decision-panel__note"]')?.textContent?.trim()).toBe('Flagged at block assembly.');
  });

  it('M-RB-12: the card says the step, and the maker’s note is not prefixed "Next:"', async () => {
    const f = TestBed.createComponent(CardHost);
    f.detectChanges();
    await f.whenStable();
    const el = f.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Awaiting compliance check');
    expect(el.textContent).not.toContain('Awaiting sign-off');
    expect(el.querySelector('[data-testid="wc-maker-checker__note"]')?.textContent?.trim()).toBe('Your note: ICICI Bank is 2.60 pp under target.');
    expect(el.textContent).not.toMatch(/Next:/);
  });
});
