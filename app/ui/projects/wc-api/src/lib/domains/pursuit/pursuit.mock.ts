/**
 * Stand-in server for Deal Studio Quick Room Intake, Review, Versions, Buying-Team Access & P0-P5 Lifecycle
 * (`contracts/pursuit.yaml`, 15 operations).
 */
import type { MockStore } from '../../mock/mock-store';
import { MockContext, MockHandler, MockRequest, MockResponse } from '../../mock/mock-types';
import type {
  BidDecisionUpdate, BrandExtraction, ClientRoleCode, CloseOpportunityRequest, InviteGuestRequest,
  LostReason, MicrositeRecord, NewMicrositeRequest, NewOpportunityRequest, OpportunityRecord, SalesStage,
} from './pursuit.models';
import { CLIENT_ROLE_TITLES, INITIAL_MICROSITES, INITIAL_OPPORTUNITIES, PURSUIT_TEMPLATES } from './pursuit.seed';

export interface PursuitCaller {
  readonly login: string;
  readonly name: string;
  readonly roles: readonly string[];
}

export interface PursuitMockAccess {
  readonly caller: (req: MockRequest) => PursuitCaller | null;
  readonly screenAllowed: (screenIds: readonly string[], roles: readonly string[]) => boolean;
}

interface PursuitDb {
  readonly rooms: readonly MicrositeRecord[];
  readonly opportunities: readonly OpportunityRecord[];
  readonly seq: number;
}

const DB = 'pursuit.state';
const STAGES: readonly SalesStage[] = ['P0', 'P1', 'P2', 'P3', 'P4', 'P5'];
const LOST_REASONS: readonly LostReason[] = ['Deferred', 'Customer No-Go', 'Deal Lost', 'Intellect No-Go', 'Qualified Out'];
const VALID_ROLES: readonly ClientRoleCode[] = ['PBE', 'PIT', 'PSP', 'PPR'];
const HEX = /^#[0-9a-fA-F]{6}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const PALETTE_SWATCHES: readonly { readonly primary: string; readonly accent: string }[] = [
  { primary: '#1D4A33', accent: '#BF9659' },
  { primary: '#1B365D', accent: '#B87333' },
  { primary: '#243B4A', accent: '#2E7D6F' },
  { primary: '#5A1E2D', accent: '#C49A6C' },
  { primary: '#183A37', accent: '#D48C2E' },
];

class Refusal extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly detail: string,
    readonly field?: string,
  ) {
    super(detail);
  }
}

function problem(req: MockRequest, r: Refusal): MockResponse {
  return new MockResponse(
    r.status,
    {
      type: `urn:dealstudio:problem:${r.code.toLowerCase()}`,
      title: r.status === 403 ? 'Forbidden' : r.status === 404 ? 'Not Found' : r.status === 409 ? 'Conflict' : r.status === 412 ? 'Precondition Failed' : 'Validation Failed',
      status: r.status,
      detail: r.detail,
      instance: req.path,
      errors: [{ code: r.code, ...(r.field ? { field: r.field } : {}) }],
    },
    { 'Content-Type': 'application/problem+json' },
  );
}

