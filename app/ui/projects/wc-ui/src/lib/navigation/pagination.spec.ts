import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { WcPagination } from './pagination.component';
import rootBundle from '../../../../studio/public/i18n/en-GB.json';

// 30-Nov-2026 (re-critique): a page size outside the options (a dashboard tile pages by 10) left "Rows per page" empty.
describe('wc-pagination page-size options', () => {
  beforeEach(() =>
    TestBed.configureTestingModule({
      imports: [TranslocoTestingModule.forRoot({ langs: { 'en-GB': rootBundle }, translocoConfig: { availableLangs: ['en-GB'], defaultLang: 'en-GB' }, preloadLangs: true })],
      providers: [provideNoopAnimations()],
    }),
  );

  const options = (size: number) => {
    const f = TestBed.createComponent(WcPagination);
    f.componentRef.setInput('length', 131);
    f.componentRef.setInput('pageSize', size);
    f.detectChanges();
    return (f.componentInstance as unknown as { sizeOptions: () => number[] }).sizeOptions();
  };

  it('offers the size in use when it is not one of the options', () => {
    expect(options(10)).toEqual([10, 25, 50, 100]);
  });

  it('keeps the options as they are when the size is one of them', () => {
    expect(options(25)).toEqual([25, 50, 100]);
  });
});
