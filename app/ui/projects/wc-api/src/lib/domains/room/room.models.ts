/**
 * The prospect deal room as the Room API sends it (`contracts/deal-room.yaml`). A guest reads a published snapshot
 * (room, requirements, journeys, feature catalogue) and writes only the buying team's own things: the feature
 * selection, questions and plan steps. Nothing internal is in these shapes: no internal fit, cost, owner, source,
 * review state or flag, and no meeting content (decision D7).
 */

export interface RoomSnapshot {
  readonly version: number;
  readonly publishedAt: string;
}

export interface RoomPerson {
  readonly name: string;
  readonly role: string;
  readonly region?: string;
}

export type PlanSide = 'bank' | 'intellect';

export interface RoomBrandTheme {
  readonly primaryColor: string;
  readonly accentColor: string;
  readonly monogram: string;
}

export interface RoomAuthoredSection {
  readonly id: string;
  readonly kind: string;
  readonly title: string;
  readonly heading?: string;
  readonly body?: string;
  readonly audience?: string;
}

export interface Room {
  readonly id: string;
  readonly title: string;
  readonly bank: string;
  readonly snapshot: RoomSnapshot;
  readonly lead: RoomPerson & { readonly note: string };
  readonly understanding: { readonly summary: string; readonly priorities: readonly { readonly title: string; readonly line: string }[] };
  readonly nextStep?: { readonly id: string; readonly title: string; readonly due: string; readonly side: PlanSide; readonly owner?: string };
  readonly team: readonly RoomPerson[];
  readonly brand?: RoomBrandTheme;
  readonly sections?: readonly RoomAuthoredSection[];
}

export interface BankCode {
  readonly code: string;
  readonly label: string;
  readonly score: number;
}

export type RequirementArea = 'business' | 'technical';

export interface RoomRequirement {
  readonly ref: string;
  readonly section: { readonly code: string; readonly name: string };
  readonly area: RequirementArea;
  readonly priority?: string;
  readonly requirement: string;
  readonly answer: string;
  readonly code: string;
  readonly label: string;
  readonly score: number;
  readonly planned?: { readonly month: string };
}

export interface RequirementList {
  readonly snapshot: RoomSnapshot;
  readonly scale: readonly BankCode[];
  readonly summary: { readonly total: number; readonly byCode: readonly (BankCode & { readonly count: number })[] };
  readonly areas: readonly RequirementArea[];
  readonly items: readonly RoomRequirement[];
  readonly total: number;
}

export interface RequirementQuery {
  readonly area?: RequirementArea;
  readonly code?: string;
  readonly q?: string;
}

export interface Journey {
  readonly id: string;
  readonly title: string;
  readonly outcome: string;
  readonly who?: string;
  readonly steps: readonly string[];
  readonly requirements?: readonly string[];
}

export interface JourneyList {
  readonly snapshot: RoomSnapshot;
  readonly opportunity: string;
  readonly items: readonly Journey[];
}

export interface Feature {
  readonly id: string;
  readonly name: string;
  readonly summary: string;
  readonly group: string;
  readonly kind: 'platform' | 'optional';
  readonly requires: readonly string[];
  readonly covers: readonly string[];
  readonly weeks: number;
  readonly planned?: { readonly month: string };
}

export interface FeatureScope {
  readonly features: number;
  readonly picked: number;
  readonly weeks: number;
  readonly covered: number;
  readonly shared: number;
}

export interface FeatureBoard {
  readonly snapshot: RoomSnapshot;
  readonly groups: readonly { readonly id: string; readonly name: string }[];
  readonly items: readonly Feature[];
  readonly selection: { readonly featureIds: readonly string[]; readonly version: number; readonly updatedBy?: string; readonly updatedAt?: string };
  readonly scope: FeatureScope;
  readonly access: { readonly selection: 'edit' | 'read' };
}

export type QuestionTopic = 'product' | 'technical' | 'commercial' | 'plan';
export const QUESTION_TOPICS: readonly QuestionTopic[] = ['product', 'technical', 'commercial', 'plan'];

export interface RoomQuestion {
  readonly id: number;
  readonly topic: QuestionTopic;
  readonly text: string;
  readonly askedBy: RoomPerson;
  readonly askedAt: string;
  readonly status: 'waiting' | 'answered';
  readonly answer?: { readonly text: string; readonly by: RoomPerson; readonly at: string };
}

export interface QuestionList {
  readonly items: readonly RoomQuestion[];
  readonly total: number;
}

export interface PlanStep {
  readonly id: string;
  readonly title: string;
  readonly side: PlanSide;
  readonly owner: string;
  readonly due: string;
  readonly done: boolean;
  readonly doneBy?: string;
  readonly doneAt?: string;
  readonly canTick: boolean;
}

export interface Plan {
  readonly version: number;
  readonly businessDate: string;
  readonly steps: readonly PlanStep[];
}

