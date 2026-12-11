export interface ProposalFeatureInput {
  readonly id: string;
  readonly name: string;
  readonly kind: 'platform' | 'optional';
  readonly weeks: number;
  readonly price: number;
}
export interface ProposalInfrastructureInput {
  readonly monthlyHosting: number;
  readonly annualPlatform: number;
  readonly implementationOnce: number;
  readonly region: string;
}
export interface ProposalBuild {
  readonly roomId: string;
  readonly roomName: string;
  readonly currency: string;
  readonly features: readonly ProposalFeatureInput[];
  readonly infrastructure: ProposalInfrastructureInput;
}
export interface ProposalUpdate {
  readonly validUntil: string;
  readonly discountPct: number;
  readonly assumptions: readonly string[];
}
export interface DiscountRequestInput {
  readonly discountPct: number;
  readonly reason: string;
}
export interface DiscountRequest {
  readonly id: string;
  readonly discountPct: number;
  readonly reason: string;
  readonly status: 'pending' | 'approved' | 'rejected';
  readonly submittedBy: string;
  readonly submittedAt: string;
  readonly decisionBy?: string;
  readonly decisionAt?: string;
  readonly decisionNote?: string;
  readonly approvalLevel: 'within-guidance' | 'business-unit' | 'executive';
}
export interface ProposalRedline {
  readonly id: string;
  readonly clause: string;
  readonly original: string;
  readonly proposed: string;
  readonly rationale: string;
  readonly status: 'open' | 'accepted' | 'rejected';
  readonly author: string;
  readonly createdAt: string;
  readonly resolvedBy?: string;
  readonly resolvedAt?: string;
  readonly decisionNote?: string;
}
export interface RedlineInput {
  readonly clause: string;
  readonly original: string;
  readonly proposed: string;
  readonly rationale: string;
}
export interface ProposalVersion {
  readonly number: number;
  readonly createdAt: string;
  readonly createdBy: string;
  readonly reason: string;
  readonly subtotal: number;
  readonly discountPct: number;
  readonly yearOneTotal: number;
  readonly features: readonly ProposalFeatureInput[];
  readonly assumptions: readonly string[];
  readonly redlines: readonly ProposalRedline[];
}
export interface CommercialProposal {
  readonly id: string;
  readonly version: number;
  readonly roomId: string;
  readonly roomName: string;
  readonly currency: string;
  readonly status: 'draft' | 'awaiting-approval' | 'approved' | 'shared';
  readonly validUntil: string;
  readonly features: readonly ProposalFeatureInput[];
  readonly infrastructure: ProposalInfrastructureInput;
  readonly subtotal: number;
  readonly discountPct: number;
  readonly yearOneTotal: number;
  readonly monthlyHosting: number;
  readonly annualPlatform: number;
  readonly implementationOnce: number;
  readonly marginPct?: number;
  readonly assumptions: readonly string[];
  readonly discounts: readonly DiscountRequest[];
  readonly redlines: readonly ProposalRedline[];
  readonly versions: readonly ProposalVersion[];
  readonly access: { readonly edit: boolean; readonly approveDiscount: boolean; readonly redline: boolean; readonly viewMargin: boolean };
}
export interface CommercialProposalList { readonly items: readonly CommercialProposal[]; readonly discountGuidance: DiscountGuidance }
export interface DiscountGuidance {
  readonly standardLimitPct: number;
  readonly businessUnitLimitPct: number;
  readonly executiveLimitPct: number;
  readonly marginFloorPct: number;
  readonly currency: string;
}
