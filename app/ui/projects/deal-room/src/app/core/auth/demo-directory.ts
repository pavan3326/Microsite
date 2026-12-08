import { ROOM_PERSONAS } from '../guest-copy';

/**
 * The deal room's demo guests: the four buying-team roles of the scope pack (PBE, PSP, PIT, PPR), all invited to one
 * demo room. In production a guest arrives by an invite link that names their role; this picker stands in for it.
 * Illustrative people at a fictional bank (the sample bid's), no real persons. Removed with the demo provider.
 */
export type DemoArea = 'buyingTeam';

export interface DemoPerson {
  readonly key: string;
  readonly userId: string;
  readonly username: string;
  readonly name: string;
  readonly jobTitle: string;
  readonly persona: string;
  readonly does: string;
  readonly area: DemoArea | null;
  readonly home: string;
}

export const DEMO_PASSWORD = 'deal-room-demo';

/** The one demo room every guest is bound to. */
export const DEMO_ROOM = { id: 'ROOM-1001', name: 'Ashcombe & Hale, wealth platform replacement' } as const;

const NAMES: Record<string, string> = {
  PBE: 'Harriet Cole',
  PSP: 'Jonathan Reeve',
  PIT: 'Priyanka Shah',
  PPR: 'Martin Doyle',
};

export const DEMO_PEOPLE: readonly DemoPerson[] = ROOM_PERSONAS.map((p) => {
  const name = NAMES[p.code] ?? p.title;
  return {
    key: p.code.toLowerCase(),
    userId: `DR-G-${p.code}`,
    username: name.toLowerCase().replace(/[^a-z ]/g, '').replace(/ +/g, '.'),
    name,
    jobTitle: p.title,
    persona: p.code,
    does: p.does,
    area: 'buyingTeam',
    home: '/home',
  };
});

export const DEMO_AREAS: readonly DemoArea[] = ['buyingTeam'];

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
