import { DS_PERSONAS, DS_SCREENS } from '../../policy/policy.generated';
import { DEMO_PEOPLE, demoPersonById } from '../auth/demo-directory';
import type { DsCapability } from '../capabilities';
import { areaCapabilitiesFor } from '../consoles';
import { AppSession } from '../session/app-session';
import { ServiceGrant, ServiceScope, ServiceSession, fromServiceSession } from '../session/service-session';
import { BID_DEMO } from '@wc/api/lib/domains/bid/bid.seed';
import { MEETING_SEED } from '@wc/api/lib/domains/meeting/meeting.seed.generated';
import { adminSessionGrants } from '@wc/api/lib/domains/admin/admin.mock';
// The deal room's screens, generated from the same screen policy: staff such as the seller work some of them, and the
// service's session lists them with the Studio's. Read only to answer the session as the service does.
import { DR_SCREENS } from '../../../../../deal-room/src/app/policy/policy.generated';

/**
 * The server side of the demo people: what the stand-in's session answers for each user id, in the service's own
 * shape (`GET /api/ds/v1/session`, app/api SessionController): login, name and job title, the role codes, each role's
 * grant with its scope, the business date and the screens the roles reach. The web app adapts it to its house session
 * exactly as it adapts the live one (`fromServiceSession`), so both modes read the same.
 *
 * Grants sit where the service's demo data puts them (app/db/tools/generate_seed.py, 8 Dec 2026): a bid belongs to a
 * product line within a business unit, so line owners, sizing and the bid manager hold their role at the product line;
 * commercial, legal, the final approver and the business unit head at the business unit; the seller and the regional
 * owner at a region; platform roles everywhere (global). The sign-in side is `core/auth/demo-directory.ts`.
 */
export type DsScopeKind = 'global' | 'businessUnit' | 'productLine' | 'region';

export interface DsGrant {
  readonly persona: string;
  readonly scope: ServiceScope & { readonly kind: DsScopeKind };
}

export interface DsUser {
  readonly id: string;
  readonly demoKey: string;
  readonly login: string;
  readonly name: string;
  readonly firstName: string;
  readonly initials: string;
  readonly jobTitle: string;
  readonly grants: readonly DsGrant[];
}

// Scope names and codes as the service's demo data has them (DS_CFG_SCOPE).
const BU = { kind: 'businessUnit', code: 'WEALTH', name: 'Wealth business unit' } as const;
const LINE = { kind: 'productLine', code: 'EMACH_WEALTH', name: 'eMACH.ai Wealth', businessUnit: 'WEALTH' } as const;
const UK = { kind: 'region', code: 'UK', name: 'United Kingdom', businessUnit: 'WEALTH' } as const;
const ME = { kind: 'region', code: 'ME', name: 'Middle East', businessUnit: 'WEALTH' } as const;
const GLOBAL = { kind: 'global', name: 'Everything' } as const;

/** Persona -> the scope its demo role is granted at. */
const SCOPE_OF: Record<string, DsGrant['scope']> = {
  SEL: UK,
  FNL: LINE,
  TEC: LINE,
  PRV: LINE,
  SIZ: LINE,
  BID: LINE,
  COM: BU,
  LEG: BU,
  FAP: BU,
  BUH: BU,
  PLA: LINE,
  CED: LINE,
  PLP: LINE,
  CMO: LINE,
  SBO: LINE,
  RGO: ME,
  SOP: GLOBAL,
  OPS: GLOBAL,
  ADM: GLOBAL,
  SEC: GLOBAL,
  ENB: GLOBAL,
  MKT: GLOBAL,
};

/** Second roles, as the API's demo people hold them: the product reviewer also owns lines as a functional lead (D3). */
const EXTRA_GRANTS: Record<string, readonly DsGrant[]> = {
  PRV: [{ persona: 'FNL', scope: LINE }],
};

