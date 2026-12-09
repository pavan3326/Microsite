import { DEMO_AREAS, DEMO_PEOPLE } from '../auth/demo-directory';
import { DS_CAPABILITIES } from '../capabilities';
import { DS_PERSONAS } from '../../policy/policy.generated';
import { DS_USERS, demoSession } from './session.seed';

/** The demo directory (sign-in side) and the seed users (server side) must describe the same people. */
describe('demo people: directory and seed agree', () => {
  it('has one person per Studio persona of the scope pack (22 staff and the partner), 23 in all', () => {
    expect(DEMO_PEOPLE.length).toBe(23);
    expect(DEMO_PEOPLE.map((p) => p.persona).sort()).toEqual(DS_PERSONAS.map((p) => p.code).sort());
  });

  it('has one seed user per directory person, with the same key, name and title', () => {
    expect(DS_USERS.map((u) => u.id).sort()).toEqual(DEMO_PEOPLE.map((p) => p.userId).sort());
    for (const p of DEMO_PEOPLE) {
      const u = DS_USERS.find((x) => x.id === p.userId)!;
      expect([u.demoKey, u.name, u.jobTitle]).toEqual([p.key, p.name, p.jobTitle]);
    }
  });

  it('gives every person a unique username and a place on the picker', () => {
    expect(new Set(DEMO_PEOPLE.map((p) => p.username)).size).toBe(DEMO_PEOPLE.length);
    for (const p of DEMO_PEOPLE) expect(DEMO_AREAS).toContain(p.area);
  });

  it('grants each role exactly one persona and one scope, all declared capabilities', () => {
    for (const p of DEMO_PEOPLE) {
      const caps = demoSession(p.userId).capabilities;
      expect(caps.filter((c) => c.startsWith('persona.'))).toEqual([`persona.${p.persona}`]);
      expect(caps.filter((c) => c.startsWith('scope.')).length).toBe(1);
      for (const c of caps) expect(DS_CAPABILITIES as readonly string[]).toContain(c);
      expect(caps).toContain('area.home');
    }
  });

  it('names the role and its scope in the session', () => {
    const s = demoSession('DS-U-RGO');
    expect(s.activeRole).toBe('Regional owner');
    expect(s.user.officeName).toBe('Middle East');
    expect(s.capabilities).toContain('scope.region');
  });
});
