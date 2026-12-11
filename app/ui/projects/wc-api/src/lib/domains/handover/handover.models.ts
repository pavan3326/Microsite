/**
 * Wave 4A: Immutable Solution Baselines & P5 Delivery Handover models (F32, F33, S12).
 */
export interface BaselineCommitment {
  readonly id?: number;
  readonly category: 'SCOPE' | 'COMMERCIAL' | 'SECURITY' | 'INTEGRATION' | 'TIMELINE';
  readonly statement: string;
  readonly ownerName?: string | null;
  readonly dueDate?: string | null;
  readonly status?: 'OPEN' | 'ACKNOWLEDGED' | 'FULFILLED';
}

export interface SolutionBaseline {
  readonly id: number;
  readonly ref: string;
  readonly oppRef: string;
  readonly versionNo: number;
  readonly status: 'FROZEN' | 'SUPERSEDED';
  readonly deliveryLead: string;
  readonly kickoffDate?: string | null;
  readonly handoverNotes?: string | null;
  readonly overrideReason?: string | null;
  readonly openImpactsAtFreeze: number;
  readonly productCount: number;
  readonly stakeholderCount: number;
  readonly factCount: number;
  readonly sha256Hash: string;
  readonly frozenBy: string;
  readonly frozenAt: string;
  readonly deliveryAcceptedBy?: string | null;
  readonly deliveryAcceptedAt?: string | null;
  readonly acceptanceNote?: string | null;
  readonly commitments: readonly BaselineCommitment[];
}
