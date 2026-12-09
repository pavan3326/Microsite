import { DR_PERSONAS, DR_SCREENS, DsPersona, DsScreen } from '../policy/policy.generated';

/**
 * What the buying team reads. The scope pack names screens and purposes for us ("Spatial graph views", "See their
 * sandbox being built"); a guest must never see that vocabulary, or read about themselves in the third person. This
 * file holds the guest-facing wording for every room screen and guest role, in the second person, and the room app
 * shows it in place of the generated text. Screen access and modes still come from the scope pack unchanged.
 *
 * A screen or role added to the scope pack without wording here fails the unit test, so nothing internal slips onto a
 * guest page. Written 8 Dec 2026 for the scaffold; the copy is ours to refine with the room design.
 */
export const GUEST_ROLES: Readonly<Record<string, { readonly title: string; readonly does: string }>> = {
  PBE: { title: 'Business evaluator', does: 'You check the fit, pick features and try the sandbox' },
  PSP: { title: 'Sponsor', does: 'You read the summary, the plan and the proposal, and decide' },
  PIT: { title: 'IT and security', does: 'You choose the hosting and check security and data residency' },
  PPR: { title: 'Procurement', does: 'You check the submission is complete and on time' },
};

export const GUEST_SCREENS: Readonly<Record<string, { readonly title: string; readonly purposes: Readonly<Record<string, string>> }>> = {
  'DR-ROOM-01': {
    title: 'Room home',
    purposes: {
      PBE: 'See what we understood about you, and the next step',
      PSP: 'See the summary, the plan and your team',
      PIT: 'Find the technical pages',
      PPR: 'Find the proposal and documents',
    },
  },
  'DR-ROOM-02': {
    title: 'How it works',
    purposes: { PBE: 'See how it works for a business like yours', PSP: 'Skim the journeys that matter to you' },
  },
  'DR-ROOM-03': { title: 'Capability map', purposes: { PBE: 'Explore what the platform covers' } },
  'DR-ROOM-04': {
    title: 'Your requirements and our fit',
    purposes: {
      PBE: 'See each of your requirements with our fit, in your own scoring',
      PIT: 'See the technical requirements',
      PSP: 'See the overall fit',
    },
  },
  'DR-ROOM-05': {
    title: 'Choose features',
    purposes: { PBE: 'Pick features and see the scope change', PSP: 'See what has been picked' },
  },
  'DR-ROOM-06': { title: 'Your brand', purposes: { PBE: 'Set your brand colours or logo' } },
  'DR-ROOM-07': {
    title: 'Hosting and estimate',
    purposes: { PIT: 'Choose hosting, region and scale, and see the estimate', PSP: 'See the choice and its cost' },
  },
  'DR-ROOM-08': {
    title: 'Documents',
    purposes: { PIT: 'Accept the NDA and download the security pack', PPR: 'Get the submission documents' },
  },
  'DR-ROOM-09': {
    title: 'Questions',
    purposes: { PBE: 'Ask us anything', PIT: 'Ask us anything', PSP: 'Ask us anything', PPR: 'Ask us anything' },
  },
  'DR-ROOM-10': {
    title: 'Plan together',
    purposes: { PSP: 'Agree the plan and tick off steps', PBE: 'See what comes next' },
  },
  'DR-ROOM-11': {
    title: 'Proposal',
    purposes: {
      PSP: 'Compare versions, ask for a change, accept',
      PPR: 'Check the terms and how long the offer stands',
      PIT: 'See the infrastructure and its cost once we share it',
    },
  },
  'DR-ROOM-12': {
    title: 'Your sandbox setup',
    purposes: { PBE: 'Watch your sandbox being built', PIT: 'See which systems and data your sandbox will hold' },
  },
  'DR-ROOM-13': {
    title: 'Try the sandbox',
    purposes: { PBE: 'Use the sandbox the way your team would', PIT: 'Try it from the technical side' },
  },
  'DR-ROOM-14': { title: 'Getting you live', purposes: { EXC: 'Follow your deployment' } },
  'DR-ROOM-15': { title: 'Your platform', purposes: { EXC: 'See release notes, usage and what to add next' } },
};

/** The room's screens with guest wording. Purposes for our own people on a room screen are dropped: guests never see them. */
export const ROOM_SCREENS: readonly DsScreen[] = DR_SCREENS.map((s) => {
  const copy = GUEST_SCREENS[s.screenId];
  const personas = Object.fromEntries(
    Object.entries(s.personas)
      .filter(([code]) => copy?.purposes[code] !== undefined)
      .map(([code, p]) => [code, { mode: p.mode, purpose: copy!.purposes[code] }]),
  );
  // The menu label from the screen policy (MENU in the scope pack) once policy:gen carries it; the guest copy until then.
  const menu = (s as DsScreen & { readonly menu?: string }).menu;
  return { ...s, title: menu ?? copy?.title ?? s.screenId, summary: copy?.title ?? s.screenId, personas };
});

/** The guest roles with guest wording. */
export const ROOM_PERSONAS: readonly DsPersona[] = DR_PERSONAS.map((p) => ({
  ...p,
  title: GUEST_ROLES[p.code]?.title ?? p.code,
  does: GUEST_ROLES[p.code]?.does ?? '',
}));
