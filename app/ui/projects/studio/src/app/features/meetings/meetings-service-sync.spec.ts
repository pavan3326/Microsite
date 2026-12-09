import { HttpHeaders, HttpRequest } from '@angular/common/http';
import { dispatch } from '@wc/api/lib/mock/mock-engine';
import { MockStore } from '@wc/api/lib/mock/mock-store';
import { withServiceFields } from '@wc/api/lib/domains/meeting/meeting.mock';
import { DS_MTG_02_POLICY } from '../../policy/DS-MTG-02.policy';
import { demoPersonByKey, demoPersonByUsername } from '../../core/auth/demo-directory';
import { decodeDemoToken, encodeDemoToken } from '../../core/auth/demo-token';
import { APP_MOCK_HANDLERS, APP_MOCK_RUNTIME } from '../../core/mock/mock-runtime';
import { demoSession, serviceSession } from '../../core/mock/session.seed';
import { fromServiceSession } from '../../core/session/service-session';
import { codeAsWords } from './meeting-refs';

/**
 * 8 Dec 2026: the web app follows the service changes in 7e75938. Drafted attendees (matched ones join the meeting on
 * confirm, unmatched ones are flagged but never block), source lines on the draft, deal names on actions and decisions,
 * the deal team and meeting lists from the service, sign-out that ends the session, and the session's business date and
 * grant scopes. Each case runs against the stand-in, which the parity script holds to the live service.
 */
const API = '/api/ds/v1';
const BID = 'BID-2027-001';
type Body = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

function standIn() {
  sessionStorage.clear();
  const store = new MockStore();
  const ctx = { store, session: () => APP_MOCK_RUNTIME.resolveSession(store), now: APP_MOCK_RUNTIME.now };
  return async (login: string, method: string, path: string, body: unknown = null, headers: Record<string, string> = {}, nonce: string | null = null) => {
    const person = demoPersonByUsername(login)!;
    const h = new HttpHeaders({ Authorization: `Bearer ${encodeDemoToken({ userId: person.userId, activeRole: null, nonce })}`, ...headers });
    const req = new HttpRequest(method as 'POST', `${API}${path}`, body, { headers: h });
    const res = await dispatch(APP_MOCK_HANDLERS, req, `${API}${path}`, new URLSearchParams(), ctx as never);
    return { status: res.status, body: res.body as Body };
  };
}

const MINUTES = [
  'Attendees: Sam Okafor, Asha Rao, Daniel Mensah, Priya Nair (bank CIO)',
  'Summary',
  'We walked the bank through rebalancing.',
  'Actions',
  '- Li Wei to send the API list by 20 Jan 2027',
].join('\n');

async function recordAndType(call: ReturnType<typeof standIn>) {
  const m = await call('sam.okafor', 'POST', `/bids/${BID}/meetings`, {
    title: 'Solution review', meetingType: 'SOLUTION_REVIEW', meetingAt: '2027-01-08T10:00:00Z', attendees: ['asha.rao', 'li.wei'],
  });
  const draft = await call('sam.okafor', 'POST', `/meetings/${m.body['id']}/minutes`, { text: MINUTES });
  return { id: m.body['id'] as number, draft };
}

