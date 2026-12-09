import type { SalesStage } from '../pursuit/pursuit.models';

export type EngagementLevel = 'active' | 'warming' | 'quiet';
export type EngagementEventKind = 'section_visit' | 'click' | 'download';
export type LessonDestination = 'template' | 'answer-library' | 'playbook';

export interface WorkspacePursuit {
  readonly opportunityRef: string;
  readonly accountName: string;
  readonly topic: string;
  readonly stage: SalesStage;
  readonly outcome: 'open' | 'won' | 'lost';
  readonly ownerName: string;
  readonly businessUnit?: string;
  readonly estRevenue?: number;
  readonly currency: string;
  readonly updatedAt: string;
  readonly engagementScore: number;
  readonly roomId?: string;
  readonly roomStatus: 'none' | 'draft' | 'in_review' | 'returned' | 'published';
  readonly roomExpiresAt?: string;
  readonly guests: number;
  readonly lastEngagedAt?: string;
  readonly openQuestionCount: number;
  readonly nextAction: string;
  readonly attention?: string;
}

export interface WorkspaceQuestion {
  readonly id: string;
  readonly opportunityRef: string;
  readonly accountName: string;
  readonly question: string;
  readonly askedBy: string;
  readonly askedAt: string;
  readonly status: 'open' | 'drafted';
}

export interface WorkspaceAction {
  readonly id: string;
  readonly opportunityRef: string;
  readonly accountName: string;
  readonly text: string;
  readonly dueDate: string;
  readonly status: 'open' | 'overdue' | 'done';
}

export interface SellerWorkspace {
  readonly items: readonly WorkspacePursuit[];
  readonly openQuestions: readonly WorkspaceQuestion[];
  readonly nextActions: readonly WorkspaceAction[];
  readonly attentionCount: number;
}

export interface EngagementEvent {
  readonly id: string;
  readonly kind: EngagementEventKind;
  readonly label: string;
  readonly occurredAt: string;
  readonly person: string;
}

export interface ProspectSection {
  readonly name: string;
  readonly visits: number;
  readonly lastVisitedAt: string;
}

export interface BuyingCommitteeMember {
  readonly name: string;
  readonly role: string;
  readonly status: 'active' | 'expiring_soon' | 'expired' | 'invited';
  readonly lastVisitAt?: string;
}

export interface ProspectIntelligence {
  readonly opportunityRef: string;
  readonly accountName: string;
  readonly topic: string;
  readonly stage: SalesStage;
  readonly ownerName: string;
  readonly businessUnit?: string;
  readonly estRevenue?: number;
  readonly currency: string;
  readonly score: number;
  readonly scoreLabel: EngagementLevel;
  readonly lastActivityAt: string;
  readonly roomId?: string;
  readonly roomExpiresAt?: string;
  readonly triggers: readonly string[];
  readonly incumbent: string;
  readonly buyingCommittee: readonly BuyingCommitteeMember[];
  readonly sections: readonly ProspectSection[];
  readonly events: readonly EngagementEvent[];
}

export interface StagePipeline {
  readonly stage: SalesStage;
  readonly count: number;
  readonly value: number;
}

export interface EngagementDistribution {
  readonly label: EngagementLevel;
  readonly count: number;
}

export interface AttentionAlert {
  readonly id: string;
  readonly opportunityRef: string;
  readonly accountName: string;
  readonly severity: 'urgent' | 'watch';
  readonly message: string;
  readonly stage: SalesStage;
}

export interface LeadershipPipeline {
  readonly stages: readonly StagePipeline[];
  readonly engagement: readonly EngagementDistribution[];
  readonly alerts: readonly AttentionAlert[];
  readonly totalOpenValue: number;
  readonly activeRooms: number;
}

export interface LearningLesson {
  readonly id: string;
  readonly version: number;
  readonly outcome: 'won' | 'lost';
  readonly accountName: string;
  readonly reason: string;
  readonly lesson: string;
  readonly stage: SalesStage;
  readonly competitor?: string;
  readonly recordedAt: string;
  readonly applied: boolean;
  readonly destination?: LessonDestination;
  readonly note?: string;
}

export interface WinLossLearning {
  readonly summary: {
    readonly won: number;
    readonly lost: number;
    readonly winRate: number;
  };
  readonly lessons: readonly LearningLesson[];
}

export interface RecordLearningActionRequest {
  readonly destination: LessonDestination;
  readonly note: string;
}
