import type { MockStore } from '../../mock/mock-store';
import { MockContext, MockHandler, MockRequest, MockResponse } from '../../mock/mock-types';
import type { CommercialProposal, DiscountRequest, DiscountGuidance, ProposalBuild, ProposalRedline, ProposalUpdate, RedlineInput } from './commercial.models';
import {
  ROOM_BASE_WEEKS, ROOM_FEATURES, ROOM_FEATURE_GROUPS, ROOM_HOME, ROOM_INFRA_DEFAULT, ROOM_SELECTION, ROOM_SNAPSHOT,
} from '../room/room.seed';

export interface CommercialCaller { readonly login: string; readonly name: string; readonly roles: readonly string[] }
export interface CommercialMockAccess {
  readonly caller: (req: MockRequest) => CommercialCaller | null;
  readonly screenAllowed: (screenIds: readonly string[], roles: readonly string[]) => boolean;
}
class Refusal extends Error {
  constructor(readonly status: number, readonly code: string, readonly detail: string, readonly field?: string) { super(detail); }
}
const DOC = 'commercial.proposals';
const GUIDANCE: DiscountGuidance = { standardLimitPct: 5, businessUnitLimitPct: 12, executiveLimitPct: 18, marginFloorPct: 28, currency: 'GBP' };
const round = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
export function discountApprovalLevel(pct: number): DiscountRequest['approvalLevel'] {
  return pct <= GUIDANCE.standardLimitPct ? 'within-guidance' : pct <= GUIDANCE.businessUnitLimitPct ? 'business-unit' : 'executive';
}
export function discountPreservesMargin(discountPct: number, marginPct: number, floorPct = GUIDANCE.marginFloorPct): boolean {
  return discountPct >= 0 && (1 - discountPct / 100) * marginPct >= floorPct;
}
function calculate(base: number, discountPct: number): number { return round(base * (1 - discountPct / 100)); }
function records(store: MockStore): CommercialProposal[] { return store.getDoc<CommercialProposal[]>(DOC, () => []); }
function response(req: MockRequest, r: Refusal): MockResponse {
  return new MockResponse(r.status, {
    type: `urn:dealstudio:problem:${r.code.toLowerCase()}`, title: r.status === 403 ? 'Forbidden' : r.status === 404 ? 'Not Found' : r.status === 409 ? 'Conflict' : r.status === 412 ? 'Precondition Failed' : 'Unprocessable Entity',
    status: r.status, detail: r.detail, instance: req.path, errors: [{ code: r.code, ...(r.field ? { field: r.field } : {}) }],
  }, { 'Content-Type': 'application/problem+json' });
}
function expectedVersion(req: MockRequest, current: number): void {
  const raw = req.headers.get('If-Match')?.replace(/^W\//, '').replaceAll('"', '');
  if (!raw || Number(raw) !== current) throw new Refusal(412, 'VERSION-STALE', 'This proposal changed in another session. Reload before editing.');
}
function wrap(fn: (req: MockRequest, ctx: MockContext) => unknown): MockHandler['handle'] {
  return (req, ctx) => {
    try { const out = fn(req, ctx); return out instanceof MockResponse ? out : new MockResponse(200, out); }
    catch (e) { if (e instanceof Refusal) return response(req, e); throw e; }
  };
}
function getCaller(req: MockRequest, access: CommercialMockAccess, screen: string, roles: readonly string[]): CommercialCaller {
  const me = access.caller(req);
  if (!me) throw new Refusal(401, 'AUTH-INVALID', 'Sign in first.');
  if (!access.screenAllowed([screen], me.roles)) throw new Refusal(403, 'ACCESS-SCREEN', 'Your role cannot access this commercial workspace.');
  if (roles.length && !roles.some((role) => me.roles.includes(role))) throw new Refusal(403, 'ACCESS-ROLE', 'Your role cannot perform this action.');
  return me;
}
function withAccess(row: CommercialProposal, me: CommercialCaller): CommercialProposal {
  const viewMargin = me.roles.includes('COM') || me.roles.includes('BUH') || me.roles.includes('FAP');
  const { marginPct, ...rest } = row;
  return {
    ...rest,
    ...(viewMargin && marginPct !== undefined ? { marginPct } : {}),
    access: { edit: me.roles.includes('COM'), approveDiscount: me.roles.includes('BUH') || me.roles.includes('FAP'), redline: me.roles.includes('LEG'), viewMargin },
  };
}
export function proposalYearOneTotal(features: ProposalBuild['features'], infra: ProposalBuild['infrastructure'], discountPct = 0): number {
  const featureAddOns = features.reduce((sum, f) => sum + f.price, 0);
  // The room estimate's annual platform amount already contains the selected feature premiums.
  const platformBase = infra.annualPlatform - featureAddOns;
  return round((featureAddOns + platformBase + infra.implementationOnce + infra.monthlyHosting * 12) * (1 - discountPct / 100));
}
function total(features: ProposalBuild['features'], infra: ProposalBuild['infrastructure'], discount: number): { subtotal: number; yearOneTotal: number } {
  const subtotal = proposalYearOneTotal(features, infra, 0);
  return { subtotal, yearOneTotal: calculate(subtotal, discount) };
}

export function commercialMockHandlersFor(apiBasePath: string, access: CommercialMockAccess, now: () => Date): MockHandler[] {
  const base = `${apiBasePath}/commercial`;
  return [
    { method: 'GET', path: `${base}/room-scope/:roomId`, operationId: 'getStaffRoomScope', handle: wrap((req, ctx) => {
      getCaller(req, access, 'DS-DSK-02', ['COM', 'SEL', 'BUH', 'OPS']);
      const roomId = req.params['roomId'] || 'RM-AH-2027';
      const saved = ctx.store.getDoc<{ featureIds: readonly string[]; choices: typeof ROOM_INFRA_DEFAULT.choices } | null>(`room.scope.${roomId}`, () => null);
      const featureIds = saved?.featureIds ?? ROOM_SELECTION.featureIds;
      const choices = saved?.choices ?? ROOM_INFRA_DEFAULT.choices;
      const picked = ROOM_FEATURES.filter((f) => f.kind === 'platform' || featureIds.includes(f.id));
      const weeks = ROOM_BASE_WEEKS + ROOM_FEATURES.filter((f) => featureIds.includes(f.id)).reduce((s, f) => s + f.weeks, 0);
      return new MockResponse(200, {
        room: { ...ROOM_HOME, id: roomId, snapshot: ROOM_SNAPSHOT },
        board: {
          snapshot: ROOM_SNAPSHOT,
          groups: ROOM_FEATURE_GROUPS,
          items: ROOM_FEATURES,
          selection: { ...ROOM_SELECTION, featureIds },
          scope: { features: picked.length, picked: featureIds.length, weeks, covered: 40, shared: 40 },
          access: { selection: 'read' },
        },
        infrastructure: {
          ...ROOM_INFRA_DEFAULT,
          choices,
          pickedFeatureIds: featureIds,
          estimate: {
            currency: 'GBP', monthlyHosting: 10500, annualPlatform: 180000 + featureIds.length * 18000,
            implementationOnce: 145000 + featureIds.length * 14000,
            yearOneTotal: 10500 * 12 + 180000 + featureIds.length * 18000 + 145000 + featureIds.length * 14000,
            rto: '30 mins', rpo: '5 mins', residencyOk: choices.region === 'uk-london',
            residencyNote: choices.region === 'uk-london'
              ? 'UK London satisfies your FCA and UK GDPR residency requirement.'
              : 'Non-UK region selected. Switch to UK London to meet your UK data residency policy.',
          },
          access: { infrastructure: 'read' },
        },
      });
    }) },
    { method: 'PUT', path: `${base}/room-scope/:roomId/assisted`, operationId: 'assistedUpdateRoomScope', handle: wrap((req, ctx) => {
      const me = getCaller(req, access, 'DS-SEL-03', ['SEL']);
      const roomId = req.params['roomId'] || 'RM-AH-2027';
      const prev = ctx.store.getDoc<{ featureIds: readonly string[]; choices: typeof ROOM_INFRA_DEFAULT.choices } | null>(`room.scope.${roomId}`, () => null);
      const b = (req.body ?? {}) as { featureIds?: string[]; infrastructure?: Partial<typeof ROOM_INFRA_DEFAULT.choices> };
      const featureIds = Array.isArray(b.featureIds) ? b.featureIds : (prev?.featureIds ?? ROOM_SELECTION.featureIds);
      const choices = { ...(prev?.choices ?? ROOM_INFRA_DEFAULT.choices), ...(b.infrastructure ?? {}) };
      ctx.store.setDoc(`room.scope.${roomId}`, { featureIds, choices });
      const picked = ROOM_FEATURES.filter((f) => f.kind === 'platform' || featureIds.includes(f.id));
      const weeks = ROOM_BASE_WEEKS + ROOM_FEATURES.filter((f) => featureIds.includes(f.id)).reduce((s, f) => s + f.weeks, 0);
      return new MockResponse(200, {
        room: { ...ROOM_HOME, id: roomId, snapshot: ROOM_SNAPSHOT },
        board: {
          snapshot: ROOM_SNAPSHOT,
          groups: ROOM_FEATURE_GROUPS,
          items: ROOM_FEATURES,
          selection: { version: 2, featureIds, updatedBy: `${me.name} (assisted)`, updatedAt: now().toISOString() },
          scope: { features: picked.length, picked: featureIds.length, weeks, covered: 40, shared: 40 },
          access: { selection: 'read' },
        },
        infrastructure: {
          version: 2,
          choices,
          pickedFeatureIds: featureIds,
          updatedBy: `${me.name} (assisted)`,
          updatedAt: now().toISOString(),
          estimate: {
            currency: 'GBP', monthlyHosting: 10500, annualPlatform: 180000 + featureIds.length * 18000,
            implementationOnce: 145000 + featureIds.length * 14000,
            yearOneTotal: 10500 * 12 + 180000 + featureIds.length * 18000 + 145000 + featureIds.length * 14000,
            rto: '30 mins', rpo: '5 mins', residencyOk: choices.region === 'uk-london',
            residencyNote: choices.region === 'uk-london'
              ? 'UK London satisfies your FCA and UK GDPR residency requirement.'
              : 'Non-UK region selected. Switch to UK London to meet your UK data residency policy.',
          },
          access: { infrastructure: 'read' },
        },
      });
    }) },
    { method: 'GET', path: `${base}/price-books`, operationId: 'listPriceBooks', handle: wrap((req, ctx) => {
      const me = getCaller(req, access, 'DS-DSK-01', ['CMO', 'COM', 'BUH']);
      const books = ctx.store.getDoc('commercial.priceBooks', () => [
        {
          id: 'PB-WEALTH-UK', version: 1, productLine: 'iGCB / Wealth', currency: 'GBP',
          pricingModel: 'AUM & Adviser Tiered', basePlatformAnnual: 180000, optionalFeatureAnnual: 18000,
          standardLimitPct: 5, businessUnitLimitPct: 12, executiveLimitPct: 18, marginFloorPct: 28,
          limitsStatus: 'approved', updatedBy: 'Commercial Ops', updatedAt: '2027-01-05T09:00:00Z',
          tiers: [
            { tier: 'Up to 150 advisers / £15B AUM', multiplier: 1.0 },
            { tier: '151–400 advisers / £40B AUM', multiplier: 1.25 },
            { tier: '400+ advisers / Enterprise', multiplier: 1.55 },
          ],
        },
      ]);
      return new MockResponse(200, {
        items: books.map((b) => ({ ...b, access: { edit: me.roles.includes('CMO'), approveLimits: me.roles.includes('BUH') } })),
      });
    }) },
    { method: 'GET', path: `${base}/proposals`, operationId: 'listCommercialProposals', handle: wrap((req, ctx) => {
      const me = access.caller(req);
      if (!me) throw new Refusal(401, 'AUTH-INVALID', 'Sign in first.');
      if (!access.screenAllowed(['DS-DSK-02', 'DS-DSK-03', 'DS-DSK-04'], me.roles)) throw new Refusal(403, 'ACCESS-SCREEN', 'Your role cannot access commercial proposals.');
      if (!['COM', 'SEL', 'BUH', 'LEG', 'FAP'].some((role) => me.roles.includes(role))) throw new Refusal(403, 'ACCESS-ROLE', 'Your role cannot view these proposals.');
      return { items: records(ctx.store).map((r) => withAccess(r, me)), discountGuidance: GUIDANCE };
    }) },
    { method: 'POST', path: `${base}/proposals`, operationId: 'createCommercialProposal', handle: wrap((req, ctx) => {
      const me = getCaller(req, access, 'DS-DSK-02', ['COM']);
      const b = (req.body ?? {}) as Partial<ProposalBuild>;
      if (!b.roomId?.trim() || !b.roomName?.trim() || !b.currency || !b.features?.length || !b.infrastructure) throw new Refusal(422, 'VAL-REQUIRED', 'Choose a room with selected features and an infrastructure estimate.');
      if (b.features.some((f) => !Number.isFinite(f.price) || f.price < 0 || !Number.isFinite(f.weeks) || f.weeks < 0)) throw new Refusal(422, 'VAL-RANGE', 'Feature pricing and delivery weeks must be valid.', 'features');
      if (b.features.some((f) => (f.kind === 'optional' && f.price !== 18000) || (f.kind === 'platform' && f.price !== 0)) || b.features.reduce((sum, f) => sum + f.price, 0) > b.infrastructure.annualPlatform) {
        throw new Refusal(422, 'PRICE-BOOK', 'Feature prices must match the current room price book and fit within its infrastructure platform estimate.', 'features');
      }
      const id = `PROP-${records(ctx.store).length + 1}-${String(now().getTime()).slice(-6)}`;
      const sums = total(b.features, b.infrastructure, 0);
      const proposal: CommercialProposal = {
        id, version: 1, roomId: b.roomId, roomName: b.roomName, currency: b.currency, status: 'draft',
        validUntil: new Date(now().getTime() + 30 * 86400000).toISOString().slice(0, 10), features: b.features, infrastructure: b.infrastructure,
        subtotal: sums.subtotal, discountPct: 0, yearOneTotal: sums.yearOneTotal, monthlyHosting: b.infrastructure.monthlyHosting,
        annualPlatform: b.infrastructure.annualPlatform, implementationOnce: b.infrastructure.implementationOnce, marginPct: 46.8,
        assumptions: ['Current room feature selection and infrastructure estimate are the proposal basis.', 'Year-one total includes 12 months of hosting.'],
        discounts: [], redlines: [], versions: [{ number: 1, createdAt: now().toISOString(), createdBy: me.name, reason: 'Initial proposal from room scope', ...sums, discountPct: 0, features: b.features, assumptions: ['Initial room snapshot'], redlines: [] }],
        access: { edit: true, approveDiscount: false, redline: false, viewMargin: true },
      };
      ctx.store.setDoc(DOC, [proposal, ...records(ctx.store)]);
      return new MockResponse(201, withAccess(proposal, me), { ETag: '"1"' });
    }) },
    { method: 'PUT', path: `${base}/proposals/:proposalId`, operationId: 'updateCommercialProposal', handle: wrap((req, ctx) => {
      const me = getCaller(req, access, 'DS-DSK-02', ['COM']);
      const row = records(ctx.store).find((p) => p.id === req.params['proposalId']);
      if (!row) throw new Refusal(404, 'NOT-FOUND', 'Proposal not found.');
      expectedVersion(req, row.version);
      if (row.status === 'shared') throw new Refusal(409, 'PROPOSAL-LOCKED', 'A shared proposal is immutable. Create a new proposal version instead.');
      const b = (req.body ?? {}) as Partial<ProposalUpdate>;
      if (!b.validUntil || !Array.isArray(b.assumptions) || !Number.isFinite(b.discountPct)) throw new Refusal(422, 'VAL-REQUIRED', 'Complete validity, discount and assumptions.');
      if (b.discountPct! < 0 || b.discountPct! > 18) throw new Refusal(422, 'DISCOUNT-UNSAFE', 'Discounts above 18% are not permitted. Escalate through the approval matrix.', 'discountPct');
      if (b.discountPct! > GUIDANCE.standardLimitPct && !row.discounts.some((d) => d.status === 'approved' && d.discountPct === b.discountPct)) {
        throw new Refusal(422, 'DISCOUNT-APPROVAL-REQUIRED', 'Discounts above 5% must be approved through the discount matrix before they can be applied.', 'discountPct');
      }
      const pending = row.discounts.some((d) => d.status === 'pending');
      if (pending && b.discountPct !== row.discountPct) throw new Refusal(409, 'DISCOUNT-PENDING', 'Resolve the open discount request before changing the proposal price.');
      const sums = total(row.features, row.infrastructure, b.discountPct!);
      if (!discountPreservesMargin(b.discountPct!, row.marginPct ?? 46.8)) throw new Refusal(422, 'MARGIN-FLOOR', 'This discount would take the estimated margin below the 28% guardrail.', 'discountPct');
      const version = { number: row.version + 1, createdAt: now().toISOString(), createdBy: me.name, reason: 'Commercial terms revised', ...sums, discountPct: b.discountPct!, features: row.features, assumptions: b.assumptions!, redlines: row.redlines };
      const updated = { ...row, version: row.version + 1, validUntil: b.validUntil!, discountPct: b.discountPct!, assumptions: b.assumptions!, ...sums, versions: [...row.versions, version] };
      ctx.store.setDoc(DOC, records(ctx.store).map((r) => r.id === row.id ? updated : r));
      return new MockResponse(200, withAccess(updated, me), { ETag: `"${updated.version}"` });
    }) },
    { method: 'POST', path: `${base}/proposals/:proposalId/discount-requests`, operationId: 'requestDiscountApproval', handle: wrap((req, ctx) => {
      const me = getCaller(req, access, 'DS-DSK-03', ['COM']);
      const row = records(ctx.store).find((p) => p.id === req.params['proposalId']);
      if (!row) throw new Refusal(404, 'NOT-FOUND', 'Proposal not found.');
      expectedVersion(req, row.version);
      const b = (req.body ?? {}) as { discountPct?: number; reason?: string };
      if (!Number.isFinite(b.discountPct) || b.discountPct! <= GUIDANCE.standardLimitPct || b.discountPct! > GUIDANCE.executiveLimitPct) throw new Refusal(422, 'DISCOUNT-UNSAFE', 'Request a value above 5% and no greater than the 18% executive ceiling.', 'discountPct');
      if ((b.reason ?? '').trim().length < 8) throw new Refusal(422, 'VAL-REQUIRED', 'Explain the commercial reason in at least eight characters.', 'reason');
      if (!discountPreservesMargin(b.discountPct!, row.marginPct ?? 46.8)) throw new Refusal(422, 'MARGIN-FLOOR', 'This discount would breach the 28% margin floor and cannot be requested.', 'discountPct');
      if (row.discounts.some((d) => d.status === 'pending')) throw new Refusal(409, 'DISCOUNT-PENDING', 'There is already an open discount request.');
      const item: DiscountRequest = { id: `DISC-${row.discounts.length + 1}`, discountPct: b.discountPct!, reason: b.reason!.trim(), status: 'pending', submittedBy: me.name, submittedAt: now().toISOString(), approvalLevel: discountApprovalLevel(b.discountPct!) };
      const updated = { ...row, version: row.version + 1, status: 'awaiting-approval' as const, discounts: [...row.discounts, item] };
      ctx.store.setDoc(DOC, records(ctx.store).map((r) => r.id === row.id ? updated : r));
      return new MockResponse(201, withAccess(updated, me), { ETag: `"${updated.version}"` });
    }) },
    { method: 'POST', path: `${base}/proposals/:proposalId/discount-requests/:requestId/actions/:decision`, operationId: 'decideDiscountRequest', handle: wrap((req, ctx) => {
      const me = getCaller(req, access, 'DS-DSK-03', ['BUH', 'FAP']);
      const row = records(ctx.store).find((p) => p.id === req.params['proposalId']);
      if (!row) throw new Refusal(404, 'NOT-FOUND', 'Proposal not found.');
      expectedVersion(req, row.version);
      const decision = req.params['decision'];
      const note = ((req.body as { note?: string } | null)?.note ?? '').trim();
      if (decision !== 'approve' && decision !== 'reject') throw new Refusal(422, 'VAL-RANGE', 'Choose approve or reject.');
      if (note.length < 4) throw new Refusal(422, 'VAL-REQUIRED', 'Add a decision note.', 'note');
      const target = row.discounts.find((d) => d.id === req.params['requestId']);
      if (!target || target.status !== 'pending') throw new Refusal(409, 'DISCOUNT-STATE', 'Only a pending discount request can be decided.');
      if (decision === 'approve' && target.approvalLevel === 'executive' && !me.roles.includes('FAP')) throw new Refusal(403, 'DISCOUNT-EXECUTIVE', 'This request exceeds business-unit authority and requires executive approval.');
      if (decision === 'approve' && !discountPreservesMargin(target.discountPct, row.marginPct ?? 46.8)) throw new Refusal(422, 'DISCOUNT-UNSAFE', 'This discount would breach the 28% margin floor and cannot be approved.', 'discountPct');
      const discounts = row.discounts.map((d) => d.id === target.id ? { ...d, status: decision === 'approve' ? 'approved' as const : 'rejected' as const, decisionBy: me.name, decisionAt: now().toISOString(), decisionNote: note } : d);
      const approvedPct = decision === 'approve' ? target.discountPct : row.discountPct;
      const sums = total(row.features, row.infrastructure, approvedPct);
      const version = { number: row.version + 1, createdAt: now().toISOString(), createdBy: me.name, reason: `Discount ${decision} · ${target.discountPct}%`, ...sums, discountPct: approvedPct, features: row.features, assumptions: row.assumptions, redlines: row.redlines };
      const updated = { ...row, version: row.version + 1, discounts, discountPct: approvedPct, status: 'draft' as const, ...sums, versions: [...row.versions, version] };
      ctx.store.setDoc(DOC, records(ctx.store).map((r) => r.id === row.id ? updated : r));
      return new MockResponse(200, withAccess(updated, me), { ETag: `"${updated.version}"` });
    }) },
    { method: 'POST', path: `${base}/proposals/:proposalId/redlines`, operationId: 'addProposalRedline', handle: wrap((req, ctx) => {
      const me = getCaller(req, access, 'DS-DSK-04', ['LEG']);
      const row = records(ctx.store).find((p) => p.id === req.params['proposalId']);
      if (!row) throw new Refusal(404, 'NOT-FOUND', 'Proposal not found.');
      expectedVersion(req, row.version);
      const b = (req.body ?? {}) as Partial<RedlineInput>;
      if (![b.clause, b.original, b.proposed, b.rationale].every((v) => typeof v === 'string' && v.trim().length >= 3)) throw new Refusal(422, 'VAL-REQUIRED', 'Complete the clause, existing wording, proposed wording and rationale.');
      const redline: ProposalRedline = { id: `RL-${row.redlines.length + 1}`, clause: b.clause!.trim(), original: b.original!.trim(), proposed: b.proposed!.trim(), rationale: b.rationale!.trim(), status: 'open', author: me.name, createdAt: now().toISOString() };
      const version = { number: row.version + 1, createdAt: now().toISOString(), createdBy: me.name, reason: `Contract redline: ${redline.clause}`, subtotal: row.subtotal, discountPct: row.discountPct, yearOneTotal: row.yearOneTotal, features: row.features, assumptions: row.assumptions, redlines: [...row.redlines, redline] };
      const updated = { ...row, version: row.version + 1, redlines: [...row.redlines, redline], versions: [...row.versions, version] };
      ctx.store.setDoc(DOC, records(ctx.store).map((r) => r.id === row.id ? updated : r));
      return new MockResponse(201, withAccess(updated, me), { ETag: `"${updated.version}"` });
    }) },
    { method: 'GET', path: `${base}/rooms`, operationId: 'listCommercialRooms', handle: wrap((req) => {
      getCaller(req, access, 'DS-DSK-02', []);
      return {
        items: [
          {
            roomId: ROOM_HOME.id,
            accountName: ROOM_HOME.bank,
            status: 'published',
            opportunityRef: 'OPP-2027-014',
            stage: 'P3',
            estRevenue: 578600,
            currency: 'GBP',
          },
        ],
      };
    }) },
  ];
}
