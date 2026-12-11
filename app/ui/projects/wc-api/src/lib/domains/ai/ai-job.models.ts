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
  | 'STRATEGIC_PRIORITIES'
  | 'TECH_LANDSCAPE'
  | 'STAKEHOLDER_MAP'
  | 'REGULATORY_BRIEF'
  | 'COMPETITIVE_INTEL'
  | 'RFP_EXTRACTION'
  | 'PRODUCT_FITMENT'
  | 'RESPONSE_SYNTHESIS'
  | 'STRATEGY_BRIEF'
  | 'COLLATERAL_DRAFT'
  | 'ENGAGEMENT_SUMMARY'
  | 'OUTCOME_LEARNING';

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

export interface AiEvidenceSpan {
  readonly linkId: number;
  readonly evidenceGrade: 'STRONG' | 'MODERATE' | 'WEAK' | 'UNVERIFIED';
  readonly stance: 'SUPPORTING' | 'CONTRADICTING' | 'CONTEXT';
  readonly spanId: number;
  readonly locator: string;
  readonly quotedExcerpt: string;
  readonly confidenceScore: number;
  readonly sanitisedStatus: 'CLEAN' | 'FLAGGED' | 'QUARANTINED';
  readonly injectionNotes?: string | null;
  readonly sourceRef: string;
  readonly connectorCode: string;
  readonly sourceType: string;
  readonly sourceTitle: string;
  readonly externalUri?: string | null;
  readonly trustTier: string;
}

export interface AiReviewTask {
  readonly id: number;
  readonly ref: string;
  readonly jobId: number;
  readonly jobRef: string;
  readonly factId: number;
  readonly factRef: string;
  readonly agentCode: string;
  readonly orgId: number;
  readonly oppRef?: string | null;
  readonly taskKind: 'FACT_REVIEW' | 'STAKEHOLDER_CANDIDATE' | 'PRIORITY_INSIGHT';
  readonly status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'SUPERSEDED';
  readonly recommendedAction?: string | null;
  readonly reviewNotes?: string | null;
  readonly reviewedBy?: string | null;
  readonly reviewedAt?: string | null;
  readonly version: number;
  readonly createdAt: string;
  readonly category: string;
  readonly statement: string;
  readonly factKind: string;
  readonly factStatus: string;
  readonly factVersion: number;
  readonly visibility: string;
  readonly evidence: readonly AiEvidenceSpan[];
}

export interface AiReviewQueueResponse {
  readonly items: readonly AiReviewTask[];
  readonly pendingCount: number;
}

export interface AiConnectorStatus {
  readonly code: string;
  readonly displayName: string;
  readonly trustTier: string;
  readonly status: 'AVAILABLE' | 'NOT_CONFIGURED' | 'DEGRADED' | 'RATE_LIMITED' | 'DISABLED';
  readonly capabilities: string;
  readonly accessScope: string;
  readonly statusDetail: string;
  readonly lastCheckedAt: string;
}

export interface AiConnectorReadinessResponse {
  readonly connectors: readonly AiConnectorStatus[];
  readonly modelProvider: {
    readonly code: string;
    readonly liveModelConfigured: boolean;
    readonly status: string;
    readonly detail: string;
  };
}

export interface AiFitmentRecord {
  readonly id: number;
  readonly ref: string;
  readonly jobId: number;
  readonly oppRef: string;
  readonly productCode: string;
  readonly requirementCode: string;
  readonly requirementText: string;
  readonly fitStatus: 'FIT' | 'PARTIAL' | 'GAP' | 'UNKNOWN';
  readonly rationale: string;
  readonly citationFactId?: number | null;
  readonly sourceRevision: number;
  readonly stale: boolean;
  readonly staleReason?: string | null;
  readonly createdAt: string;
}

export interface AiDerivedArtifact {
  readonly id: number;
  readonly ref: string;
  readonly jobId: number;
  readonly agentCode: string;
  readonly oppRef: string;
  readonly artifactKind: string;
  readonly title: string;
  readonly versionNo: number;
  readonly contentMd: string;
  readonly visibility: 'INTERNAL' | 'CLIENT_READY';
  readonly approvalStatus: 'DRAFT' | 'APPROVED_INTERNAL' | 'PUBLISHED_TO_ROOM' | 'SUPERSEDED';
  readonly stale: boolean;
  readonly staleReason?: string | null;
  readonly approvedBy?: string | null;
  readonly publishedBy?: string | null;
  readonly createdAt: string;
}

export interface AiRefreshPolicy {
  readonly code: string;
  readonly displayName: string;
  readonly agentCode: string;
  readonly cadenceDays: number;
  readonly enabled: boolean;
  readonly updatedBy: string;
}

export interface AiOpsOverviewResponse {
  readonly metrics: {
    readonly totalJobs: number;
    readonly activeJobs: number;
    readonly failedOrPartialJobs: number;
    readonly pendingReviews: number;
    readonly staleFitments: number;
    readonly staleArtifacts: number;
    readonly totalUnitsUsed: number;
    readonly estimatedCostUsd: number;
  };
  readonly policies: readonly AiRefreshPolicy[];
  readonly readiness: AiConnectorReadinessResponse;
}