export const DS_USERS: readonly DsUser[] = DEMO_PEOPLE.map((p) => ({
  id: p.userId,
  demoKey: p.key,
  login: p.username,
  name: p.name,
  firstName: p.name.split(' ')[0],
  initials: p.name.split(' ').map((w) => w[0]).join('').slice(0, 2),
  jobTitle: p.jobTitle,
  grants: [{ persona: p.persona, scope: SCOPE_OF[p.persona] ?? BU }, ...(EXTRA_GRANTS[p.persona] ?? [])],
}));

/** The default person when a request carries no demo token (specs that boot without signing in): the bid manager. */
export const DEFAULT_DS_USER = 'DS-U-BID';

export function dsUser(userId: string): DsUser {
  const u = DS_USERS.find((x) => x.id === userId) ?? DS_USERS.find((x) => x.id === DEFAULT_DS_USER)!;
  // A grant approved or removed in the admin area takes effect on the next request, as the service reads grants each time.
  const changed = adminSessionGrants(u.login);
  return changed ? { ...u, grants: changed.map((g) => ({ persona: g.role, scope: g.scope as unknown as DsGrant['scope'] })) } : u;
}

/** A grant's role name, as the user menu shows it: the persona's title. */
export function roleName(grant: DsGrant): string {
  return DS_PERSONAS.find((p) => p.code === grant.persona)?.title ?? grant.persona;
}

/** The capabilities of one grant: its persona, its scope kind and the consoles that persona works in. */
export function capabilitiesOf(grant: DsGrant): DsCapability[] {
  return [`persona.${grant.persona}` as DsCapability, `scope.${grant.scope.kind}` as DsCapability, ...areaCapabilitiesFor(grant.persona)];
}

/**
 * The screens the roles reach, as SessionController lists them: Studio and deal-room screens, by screen, then role
 * (DS_CFG_SCREEN_ACCESS).
 */
function screensOf(roles: readonly string[]): ServiceSession['screens'] {
  const out: { screenId: string; scopeItem: string; role: string; mode: string; purpose: string }[] = [];
  for (const s of [...DS_SCREENS, ...DR_SCREENS]) {
    for (const r of roles) {
      const p = s.personas[r];
      if (p) out.push({ screenId: s.screenId, scopeItem: s.scopeId, role: r, mode: p.mode, purpose: p.purpose });
    }
  }
  const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  return out.sort((a, b) => cmp(a.screenId, b.screenId) || cmp(a.role, b.role));
}

/**
 * The session for a demo person in the service's shape. The job title is the one the service's demo data gives the
 * person (MEETING_SEED people come from the same generator); roles and grants are sorted by role code, as the service
 * reads them.
 */
export function serviceSession(userId: string = DEFAULT_DS_USER): ServiceSession {
  const u = dsUser(userId);
  const fromService = MEETING_SEED.people.find((p) => p.login === u.login);
  const grants: ServiceGrant[] = [...u.grants]
    .sort((a, b) => (a.persona < b.persona ? -1 : a.persona > b.persona ? 1 : 0))
    .map((g) => ({ role: g.persona, scope: { ...g.scope } }));
  const roles = [...new Set(grants.map((g) => g.role))];
  return {
    user: { login: u.login, name: u.name, jobTitle: fromService?.jobTitle ?? u.jobTitle },
    roles,
    grants,
    businessDate: BID_DEMO.businessDate,
    screens: screensOf(roles),
  };
}

/** The house session for a demo person, acting in one of their roles (their own persona's when none is named). */
export function demoSession(userId: string = DEFAULT_DS_USER, activeRole: string | null = null): AppSession {
  return fromServiceSession(serviceSession(userId), activeRole);
}

/** `?demoUser=` keys -> user ids. */
export const DEMO_USER_KEYS: Readonly<Record<string, string>> = Object.fromEntries(DS_USERS.map((u) => [u.demoKey, u.id]));

/** The demo person a user id names (for a spec that needs the login). */
export const loginOf = (userId: string): string | undefined => demoPersonById(userId)?.username;
