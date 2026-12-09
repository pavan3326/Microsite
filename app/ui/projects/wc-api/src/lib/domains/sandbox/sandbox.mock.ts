import type { MockStore } from '../../mock/mock-store';
import { MockContext, MockHandler, MockRequest, MockResponse } from '../../mock/mock-types';
import type { Day0Check, SandboxLifecycleAction, SandboxRequest, SandboxRequestInput } from './sandbox.models';

export interface SandboxCaller { readonly login: string; readonly name: string; readonly roles: readonly string[] }
export interface SandboxMockAccess {
  readonly caller: (req: MockRequest) => SandboxCaller | null;
  readonly screenAllowed: (screenIds: readonly string[], roles: readonly string[]) => boolean;
}
class Refusal extends Error {
  constructor(readonly status: number, readonly code: string, readonly detail: string, readonly field?: string) { super(detail); }
}
const DOC = 'sandbox.requests';
const CHECKS = [
  { key: 'scope', label: 'Requested scope and feature flags confirmed' },
  { key: 'identity', label: 'Named access and identity route reviewed' },
  { key: 'data', label: 'Synthetic data pack and residency reviewed' },
  { key: 'security', label: 'Security controls and expiry reviewed' },
  { key: 'day0', label: 'Day-0 owner, handover and support path agreed' },
] as const;
export function day0ReadinessComplete(readiness: readonly Day0Check[]): boolean {
  return CHECKS.every((check) => readiness.some((item) => item.key === check.key && item.passed));
}
function requests(store: MockStore): SandboxRequest[] { return store.getDoc<SandboxRequest[]>(DOC, () => []); }
function fail(req: MockRequest, e: Refusal): MockResponse {
  return new MockResponse(e.status, { type: `urn:dealstudio:problem:${e.code.toLowerCase()}`, title: e.status === 403 ? 'Forbidden' : e.status === 404 ? 'Not Found' : e.status === 409 ? 'Conflict' : e.status === 412 ? 'Precondition Failed' : 'Validation Failed', status: e.status, detail: e.detail, instance: req.path, errors: [{ code: e.code, ...(e.field ? { field: e.field } : {}) }] }, { 'Content-Type': 'application/problem+json' });
}
function version(req: MockRequest, row: SandboxRequest): void {
  const raw = req.headers.get('If-Match')?.replace(/^W\//, '').replaceAll('"', '');
  if (!raw || Number(raw) !== row.version) throw new Refusal(412, 'VERSION-STALE', 'This sandbox request changed. Reload and retry.');
}
function wrap(fn: (req: MockRequest, ctx: MockContext) => unknown): MockHandler['handle'] {
  return (req, ctx) => { try { const value = fn(req, ctx); return value instanceof MockResponse ? value : new MockResponse(200, value); } catch (e) { if (e instanceof Refusal) return fail(req, e); throw e; } };
}
function caller(req: MockRequest, access: SandboxMockAccess, screen: string, roles: readonly string[]): SandboxCaller {
  const me = access.caller(req);
  if (!me) throw new Refusal(401, 'AUTH-INVALID', 'Sign in first.');
  if (!access.screenAllowed([screen], me.roles)) throw new Refusal(403, 'ACCESS-SCREEN', 'This screen is not part of your role. Ask an administrator if you need it.');
  if (!roles.some((role) => me.roles.includes(role))) throw new Refusal(403, 'ACCESS-ROLE', 'Your role cannot perform this lifecycle action.');
  return me;
}
function view(row: SandboxRequest, me: SandboxCaller): SandboxRequest {
  return { ...row, access: { operate: me.roles.includes('OPS'), extend: me.roles.includes('OPS'), viewCost: me.roles.includes('OPS') } };
}
export function sandboxMockHandlersFor(apiBasePath: string, access: SandboxMockAccess, now: () => Date): MockHandler[] {
  const base = `${apiBasePath}/sandbox`;
  return [
    { method: 'GET', path: `${base}/requests`, operationId: 'listSandboxRequests', handle: wrap((req, ctx) => {
      const me = access.caller(req);
      if (!me) throw new Refusal(401, 'AUTH-INVALID', 'Sign in first.');
      if (!access.screenAllowed(['DS-SEL-07', 'DS-SBX-02', 'DS-SBX-03'], me.roles)) throw new Refusal(403, 'ACCESS-SCREEN', 'This screen is not part of your role. Ask an administrator if you need it.');
      return { items: requests(ctx.store).map((r) => view(r, me)), day0Checklist: CHECKS, monthlyCostPerDay: 17.4 };
    }) },
    { method: 'POST', path: `${base}/requests`, operationId: 'createSandboxRequest', handle: wrap((req, ctx) => {
      const me = caller(req, access, 'DS-SEL-07', ['SEL']);
      const b = (req.body ?? {}) as Partial<SandboxRequestInput>;
      if (!b.roomId?.trim() || !b.roomName?.trim() || !b.region?.trim() || !b.selectedFeatures?.length) throw new Refusal(422, 'VAL-REQUIRED', 'A room, selected feature scope and region are required.');
      if (!Number.isInteger(b.requestedDays) || b.requestedDays! < 1 || b.requestedDays! > 90) throw new Refusal(422, 'VAL-RANGE', 'Request between 1 and 90 days.', 'requestedDays');
      if (!b.entities?.length || b.entities.some((e) => !e.trim())) throw new Refusal(422, 'VAL-REQUIRED', 'Add at least one legal entity for the shared workspace.', 'entities');
      const id = `SBX-${String(now().getTime()).slice(-6)}`;
      const created: SandboxRequest = { id, version: 1, roomId: b.roomId, roomName: b.roomName, selectedFeatures: b.selectedFeatures, region: b.region, requestedDays: b.requestedDays!, entities: b.entities.map((e) => e.trim()), sharedMultiEntity: b.entities.length > 1, day0Target: b.day0Target, notes: b.notes?.trim(), status: 'requested', requestedBy: me.name, requestedAt: now().toISOString(), expiresAt: new Date(now().getTime() + b.requestedDays! * 86400000).toISOString(), readiness: [], internalOnly: true, access: { operate: false, extend: false, viewCost: false } };
      ctx.store.setDoc(DOC, [created, ...requests(ctx.store)]);
      return new MockResponse(201, view(created, me), { ETag: '"1"' });
    }) },
    { method: 'POST', path: `${base}/requests/:requestId/actions/:action`, operationId: 'updateSandboxLifecycle', handle: wrap((req, ctx) => {
      const action = req.params['action'] as SandboxLifecycleAction;
      const role = action === 'extend' || action === 'expire' || action === 'reclaim' || action === 'claim' || action === 'mark-failed' || action === 'retry' || action === 'day0-check' ? ['OPS'] : [];
      const me = caller(req, access, action === 'extend' || action === 'expire' || action === 'reclaim' ? 'DS-SBX-03' : 'DS-SBX-02', role);
      const row = requests(ctx.store).find((r) => r.id === req.params['requestId']);
      if (!row) throw new Refusal(404, 'NOT-FOUND', 'Sandbox request not found.');
      version(req, row);
      const body = (req.body ?? {}) as { note?: string; days?: number; readinessKey?: string; passed?: boolean };
      let status = row.status;
      let expiresAt = row.expiresAt;
      let requestedDays = row.requestedDays;
      let readiness: readonly Day0Check[] = row.readiness;
      switch (action) {
        case 'claim':
          if (status !== 'requested' && status !== 'queued') throw new Refusal(409, 'LIFECYCLE-STATE', 'Only a new request can be claimed.');
          status = 'in-progress'; break;
        case 'mark-failed':
          if (status !== 'in-progress') throw new Refusal(409, 'LIFECYCLE-STATE', 'Only active internal work can be marked failed.');
          status = 'failed'; break;
        case 'retry':
          if (status !== 'failed') throw new Refusal(409, 'LIFECYCLE-STATE', 'Retry is available only after an internal failure is recorded.');
          status = 'in-progress'; break;
        case 'extend': {
          if (!['ready', 'awaiting-readiness'].includes(status)) throw new Refusal(409, 'LIFECYCLE-STATE', 'Only active workspaces can be extended.');
          if (row.requestedDays >= 90) throw new Refusal(422, 'EXTENSION-LIMIT', 'Lifetime is already at the 90-day cap.');
          const days = Math.min(30, Math.max(1, Math.round(body.days ?? 30)), 90 - row.requestedDays);
          if (days < 1) throw new Refusal(422, 'EXTENSION-LIMIT', 'Lifetime is already at the 90-day cap.');
          expiresAt = new Date(new Date(expiresAt).getTime() + days * 86400000).toISOString();
          requestedDays += days;
          break;
        }
        case 'expire':
          if (status === 'reclaimed') throw new Refusal(409, 'LIFECYCLE-STATE', 'A reclaimed workspace cannot be expired.');
          status = 'expired'; break;
        case 'reclaim':
          if (status !== 'expired' && status !== 'failed') throw new Refusal(409, 'LIFECYCLE-STATE', 'Reclaim follows expiry or failed internal setup.');
          status = 'reclaimed'; break;
        case 'day0-check': {
          const item = CHECKS.find((check) => check.key === body.readinessKey);
          if (!item || typeof body.passed !== 'boolean') throw new Refusal(422, 'READINESS-INPUT', 'Choose a checklist item and record pass or gap.');
          readiness = [...row.readiness.filter((c) => c.key !== item.key), { ...item, passed: body.passed, checkedAt: now().toISOString(), checkedBy: me.name, note: body.note?.trim() }];
          status = day0ReadinessComplete(readiness) ? 'ready' : 'awaiting-readiness';
          break;
        }
        default: throw new Refusal(422, 'ACTION-UNKNOWN', 'That lifecycle action is not supported.');
      }
      const updated = { ...row, version: row.version + 1, status, expiresAt, requestedDays, readiness, lifecycleNote: body.note?.trim() || row.lifecycleNote };
      ctx.store.setDoc(DOC, requests(ctx.store).map((r) => r.id === row.id ? updated : r));
      return new MockResponse(200, view(updated, me), { ETag: `"${updated.version}"` });
    }) },
  ];
}
