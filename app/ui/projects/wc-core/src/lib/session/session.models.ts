/**
 * A role name, in the session contract's exact wording. Each application has its own roles (eMACH PMS,
 * 6 Oct 2026: widened from the Partner portal union so the PMS applications can hold theirs).
 */
export type WcRole = string;

/** Roles that can use the WealthConnect Partner portal (catalogue §0.3). Exact contract wording. */
export const WC_ROLES: readonly WcRole[] = ['Adviser', 'Paraplanner', 'Supervisor'];

export type WcDensity = 'Comfortable' | 'Compact';

export interface WcSessionUser {
  readonly id: string;
  readonly name: string;
  readonly firstName: string;
  readonly initials: string;
  readonly officeId: string;
  readonly officeName: string;
}

/** The session as the front end holds it. Built from the `session` contract by the application. */
export interface WcSessionState {
  readonly user: WcSessionUser;
  readonly roles: readonly WcRole[];
  readonly activeRole: WcRole;
  /** Capability codes granted to the active role (see `WcCapability`). Server-authoritative. */
  readonly capabilities: readonly string[];
  /** Business date, ISO `yyyy-MM-dd`. */
  readonly businessDate: string;
  /** Valuations as-at date, ISO `yyyy-MM-dd`. */
  readonly valuationAsAt: string;
  /** Adviser ids whose books the user may see in the active role (own, supported or supervised). */
  readonly adviserScope: readonly string[];
  /**
   * The people the UI may need to name (the session contract's `directory`). Optional so older callers and
   * tests that build a state by hand still compile; `WcSessionService.personName` falls back to the id.
   */
  readonly directory?: readonly WcSessionPerson[];
}

export interface WcSessionPerson {
  readonly id: string;
  readonly name: string;
}
