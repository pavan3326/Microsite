import { DEMO_PEOPLE, DEMO_ROOM } from '../auth/demo-directory';
import { DR_CAPABILITIES } from '../capabilities';
import { DR_AREAS, inMenu, screenById, taskOn, tasksIn } from '../consoles';
import { buildNav } from '../../shell/nav.config';
import { DR_GUESTS, demoSession } from './session.seed';

describe('deal room guests', () => {
  it('has the four buying-team roles, all bound to the one demo room', () => {
    expect(DEMO_PEOPLE.map((p) => p.persona).sort()).toEqual(['PBE', 'PIT', 'PPR', 'PSP']);
    for (const g of DR_GUESTS) expect(g.roomId).toBe(DEMO_ROOM.id);
    for (const p of DEMO_PEOPLE) expect(demoSession(p.userId).user.officeName).toBe(DEMO_ROOM.name);
  });

  it('grants one persona, the room scope and only declared capabilities', () => {
    for (const p of DEMO_PEOPLE) {
      const caps = demoSession(p.userId).capabilities;
      expect(caps.filter((c) => c.startsWith('persona.'))).toEqual([`persona.${p.persona}`]);
      expect(caps).toContain('scope.room');
      expect(caps).toContain('area.home');
      for (const c of caps) expect(DR_CAPABILITIES as readonly string[]).toContain(c);
    }
  });

  it('puts only built Work pages in a guest menu: the business evaluator has 2, procurement 1', () => {
    const menu = (persona: string) => DR_AREAS.flatMap((a) => tasksIn(a, [persona], true)).map((t) => t.screenId);
    expect(menu('PBE')).toEqual(['DR-ROOM-05', 'DR-ROOM-09']);
    expect(menu('PPR')).toEqual(['DR-ROOM-09']);
  });

  it('never offers a page that is not built yet: no menu entry, card or tab for any guest', () => {
    const offered = new Set(DEMO_PEOPLE.flatMap((p) => DR_AREAS.flatMap((a) => tasksIn(a, [p.persona]).map((t) => t.screenId))));
    for (const id of ['DR-ROOM-03', 'DR-ROOM-06', 'DR-ROOM-07', 'DR-ROOM-08', 'DR-ROOM-11', 'DR-ROOM-12', 'DR-ROOM-13']) {
      expect(offered.has(id)).toBe(false);
    }
  });

  it('builds the rail per guest: procurement sees Home and Questions only, IT no technical section until one is built', () => {
    const rail = (p: string) => {
      const caps = new Set<string>(demoSession(`DR-G-${p}`).capabilities);
      return buildNav((c) => caps.has(c), [p]);
    };
    expect(rail('PPR').map((n) => [n.id, n.label])).toEqual([['home', 'nav.area.home'], ['conversation', 'nav.area.conversation']]);
    expect(rail('PIT').map((n) => n.id)).not.toContain('technical');
    expect(rail('PIT').every((n) => n.label === `nav.area.${n.id}`)).toBe(true);
  });

  it('opens a Read page by link but keeps it off the menu', () => {
    const fit = screenById('DR-ROOM-04')!;
    expect(taskOn(fit, ['PSP'])?.mode).toBe('read');
    expect(inMenu(taskOn(fit, ['PSP']))).toBe(false);
  });
});
