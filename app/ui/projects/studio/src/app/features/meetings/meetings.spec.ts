import { HttpHeaders, HttpRequest } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { WC_ENVIRONMENT, WcAuthProvider } from '@wc/core';
import { dispatch } from '@wc/api/lib/mock/mock-engine';
import { MockStore } from '@wc/api/lib/mock/mock-store';
import type { MeetingAction } from '@wc/api/lib/domains/meeting/meeting.models';
import { provideAppAuth } from '../../core/auth/auth';
import { DemoAuthProvider } from '../../core/auth/demo-auth.provider';
import { demoPersonByUsername } from '../../core/auth/demo-directory';
import { encodeDemoToken } from '../../core/auth/demo-token';
import { APP_MOCK_HANDLERS, APP_MOCK_RUNTIME } from '../../core/mock/mock-runtime';
import { fromServiceSession, isServiceSession } from '../../core/session/service-session';
import { orderActions } from './actions.page';
import { closeNoteReason } from './close-action.dialog';
import { byMeetingDay } from './decision-log.page';
import { actionTone } from './meeting-tones';
import { readMinutes, plainMinutes } from '@wc/api/lib/domains/meeting/minutes';

/**
 * Slice 1a (8 Dec 2026): the live-service adapter and sign-in, the four-eyes rule in the bid stand-in, and the
 * meeting stand-in's rules the screens rely on (visibility, confirm blocked until complete, close needs a note).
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
    const res = await dispatch(APP_MOCK_HANDLERS, req, `${API}${path}`, new URLSearchParams(), ctx as never);
    return { status: res.status, body: res.body as Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any
  };
}

describe('live service session adapter', () => {
  it('turns the service session into the house session', () => {
    const body = {
      user: { login: 'asha.rao', name: 'Asha Rao', jobTitle: 'Functional lead' }, roles: ['FNL'], screens: [],
      grants: [{ role: 'FNL', scope: { kind: 'productLine', code: 'EMACH_WEALTH', name: 'eMACH.ai Wealth', businessUnit: 'WEALTH' } }],
    };
    expect(isServiceSession(body)).toBe(true);
    const s = fromServiceSession(body);
    expect(s.user.id).toBe('DS-U-FNL');
    expect(s.user.initials).toBe('AR');
    expect(s.capabilities).toContain('persona.FNL');
    expect(s.capabilities).toContain('scope.productLine');
    expect(s.capabilities).toContain('area.home');
    expect(s.roles.length).toBe(1);
  });

  it('acts in the named role when a person holds two', () => {
    const s = fromServiceSession({ user: { login: 'daniel.mensah', name: 'Daniel Mensah' }, roles: ['PRV', 'FNL'] });
    const second = fromServiceSession({ user: { login: 'daniel.mensah', name: 'Daniel Mensah' }, roles: ['PRV', 'FNL'] }, s.roles[1]);
    expect(second.activeRole).toBe(s.roles[1]);
    expect(second.capabilities).toContain('persona.FNL');
    expect(second.capabilities).not.toContain('persona.PRV');
  });

  it('leaves the house session alone', () => {
    expect(isServiceSession({ user: { id: 'DS-U-FNL', login: 'asha.rao' } })).toBe(false);
  });
});

describe('live sign-in by login', () => {
  afterEach(() => vi.unstubAllGlobals());

  function provider() {
    sessionStorage.clear();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [provideAppAuth({ useMockApi: true }), { provide: WC_ENVIRONMENT, useValue: { useMockApi: true, liveService: true, apiBaseUrl: '' } }],
    });
    return TestBed.inject(WcAuthProvider) as DemoAuthProvider;
  }

  it('sends the login only and keeps the service token', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ token: 'tok-123' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const auth = provider();
    expect((await auth.signIn({ username: 'sam.okafor' })).ok).toBe(true);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${API}/session/actions/demo-sign-in`);
    expect(JSON.parse(String(init.body))).toEqual({ login: 'sam.okafor' });
    expect(auth.accessToken()).toBe('tok-123');
  });

  it('says the service is unavailable when it cannot be reached, and refused when it refuses', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline'); }));
    expect(await provider().signIn({ username: 'sam.okafor' })).toEqual({ ok: false, reason: 'unavailable' });
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 401 })));
    expect(await provider().signIn({ username: 'sam.okafor' })).toEqual({ ok: false, reason: 'invalid-credentials' });
  });
});

describe('bid stand-in: four eyes (D1)', () => {
  it('refuses an owner signing their own line and routes it to the final approver', async () => {
    const call = standIn();
    const path = '/bids/BID-2027-001/lines/C.24';
    const line = (login: string) => call(login, 'GET', path);
    const mine = await line('daniel.mensah');
    const edited = await call('daniel.mensah', 'PUT', path, { answer: 'On the roadmap for R27.1.', promise: { release: 'R27.1' } }, { 'If-Match': `"${mine.body['version']}"` });
    expect(edited.status).toBe(200);
    const sent = await call('daniel.mensah', 'POST', `${path}/actions/send-for-signoff`, null, { 'If-Match': `"${edited.body['version']}"` });
    expect(sent.status).toBe(200);
    const after = await line('daniel.mensah');
    const own = await call('daniel.mensah', 'POST', `${path}/actions/approve`, null, { 'If-Match': `"${after.body['version']}"` });
    expect(own.status).toBe(403);
    expect(own.body['errors'][0].code).toBe('LINE-FOUR-EYES');
    const jordan = await line('jordan.lee');
    const signed = await call('jordan.lee', 'POST', `${path}/actions/approve`, null, { 'If-Match': `"${jordan.body['version']}"` });
    expect(signed.status).toBe(200);
  });
});

describe('meeting stand-in', () => {
  it('hides a commercial-in-confidence meeting from people who may not see it', async () => {
    const call = standIn();
    const titles = async (login: string) => ((await call(login, 'GET', '/bids/BID-2027-001/meetings')).body['items'] as { title: string }[]).map((m) => m.title);
    expect(await titles('asha.rao')).not.toContain('Pricing review');
    expect(await titles('sam.okafor')).toContain('Pricing review');
    expect(await titles('elena.duarte')).toContain('Pricing review');
    expect((await call('asha.rao', 'GET', '/meetings/2')).status).toBe(404);
  });

  it('blocks confirm until the summary, owners and dates are in', async () => {
    const call = standIn();
    const made = await call('sam.okafor', 'POST', '/bids/BID-2027-001/meetings', { title: 'Solution review', meetingType: 'SOLUTION_REVIEW', meetingAt: '2027-01-08T10:00:00Z' });
    const id = made.body['id'];
    const draft = await call('sam.okafor', 'POST', `/meetings/${id}/minutes`, { text: 'Summary: We went through reporting.\nAction: Someone to send the API list.' });
    expect(draft.body['canConfirm']).toBe(false);
    const refused = await call('sam.okafor', 'POST', `/meetings/${id}/minutes/actions/confirm`, null, { 'If-Match': `"${draft.body['version']}"` });
    expect(refused.status).toBe(422);
    expect(refused.body['errors'][0].code).toBe('MINUTES-INCOMPLETE');
    const actions = (draft.body['actions'] as { id: string; text: string }[]).map((a) => ({ id: a.id, text: a.text, ownerId: 2, dueDate: '2027-01-20' }));
    const filled = await call('sam.okafor', 'PUT', `/meetings/${id}/draft`, { summary: 'We went through reporting.', actions }, { 'If-Match': `"${draft.body['version']}"` });
    expect(filled.body['canConfirm']).toBe(true);
    const ok = await call('sam.okafor', 'POST', `/meetings/${id}/minutes/actions/confirm`, null, { 'If-Match': `"${filled.body['version']}"` });
    expect(ok.status).toBe(200);
    expect(ok.body['status']).toBe('confirmed');
  });

  it('needs a note to close an action', async () => {
    const call = standIn();
    const mine = (await call('li.wei', 'GET', '/actions/mine')).body['items'] as MeetingAction[];
    const open = mine.find((a) => !a.closed)!;
    const bare = await call('li.wei', 'POST', `/actions/${open.id}/actions/close`, { note: '  ' }, { 'If-Match': `"${open.version}"` });
    expect(bare.status).toBe(422);
    const done = await call('li.wei', 'POST', `/actions/${open.id}/actions/close`, { note: 'Sent on 12 Jan.' }, { 'If-Match': `"${open.version}"` });
    expect(done.body['status']).toBe('DONE');
    expect(closeNoteReason('   ', 'Write a note')).toBe('Write a note');
    expect(closeNoteReason('Sent', 'Write a note')).toBe('');
  });
});

describe('meeting screens: pure helpers', () => {
  it('orders actions open first, overdue first, then by due date', () => {
    const a = (id: number, dueDate: string, closed = false) => ({ id, dueDate, closed, bidRef: 'B', version: 1, overdue: false, access: {} }) as MeetingAction;
    const out = orderActions([a(1, '2027-02-01'), a(2, '2027-01-02', true), a(3, '2027-01-05'), a(4, '2027-01-20')], '2027-01-11');
    expect(out.map((x) => x.id)).toEqual([3, 4, 1, 2]);
  });

  it('groups decisions by meeting day', () => {
    const d = (id: number, at: string) => ({ id, text: 't', sourceMeeting: { id: 1, title: 'm', meetingAt: at } });
    expect(byMeetingDay([d(1, '2027-01-08T10:00:00Z'), d(2, '2027-01-08T15:00:00Z'), d(3, '2026-11-20T10:00:00Z')]).map((g) => g.items.length)).toEqual([2, 1]);
  });

  it('numbers typed lines the way the service does', () => {
    const lines = plainMinutes('Summary: done\n\nAction: Li to send the list');
    expect(lines[0].number).toBe(1);
    expect(lines.at(-1)?.text).toContain('Li to send');
  });

  it('reads a date without a year as the next one on or after the meeting date, as the service does', () => {
    const team = [{ userId: 2, login: 'li.wei', name: 'Li Wei' }];
    const lines = plainMinutes('Summary: we met.\nAction: Li Wei to check the adapter release by 15 Dec');
    expect(readMinutes(lines, team, '2026-12-09').actions[0].dueDate).toBe('2026-12-15');
    expect(readMinutes(lines, team, '2026-12-20').actions[0].dueDate).toBe('2027-12-15');
  });

  it('keeps red for overdue only: status tones', () => {
    expect(actionTone('IN_PROGRESS')).toBe('info');
    expect(actionTone('OPEN')).toBe('info');
    expect(actionTone('DONE')).toBe('success');
    expect(actionTone('DROPPED')).toBe('neutral');
  });
});
