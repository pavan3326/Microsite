/** The knowledge library's shapes (`contracts/library.yaml`), as app/api LibraryController serves them. */

export type FieldMode = 'edit' | 'read';
/** Each policy field the person may see. A field left out is hidden and is not in the record. */
export type FieldAccess = Readonly<Record<string, FieldMode>>;

export interface PersonRef {
  readonly login: string;
  readonly name: string;
}

export interface Verdict {
  readonly ok: boolean;
  readonly reason?: string;
}

export interface SourceRef {
  readonly text: string;
  readonly release?: string;
}

export type AnswerKind = 'STANDARD' | 'SECURITY';
export type AnswerStatus = 'DRAFT' | 'IN_REVIEW' | 'APPROVED' | 'RETIRED';
export type AnswerView = 'all' | 'current' | 'stale' | 'in_review' | 'draft' | 'retired' | 'mine';
export type AnswerAction = 'submit' | 'approve' | 'return' | 'review' | 'retire';

export interface Answer {
  readonly ref: string;
  readonly kind?: AnswerKind;
  readonly topic?: string;
  readonly question?: string;
  readonly answerText?: string;
  readonly status: AnswerStatus;
  /** Approved and past its review date. */
  readonly stale: boolean;
  readonly owner?: PersonRef;
  readonly source?: SourceRef;
  readonly reviewDate?: string;
  readonly region?: string;
  readonly productLine: string;
  readonly reviewedOn?: string;
  readonly reviewedBy?: PersonRef;
  readonly submittedBy?: PersonRef;
  readonly approvedBy?: PersonRef;
  readonly approvedOn?: string;
  readonly approvalNote?: string;
  readonly retireReason?: string;
  readonly useCount: number;
  readonly promotedFrom?: { readonly bidRef: string; readonly lineRef: string };
  readonly version: number;
  readonly access: FieldAccess;
  readonly actions: Readonly<Record<'edit' | AnswerAction | 'use', Verdict>>;
}

export interface RegionOption {
  readonly code: string;
  readonly name: string;
}

export interface AnswerCreateInfo {
  readonly ok: boolean;
  readonly reason?: string;
  readonly productLine?: string;
  readonly kind?: AnswerKind;
  readonly access?: FieldAccess;
  readonly owners?: readonly PersonRef[];
  readonly reviewDate?: string;
  readonly regions?: readonly RegionOption[];
}

export interface AnswerList {
  readonly items: readonly Answer[];
  readonly total: number;
  readonly counts: Readonly<Record<AnswerView, number>>;
  readonly create: AnswerCreateInfo;
}

/** Only the fields sent change. */
export interface AnswerChange {
  readonly topic?: string;
  readonly question?: string;
  readonly answerText?: string;
  readonly region?: string | null;
  readonly owner?: string;
  readonly source?: string | SourceRef;
  readonly reviewDate?: string;
  readonly productLine?: string;
}

export interface AnswerMatch {
  readonly ref: string;
  readonly kind: AnswerKind;
  readonly topic: string;
  readonly question: string;
  readonly answerText: string;
  readonly owner: PersonRef;
  readonly source?: SourceRef;
  readonly reviewDate: string;
  readonly stale: boolean;
  readonly score: number;
  readonly usable: Verdict;
  readonly version: number;
}

export interface AnswerMatches {
  readonly items: readonly AnswerMatch[];
  /** What was searched for; left out when the search came from a bid line. */
  readonly words?: readonly string[];
}

export interface AnswerUse {
  readonly ref: string;
  readonly question: string;
  readonly answerText: string;
  readonly source?: SourceRef;
  readonly reviewDate: string;
  readonly useCount: number;
}

