/**
 * The bid domain as the API sends it (`contracts/deal-studio.yaml`; the service is app/api, BidController and
 * LineView). Shapes follow the server exactly:
 * - Fits travel as the labels the workbench shows (`Standard`, `Not supported`); statuses, flags, bands and origins
 *   in lower case; money as `{ amount: "25200.00", currency: "GBP" }`; people as `{ login, name }`.
 * - A field this person may not see is left out of the payload, not sent as null. So every field outside the
 *   structural ones is optional in these types: absent means hidden or not set.
 * - Each line carries `access` (field -> edit | read; an unlisted field is hidden), resolved for this person on this
 *   line, and `actions`, what they can do next and why not.
 */
import type { WcFieldAccessMap } from '@wc/core';

export type Fit = 'Standard' | 'Configure' | 'Extend' | 'Roadmap' | 'Partner' | 'Not supported';
export const FITS: readonly Fit[] = ['Standard', 'Configure', 'Extend', 'Roadmap', 'Partner', 'Not supported'];
export type LineStatus = 'drafted' | 'in_edit' | 'signoff' | 'returned' | 'approved' | 'changed' | 'locked';
export type LineFlag = 'costed' | 'partner' | 'dated' | 'nosource' | 'personal' | 'claim' | 'name' | 'changed' | 'returned' | 'downgrade';
export type Band = 'strong' | 'check' | 'none';
export type Origin = 'library' | 'ai' | 'person' | 'none';
export type BidStatus = 'open' | 'submitted' | 'closed';

export interface Person {
  readonly login: string;
  readonly name: string;
}

export interface Money {
  /** Decimal string, two places. */
  readonly amount: string;
  readonly currency: string;
}

/** listBids item. `account` and `stage` are field-policy fields (DS-BID-01) and may be absent. */
export interface BidSummary {
  readonly ref: string;
  readonly title: string;
  readonly account?: string;
  readonly stage?: string;
  readonly productLine: string;
  readonly release: string;
  readonly status: BidStatus;
  readonly dueAt?: string;
  readonly scale?: string;
  readonly totalLines: number;
  readonly version: number;
  readonly oppRef?: string | null;
}

export interface BidSection {
  readonly code: string;
  readonly name: string;
  readonly totalLines: number;
  readonly loadedLines: number;
  readonly approvedLines: number;
  readonly sectionOwner?: Person;
}

export interface BidSignOff {
  readonly productReviewer?: Person;
  readonly commercialReviewer?: Person;
  readonly finalApprover?: Person;
}

export interface Bid extends BidSummary {
  readonly sections: readonly BidSection[];
  readonly signOff: BidSignOff;
}

export interface BidScaleCode {
  readonly code: string;
  readonly label: string;
  readonly score: number;
  readonly moneyRule: 'none' | 'priced' | 'dated';
  readonly note?: string;
}

export interface BidScale {
  readonly codes: readonly BidScaleCode[];
  /** Our fit label -> the bank's code. */
  readonly ourFit: Readonly<Partial<Record<Fit, string>>>;
  readonly dayRate?: Money;
  /** Release -> its month (`R27.1` -> `Jun 2027`). */
  readonly releases: Readonly<Record<string, string>>;
}

export interface LineAction {
  readonly ok: boolean;
  /** `Approve`, `Sign off` or `Send for sign-off` when ok. */
  readonly label?: string;
  readonly outcome?: 'approved' | 'signoff';
  /** Why not, when not ok: shown as written. */
  readonly reason?: string;
  /**
   * Approve only. True when segregation of duties (D1) moved the sign-off away from this person: it is their own
   * line and someone else signs it.
   */
  readonly fourEyes?: boolean;
  /**
   * Approve only. The name of the person the step concerns: who the line goes to on "Send for sign-off", who it waits
   * on, or the reviewer signing it. Absent when no reviewer is involved.
   */
  readonly signer?: string;
}

export interface BidLine {
  readonly ref: string;
  readonly version: number;
  readonly status: LineStatus;
  readonly section?: { readonly code: string; readonly name: string };
  readonly priority?: string;
  readonly requirement?: string;
  readonly answer?: string;
  readonly fit?: Fit;
  readonly bankCode?: string;
  readonly score?: number;
  readonly downgradeReason?: { readonly from: Fit; readonly reason?: string };
  readonly source?: { readonly where?: string; readonly release?: string; readonly passage?: string };
  readonly band?: Band;
  readonly origin?: Origin;
  readonly costDays?: number;
  readonly costNote?: string;
  /** Days times the bid's day rate. */
  readonly cost?: Money;
  readonly promise?: { readonly release: string; readonly date?: string };
  readonly partnerCost?: Money & { readonly per?: string; readonly note?: string };
  readonly flags?: readonly LineFlag[];
  /** The other client's name the check found, with the `name` flag (follows the access of `flags`). */
  readonly nameFound?: string;
  readonly claim?: { readonly says: string; readonly source?: string; readonly fix?: string };
  readonly returnNote?: { readonly text: string; readonly by?: Person };
  /** Who the line waits on: the reviewer while it is with one, else its owner. */
  readonly holder?: Person;
  readonly since?: string;
  readonly owner?: Person;
  readonly approvedBy?: Person & { readonly on?: string };
  /** `reopen`: the person who approved the line may take the approval back while the bid is open. */
  readonly actions: { readonly approve: LineAction; readonly return: LineAction; readonly reopen?: LineAction };
  readonly access: WcFieldAccessMap;
}

/** updateLine body: only fields the person may edit on this line (its `access`). `version` may replace If-Match. */
export interface BidLineUpdate {
  readonly answer?: string | null;
  readonly fit?: Fit;
  /** Required with a fit change away from Extend, Roadmap or Partner. */
  readonly downgradeReason?: string;
  readonly costDays?: number | null;
  readonly costNote?: string | null;
  readonly promise?: { readonly release: string } | null;
  readonly partnerCost?: { readonly amount: string; readonly per?: string; readonly note?: string } | null;
  /** A login on the bid's team. */
  readonly owner?: string | { readonly login: string };
  readonly version?: number;
}

export interface BidLineReturn {
  readonly note: string;
}

/** bulkApproveLines body: each line with the version the person saw. */
export interface BulkApproveRequest {
  readonly lines: readonly { readonly ref: string; readonly version: number }[];
}

/** One line's result in a bulk approve: the line as it now is, or why it was refused. */
export interface BulkApproveItem {
  readonly ref: string;
  readonly ok: boolean;
  readonly status?: LineStatus;
  readonly line?: BidLine;
  /** The refusal's code (LINE-STATE, LINE-FOUR-EYES, VERSION-STALE, NOT-FOUND ...) and its text, as written. */
  readonly code?: string;
  readonly reason?: string;
}

export interface BulkApproveResult {
  readonly items: readonly BulkApproveItem[];
  readonly total: number;
  readonly approved: number;
  readonly refused: number;
}

/** reopenLine body: an optional note for the audit trail. */
export interface BidLineReopen {
  readonly note?: string;
}

/** A list response (`{ items, total }`; not paged). */
export interface BidList<T> {
  readonly items: readonly T[];
  readonly total: number;
}
