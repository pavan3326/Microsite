import { HttpHeaders } from '@angular/common/http';
import { BID_DEMO } from '@wc/api/lib/domains/bid/bid.seed';
import type { LineRecord } from '@wc/api/lib/domains/bid/bid.records';
import { RoomCaller, roomMockHandlersFor } from '@wc/api/lib/domains/room/room.mock';
import type {
  BrandProfile, CapabilityMap, DocumentRoom, FeatureBoard, InfrastructurePlan, JourneyList, Plan,
  RequirementList, Room, RoomProposal, RoomSandbox,
} from '@wc/api/lib/domains/room/room.models';
import { publishRequirements } from '@wc/api/lib/domains/room/room.publish';
import {
  ROOM_BRAND_PALETTES, ROOM_CAPABILITY_DOMAINS, ROOM_DOCUMENTS_DEFAULT, ROOM_FEATURES, ROOM_HOME, ROOM_ID,
  ROOM_JOURNEYS, ROOM_NDA_DEFAULT, ROOM_PLAN, ROOM_PROPOSAL_DEFAULT, ROOM_QUESTIONS, ROOM_REQUIREMENTS,
  ROOM_SANDBOX_ROLES, ROOM_SANDBOX_STAGES,
} from '@wc/api/lib/domains/room/room.seed';
import { MockStore } from '@wc/api/lib/mock/mock-store';
import { HttpMethod, MockResponse } from '@wc/api/lib/mock/mock-types';
import TEXT from '../../../../public/i18n/_root/room.json';
import { DR_SCREENS } from '../../policy/policy.generated';
import { withNeeds, withoutDependents } from './features.page';
import { fitSteps } from './room-context';

const API = '/api/ds/v1';
const NAMES: Record<string, string> = { PBE: 'Harriet Cole', PSP: 'Jonathan Reeve', PIT: 'Priyanka Shah', PPR: 'Martin Doyle' };

/** The stand-in, driven directly: one guest per call, the screen policy from the generated scope pack. */
function server() {
  sessionStorage.clear();
  const store = new MockStore();
  let me: RoomCaller | null = null;
  const handlers = roomMockHandlersFor(
    API,
    { caller: () => me, screenMode: (s, p) => DR_SCREENS.find((x) => x.screenId === s)?.personas[p]?.mode ?? null },
    () => new Date('2027-01-11T09:00:00Z'),
  );
  const call = (persona: string | null, method: HttpMethod, path: string, body: unknown = null, headers: Record<string, string> = {}, query = '') => {
    me = persona ? { name: NAMES[persona], persona, roleTitle: persona, roomId: ROOM_ID } : null;
    const full = `${API}${path}`;
    for (const h of handlers) {
      if (h.method !== method) continue;
      const names: string[] = [];
      const re = new RegExp(`^${h.path.replace(/:(\w+)/g, (_, n) => (names.push(n), '([^/]+)'))}$`);
      const m = full.match(re);
      if (!m) continue;
      const params = Object.fromEntries(names.map((n, i) => [n, m[i + 1]]));
      const res = h.handle({ method, path: full, params, query: new URLSearchParams(query), body, headers: new HttpHeaders(headers) }, { store, session: () => { throw new Error(); }, now: () => new Date() });
      return res instanceof MockResponse ? res : new MockResponse(200, res);
    }
    throw new Error(`no handler for ${method} ${path}`);
  };
  return call;
}

const codeOf = (r: MockResponse) => (r.body as { errors?: { code: string }[] }).errors?.[0]?.code;
const APPROVED = BID_DEMO.lines.filter((l) => l.status === 'APPROVED' || l.status === 'LOCKED').map((l) => l.ref).sort();

