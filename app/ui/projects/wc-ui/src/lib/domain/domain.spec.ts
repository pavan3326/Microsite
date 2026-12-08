import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { LucideStar } from '@lucide/angular';
import { WcActivity, WcTimeline } from '../data/timeline.component';
import { WcAlertGrounding, WcGrounding } from './grounding.component';
import { WcQueueTile } from './queue-tile.component';
import rootBundle from '../../../../studio/public/i18n/en-GB.json';

const setup = () =>
  TestBed.configureTestingModule({
    providers: [provideRouter([])],
    imports: [TranslocoTestingModule.forRoot({ langs: { 'en-GB': rootBundle }, translocoConfig: { availableLangs: ['en-GB'], defaultLang: 'en-GB' }, preloadLangs: true })],
  });

describe('wc-queue-tile open count (CR-F1-10)', () => {
  beforeEach(setup);

  it('shows the queue open count, not overdue + due now, in the figure and the accessible name', async () => {
    const fixture = TestBed.createComponent(WcQueueTile);
    fixture.componentRef.setInput('queue', { id: 'reviews', label: 'Reviews', icon: LucideStar });
    fixture.componentRef.setInput('link', '/today/queues/reviews');
    fixture.componentRef.setInput('counts', { overdue: 3, due: 5, snoozed: 0 });
    fixture.componentRef.setInput('open', 12);
    fixture.detectChanges();
    await fixture.whenStable();
    const a = (fixture.nativeElement as HTMLElement).querySelector('a')!;
    expect(a.querySelector('.wc-qt__open strong')?.textContent).toBe('12');
    expect(a.getAttribute('aria-label')).toBe('Reviews queue: 12 open, 3 overdue, 5 due now, none snoozed');
  });

  it('falls back to overdue + due now without an open count, and reads "Nothing due" when nothing is open', async () => {
    const fixture = TestBed.createComponent(WcQueueTile);
    fixture.componentRef.setInput('queue', { id: 'tax', label: 'Tax', icon: LucideStar });
    fixture.componentRef.setInput('link', '/today/queues/tax');
    fixture.componentRef.setInput('counts', { overdue: 1, due: 2 });
    fixture.detectChanges();
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.wc-qt__open strong')?.textContent).toBe('3');
    fixture.componentRef.setInput('counts', { overdue: 0, due: 0 });
    fixture.componentRef.setInput('open', 0);
    fixture.detectChanges();
    expect(el.querySelector('.wc-qt__line.is-ok')?.textContent).toContain('Nothing due');
  });
});

describe('wc-grounding and wc-timeline (CR-F2-03)', () => {
  beforeEach(setup);

  const alert: WcAlertGrounding = {
    name: 'ISA allowance unused',
    severity: 'medium',
    nudgeClass: 'commercial',
    obligation: 'Use the allowance',
    trigger: 'Allowance unused',
    threshold: '£0 used',
    raised: '1 Oct 2026',
    stage: 'First',
    resolves: 'A subscription',
    citationStatus: 'None recorded',
  };

  it('says what the host asks when there is no citation, and keeps the alert wording by default', async () => {
    const fixture = TestBed.createComponent(WcGrounding);
    fixture.componentRef.setInput('alert', alert);
    fixture.detectChanges();
    await fixture.whenStable();
    const none = () => (fixture.nativeElement as HTMLElement).querySelector('.wc-gr__none')?.textContent?.trim();
    expect(none()).toBe('No regulatory citation is recorded for this alert.');
    fixture.componentRef.setInput('noCitationText', 'No rule reference is recorded for this nudge.');
    fixture.detectChanges();
    expect(none()).toBe('No rule reference is recorded for this nudge.');
  });

  const entries: WcActivity[] = [
    { id: 'e1', type: 'note', title: 'Call with Sarah', at: '2026-10-05T09:00:00Z', author: 'Jo Hart', body: 'Discussed pension transfer' },
    { id: 'e2', type: 'email', title: 'Suitability report sent', at: '2026-10-04T09:00:00Z', author: 'Jo Hart' },
  ];

  it('offers an Open action per entry and a quick search over title, text and person', async () => {
    const fixture = TestBed.createComponent(WcTimeline);
    fixture.componentRef.setInput('entries', entries);
    fixture.componentRef.setInput('now', new Date('2026-10-05T12:00:00Z'));
    fixture.componentRef.setInput('openable', true);
    fixture.componentRef.setInput('searchable', true);
    fixture.detectChanges();
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const opened: string[] = [];
    fixture.componentInstance.open.subscribe((e) => opened.push(e.id));
    const buttons = [...el.querySelectorAll<HTMLButtonElement>('.wc-tl__open')];
    expect(buttons.map((b) => b.textContent?.replace(/\s+/g, ' ').trim())).toEqual(['Open item: Call with Sarah', 'Open item: Suitability report sent']);
    buttons[1].click();
    expect(opened).toEqual(['e2']);
    expect(el.querySelector('wc-search-field')).not.toBeNull();

    fixture.componentInstance.query.set('pension');
    fixture.detectChanges();
    expect([...el.querySelectorAll('.wc-tl__title')].map((t) => t.textContent)).toEqual(['Call with Sarah']);
    fixture.componentInstance.query.set('nothing like this');
    fixture.detectChanges();
    expect(el.querySelector('.wc-tl__empty')?.textContent).toContain('No activity matches your search.');
  });

  it('in server-side mode shows the entries as given (the host filters and pages)', async () => {
    const fixture = TestBed.createComponent(WcTimeline);
    fixture.componentRef.setInput('entries', entries);
    fixture.componentRef.setInput('serverSide', true);
    fixture.componentRef.setInput('hasMore', true);
    fixture.componentInstance.types.set(['task']);
    fixture.componentInstance.query.set('pension');
    fixture.detectChanges();
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelectorAll('.wc-tl__entry')).toHaveLength(2);
    let more = 0;
    fixture.componentInstance.loadMore.subscribe(() => more++);
    (el.querySelector('.wc-tl__more') as HTMLButtonElement).click();
    expect(more).toBe(1);
  });
});
