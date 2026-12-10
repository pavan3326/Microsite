/**
 * Bid set-up (DS-BID-01), RFP import (DS-BID-02) and the bid's scale mapping (DS-BID-03), as app/api BidSetupController
 * sends them (`contracts/bid-setup.yaml`). Fields the person may not see are left out, so most are optional; `access`
 * says which of the policy fields they read or edit. People are named by login.
 */

export type FieldMode = 'edit' | 'read';
export type MoneyRule = 'priced' | 'dated' | 'free' | 'none';

export interface PersonOption {
  readonly login: string;
  readonly name: string;
  readonly roles?: readonly string[];
}

export interface OpportunityOption {
  readonly ref: string;
  readonly account: string;
  readonly title: string;
  readonly stage: string;
  readonly productLine: string;
  readonly region?: string;
  readonly timeZone?: string;
  /** Set when the opportunity already has a bid. */
  readonly bidRef?: string;
}

export interface TemplateSection {
  readonly code: string;
  readonly name: string;
  readonly ownerRole: string;
}

export interface TemplateOption {
  readonly code: string;
  readonly name: string;
  readonly description?: string;
  readonly productLine?: string;
  readonly sections: readonly TemplateSection[];
}

export interface ScaleCodeOption {
  readonly code: string;
  readonly label: string;
  readonly score: number;
  readonly moneyRule: MoneyRule;
  readonly note?: string;
}

export interface ScaleOption {
  readonly code: string;
  readonly name: string;
  readonly codes: readonly ScaleCodeOption[];
}

/** GET /bid-setup/options */
export interface BidSetupOptions {
  readonly opportunities: readonly OpportunityOption[];
  readonly templates: readonly TemplateOption[];
  readonly scales: readonly ScaleOption[];
}

/** GET /bid-setup/opportunities/{oppRef}/people */
export interface BidSetupPeople {
  readonly sectionOwners: readonly PersonOption[];
  readonly productReviewers: readonly PersonOption[];
  readonly commercialReviewers: readonly PersonOption[];
  readonly finalApprovers: readonly PersonOption[];
}

export interface NewBidSection {
  readonly code: string;
  readonly name?: string;
  readonly owner: string;
}

/** POST /bids */
export interface NewBid {
  readonly opportunity: string;
  readonly dueDate: string;
  readonly dueTime: string;
  readonly timeZone: string;
  readonly template: string;
  readonly scale: string;
  readonly sections: readonly NewBidSection[];
  readonly productReviewer: string;
  readonly commercialReviewer: string;
  readonly finalApprover: string;
}

/** PUT /bids/{bidRef}/setup: any of these. */
export interface BidSetupChange {
  readonly dueDate?: string;
  readonly dueTime?: string;
  readonly timeZone?: string;
  readonly sections?: readonly { readonly code: string; readonly owner: string }[];
  readonly productReviewer?: string;
  readonly commercialReviewer?: string;
  readonly finalApprover?: string;
}

export interface SetupSection {
  readonly code: string;
  readonly name: string;
  readonly totalLines: number;
  readonly importedLines: number;
  readonly sectionOwner?: PersonOption;
}

/** GET /bids/{bidRef}/setup */
export interface BidSetup {
  readonly ref: string;
  readonly title?: string;
  readonly account?: string;
  readonly opportunity?: string;
  readonly stage?: string;
  readonly status: string;
  readonly dueAt?: string;
  readonly dueDate?: string;
  readonly dueTime?: string;
  readonly timeZone?: string;
  readonly trackerTemplate?: { readonly code: string; readonly name: string };
  readonly scale?: { readonly name: string; readonly own: boolean };
  readonly sections: readonly SetupSection[];
  readonly signOff: { readonly productReviewer?: PersonOption; readonly commercialReviewer?: PersonOption; readonly finalApprover?: PersonOption };
  readonly lineCount: number;
  readonly importStatus: 'none' | 'uploaded' | 'mapped' | 'committed' | 'replaced';
  readonly version: number;
  readonly access: Readonly<Record<string, FieldMode>>;
}

export interface ScaleMappingCode {
  readonly code: string;
  readonly label: string;
  readonly note?: string;
  readonly score?: number;
  readonly moneyRule?: MoneyRule;
}

/** GET /bids/{bidRef}/scale-mapping */
export interface ScaleMapping {
  readonly bidRef: string;
  readonly name: string;
  /** True once the bid has its own copy of the library scale. */
  readonly own: boolean;
  readonly codes: readonly ScaleMappingCode[];
  /** Our six fits, by label, and the bank's code each maps to. */
  readonly fits?: readonly { readonly fit: string; readonly code?: string }[];
  readonly access: Readonly<Record<string, FieldMode>>;
  readonly version: number;
  /** The bid's blended day rate, set by commercial (10 Dec 2026). Absent (or null) until set, and when the caller may not read it; access.dayRate says which. */
  readonly dayRate?: DayRate | null;
}

export interface DayRate {
  readonly amount: number;
  /** ISO 4217 code, such as USD. */
  readonly currency: string;
}

/** PUT /bids/{bidRef}/scale-mapping */
export interface ScaleMappingChange {
  readonly fits?: Readonly<Record<string, string>>;
  readonly moneyRules?: Readonly<Record<string, MoneyRule>>;
  readonly dayRate?: DayRate;
}

export interface ImportColumn {
  readonly index: number;
  readonly letter: string;
  readonly header: string;
  readonly sample: string;
}

export interface ColumnMapping {
  readonly headerRow?: number;
  readonly reference?: number;
  readonly section?: number;
  readonly requirement?: number;
  readonly priority?: number;
}

export type RowProblem = 'noReference' | 'duplicateReference' | 'longReference' | 'noRequirement' | 'unknownSection' | 'longPriority' | 'looksMerged';

export interface ImportRow {
  readonly id: number;
  readonly sourceRows: string;
  readonly ref?: string;
  readonly section?: string;
  readonly sectionCode?: string;
  readonly priority?: string;
  readonly requirement?: string;
  readonly origin: 'file' | 'merged' | 'split';
  readonly problems: readonly RowProblem[];
  readonly suggestion?: { readonly kind: 'split' | 'merge'; readonly at?: number; readonly ref?: string; readonly with?: number };
}

export interface SectionCount {
  readonly code: string;
  readonly name: string;
  readonly imported: number;
  readonly expected?: number;
  readonly status: 'match' | 'short' | 'over' | 'missing';
}

/** GET /bids/{bidRef}/imports/current and every import step. */
export interface RfpImport {
  readonly id: number;
  readonly bidRef: string;
  readonly status: 'uploaded' | 'mapped' | 'committed' | 'replaced';
  readonly version: number;
  readonly fileName?: string;
  readonly fileKind?: 'xlsx' | 'xls' | 'csv';
  readonly fileSize?: number;
  readonly sheet?: string;
  readonly headerRow?: number;
  readonly columns?: readonly ImportColumn[];
  readonly mapping?: ColumnMapping;
  readonly mappingSuggested?: boolean;
  readonly preview?: readonly { readonly rowNo: number; readonly cells: readonly string[] }[];
  readonly rows?: readonly ImportRow[];
  readonly counts?: readonly SectionCount[];
  readonly unmatched?: number;
  readonly blockers?: number;
  readonly warnings?: number;
  readonly linesCreated?: number;
  readonly access: Readonly<Record<string, FieldMode>>;
}

export interface SplitPart {
  readonly ref?: string;
  readonly text: string;
}