describe('drafted attendees and source lines', () => {
  it('drafts attendees, matched to the team, with the numbered source lines', async () => {
    const call = standIn();
    const { draft } = await recordAndType(call);
    expect(draft.status).toBe(200);
    const d = draft.body;
    expect(d['attendees'].map((a: Body) => [a['name'], a['matched']])).toEqual([
      ['Sam Okafor', true], ['Asha Rao', true], ['Daniel Mensah', true], ['Priya Nair', false],
    ]);
    expect(d['attendees'][2]['person']).toEqual({ userId: 3, login: 'daniel.mensah', name: 'Daniel Mensah' });
    expect(d['sourceLines'][0]).toEqual({ number: 1, text: MINUTES.split('\n')[0] });
    expect(d['sourceLines'].length).toBe(5);
    expect(d['access']['attendees']).toBe('edit');
    expect(d['access']['sourceLines']).toBe('edit');
  });

  it('flags an unmatched attendee for review without blocking confirm', async () => {
    const call = standIn();
    const { draft } = await recordAndType(call);
    const d = draft.body;
    expect(d['unmatched']).toContainEqual({ item: 'p4', field: 'attendee', value: 'Priya Nair', sourceLine: 1 });
    expect(d['confirmBlockers']).toEqual([]);
    expect(d['canConfirm']).toBe(true);
  });

  it('adds matched attendees to the meeting on confirm, and drops a removed one', async () => {
    const call = standIn();
    const { id, draft } = await recordAndType(call);
    const d = draft.body;
    // Keep Daniel and the unmatched guest, drop Sam's own row, add Tom from the team.
    const edited = await call('sam.okafor', 'PUT', `/meetings/${id}/draft`, { attendees: [{ id: 'p3', userId: 3 }, { id: 'p4', userId: null }, { userId: 5 }] }, { 'If-Match': `"${d['version']}"` });
    expect(edited.status).toBe(200);
    expect(edited.body['attendees'].map((a: Body) => a['id'])).toEqual(['p3', 'p4', 'p5']);
    expect(edited.body['attendees'][2]).toMatchObject({ name: 'Tom Hale', userId: 5, matched: true });
    const confirmed = await call('sam.okafor', 'POST', `/meetings/${id}/minutes/actions/confirm`, null, { 'If-Match': `"${edited.body['version']}"` });
    expect(confirmed.status).toBe(200);
    expect(confirmed.body['attendees'].map((p: Body) => p['login'])).toEqual(['asha.rao', 'daniel.mensah', 'li.wei', 'sam.okafor', 'tom.hale']);
  });

  it('refuses a person listed twice and a person off the team, as the service does', async () => {
    const call = standIn();
    const { id, draft } = await recordAndType(call);
    const v = { 'If-Match': `"${draft.body['version']}"` };
    const twice = await call('sam.okafor', 'PUT', `/meetings/${id}/draft`, { attendees: [{ id: 'p3', userId: 3 }, { userId: 3 }] }, v);
    expect([twice.status, twice.body['errors'][0].code]).toEqual([422, 'VAL-FMT']);
    const off = await call('sam.okafor', 'PUT', `/meetings/${id}/draft`, { attendees: [{ userId: 999 }] }, v);
    expect([off.status, off.body['errors'][0].code]).toEqual([422, 'VAL-UNKNOWN']);
  });

  it('adds the service fields to the scope policy the way the service seeds them', () => {
    const p = withServiceFields({ 'DS-MTG-02': DS_MTG_02_POLICY })['DS-MTG-02'];
    expect(p.fields.find((f) => f.field === 'sourceLines')?.resource).toBe('upload');
    expect(p.fields.find((f) => f.field === 'attendees')?.resource).toBe('draft');
  });
});

describe('deal names, team and lists', () => {
  it('names the deal on actions and decisions', async () => {
    const call = standIn();
    const mine = await call('li.wei', 'GET', '/actions/mine');
    expect(mine.body['items'].length).toBeGreaterThan(0);
    for (const a of mine.body['items']) expect(a).toMatchObject({ bidRef: BID, dealName: 'Wealth platform replacement' });
    const dec = await call('elena.duarte', 'GET', `/bids/${BID}/decisions`);
    for (const d of dec.body['items']) expect(d).toMatchObject({ bidRef: BID, dealName: 'Wealth platform replacement' });
  });

  it('serves the deal team with each role on the bid', async () => {
    const call = standIn();
    const team = await call('li.wei', 'GET', `/bids/${BID}/team`);
    expect(team.status).toBe(200);
    const daniel = team.body['items'].find((p: Body) => p['login'] === 'daniel.mensah');
    expect(daniel).toMatchObject({ userId: 3, bidRole: 'Product reviewer', roles: ['FNL', 'PRV'] });
    // V160: the sizing engineer and legal joined the first bid's team.
    expect(team.body['total']).toBe(9);
    expect(team.body['items'].map((p: Body) => p['login'])).toEqual(expect.arrayContaining(['kenji.sato', 'clara.novak']));
  });

  it('serves a meeting list, and 404 for a list it does not know', async () => {
    const call = standIn();
    const types = await call('li.wei', 'GET', '/lists/MEETING_TYPE');
    expect(types.body['listCode']).toBe('MEETING_TYPE');
    expect(types.body['values'].some((v: Body) => v['code'] === 'SOLUTION_REVIEW')).toBe(true);
    expect((await call('li.wei', 'GET', '/lists/NO_SUCH')).status).toBe(404);
  });

  it('reads a code as words only while its list is on the way', () => {
    expect(codeAsWords('SOLUTION_REVIEW')).toBe('Solution review');
  });
});