// ------------------------------------------------------------------ guest sign-in (deal-room.yaml, guest session)

/** The guest the service signed in, from an invite link or the demo seam. One role in one room. */
export interface GuestSession {
  readonly user: { readonly id: string; readonly name: string; readonly email: string };
  /** The buying-team role: PBE, PSP, PIT or PPR. */
  readonly role: string;
  readonly roleTitle: string;
  readonly room: { readonly id: string; readonly title: string; readonly bank: string; readonly brand?: RoomBrandTheme };
  readonly businessDate: string;
  /** The room pages this role reaches and how, from the screen policy. */
  readonly screens: readonly { readonly screenId: string; readonly mode: 'work' | 'review' | 'read' }[];
}

export interface GuestSignIn {
  readonly token: string;
  readonly session: GuestSession;
}

// ------------------------------------------------------------------ the seller's side (DS-SEL-01, DR-ROOM-09, DR-ROOM-10)

export type GuestStatus = 'invited' | 'active' | 'expired' | 'removed';

export interface RoomGuest {
  readonly id: number;
  readonly name: string;
  readonly email: string;
  readonly role: string;
  readonly roleTitle: string;
  readonly status: GuestStatus;
  /** The last day the link works (yyyy-mm-dd). */
  readonly linkExpiresOn: string;
  /** True when the link ends within the warning window (and has not ended). */
  readonly endingSoon: boolean;
  readonly invitedBy: string;
  readonly invitedAt: string;
  readonly lastSeenAt?: string;
  readonly version: number;
}

export interface SellerRoom {
  readonly id: string;
  readonly title: string;
  readonly bank: string;
  readonly snapshot?: RoomSnapshot;
  readonly guests: number;
  readonly waiting: number;
}

export interface SellerRoomList {
  readonly items: readonly SellerRoom[];
}

export interface GuestList {
  readonly room: { readonly id: string; readonly title: string; readonly bank: string };
  readonly businessDate: string;
  readonly roles: readonly { readonly code: string; readonly title: string }[];
  readonly defaults: { readonly linkDays: number; readonly warnDays: number };
  readonly items: readonly RoomGuest[];
}

export interface InviteDraft {
  readonly name: string;
  readonly email: string;
  readonly role: string;
  readonly linkDays?: number;
}

export interface InvitePreview {
  readonly to: string;
  readonly subject: string;
  readonly body: readonly string[];
  readonly linkExpiresOn: string;
}

/** A new personal link, shown to the seller once. */
export interface InviteIssued {
  readonly guest: RoomGuest;
  readonly invite: { readonly link: string; readonly expiresOn: string };
}

export interface SellerQuestion extends RoomQuestion {
  readonly version: number;
  readonly access: { readonly answer: 'edit' | 'read' };
}

export interface SellerQuestionList {
  readonly room: { readonly id: string; readonly title: string; readonly bank: string };
  readonly items: readonly SellerQuestion[];
  readonly waiting: number;
  readonly total: number;
}

export type CapabilityLayer = 'channels' | 'core' | 'operations' | 'foundation';
export type CapabilityCoverage = 'standard' | 'configured' | 'planned';

export interface CapabilityItem {
  readonly id: string;
  readonly name: string;
  readonly summary: string;
  readonly coverage: CapabilityCoverage;
  readonly plannedMonth?: string;
  readonly featureIds: readonly string[];
  readonly requirements: readonly string[];
}

export interface CapabilityDomain {
  readonly id: string;
  readonly name: string;
  readonly summary: string;
  readonly layer: CapabilityLayer;
  readonly capabilities: readonly CapabilityItem[];
}

export interface CapabilityMap {
  readonly snapshot: RoomSnapshot;
  readonly domains: readonly CapabilityDomain[];
}

export interface BrandPalette {
  readonly id: string;
  readonly name: string;
  readonly primaryColor: string;
  readonly accentColor: string;
}

export interface BrandProfile {
  readonly version: number;
  readonly bankName: string;
  readonly primaryColor: string;
  readonly accentColor: string;
  readonly paletteId: string;
  readonly logoText: string;
  readonly logoDataUrl?: string;
  readonly updatedBy?: string;
  readonly updatedAt?: string;
  readonly palettes: readonly BrandPalette[];
  readonly access: { readonly brand: 'edit' | 'read' };
}

export interface BrandUpdate {
  readonly primaryColor: string;
  readonly accentColor: string;
  readonly paletteId: string;
  readonly logoText: string;
  readonly logoDataUrl?: string;
}

export type HostingOption = 'saas' | 'dedicated-cloud' | 'private-vpc';
export type RegionOption = 'uk-london' | 'eu-frankfurt' | 'ch-zurich';
export type DatabaseOption = 'managed-ha' | 'dedicated-oracle' | 'multi-region';
export type ResilienceOption = 'standard-995' | 'high-999' | 'active-active-9999';
export type EnvironmentOption = 'prod-uat' | 'prod-uat-sit' | 'prod-uat-sit-dr';