describe('room publish: only signed-off answers reach a room', () => {
  it('publishes exactly the approved bid lines, with the text that was signed', () => {
    expect(APPROVED.length).toBeGreaterThan(0);
    expect(ROOM_REQUIREMENTS.map((r) => r.ref).sort()).toEqual(APPROVED);
    for (const r of ROOM_REQUIREMENTS) {
      const line = BID_DEMO.lines.find((l) => l.ref === r.ref)!;
      expect(r.answer).toBe(line.approvedText ?? line.answer);
    }
  });

  it('never publishes a draft, edit, sign-off, returned or changed line, even when it once carried approved text', () => {
    const unapproved = BID_DEMO.lines.filter((l) => !['APPROVED', 'LOCKED'].includes(l.status));
    expect(unapproved.some((l) => l.status === 'CHANGED' && l.approvedText)).toBe(true);
    const refs = new Set(ROOM_REQUIREMENTS.map((r) => r.ref));
    for (const l of unapproved) expect(refs.has(l.ref), `${l.ref} ${l.status}`).toBe(false);
  });

  it('holds back an approved line that still carries another client name', () => {
    const base = BID_DEMO.lines.find((l) => l.status === 'APPROVED')!;
    const named: LineRecord = { ...base, ref: 'Z.01', nameFound: 'Another Bank' };
    const out = publishRequirements({ lines: [base, named], scale: BID_DEMO.scale, sections: BID_DEMO.bid.sections, technicalSections: ['E', 'F'] });
    expect(out.map((r) => r.ref)).toEqual([base.ref]);
  });

  it('sends the bank code, label and score, and nothing internal', () => {
    const allowed = new Set(['ref', 'section', 'area', 'priority', 'requirement', 'answer', 'code', 'label', 'score', 'planned']);
    for (const r of ROOM_REQUIREMENTS) {
      for (const k of Object.keys(r)) expect(allowed.has(k), k).toBe(true);
      expect(BID_DEMO.scale.codes.some((c) => c.code === r.code && c.label === r.label && c.score === r.score)).toBe(true);
    }
  });

  it('gives a dated answer its month, never the release code', () => {
    const dated = { ...BID_DEMO.lines.find((l) => l.fit === 'ROADMAP')!, status: 'APPROVED' as const, approvedText: 'Planned.' };
    const [r] = publishRequirements({ lines: [dated], scale: BID_DEMO.scale, sections: BID_DEMO.bid.sections, technicalSections: [] });
    expect(r.planned?.month).toMatch(/^[A-Z][a-z]{2} \d{4}$/);
    expect(JSON.stringify(r)).not.toMatch(/\bR\d\d\.\d\b/);
  });
});

