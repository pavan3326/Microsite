/**
 * Types for Deal Studio Quick Room Intake, Review, Versions, Buying-Team Access & P0-P5 Lifecycle
 * (`contracts/pursuit.yaml`).
 */

export type EngagementType = 'new-logo' | 'upsell' | 'renewal';
export type MicrositeStatus = 'draft' | 'in_review' | 'returned' | 'published';
export type ClientRoleCode = 'PBE' | 'PIT' | 'PSP' | 'PPR';
export type GuestLinkStatus = 'active' | 'expiring_soon' | 'expired';
export type SalesStage = 'P0' | 'P1' | 'P2' | 'P3' | 'P4' | 'P5';
export type DealOutcome = 'open' | 'won' | 'lost';
export type LostReason = 'Deferred' | 'Customer No-Go' | 'Deal Lost' | 'Intellect No-Go' | 'Qualified Out';
export type BidVerdict = 'pending' | 'bid' | 'no_bid';
export type PursuitFieldMode = 'edit' | 'read';

export interface BrandExtraction {
  readonly accountName: string;
  readonly domain: string;
  readonly primaryColor: string;
  readonly accentColor: string;
  readonly monogram: string;
  readonly tagline: string;
  readonly regionHint: string;
}

export interface RoomGuardCheck {
  readonly id: string;
  readonly label: string;
  readonly detail: string;
  readonly status: 'pass' | 'attention';
}

export interface RoomVersionRecord {
  readonly versionNumber: number;
  readonly status: 'live' | 'draft' | 'superseded';
  readonly summary: string;
  readonly createdBy: string;
  readonly createdAt: string;
  readonly approvedBy?: string;
  readonly approvedAt?: string;
}

export interface MicrositeGuest {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly role: ClientRoleCode;
  readonly roleTitle: string;
  readonly status: GuestLinkStatus;
  readonly inviteUrl: string;
  readonly expiresAt: string;
  readonly lastVisitAt?: string;
}

export interface MicrositeRecord {
  readonly id: string;
  readonly version: number;
  readonly accountName: string;
  readonly websiteUrl: string;
  readonly productLine: string;
  readonly engagementType: EngagementType;
  readonly templateId: string;
  readonly templateName: string;
  readonly status: MicrositeStatus;
  readonly primaryColor: string;
  readonly accentColor: string;
  readonly monogram: string;
  readonly expiryDays: number;
  readonly expiresAt?: string;
  readonly shareUrl?: string;
  readonly rfpFileName?: string;
  readonly notes: string;
  readonly ownerName: string;
  readonly updatedAt: string;
  readonly reviewNote?: string;
  readonly approvedBy?: string;
  readonly approvedAt?: string;
  readonly guards: readonly RoomGuardCheck[];
  readonly versions: readonly RoomVersionRecord[];
  readonly guests: readonly MicrositeGuest[];
  readonly access: {
    readonly edit: boolean;
    readonly approve: boolean;
    readonly manageGuests: boolean;
    readonly fields?: Readonly<Record<string, PursuitFieldMode>>;
  };
}

export interface NewMicrositeRequest {
  readonly accountName: string;
  readonly websiteUrl: string;
  readonly productLine: string;
  readonly engagementType: EngagementType;
  readonly templateId: string;
  readonly expiryDays: number;
  readonly rfpFileName?: string;
  readonly notes?: string;
  readonly primaryColor?: string;
  readonly accentColor?: string;
}

export interface InviteGuestRequest {
  readonly name: string;
  readonly email: string;
  readonly role: ClientRoleCode;
  readonly expiryDays: number;
}

export interface BidDecisionRecord {
  readonly verdict: BidVerdict;
  readonly callDate?: string;
  readonly rfpDueDate?: string;
  readonly winThemes?: string;
  readonly competitiveEdge?: string;
  readonly commercialNotes?: string;
  readonly recommendedBy?: string;
  readonly recommendedAt?: string;
  readonly agreedBy?: string;
  readonly agreedAt?: string;
  readonly agreed: boolean;
}

export interface OpportunityClosure {
  readonly outcome: 'won' | 'lost';
  readonly actualCloseDate: string;
  readonly actualRevenue: number;
  readonly lostReason?: LostReason;
  readonly competitor?: string;
  readonly summary: string;
  readonly closedBy: string;
  readonly closedAt: string;
}

export interface OpportunityRecord {
  readonly ref: string;
  readonly version: number;
  readonly accountName: string;
  readonly contactName: string;
  readonly topic: string;
  readonly leadSource: string;
  readonly businessUnit: string;
  readonly leadCategory: 'Prospect' | 'Existing Customer';
  readonly lob: string;
  readonly stage: SalesStage;
  readonly outcome: DealOutcome;
  readonly ownerName: string;
  readonly updatedAt: string;
  // P1 Demo
  readonly productPillar?: string;
  readonly demoType?: string;
  readonly demoDate?: string;
  readonly painPoints?: string;
  readonly ddrSubmitted?: boolean;
  // P2 Qualified / RFI
  readonly dealType?: EngagementType;
  readonly estCloseDate?: string;
  readonly estRevenue?: number;
  readonly currency: string;
  readonly competitor?: string;
  // P3 Proposal / RFP
  readonly fitmentPct?: number;
  readonly dwpFactors?: {
    readonly sponsorAccess: 10 | 20 | 30 | 40;
    readonly solutionFit: 10 | 20 | 30 | 40;
    readonly commercialAlignment: 10 | 20 | 30 | 40;
    readonly competitiveEdge: 10 | 20 | 30 | 40;
  };
  readonly dwpScore?: number;
  // P4 Negotiation
  readonly sowStatus?: string;
  readonly legalStatus?: string;
  // Strategy call & Bid/No-Bid (DS-SEL-05)
  readonly bidDecision: BidDecisionRecord;
  // Closure (DS-SEL-06)
  readonly closure?: OpportunityClosure;
  readonly roomId?: string;
  readonly access: {
    readonly edit: boolean;
    readonly reviewBid: boolean;
    readonly close: boolean;
    readonly fields?: Readonly<Record<string, PursuitFieldMode>>;
  };
}

export interface NewOpportunityRequest {
  readonly accountName: string;
  readonly contactName: string;
  readonly topic: string;
  readonly leadSource: string;
  readonly businessUnit: string;
  readonly leadCategory: 'Prospect' | 'Existing Customer';
  readonly lob: string;
  readonly initialStage: 'P0' | 'P3';
  readonly estRevenue?: number;
  readonly estCloseDate?: string;
  readonly dealType?: EngagementType;
}

export interface BidDecisionUpdate {
  readonly mode: 'recommend' | 'agree';
  readonly verdict: 'bid' | 'no_bid';
  readonly callDate: string;
  readonly rfpDueDate?: string;
  readonly winThemes: string;
  readonly competitiveEdge: string;
  readonly commercialNotes: string;
}

export interface CloseOpportunityRequest {
  readonly outcome: 'won' | 'lost';
  readonly actualCloseDate: string;
  readonly actualRevenue: number;
  readonly lostReason?: LostReason;
  readonly competitor?: string;
  readonly summary: string;
}

export interface MicrositeList {
  readonly items: readonly MicrositeRecord[];
}

export interface OpportunityList {
  readonly items: readonly OpportunityRecord[];
}
