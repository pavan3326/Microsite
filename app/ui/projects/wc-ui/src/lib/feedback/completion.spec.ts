import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { WcCompletion } from './completion.component';
import rootBundle from '../../../../studio/public/i18n/en-GB.json';

@Component({
  imports: [WcCompletion],
  template: `<wc-completion heading="Report SR-2026-0439 issued to Ann Mortimer" [achieved]="['Sent by email']" [next]="['Implementation can go ahead']"><a wcCompletionAction href="/x">Continue</a></wc-completion>`,
})
class Host {}

describe('wc-completion (CR-L04, WS-12)', () => {
  beforeEach(() =>
    TestBed.configureTestingModule({
      imports: [TranslocoTestingModule.forRoot({ langs: { 'en-GB': rootBundle }, translocoConfig: { availableLangs: ['en-GB'], defaultLang: 'en-GB' }, preloadLangs: true })],
    }),
  );

  it('states what happened, what was done, what happens next and the one next action, and moves focus to the outcome', async () => {
    const f = TestBed.createComponent(Host);
    document.body.appendChild(f.nativeElement);
    f.detectChanges();
    await f.whenStable();
    const el = f.nativeElement as HTMLElement;
    const region = el.querySelector('wc-completion')!;
    const heading = region.querySelector<HTMLElement>('.wc-cmp__heading')!;
    expect(region.getAttribute('role')).toBe('region');
    expect(region.getAttribute('aria-labelledby')).toBe(heading.id);
    expect([...region.querySelectorAll('.wc-cmp__label')].map((l) => l.textContent)).toEqual(['What was done', 'What happens next']);
    expect(region.querySelector('.wc-cmp__action a')?.textContent).toBe('Continue');
    expect(document.activeElement).toBe(heading);
    // Restrained: a static mark, no celebratory canvas or particles.
    expect(region.querySelectorAll('canvas, .confetti')).toHaveLength(0);
    f.nativeElement.remove();
  });
});