describe('room stand-in: who sees and does what', () => {
  it('lets every buying-team role open the room home, and refuses another room as not found', () => {
    const call = server();
    for (const p of ['PBE', 'PSP', 'PIT', 'PPR']) expect((call(p, 'GET', `/rooms/${ROOM_ID}`).body as Room).bank).toBe(ROOM_HOME.bank);
    expect(call('PBE', 'GET', '/rooms/ROOM-9999').status).toBe(404);
  });

  it('shows the evaluator and sponsor every shared line, IT the technical lines only, procurement none', () => {
    const call = server();
    const list = (p: string) => call(p, 'GET', `/rooms/${ROOM_ID}/requirements`).body as RequirementList;
    expect(list('PBE').items.length).toBe(ROOM_REQUIREMENTS.length);
    expect(list('PSP').items.length).toBe(ROOM_REQUIREMENTS.length);
    const it = list('PIT');
    expect(it.items.length).toBeGreaterThan(0);
    expect(it.items.every((r) => r.area === 'technical')).toBe(true);
    expect(it.summary.total).toBe(it.items.length);
    expect(it.areas).toEqual(['technical']);
    const ppr = call('PPR', 'GET', `/rooms/${ROOM_ID}/requirements`);
    expect([ppr.status, codeOf(ppr)]).toEqual([403, 'ACCESS-SCREEN']);
  });

  it('filters by area, code and search, while the summary keeps counting every readable line', () => {
    const call = server();
    const a = call('PBE', 'GET', `/rooms/${ROOM_ID}/requirements`, null, {}, 'code=A').body as RequirementList;
    expect(a.items.every((r) => r.code === 'A')).toBe(true);
    expect(a.summary.total).toBe(ROOM_REQUIREMENTS.length);
    const tech = call('PBE', 'GET', `/rooms/${ROOM_ID}/requirements`, null, {}, 'area=technical').body as RequirementList;
    expect(tech.items.every((r) => r.area === 'technical')).toBe(true);
    const q = call('PBE', 'GET', `/rooms/${ROOM_ID}/requirements`, null, {}, 'q=guardian').body as RequirementList;
    expect(q.items.map((r) => r.ref)).toEqual(['A.19']);
    expect(call('PBE', 'GET', `/rooms/${ROOM_ID}/requirements`, null, {}, 'code=Q').status).toBe(422);
  });

  it('never names an unshared requirement from a journey or a feature', () => {
    const call = server();
    const shared = new Set(ROOM_REQUIREMENTS.map((r) => r.ref));
    const j = call('PBE', 'GET', `/rooms/${ROOM_ID}/journeys`).body as JourneyList;
    expect(ROOM_JOURNEYS.some((x) => x.requirements?.some((r) => !shared.has(r)))).toBe(true); // the seed does name some
    for (const x of j.items) for (const r of x.requirements ?? []) expect(shared.has(r), r).toBe(true);
    const b = call('PBE', 'GET', `/rooms/${ROOM_ID}/features`).body as FeatureBoard;
    for (const f of b.items) for (const r of f.covers) expect(shared.has(r), r).toBe(true);
    expect(call('PIT', 'GET', `/rooms/${ROOM_ID}/journeys`).status).toBe(403);
  });

  it('lets the evaluator pick features (needs included), the sponsor only read', () => {
    const call = server();
    const before = call('PBE', 'GET', `/rooms/${ROOM_ID}/features`).body as FeatureBoard;
    expect(before.access.selection).toBe('edit');
    expect((call('PSP', 'GET', `/rooms/${ROOM_ID}/features`).body as FeatureBoard).access.selection).toBe('read');
    const v = before.selection.version;
    const ro = call('PSP', 'PUT', `/rooms/${ROOM_ID}/features/selection`, { featureIds: [] }, { 'If-Match': `"${v}"` });
    expect([ro.status, codeOf(ro)]).toEqual([403, 'ROOM-READ-ONLY']);
    const missing = call('PBE', 'PUT', `/rooms/${ROOM_ID}/features/selection`, { featureIds: ['O-ESG'] }, { 'If-Match': `"${v}"` });
    expect([missing.status, codeOf(missing)]).toEqual([422, 'ROOM-REQUIRES']);
    const okRes = call('PBE', 'PUT', `/rooms/${ROOM_ID}/features/selection`, { featureIds: [...before.selection.featureIds, 'O-REBAL', 'O-TRUST'] }, { 'If-Match': `"${v}"` });
    const after = okRes.body as FeatureBoard;
    expect(okRes.status).toBe(200);
    expect(after.selection.version).toBe(v + 1);
    expect(after.scope.weeks).toBe(before.scope.weeks + 7);
    expect(after.selection.updatedBy).toBe('Harriet Cole');
    const stale = call('PBE', 'PUT', `/rooms/${ROOM_ID}/features/selection`, { featureIds: [] }, { 'If-Match': `"${v}"` });
    expect([stale.status, codeOf(stale)]).toEqual([412, 'VERSION-STALE']);
  });

  it('lets the sponsor tick the bank side of the plan; the evaluator reads; our steps stay ours', () => {
    const call = server();
    const plan = call('PSP', 'GET', `/rooms/${ROOM_ID}/plan`).body as Plan;
    const bank = plan.steps.find((s) => s.side === 'bank' && !s.done)!;
    const ours = plan.steps.find((s) => s.side === 'intellect' && !s.done)!;
    expect(bank.canTick).toBe(true);
    expect(ours.canTick).toBe(false);
    expect((call('PBE', 'GET', `/rooms/${ROOM_ID}/plan`).body as Plan).steps.every((s) => !s.canTick)).toBe(true);
    const pbe = call('PBE', 'POST', `/rooms/${ROOM_ID}/plan/steps/${bank.id}/actions/complete`, null, { 'If-Match': `"${plan.version}"` });
    expect([pbe.status, codeOf(pbe)]).toEqual([403, 'ROOM-READ-ONLY']);
    const own = call('PSP', 'POST', `/rooms/${ROOM_ID}/plan/steps/${ours.id}/actions/complete`, null, { 'If-Match': `"${plan.version}"` });
    expect([own.status, codeOf(own)]).toEqual([403, 'ROOM-STEP-OWNER']);
    const done = call('PSP', 'POST', `/rooms/${ROOM_ID}/plan/steps/${bank.id}/actions/complete`, null, { 'If-Match': `"${plan.version}"` });
    const next = done.body as Plan;
    expect(next.steps.find((s) => s.id === bank.id)).toMatchObject({ done: true, doneBy: 'Jonathan Reeve' });
    expect(next.version).toBe(plan.version + 1);
    const again = call('PSP', 'POST', `/rooms/${ROOM_ID}/plan/steps/${bank.id}/actions/complete`, null, { 'If-Match': `"${next.version}"` });
    expect([again.status, codeOf(again)]).toEqual([409, 'ROOM-STEP-STATE']);
    const stale = call('PSP', 'POST', `/rooms/${ROOM_ID}/plan/steps/${bank.id}/actions/reopen`, null, { 'If-Match': `"${plan.version}"` });
    expect(stale.status).toBe(412);
    expect(call('PIT', 'GET', `/rooms/${ROOM_ID}/plan`).status).toBe(403);
    expect(call('PPR', 'GET', `/rooms/${ROOM_ID}/plan`).status).toBe(403);
  });

  it('moves the room home next step when the sponsor ticks it', () => {
    const call = server();
    const first = (call('PSP', 'GET', `/rooms/${ROOM_ID}`).body as Room).nextStep!;
    const plan = call('PSP', 'GET', `/rooms/${ROOM_ID}/plan`).body as Plan;
    call('PSP', 'POST', `/rooms/${ROOM_ID}/plan/steps/${first.id}/actions/complete`, null, { 'If-Match': `"${plan.version}"` });
    expect((call('PBE', 'GET', `/rooms/${ROOM_ID}`).body as Room).nextStep!.id).not.toBe(first.id);
  });

  it('lets every role ask a question, and refuses an empty one', () => {
    const call = server();
    for (const p of ['PBE', 'PSP', 'PIT', 'PPR']) {
      const r = call(p, 'POST', `/rooms/${ROOM_ID}/questions`, { text: `A question from ${p}`, topic: 'product' });
      expect(r.status, p).toBe(201);
      expect(r.body).toMatchObject({ status: 'waiting', askedBy: { name: NAMES[p] } });
    }
    expect(call('PBE', 'POST', `/rooms/${ROOM_ID}/questions`, { text: '  ', topic: 'product' }).status).toBe(422);
    expect(call('PBE', 'POST', `/rooms/${ROOM_ID}/questions`, { text: 'Hi', topic: 'gossip' }).status).toBe(422);
    const list = call('PPR', 'GET', `/rooms/${ROOM_ID}/questions`).body as { items: { text: string }[] };
    expect(list.items.length).toBe(ROOM_QUESTIONS.length + 4);
    expect(list.items[0].text).toMatch(/A question from/);
  });

  it('serves the capability map to the business evaluator with shared requirements only', () => {
    const call = server();
    const shared = new Set(ROOM_REQUIREMENTS.map((r) => r.ref));
    const map = call('PBE', 'GET', `/rooms/${ROOM_ID}/capabilities`).body as CapabilityMap;
    expect(map.domains.length).toBe(ROOM_CAPABILITY_DOMAINS.length);
    for (const d of map.domains) for (const c of d.capabilities) for (const r of c.requirements) expect(shared.has(r), r).toBe(true);
    expect(call('PIT', 'GET', `/rooms/${ROOM_ID}/capabilities`).status).toBe(403);
  });

  it('lets the business evaluator update brand colours, upload and remove a logo, and reflects them in the sandbox', () => {
    const call = server();
    const cur = call('PBE', 'GET', `/rooms/${ROOM_ID}/brand`).body as BrandProfile;
    expect(cur.access.brand).toBe('edit');
    const bad = call('PBE', 'PUT', `/rooms/${ROOM_ID}/brand`, { primaryColor: 'green', accentColor: '#BF9659', paletteId: 'custom', logoText: 'Ashcombe' }, { 'If-Match': `"${cur.version}"` });
    expect(bad.status).toBe(422);
    const logo = 'data:image/png;base64,iVBORw0KGgo=';
    const saved = call('PBE', 'PUT', `/rooms/${ROOM_ID}/brand`, { primaryColor: '#1B365D', accentColor: '#B87333', paletteId: 'navy-copper', logoText: 'Ashcombe Private', logoDataUrl: logo }, { 'If-Match': `"${cur.version}"` });
    expect(saved.status).toBe(200);
    expect((saved.body as BrandProfile).logoDataUrl).toBe(logo);
    const cleared = call('PBE', 'PUT', `/rooms/${ROOM_ID}/brand`, { primaryColor: '#1B365D', accentColor: '#B87333', paletteId: 'navy-copper', logoText: 'Ashcombe Private' }, { 'If-Match': `"${(saved.body as BrandProfile).version}"` });
    expect(cleared.status).toBe(200);
    expect((cleared.body as BrandProfile).logoDataUrl).toBeUndefined();
    const sbx = call('PBE', 'GET', `/rooms/${ROOM_ID}/sandbox`).body as RoomSandbox;
    expect(sbx.brandApplied).toMatchObject({ primaryColor: '#1B365D', accentColor: '#B87333', bankName: 'Ashcombe Private' });
    expect(call('PSP', 'GET', `/rooms/${ROOM_ID}/brand`).status).toBe(403);
  });

  it('lets IT update hosting and flows the exact live estimate into the proposal', () => {
    const call = server();
    const before = call('PIT', 'GET', `/rooms/${ROOM_ID}/infrastructure`).body as InfrastructurePlan;
    expect(before.access.infrastructure).toBe('edit');
    expect(before.pickedFeatureIds.length).toBeGreaterThan(0);
    expect((call('PSP', 'GET', `/rooms/${ROOM_ID}/proposal`).body as RoomProposal).current.yearOneTotal).toBe(before.estimate.yearOneTotal);
    expect((call('PSP', 'GET', `/rooms/${ROOM_ID}/infrastructure`).body as InfrastructurePlan).access.infrastructure).toBe('read');
    const ro = call('PSP', 'PUT', `/rooms/${ROOM_ID}/infrastructure`, before.choices, { 'If-Match': `"${before.version}"` });
    expect([ro.status, codeOf(ro)]).toEqual([403, 'ROOM-READ-ONLY']);
    const nextChoices = { ...before.choices, hosting: 'private-vpc', resilience: 'active-active-9999', advisers: 250 };
    const updated = call('PIT', 'PUT', `/rooms/${ROOM_ID}/infrastructure`, nextChoices, { 'If-Match': `"${before.version}"` });
    expect(updated.status).toBe(200);
    const after = updated.body as InfrastructurePlan;
    expect(after.estimate.yearOneTotal).toBeGreaterThan(before.estimate.yearOneTotal);
    const prop = call('PSP', 'GET', `/rooms/${ROOM_ID}/proposal`).body as RoomProposal;
    expect(prop.current.yearOneTotal).toBe(after.estimate.yearOneTotal);
  });

  it('gates security documents behind the confidentiality agreement until IT signs', () => {
    const call = server();
    const locked = call('PIT', 'POST', `/rooms/${ROOM_ID}/documents/DOC-SEC-01/actions/download`);
    expect([locked.status, codeOf(locked)]).toEqual([403, 'ROOM-NDA-REQUIRED']);
    const openDoc = call('PPR', 'POST', `/rooms/${ROOM_ID}/documents/DOC-SUB-01/actions/download`);
    expect(openDoc.status).toBe(200);
    const docs = call('PIT', 'GET', `/rooms/${ROOM_ID}/documents`).body as DocumentRoom;
    expect(docs.nda.canAccept).toBe(true);
    const pprSign = call('PPR', 'POST', `/rooms/${ROOM_ID}/documents/nda/actions/accept`, { signerName: 'Martin Doyle' }, { 'If-Match': `"${docs.nda.version}"` });
    expect([pprSign.status, codeOf(pprSign)]).toEqual([403, 'ROOM-READ-ONLY']);
    const signed = call('PIT', 'POST', `/rooms/${ROOM_ID}/documents/nda/actions/accept`, { signerName: 'Priyanka Shah' }, { 'If-Match': `"${docs.nda.version}"` });
    expect(signed.status).toBe(200);
    const unlocked = call('PIT', 'POST', `/rooms/${ROOM_ID}/documents/DOC-SEC-01/actions/download`);
    expect(unlocked.status).toBe(200);
  });

  it('lets the sponsor request a proposal change and accept, while procurement and IT read only', () => {
    const call = server();
    const p = call('PSP', 'GET', `/rooms/${ROOM_ID}/proposal`).body as RoomProposal;
    expect(p.access.decide).toBe('edit');
    expect((call('PPR', 'GET', `/rooms/${ROOM_ID}/proposal`).body as RoomProposal).access.decide).toBe('read');
    const ro = call('PPR', 'POST', `/rooms/${ROOM_ID}/proposal/actions/accept`, {}, { 'If-Match': `"${p.version}"` });
    expect([ro.status, codeOf(ro)]).toEqual([403, 'ROOM-READ-ONLY']);
    const chg = call('PSP', 'POST', `/rooms/${ROOM_ID}/proposal/actions/request-change`, { note: 'Split phase 1 billing.' }, { 'If-Match': `"${p.version}"` });
    expect(chg.status).toBe(200);
    const v2 = (chg.body as RoomProposal).version;
    const acc = call('PSP', 'POST', `/rooms/${ROOM_ID}/proposal/actions/accept`, { note: 'Agreed for board sign.' }, { 'If-Match': `"${v2}"` });
    expect(acc.status).toBe(200);
    expect((acc.body as RoomProposal).status).toBe('accepted');
    const again = call('PSP', 'POST', `/rooms/${ROOM_ID}/proposal/actions/accept`, {}, { 'If-Match': `"${(acc.body as RoomProposal).version}"` });
    expect([again.status, codeOf(again)]).toEqual([409, 'ROOM-PROPOSAL-STATE']);
  });

  it('lets business and IT evaluators launch guided sandbox sessions and refuses procurement', () => {
    const call = server();
    const res = call('PBE', 'POST', `/rooms/${ROOM_ID}/sandbox/actions/launch`, { roleId: 'role-rm' });
    expect(res.status).toBe(200);
    expect((res.body as RoomSandbox).lastLaunch?.roleId).toBe('role-rm');
    expect(call('PPR', 'GET', `/rooms/${ROOM_ID}/sandbox`).status).toBe(403);
  });
});

