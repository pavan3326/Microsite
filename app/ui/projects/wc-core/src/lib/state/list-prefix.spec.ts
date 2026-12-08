import { Component, provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { clearedListParams, parseListQuery, serializeListQuery, toApiParams } from './list-query';
import { WcListRegion, WcPageLike, injectListRegion } from './region';

/** CR-STR-01 (PMS 7 Oct 2026): a key prefix lets two URL-bound lists share one page. */
const secDefaults = { prefix: 's', sort: ['-drift'], filterKeys: ['sector'] };

describe('list query prefix (CR-STR-01)', () => {
  it('reads only its own prefixed keys, with the plain names in the query', () => {
    const map = convertToParamMap({ q: 'acct', sort: 'name', sq: 'infy', ssort: 'name', spage: '2', ssize: '50', ssector: 'IT,Energy' });
    const q = parseListQuery(map, secDefaults);
    expect(q).toEqual({ q: 'infy', sort: ['name'], page: 2, size: 50, filters: { sector: ['IT', 'Energy'] }, view: null });
    // The unprefixed list on the same page is untouched by the prefixed keys it owns as filters.
    const accounts = parseListQuery(map, { sort: ['client'], filterKeys: ['status'] });
    expect([accounts.q, accounts.sort, accounts.filters]).toEqual(['acct', ['name'], {}]);
  });

  it('without filterKeys, only its default filters are filters: "status" is not "s" + "tatus"', () => {
    const q = parseListQuery(convertToParamMap({ ssector: 'IT', status: 'Open' }), { prefix: 's', filters: { sector: [] } });
    expect(q.filters).toEqual({ sector: ['IT'] });
    expect(parseListQuery(convertToParamMap({ status: 'Open' }), { prefix: 's' }).filters).toEqual({});
  });

  it('writes prefixed keys; API params keep the plain names', () => {
    const q = parseListQuery(convertToParamMap({}), secDefaults);
    const out = serializeListQuery({ ...q, q: 'tcs', page: 3, filters: { sector: ['IT'] } }, secDefaults);
    expect(out).toEqual({ sq: 'tcs', ssort: null, spage: 3, ssize: null, sview: null, ssector: 'IT' });
    expect(toApiParams({ ...q, q: 'tcs', filters: { sector: ['IT'] } })).toEqual({ page: '1', size: '25', q: 'tcs', sort: '-drift', sector: 'IT' });
  });

  it('no prefix behaves exactly as before', () => {
    const d = { sort: ['a'], filterKeys: ['status'] };
    const q = parseListQuery(convertToParamMap({ q: 'x', status: 'A' }), d);
    expect(serializeListQuery(q, d)).toEqual({ q: 'x', sort: null, page: null, size: null, view: null, status: 'A' });
    expect(clearedListParams(d)).toEqual({ q: null, sort: null, page: null, size: null, view: null, status: null });
    expect(clearedListParams(secDefaults)['ssector']).toBeNull();
  });
});

interface Item {
  id: string;
}
const page = (n: number): WcPageLike<Item> => ({ items: [{ id: String(n) }], page: 1, size: 25, total: 1 });

@Component({ selector: 'wc-spec-two-lists', template: '' })
class TwoListsHost {
  readonly seen: Record<string, string>[] = [];
  readonly accounts: WcListRegion<Item> = injectListRegion<Item>({ defaults: { filterKeys: ['status'] }, fetch: () => of(page(1)) });
  readonly securities: WcListRegion<Item> = injectListRegion<Item>({
    prefix: 's',
    defaults: { sort: ['-drift'], filterKeys: ['sector'] },
    fetch: (p) => {
      this.seen.push(p);
      return of(page(2));
    },
  });
}

describe('injectListRegion({ prefix }) (CR-STR-01)', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection(), provideRouter([{ path: 'cockpit', component: TwoListsHost }])],
    });
  });

  it('two lists on one page keep separate search, sort and page in the URL', async () => {
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/cockpit?q=acme&sq=infy&spage=2');
    const fixture = TestBed.createComponent(TwoListsHost);
    fixture.detectChanges();
    await fixture.whenStable();
    const host = fixture.componentInstance;
    expect(host.accounts.query.query().q).toBe('acme');
    expect(host.securities.query.query().q).toBe('infy');
    expect(host.securities.pageModel()).toEqual({ index: 1, size: 25 });
    expect(host.seen.at(-1)).toEqual({ page: '2', size: '25', q: 'infy', sort: '-drift' });

    host.securities.setSort({ active: 'name', direction: 'asc' });
    await fixture.whenStable();
    expect(router.url).toBe('/cockpit?q=acme&sq=infy&ssort=name');
    host.securities.setFilters({ sector: ['IT'] });
    await fixture.whenStable();
    expect(router.url).toBe('/cockpit?q=acme&sq=infy&ssort=name&ssector=IT');
    expect(host.accounts.query.query().filters).toEqual({});
    expect(host.securities.clearedParams()).toEqual({ sq: null, ssort: null, spage: null, ssize: null, sview: null, ssector: null });
  });
});
