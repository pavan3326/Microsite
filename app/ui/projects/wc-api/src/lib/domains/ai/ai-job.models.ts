export type AiJobStatus =
  | 'QUEUED'
  | 'RUNNING'
  | 'WAITING_INPUT'
  | 'PARTIAL'
  | 'COMPLETED'
  | 'FAILED'
  | 'CANCELLED';

export type AiJobType =
  | 'PROSPECT_RESEARCH'
  | 'RFP_EXTRACTION'
  | 'PRODUCT_FITMENT'
  | 'RESPONSE_SYNTHESIS'
  | 'STRATEGY_BRIEF'
  | 'ENGAGEMENT_SUMMARY';

export interface AiJobStep {
  readonly id: number;
  readonly jobId: number;
  readonly stepOrder: number;
  readonly stepKey: string;
  readonly stepLabel: string;
  readonly status: 'PENDING' | 'RUNNING' | 'COMPLETED' | 'FAILED' | 'SKIPPED' | 'CANCELLED';
  readonly attemptNo: number;
  readonly errorMessage?: string | null;
  readonly startedAt?: string | null;
  readonly completedAt?: string | null;
}

export interface AiJobRecord {
  readonly id: number;
  readonly ref: string;
  readonly runId: string;
  readonly parentJobId?: number | null;
  readonly jobType: AiJobType;
  readonly title: string;
  readonly scopeType: 'ORGANISATION' | 'OPPORTUNITY' | 'BID' | 'ROOM';
  readonly scopeRef: string;
  readonly oppRef?: string | null;
  readonly status: AiJobStatus;
  readonly currentPhase: string;
  readonly completedUnits: number;
  readonly totalUnits?: number | null;
  readonly cancelRequested: boolean;
  readonly attemptNo: number;
  readonly resultRef?: string | null;
  readonly resultRoute?: string | null;
  readonly resultSummary?: string | null;
  readonly reviewCount: number;
  readonly errorCode?: string | null;
  readonly errorMessage?: string | null;
  readonly nextAction?: string | null;
  readonly budgetMaxUnits: number;
  readonly budgetUsedUnits: number;
  readonly createdBy: string;
  readonly createdByName: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly completedAt?: string | null;
  readonly canCancel: boolean;
  readonly canRetry: boolean;
  readonly steps?: readonly AiJobStep[];
}

export interface AiJobListResponse {
  readonly items: readonly AiJobRecord[];
  readonly activeCount: number;
  readonly reviewCount: number;
  readonly latestEventSeq: number;
}