describe('feature picks and the fit ramp', () => {
  it('adds what a feature needs and drops what needs a dropped feature', () => {
    expect(withNeeds([], 'O-ESG', ROOM_FEATURES).sort()).toEqual(['O-ESG', 'O-SUIT']);
    expect(withNeeds([], 'O-FRAC', ROOM_FEATURES).sort()).toEqual(['O-APP', 'O-FRAC']); // platform needs are never added
    expect(withoutDependents(['O-SUIT', 'O-ESG', 'O-GOALS', 'O-APP'], 'O-SUIT', ROOM_FEATURES)).toEqual(['O-APP']);
  });

  it('ranks the bank codes darkest first by score, and leaves a zero score neutral', () => {
    const steps = fitSteps(BID_DEMO.scale.codes.map((c) => ({ code: c.code, label: c.label, score: c.score })));
    expect(steps['A']).toBe('var(--dr-fit-1)');
    expect(steps['N']).toBe('var(--dr-fit-none)');
    expect(new Set(Object.values(steps)).size).toBe(BID_DEMO.scale.codes.length);
  });
});

describe('room wording: client-facing rules', () => {
  /** Our own vocabulary and product codes: never on a room page. The third person is checked on our page text. */
  const INTERNAL = /\b(prospect|persona|spatial|graph|grounded|provisioning|presets?|dependencies|upsell|renewal|msock|sock|aidlc|tenant|mock|stand-in|seller|bid|tracker|minutes|approved|sign-off|draft|workbench|roadmap|internal|confidence|competitor|margin|discount)\b|\bR\d\d\.\d\b|EMACH_|DR-ROOM|DS-[A-Z]{3}/i;
  const THIRD = /\b(their|them|they)\b/i;
  const strings = (v: unknown): string[] =>
    typeof v === 'string' ? [v] : Array.isArray(v) ? v.flatMap(strings) : v && typeof v === 'object' ? Object.values(v).flatMap(strings) : [];

  it('keeps our page text free of internal words, and talks to you, not about them', () => {
    for (const t of strings(TEXT)) {
      expect(INTERNAL.test(t), t).toBe(false);
      expect(THIRD.test(t), t).toBe(false);
    }
  });

  it('keeps the room content free of internal words, codes and the third person', () => {
    const content = [
      ROOM_HOME, ROOM_JOURNEYS, ROOM_FEATURES.map((f) => [f.name, f.summary]), ROOM_PLAN.steps.map((s) => s.title),
      ROOM_QUESTIONS, ROOM_CAPABILITY_DOMAINS, ROOM_BRAND_PALETTES, ROOM_NDA_DEFAULT, ROOM_DOCUMENTS_DEFAULT,
      ROOM_PROPOSAL_DEFAULT, ROOM_SANDBOX_STAGES, ROOM_SANDBOX_ROLES,
    ];
    for (const t of strings(content)) {
      expect(INTERNAL.test(t), t).toBe(false);
      expect(THIRD.test(t), t).toBe(false);
    }
  });

  it('shows no other client name in any shared answer', () => {
    const others = BID_DEMO.lines.map((l) => l.nameFound).filter((n): n is string => !!n);
    expect(others.length).toBeGreaterThan(0);
    const room = JSON.stringify(ROOM_REQUIREMENTS);
    for (const n of others) expect(room.includes(n), n).toBe(false);
  });
});
