/**
 * The capability codes the deal room understands (scaffold, 8 Dec 2026). The server grants them per guest; the UI
 * only hides what is not granted. Declared to @wc/core with `provideWcCapabilities(DR_CAPABILITIES)`.
 *
 * - `area.*`     one per section of the room on the rail, plus Home (the room's own page).
 * - `persona.*`  the buying-team role the guest was invited as (scope pack: PBE, PSP, PIT, PPR).
 * - `scope.room` a guest's grant is always one room.
 */
export const DR_CAPABILITIES = [
  'area.home',
  'area.fit',
  'area.technical',
  'area.proposal',
  'area.conversation',
  'persona.PBE',
  'persona.PSP',
  'persona.PIT',
  'persona.PPR',
  'scope.room',
] as const;

export type DrCapability = (typeof DR_CAPABILITIES)[number];
export type DrAreaCapability = Extract<DrCapability, `area.${string}`>;
