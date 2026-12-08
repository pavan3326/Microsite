import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ErrorHandler } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { WcErrorHandler } from '../errors/error-handler';
import { WcSessionService } from '../session/session.service';
import { ApiError } from './api-error';
import { WcApiEvents, WcConflictEvent } from './api-events';
import { WC_AUTH_TOKEN_PROVIDER, WcAuthTokenProvider } from './auth';
import { WC_CORE_INTERCEPTORS } from './interceptors';

/** Backend readiness (6 Oct 2026): bearer token, 401 → session expired, 412 / 409 reported exactly once. */
function setup(token?: WcAuthTokenProvider) {
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(withInterceptors(WC_CORE_INTERCEPTORS)),
      provideHttpClientTesting(),
      { provide: ErrorHandler, useClass: WcErrorHandler },
      ...(token ? [{ provide: WC_AUTH_TOKEN_PROVIDER, useValue: token }] : []),
    ],
  });
  return { http: TestBed.inject(HttpClient), ctrl: TestBed.inject(HttpTestingController), events: TestBed.inject(WcApiEvents) };
}

describe('auth interceptor and global API events', () => {
  it('sends no Authorization header by default (mock mode: the provider returns null)', () => {
    const { http, ctrl } = setup();
    http.get('/api/uk/v1/session').subscribe();
    const req = ctrl.expectOne('/api/uk/v1/session');
    expect(req.request.headers.has('Authorization')).toBe(false);
    req.flush({});
  });

  it('adds Bearer <token> to API calls only, from a sync or async provider', async () => {
    const { http, ctrl } = setup(() => Promise.resolve('tok-123'));
    http.get('https://gw.example/api/uk/v1/samples').subscribe();
    http.get('/i18n/en-GB.json').subscribe();
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));
    const api = ctrl.expectOne('https://gw.example/api/uk/v1/samples');
    expect(api.request.headers.get('Authorization')).toBe('Bearer tok-123');
    const bundle = ctrl.expectOne('/i18n/en-GB.json');
    expect(bundle.request.headers.has('Authorization')).toBe(false);
    api.flush({});
    bundle.flush({});
    TestBed.resetTestingModule();
    const s = setup(() => 'sync-tok');
    s.http.get('/api/uk/v1/x').subscribe();
    const req = s.ctrl.expectOne('/api/uk/v1/x');
    expect(req.request.headers.get('Authorization')).toBe('Bearer sync-tok');
    req.flush({});
  });

  it('publishes sessionExpired on 401 and keeps the flag set', async () => {
    const { http, ctrl, events } = setup();
    let fired = 0;
    events.sessionExpired$.subscribe(() => fired++);
    const p = firstValueFrom(http.get('/api/uk/v1/x')).catch((e: unknown) => e);
    ctrl.expectOne('/api/uk/v1/x').flush({ title: 'Unauthorised', status: 401 }, { status: 401, statusText: 'Unauthorized' });
    expect(((await p) as ApiError).status).toBe(401);
    expect(fired).toBe(1);
    expect(events.sessionExpired()).toBe(true);
  });

  it('raises conflict$ on 409 as on 412', async () => {
    const { http, ctrl, events } = setup();
    const seen: WcConflictEvent[] = [];
    events.conflict$.subscribe((e) => seen.push(e));
    const p = firstValueFrom(http.post('/api/uk/v1/tasks/T-1/actions/undo', {})).catch((e: unknown) => e);
    ctrl.expectOne('/api/uk/v1/tasks/T-1/actions/undo').flush({ title: 'Conflict', status: 409 }, { status: 409, statusText: 'Conflict' });
    expect(((await p) as ApiError).kind).toBe('conflict');
    expect(seen.map((e) => e.status)).toEqual([409]);
  });

  it('a conflict a form catches is not reported again; one nobody catches reaches unhandledConflict$', async () => {
    const { http, ctrl, events } = setup();
    const unhandled: WcConflictEvent[] = [];
    events.unhandledConflict$.subscribe((e) => unhandled.push(e));
    // Form-level path: the caller catches the 412 and shows its own banner.
    const caught = firstValueFrom(http.put('/api/uk/v1/a', {})).catch((e: unknown) => e);
    ctrl.expectOne('/api/uk/v1/a').flush({ title: 'Precondition failed', status: 412 }, { status: 412, statusText: 'Precondition Failed' });
    expect(((await caught) as ApiError).isConflict).toBe(true);
    expect(unhandled).toEqual([]);
    // Nobody catches it: the error reaches the ErrorHandler (as an unhandled rejection does in the app).
    const failed = firstValueFrom(http.put('/api/uk/v1/b', {}));
    ctrl.expectOne('/api/uk/v1/b').flush({ title: 'Precondition failed', status: 412 }, { status: 412, statusText: 'Precondition Failed' });
    const err = await failed.catch((e: unknown) => e);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    TestBed.inject(ErrorHandler).handleError({ rejection: err });
    expect(unhandled.length).toBe(1);
    expect(unhandled[0].method).toBe('PUT');
  });
});

describe('session people directory', () => {
  it('names a person from the session directory and falls back to the id', () => {
    const s = TestBed.inject(WcSessionService);
    s.set({
      user: { id: 'U1', name: 'Meera Iyer', firstName: 'Meera', initials: 'MI', officeId: 'O1', officeName: 'Mumbai' }, // i18n-ok: test data
      roles: ['Adviser'],
      activeRole: 'Adviser',
      capabilities: [],
      businessDate: '2026-09-29',
      valuationAsAt: '2026-09-26',
      adviserScope: ['U1', 'U4'],
      directory: [{ id: 'U4', name: 'Priya Shah' }], // i18n-ok: test data
    });
    expect(s.personName('U4')).toBe('Priya Shah');
    expect(s.personName('U9')).toBe('U9');
  });
});
