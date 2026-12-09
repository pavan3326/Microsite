/**
 * Stand-in server for Deal Studio Quick Room Intake, Review, Versions, Buying-Team Access & P0-P5 Lifecycle
 * (`contracts/pursuit.yaml`, 15 operations).
 */
import type { MockStore } from '../../mock/mock-store';
import { MockContext, MockHandler, MockRequest, MockResponse } from '../../mock/mock-types';
import type {
  BidDecisionUpdate, BrandExtraction, CampaignRoomRecord, ClientRoleCode, CloseOpportunityRequest,
  HandoverRecord, InviteGuestRequest, LostReason, MicrositeRecord, NewCampaignRoomRequest,
  NewMicrositeRequest, NewOpportunityRequest, OpportunityRecord, SalesStage,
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
  readonly audit?: readonly { readonly actor: string; readonly action: string; readonly at: string }[];
  readonly idempotency?: Readonly<Record<string, { readonly fingerprint: string; readonly status: number; readonly body: unknown; readonly headers: Readonly<Record<string, string>> }>>;
}

const DB = 'pursuit.state';
const STAGES: readonly SalesStage[] = ['P0', 'P1', 'P2', 'P3', 'P4', 'P5'];
const LOST_REASONS: readonly LostReason[] = ['Deferred', 'Customer No-Go', 'Deal Lost', 'Intellect No-Go', 'Qualified Out'];
const VALID_ROLES: readonly ClientRoleCode[] = ['PBE', 'PIT', 'PSP', 'PPR'];
const HEX = /^#[0-9a-fA-F]{6}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ROOM_FIELDS = [
  'accountName', 'websiteUrl', 'productLine', 'engagementType', 'templateId', 'expiryDays', 'rfpFileName',
  'notes', 'primaryColor', 'accentColor', 'monogram', 'status', 'expiresAt', 'shareUrl', 'ownerName',
  'updatedAt', 'reviewNote', 'approvedBy', 'approvedAt', 'guards', 'versions', 'guests',
] as const;
const ROOM_EDIT_FIELDS = new Set(['accountName', 'websiteUrl', 'productLine', 'engagementType', 'templateId', 'expiryDays', 'rfpFileName', 'notes', 'primaryColor', 'accentColor']);
const ROOM_FAP_EDIT_FIELDS = new Set(['reviewNote']);
const OPP_FIELDS = [
  'accountName', 'contactName', 'topic', 'leadSource', 'businessUnit', 'leadCategory', 'lob', 'stage', 'outcome',
  'ownerName', 'updatedAt', 'productPillar', 'demoType', 'demoDate', 'painPoints', 'ddrSubmitted', 'dealType',
  'estCloseDate', 'estRevenue', 'currency', 'competitor', 'fitmentPct', 'dwpFactors', 'dwpScore', 'sowStatus',
  'legalStatus', 'bidDecision', 'closure', 'roomId',
] as const;
const OPP_EDIT_FIELDS = new Set([
  'productPillar', 'demoType', 'demoDate', 'painPoints', 'ddrSubmitted', 'dealType', 'estRevenue', 'estCloseDate',
  'competitor', 'fitmentPct', 'dwpFactors', 'sowStatus', 'legalStatus',
]);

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
  const title = r.status === 400 ? 'Bad Request' : r.status === 401 ? 'Unauthorized' :
    r.status === 403 ? 'Forbidden' : r.status === 404 ? 'Not Found' :
      r.status === 409 ? 'Conflict' : r.status === 412 ? 'Precondition Failed' : 'Validation Failed';
  return new MockResponse(
    r.status,
    {
      type: `urn:dealstudio:problem:${r.code.toLowerCase()}`,
      title,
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
  if (!raw) return;
  const parsed = raw ? Number(raw.replace(/^W\//, '').replaceAll('"', '')) : NaN;
  if (!Number.isInteger(parsed) || parsed !== current) {
    throw new Refusal(412, 'VERSION-STALE', 'This record changed while you were editing. Refresh and try again.');
  }
}

function checkVersionIfProvided(req: MockRequest, current: number): void {
  if (!req.headers.get('If-Match')) return;
  checkVersion(req, current);
}

function validWebsiteUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (url.protocol === 'https:' || url.protocol === 'http:') && !!url.hostname;
  } catch {
    return false;
  }
}

function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).sort(([left], [right]) => left.localeCompare(right));
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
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
        !opp.bidDecision.agreed ? 'bidDecision.agreed' : '',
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
    if (!access.screenAllowed(screens, me.roles)) throw new Refusal(403, 'ACCESS-SCREEN', 'This screen is not part of your role. Ask an administrator if you need it.');
    return me;
  };

  const roomView = (r: MicrositeRecord, me: PursuitCaller): MicrositeRecord => {
    const canEdit = me.roles.includes('SEL');
    const canEditFields = canEdit && (r.status === 'draft' || r.status === 'returned');
    const fields = Object.fromEntries(ROOM_FIELDS.map((field) => [
      field,
      (canEditFields && ROOM_EDIT_FIELDS.has(field)) || (me.roles.includes('FAP') && r.status === 'in_review' && ROOM_FAP_EDIT_FIELDS.has(field)) ? 'edit' : 'read',
    ])) as Record<string, 'edit' | 'read'>;
    return {
      ...r,
      guests: r.guests.map((guest) => {
        if (guest.status === 'expired') return guest;
        const expires = new Date(guest.expiresAt).getTime();
        if (expires <= now().getTime()) return { ...guest, status: 'expired' as const };
        if (expires <= now().getTime() + 7 * 86400_000) return { ...guest, status: 'expiring_soon' as const };
        return { ...guest, status: 'active' as const };
      }),
      access: {
        edit: canEdit,
        approve: me.roles.includes('FAP'),
        manageGuests: canEdit,
        fields,
      },
    };
  };

  const oppView = (o: OpportunityRecord, me: PursuitCaller): OpportunityRecord => {
    const isBidReader = me.roles.includes('BID') && !me.roles.includes('SEL') && !me.roles.includes('BUH');
    const allowed = isBidReader
      ? new Set(['accountName', 'topic', 'stage', 'outcome', 'ownerName', 'updatedAt', 'bidDecision'])
      : new Set<string>(OPP_FIELDS);
    const fields = Object.fromEntries([...allowed].map((field) => [field, o.outcome === 'open' && me.roles.includes('SEL') && OPP_EDIT_FIELDS.has(field) ? 'edit' : 'read'])) as Record<string, 'edit' | 'read'>;
    const disclosed = Object.fromEntries(Object.entries(o).filter(([field]) => field === 'ref' || field === 'version' || field === 'access' || allowed.has(field))) as unknown as OpportunityRecord;
    const bidDecision = isBidReader
      ? { verdict: o.bidDecision.verdict, rfpDueDate: o.bidDecision.rfpDueDate, agreed: o.bidDecision.agreed }
      : o.bidDecision;
    return {
      ...disclosed,
      bidDecision,
      access: {
        edit: o.outcome === 'open' && me.roles.includes('SEL'),
        reviewBid: o.outcome === 'open' && (me.roles.includes('SEL') || me.roles.includes('BUH')),
        close: o.outcome === 'open' && me.roles.includes('SEL'),
        fields,
      },
    };
  };

  const wrap = (fn: (req: MockRequest, store: MockStore) => unknown) => (req: MockRequest, ctx: MockContext): MockResponse => {
    try {
      const isCreate = req.method === 'POST' && (
        req.path.endsWith('/pursuit/rooms') ||
        req.path.endsWith('/pursuit/opportunities') ||
        /\/pursuit\/rooms\/[^/]+\/guests$/.test(req.path)
      );
      const createCaller = isCreate
        ? caller(req, req.path.endsWith('/pursuit/rooms') ? ['DS-STU-01'] : req.path.endsWith('/pursuit/opportunities') ? ['DS-SEL-04'] : ['DS-SEL-01'])
        : null;
      const before = db(ctx.store);
      const key = req.headers.get('Idempotency-Key')?.trim();
      const fingerprint = canonicalJson(req.body ?? null);
      const actionKey = isCreate ? `${req.path}|${createCaller?.login ?? 'anonymous'}|${key ?? ''}` : '';
      if (isCreate) {
        if (!key) throw new Refusal(400, 'VAL-REQ', 'Retry-safe creation requires an Idempotency-Key.', 'Idempotency-Key');
        if (key.length < 8 || key.length > 64) throw new Refusal(422, 'VAL-IDEMPOTENCY', 'Use an idempotency key between 8 and 64 characters.', 'Idempotency-Key');
        const replay = before.idempotency?.[actionKey];
        if (replay) {
          if (replay.fingerprint !== fingerprint) throw new Refusal(422, 'VAL-IDEMPOTENCY', 'This idempotency key was already used for a different request.', 'Idempotency-Key');
          return new MockResponse(replay.status, replay.body, { ...replay.headers, 'Idempotent-Replayed': 'true' });
        }
      }
      const res = fn(req, ctx.store);
      const response = res instanceof MockResponse ? res : new MockResponse(200, res);
      const after = db(ctx.store);
      if (JSON.stringify(before) !== JSON.stringify(after)) {
        const me = access.caller(req);
        if (me) {
          const audit = [...(after.audit ?? []), { actor: me.login, action: `${req.method} ${req.path}`, at: ctx.now().toISOString() }];
          const idempotency = isCreate
            ? { ...(after.idempotency ?? {}), [actionKey]: { fingerprint, status: response.status, body: response.body, headers: response.headers } }
            : after.idempotency;
          ctx.store.setDoc(DB, { ...after, audit, ...(idempotency ? { idempotency } : {}) });
        }
      }
      return response;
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
        if (!body.accountName?.trim()) throw new Refusal(422, 'VAL-REQ', 'Enter the prospect or customer name.', 'accountName');
        if (!body.websiteUrl?.trim()) throw new Refusal(422, 'VAL-REQ', 'Enter the website URL.', 'websiteUrl');
        if (!validWebsiteUrl(body.websiteUrl.trim())) throw new Refusal(422, 'VAL-RANGE', 'Enter a valid http or https website address.', 'websiteUrl');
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
        if (!b.accountName?.trim()) throw new Refusal(422, 'VAL-REQ', 'Enter the account name.', 'accountName');
        if (!b.websiteUrl?.trim()) throw new Refusal(422, 'VAL-REQ', 'Enter the website URL.', 'websiteUrl');
        if (!validWebsiteUrl(b.websiteUrl.trim())) throw new Refusal(422, 'VAL-RANGE', 'Enter a valid http or https website address.', 'websiteUrl');
        const tpl = PURSUIT_TEMPLATES.find((t) => t.id === b.templateId);
        if (!tpl) throw new Refusal(422, 'VAL-RANGE', 'Choose a room template from the available list.', 'templateId');
        if (!b.engagementType || !['new-logo', 'upsell', 'renewal'].includes(b.engagementType)) {
          throw new Refusal(422, 'VAL-RANGE', 'Choose a valid engagement type.', 'engagementType');
        }
        if (!Number.isInteger(b.expiryDays) || Number(b.expiryDays) < 7 || Number(b.expiryDays) > 180) {
          throw new Refusal(422, 'VAL-RANGE', 'Choose a link expiry between 7 and 180 days.', 'expiryDays');
        }
        if ((b.primaryColor !== undefined && !HEX.test(b.primaryColor)) || (b.accentColor !== undefined && !HEX.test(b.accentColor))) {
          throw new Refusal(422, 'VAL-FMT', 'Use a six-digit hexadecimal colour.', b.primaryColor !== undefined && !HEX.test(b.primaryColor) ? 'primaryColor' : 'accentColor');
        }
        const extracted = deterministicBrandExtract(b.accountName, b.websiteUrl);
        const primaryColor = b.primaryColor ?? extracted.primaryColor;
        const accentColor = b.accentColor ?? extracted.accentColor;
        const expiryDays = b.expiryDays!;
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
        if (room.status !== 'draft' && room.status !== 'returned') {
          throw new Refusal(409, 'ROOM-STATE', 'Guard checks can only change on a draft or returned room.');
        }
        if (!room.guards.some((g) => g.id === req.params['guardId'])) throw new Refusal(404, 'NOT-FOUND', 'Guard check not found.');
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
          shareUrl: room.shareUrl ?? `https://demo.deal-studio.example/rooms/${slug}`,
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
        if (note.length < 4) throw new Refusal(422, 'VAL-REQ', 'Add a short note explaining what needs to change.', 'note');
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
        if (summary.length < 4) throw new Refusal(422, 'VAL-REQ', 'Describe what changed in this version.', 'summary');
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
        if (!b.name?.trim()) throw new Refusal(422, 'VAL-REQ', 'Enter the guest name.', 'name');
        if (!b.email?.trim() || !EMAIL.test(b.email.trim())) throw new Refusal(422, 'VAL-RANGE', 'Enter a valid email address.', 'email');
        if (!b.role || !VALID_ROLES.includes(b.role)) throw new Refusal(422, 'VAL-RANGE', 'Choose a client buying-team role.', 'role');
        if (!Number.isInteger(b.expiryDays) || Number(b.expiryDays) < 7 || Number(b.expiryDays) > 90) {
          throw new Refusal(422, 'VAL-RANGE', 'Choose a link expiry between 7 and 90 days.', 'expiryDays');
        }
        const days = b.expiryDays!;
        const gid = `G-${d.seq + 1}`;
        const base = room.shareUrl ?? `https://demo.deal-studio.example/rooms/${room.id.toLowerCase()}`;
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
        return new MockResponse(201, roomView(updated, me), { ETag: `"${updated.version}"` });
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
        checkVersionIfProvided(req, room.version);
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
        return new MockResponse(200, roomView(updated, me), { ETag: `"${updated.version}"` });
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
        if (!b.accountName?.trim()) throw new Refusal(422, 'VAL-REQ', 'Enter the account name.', 'accountName');
        if (!b.contactName?.trim()) throw new Refusal(422, 'VAL-REQ', 'Enter the primary contact name.', 'contactName');
        if (!b.topic?.trim()) throw new Refusal(422, 'VAL-REQ', 'Enter the opportunity topic.', 'topic');
        if (b.initialStage !== undefined && b.initialStage !== 'P0' && b.initialStage !== 'P3') {
          throw new Refusal(422, 'VAL-RANGE', 'Start at P0 or P3.', 'initialStage');
        }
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
        for (const field of ['demoDate', 'estCloseDate'] as const) {
          const date = patch[field];
          if (date && !validDate(date)) throw new Refusal(422, 'VAL-FMT', 'Enter a valid calendar date.', field);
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
        if (b.mode !== 'recommend' && b.mode !== 'agree') throw new Refusal(422, 'VAL-RANGE', 'Choose whether to recommend or confirm the decision.', 'mode');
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
        if (!b.winThemes?.trim()) throw new Refusal(422, 'VAL-REQ', 'Capture the strategy call win themes.', 'winThemes');
        if (b.callDate && !validDate(b.callDate)) throw new Refusal(422, 'VAL-FMT', 'Enter a valid strategy call date.', 'callDate');
        if (b.rfpDueDate && !validDate(b.rfpDueDate)) throw new Refusal(422, 'VAL-FMT', 'Enter a valid RFP due date.', 'rfpDueDate');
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
        if (!b.actualCloseDate?.trim() || !validDate(b.actualCloseDate.trim())) throw new Refusal(422, 'VAL-FMT', 'Enter a valid actual close date.', 'actualCloseDate');
        if (!Number.isFinite(b.actualRevenue) || Number(b.actualRevenue) < 0 || (b.outcome === 'won' && Number(b.actualRevenue) <= 0)) {
          throw new Refusal(422, 'VAL-RANGE', 'Enter actual revenue; won opportunities require a positive amount.', 'actualRevenue');
        }
        if (b.outcome === 'lost' && (!b.lostReason || !LOST_REASONS.includes(b.lostReason))) {
          throw new Refusal(422, 'VAL-REQ', 'Select a closure reason when closing as Lost.', 'lostReason');
        }
        if (!b.summary?.trim() || b.summary.trim().length < 6) {
          throw new Refusal(422, 'VAL-REQ', 'Enter a short win/loss analysis summary.', 'summary');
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
    {
      method: 'GET',
      path: `${BASE}/handovers`,
      operationId: 'listHandovers',
      handle: wrap((req, store) => {
        const me = caller(req, ['DS-SEL-08']);
        const d = db(store);
        const saved = store.getDoc<Record<string, HandoverRecord>>('pursuit.handovers', () => ({}));
        const items: HandoverRecord[] = d.opportunities
          .filter((o) => o.outcome === 'won' || o.stage === 'P4' || o.stage === 'P3')
          .map((o) => {
            const existing = saved[o.ref] ?? {
              opportunityRef: o.ref,
              version: 1,
              accountName: o.accountName,
              topic: o.topic,
              stage: o.stage,
              outcome: o.outcome,
              roomId: o.roomId,
              contractValue: o.estRevenue,
              currency: o.currency,
              status: o.outcome === 'won' ? 'ready' : 'draft',
              deliveryLead: o.outcome === 'won' ? 'Meera Krishnan' : '',
              kickoffDate: '2027-02-08',
              notes: 'Accepted Deal Room scope, commercial terms, and security pack ready for implementation kickoff.',
              updatedAt: o.updatedAt,
              checklist: [
                { id: 'CHK-SCOPE', label: 'Accepted feature selection & delivery weeks locked', done: o.outcome === 'won' },
                { id: 'CHK-COMM', label: 'Commercial proposal & discount approvals signed off', done: o.outcome === 'won' },
                { id: 'CHK-NDA', label: 'Mutual NDA & security architecture pack archived', done: true },
                { id: 'CHK-SBX', label: 'Evaluation sandbox data pack & Day-0 assumptions captured', done: false },
              ],
              access: { edit: false, baseline: false, viewCommercial: true },
            };
            return {
              ...existing,
              access: {
                edit: me.roles.includes('SEL') && existing.status !== 'baselined',
                baseline: me.roles.includes('SEL') && existing.status !== 'baselined',
                viewCommercial: me.roles.includes('COM') || me.roles.includes('SEL'),
              },
            };
          });
        return new MockResponse(200, { items });
      }),
    },
    {
      method: 'PUT',
      path: `${BASE}/handovers/:oppRef`,
      operationId: 'updateHandover',
      handle: wrap((req, store) => {
        const me = caller(req, ['DS-SEL-08']);
        if (!me.roles.includes('SEL')) throw new Refusal(403, 'ROOM-READ-ONLY', 'Only the sales lead can edit a handover.');
        const d = db(store);
        const opp = d.opportunities.find((o) => o.ref === req.params['oppRef']);
        if (!opp) throw new Refusal(404, 'NOT-FOUND', 'Opportunity not found.');
        const saved = store.getDoc<Record<string, HandoverRecord>>('pursuit.handovers', () => ({}));
        const prev = saved[opp.ref] ?? {
          opportunityRef: opp.ref, version: 1, accountName: opp.accountName, topic: opp.topic,
          stage: opp.stage, outcome: opp.outcome, roomId: opp.roomId, contractValue: opp.estRevenue,
          currency: opp.currency, status: opp.outcome === 'won' ? 'ready' : 'draft', deliveryLead: '',
          kickoffDate: '2027-02-08', notes: '', updatedAt: opp.updatedAt,
          checklist: [
            { id: 'CHK-SCOPE', label: 'Accepted feature selection & delivery weeks locked', done: opp.outcome === 'won' },
            { id: 'CHK-COMM', label: 'Commercial proposal & discount approvals signed off', done: opp.outcome === 'won' },
            { id: 'CHK-NDA', label: 'Mutual NDA & security architecture pack archived', done: true },
            { id: 'CHK-SBX', label: 'Evaluation sandbox data pack & Day-0 assumptions captured', done: false },
          ],
          access: { edit: true, baseline: true, viewCommercial: true },
        };
        checkVersion(req, prev.version);
        const b = (req.body ?? {}) as Partial<HandoverRecord>;
        const next: HandoverRecord = {
          ...prev,
          deliveryLead: b.deliveryLead ?? prev.deliveryLead,
          kickoffDate: b.kickoffDate ?? prev.kickoffDate,
          notes: b.notes ?? prev.notes,
          checklist: b.checklist ?? prev.checklist,
          version: prev.version + 1,
          updatedAt: now().toISOString(),
          access: { edit: true, baseline: true, viewCommercial: true },
        };
        store.setDoc('pursuit.handovers', { ...saved, [opp.ref]: next });
        return new MockResponse(200, next, { ETag: `"${next.version}"` });
      }),
    },
    {
      method: 'POST',
      path: `${BASE}/handovers/:oppRef/actions/baseline`,
      operationId: 'baselineHandover',
      handle: wrap((req, store) => {
        const me = caller(req, ['DS-SEL-08']);
        if (!me.roles.includes('SEL')) throw new Refusal(403, 'ROOM-READ-ONLY', 'Only the sales lead can baseline a handover.');
        const saved = store.getDoc<Record<string, HandoverRecord>>('pursuit.handovers', () => ({}));
        const prev = saved[req.params['oppRef']];
        if (!prev) throw new Refusal(404, 'NOT-FOUND', 'Handover not found.');
        checkVersion(req, prev.version);
        if (!prev.deliveryLead.trim()) throw new Refusal(422, 'VAL-REQ', 'Assign a delivery lead before baselining.', 'deliveryLead');
        if (prev.checklist.some((c) => !c.done)) throw new Refusal(409, 'HANDOVER-INCOMPLETE', 'Complete every handover checklist item before baselining.');
        const next: HandoverRecord = {
          ...prev, status: 'baselined', baselinedBy: me.name, baselinedAt: now().toISOString(),
          version: prev.version + 1, updatedAt: now().toISOString(),
          access: { edit: false, baseline: false, viewCommercial: true },
        };
        store.setDoc('pursuit.handovers', { ...saved, [prev.opportunityRef]: next });
        return new MockResponse(200, next, { ETag: `"${next.version}"` });
      }),
    },
    {
      method: 'GET',
      path: `${BASE}/campaigns`,
      operationId: 'listCampaigns',
      handle: wrap((req, store) => {
        const me = caller(req, ['DS-STU-04']);
        const saved = store.getDoc<CampaignRoomRecord[]>('pursuit.campaigns', () => [{
          id: 'CMP-2027-01', version: 1, title: 'UK Private Banking Leaders Forum',
          eventName: 'London Wealth Summit 2027', productLine: 'iGCB / Wealth', status: 'live',
          shareUrl: 'https://demo.deal-studio.example/campaigns/uk-wealth-summit-2027',
          expiresAt: '2027-03-31T23:59:59Z', createdBy: 'Paolo Ricci', updatedAt: '2027-01-10T10:00:00Z',
          invites: [
            { email: 'h.cole@ashcombehale.example', status: 'visited', invitedAt: '2027-01-05T09:00:00Z' },
            { email: 'm.grant@albionprivate.example', status: 'invited', invitedAt: '2027-01-06T11:30:00Z' },
          ],
          leads: [{
            id: 'CL-1', accountName: 'Albion Private Bank', email: 'm.grant@albionprivate.example',
            campaignTitle: 'UK Private Banking Leaders Forum', status: 'qualified', capturedAt: '2027-01-08T14:20:00Z',
          }],
          access: { manage: false, viewLeads: true },
        }]);
        return new MockResponse(200, {
          items: saved.map((c) => ({ ...c, access: { manage: me.roles.includes('MKT'), viewLeads: me.roles.includes('MKT') || me.roles.includes('SEL') } })),
        });
      }),
    },
    {
      method: 'POST',
      path: `${BASE}/campaigns`,
      operationId: 'createCampaign',
      handle: wrap((req, store) => {
        const me = caller(req, ['DS-STU-04']);
        if (!me.roles.includes('MKT')) throw new Refusal(403, 'ROOM-READ-ONLY', 'Only Marketing Operations can create campaign rooms.');
        const b = (req.body ?? {}) as Partial<NewCampaignRoomRequest>;
        if (!b.title?.trim()) throw new Refusal(422, 'VAL-REQ', 'Enter the campaign or event name.', 'title');
        if (!b.eventName?.trim()) throw new Refusal(422, 'VAL-REQ', 'Enter the event or programme name.', 'eventName');
        const prev = store.getDoc<CampaignRoomRecord[]>('pursuit.campaigns', () => []);
        const created: CampaignRoomRecord = {
          id: `CMP-2027-${prev.length + 11}`, version: 1, title: b.title.trim(), eventName: b.eventName.trim(),
          productLine: b.productLine?.trim() || 'iGCB / Wealth', status: 'live',
          shareUrl: `https://demo.deal-studio.example/campaigns/${b.title.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
          expiresAt: new Date(now().getTime() + (Number(b.expiryDays) || 45) * 86_400_000).toISOString(),
          createdBy: me.name, updatedAt: now().toISOString(), invites: [], leads: [],
          access: { manage: true, viewLeads: true },
        };
        store.setDoc('pursuit.campaigns', [created, ...prev]);
        return new MockResponse(201, created, { ETag: '"1"' });
      }),
    },
    {
      method: 'POST',
      path: `${BASE}/campaigns/:campaignId/invites`,
      operationId: 'inviteCampaign',
      handle: wrap((req, store) => {
        const me = caller(req, ['DS-STU-04']);
        if (!me.roles.includes('MKT')) throw new Refusal(403, 'ROOM-READ-ONLY', 'Only Marketing Operations can send bulk invites.');
        const prev = store.getDoc<CampaignRoomRecord[]>('pursuit.campaigns', () => []);
        const target = prev.find((c) => c.id === req.params['campaignId']);
        if (!target) throw new Refusal(404, 'NOT-FOUND', 'Campaign room not found.');
        checkVersion(req, target.version);
        const emails = Array.isArray((req.body as { emails?: string[] } | null)?.emails)
          ? (req.body as { emails: string[] }).emails.map((e) => e.trim()).filter(Boolean) : [];
        if (!emails.length) throw new Refusal(422, 'VAL-REQ', 'Enter at least one attendee email address.', 'emails');
        const ts = now().toISOString();
        const newInvites = emails.map((email) => ({ email, status: 'invited', invitedAt: ts }));
        const newLeads = emails.map((email, idx) => ({
          id: `CL-${target.leads.length + idx + 1}`, accountName: `${email.split('@')[1]?.split('.')[0] ?? 'Prospect'} Bank`,
          email, campaignTitle: target.title, status: 'new', capturedAt: ts,
        }));
        const updated: CampaignRoomRecord = {
          ...target, version: target.version + 1, updatedAt: ts,
          invites: [...newInvites, ...target.invites], leads: [...newLeads, ...target.leads],
        };
        store.setDoc('pursuit.campaigns', prev.map((c) => (c.id === target.id ? updated : c)));
        return new MockResponse(200, updated, { ETag: `"${updated.version}"` });
      }),
    },
  ];
}