function checkVersion(req: MockRequest, current: number): void {
  const raw = req.headers.get('If-Match')?.trim();
  const parsed = raw ? Number(raw.replace(/^W\//, '').replaceAll('"', '')) : NaN;
  if (!Number.isInteger(parsed) || parsed !== current) {
    throw new Refusal(412, 'VERSION-STALE', 'This record changed while you were editing. Refresh and try again.');
  }
}

export function deterministicBrandExtract(accountName: string, websiteUrl: string): BrandExtraction {
  const cleanName = accountName.trim() || 'Private Bank';
  let domain = websiteUrl.trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '').toLowerCase();
  if (!domain) domain = `${cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '')}.example`;
  let hash = 0;
  for (let i = 0; i < domain.length; i++) hash = (hash * 31 + domain.charCodeAt(i)) >>> 0;
  const swatch = PALETTE_SWATCHES[hash % PALETTE_SWATCHES.length];
  const words = cleanName.split(/\s+/).filter(Boolean);
  const monogram = words.length >= 2 ? `${words[0][0]}${words[1][0]}`.toUpperCase() : cleanName.slice(0, 2).toUpperCase();
  const regionHint = domain.endsWith('.ch') ? 'Switzerland Zurich' : domain.endsWith('.eu') || domain.endsWith('.de') ? 'EU Frankfurt' : 'UK London';
  return {
    accountName: cleanName,
    domain,
    primaryColor: swatch.primary,
    accentColor: swatch.accent,
    monogram,
    tagline: `${cleanName} client evaluation portal`,
    regionHint,
  };
}

export function calculateDwpScore(f: NonNullable<OpportunityRecord['dwpFactors']>): number {
  return Math.round(((f.sponsorAccess + f.solutionFit + f.commercialAlignment + f.competitiveEdge) / 160) * 100);
}

export function missingStageFields(opp: OpportunityRecord): string[] {
  switch (opp.stage) {
    case 'P0':
      return [
        !opp.accountName.trim() ? 'accountName' : '',
        !opp.contactName.trim() ? 'contactName' : '',
        !opp.topic.trim() ? 'topic' : '',
        !opp.leadSource.trim() ? 'leadSource' : '',
      ].filter(Boolean);
    case 'P1':
      return [
        !opp.productPillar?.trim() ? 'productPillar' : '',
        !opp.demoDate?.trim() ? 'demoDate' : '',
        !opp.painPoints?.trim() ? 'painPoints' : '',
        !opp.ddrSubmitted ? 'ddrSubmitted' : '',
      ].filter(Boolean);
    case 'P2':
      return [
        !opp.dealType ? 'dealType' : '',
        !opp.estCloseDate?.trim() ? 'estCloseDate' : '',
        !(opp.estRevenue && opp.estRevenue > 0) ? 'estRevenue' : '',
        !opp.competitor?.trim() ? 'competitor' : '',
      ].filter(Boolean);
    case 'P3':
      return [
        !(opp.fitmentPct && opp.fitmentPct > 0) ? 'fitmentPct' : '',
        !(opp.dwpScore && opp.dwpScore > 0) ? 'dwpScore' : '',
        opp.bidDecision.verdict !== 'bid' ? 'bidDecision' : '',
      ].filter(Boolean);
    case 'P4':
      return [
        !opp.sowStatus?.trim() ? 'sowStatus' : '',
        !opp.legalStatus?.trim() ? 'legalStatus' : '',
      ].filter(Boolean);
    default:
      return [];
  }
}

export function pursuitMockHandlersFor(apiBasePath: string, access: PursuitMockAccess, now: () => Date): MockHandler[] {
  const BASE = `${apiBasePath}/pursuit`;

  const db = (store: MockStore): PursuitDb =>
    store.getDoc<PursuitDb>(DB, () => ({ rooms: INITIAL_MICROSITES, opportunities: INITIAL_OPPORTUNITIES, seq: 100 }));

  const caller = (req: MockRequest, screens: readonly string[]): PursuitCaller => {
    const me = access.caller(req);
    if (!me) throw new Refusal(401, 'AUTH-INVALID', 'Sign in first.');
    if (!access.screenAllowed(screens, me.roles)) throw new Refusal(403, 'ACCESS-SCREEN', 'Your role does not have access to this workspace.');
    return me;
  };

  const roomView = (r: MicrositeRecord, me: PursuitCaller): MicrositeRecord => ({
    ...r,
    access: {
      edit: me.roles.includes('SEL'),
      approve: me.roles.includes('FAP'),
      manageGuests: me.roles.includes('SEL'),
    },
  });

  const oppView = (o: OpportunityRecord, me: PursuitCaller): OpportunityRecord => ({
    ...o,
    access: {
      edit: o.outcome === 'open' && me.roles.includes('SEL'),
      reviewBid: o.outcome === 'open' && (me.roles.includes('SEL') || me.roles.includes('BUH')),
      close: o.outcome === 'open' && me.roles.includes('SEL'),
    },
  });

  const wrap = (fn: (req: MockRequest, store: MockStore) => unknown) => (req: MockRequest, ctx: MockContext): MockResponse => {
    try {
      const res = fn(req, ctx.store);
      return res instanceof MockResponse ? res : new MockResponse(200, res);
    } catch (e) {
      if (e instanceof Refusal) return problem(req, e);
      throw e;
    }
  };

  const addDaysIso = (days: number) => new Date(now().getTime() + days * 86400_000).toISOString();

  return [
    {
      method: 'POST',
      path: `${BASE}/brand-extract`,
      operationId: 'extractBrand',
      handle: wrap((req) => {
        caller(req, ['DS-STU-01']);
        const body = (req.body ?? {}) as { accountName?: string; websiteUrl?: string };
        if (!body.accountName?.trim()) throw new Refusal(422, 'VAL-REQUIRED', 'Enter the prospect or customer name.', 'accountName');
        if (!body.websiteUrl?.trim()) throw new Refusal(422, 'VAL-REQUIRED', 'Enter the website URL.', 'websiteUrl');
        return deterministicBrandExtract(body.accountName, body.websiteUrl);
      }),
    },
    {
      method: 'GET',
      path: `${BASE}/rooms`,
      operationId: 'listMicrosites',
      handle: wrap((req, store) => {
        const me = caller(req, ['DS-STU-01', 'DS-STU-02', 'DS-STU-03', 'DS-SEL-01']);
        return { items: db(store).rooms.map((r) => roomView(r, me)) };
      }),
    },
    {
      method: 'POST',
      path: `${BASE}/rooms`,
      operationId: 'createMicrosite',
      handle: wrap((req, store) => {
        const me = caller(req, ['DS-STU-01']);
        if (!me.roles.includes('SEL')) throw new Refusal(403, 'ACCESS-SCREEN', 'Only sales leads can generate microsites.');
        const b = (req.body ?? {}) as Partial<NewMicrositeRequest>;
        if (!b.accountName?.trim()) throw new Refusal(422, 'VAL-REQUIRED', 'Enter the account name.', 'accountName');
        if (!b.websiteUrl?.trim()) throw new Refusal(422, 'VAL-REQUIRED', 'Enter the website URL.', 'websiteUrl');
        const tpl = PURSUIT_TEMPLATES.find((t) => t.id === b.templateId) ?? PURSUIT_TEMPLATES[0];
        const extracted = deterministicBrandExtract(b.accountName, b.websiteUrl);
        const primaryColor = b.primaryColor && HEX.test(b.primaryColor) ? b.primaryColor : extracted.primaryColor;
        const accentColor = b.accentColor && HEX.test(b.accentColor) ? b.accentColor : extracted.accentColor;
        const expiryDays = Math.min(180, Math.max(7, Math.round(Number(b.expiryDays) || 30)));
        const d = db(store);
        const id = `RM-NEW-${d.seq + 1}`;
        const created: MicrositeRecord = {
          id,
          version: 1,
          accountName: b.accountName.trim(),
          websiteUrl: b.websiteUrl.trim(),
          productLine: b.productLine?.trim() || tpl.productLine,
          engagementType: b.engagementType ?? 'new-logo',
          templateId: tpl.id,
          templateName: tpl.name,
          status: 'draft',
          primaryColor,
          accentColor,
          monogram: extracted.monogram,
          expiryDays,
          rfpFileName: b.rfpFileName?.trim() || undefined,
          notes: b.notes?.trim() || `Tailored ${tpl.name} microsite prepared from ${extracted.domain}.`,
          ownerName: me.name,
          updatedAt: now().toISOString(),
          guards: [
            { id: 'G-BRAND', label: 'Brand colours & AA contrast', detail: `${primaryColor} and ${accentColor} extracted from ${extracted.domain}.`, status: 'pass' },
            { id: 'G-COPY', label: 'Client-facing wording check', detail: 'Verify welcome note and template copy before publishing.', status: 'attention' },
            { id: 'G-NDA', label: 'Confidentiality gate configured', detail: 'Security pack locked behind mutual NDA.', status: 'pass' },
            { id: 'G-EXPIRY', label: 'Link expiry set', detail: `Private access expires automatically after ${expiryDays} days.`, status: 'pass' },
          ],
          versions: [
            {
              versionNumber: 1,
              status: 'draft',
              summary: `Generated from ${tpl.name} template.`,
              createdBy: me.name,
              createdAt: now().toISOString(),
            },
          ],
          guests: [],
          access: { edit: true, approve: false, manageGuests: true },
        };
        store.setDoc(DB, { ...d, seq: d.seq + 1, rooms: [created, ...d.rooms] });
        return new MockResponse(201, roomView(created, me), { ETag: `"${created.version}"` });
      }),
    },
    {
      method: 'POST',
      path: `${BASE}/rooms/:roomId/guards/:guardId/actions/resolve`,
      operationId: 'resolveGuard',
      handle: wrap((req, store) => {
        const me = caller(req, ['DS-STU-02']);
        if (!me.roles.includes('SEL')) throw new Refusal(403, 'ROOM-READ-ONLY', 'Only the sales lead can resolve guard checks.');
        const d = db(store);
        const room = d.rooms.find((r) => r.id === req.params['roomId']);
        if (!room) throw new Refusal(404, 'NOT-FOUND', 'Microsite not found.');
        checkVersion(req, room.version);
        const updated: MicrositeRecord = {
          ...room,
          version: room.version + 1,
          updatedAt: now().toISOString(),
          guards: room.guards.map((g) => (g.id === req.params['guardId'] ? { ...g, status: 'pass', detail: `${g.detail} Verified by ${me.name}.` } : g)),
        };
        store.setDoc(DB, { ...d, rooms: d.rooms.map((r) => (r.id === room.id ? updated : r)) });
        return new MockResponse(200, roomView(updated, me), { ETag: `"${updated.version}"` });
      }),
    },
    {
      method: 'POST',
      path: `${BASE}/rooms/:roomId/actions/submit-approval`,
      operationId: 'submitMicrositeForApproval',
      handle: wrap((req, store) => {
        const me = caller(req, ['DS-STU-02']);
        if (!me.roles.includes('SEL')) throw new Refusal(403, 'ROOM-READ-ONLY', 'Only the sales lead can submit for approval.');
        const d = db(store);
        const room = d.rooms.find((r) => r.id === req.params['roomId']);
        if (!room) throw new Refusal(404, 'NOT-FOUND', 'Microsite not found.');
        checkVersion(req, room.version);
        if (room.status !== 'draft' && room.status !== 'returned') {
          throw new Refusal(409, 'ROOM-STATE', 'Only a draft or returned microsite can be submitted for approval.');
        }
        if (room.guards.some((g) => g.status !== 'pass')) {
          throw new Refusal(409, 'GUARD-OPEN', 'Resolve every guard item before submitting for approval.');
        }
        const updated: MicrositeRecord = {
          ...room,
          version: room.version + 1,
          status: 'in_review',
          reviewNote: undefined,
          updatedAt: now().toISOString(),
        };
        store.setDoc(DB, { ...d, rooms: d.rooms.map((r) => (r.id === room.id ? updated : r)) });
        return new MockResponse(200, roomView(updated, me), { ETag: `"${updated.version}"` });
      }),
    },
    {
      method: 'POST',
      path: `${BASE}/rooms/:roomId/actions/approve`,
      operationId: 'approveMicrosite',
      handle: wrap((req, store) => {
        const me = caller(req, ['DS-STU-02']);
        if (!me.roles.includes('FAP')) throw new Refusal(403, 'ROOM-READ-ONLY', 'Only a Final Approver can publish a microsite.');
        const d = db(store);
        const room = d.rooms.find((r) => r.id === req.params['roomId']);
        if (!room) throw new Refusal(404, 'NOT-FOUND', 'Microsite not found.');
        checkVersion(req, room.version);
        if (room.status !== 'in_review') {
          throw new Refusal(409, 'ROOM-STATE', 'Submit this microsite for approval before publishing.');
        }
        if (room.guards.some((g) => g.status !== 'pass')) {
          throw new Refusal(409, 'GUARD-OPEN', 'All guard checks must pass before publishing.');
        }
        const slug = room.accountName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
        const updated: MicrositeRecord = {
          ...room,
          version: room.version + 1,
          status: 'published',
          approvedBy: me.name,
          approvedAt: now().toISOString(),
          expiresAt: addDaysIso(room.expiryDays),
          shareUrl: room.shareUrl ?? `https://rooms.emach.example/${slug}`,
          reviewNote: undefined,
          updatedAt: now().toISOString(),
          versions: room.versions.map((v, i) => (i === 0 ? { ...v, status: 'live', approvedBy: me.name, approvedAt: now().toISOString() } : { ...v, status: 'superseded' })),
        };
        store.setDoc(DB, { ...d, rooms: d.rooms.map((r) => (r.id === room.id ? updated : r)) });
        return new MockResponse(200, roomView(updated, me), { ETag: `"${updated.version}"` });
      }),
    },
    {
      method: 'POST',
      path: `${BASE}/rooms/:roomId/actions/return`,
      operationId: 'returnMicrosite',
      handle: wrap((req, store) => {
        const me = caller(req, ['DS-STU-02']);
        if (!me.roles.includes('FAP')) throw new Refusal(403, 'ROOM-READ-ONLY', 'Only a Final Approver can return a microsite.');
        const d = db(store);
        const room = d.rooms.find((r) => r.id === req.params['roomId']);
        if (!room) throw new Refusal(404, 'NOT-FOUND', 'Microsite not found.');
        checkVersion(req, room.version);
        const note = ((req.body as { note?: string } | null)?.note ?? '').trim();
        if (room.status !== 'in_review') throw new Refusal(409, 'ROOM-STATE', 'Only a microsite awaiting approval can be returned.');
        if (note.length < 4) throw new Refusal(422, 'VAL-REQUIRED', 'Add a short note explaining what needs to change.', 'note');
        const updated: MicrositeRecord = {
          ...room,
          version: room.version + 1,
          status: 'returned',
          reviewNote: note,
          updatedAt: now().toISOString(),
        };
        store.setDoc(DB, { ...d, rooms: d.rooms.map((r) => (r.id === room.id ? updated : r)) });
        return new MockResponse(200, roomView(updated, me), { ETag: `"${updated.version}"` });
      }),
    },
    {
      method: 'POST',
      path: `${BASE}/rooms/:roomId/versions`,
      operationId: 'createRoomVersion',
      handle: wrap((req, store) => {
        const me = caller(req, ['DS-STU-03']);
        if (!me.roles.includes('SEL')) throw new Refusal(403, 'ROOM-READ-ONLY', 'Only the sales lead can draft a new room version.');
        const d = db(store);
        const room = d.rooms.find((r) => r.id === req.params['roomId']);
        if (!room) throw new Refusal(404, 'NOT-FOUND', 'Microsite not found.');
        checkVersion(req, room.version);
        const summary = ((req.body as { summary?: string } | null)?.summary ?? '').trim();
        if (room.status !== 'published') throw new Refusal(409, 'ROOM-STATE', 'Publish the initial microsite before creating an update.');
        if (room.versions.some((v) => v.status === 'draft')) throw new Refusal(409, 'VERSION-OPEN', 'Finish the current update before creating another.');
        if (summary.length < 4) throw new Refusal(422, 'VAL-REQUIRED', 'Describe what changed in this version.', 'summary');
        const nextNum = Math.max(0, ...room.versions.map((v) => v.versionNumber)) + 1;
        const updated: MicrositeRecord = {
          ...room,
          version: room.version + 1,
          updatedAt: now().toISOString(),
          versions: [
            { versionNumber: nextNum, status: 'draft', summary, createdBy: me.name, createdAt: now().toISOString() },
            ...room.versions,
          ],
        };
        store.setDoc(DB, { ...d, rooms: d.rooms.map((r) => (r.id === room.id ? updated : r)) });
        return new MockResponse(201, roomView(updated, me), { ETag: `"${updated.version}"` });
      }),
    },
    {
      method: 'POST',
      path: `${BASE}/rooms/:roomId/versions/:versionNumber/actions/approve`,
      operationId: 'approveRoomVersion',
      handle: wrap((req, store) => {
        const me = caller(req, ['DS-STU-03']);
        if (!me.roles.includes('FAP')) throw new Refusal(403, 'ROOM-READ-ONLY', 'Only a Final Approver can promote a room version.');
        const d = db(store);
        const room = d.rooms.find((r) => r.id === req.params['roomId']);
        if (!room) throw new Refusal(404, 'NOT-FOUND', 'Microsite not found.');
        checkVersion(req, room.version);
        const target = Number(req.params['versionNumber']);
        if (!room.versions.some((v) => v.versionNumber === target)) throw new Refusal(404, 'NOT-FOUND', 'Version not found.');
        if (room.status !== 'published' || !room.versions.some((v) => v.versionNumber === target && v.status === 'draft')) {
          throw new Refusal(409, 'VERSION-STATE', 'Only a pending update to a published microsite can be promoted.');
        }
        if (room.guards.some((g) => g.status !== 'pass')) throw new Refusal(409, 'GUARD-OPEN', 'Resolve the guard checks before promoting this update.');
        const updated: MicrositeRecord = {
          ...room,
          version: room.version + 1,
          status: 'published',
          updatedAt: now().toISOString(),
          versions: room.versions.map((v) =>
            v.versionNumber === target
              ? { ...v, status: 'live', approvedBy: me.name, approvedAt: now().toISOString() }
              : v.status === 'live'
                ? { ...v, status: 'superseded' }
                : v,
          ),
        };
        store.setDoc(DB, { ...d, rooms: d.rooms.map((r) => (r.id === room.id ? updated : r)) });
        return new MockResponse(200, roomView(updated, me), { ETag: `"${updated.version}"` });
      }),
    },
    {
      method: 'POST',
      path: `${BASE}/rooms/:roomId/guests`,
      operationId: 'inviteGuest',
      handle: wrap((req, store) => {
        const me = caller(req, ['DS-SEL-01']);
        if (!me.roles.includes('SEL')) throw new Refusal(403, 'ROOM-READ-ONLY', 'Only the sales lead can invite buying-team members.');
        const d = db(store);
        const room = d.rooms.find((r) => r.id === req.params['roomId']);
        if (!room) throw new Refusal(404, 'NOT-FOUND', 'Microsite not found.');
        const b = (req.body ?? {}) as Partial<InviteGuestRequest>;
        if (!b.name?.trim()) throw new Refusal(422, 'VAL-REQUIRED', 'Enter the guest name.', 'name');
        if (!b.email?.trim() || !EMAIL.test(b.email.trim())) throw new Refusal(422, 'VAL-RANGE', 'Enter a valid email address.', 'email');
        if (!b.role || !VALID_ROLES.includes(b.role)) throw new Refusal(422, 'VAL-RANGE', 'Choose a client buying-team role.', 'role');
        const days = Math.min(90, Math.max(7, Math.round(Number(b.expiryDays) || 30)));
        const gid = `G-${d.seq + 1}`;
        const base = room.shareUrl ?? `https://rooms.emach.example/${room.id.toLowerCase()}`;
        const guest = {
          id: gid,
          name: b.name.trim(),
          email: b.email.trim(),
          role: b.role,
          roleTitle: CLIENT_ROLE_TITLES[b.role],
          status: 'active' as const,
          inviteUrl: `${base}?invite=${gid.toLowerCase()}`,
          expiresAt: addDaysIso(days),
        };
        const updated: MicrositeRecord = { ...room, version: room.version + 1, guests: [guest, ...room.guests] };
        store.setDoc(DB, { ...d, seq: d.seq + 1, rooms: d.rooms.map((r) => (r.id === room.id ? updated : r)) });
        return new MockResponse(201, roomView(updated, me));
      }),
    },
    {
      method: 'POST',
      path: `${BASE}/rooms/:roomId/guests/:guestId/actions/:action`,
      operationId: 'updateGuestAccess',
      handle: wrap((req, store) => {
        const me = caller(req, ['DS-SEL-01']);
        if (!me.roles.includes('SEL')) throw new Refusal(403, 'ROOM-READ-ONLY', 'Only the sales lead can manage guest links.');
        const d = db(store);
        const room = d.rooms.find((r) => r.id === req.params['roomId']);
        if (!room) throw new Refusal(404, 'NOT-FOUND', 'Microsite not found.');
        const guest = room.guests.find((g) => g.id === req.params['guestId']);
        if (!guest) throw new Refusal(404, 'NOT-FOUND', 'Guest not found.');
        const action = req.params['action'];
        if (action !== 'expire' && action !== 'extend' && action !== 'reissue') {
          throw new Refusal(422, 'VAL-RANGE', 'Choose extend, reissue or revoke.', 'action');
        }
        const updatedGuests = room.guests.map((g) => {
          if (g.id !== guest.id) return g;
          if (action === 'expire') return { ...g, status: 'expired' as const, expiresAt: now().toISOString() };
          if (action === 'extend') return { ...g, status: 'active' as const, expiresAt: addDaysIso(30) };
          return { ...g, status: 'active' as const, expiresAt: addDaysIso(30), inviteUrl: `${g.inviteUrl.split('?')[0]}?invite=${g.id.toLowerCase()}-${d.seq + 1}` };
        });
        const updated: MicrositeRecord = { ...room, version: room.version + 1, guests: updatedGuests };
        store.setDoc(DB, { ...d, seq: d.seq + 1, rooms: d.rooms.map((r) => (r.id === room.id ? updated : r)) });
        return new MockResponse(200, roomView(updated, me));
      }),
    },
    {
      method: 'GET',
      path: `${BASE}/opportunities`,
      operationId: 'listOpportunities',
      handle: wrap((req, store) => {
        const me = caller(req, ['DS-SEL-04', 'DS-SEL-05', 'DS-SEL-06']);
        return { items: db(store).opportunities.map((o) => oppView(o, me)) };
      }),
    },
    {
      method: 'POST',
      path: `${BASE}/opportunities`,
      operationId: 'createOpportunity',
      handle: wrap((req, store) => {
        const me = caller(req, ['DS-SEL-04']);
        if (!me.roles.includes('SEL')) throw new Refusal(403, 'ROOM-READ-ONLY', 'Only sales leads can capture leads and opportunities.');
        const b = (req.body ?? {}) as Partial<NewOpportunityRequest>;
        if (!b.accountName?.trim()) throw new Refusal(422, 'VAL-REQUIRED', 'Enter the account name.', 'accountName');
        if (!b.contactName?.trim()) throw new Refusal(422, 'VAL-REQUIRED', 'Enter the primary contact name.', 'contactName');
        if (!b.topic?.trim()) throw new Refusal(422, 'VAL-REQUIRED', 'Enter the opportunity topic.', 'topic');
        const d = db(store);
        const ref = `OPP-2027-0${d.seq + 1}`;
        const created: OpportunityRecord = {
          ref,
          version: 1,
          accountName: b.accountName.trim(),
          contactName: b.contactName.trim(),
          topic: b.topic.trim(),
          leadSource: b.leadSource?.trim() || 'Direct Outreach',
          businessUnit: b.businessUnit?.trim() || 'iGCB / Wealth',
          leadCategory: b.leadCategory ?? 'Prospect',
          lob: b.lob?.trim() || 'Private Banking',
          stage: b.initialStage === 'P3' ? 'P3' : 'P0',
          outcome: 'open',
          ownerName: me.name,
          updatedAt: now().toISOString(),
          dealType: b.dealType,
          estRevenue: b.estRevenue,
          estCloseDate: b.estCloseDate,
          currency: 'GBP',
          bidDecision: { verdict: 'pending', winThemes: '', competitiveEdge: '', commercialNotes: '', agreed: false },
          access: { edit: true, reviewBid: true, close: true },
        };
        store.setDoc(DB, { ...d, seq: d.seq + 1, opportunities: [created, ...d.opportunities] });
        return new MockResponse(201, oppView(created, me), { ETag: `"${created.version}"` });
      }),
    },
    {
      method: 'PUT',
      path: `${BASE}/opportunities/:oppRef`,
      operationId: 'updateOpportunity',
      handle: wrap((req, store) => {
        const me = caller(req, ['DS-SEL-04']);
        if (!me.roles.includes('SEL')) throw new Refusal(403, 'ROOM-READ-ONLY', 'Only sales leads can edit opportunity fields.');
        const d = db(store);
        const opp = d.opportunities.find((o) => o.ref === req.params['oppRef']);
        if (!opp) throw new Refusal(404, 'NOT-FOUND', 'Opportunity not found.');
        checkVersion(req, opp.version);
        const patch = (req.body ?? {}) as Partial<OpportunityRecord>;
        if (opp.outcome !== 'open') throw new Refusal(409, 'OPP-CLOSED', 'Closed opportunities cannot be edited.');
        const editable = new Set([
          'productPillar', 'demoType', 'demoDate', 'painPoints', 'ddrSubmitted', 'dealType', 'estRevenue',
          'estCloseDate', 'competitor', 'fitmentPct', 'dwpFactors', 'sowStatus', 'legalStatus',
        ]);
        for (const field of Object.keys(patch)) {
          if (!editable.has(field)) throw new Refusal(403, 'FIELD-READ-ONLY', 'Use the dedicated action to change this field.', field);
        }
        if (patch.fitmentPct !== undefined && (!Number.isFinite(patch.fitmentPct) || patch.fitmentPct < 0 || patch.fitmentPct > 100)) {
          throw new Refusal(422, 'VAL-RANGE', 'Fitment must be between 0 and 100.', 'fitmentPct');
        }
        if (patch.estRevenue !== undefined && (!Number.isFinite(patch.estRevenue) || patch.estRevenue < 0)) {
          throw new Refusal(422, 'VAL-RANGE', 'Enter a non-negative revenue.', 'estRevenue');
        }
        if (patch.dwpFactors && !['sponsorAccess', 'solutionFit', 'commercialAlignment', 'competitiveEdge'].every(
          (key) => [10, 20, 30, 40].includes(patch.dwpFactors![key as keyof NonNullable<OpportunityRecord['dwpFactors']>]),
        )) throw new Refusal(422, 'VAL-RANGE', 'Choose 10, 20, 30 or 40 for every probability factor.', 'dwpFactors');
        const nextFactors = patch.dwpFactors ?? opp.dwpFactors;
        const dwpScore = nextFactors ? calculateDwpScore(nextFactors) : opp.dwpScore;
        const updated: OpportunityRecord = {
          ...opp,
          ...patch,
          ref: opp.ref,
          stage: opp.stage,
          outcome: opp.outcome,
          version: opp.version + 1,
          dwpFactors: nextFactors,
          dwpScore,
          updatedAt: now().toISOString(),
        };
        store.setDoc(DB, { ...d, opportunities: d.opportunities.map((o) => (o.ref === opp.ref ? updated : o)) });
        return new MockResponse(200, oppView(updated, me), { ETag: `"${updated.version}"` });
      }),
    },
    {
      method: 'POST',
      path: `${BASE}/opportunities/:oppRef/actions/advance`,
      operationId: 'advanceStage',
      handle: wrap((req, store) => {
        const me = caller(req, ['DS-SEL-04']);
        if (!me.roles.includes('SEL')) throw new Refusal(403, 'ROOM-READ-ONLY', 'Only sales leads can advance stages.');
        const d = db(store);
        const opp = d.opportunities.find((o) => o.ref === req.params['oppRef']);
        if (!opp) throw new Refusal(404, 'NOT-FOUND', 'Opportunity not found.');
        checkVersion(req, opp.version);
        if (opp.outcome !== 'open') throw new Refusal(409, 'OPP-CLOSED', 'Closed opportunities cannot advance.');
        const idx = STAGES.indexOf(opp.stage);
        if (idx >= STAGES.length - 1) throw new Refusal(409, 'STAGE-FINAL', 'Opportunity is already at P5 closure.');
        const missing = missingStageFields(opp);
        if (missing.length) {
          throw new Refusal(422, 'STAGE-GATES-MISSING', `Complete mandatory ${opp.stage} fields before advancing: ${missing.join(', ')}.`, missing[0]);
        }
        const updated: OpportunityRecord = {
          ...opp,
          stage: STAGES[idx + 1],
          version: opp.version + 1,
          updatedAt: now().toISOString(),
        };
        store.setDoc(DB, { ...d, opportunities: d.opportunities.map((o) => (o.ref === opp.ref ? updated : o)) });
        return new MockResponse(200, oppView(updated, me), { ETag: `"${updated.version}"` });
      }),
    },
    {
      method: 'POST',
      path: `${BASE}/opportunities/:oppRef/actions/bid-decision`,
      operationId: 'recordBidDecision',
      handle: wrap((req, store) => {
        const me = caller(req, ['DS-SEL-05']);
        const d = db(store);
        const opp = d.opportunities.find((o) => o.ref === req.params['oppRef']);
        if (!opp) throw new Refusal(404, 'NOT-FOUND', 'Opportunity not found.');
        checkVersion(req, opp.version);
        const b = (req.body ?? {}) as Partial<BidDecisionUpdate>;
        if (opp.outcome !== 'open') throw new Refusal(409, 'OPP-CLOSED', 'Closed opportunities cannot change their bid decision.');
        if (b.mode === 'agree') {
          if (!me.roles.includes('BUH')) throw new Refusal(403, 'ROOM-READ-ONLY', 'Only a BU or Regional Head can confirm the bid decision.');
          if (opp.bidDecision.verdict === 'pending' || !opp.bidDecision.recommendedBy) {
            throw new Refusal(409, 'BID-NOT-RECOMMENDED', 'Record the strategy call recommendation before confirming it.');
          }
          if (b.verdict && b.verdict !== opp.bidDecision.verdict) {
            throw new Refusal(409, 'BID-DECISION-CHANGED', 'Review and confirm the recorded recommendation.');
          }
          const updated: OpportunityRecord = {
            ...opp,
            version: opp.version + 1,
            updatedAt: now().toISOString(),
            bidDecision: {
              ...opp.bidDecision,
              verdict: b.verdict ?? opp.bidDecision.verdict,
              agreed: true,
              agreedBy: me.name,
              agreedAt: now().toISOString(),
            },
          };
          store.setDoc(DB, { ...d, opportunities: d.opportunities.map((o) => (o.ref === opp.ref ? updated : o)) });
          return new MockResponse(200, oppView(updated, me), { ETag: `"${updated.version}"` });
        }
        if (!me.roles.includes('SEL')) throw new Refusal(403, 'ROOM-READ-ONLY', 'Only the sales lead can prepare and record the strategy call.');
        if (!b.verdict || (b.verdict !== 'bid' && b.verdict !== 'no_bid')) throw new Refusal(422, 'VAL-RANGE', 'Choose Bid or No-Bid.', 'verdict');
        if (!b.winThemes?.trim()) throw new Refusal(422, 'VAL-REQUIRED', 'Capture the strategy call win themes.', 'winThemes');
        const updated: OpportunityRecord = {
          ...opp,
          version: opp.version + 1,
          updatedAt: now().toISOString(),
          bidDecision: {
            ...opp.bidDecision,
            verdict: b.verdict,
            callDate: b.callDate || now().toISOString().slice(0, 10),
            rfpDueDate: b.rfpDueDate || opp.bidDecision.rfpDueDate,
            winThemes: b.winThemes.trim(),
            competitiveEdge: b.competitiveEdge?.trim() ?? '',
            commercialNotes: b.commercialNotes?.trim() ?? '',
            recommendedBy: me.name,
            recommendedAt: now().toISOString(),
            agreed: false,
          },
        };
        store.setDoc(DB, { ...d, opportunities: d.opportunities.map((o) => (o.ref === opp.ref ? updated : o)) });
        return new MockResponse(200, oppView(updated, me), { ETag: `"${updated.version}"` });
      }),
    },
    {
      method: 'POST',
      path: `${BASE}/opportunities/:oppRef/actions/close`,
      operationId: 'closeOpportunity',
      handle: wrap((req, store) => {
        const me = caller(req, ['DS-SEL-06']);
        if (!me.roles.includes('SEL')) throw new Refusal(403, 'ROOM-READ-ONLY', 'Only the sales lead can close an opportunity.');
        const d = db(store);
        const opp = d.opportunities.find((o) => o.ref === req.params['oppRef']);
        if (!opp) throw new Refusal(404, 'NOT-FOUND', 'Opportunity not found.');
        if (opp.outcome !== 'open') throw new Refusal(409, 'OPP-CLOSED', 'This opportunity is already closed.');
        checkVersion(req, opp.version);
        const b = (req.body ?? {}) as Partial<CloseOpportunityRequest>;
        if (b.outcome !== 'won' && b.outcome !== 'lost') throw new Refusal(422, 'VAL-RANGE', 'Choose Won or Lost.', 'outcome');
        if (!b.actualCloseDate?.trim()) throw new Refusal(422, 'VAL-REQUIRED', 'Enter the actual close date.', 'actualCloseDate');
        if (!Number.isFinite(b.actualRevenue) || Number(b.actualRevenue) < 0 || (b.outcome === 'won' && Number(b.actualRevenue) <= 0)) {
          throw new Refusal(422, 'VAL-RANGE', 'Enter actual revenue; won opportunities require a positive amount.', 'actualRevenue');
        }
        if (b.outcome === 'lost' && (!b.lostReason || !LOST_REASONS.includes(b.lostReason))) {
          throw new Refusal(422, 'VAL-REQUIRED', 'Select a closure reason when closing as Lost.', 'lostReason');
        }
        if (!b.summary?.trim() || b.summary.trim().length < 6) {
          throw new Refusal(422, 'VAL-REQUIRED', 'Enter a short win/loss analysis summary.', 'summary');
        }
        const updated: OpportunityRecord = {
          ...opp,
          stage: 'P5',
          outcome: b.outcome,
          version: opp.version + 1,
          updatedAt: now().toISOString(),
          closure: {
            outcome: b.outcome,
            actualCloseDate: b.actualCloseDate.trim(),
            actualRevenue: Number(b.actualRevenue) || 0,
            lostReason: b.outcome === 'lost' ? b.lostReason : undefined,
            competitor: b.competitor?.trim() || opp.competitor,
            summary: b.summary.trim(),
            closedBy: me.name,
            closedAt: now().toISOString(),
          },
        };
        store.setDoc(DB, { ...d, opportunities: d.opportunities.map((o) => (o.ref === opp.ref ? updated : o)) });
        return new MockResponse(200, oppView(updated, me), { ETag: `"${updated.version}"` });
      }),
    },
  ];
}
