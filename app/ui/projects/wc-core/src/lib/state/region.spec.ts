import { Component, provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { Observable, Subject, of, throwError } from 'rxjs';
import { ApiError } from '../http/api-error';
import { WcListRegion, WcPageLike, WcRegion, errorReference, injectListRegion } from './region';

interface Item {
  id: string;
}

const failure = () => new ApiError({ status: 500, title: 'Server error', correlationId: '3f2a9c1e-77b0-4c1d-9e2f-0a1b2c3d4e5f' });
const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

describe('errorReference (04 ER-09)', () => {
  it('shortens the correlation id to XXXX-XXXX, and is empty without one', () => {
    expect(errorReference(failure())).toBe('3F2A-9C1E');
    expect(errorReference(new ApiError({ status: 500, title: 'x' }))).toBe('');
    expect(errorReference(new Error('boom'))).toBe('');
    expect(errorReference(null)).toBe('');
  });
});

describe('WcRegion (catalogue 0.6 standard states)', () => {
  it('loading -> ready, with the as-at from the data', async () => {
    const region = new WcRegion(() => of({ n: 3, asAt: '2026-10-05' }), { asAt: (v) => v.asAt });
    expect(region.state()).toBe('loading');
    const done = region.load();
    expect(region.state()).toBe('loading');
    await done;
    expect(region.state()).toBe('ready');
    expect(region.data()).toEqual({ n: 3, asAt: '2026-10-05' });
    expect(region.asAt()).toBe('2026-10-05');
    expect([region.refreshing(), region.stale(), region.error()]).toEqual([false, false, null]);
  });

  it('empty via isEmpty', async () => {
    const region = new WcRegion(() => of([] as Item[]), { isEmpty: (v) => v.length === 0 });
    await region.load();
    expect(region.state()).toBe('empty');
  });

  it("error with no data: state 'error' with the support reference", async () => {
    const region = new WcRegion<Item[]>(() => throwError(() => failure()));
    await region.load();
    expect(region.state()).toBe('error');
    expect(region.reference()).toBe('3F2A-9C1E');
    expect(region.stale()).toBe(false);
  });

  it('a failed refresh keeps the data, keeps the state and marks it stale; the next success clears it', async () => {
    let fail = false;
    const region = new WcRegion<Item[]>(() => (fail ? throwError(() => failure()) : of([{ id: 'a' }])));
    await region.load();
    fail = true;
    const refresh = region.load();
    expect(region.refreshing()).toBe(true);
    await refresh;
    expect(region.state()).toBe('ready');
    expect(region.data()).toEqual([{ id: 'a' }]);
    expect([region.stale(), region.refreshing(), region.reference()]).toEqual([true, false, '3F2A-9C1E']);
    fail = false;
    await region.load();
    expect([region.stale(), region.error()]).toEqual([false, null]);
  });

  it('drops a response that arrives after a newer load started', async () => {
    const calls: Subject<string>[] = [];
    const region = new WcRegion<string>(() => {
      const s = new Subject<string>();
      calls.push(s);
      return s;
    });
    const first = region.load();
    const second = region.load();
    calls[1].next('new');
    calls[1].complete();
    await second;
    calls[0].next('old');
    calls[0].complete();
    await first;
    expect(region.data()).toBe('new');
    expect(region.state()).toBe('ready');
  });
});

// ------------------------------------------------------------------ WcListRegion

interface Call {
  params: Record<string, string>;
  reply: Subject<WcPageLike<Item>>;
  cancelled: boolean;
}

const calls: Call[] = [];

function fakeFetch(params: Record<string, string>): Observable<WcPageLike<Item>> {
  return new Observable<WcPageLike<Item>>((sub) => {
    const call: Call = { params, reply: new Subject(), cancelled: false };
    calls.push(call);
    const inner = call.reply.subscribe(sub);
    return () => {
      call.cancelled = true;
      inner.unsubscribe();
    };
  });
}

const pageOf = (items: Item[], total = items.length): WcPageLike<Item> => ({ items, page: 1, size: 25, total, asAt: '2026-10-05' });

@Component({ selector: 'wc-spec-list-region-host', template: '' })
class ListRegionHost {
  readonly list: WcListRegion<Item> = injectListRegion<Item>({
    defaults: { sort: ['-value'], filterKeys: ['status'] },
    fetch: fakeFetch,
  });
}

describe('WcListRegion (catalogue 0.7 URL-bound list)', () => {
  beforeEach(() => {
    calls.length = 0;
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection(), provideRouter([{ path: 'list', component: ListRegionHost }])],
    });
  });

  async function host(url = '/list') {
    const router = TestBed.inject(Router);
    await router.navigateByUrl(url);
    const fixture = TestBed.createComponent(ListRegionHost);
    await fixture.whenStable();
    return { router, fixture, list: fixture.componentInstance.list, settle: () => fixture.whenStable() };
  }

  it('loading -> ready -> refreshing -> ready, fetching with toApiParams of the URL', async () => {
    const { list, settle } = await host();
    expect(list.state()).toBe('loading');
    expect(calls.map((c) => c.params)).toEqual([{ page: '1', size: '25', sort: '-value' }]);
    calls[0].reply.next(pageOf([{ id: 'a' }, { id: 'b' }], 2));
    expect(list.state()).toBe('ready');
    expect([list.total(), list.rows().length, list.asAt()]).toEqual([2, 2, '2026-10-05']);
    expect(list.sort()).toEqual({ active: 'value', direction: 'desc' });
    expect(list.pageModel()).toEqual({ index: 0, size: 25 });

    list.reload();
    await settle();
    expect(calls).toHaveLength(2);
    expect(list.state()).toBe('refreshing');
    calls[1].reply.next(pageOf([{ id: 'a' }], 1));
    expect(list.state()).toBe('ready');
  });

  it('a query change refetches with the new params and cancels the request in flight', async () => {
    const { list, router, settle } = await host();
    list.setFilter('status', ['Breached']);
    await flush();
    await settle();
    expect(router.url).toBe('/list?status=Breached');
    expect(calls).toHaveLength(2);
    expect(calls[0].cancelled).toBe(true);
    expect(calls[1].params).toEqual({ page: '1', size: '25', sort: '-value', status: 'Breached' });

    list.setSort({ active: 'name', direction: 'asc' });
    await flush();
    await settle();
    expect(calls[2].params).toEqual({ page: '1', size: '25', sort: 'name', status: 'Breached' });
    expect(list.sort()).toEqual({ active: 'name', direction: 'asc' });
  });

  it("'empty' at the defaults, 'no-results' when search or filters differ", async () => {
    const { list, settle } = await host();
    calls[0].reply.next(pageOf([], 0));
    expect([list.modified(), list.state()]).toEqual([false, 'empty']);

    list.search('hdfc');
    await flush();
    await settle();
    expect(calls.at(-1)!.params['q']).toBe('hdfc');
    calls.at(-1)!.reply.next(pageOf([], 0));
    expect([list.modified(), list.state()]).toEqual([true, 'no-results']);

    list.clearFilters();
    await flush();
    await settle();
    calls.at(-1)!.reply.next(pageOf([], 0));
    expect(list.state()).toBe('empty');
  });

  it("'error' before anything loaded; a failed refresh keeps the page and marks it stale", async () => {
    const { list, settle } = await host();
    calls[0].reply.error(failure());
    expect([list.state(), list.reference()]).toEqual(['error', '3F2A-9C1E']);

    list.reload();
    await settle();
    calls[1].reply.next(pageOf([{ id: 'a' }], 1));
    expect([list.state(), list.stale()]).toEqual(['ready', false]);

    list.reload();
    await settle();
    calls[2].reply.error(failure());
    expect([list.state(), list.stale(), list.rows().length]).toEqual(['ready', true, 1]);
  });

  // 13 Oct 2026: selecting a row (`?sel=`) reloaded the list, because the list's state was a new object on every URL.
  it("a parameter the list does not own (sel, panel, a drawer's dq) never refetches and never changes the list's state", async () => {
    const { list, router, settle } = await host();
    calls[0].reply.next(pageOf([{ id: 'a' }], 1));
    const before = list.query.query();
    for (const url of ['/list?sel=a', '/list?sel=b&panel=notifications', '/list?sel=b&dq=hdfc&dpage=2']) {
      await router.navigateByUrl(url);
      await flush();
      await settle();
    }
    expect(calls).toHaveLength(1);
    expect(list.state()).toBe('ready');
    expect(list.query.query()).toBe(before);
  });

  // 13 Oct 2026: the table sets a sort and resets the page in one turn; the second navigation dropped the first.
  it('two changes in one turn both reach the URL (a sort and the page reset the table sends with it)', async () => {
    const { list, router, settle } = await host('/list?sel=a');
    list.setSort({ active: 'name', direction: 'asc' });
    list.setPage({ index: 0, size: 25 });
    await flush();
    await settle();
    expect(router.url).toBe('/list?sel=a&sort=name');
    expect(calls.at(-1)!.params).toEqual({ page: '1', size: '25', sort: 'name' });
  });

  // 13 Oct 2026: selecting a row (`?sel=`) reloaded the list, because the list's state was a new object on every URL.
  it("a parameter the list does not own (sel, panel, a drawer's dq) never refetches and never changes the list's state", async () => {
    const { list, router, settle } = await host();
    calls[0].reply.next(pageOf([{ id: 'a' }], 1));
    const before = list.query.query();
    for (const url of ['/list?sel=a', '/list?sel=b&panel=notifications', '/list?sel=b&dq=hdfc&dpage=2']) {
      await router.navigateByUrl(url);
      await flush();
      await settle();
    }
    expect(calls).toHaveLength(1);
    expect(list.state()).toBe('ready');
    expect(list.query.query()).toBe(before);
  });

  // 13 Oct 2026: the table sets a sort and resets the page in one turn; the second navigation dropped the first.
  it('two changes in one turn both reach the URL (a sort and the page reset the table sends with it)', async () => {
    const { list, router, settle } = await host('/list?sel=a');
    list.setSort({ active: 'name', direction: 'asc' });
    list.setPage({ index: 0, size: 25 });
    await flush();
    await settle();
    expect(router.url).toBe('/list?sel=a&sort=name');
    expect(calls.at(-1)!.params).toEqual({ page: '1', size: '25', sort: 'name' });
  });
});
