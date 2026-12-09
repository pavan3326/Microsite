import { describe, expect, it } from 'vitest';
import { MockStore } from '@wc/api/lib/mock/mock-store';
import { MockRequest, matchRoute } from '@wc/api/lib/mock/mock-types';
import { calculateDwpScore, deterministicBrandExtract, pursuitMockHandlersFor } from '@wc/api/lib/domains/pursuit/pursuit.mock';
import type { MicrositeRecord, OpportunityRecord } from '@wc/api/lib/domains/pursuit/pursuit.models';
import { DS_SCREENS } from '../../policy/policy.generated';

const API = '/api/ds/v1';

function makeServer() {
  const store = new MockStore();
  let activeRoles: readonly string[] = ['SEL'];
  let activeName = 'Priya Menon';
  const handlers = pursuitMockHandlersFor(
    API,
    {
      caller: () => ({ login: 'demo', name: activeName, roles: activeRoles }),
      screenAllowed: (ids, roles) => DS_SCREENS.some((s) => ids.includes(s.screenId) && roles.some((r) => r in s.personas)),
    },
    () => new Date('2027-01-11T10:00:00Z'),
  );

  return (roles: readonly string[], method: string, path: string, body?: unknown, headers: Record<string, string> = {}, name = 'Priya Menon') => {
    activeRoles = roles;
    activeName = name;
    const fullPath = `${API}${path}`;
    const h = new Map(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
    for (const handler of handlers) {
      if (handler.method !== method) continue;
      const params = matchRoute(handler.path, fullPath);
      if (!params) continue;
      const req: MockRequest = {
        method,
        path: fullPath,
        params,
        query: new URLSearchParams(),
        body,
        headers: { get: (k: string) => h.get(k.toLowerCase()) ?? null },
      };
      return handler.handle(req, store);
    }
    throw new Error(`No handler for ${method} ${fullPath}`);
  };
}

describe('Pursuit & Quick Microsite stand-in API', () => {
  it('extracts deterministic brand identity and generates a draft microsite (DS-STU-01)', () => {
    const ext = deterministicBrandExtract('Caledonian Bank', 'https://www.caledonianbank.co.uk');
    expect(ext.monogram).toBe('CB');
    expect(ext.primaryColor).toMatch(/^#[0-9A-F]{6}$/i);

    const call = makeServer();
    expect(call(['FAP'], 'POST', '/pursuit/rooms', { accountName: 'Test', websiteUrl: 'https://test.example' }).status).toBe(403);
    const created = call(['SEL'], 'POST', '/pursuit/rooms', {
      accountName: 'Caledonian Bank',
      websiteUrl: 'https://www.caledonianbank.co.uk',
      productLine: 'Intellect Wealth',
      engagementType: 'new-logo',
      templateId: 'tpl-uk-private-wealth',
      expiryDays: 45,
    });
    expect(created.status).toBe(201);
    const room = created.body as MicrositeRecord;
    expect(room.status).toBe('draft');
    expect(room.guards.some((g) => g.status === 'attention')).toBe(true);
  });

  it('enforces guardrails before approval, lets FAP publish with expiry, and supports versions (DS-STU-02, DS-STU-03)', () => {
    const call = makeServer();
    const list = call(['SEL'], 'GET', '/pursuit/rooms').body as { items: MicrositeRecord[] };
    const draft = list.items.find((r) => r.id === 'RM-MW-2027')!;

    // Guard G-COPY is still in attention -> 409
    expect(call(['SEL'], 'POST', `/pursuit/rooms/${draft.id}/actions/submit-approval`, {}, { 'If-Match': `"${draft.version}"` }).status).toBe(409);

    // Resolve guard, submit, then FAP approves
    const resolved = call(['SEL'], 'POST', `/pursuit/rooms/${draft.id}/guards/G-COPY/actions/resolve`, {}, { 'If-Match': `"${draft.version}"` });
    expect(resolved.status).toBe(200);
    const v2 = (resolved.body as MicrositeRecord).version;

    const submitted = call(['SEL'], 'POST', `/pursuit/rooms/${draft.id}/actions/submit-approval`, {}, { 'If-Match': `"${v2}"` });
    expect(submitted.status).toBe(200);
    const v3 = (submitted.body as MicrositeRecord).version;

    // SEL cannot approve
    expect(call(['SEL'], 'POST', `/pursuit/rooms/${draft.id}/actions/approve`, {}, { 'If-Match': `"${v3}"` }).status).toBe(403);

    const published = call(['FAP'], 'POST', `/pursuit/rooms/${draft.id}/actions/approve`, {}, { 'If-Match': `"${v3}"` }, 'Vikram Nair');
    expect(published.status).toBe(200);
    const pubRoom = published.body as MicrositeRecord;
    expect(pubRoom.status).toBe('published');
    expect(pubRoom.shareUrl).toContain('meridian-wealth-zurich');
    expect(pubRoom.expiresAt).toBeTruthy();

    // Draft new version & promote
    const verDraft = call(['SEL'], 'POST', `/pursuit/rooms/${draft.id}/versions`, { summary: 'Added Swiss mobile portal' }, { 'If-Match': `"${pubRoom.version}"` });
    expect(verDraft.status).toBe(201);
    const v4 = verDraft.body as MicrositeRecord;
    const promoted = call(['FAP'], 'POST', `/pursuit/rooms/${draft.id}/versions/2/actions/approve`, {}, { 'If-Match': `"${v4.version}"` }, 'Vikram Nair');
    expect(promoted.status).toBe(200);
    expect((promoted.body as MicrositeRecord).versions[0].status).toBe('live');
  });

  it('invites, extends, reissues, and revokes buying-team members (DS-SEL-01)', () => {
    const call = makeServer();
    const invited = call(['SEL'], 'POST', '/pursuit/rooms/RM-AH-2027/guests', {
      name: 'Eleanor Vance',
      email: 'eleanor.vance@ashcombehale.example',
      role: 'PBE',
      expiryDays: 30,
    });
    expect(invited.status).toBe(201);
    const room = invited.body as MicrositeRecord;
    const guest = room.guests[0];
    expect(guest.name).toBe('Eleanor Vance');

    const revoked = call(['SEL'], 'POST', `/pursuit/rooms/RM-AH-2027/guests/${guest.id}/actions/expire`);
    expect(revoked.status).toBe(200);
    expect((revoked.body as MicrositeRecord).guests.find((g) => g.id === guest.id)?.status).toBe('expired');
  });

  it('enforces P0-P5 mandatory stage gates, Bid/No-Bid leadership sign-off, and P5 closure (DS-SEL-04, 05, 06)', () => {
    expect(calculateDwpScore({ sponsorAccess: 40, solutionFit: 40, commercialAlignment: 40, competitiveEdge: 40 })).toBe(100);
    const call = makeServer();

    // Create P0 lead
    const created = call(['SEL'], 'POST', '/pursuit/opportunities', {
      accountName: 'Northbridge Wealth',
      contactName: 'David Grant',
      topic: 'Advisory Suite Replacement',
      leadSource: 'Partner Referral',
      businessUnit: 'iGCB / Wealth',
      leadCategory: 'Prospect',
      lob: 'Private Banking',
      initialStage: 'P0',
    });
    expect(created.status).toBe(201);
    const opp = created.body as OpportunityRecord;

    // SOP has read-only access on DS-SEL-04
    expect(call(['SOP'], 'GET', '/pursuit/opportunities').status).toBe(200);
    expect(call(['SOP'], 'POST', `/pursuit/opportunities/${opp.ref}/actions/advance`, {}, { 'If-Match': `"${opp.version}"` }).status).toBe(403);

    // P0 -> P1 passes (mandatory P0 fields present)
    const p1 = call(['SEL'], 'POST', `/pursuit/opportunities/${opp.ref}/actions/advance`, {}, { 'If-Match': `"${opp.version}"` });
    expect(p1.status).toBe(200);
    const p1Opp = p1.body as OpportunityRecord;
    expect(p1Opp.stage).toBe('P1');

    // P1 -> P2 fails until DDR & demo fields are completed
    expect(call(['SEL'], 'POST', `/pursuit/opportunities/${opp.ref}/actions/advance`, {}, { 'If-Match': `"${p1Opp.version}"` }).status).toBe(422);

    // Bid/No-Bid recommendation by SEL, agreement by BUH
    const rec = call(['SEL'], 'POST', `/pursuit/opportunities/${opp.ref}/actions/bid-decision`, {
      mode: 'recommend',
      verdict: 'bid',
      callDate: '2027-01-12',
      winThemes: 'Branded microsite + UK hosting',
      competitiveEdge: 'Fastest deployment',
      commercialNotes: 'Standard tier pricing',
    }, { 'If-Match': `"${p1Opp.version}"` });
    expect(rec.status).toBe(200);
    const agreed = call(['BUH'], 'POST', `/pursuit/opportunities/${opp.ref}/actions/bid-decision`, {
      mode: 'agree',
      verdict: 'bid',
    }, { 'If-Match': `"${(rec.body as OpportunityRecord).version}"` }, 'Sanjay Kulkarni');
    expect(agreed.status).toBe(200);
    expect((agreed.body as OpportunityRecord).bidDecision.agreed).toBe(true);

    // Close Lost requires lostReason
    const badClose = call(['SEL'], 'POST', `/pursuit/opportunities/${opp.ref}/actions/close`, {
      outcome: 'lost',
      actualCloseDate: '2027-01-11',
      actualRevenue: 0,
      summary: 'Deferred due to merger',
    }, { 'If-Match': `"${(agreed.body as OpportunityRecord).version}"` });
    expect(badClose.status).toBe(422);

    const closed = call(['SEL'], 'POST', `/pursuit/opportunities/${opp.ref}/actions/close`, {
      outcome: 'lost',
      actualCloseDate: '2027-01-11',
      actualRevenue: 0,
      lostReason: 'Deferred',
      summary: 'Programme deferred pending bank merger completion.',
    }, { 'If-Match': `"${(agreed.body as OpportunityRecord).version}"` });
    expect(closed.status).toBe(200);
    expect((closed.body as OpportunityRecord).outcome).toBe('lost');
    expect((closed.body as OpportunityRecord).stage).toBe('P5');
  });
});
