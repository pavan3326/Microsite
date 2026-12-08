import { InjectionToken, Provider } from '@angular/core';

/**
 * Capability codes. The backend grants them per role (the `session` contract returns the granted
 * list); the UI uses them only for presentation (Engineering Guide §5 "Tenancy and entitlement").
 *
 * A capability the user lacks is HIDDEN (catalogue §0.5, 04 NV-11). A state- or lifecycle-locked
 * action is a different thing: it is shown disabled with its reason, and is not modelled here.
 */
export const WC_CAPABILITIES = [
  // Rail areas (PP-GLB-01)
  'area.today',
  'area.clients',
  'area.newBusiness',
  'area.meetings',
  'area.adviceWork',
  'area.resources',
  'area.myPractice',
  // Sections that are role-restricted
  'adviceWork.supervision',
  'adviceWork.reassessmentCases',
  'myPractice.standing',
  'myPractice.remuneration',
  'myPractice.assistantHistory',
  // WS-04/05: own book transitions (Clients) and own readiness to advise (My practice)
  'clients.transitions',
  'myPractice.readiness',
  // Global elements
  'assistant.use',
  'search.households',
  'search.onboardingCases',
  'search.leads',
  'notifications.view',
  // Quick create (PP-GLB-03)
  'create.enquiry',
  'create.lead',
  'create.task',
  'create.note',
  'create.meeting',
  // Record work
  'records.edit',
  'queues.act',
] as const;

export type WcCapability = (typeof WC_CAPABILITIES)[number];

export function isWcCapability(value: string): value is WcCapability {
  return (WC_CAPABILITIES as readonly string[]).includes(value);
}

/**
 * Any capability code. The list above is the WealthConnect Partner portal's; every other application
 * declares its own list through `provideWcCapabilities()` and types its own codes (eMACH PMS, 6 Oct 2026).
 * The guards, `*wcCan` and `WcEntitlementService` accept any code.
 */
export type WcCapabilityCode = WcCapability | (string & {});

/**
 * The capability codes the running application understands. A code the server grants but the application
 * does not declare is ignored. Default: the Partner portal list, so WealthConnect needs no change.
 */
export const WC_APP_CAPABILITIES = new InjectionToken<readonly string[]>('WC_APP_CAPABILITIES', {
  providedIn: 'root',
  factory: () => WC_CAPABILITIES,
});

/** Declares the application's own capability list (each eMACH PMS application provides one). */
export function provideWcCapabilities(capabilities: readonly string[]): Provider {
  return { provide: WC_APP_CAPABILITIES, useValue: capabilities };
}