describe('sign-out and the session', () => {
  it('ends this session only: the old token gets 401, a new sign-in works', async () => {
    const call = standIn();
    expect((await call('li.wei', 'GET', '/session', null, {}, 'n-1')).status).toBe(200);
    expect((await call('li.wei', 'POST', '/session/actions/sign-out', {}, {}, 'n-1')).status).toBe(204);
    const after = await call('li.wei', 'GET', '/session', null, {}, 'n-1');
    expect([after.status, after.body['errors'][0].code]).toEqual([401, 'AUTH-INVALID']);
    expect((await call('li.wei', 'GET', '/actions/mine', null, {}, 'n-1')).status).toBe(401);
    expect((await call('li.wei', 'GET', '/session', null, {}, 'n-2')).status).toBe(200);
  });

  it('carries a nonce in the demo token', () => {
    const t = encodeDemoToken({ userId: 'DS-U-TEC', activeRole: null, nonce: 'abc' });
    expect(decodeDemoToken(`Bearer ${t}`)).toEqual({ userId: 'DS-U-TEC', activeRole: null, nonce: 'abc' });
  });

  it('answers the session in the service shape, with grants and the business date', () => {
    const s = serviceSession('DS-U-TEC');
    expect(s.user.login).toBe('li.wei');
    expect(s.roles).toEqual(['TEC']);
    expect(s.grants).toEqual([{ role: 'TEC', scope: { kind: 'productLine', code: 'EMACH_WEALTH', name: 'eMACH.ai Wealth', businessUnit: 'WEALTH' } }]);
    expect(s.businessDate).toBe('2027-01-11');
  });

  it('reads the business date and the grant scope from the session, not from constants', () => {
    const s = fromServiceSession({
      user: { login: 'casey.morgan', name: 'Casey Morgan' }, roles: ['ADM'], businessDate: '2026-12-08',
      grants: [{ role: 'ADM', scope: { kind: 'global', name: 'Everything' } }],
    });
    expect(s.businessDate).toBe('2026-12-08');
    expect(s.capabilities).toContain('scope.global');
    expect(s.user.officeName).toBe('Everything');
  });

  it('grants bid roles at the product line, legal and commercial at the business unit, platform roles globally', () => {
    expect(demoSession('DS-U-BID').capabilities).toContain('scope.productLine');
    expect(demoSession('DS-U-LEG').capabilities).toContain('scope.businessUnit');
    expect(demoSession('DS-U-COM').capabilities).toContain('scope.businessUnit');
    for (const k of ['adm', 'sec', 'sop', 'ops', 'enb', 'mkt']) expect(demoSession(demoPersonByKey(k)!.userId).capabilities).toContain('scope.global');
  });

  it('acts as the reviewer first for the product reviewer, though FNL sorts first', () => {
    expect(demoSession('DS-U-PRV').activeRole).toBe('Product reviewer');
  });

  it('names the security officer Riya Shah, as the service does', () => {
    expect(demoPersonByKey('sec')).toMatchObject({ name: 'Riya Shah', username: 'riya.shah' });
  });
});
