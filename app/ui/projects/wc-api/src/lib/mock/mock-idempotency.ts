import { MockStore } from './mock-store';
import { MockRequest, MockResponse } from './mock-types';
import { problem } from './mock-helpers';

/**
 * Wave 8b (26 Oct 2026): the server side of `Idempotency-Key` (`_common.yaml` IdempotencyKey; handover 03 section 12
 * item 5), as the backend must implement it.
 *
 * - The key is required: a create without one is 400 `VAL-REQ` on the header, and nothing is created.
 * - The first successful (2xx) answer for a key is kept per person and operation, and a repeat with the same key and the
 *   same request gets that answer again, marked `Idempotent-Replayed: true` — never a second set of orders.
 * - The same key with a different request is 422 `VAL-IDEMPOTENCY` (the key was spent on something else).
 * - An error answer is not kept, so a corrected request may reuse the key.
 *
 * The records live in the mock store (cleared by "Reset demo data"); a real service keeps them for its retry window.
 */
export const IDEMPOTENCY_DOC = 'mock.idempotency';
export const IDEMPOTENCY_HEADER = 'Idempotency-Key';

interface KeptAnswer {
  readonly fingerprint: string;
  readonly status: number;
  readonly body: unknown;
  readonly headers: Readonly<Record<string, string>>;
}

export function idempotent(store: MockStore, req: MockRequest, scope: string, run: () => unknown): unknown {
  const key = req.headers.get(IDEMPOTENCY_HEADER)?.trim();
  if (!key) {
    return problem(400, 'Bad request', 'This request needs an Idempotency-Key header.', [
      { field: IDEMPOTENCY_HEADER, code: 'VAL-REQ', message: 'Send an Idempotency-Key with this request.' }, // i18n-ok: server-composed text
    ]);
  }
  const id = `${scope}|${key}`;
  const fingerprint = JSON.stringify({ path: req.path, query: req.query.toString(), body: req.body ?? null });
  const kept = store.getDoc<Record<string, KeptAnswer>>(IDEMPOTENCY_DOC, () => ({}));
  const seen = kept[id];
  if (seen) {
    if (seen.fingerprint !== fingerprint) {
      return problem(422, 'Validation failed', 'This Idempotency-Key was already used for a different request.', [
        { field: IDEMPOTENCY_HEADER, code: 'VAL-IDEMPOTENCY', message: 'This request key was already used for a different request.' }, // i18n-ok: server-composed text
      ]);
    }
    return new MockResponse(seen.status, structuredClone(seen.body), { ...seen.headers, 'Idempotent-Replayed': 'true' });
  }
  const out = run();
  const res = out instanceof MockResponse ? out : new MockResponse(200, out);
  if (res.ok) store.setDoc(IDEMPOTENCY_DOC, { ...kept, [id]: { fingerprint, status: res.status, body: structuredClone(res.body), headers: { ...res.headers } } });
  return res;
}
