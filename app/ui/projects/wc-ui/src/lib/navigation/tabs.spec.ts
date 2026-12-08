import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { provideRouter } from '@angular/router';
import { WcTabs } from './tabs.component';
import rootBundle from '../../../../studio/public/i18n/en-GB.json';

// 30-Nov-2026 UX fix 10: a tab strip wider than its box fades the edge that hides tabs, so the strip reads as scrollable.
describe('wc-tabs overflow cue', () => {
  beforeEach(() =>
    TestBed.configureTestingModule({
      imports: [TranslocoTestingModule.forRoot({ langs: { 'en-GB': rootBundle }, translocoConfig: { availableLangs: ['en-GB'], defaultLang: 'en-GB' }, preloadLangs: true })],
      providers: [provideRouter([])],
    }),
  );

  const make = () => {
    const f = TestBed.createComponent(WcTabs);
    f.componentRef.setInput('tabs', ['Browse', 'Dimensions', 'Events', 'Status ladders', 'Bus matrix'].map((l, i) => ({ id: `t${i}`, label: l })));
    f.detectChanges();
    return f;
  };
  /** jsdom has no layout: give the strip a width, a scroll width and a scroll position. */
  const size = (el: HTMLElement, client: number, scroll: number, left: number) => {
    Object.defineProperty(el, 'clientWidth', { configurable: true, value: client });
    Object.defineProperty(el, 'scrollWidth', { configurable: true, value: scroll });
    el.scrollLeft = left;
    Object.defineProperty(el, 'scrollLeft', { configurable: true, value: left, writable: true });
  };

  it('no cue when every tab fits', () => {
    const f = make();
    const list = (f.nativeElement as HTMLElement).querySelector<HTMLElement>('.wc-tabs__list')!;
    size(list, 400, 400, 0);
    list.dispatchEvent(new Event('scroll'));
    f.detectChanges();
    expect(list.classList.contains('has-more-end')).toBe(false);
    expect(list.classList.contains('has-more-start')).toBe(false);
  });

  it('fades the end when tabs are hidden past it, the start once scrolled', () => {
    const f = make();
    const list = (f.nativeElement as HTMLElement).querySelector<HTMLElement>('.wc-tabs__list')!;
    size(list, 300, 600, 0);
    list.dispatchEvent(new Event('scroll'));
    f.detectChanges();
    expect(list.classList.contains('has-more-end')).toBe(true);
    expect(list.classList.contains('has-more-start')).toBe(false);
    size(list, 300, 600, 300);
    list.dispatchEvent(new Event('scroll'));
    f.detectChanges();
    expect(list.classList.contains('has-more-end')).toBe(false);
    expect(list.classList.contains('has-more-start')).toBe(true);
  });
});
