import { HttpHeaders, HttpRequest } from '@angular/common/http';
import { dispatch } from '@wc/api/lib/mock/mock-engine';
import { MockStore } from '@wc/api/lib/mock/mock-store';
import { demoPersonByUsername } from '../../core/auth/demo-directory';
import { encodeDemoToken } from '../../core/auth/demo-token';
import { APP_MOCK_HANDLERS, APP_MOCK_RUNTIME } from '../../core/mock/mock-runtime';
import TEXT from '../../../../public/i18n/_root/library.json';
import { ANSWER_TONE, PROOF_TONE, answerState } from './library.shared';
import { nameRuns, namesLeft } from './promote.page';

/**
 * DS-KNW-06, -13 and -07 (9 Dec 2026): the answer library, promoting bid answers and the proof library, run against
 * the stand-in, which matches the service call for call (npm run parity:live, 78 library steps).
 */
const API = '/api/ds/v1';

function standIn() {
  sessionStorage.clear();
  const store = new MockStore();
  const ctx = { store, session: () => APP_MOCK_RUNTIME.resolveSession(store), now: APP_MOCK_RUNTIME.now };
  return async (login: string, method: string, path: string, body: unknown = null, headers: Record<string, string> = {}) => {
    const person = demoPersonByUsername(login)!;
    const h = new HttpHeaders({ Authorization: `Bearer ${encodeDemoToken({ userId: person.userId, activeRole: null })}`, ...headers });
    const req = new HttpRequest(method as 'POST', `${API}${path}`, body, { headers: h });
    const res = await dispatch(APP_MOCK_HANDLERS, req, `${API}${path}`, new URLSearchParams(path.split('?')[1] ?? ''), ctx as never);
    return { status: res.status, body: res.body as any, headers: res.headers }; // eslint-disable-line @typescript-eslint/no-explicit-any
  };
}

describe('library: the name check on the promote screen', () => {
  it('marks every client name in the bid answer, whatever its case or spacing', () => {
    const runs = nameRuns('We moved Northgate  Private Bank to models. northgate private bank liked it.', ['Northgate Private Bank']);
    expect(runs.filter((r) => r.name).length).toBe(2);
    expect(runs.map((r) => r.text).join('')).toContain('to models.');
  });

  it('finds a name left in the wording, and its short form, but not a longer word', () => {
    expect(namesLeft('Northgate advisers use it', ['Northgate Private Bank'])).toEqual(['Northgate Private Bank']);
    expect(namesLeft('Northgateway advisers use it', ['Northgate Private Bank'])).toEqual([]);
    expect(namesLeft('Advisers use it', ['Northgate Private Bank'])).toEqual([]);
  });
});

describe('library: answers', () => {
  it('shows a functional lead approved answers only, and refuses a stale one until it is reviewed', async () => {
    const call = standIn();
    const list = (await call('asha.rao', 'GET', '/library/answers')).body;
    expect(list.items.every((a: { status: string }) => a.status === 'APPROVED')).toBe(true);
    expect(list.create.ok).toBe(false);
    const stale = await call('asha.rao', 'POST', '/library/answers/ANS-0011/actions/use', { bidRef: 'BID-2027-001', lineRef: 'A.07' });
    expect(stale.status).toBe(409);
    expect(stale.body.errors[0].code).toBe('LIBRARY-STALE');
  });

  it('keeps security answers with their technical owner', async () => {
    const call = standIn();
    const a = (await call('grace.lindqvist', 'GET', '/library/answers/ANS-0012')).body;
    expect(a.access.answerText).toBe('read');
    expect(a.access.owner).toBe('edit');
    const refused = await call('grace.lindqvist', 'PUT', '/library/answers/ANS-0012', { answerText: 'Changed.' }, { 'If-Match': `"${a.version}"` });
    expect(refused.status).toBe(403);
  });

  it('asks for an idempotency key on a new answer', async () => {
    const call = standIn();
    const r = await call('grace.lindqvist', 'POST', '/library/answers', { topic: 'Tax' });
    expect(r.status).toBe(400);
  });
});

describe('library: promotion', () => {
  it('refuses wording that still names the client', async () => {
    const call = standIn();
    const cands = (await call('grace.lindqvist', 'GET', '/library/promotions/candidates')).body;
    const c = cands.items.find((x: { lineRef: string }) => x.lineRef === 'C.05');
    expect(c).toBeDefined();
    const r = await call('grace.lindqvist', 'POST', '/library/promotions', {
      bidRef: c.bidRef, lineRef: 'C.05', question: 'Do advisers keep model portfolios?', wording: 'Ashcombe & Hale advisers use model portfolios today.',
      kind: 'STANDARD', owner: 'grace.lindqvist',
    }, { 'Idempotency-Key': 'spec-promo-1' });
    expect(r.status).toBe(422);
    expect(r.body.errors[0].code).toBe('LIBRARY-NAME-FOUND');
  });

  it('shows a functional lead only their promoted answers, and no candidates', async () => {
    const call = standIn();
    expect((await call('asha.rao', 'GET', '/library/promotions/candidates')).status).toBe(403);
    const mine = (await call('asha.rao', 'GET', '/library/promotions')).body;
    expect(mine.scope).toBe('mine');
  });
});

describe('library: proof', () => {
  it('never offers a seller expired proof, and refuses a pick of it', async () => {
    const call = standIn();
    const list = (await call('sam.okafor', 'GET', '/library/proof')).body;
    expect(list.items.every((p: { usable: boolean }) => p.usable)).toBe(true);
    expect(list.items.some((p: { ref: string }) => p.ref === 'PRF-0004')).toBe(false);
    expect((await call('sam.okafor', 'POST', '/library/proof/PRF-0004/actions/pick', { usedFor: 'BID-2027-001' })).status).toBe(404);
    expect((await call('sam.okafor', 'POST', '/library/proof/PRF-0001/actions/pick', { usedFor: 'BID-2027-001' })).status).toBe(200);
  });

  it('asks legal for a note before sending proof back', async () => {
    const call = standIn();
    const p = (await call('grace.lindqvist', 'GET', '/library/proof/PRF-0005')).body;
    const put = await call('grace.lindqvist', 'PUT', '/library/proof/PRF-0005', { consent: 'Two site visits a year.' }, { 'If-Match': `"${p.version}"` });
    const sent = await call('grace.lindqvist', 'POST', '/library/proof/PRF-0005/actions/send-to-legal', {}, { 'If-Match': `"${put.body.version}"` });
    expect(sent.body.status).toBe('WITH_LEGAL');
    const r = await call('clara.novak', 'POST', '/library/proof/PRF-0005/actions/decline', {}, { 'If-Match': `"${sent.body.version}"` });
    expect(r.status).toBe(422);
  });
});

describe('library: text', () => {
  it('has a label for every state and tone the screens show', () => {
    const t = TEXT.library;
    for (const s of Object.keys(ANSWER_TONE)) expect((t.answers.state as Record<string, string>)[s]).toBeTruthy();
    for (const s of Object.keys(PROOF_TONE)) expect((t.proof.state as Record<string, string>)[s]).toBeTruthy();
    expect(answerState({ status: 'APPROVED', stale: true })).toBe('stale');
    const all = JSON.stringify(TEXT);
    expect(all).not.toMatch(/DS-|SC-|—|§/);
  });
});
