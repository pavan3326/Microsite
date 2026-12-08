/**
 * The bid stand-in's stored rows: what the API keeps in its tables (DS_BID_BID, DS_BID_SECTION,
 * DS_BID_REQUIREMENT_LINE, DS_BID_LINE_FLAG), not what it sends. Codes are upper case as stored; people are logins.
 * The mock (bid.mock.ts) turns them into responses the way the API's LineView and BidService do.
 * Not part of the contract: screens use bid.models.ts.
 */
export interface PersonRef {
  readonly login: string;
  readonly name: string;
}

export interface SignoffRuleRecord {
  readonly flag: string;
  readonly signerKind: 'COMMERCIAL' | 'PRODUCT';
  readonly priority: number;
  readonly reason: string;
}

export interface BidRecord {
  readonly ref: string;
  readonly title: string;
  readonly account: string;
  readonly stage: string;
  readonly productLine: string;
  readonly release: string;
  readonly status: 'OPEN' | 'SUBMITTED' | 'CLOSED';
  readonly dueAt: string;
  readonly scaleName: string;
  readonly totalLines: number;
  readonly dayRate: string;
  readonly currency: string;
  readonly bidManager: string;
  readonly commercialSigner: string;
  readonly productSigner: string;
  readonly finalApprover: string;
  readonly team: readonly string[];
  readonly sections: readonly { readonly code: string; readonly name: string; readonly totalLines: number; readonly owner: string | null }[];
  readonly version: number;
}

export interface ScaleRecord {
  readonly codes: readonly { readonly code: string; readonly label: string; readonly score: number; readonly moneyRule: 'NONE' | 'PRICED' | 'DATED'; readonly note: string }[];
  /** Our fit code -> the bank's code. */
  readonly fits: Readonly<Record<string, string>>;
  /** Release -> its month, the releases a dated answer may promise. */
  readonly releases: Readonly<Record<string, string>>;
}

export interface LineRecord {
  readonly ref: string;
  readonly sectionCode: string;
  readonly priority: string | null;
  readonly requirement: string;
  readonly answer: string | null;
  readonly fit: string | null;
  readonly band: string;
  readonly origin: string;
  readonly status: 'DRAFTED' | 'IN_EDIT' | 'SIGNOFF' | 'RETURNED' | 'APPROVED' | 'CHANGED' | 'LOCKED';
  readonly owner: string | null;
  readonly waitingFor: string | null;
  /** Days in the current state at the demo clock (the API stores a timestamp). */
  readonly sinceDays: number;
  readonly since?: string;
  readonly source: { readonly where: string | null; readonly release: string | null; readonly passage: string | null } | null;
  readonly approvedText: string | null;
  readonly changedWhy: string | null;
  readonly nameFound: string | null;
  readonly costDays: number | null;
  readonly costNote: string | null;
  readonly partnerCost: string | null;
  readonly partnerCostPer: string | null;
  readonly partnerCostNote: string | null;
  readonly promiseRelease: string | null;
  readonly promiseDate: string | null;
  readonly claim: { readonly says: string; readonly source: string | null; readonly fix: string | null } | null;
  readonly returnNote: string | null;
  readonly returnNoteBy: string | null;
  readonly approvedBy: string | null;
  readonly approvedAt: string | null;
  readonly approvedOnLabel: string | null;
  readonly downgradeFrom: string | null;
  readonly downgradeReason: string | null;
  readonly flags: readonly string[];
  readonly signedKinds: readonly string[];
  readonly version: number;
}
