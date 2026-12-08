import { DR_PERSONAS, DR_SCREENS } from '../policy/policy.generated';
import { GUEST_ROLES, GUEST_SCREENS, ROOM_PERSONAS, ROOM_SCREENS } from './guest-copy';

/** Words a buying team must never read on a room page: our own vocabulary, or talk about them in the third person. */
const INTERNAL = /\b(prospect|persona|spatial|graph|grounded|provisioning|presets?|dependencies|upsell|renewal|their|them|they)\b/i;
const GUESTS = new Set(['PBE', 'PSP', 'PIT', 'PPR', 'EXC']);

describe('guest wording in the deal room', () => {
  it('has wording for every room screen and for every guest who opens it, so access is never lost', () => {
    for (const s of DR_SCREENS) {
      expect(GUEST_SCREENS[s.screenId], s.screenId).toBeDefined();
      for (const code of Object.keys(s.personas).filter((c) => GUESTS.has(c))) {
        expect(GUEST_SCREENS[s.screenId].purposes[code], `${s.screenId} ${code}`).toBeTruthy();
      }
    }
    for (const p of DR_PERSONAS) expect(GUEST_ROLES[p.code], p.code).toBeDefined();
  });

  it('shows no internal vocabulary and no third person', () => {
    const texts = [
      ...ROOM_SCREENS.flatMap((s) => [s.title, ...Object.values(s.personas).map((p) => p.purpose)]),
      ...ROOM_PERSONAS.flatMap((p) => [p.title, p.does]),
    ];
    for (const t of texts) expect(INTERNAL.test(t), t).toBe(false);
  });

  it('keeps the modes from the scope pack and drops our own people from room screens', () => {
    const questions = ROOM_SCREENS.find((s) => s.screenId === 'DR-ROOM-09')!;
    expect(Object.keys(questions.personas).sort()).toEqual(['PBE', 'PIT', 'PPR', 'PSP']);
    expect(questions.personas['PBE'].mode).toBe(DR_SCREENS.find((s) => s.screenId === 'DR-ROOM-09')!.personas['PBE'].mode);
  });
});