export interface InfrastructureChoices {
  readonly hosting: HostingOption;
  readonly region: RegionOption;
  readonly database: DatabaseOption;
  readonly advisers: number;
  readonly clients: number;
  readonly resilience: ResilienceOption;
  readonly environments: EnvironmentOption;
}

export interface InfrastructureEstimate {
  readonly currency: string;
  readonly monthlyHosting: number;
  readonly annualPlatform: number;
  readonly implementationOnce: number;
  readonly yearOneTotal: number;
  readonly rto: string;
  readonly rpo: string;
  readonly residencyOk: boolean;
  readonly residencyNote: string;
}

export interface InfrastructurePlan {
  readonly version: number;
  readonly choices: InfrastructureChoices;
  readonly pickedFeatureIds: readonly string[];
  readonly updatedBy?: string;
  readonly updatedAt?: string;
  readonly estimate: InfrastructureEstimate;
  readonly access: { readonly infrastructure: 'edit' | 'read' };
}

export type DocumentCategory = 'security' | 'submission' | 'technical';

export interface RoomDocument {
  readonly id: string;
  readonly title: string;
  readonly category: DocumentCategory;
  readonly summary: string;
  readonly fileName: string;
  readonly sizeLabel: string;
  readonly updatedAt: string;
  readonly requiresNda: boolean;
  readonly downloads: number;
  readonly lastDownloadedAt?: string;
}

export interface DocumentRoom {
  readonly snapshot: RoomSnapshot;
  readonly nda: {
    readonly version: number;
    readonly accepted: boolean;
    readonly acceptedBy?: string;
    readonly acceptedAt?: string;
    readonly summary: string;
    readonly terms: readonly string[];
    readonly canAccept: boolean;
  };
  readonly items: readonly RoomDocument[];
}

export interface DocumentDownload {
  readonly id: string;
  readonly title: string;
  readonly fileName: string;
  readonly mimeType?: string;
  readonly contentSummary: string;
  readonly contentBase64?: string;
  readonly downloadedAt: string;
}

export type ProposalStatus = 'shared' | 'change_requested' | 'accepted';

export interface ProposalVersionSummary {
  readonly number: number;
  readonly date: string;
  readonly label: string;
  readonly yearOneTotal: number;
  readonly weeks: number;
  readonly changes: readonly string[];
}

export interface ProposalPhase {
  readonly name: string;
  readonly window: string;
  readonly deliverable: string;
}

export interface RoomProposal {
  readonly version: number;
  readonly ref: string;
  readonly status: ProposalStatus;
  readonly validUntil: string;
  readonly currency: string;
  readonly summary: string;
  readonly versions: readonly ProposalVersionSummary[];
  readonly current: {
    readonly featuresInScope: number;
    readonly optionalPicked: readonly string[];
    readonly weeksToGoLive: number;
    readonly infrastructureSummary: string;
    readonly monthlyHosting: number;
    readonly annualPlatform: number;
    readonly implementationOnce: number;
    readonly yearOneTotal: number;
    readonly phases: readonly ProposalPhase[];
    readonly assumptions: readonly string[];
  };
  readonly changeRequest?: { readonly note: string; readonly by: string; readonly at: string };
  readonly accepted?: { readonly by: string; readonly at: string; readonly note?: string };
  readonly access: { readonly decide: 'edit' | 'read'; readonly showCommercials: boolean };
}

export type SandboxStageState = 'done' | 'active' | 'upcoming';

export interface SandboxStage {
  readonly id: string;
  readonly title: string;
  readonly detail: string;
  readonly state: SandboxStageState;
  readonly updatedAt: string;
}

export interface SandboxRole {
  readonly id: string;
  readonly title: string;
  readonly audience: 'business' | 'technical';
  readonly summary: string;
  readonly loginHint: string;
  readonly walkthrough: readonly string[];
}

export interface RoomSandbox {
  readonly version: number;
  readonly status: 'preparing' | 'ready';
  readonly progressPct: number;
  readonly targetDate: string;
  readonly environmentUrl: string;
  readonly region: string;
  readonly brandApplied: { readonly bankName: string; readonly primaryColor: string; readonly accentColor: string };
  readonly includedFeatures: readonly string[];
  readonly stages: readonly SandboxStage[];
  readonly dataPack: { readonly households: number; readonly portfolios: number; readonly accounts: number; readonly instruments: number };
  readonly roles: readonly SandboxRole[];
  readonly lastLaunch?: { readonly roleId: string; readonly roleTitle: string; readonly by: string; readonly at: string };
  readonly access: { readonly launch: 'edit' | 'read' };
}
