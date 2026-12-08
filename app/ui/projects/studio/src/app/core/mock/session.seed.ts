import { DS_PERSONAS } from '../../policy/policy.generated';
import { DEMO_PEOPLE } from '../auth/demo-directory';
import type { DsCapability } from '../capabilities';
import { areaCapabilitiesFor } from '../consoles';
import { AppSession } from '../session/app-session';
import { BID_DEMO } from '@wc/api/lib/domains/bid/bid.seed';

/**
 * The server side of the demo people (scaffold, 8 Dec 2026): what the session answers for each user id. Each person
 * holds one or more grants: a persona at a scope (a business unit, a product line or a region). The role acted in
 * decides the capabilities: the persona, its scope and the consoles its screens sit in (scope/data/screen_policy.py).
 * The sign-in side (username, picker group, start page) is `core/auth/demo-directory.ts`.
 */
export type DsScopeKind = 'businessUnit' | 'productLine' | 'region';

export interface DsGrant {
  readonly persona: string;
  readonly scope: { readonly kind: DsScopeKind; readonly name: string };
}

export interface DsUser {
  readonly id: string;
  readonly demoKey: string;
  readonly name: string;
  readonly firstName: string;
  readonly initials: string;
  readonly jobTitle: string;
  readonly grants: readonly DsGrant[];
}

// Scope names as the API's demo data names them (business unit WEALTH, product line EMACH_WEALTH, region UK).
const BU = { kind: 'businessUnit', name: 'Wealth business unit' } as const;
const LINE = { kind: 'productLine', name: 'eMACH.ai Wealth' } as const;
const PLATFORM = { kind: 'businessUnit', name: 'All business units' } as const;

/** Persona -> the scope its demo role is granted at. */
const SCOPE_OF: Record<string, DsGrant['scope']> = {
  SEL: { kind: 'region', name: 'United Kingdom' },
  FNL: LINE,
  TEC: LINE,
  PRV: LINE,
  SIZ: LINE,
  BID: BU,
  COM: BU,
  LEG: BU,
  FAP: BU,
  BUH: BU,
  PLA: LINE,
  CED: LINE,
  PLP: LINE,
  CMO: LINE,
  SBO: LINE,
  RGO: { kind: 'region', name: 'Middle East' },
  SOP: PLATFORM,
  OPS: PLATFORM,
  ADM: PLATFORM,
  SEC: PLATFORM,
  ENB: PLATFORM,
  MKT: PLATFORM,
};

/** Second roles, as the API's demo people hold them: the product reviewer also owns lines as a functional lead. */
const EXTRA_GRANTS: Record<string, readonly DsGrant[]> = {
  PRV: [{ persona: 'FNL', scope: LINE }],
};

export const DS_USERS: readonly DsUser[] = DEMO_PEOPLE.map((p) => ({
  id: p.userId,
  demoKey: p.key,
  name: p.name,
  firstName: p.name.split(' ')[0],
  initials: p.name.split(' ').map((w) => w[0]).join('').slice(0, 2),
  jobTitle: p.jobTitle,
  grants: [{ persona: p.persona, scope: SCOPE_OF[p.persona] ?? BU }, ...(EXTRA_GRANTS[p.persona] ?? [])],
}));

/** The default person when a request carries no demo token (specs that boot without signing in): the bid manager. */
export const DEFAULT_DS_USER = 'DS-U-BID';

export function dsUser(userId: string): DsUser {
  return DS_USERS.find((u) => u.id === userId) ?? DS_USERS.find((u) => u.id === DEFAULT_DS_USER)!;
}

/** A grant's role name, as the user menu shows it: the persona's title. */
export function roleName(grant: DsGrant): string {
  return DS_PERSONAS.find((p) => p.code === grant.persona)?.title ?? grant.persona;
}

/** The capabilities of one grant: its persona, its scope kind and the consoles that persona works in. */
export function capabilitiesOf(grant: DsGrant): DsCapability[] {
  return [`persona.${grant.persona}` as DsCapability, `scope.${grant.scope.kind}` as DsCapability, ...areaCapabilitiesFor(grant.persona)];
}

/** The session for a demo person, acting in one of their roles (the first when none is named or it is not theirs). */
export function demoSession(userId: string = DEFAULT_DS_USER, activeRole: string | null = null): AppSession {
  const u = dsUser(userId);
  const roles = u.grants.map(roleName);
  const index = Math.max(0, activeRole ? roles.indexOf(activeRole) : 0);
  const grant = u.grants[index];
  return {
    user: { id: u.id, name: u.name, firstName: u.firstName, initials: u.initials, jobTitle: u.jobTitle, officeId: `${grant.scope.kind}:${grant.scope.name}`, officeName: grant.scope.name, reportsTo: null },
    roles,
    activeRole: roles[index],
    capabilities: capabilitiesOf(grant),
    businessDate: BID_DEMO.businessDate,
    valuationAsAt: BID_DEMO.businessDate,
    clock: null,
  };
}

/** `?demoUser=` keys -> user ids. */
export const DEMO_USER_KEYS: Readonly<Record<string, string>> = Object.fromEntries(DS_USERS.map((u) => [u.demoKey, u.id]));
