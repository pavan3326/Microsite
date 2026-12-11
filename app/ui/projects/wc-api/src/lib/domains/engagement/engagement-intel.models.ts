export interface EngagementTypeOption {
  readonly code: string;
  readonly category: string;
  readonly displayName: string;
  readonly defaultTeam: string;
}

export interface EngagementOutcome {
  readonly id: number;
  readonly engId: number;
  readonly kind: 'DECISION' | 'COMMITMENT' | 'ACTION' | 'RISK' | 'QUESTION';
  readonly summary: string;
  readonly ownerLogin?: string | null;
  readonly dueAt?: string | null;
  readonly status: 'OPEN' | 'COMPLETED' | 'OVERDUE' | 'CANCELLED';
  readonly visibility: 'INTERNAL' | 'CLIENT_SHAREABLE';
  readonly createdAt: string;
}

export interface EngagementScheduleEntry {
  readonly id: number;
  readonly prevPlannedAt?: string | null;
  readonly newPlannedAt?: string | null;
  readonly actionType: 'RESCHEDULED' | 'CANCELLED';
  readonly reason?: string | null;
  readonly changedBy: string;
  readonly changedAt: string;
}

export interface EngagementRecord {
  readonly id: number;
  readonly ref: string;
  readonly orgId: number;
  readonly orgRef: string;
  readonly orgName: string;
  readonly typeCode: string;
  readonly typeCategory: string;
  readonly typeLabel: string;
  readonly title: string;
  readonly description?: string | null;
  readonly objective?: string | null;
  readonly status: 'DRAFT' | 'PLANNED' | 'SCHEDULED' | 'COMPLETED' | 'RESCHEDULED' | 'CANCELLED';
  readonly ownerTeam: string;
  readonly ownerLogin: string;
  readonly originalPlannedAt?: string | null;
  readonly currentPlannedAt?: string | null;
  readonly actualAt?: string | null;
  readonly channel: string;
  readonly confidentiality: 'INTERNAL' | 'RESTRICTED' | 'CLIENT_SHAREABLE';
  readonly notesOrTranscript?: string | null;
  readonly demoModules?: string | null;
  readonly customerFeedback?: string | null;
  readonly aiAnalysisStatus: 'NOT_RUN' | 'QUEUED' | 'RUNNING' | 'COMPLETED' | 'FAILED';
  readonly version: number;
  readonly opportunities: readonly string[];
  readonly products: readonly { productCode: string; productName: string; moduleNotes?: string | null }[];
  readonly stakeholders: readonly { contactId: number; fullName: string; jobTitle?: string | null }[];
  readonly outcomes: readonly EngagementOutcome[];
  readonly scheduleHistory: readonly EngagementScheduleEntry[];
}

export interface EngagementTimelineResponse {
  readonly items: readonly EngagementRecord[];
  readonly swimlanes: Record<string, readonly EngagementRecord[]>;
  readonly plannedVsActual: readonly {
    readonly id: number;
    readonly ref: string;
    readonly title: string;
    readonly status: string;
    readonly originalPlannedAt?: string | null;
    readonly currentPlannedAt?: string | null;
    readonly actualAt?: string | null;
    readonly varianceDays?: number | null;
    readonly scheduleHistory: readonly EngagementScheduleEntry[];
  }[];
  readonly analytics: {
    readonly totalMeaningfulEngagements: number;
    readonly completedCount: number;
    readonly plannedCount: number;
    readonly demonstrationCount: number;
    readonly workshopCount: number;
    readonly openOutcomesCount: number;
    readonly engagedStakeholderCount: number;
    readonly daysSinceLastEngagement?: number | null;
  };
}

export interface MeetingPrepBrief {
  readonly oppRef?: string | null;
  readonly completedEngagementsCount: number;
  readonly nextScheduled?: EngagementRecord | null;
  readonly alreadyDemonstrated: readonly string[];
  readonly openQuestions: readonly string[];
  readonly pendingActions: readonly string[];
  readonly recentFeedback: readonly string[];
  readonly recommendedNextActions: readonly string[];
  readonly advisoryNote: string;
}
