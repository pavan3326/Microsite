/**
 * Wave 2.5 Unified Information Architecture Spine models (F01, F04, F05, F09, F10, F34, F37).
 */
export interface SpineOrganisation {
  readonly id: number;
  readonly ref: string;
  readonly legalName: string;
  readonly displayName: string;
  readonly countryCode?: string | null;
  readonly websiteUrl?: string | null;
  readonly domain?: string | null;
  readonly crmId?: string | null;
  readonly status: string;
  readonly version: number;
}

export interface SpineProductMapping {
  readonly id: number;
  readonly oppRef: string;
  readonly productCode: string;
  readonly productName: string;
  readonly candidateVersion?: string | null;
  readonly assocRole: 'PRIMARY' | 'SECONDARY' | 'CANDIDATE' | 'DISCOVERY' | 'REMOVED';
  readonly scopeStatus: 'CANDIDATE' | 'CONFIRMED' | 'EXCLUDED';
  readonly justification?: string | null;
  readonly version: number;
}

export interface SpineStakeholder {
  readonly id: number;
  readonly oppRef: string;
  readonly contactId: number;
  readonly contactRef: string;
  readonly fullName: string;
  readonly jobTitle?: string | null;
  readonly email?: string | null;
  readonly pursuitRole: string;
  readonly authorityStatus: 'UNKNOWN' | 'PROPOSED' | 'CONFIRMED' | 'NOT_DECISION_MAKER';
  readonly invitationState: string;
  readonly version: number;
}

export interface SpineKnowledgeFact {
  readonly id: number;
  readonly ref: string;
  readonly scope: 'ORGANISATION' | 'OPPORTUNITY';
  readonly category: string;
  readonly statement: string;
  readonly factKind: string;
  readonly sourceRef: string;
  readonly sourceLocator?: string | null;
  readonly status: 'SUGGESTED' | 'VERIFIED' | 'DISPUTED' | 'STALE' | 'SUPERSEDED';
  readonly visibility: string;
  readonly version: number;
}

export interface SpineChangeImpact {
  readonly id: number;
  readonly oppRef: string;
  readonly eventType: string;
  readonly summary: string;
  readonly status: 'OPEN' | 'REVIEWED' | 'RESOLVED';
  readonly createdAt?: string | null;
}

export interface SpineOpportunityContext {
  readonly opportunity: {
    readonly ref: string;
    readonly accountName: string;
    readonly stage: string;
    readonly outcome: string;
    readonly ownerName: string;
  };
  readonly organisation: SpineOrganisation | null;
  readonly products: readonly SpineProductMapping[];
  readonly stakeholders: readonly SpineStakeholder[];
  readonly linkedRooms: readonly { readonly roomRef: string; readonly title: string; readonly status: string }[];
  readonly linkedBids: readonly { readonly bidRef: string; readonly title: string; readonly stage: string }[];
  readonly facts: readonly SpineKnowledgeFact[];
  readonly impacts: readonly SpineChangeImpact[];
  readonly openImpactCount: number;
}
