/**
 * DS-BID-11 submission check, read as the bank, final sign-off and export (`contracts/submission.yaml`; the service is
 * app/api, SubmissionController and SubmissionService). Shapes follow the server exactly:
 * - lower-case statuses and codes; people as `{ login, name }`; money as `{ amount: "25200.00", currency: "GBP" }`;
 *   scores as decimal strings (`"4.33"`);
 * - a field this person may not see is left out, not sent as null (`blockingLinesByHolder`, `exposure`,
 *   `finalSignOff`). A missing number is missing, never zero.
 */
import type { WcFieldAccessMap } from '@wc/core';
import type { Money, Person } from '../bid/bid.models';

export type SubmissionCheckCode = 'allLoaded' | 'answeredApproved' | 'noNameOrClaim' | 'datedHaveRelease' | 'pricedHaveDays' | 'partnerHaveCost';

/** Why a line still blocks submission: the first thing in the approval rule's order, then where it sits. */
export type BlockReason = 'no_answer' | 'name' | 'claim' | 'no_fit' | 'no_days' | 'no_release' | 'signoff' | 'returned' | 'changed' | 'to_approve';

export interface SubmissionCheckItem {
  readonly code: SubmissionCheckCode;
  readonly ok: boolean;
  /** Lines that fail it (for allLoaded, RFP lines not loaded yet). */
  readonly count: number;
  /** The failing lines, oldest first. Empty for allLoaded. */
  readonly lines: readonly string[];
}

export interface BlockingLine {
  readonly ref: string;
  readonly section: string;
  /** The section's title as the bank wrote it; absent when the section has none. */
  readonly sectionName?: string;
  readonly status: string;
  readonly since?: string;
  readonly why: BlockReason;
}

/** Lines one person holds, oldest first. `holder` is absent when nobody holds them yet. */
export interface HolderGroup {
  readonly holder?: Person;
  readonly count: number;
  readonly oldestSince?: string;
  readonly lines: readonly BlockingLine[];
}

export interface SubmissionProgress {
  readonly total: number;
  readonly loaded: number;
  readonly notLoaded: number;
  readonly approved: number;
  readonly signoff: number;
  readonly returned: number;
  readonly inWork: number;
}

export interface SubmissionScore {
  /** Average over approved lines, two decimals; absent when no approved line scores. */
  readonly current?: string;
  readonly scored: number;
  /** If every line with a fit went as drafted. */
  readonly projected?: string;
  readonly withFit: number;
  /** The top of the bank's scale. */
  readonly outOf?: string;
}

/** Days and money the response commits us to (commercial view; left out for roles without the grid totals). */
export interface SubmissionExposure {
  readonly pricedLines: number;
  readonly pricedWithoutDays: number;
  readonly days?: string;
  readonly cost?: Money;
  readonly datedLines: number;
  readonly partnerLines: number;
  readonly partnerWithoutCost: number;
  readonly partnerCost?: Money;
}

export interface SubmissionDecision {
  readonly decision: 'approve' | 'return';
  readonly note?: string;
  readonly by: Person;
  readonly at: string;
  readonly linesLocked?: number;
}

export interface FinalSignOff {
  readonly finalApprover?: Person;
  readonly latest?: SubmissionDecision;
  /** Newest first. */
  readonly history: readonly SubmissionDecision[];
}

export interface SubmissionAction {
  readonly ok: boolean;
  /** Why not, as written. */
  readonly reason?: string;
}

export interface Submission {
  readonly ref: string;
  readonly title: string;
  readonly status: 'open' | 'submitted' | 'locked' | 'withdrawn';
  readonly version: number;
  readonly dueAt?: string;
  readonly ready: boolean;
  readonly progress: SubmissionProgress;
  /** Left out for roles that do not read our answers (the bank's score comes from our fits). */
  readonly score?: SubmissionScore;
  readonly checks: readonly SubmissionCheckItem[];
  readonly blockingLinesByHolder?: readonly HolderGroup[];
  readonly exposure?: SubmissionExposure;
  readonly finalSignOff?: FinalSignOff;
  readonly actions: {
    readonly approve: SubmissionAction;
    readonly return: SubmissionAction;
    readonly export: SubmissionAction;
    readonly bankView: SubmissionAction;
  };
  readonly access: WcFieldAccessMap;
}

/** One line as the bank receives it. */
export interface BankLine {
  readonly ref: string;
  readonly priority?: string;
  readonly requirement: string;
  readonly bankCode?: string;
  readonly codeLabel?: string;
  readonly score?: number;
  readonly answer?: string;
  readonly approved: boolean;
  /** Text that must not go out: another client's name, or a claim beyond the source. */
  readonly warning?: 'name' | 'claim';
  readonly mark?: string;
}

export interface BankSection {
  readonly code: string;
  readonly name: string;
  readonly totalLines?: number;
  readonly lines: readonly BankLine[];
}

export interface BankView {
  readonly ref: string;
  readonly bank: string;
  readonly scale: string;
  readonly status: string;
  readonly loaded: number;
  readonly approved: number;
  readonly totalLines?: number;
  readonly codes: readonly { readonly code: string; readonly label: string; readonly score: number }[];
  readonly sections: readonly BankSection[];
}

export interface SubmissionDecisionBody {
  readonly note?: string;
}

/** The exported file, with its name from Content-Disposition. */
export interface SubmissionExport {
  readonly blob: Blob;
  readonly fileName: string;
  readonly bankLayout: boolean;
}
