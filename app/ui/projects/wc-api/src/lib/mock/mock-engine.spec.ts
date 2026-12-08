import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ApiError, WC_API_BASE_PATH, WC_CORE_INTERCEPTORS, WC_ENVIRONMENT, WcApiEvents } from '@wc/core';
import { firstValueFrom } from 'rxjs';
import { MockRuntime, mockBackendInterceptor, provideMockEngine } from './mock-engine';
import { notFound, ok, validation } from './mock-helpers';
import { MockStore, registerMockCollection } from './mock-store';
import { MockHandler } from './mock-types';

/** A neutral sample domain: the engine is tested here, not any product's behaviour. */
interface Item {
  id: string;
  name: string;
  version?: number;
}
const API = `${WC_API_BASE_PATH}/samples`;
registerMockCollection<Item>('engine-spec.items', () => [{ id: 'S-1', name: 'First sample' }]);

const HANDLERS: MockHandler[] = [
  { method: 'GET', path: `${API}/:id`, handle: (req, ctx) => ctx.store.collection<Item>('engine-spec.items').get(req.params['id']) ?? notFound('Sample') },
  {
    method: 'PATCH',
    path: `${API}/:id`,
    handle: (req, ctx) => {
      const body = (req.body ?? {}) as Partial<Item>;
      if (body.name !== undefined && !body.name.trim()) return validation([{ field: 'name', code: 'VAL-REQ', message: 'Enter a name.' }]);
      const ifm = req.headers.get('If-Match');
      return ok(ctx.store.collection<Item>('engine-spec.items').update(req.params['id'], body, ifm ? Number(ifm.replace(/"/g, '')) : undefined));
    },
  },
];
const RUNTIME: MockRuntime = { handlers: HANDLERS, resolveSession: () => { throw new Error('not used'); }, now: () => new Date() };

function setup(): HttpClient {
  TestBed.configureTestingModule({
    providers: [
      { provide: WC_ENVIRONMENT, useValue: { production: false, useMockApi: true, apiBaseUrl: '' } },
      provideHttpClient(withInterceptors([...WC_CORE_INTERCEPTORS, mockBackendInterceptor])),
      provideMockEngine({ latencyMs: [0, 0], runtime: () => Promise.resolve(RUNTIME) }),
    ],
  });
  TestBed.inject(MockStore).reset();
  return TestBed.inject(HttpClient);
}

const fail = (p: Promise<unknown>) => p.then(() => { throw new Error('expected failure'); }, (e: unknown) => e as ApiError);

describe('mock engine (provideMockEngine with an application runtime)', () => {
  it('answers a registered handler from the seeded store', async () => {
    const http = setup();
    const item = await firstValueFrom(http.get<Item>(`${API}/S-1`));
    expect(item.name).toBe('First sample');
  });

  it('maps a validation problem to ApiError with the field code', async () => {
    const http = setup();
    const err = await fail(firstValueFrom(http.patch(`${API}/S-1`, { name: ' ' })));
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(422);
    expect(err.fieldErrors.map((e) => e.code)).toContain('VAL-REQ');
  });

  it('returns 412 on a stale If-Match and raises the conflict event', async () => {
    const http = setup();
    const events = TestBed.inject(WcApiEvents);
    const err = await fail(firstValueFrom(http.patch(`${API}/S-1`, { name: 'Renamed' }, { headers: { 'If-Match': '"99"' } })));
    expect(err.status).toBe(412);
    expect(events.lastConflict()?.url).toContain('S-1');
  });

  it('forces errors with __mock_error and answers unknown paths with 404', async () => {
    const http = setup();
    const forced = await fail(firstValueFrom(http.get(`${API}/S-1?__mock_error=500`)));
    expect(forced.status).toBe(500);
    const missing = await fail(firstValueFrom(http.get(`${WC_API_BASE_PATH}/nothing/here`)));
    expect(missing.status).toBe(404);
  });
});
