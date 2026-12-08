import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { LOCALE_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { formatDate, formatMoney, formatMoneyShort, formatNumber } from '../format/format';
import { WC_AUTH_TOKEN_PROVIDER } from '../http/auth';
import { WC_CORE_INTERCEPTORS } from '../http/interceptors';
import { provideWcCore } from '../providers';
import { WC_MARKET, provideWcMarket, resetWcMarket, wcApiBasePath, wcIndiaMarket } from './market';

/** D-003 from @wc/core's side: the decimal-string formatter, LOCALE_ID, Accept-Language and the API base path. */
const INDIA = wcIndiaMarket({ apiBasePath: '/api/pms/v1', recordNoun: 'client' });
const NBSP = ' ';

function setup(withIndia: boolean) {
  TestBed.configureTestingModule({
    providers: [
      provideWcCore({ production: false, useMockApi: false, apiBaseUrl: '' }),
      ...(withIndia ? [provideWcMarket(INDIA)] : []),
      provideHttpClient(withInterceptors(WC_CORE_INTERCEPTORS)),
      provideHttpClientTesting(),
      { provide: WC_AUTH_TOKEN_PROVIDER, useValue: () => 'T0K' },
    ],
  });
  return { http: TestBed.inject(HttpClient), ctrl: TestBed.inject(HttpTestingController) };
}

describe('@wc/core market (D-003)', () => {
  afterEach(() => resetWcMarket());

  it('formats decimal-string money the Indian way when India is provided', () => {
    setup(true);
    expect(formatMoney({ amount: '1234567.89', currency: 'INR' })).toBe('₹12,34,567.89');
    expect(formatMoney({ amount: '-1250', currency: 'INR' })).toBe('−₹1,250.00');
    expect(formatMoney({ amount: '1200', currency: 'USD' })).toBe('USD 1,200.00');
    expect(formatMoney(null)).toBe('—');
    expect(formatMoneyShort({ amount: '99999', currency: 'INR' })).toBe('₹99,999');
    expect(formatMoneyShort({ amount: '452000', currency: 'INR' })).toBe(`₹4.52${NBSP}L`);
    expect(formatMoneyShort({ amount: '12500000', currency: 'INR' })).toBe(`₹1.25${NBSP}Cr`);
    expect(formatMoneyShort({ amount: '12500000000', currency: 'INR' })).toBe(`₹1,250${NBSP}Cr`);
    expect(formatMoneyShort({ amount: '-452000', currency: 'INR' })).toBe(`−₹4.52${NBSP}L`);
    expect(formatNumber(1234567)).toBe('12,34,567');
    expect(formatDate('2026-10-05T18:45:00Z')).toBe('6 Oct 2026');
  });

  it('sets LOCALE_ID, Accept-Language and the API base path from the market', () => {
    const { http, ctrl } = setup(true);
    expect(TestBed.inject(LOCALE_ID)).toBe('en-IN');
    expect(TestBed.inject(WC_MARKET).timeZone).toBe('Asia/Kolkata');
    expect(wcApiBasePath()).toBe('/api/pms/v1');
    http.get('/api/pms/v1/session').subscribe();
    const req = ctrl.expectOne('/api/pms/v1/session');
    expect(req.request.headers.get('Accept-Language')).toBe('en-IN');
    // The bearer token goes to the market's base path only.
    expect(req.request.headers.get('Authorization')).toBe('Bearer T0K');
    req.flush({});
    http.get('/api/uk/v1/session').subscribe();
    expect(ctrl.expectOne('/api/uk/v1/session').request.headers.has('Authorization')).toBe(false);
  });

  it('keeps the UK default when no market is provided', () => {
    const { http, ctrl } = setup(false);
    expect(TestBed.inject(LOCALE_ID)).toBe('en-GB');
    expect(wcApiBasePath()).toBe('/api/uk/v1');
    expect(formatMoney({ amount: '1234567.89', currency: 'GBP' })).toBe('£1,234,567.89');
    expect(formatMoneyShort({ amount: '48213907', currency: 'GBP' })).toBe('£48.2m');
    expect(formatMoneyShort({ amount: '845000', currency: 'GBP' })).toBe('£845k');
    expect(formatMoneyShort({ amount: '2100000000', currency: 'GBP' })).toBe('£2.1bn');
    http.get('/api/uk/v1/x').subscribe();
    const req = ctrl.expectOne('/api/uk/v1/x');
    expect(req.request.headers.get('Accept-Language')).toBe('en-GB');
    expect(req.request.headers.get('Authorization')).toBe('Bearer T0K');
    req.flush({});
  });
});
