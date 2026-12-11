import { DS_PERSONAS } from '../../policy/policy.generated';

/**
 * The demo sign-in directory (house wave 8 pattern): the people who can sign in to the Deal Studio demo, as an identity
 * provider would hold them (username, the user id the server knows them by). One person per internal persona of the
 * scope pack (scope/data/masters.py, 22 codes). Their roles, grant scope and capabilities stay on the server side
 * (`DS_USERS` in the mock seed); `session.seed.spec.ts` fails if the two drift apart.
 *
 * Illustrative people only: no real persons, no client names. The five bid people carry the names the sample bid uses
 * (design/options_workbench/shared/bid.js), so the bid numbers and the signed-in person line up. Removed with the demo
 * provider when single sign-on is integrated.
 */
export type DemoArea = 'pursuit' | 'leadership' | 'productLine' | 'platform' | 'partner';

export interface DemoPerson {
  /** The `?demoUser=` key: the persona code in lower case. */
  readonly key: string;
  readonly userId: string;
  readonly username: string;
  readonly name: string;
  readonly jobTitle: string;
  /** The persona code the person acts as. */
  readonly persona: string;
  /** What the persona does, from the scope pack. */
  readonly does: string;
  /** The picker's group; null = not on the picker (form and `?demoUser=` only). */
  readonly area: DemoArea | null;
  /** Where the person lands, as the router resolves "/". */
  readonly home: string;
}



const GROUP_AREA: Record<string, DemoArea> = {
  Pursuit: 'pursuit',
  Leadership: 'leadership',
  'Product line owner group': 'productLine',
  'Platform owners': 'platform',
  'Co-sell': 'partner',
};

/**
 * Persona code -> the illustrative person who holds it. All 23 (22 staff and the partner) carry the names and logins the API's demo sign-in knows
 * (app/db/tools/generate_seed.py DEMO_PEOPLE, SECURITY_OFFICER and MORE_DEMO_NAMES), so one person is one person on both
 * sides and every persona card signs in live. The security officer is Riya Shah, as the service has her.
 */
const NAMES: Record<string, string> = {
  SEL: 'Sam Okafor',
  FNL: 'Asha Rao',
  TEC: 'Li Wei',
  PRV: 'Daniel Mensah',
  BID: 'Tom Hale',
  COM: 'Sofia Costa',
  SIZ: 'Kenji Sato',
  LEG: 'Clara Novak',
  FAP: 'Jordan Lee',
  BUH: 'Elena Duarte',
  PLA: 'Omar Haddad',
  CED: 'Grace Lindqvist',
  PLP: 'Samuel Osei',
  CMO: 'Nadia Rahman',
  SBO: 'Lucas Moreau',
  RGO: 'Aisha Bello',
  SOP: 'Ben Carter',
  OPS: 'Ivan Kowalski',
  ADM: 'Casey Morgan',
  SEC: 'Riya Shah',
  ENB: 'Lena Varga',
  MKT: 'Paolo Ricci',
  // 9 Dec 2026: the partner portal (DS-PTR-01) had nobody who could sign in to it. Same person as the service's
  // demo partner (app/db/tools/generate_seed.py PARTNER_PEOPLE).
  PAR: 'Maya Fischer',
};

export const DEMO_PEOPLE: readonly DemoPerson[] = DS_PERSONAS.map((p) => {
  const name = NAMES[p.code] ?? p.title;
  return {
    key: p.code.toLowerCase(),
    userId: `DS-U-${p.code}`,
    username: name.toLowerCase().replace(/[^a-z ]/g, '').replace(/ +/g, '.'),
    name,
    jobTitle: p.title,
    persona: p.code,
    does: p.does,
    area: GROUP_AREA[p.group] ?? null,
    home: '/home',
  };
});

export const DEMO_AREAS: readonly DemoArea[] = ['pursuit', 'leadership', 'productLine', 'platform', 'partner'];

export function demoPersonByKey(key: string | null | undefined): DemoPerson | undefined {
  return key ? DEMO_PEOPLE.find((p) => p.key === key.toLowerCase()) : undefined;
}

export function demoPersonById(userId: string | null | undefined): DemoPerson | undefined {
  return userId ? DEMO_PEOPLE.find((p) => p.userId === userId) : undefined;
}

export function demoPersonByUsername(username: string): DemoPerson | undefined {
  const u = username.trim().toLowerCase();
  return DEMO_PEOPLE.find((p) => p.username === u);
}
