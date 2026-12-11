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
  readonly liveFetchPerformed?: boolean;
  readonly fetchNotice?: string;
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

export type MicrositeSectionKind = 'overview' | 'journeys' | 'capabilities' | 'requirements' | 'security' | 'proposal' | 'custom';

export interface MicrositeSection {
  readonly id: string;
  readonly kind: MicrositeSectionKind;
  readonly title: string;
  readonly heading: string;
  readonly body: string;
  readonly audience: string;
  readonly visible: boolean;
  readonly order?: number;
}

export interface MicrositeDocument {
  readonly id: string;
  readonly title: string;
  readonly category: 'submission' | 'technical' | 'security';
  readonly summary?: string;
  readonly fileName: string;
  readonly mimeType?: string;
  readonly sizeBytes: number;
  readonly sizeLabel: string;
  readonly requiresNda: boolean;
  readonly downloads: number;
  readonly lastDownloadedAt?: string;
  readonly updatedAt?: string;
  readonly hasFileContent?: boolean;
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
  readonly guestRoomRef?: string;
  readonly rfpFileName?: string;
  readonly notes: string;
  readonly ndaRequired?: boolean;
  readonly ndaSummary?: string;
  readonly ownerName: string;
  readonly updatedAt: string;
  readonly reviewNote?: string;
  readonly approvedBy?: string;
  readonly approvedAt?: string;
  readonly guards: readonly RoomGuardCheck[];
  readonly sections?: readonly MicrositeSection[];
  readonly documents?: readonly MicrositeDocument[];
  readonly versions: readonly RoomVersionRecord[];
  readonly guests: readonly MicrositeGuest[];
  readonly access: {
    readonly edit: boolean;
    readonly approve: boolean;
    readonly manageGuests: boolean;
    readonly fields?: Readonly<Record<string, PursuitFieldMode>>;
  };
}

export interface UpdateMicrositeRequest {
  readonly notes?: string;
  readonly primaryColor?: string;
  readonly accentColor?: string;
  readonly monogram?: string;
  readonly ndaRequired?: boolean;
  readonly ndaSummary?: string;
  readonly sections?: readonly MicrositeSection[];
}

export interface AddMicrositeDocumentRequest {
  readonly title: string;
  readonly category: 'submission' | 'technical' | 'security';
  readonly summary?: string;
  readonly fileName: string;
  readonly mimeType?: string;
  readonly requiresNda: boolean;
  readonly contentBase64?: string;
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

export interface HandoverChecklistItem {
  readonly id: string;
  readonly label: string;
  readonly done: boolean;
}

export interface HandoverRecord {
  readonly opportunityRef: string;
  readonly version: number;
  readonly accountName: string;
  readonly topic: string;
  readonly stage: string;
  readonly outcome: string;
  readonly roomId?: string;
  readonly contractValue?: number;
  readonly currency: string;
  readonly status: 'draft' | 'ready' | 'baselined';
  readonly deliveryLead: string;
  readonly kickoffDate: string;
  readonly notes: string;
  readonly updatedAt: string;
  readonly baselinedBy?: string;
  readonly baselinedAt?: string;
  readonly checklist: readonly HandoverChecklistItem[];
  readonly access: { readonly edit: boolean; readonly baseline: boolean; readonly viewCommercial: boolean };
}

export interface HandoverList {
  readonly items: readonly HandoverRecord[];
}

export interface CampaignInviteRecord {
  readonly email: string;
  readonly status: string;
  readonly invitedAt: string;
}

export interface CampaignLeadRecord {
  readonly id: string;
  readonly accountName: string;
  readonly email: string;
  readonly campaignTitle: string;
  readonly status: string;
  readonly capturedAt: string;
}

export interface CampaignRoomRecord {
  readonly id: string;
  readonly version: number;
  readonly title: string;
  readonly eventName: string;
  readonly productLine: string;
  readonly status: string;
  readonly shareUrl: string;
  readonly expiresAt: string;
  readonly createdBy: string;
  readonly updatedAt: string;
  readonly invites: readonly CampaignInviteRecord[];
  readonly leads: readonly CampaignLeadRecord[];
  readonly access: { readonly manage: boolean; readonly viewLeads: boolean };
}

export interface CampaignRoomList {
  readonly items: readonly CampaignRoomRecord[];
}

export interface NewCampaignRoomRequest {
  readonly title: string;
  readonly eventName: string;
  readonly productLine: string;
  readonly expiryDays: number;
}