export interface Candidate {
  readonly bidRef: string;
  readonly bidTitle: string;
  readonly lineRef: string;
  readonly section: { readonly code: string; readonly name: string };
  readonly requirement: string;
  readonly lineStatus: string;
  readonly origin: string;
  readonly approvedAt?: string;
  readonly lineOwner?: PersonRef;
  readonly bidAnswer?: string;
  readonly namesFound?: readonly string[];
  readonly suggested: { readonly wording: string; readonly topic: string; readonly kind: AnswerKind; readonly source: SourceRef };
  readonly access: FieldAccess;
}

export interface CandidateList {
  readonly items: readonly Candidate[];
  readonly total: number;
  readonly bids: readonly { readonly ref: string; readonly title: string; readonly count: number }[];
  readonly owners: Readonly<Partial<Record<AnswerKind, readonly PersonRef[]>>>;
  readonly reviewDates: Readonly<Partial<Record<AnswerKind, string>>>;
}

export interface Promotion {
  readonly bidRef: string;
  readonly bidTitle?: string;
  readonly lineRef: string;
  readonly requirement?: string;
  readonly lineOwner?: PersonRef;
  readonly bidAnswer?: string;
  readonly namesFound?: readonly string[];
  readonly answerRef: string;
  readonly answerStatus?: AnswerStatus;
  readonly question?: string;
  readonly promotedBy?: PersonRef;
  readonly promotedOn: string;
  readonly access: FieldAccess;
}

export interface PromotionList {
  readonly items: readonly Promotion[];
  readonly total: number;
  readonly scope: 'all' | 'mine';
}

export interface PromoteBody {
  readonly bidRef: string;
  readonly lineRef: string;
  readonly question: string;
  readonly wording: string;
  readonly topic?: string;
  readonly kind?: AnswerKind;
  readonly owner: string;
  readonly source?: string | SourceRef;
  readonly reviewDate?: string;
}

export interface PromotionResult {
  readonly promotion: Promotion;
  readonly answer: Answer;
}

export type ProofKind = 'CASE_STUDY' | 'REFERENCE' | 'AWARD';
export type ProofStatus = 'DRAFT' | 'WITH_LEGAL' | 'CONFIRMED' | 'NOT_COVERED' | 'RETIRED';
export type ProofState = 'usable' | 'expired' | 'with_legal' | 'draft' | 'not_covered' | 'retired';
export type ProofView = 'all' | ProofState;
export type ProofAction = 'send-to-legal' | 'confirm' | 'decline' | 'retire';

export interface Proof {
  readonly ref: string;
  readonly kind?: ProofKind;
  readonly title?: string;
  readonly summary?: string;
  readonly client?: string;
  readonly clientLabel?: string;
  readonly consent?: string;
  readonly useUntil?: string;
  readonly segment?: string;
  readonly region?: string;
  readonly productLine: string;
  readonly status: ProofStatus;
  readonly state: ProofState;
  readonly usable: boolean;
  readonly owner?: PersonRef;
  readonly legalNote?: string;
  readonly legalBy?: PersonRef;
  readonly legalOn?: string;
  readonly retireReason?: string;
  readonly useCount: number;
  readonly version: number;
  readonly access: FieldAccess;
  readonly actions: Readonly<Record<'edit' | 'sendToLegal' | 'confirm' | 'decline' | 'retire' | 'pick', Verdict>>;
}

export interface ProofList {
  readonly items: readonly Proof[];
  readonly total: number;
  readonly counts: Readonly<Record<ProofView, number>>;
  readonly create: { readonly ok: boolean; readonly reason?: string; readonly productLine?: string; readonly access?: FieldAccess; readonly regions?: readonly RegionOption[] };
  /** True for legal, who confirm that the consent covers the use. */
  readonly canReview: boolean;
  /** True for a seller, who picks usable proof for a pursuit. */
  readonly canPick: boolean;
}

export interface ProofChange {
  readonly kind?: ProofKind;
  readonly title?: string;
  readonly summary?: string;
  readonly client?: string | null;
  readonly clientLabel?: string | null;
  readonly consent?: string | null;
  readonly useUntil?: string;
  readonly segment?: string | null;
  readonly region?: string | null;
  readonly owner?: string;
}
