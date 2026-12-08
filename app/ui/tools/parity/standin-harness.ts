/**
 * The in-browser stand-in, run in Node for the parity check (compare-standin-live.mjs bundles this file with esbuild).
 * One store for the whole run, as one browser tab has; the demo clock as the app uses it.
 */
import '@angular/compiler';
import { HttpHeaders, HttpRequest } from '@angular/common/http';
import { dispatch } from '@wc/api/lib/mock/mock-engine';
import { MockStore } from '@wc/api/lib/mock/mock-store';
import { APP_MOCK_HANDLERS, APP_MOCK_RUNTIME } from '../../projects/studio/src/app/core/mock/mock-runtime';
import { demoPersonByUsername } from '../../projects/studio/src/app/core/auth/demo-directory';
import { encodeDemoToken } from '../../projects/studio/src/app/core/auth/demo-token';

const store = new MockStore();
const ctx = {
  store,
  session: () => APP_MOCK_RUNTIME.resolveSession(store),
  now: APP_MOCK_RUNTIME.now,
};

export interface Call {
  readonly method: string;
  readonly path: string;
  readonly login: string;
  readonly body?: unknown;
  readonly headers?: Record<string, string>;
  /** A session of its own (sign-out): the same key sends the same token, with its own nonce. */
  readonly tokenKey?: string;
}

export async function standIn(c: Call): Promise<{ status: number; body: unknown; headers: Record<string, string> }> {
  const person = demoPersonByUsername(c.login);
  if (!person) throw new Error(`No demo person ${c.login}`);
  const [path, qs] = c.path.split('?');
  const nonce = c.tokenKey ? `parity-${c.tokenKey}` : null;
  let headers = new HttpHeaders({ Authorization: `Bearer ${encodeDemoToken({ userId: person.userId, activeRole: null, nonce })}`, ...(c.headers ?? {}) });
  const req = new HttpRequest(c.method as 'GET', path, c.body ?? null, { headers });
  headers = req.headers;
  const res = await dispatch(APP_MOCK_HANDLERS, req, path, new URLSearchParams(qs ?? ''), ctx as never);
  const out = { ...(res.headers ?? {}) } as Record<string, string>;
  // A file (the submission export): its type and layout, as compare-standin-live.mjs reads the service's answer.
  if (res.body instanceof Blob) return { status: res.status, body: { file: res.body.type, layout: out['X-Response-Layout'] ?? null }, headers: out };
  return { status: res.status, body: res.body === undefined ? null : JSON.parse(JSON.stringify(res.body ?? null)), headers: out };
}
