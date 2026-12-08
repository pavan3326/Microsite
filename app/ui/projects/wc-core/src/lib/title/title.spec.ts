/**
 * Wave 11 (28 Oct 2026) — every route has a document title (WCAG 2.4.2; axe document-title). The router's title
 * strategy reads the deepest route's `data.title` text key, translates it, and ends with the product name (itself a
 * key in eMACH PMS): "Drift – eMACH PMS Workspace". A record route keeps its record part; leaving it clears it.
 */
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { Router, TitleStrategy, provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { WC_PRODUCT, WcTitleService, WcTitleStrategy } from './title';

@Component({ template: '' })
class Blank {}

const bundle = { nav: { shell: { productName: 'eMACH PMS Workspace' }, view: { drift: 'Drift', breaches: 'Breaches' }, page: { breach: 'Passive breach' } } };

describe('WcTitleStrategy (wave 11, WCAG 2.4.2)', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'rebalance/drift', component: Blank, data: { title: 'nav.view.drift' } },
          {
            path: 'rebalance/breaches',
            data: { title: 'nav.view.breaches' },
            children: [
              { path: '', component: Blank },
              { path: ':clientId', component: Blank, data: { title: 'nav.page.breach' } },
            ],
          },
          { path: 'untitled', component: Blank },
        ]),
        { provide: TitleStrategy, useClass: WcTitleStrategy },
        { provide: WC_PRODUCT, useValue: 'nav.shell.productName' },
      ],
      imports: [TranslocoTestingModule.forRoot({ langs: { 'en-GB': bundle }, translocoConfig: { availableLangs: ['en-GB'], defaultLang: 'en-GB' }, preloadLangs: true })],
    });
  });

  const go = async (url: string) => {
    await TestBed.inject(Router).navigateByUrl(url);
    TestBed.tick();
    return TestBed.inject(Title).getTitle();
  };

  it('titles a page from its route data key, translated, with the product name', async () => {
    expect(await go('/rebalance/drift')).toBe('Drift – eMACH PMS Workspace');
    expect(await go('/rebalance/breaches')).toBe('Breaches – eMACH PMS Workspace');
  });

  it('the deepest route wins; a record name is kept while its route is open and cleared after', async () => {
    expect(await go('/rebalance/breaches/C-1')).toBe('Passive breach – eMACH PMS Workspace');
    TestBed.inject(WcTitleService).setRecord('Vihaan Mehra');
    TestBed.tick();
    expect(TestBed.inject(Title).getTitle()).toBe('Passive breach – Vihaan Mehra – eMACH PMS Workspace');
    expect(await go('/rebalance/drift')).toBe('Drift – eMACH PMS Workspace');
  });

  it('a route with no title still has a non-empty document title (the product name)', async () => {
    expect(await go('/untitled')).toBe('eMACH PMS Workspace');
  });
});
