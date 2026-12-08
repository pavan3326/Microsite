import { TestBed } from '@angular/core/testing';
import { TranslocoService } from '@jsverse/transloco';
import { provideWcTextTesting } from './i18n.testing';

describe('WcTranspiler', () => {
  let t: TranslocoService;
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: provideWcTextTesting({
        'en-GB': { hint: 'Placeholders: {{list}}', greet: 'Hello {{name}}', nested: '{{greet}}!', missing: 'A{{nope}}B' },
      }),
    });
    t = TestBed.inject(TranslocoService);
  });

  it('inserts a parameter value verbatim, even when it contains {{…}}', () => {
    expect(t.translate('hint', { list: '{{client.name}}, {{firm.name}}' })).toBe('Placeholders: {{client.name}}, {{firm.name}}');
  });

  it('still interpolates ordinary parameters', () => {
    expect(t.translate('greet', { name: 'Jane' })).toBe('Hello Jane');
  });

  it('still resolves a bundle reference that is not a parameter', () => {
    expect(t.translate('nested', { name: 'Jane' })).toBe('Hello Jane!');
  });

  it('blanks an unknown placeholder, as before', () => {
    expect(t.translate('missing')).toBe('AB');
  });
});
