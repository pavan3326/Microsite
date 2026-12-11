/**
 * The capability codes Deal Studio understands (scaffold, 8 Dec 2026; the house pattern: each rail area behind its own
 * capability). The server grants them per role; the UI only hides what is not granted, and every API checks the same
 * capability itself. Declared to @wc/core with `provideWcCapabilities(DS_CAPABILITIES)`, so a code outside this list
 * is ignored.
 *
 * Three kinds:
 * - `area.*`     one per console on the rail (C02-C09, C11) plus Home.
 * - `persona.*`  the persona the role acts as. Field policy reads these (`WcFieldPolicyScope`); screens never do.
 * - `scope.*`    where the role is granted: everywhere (global), a business unit, a product line or a region. Exactly one per role.
 */
export const DS_CAPABILITIES = [
  // Rail areas
  'area.home',
  'area.seller',
  'area.studio',
  'area.presales',
  'area.desk',
  'area.leadership',
  'area.sandbox',
  'area.knowledge',
  'area.enablement',
  'area.partner',
  'area.admin',
  // Personas (scope/data/masters.py, internal side)
  'persona.SEL',
  'persona.FNL',
  'persona.TEC',
  'persona.PRV',
  'persona.BID',
  'persona.COM',
  'persona.SIZ',
  'persona.LEG',
  'persona.FAP',
  'persona.BUH',
  'persona.PLA',
  'persona.CED',
  'persona.PLP',
  'persona.CMO',
  'persona.SBO',
  'persona.RGO',
  'persona.SOP',
  'persona.OPS',
  'persona.ADM',
  'persona.SEC',
  'persona.ENB',
  'persona.MKT',
  // The partner (9 Dec 2026): works the partner portal (DS-PTR-01).
  'persona.PAR',
  // Grant scope (platform roles are granted globally, as the service grants them)
  'scope.global',
  'scope.businessUnit',
  'scope.productLine',
  'scope.region',
] as const;

export type DsCapability = (typeof DS_CAPABILITIES)[number];
export type DsAreaCapability = Extract<DsCapability, `area.${string}`>;
