import { DS_SCREENS } from '../policy/policy.generated';
import { DS_CONSOLE_AREAS, areaCapabilitiesFor, inMenu, taskOn, tasksIn } from './consoles';
import { buildNav } from '../shell/nav.config';
import { DS_CAPABILITIES, DsCapability } from './capabilities';
import { capabilitiesOf, dsUser } from './mock/session.seed';

/** Every Work or Review screen a persona holds on the studio rail (the menu rule). */
const menu = (persona: string) =>
  DS_SCREENS.filter((s) => DS_CONSOLE_AREAS.some((a) => a.console === s.console) && inMenu(taskOn(s, [persona])));

describe('persona menus and console access', () => {
  it('lists only Work and Review screens: the functional lead has 9, all in the studio', () => {
    expect(menu('FNL').length).toBe(9);
  });

  it('puts the seller on 17 studio screens, the partner deals they review included (20 with the 3 room screens they work)', () => {
    expect(menu('SEL').length).toBe(17);
  });

  it('keeps Read screens out of the menu but open by link', () => {
    const readOnly = DS_SCREENS.find((s) => s.screenId === 'DS-BID-07')!;
    expect(taskOn(readOnly, ['FNL'])?.mode).toBe('read');
    expect(inMenu(taskOn(readOnly, ['FNL']))).toBe(false);
    expect(tasksIn('C04', ['FNL']).some((t) => t.screenId === 'DS-BID-07')).toBe(true);
    expect(tasksIn('C04', ['FNL'], true).some((t) => t.screenId === 'DS-BID-07')).toBe(false);
  });

  it('shows a console on the rail only where the persona works or reviews', () => {
    expect(areaCapabilitiesFor('BUH')).toEqual(['area.home', 'area.seller', 'area.desk']);
    // The final approver reads the bid screens but works the room approval and the final sign-off.
    expect(areaCapabilitiesFor('FAP')).toContain('area.presales');
    expect(areaCapabilitiesFor('FAP')).toContain('area.studio');
  });

  it('builds the rail from capabilities, each console with its menu screens as sections', () => {
    const caps = new Set(capabilitiesOf(dsUser('DS-U-FNL').grants[0]) as string[]);
    const nav = buildNav((c: DsCapability) => caps.has(c), ['FNL']);
    expect(nav.map((n) => n.id)).toEqual(['home', 'seller', 'presales']);
    // The meeting screens sit in the Seller workspace; the functional lead works their notes and actions there.
    expect(nav.find((n) => n.id === 'seller')!.children!.map((c) => c.id)).toEqual(['DS-MTG-01', 'DS-MTG-02', 'DS-MTG-03']);
    expect(nav.find((n) => n.id === 'presales')!.children!.map((c) => c.id)).toEqual(['DS-BID-03', 'DS-BID-04', 'DS-BID-05', 'DS-BID-06', 'DS-BID-10', 'DS-BID-13']);
  });

  it('gives every internal persona at least one console', () => {
    for (const code of DS_CAPABILITIES.filter((c) => c.startsWith('persona.')).map((c) => c.slice(8))) {
      expect(areaCapabilitiesFor(code).length).toBeGreaterThan(1);
    }
  });
});
