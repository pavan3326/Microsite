/**
 * Shared schemas — hand-kept identical to `contracts/_common.yaml`.
 */

/** Opaque identifier. */
export type Id = string;

/** ISO 8601 calendar date, `yyyy-MM-dd`. */
export type IsoDate = string;

/** ISO 8601 date-time with offset, e.g. `2026-09-29T08:40:00+01:00`. */
export type IsoDateTime = string;

/** Money is a decimal string with 2 dp and an ISO currency. Never a float (Engineering Guide §5). */
export interface Money {
  readonly amount: string;
  readonly currency: 'GBP' | string;
}

/** The valuation date a derived figure is true at. Every valuation-derived figure carries it (01 §8). */
export type AsAt = IsoDate;

/** A page of a list: `?q=&sort=&page=&size=` → this. */
export interface Page<T> {
  readonly items: readonly T[];
  readonly page: number;
  readonly size: number;
  readonly total: number;
  readonly asAt?: AsAt;
}

/** Who did what, when. On every record that is audited. */
export interface AuditStamp {
  readonly createdAt: IsoDateTime;
  readonly createdBy: Id;
  readonly updatedAt: IsoDateTime;
  readonly updatedBy: Id;
}

export interface ProblemFieldError {
  readonly field: string;
  /** The specification's validation id, e.g. `VAL-08`. */
  readonly code: string;
  readonly message: string;
  /** Optional values the message's wording takes, keyed by placeholder (PM Desk CR-ORD-03 / CR-DEP-04). */
  readonly params?: Readonly<Record<string, string>>;
}

/** RFC 9457 `application/problem+json`. */
export interface Problem {
  readonly type: string;
  readonly title: string;
  readonly status: number;
  readonly detail?: string;
  readonly instance?: string;
  readonly correlationId?: string;
  readonly errors?: readonly ProblemFieldError[];
}

// ------------------------------------------------------------------ shared enumerations (exact wording)
// eMACH PMS, 6 Oct 2026: the WealthConnect UK enumerations (roles, client types, lifecycle stages, risk levels,
// queues, onboarding and lead states) and the `gbp()` helper were removed with the UK domains.

export type Severity = 'Critical' | 'High' | 'Medium' | 'Low';

/** Decision WS-11 / I-03 (`_common.yaml` `ExportJob`): an asynchronous export. */
export type ExportJobState = 'Queued' | 'Running' | 'Complete' | 'Failed';

export interface ExportJob {
  readonly id: string;
  /** The export operation that created the job, e.g. `exportHoldings`. */
  readonly kind: string;
  readonly state: ExportJobState;
  readonly requestedBy: Id;
  readonly requestedAt: IsoDateTime;
  readonly finishedAt: IsoDateTime | null;
  readonly fileName: string | null;
  readonly rows: number | null;
  /** When Complete: `/records/export-jobs/{jobId}/file`. */
  readonly downloadUrl: string | null;
  readonly failureReason: string | null;
}
