import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { WcRecordHeader } from './record-header.component';
import rootBundle from '../../../../studio/public/i18n/en-GB.json';

const setup = () =>
  TestBed.configureTestingModule({
    providers: [provideRouter([])],
    imports: [TranslocoTestingModule.forRoot({ langs: { 'en-GB': rootBundle }, translocoConfig: { availableLangs: ['en-GB'], defaultLang: 'en-GB' }, preloadLangs: true })],
  });

const make = () => {
  const f = TestBed.createComponent(WcRecordHeader);
  f.componentRef.setInput('household', { name: 'Birch account', type: 'Joint', adviser: 'Sample Manager', members: [{ name: 'Sample Holder' }] });
  f.componentRef.setInput('statuses', [
    { term: 'Risk profile', label: 'Balanced', tone: 'success', route: '/clients/HH-1001/risk-profile' },
    { term: 'Assets under advice', detail: '£1.2m' },
  ]);
  return f;
};

describe('wc-record-header favourite, status chips and next / previous (CR-F2-02)', () => {
  beforeEach(setup);

  it('shows the favourite star beside the name and emits the toggle', async () => {
    const f = make();
    f.componentRef.setInput('favourite', false);
    f.detectChanges();
    await f.whenStable();
    const el = f.nativeElement as HTMLElement;
    const star = el.querySelector<HTMLButtonElement>('.wc-rh__name-row wc-favourite button')!;
    expect(star.getAttribute('aria-pressed')).toBe('false');
    expect(star.getAttribute('aria-label')).toBe('Favourite Birch account');
    const seen: boolean[] = [];
    f.componentInstance.favouriteChange.subscribe((v) => seen.push(v));
    star.click();
    expect(seen).toEqual([true]);
  });

  it('makes a status chip with a route a link to its section, and leaves plain details alone', async () => {
    const f = make();
    f.detectChanges();
    await f.whenStable();
    const links = [...(f.nativeElement as HTMLElement).querySelectorAll<HTMLAnchorElement>('.wc-ss__link')];
    expect(links).toHaveLength(1);
    expect(links[0].getAttribute('href')).toBe('/clients/HH-1001/risk-profile');
    expect(links[0].getAttribute('aria-label')).toBe('Risk profile: Balanced. Open the section');
  });

  it('shows "3 of 25" with Previous and Next links when opened from a list, and nothing otherwise', async () => {
    const f = make();
    f.detectChanges();
    await f.whenStable();
    const el = f.nativeElement as HTMLElement;
    expect(el.querySelector('.wc-rh__pos')).toBeNull();
    f.componentRef.setInput('position', { index: 3, total: 25, previous: '/clients/HH-1002/overview', next: '/clients/HH-1004/overview', listLabel: 'Client book' });
    f.detectChanges();
    const pos = el.querySelector('.wc-rh__pos')!;
    expect(pos.getAttribute('aria-label')).toBe('Records in Client book');
    expect(pos.querySelector('.wc-rh__pos-text')?.textContent?.trim()).toBe('3 of 25');
    const [prev, next] = [...pos.querySelectorAll('a')];
    expect(prev.getAttribute('href')).toBe('/clients/HH-1002/overview');
    expect(next.getAttribute('href')).toBe('/clients/HH-1004/overview');
    expect(next.getAttribute('aria-label')).toBe('Next record');
  });

  it('keeps only the given read-only actions on a read-only header', async () => {
    const f = make();
    f.componentRef.setInput('readOnly', true);
    f.componentRef.setInput('readOnlyActions', [{ id: 'history', label: 'View history' }]);
    f.detectChanges();
    await f.whenStable();
    const texts = [...(f.nativeElement as HTMLElement).querySelectorAll('.wc-rh__actions button')].map((b) => b.textContent?.trim());
    expect(texts).toEqual(['View history']);
    expect((f.nativeElement as HTMLElement).textContent).not.toContain('Book meeting');
  });
});
