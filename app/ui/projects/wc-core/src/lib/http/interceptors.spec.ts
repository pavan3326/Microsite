import { HttpClient, HttpErrorResponse, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { ApiError } from './api-error';
import { WcApiEvents } from './api-events';
import { CORRELATION_ID_HEADER, WC_CORE_INTERCEPTORS, newCorrelationId } from './interceptors';

function setup() {
  TestBed.configureTestingModule({
    providers: [provideHttpClient(withInterceptors(WC_CORE_INTERCEPTORS)), provideHttpClientTesting()],
  });
  return { http: TestBed.inject(HttpClient), ctrl: TestBed.inject(HttpTestingController), events: TestBed.inject(WcApiEvents) };
}

describe('core interceptors', () => {
  it('adds a UUID correlation id and Accept-Language en-GB', () => {
    const { http, ctrl } = setup();
    http.get('/api/uk/v1/x').subscribe();
    const req = ctrl.expectOne('/api/uk/v1/x');
    expect(req.request.headers.get(CORRELATION_ID_HEADER)).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(req.request.headers.get('Accept-Language')).toBe('en-GB');
    req.flush({});
  });

  it('maps problem+json to ApiError with field errors', async () => {
    const { http, ctrl } = setup();
    const p = firstValueFrom(http.post('/api/uk/v1/x', {})).catch((e: unknown) => e);
    ctrl.expectOne('/api/uk/v1/x').flush(
      { type: 'about:blank', title: 'Validation failed', status: 422, detail: 'Fix it', errors: [{ field: 'reason', code: 'VAL-03', message: 'Too short' }] },
      { status: 422, statusText: 'Unprocessable Content', headers: { 'Content-Type': 'application/problem+json' } },
    );
    const err = (await p) as ApiError;
    expect(err).toBeInstanceOf(ApiError);
    expect(err.kind).toBe('validation');
    expect(err.toControlErrors()).toEqual({ reason: { 'VAL-03': 'Too short' } });
    expect(err.correlationId).toBeTruthy();
  });

  it('raises the conflict event on 412', async () => {
    const { http, ctrl, events } = setup();
    const p = firstValueFrom(http.put('/api/uk/v1/y', {})).catch((e: unknown) => e);
    ctrl.expectOne('/api/uk/v1/y').flush({ title: 'Precondition failed', status: 412 }, { status: 412, statusText: 'Precondition Failed' });
    const err = (await p) as ApiError;
    expect(err.isConflict).toBe(true);
    expect(events.lastConflict()?.method).toBe('PUT');
  });

  it('maps a network failure to an offline ApiError', async () => {
    const { http, ctrl } = setup();
    const p = firstValueFrom(http.get('/api/uk/v1/z')).catch((e: unknown) => e);
    ctrl.expectOne('/api/uk/v1/z').error(new ProgressEvent('error'));
    expect(((await p) as ApiError).kind).toBe('network');
  });

  it('generates distinct v4 ids', () => {
    expect(newCorrelationId()).not.toBe(newCorrelationId());
  });
});

describe('ApiError extensions (CR-F3-07)', () => {
  it('keeps RFC 9457 extension members and leaves the standard ones out', () => {
    const body = { type: 'about:blank', title: 'Validation failed', status: 422, detail: 'Possible duplicate', errors: [{ field: 'email', code: 'VAL-05', message: 'Possible duplicate' }], matches: [{ id: 'LD-3001' }] };
    const e = ApiError.fromHttp(new HttpErrorResponse({ status: 422, error: body }));
    expect(e.extensions).toEqual({ matches: [{ id: 'LD-3001' }] });
    expect(e.fieldErrors.length).toBe(1);
  });

  it('has no extensions for a body without them or a non-object body', () => {
    expect(ApiError.fromHttp(new HttpErrorResponse({ status: 500, error: { title: 'Boom', status: 500 } })).extensions).toEqual({});
    expect(ApiError.fromHttp(new HttpErrorResponse({ status: 500, error: 'oops' })).extensions).toEqual({});
  });
});

describe('ApiError field errors from the Deal Studio service (slice 1a)', () => {
  it('keeps errors[] items that carry a code but no message, using the problem detail', () => {
    const body = {
      type: 'urn:dealstudio:problem:minutes-incomplete', title: 'Unprocessable Entity', status: 422,
      detail: 'Fill in before confirming: an owner for action a2 (line 7).', errors: [{ code: 'MINUTES-INCOMPLETE', field: 'actions' }],
    };
    const e = ApiError.fromHttp(new HttpErrorResponse({ status: 422, error: body }));
    expect(e.fieldErrors).toEqual([{ field: 'actions', code: 'MINUTES-INCOMPLETE', message: 'Fill in before confirming: an owner for action a2 (line 7).' }]);
    expect(e.errorsFor('actions').length).toBe(1);
  });

  it('keeps an item with no field (a refusal about the whole record) and drops one with no code', () => {
    const body = { title: 'Forbidden', status: 403, detail: 'You own or wrote this line, so you cannot sign it off.', errors: [{ code: 'LINE-FOUR-EYES' }, { field: 'x' }] };
    const e = ApiError.fromHttp(new HttpErrorResponse({ status: 403, error: body }));
    expect(e.fieldErrors).toEqual([{ field: '', code: 'LINE-FOUR-EYES', message: 'You own or wrote this line, so you cannot sign it off.' }]);
  });

  it('falls back to the code when there is no detail either', () => {
    const e = ApiError.fromHttp(new HttpErrorResponse({ status: 412, error: { status: 412, errors: [{ code: 'VERSION-STALE' }] } }));
    expect(e.fieldErrors[0].message).toBe('VERSION-STALE');
  });
});
