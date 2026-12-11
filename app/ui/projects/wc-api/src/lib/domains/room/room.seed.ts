/**
 * The demo room: a wealth platform replacement for Ashcombe & Hale Private Bank, a fictional UK private bank (the
 * sample bid's bank). Its requirements are published from the demo bid (`room.publish.ts`), so the fit a guest reads
 * is exactly the bid's signed-off answers and nothing else. Everything else here (our understanding, journeys, the
 * feature catalogue, the plan and the questions) is what the seller composed for the room. Every person is fictional:
 * the buying team are the deal room's demo guests, our team carries the Studio's demo names.
 *
 * Written in the guest's voice: "you" for the bank, "we" for Intellect. No internal words (the guest-copy test reads
 * every string here).
 */
import { BID_DEMO } from '../bid/bid.seed';
import type {
  BrandPalette, CapabilityDomain, Feature, InfrastructureChoices, Journey, PlanSide, ProposalPhase,
  ProposalVersionSummary, QuestionTopic, RoomDocument, RoomPerson, SandboxRole, SandboxStage,
} from './room.models';
import { publishRequirements } from './room.publish';

export const ROOM_ID = 'ROOM-1001';

/** The room's clock: the bid's business date. */
export const ROOM_BUSINESS_DATE = BID_DEMO.businessDate;

export const ROOM_SNAPSHOT = { version: 3, publishedAt: '2027-01-08T16:30:00Z' } as const;

export const ROOM_HOME = {
  id: ROOM_ID,
  title: 'Wealth platform replacement',
  bank: BID_DEMO.bid.account,
  lead: {
    name: 'Sam Okafor',
    role: 'Your deal lead',
    region: 'United Kingdom',
    note: 'Thank you for your time last week. This room holds what we heard, our answers so far and the plan we agreed.',
  },
  understanding: {
    summary: 'You are replacing your wealth platform for private banking and discretionary clients, on one platform hosted in the UK.',
    priorities: [
      { title: 'Onboard whole families', line: 'Joint, minor and trust accounts, with checks per holder.' },
      { title: 'Discretionary at scale', line: 'Models, mandates and rebalancing across every portfolio.' },
      { title: 'Reporting clients trust', line: 'Clear statements and an annual costs report.' },
      { title: 'Safe and UK-hosted', line: 'Your sign-on, your keys and your data centre.' },
    ],
  },
  team: [
    { name: 'Sam Okafor', role: 'Your deal lead', region: 'United Kingdom' },
    { name: 'Asha Rao', role: 'Solution lead', region: 'United Kingdom' },
    { name: 'Li Wei', role: 'Technical and security lead', region: 'United Kingdom' },
    { name: 'Tom Hale', role: 'Proposal and documents', region: 'United Kingdom' },
  ] satisfies RoomPerson[],
};

/** Integration and data, security and access: the sections our technical lead answers. */
export const TECHNICAL_SECTIONS = ['E', 'F'] as const;

/** Published once, at seed time, the way the Room API stores a snapshot at publish. */
export const ROOM_REQUIREMENTS = publishRequirements({
  lines: BID_DEMO.lines,
  scale: BID_DEMO.scale,
  sections: BID_DEMO.bid.sections,
  technicalSections: TECHNICAL_SECTIONS,
});

export const ROOM_OPPORTUNITY = 'Private banking';

export const ROOM_JOURNEYS: readonly Journey[] = [
  {
    id: 'J1',
    title: 'Open an account for a family',
    outcome: 'Joint and minor accounts opened in one sitting.',
    who: 'Relationship manager',
    steps: ['Start one application for the family', 'Each holder completes the checks once', 'Name a guardian for the minor', 'The account opens when every holder is done'],
    requirements: ['A.19', 'A.07'],
  },
  {
    id: 'J2',
    title: 'Run a discretionary book',
    outcome: 'See drift across portfolios and rebalance in one go.',
    who: 'Portfolio manager',
    steps: ['Update a model portfolio', 'See which portfolios drift from it', 'Create a proposal for each portfolio', 'Release orders once mandate checks pass'],
    requirements: ['B.33', 'B.09'],
  },
  {
    id: 'J3',
    title: 'Place and follow an order',
    outcome: 'Orders reach brokers and fills update the position live.',
    who: 'Dealer',
    steps: ['Place the order for one client or many', 'It routes to the broker electronically', 'Partial fills update the position', 'The rest stays open until filled or cancelled'],
    requirements: ['C.05'],
  },
  {
    id: 'J4',
    title: 'Send the quarterly statement',
    outcome: 'Branded statements, produced and delivered on time.',
    who: 'Client operations',
    steps: ['The quarter closes', 'Statements are produced in your brand', 'You check a sample', 'Clients get the statement in the app and by post'],
    requirements: ['D.03'],
  },
  {
    id: 'J5',
    title: 'Connect your own channels',
    outcome: 'Your apps use our documented services, behind your sign-on.',
    who: 'Your IT team',
    steps: ['Your users sign in with your single sign-on', 'Your apps call documented services', 'Access is checked on every call'],
    requirements: ['E.12', 'F.03'],
  },
];

export const ROOM_FEATURE_GROUPS = [
  { id: 'onboarding', name: 'Onboarding' },
  { id: 'advice', name: 'Advice and portfolios' },
  { id: 'orders', name: 'Orders' },
  { id: 'reporting', name: 'Reporting' },
  { id: 'digital', name: 'Digital and integration' },
] as const;

/** Weeks to go live with the platform features alone: the base plan the picked features add to. */
export const ROOM_BASE_WEEKS = 16;

export const ROOM_FEATURES: readonly Feature[] = [
  { id: 'F-ONB', name: 'Digital onboarding', summary: 'Individual, joint and minor accounts, checks per holder.', group: 'onboarding', kind: 'platform', requires: [], covers: ['A.19', 'A.07'], weeks: 0 },
  { id: 'F-PORT', name: 'Portfolio management', summary: 'Mandates, models and holdings at tax-lot level.', group: 'advice', kind: 'platform', requires: [], covers: ['B.04'], weeks: 0 },
  { id: 'F-ORD', name: 'Order management', summary: 'Electronic routing to brokers, with live fills.', group: 'orders', kind: 'platform', requires: [], covers: ['C.05'], weeks: 0 },
  { id: 'F-STM', name: 'Client statements', summary: 'Quarterly statements in your brand.', group: 'reporting', kind: 'platform', requires: [], covers: ['D.03'], weeks: 0 },
  { id: 'F-API', name: 'Open services', summary: 'Documented services for your own channels.', group: 'digital', kind: 'platform', requires: [], covers: ['E.12'], weeks: 0 },
  { id: 'F-SSO', name: 'Single sign-on', summary: 'Your identity provider, with multi-factor sign-in.', group: 'digital', kind: 'platform', requires: [], covers: ['F.03'], weeks: 0 },
  { id: 'O-TRUST', name: 'Corporate and trust clients', summary: 'Beneficial owners traced through every layer.', group: 'onboarding', kind: 'optional', requires: ['F-ONB'], covers: ['A.38'], weeks: 4 },
  { id: 'O-EKYC', name: 'Automatic ID checks', summary: 'Documents read and checked in seconds.', group: 'onboarding', kind: 'optional', requires: ['F-ONB'], covers: ['A.31'], weeks: 2 },
  { id: 'O-SUIT', name: 'Suitability and risk profile', summary: 'Risk questions and scoring you set yourself.', group: 'advice', kind: 'optional', requires: [], covers: [], weeks: 2 },
  { id: 'O-ESG', name: 'Sustainability preferences', summary: 'Client preferences carried into advice.', group: 'advice', kind: 'optional', requires: ['O-SUIT'], covers: ['B.41'], weeks: 2 },
  { id: 'O-REBAL', name: 'Bulk rebalancing', summary: 'Proposals for every portfolio on a model.', group: 'advice', kind: 'optional', requires: ['F-PORT'], covers: ['B.33'], weeks: 3 },
  { id: 'O-GOALS', name: 'Goal planning', summary: 'Goals per client with projected outcomes.', group: 'advice', kind: 'optional', requires: ['O-SUIT'], covers: ['B.58'], weeks: 3, planned: { month: 'Jun 2027' } },
  { id: 'O-FRAC', name: 'Fractional fund orders', summary: 'Clients buy part units of funds in the app.', group: 'orders', kind: 'optional', requires: ['O-APP'], covers: ['C.24'], weeks: 1, planned: { month: 'Jun 2027' } },
  { id: 'O-RMDASH', name: 'Relationship manager dashboard', summary: 'Assets, revenue and flows for each book.', group: 'reporting', kind: 'optional', requires: [], covers: ['D.15'], weeks: 2 },
  { id: 'O-WELSH', name: 'Statements in Welsh', summary: 'Every statement in Welsh as well as English.', group: 'reporting', kind: 'optional', requires: ['F-STM'], covers: ['D.21'], weeks: 1 },
  { id: 'O-APP', name: 'Client mobile app', summary: 'Portfolios, statements and orders on the phone.', group: 'digital', kind: 'optional', requires: ['F-API'], covers: [], weeks: 4 },
];

export const ROOM_SELECTION = { featureIds: ['O-SUIT', 'O-APP'], version: 2, updatedBy: 'Harriet Cole', updatedAt: '2027-01-07T11:20:00Z' };

export interface PlanStepRecord {
  readonly id: string;
  readonly title: string;
  readonly side: PlanSide;
  readonly owner: string;
  readonly due: string;
  readonly done: boolean;
  readonly doneBy?: string;
  readonly doneAt?: string;
}

export const ROOM_PLAN: { readonly version: number; readonly steps: readonly PlanStepRecord[] } = {
  version: 4,
  steps: [
    { id: 'S1', title: 'Discovery workshop', side: 'intellect', owner: 'Sam Okafor', due: '2026-12-14', done: true, doneBy: 'Sam Okafor', doneAt: '2026-12-14T15:00:00Z' },
    { id: 'S2', title: 'Share your requirement list', side: 'bank', owner: 'Harriet Cole', due: '2026-12-18', done: true, doneBy: 'Jonathan Reeve', doneAt: '2026-12-17T10:05:00Z' },
    { id: 'S3', title: 'Walk through our answers with you', side: 'intellect', owner: 'Asha Rao', due: '2027-01-08', done: true, doneBy: 'Asha Rao', doneAt: '2027-01-08T12:00:00Z' },
    { id: 'S4', title: 'Agree your evaluation dates', side: 'bank', owner: 'Jonathan Reeve', due: '2027-01-08', done: false },
    { id: 'S5', title: 'Confirm features for the sandbox', side: 'bank', owner: 'Harriet Cole', due: '2027-01-13', done: false },
    { id: 'S6', title: 'Review our security answers', side: 'bank', owner: 'Priyanka Shah', due: '2027-01-15', done: false },
    { id: 'S7', title: 'Sandbox ready with your choices', side: 'intellect', owner: 'Li Wei', due: '2027-01-20', done: false },
    { id: 'S8', title: 'Proposal shared', side: 'intellect', owner: 'Sam Okafor', due: '2027-01-22', done: false },
    { id: 'S9', title: 'Decision meeting', side: 'bank', owner: 'Jonathan Reeve', due: '2027-02-05', done: false },
  ],
};

export interface QuestionRecord {
  readonly id: number;
  readonly topic: QuestionTopic;
  readonly text: string;
  readonly askedBy: RoomPerson;
  readonly askedAt: string;
  readonly answer?: { readonly text: string; readonly by: RoomPerson; readonly at: string };
}

export const ROOM_QUESTIONS: readonly QuestionRecord[] = [
  {
    id: 1,
    topic: 'product',
    text: 'Can a relationship manager see a whole family on one screen?',
    askedBy: { name: 'Harriet Cole', role: 'Business evaluator' },
    askedAt: '2027-01-06T09:40:00Z',
    answer: {
      text: 'Yes. A household view groups every member\'s accounts, with totals for the family and for each member.',
      by: { name: 'Asha Rao', role: 'Solution lead' },
      at: '2027-01-06T14:10:00Z',
    },
  },
  {
    id: 2,
    topic: 'technical',
    text: 'Which identity providers can you work with?',
    askedBy: { name: 'Priyanka Shah', role: 'IT and security' },
    askedAt: '2027-01-08T08:15:00Z',
    answer: {
      text: 'Any provider that supports SAML 2.0 or OpenID Connect. We can show you the set-up in your sandbox.',
      by: { name: 'Li Wei', role: 'Technical and security lead' },
      at: '2027-01-08T11:30:00Z',
    },
  },
  {
    id: 3,
    topic: 'commercial',
    text: 'How long will the prices in the proposal stand?',
    askedBy: { name: 'Martin Doyle', role: 'Procurement' },
    askedAt: '2027-01-10T16:45:00Z',
  },
];

/**
 * The buying team's seats in the demo room (DS-SEL-01, journey UJ-C03), as the seller sees them. The four active
 * guests are the deal room's demo people (they sign in through the demo seam by `demoLogin`). Eleanor holds a link she
 * has not used yet; Owen's link ran out before he used it. Each seat's personal link is a token; the demo tokens are
 * fixed so a demo can open the room by link. In a real room a token is random and shown to the seller once.
 */
export type GuestRole = 'PBE' | 'PSP' | 'PIT' | 'PPR';
export const GUEST_ROLE_CODES: readonly GuestRole[] = ['PBE', 'PSP', 'PIT', 'PPR'];

export interface GuestRecord {
  readonly id: number;
  readonly name: string;
  readonly email: string;
  readonly role: GuestRole;
  /** INVITED until the first sign-in by link, then ACTIVE. EXPIRED when the seller ends the link; REMOVED for good. */
  readonly state: 'INVITED' | 'ACTIVE' | 'EXPIRED' | 'REMOVED';
  /** The last day the link and every session from it work (yyyy-mm-dd). */
  readonly linkExpiresOn: string;
  readonly invitedBy: string;
  readonly invitedAt: string;
  readonly lastSeenAt?: string;
  readonly demoLogin?: string;
  readonly version: number;
}

export interface InviteRecord {
  readonly token: string;
  readonly guestId: number;
  readonly revoked: boolean;
}

/** How long a new link works, in days (EV-ACC-06: the access and policy setting; our default). */
export const ROOM_LINK_DAYS = 14;
/** A link this close to its last day shows as ending soon (EV-ACC-06, link.expiring; our call). */
export const ROOM_LINK_WARN_DAYS = 3;

export const ROOM_GUESTS: readonly GuestRecord[] = [
  { id: 1, name: 'Harriet Cole', email: 'harriet.cole@ashcombehale.example', role: 'PBE', state: 'ACTIVE', linkExpiresOn: '2027-01-29', invitedBy: 'Sam Okafor', invitedAt: '2026-12-15T10:00:00Z', lastSeenAt: '2027-01-07T11:20:00Z', demoLogin: 'harriet.cole', version: 2 },
  { id: 2, name: 'Jonathan Reeve', email: 'jonathan.reeve@ashcombehale.example', role: 'PSP', state: 'ACTIVE', linkExpiresOn: '2027-01-29', invitedBy: 'Sam Okafor', invitedAt: '2026-12-15T10:02:00Z', lastSeenAt: '2027-01-08T17:05:00Z', demoLogin: 'jonathan.reeve', version: 2 },
  { id: 3, name: 'Priyanka Shah', email: 'priyanka.shah@ashcombehale.example', role: 'PIT', state: 'ACTIVE', linkExpiresOn: '2027-01-13', invitedBy: 'Sam Okafor', invitedAt: '2026-12-30T09:15:00Z', lastSeenAt: '2027-01-08T08:10:00Z', demoLogin: 'priyanka.shah', version: 2 },
  { id: 4, name: 'Martin Doyle', email: 'martin.doyle@ashcombehale.example', role: 'PPR', state: 'ACTIVE', linkExpiresOn: '2027-01-29', invitedBy: 'Sam Okafor', invitedAt: '2027-01-04T14:30:00Z', lastSeenAt: '2027-01-10T16:40:00Z', demoLogin: 'martin.doyle', version: 3 },
  { id: 5, name: 'Eleanor Marsh', email: 'eleanor.marsh@ashcombehale.example', role: 'PBE', state: 'INVITED', linkExpiresOn: '2027-01-22', invitedBy: 'Sam Okafor', invitedAt: '2027-01-08T09:30:00Z', version: 1 },
  { id: 6, name: 'Owen Pritchard', email: 'owen.pritchard@ashcombehale.example', role: 'PIT', state: 'INVITED', linkExpiresOn: '2027-01-06', invitedBy: 'Sam Okafor', invitedAt: '2026-12-23T12:00:00Z', version: 1 },
];

export const ROOM_INVITES: readonly InviteRecord[] = [
  { token: 'demo-invite-harriet', guestId: 1, revoked: false },
  { token: 'demo-invite-jonathan', guestId: 2, revoked: false },
  { token: 'demo-invite-priyanka', guestId: 3, revoked: false },
  // Martin's first link was reissued when he changed his email domain; the old one is refused.
  { token: 'demo-invite-martin-old', guestId: 4, revoked: true },
  { token: 'demo-invite-martin', guestId: 4, revoked: false },
  { token: 'demo-invite-eleanor', guestId: 5, revoked: false },
  { token: 'demo-invite-owen', guestId: 6, revoked: false },
];

/** Where a personal link opens the room. */
export const ROOM_LINK_BASE = 'http://localhost:4267/invite';
export const ROOM_CAPABILITY_DOMAINS: readonly CapabilityDomain[] = [
  {
    id: 'dom-client',
    name: 'Client and adviser channels',
    summary: 'How your advisers and clients meet, view holdings and approve actions.',
    layer: 'channels',
    capabilities: [
      { id: 'cap-onb', name: 'Family and trust onboarding', summary: 'Joint, minor and trust applications with checks per holder.', coverage: 'standard', featureIds: ['F-ONB', 'O-TRUST', 'O-EKYC'], requirements: ['A.19', 'A.07', 'A.31', 'A.38'] },
      { id: 'cap-rm', name: 'Relationship manager workspace', summary: 'Household totals, revenue, flows and meeting prep on one screen.', coverage: 'standard', featureIds: ['O-RMDASH'], requirements: ['D.15'] },
      { id: 'cap-mob', name: 'Client mobile and web portal', summary: 'Portfolios, statements and orders in your own brand.', coverage: 'configured', featureIds: ['O-APP', 'F-STM'], requirements: ['D.03'] },
    ],
  },
  {
    id: 'dom-advice',
    name: 'Advisory and discretionary core',
    summary: 'Suitability, model portfolios, mandate checks and goal planning.',
    layer: 'core',
    capabilities: [
      { id: 'cap-suit', name: 'Suitability and risk profiling', summary: 'Questionnaires and scoring rules configured to your policy.', coverage: 'standard', featureIds: ['O-SUIT', 'O-ESG'], requirements: ['B.41'] },
      { id: 'cap-port', name: 'Discretionary portfolio management', summary: 'Mandates, tax-lot holdings, drift alerts and bulk rebalancing.', coverage: 'standard', featureIds: ['F-PORT', 'O-REBAL'], requirements: ['B.04', 'B.09', 'B.33'] },
      { id: 'cap-goal', name: 'Goal-based planning', summary: 'Client goals with projected cash flows and review triggers.', coverage: 'planned', plannedMonth: 'Jun 2027', featureIds: ['O-GOALS'], requirements: ['B.58'] },
    ],
  },
  {
    id: 'dom-ops',
    name: 'Orders, settlement and reporting',
    summary: 'Electronic broker routing, fills and branded client statements.',
    layer: 'operations',
    capabilities: [
      { id: 'cap-ord', name: 'Order routing and execution', summary: 'Single and bulk orders routed to brokers with live partial fills.', coverage: 'standard', featureIds: ['F-ORD'], requirements: ['C.05'] },
      { id: 'cap-frac', name: 'Fractional fund orders', summary: 'Part-unit fund orders placed directly from the client app.', coverage: 'planned', plannedMonth: 'Jun 2027', featureIds: ['O-FRAC'], requirements: ['C.24'] },
      { id: 'cap-rep', name: 'Statements and regulatory packs', summary: 'Quarterly statements, annual costs reports and bilingual output.', coverage: 'configured', featureIds: ['F-STM', 'O-WELSH'], requirements: ['D.03', 'D.21'] },
    ],
  },
  {
    id: 'dom-found',
    name: 'Integration, security and residency',
    summary: 'Open services, your identity provider and UK-hosted controls.',
    layer: 'foundation',
    capabilities: [
      { id: 'cap-api', name: 'Open services and events', summary: 'Documented services and real-time webhooks for your channels.', coverage: 'standard', featureIds: ['F-API'], requirements: ['E.12'] },
      { id: 'cap-sso', name: 'Identity, access and audit', summary: 'Single sign-on, multi-factor checks and tamper-evident logs.', coverage: 'standard', featureIds: ['F-SSO'], requirements: ['F.03'] },
    ],
  },
];

export const ROOM_BRAND_PALETTES: readonly BrandPalette[] = [
  { id: 'forest-gold', name: 'Forest and gold', primaryColor: '#1D4A33', accentColor: '#BF9659' },
  { id: 'navy-copper', name: 'Mayfair navy and copper', primaryColor: '#1B365D', accentColor: '#B87333' },
  { id: 'slate-teal', name: 'Slate and deep teal', primaryColor: '#243B4A', accentColor: '#2B7A78' },
  { id: 'claret-sand', name: 'Claret and warm sand', primaryColor: '#5C2232', accentColor: '#C59B5F' },
  { id: 'pine-amber', name: 'Highland pine and amber', primaryColor: '#16382C', accentColor: '#C68B2C' },
];

export const ROOM_BRAND_DEFAULT = {
  version: 1,
  bankName: BID_DEMO.bid.account,
  primaryColor: '#1D4A33',
  accentColor: '#BF9659',
  paletteId: 'forest-gold',
  logoText: 'Ashcombe & Hale',
  updatedBy: 'Sam Okafor',
  updatedAt: '2027-01-08T16:30:00Z',
};

export const ROOM_INFRA_DEFAULT: { readonly version: number; readonly choices: InfrastructureChoices; readonly updatedBy: string; readonly updatedAt: string } = {
  version: 1,
  choices: {
    hosting: 'dedicated-cloud',
    region: 'uk-london',
    database: 'managed-ha',
    advisers: 140,
    clients: 45000,
    resilience: 'high-999',
    environments: 'prod-uat-sit',
  },
  updatedBy: 'Li Wei',
  updatedAt: '2027-01-08T16:30:00Z',
};

export const ROOM_NDA_DEFAULT = {
  version: 1,
  accepted: false,
  summary: 'Mutual confidentiality covering our security architecture, independent test summaries and commercial terms.',
  terms: [
    'All architecture, security and commercial documents shared in this room are confidential to Ashcombe & Hale Private Bank and Intellect.',
    'Documents may be shared only with members of your evaluation team and professional advisers bound by equivalent confidentiality.',
    'Access is logged by person and date for your compliance records.',
  ],
};

export const ROOM_DOCUMENTS_DEFAULT: readonly RoomDocument[] = [
  {
    id: 'DOC-SUB-01',
    title: 'Executive summary and platform overview',
    category: 'submission',
    summary: 'Overview of the platform, delivery approach and team for your wealth replacement programme.',
    fileName: 'Ashcombe-Hale-Executive-Summary.txt',
    sizeLabel: '1.4 MB',
    updatedAt: '2027-01-08',
    requiresNda: false,
    downloads: 2,
  },
  {
    id: 'DOC-SUB-02',
    title: 'Completed requirements response pack',
    category: 'submission',
    summary: 'Signed answers mapped to your scoring scale and section numbering.',
    fileName: 'Ashcombe-Hale-Requirements-Response.txt',
    sizeLabel: '2.8 MB',
    updatedAt: '2027-01-08',
    requiresNda: false,
    downloads: 1,
  },
  {
    id: 'DOC-TECH-01',
    title: 'UK cloud reference architecture',
    category: 'technical',
    summary: 'Network topology, UK London residency, key management and single sign-on integration guide.',
    fileName: 'Ashcombe-Hale-UK-Architecture.txt',
    sizeLabel: '3.2 MB',
    updatedAt: '2027-01-08',
    requiresNda: false,
    downloads: 1,
  },
  {
    id: 'DOC-SEC-01',
    title: 'ISO 27001 and SOC 2 Type II attestation pack',
    category: 'security',
    summary: 'Current independent audit certificates and scope statements for UK-hosted operations.',
    fileName: 'Intellect-ISO27001-SOC2-Pack.txt',
    sizeLabel: '4.1 MB',
    updatedAt: '2027-01-05',
    requiresNda: true,
    downloads: 0,
  },
  {
    id: 'DOC-SEC-02',
    title: 'Independent penetration test summary',
    category: 'security',
    summary: 'Latest CREST-accredited application and cloud security test summary with remediation status.',
    fileName: 'Intellect-PenTest-Summary-2026.txt',
    sizeLabel: '1.9 MB',
    updatedAt: '2027-01-05',
    requiresNda: true,
    downloads: 0,
  },
  {
    id: 'DOC-SEC-03',
    title: 'Data protection and UK GDPR schedule',
    category: 'security',
    summary: 'Sub-processor register, encryption standards and breach notification commitments.',
    fileName: 'Intellect-UK-GDPR-Schedule.txt',
    sizeLabel: '1.1 MB',
    updatedAt: '2027-01-06',
    requiresNda: true,
    downloads: 0,
  },
];

export const ROOM_PROPOSAL_DEFAULT = {
  version: 2,
  ref: 'PROP-AH-2027-02',
  status: 'shared' as const,
  validUntil: '2027-03-31',
  currency: 'GBP',
  summary: 'A UK-hosted wealth platform for Ashcombe & Hale Private Bank covering family onboarding, discretionary portfolios, broker routing and branded client reporting, delivered in three structured phases.',
  versions: [
    {
      number: 1,
      date: '2026-12-22',
      label: 'Initial outline',
      yearOneTotal: 428000,
      weeks: 18,
      changes: ['Base platform scope across onboarding, portfolios, orders and statements', 'Initial UK cloud sizing for 100 advisers'],
    },
    {
      number: 2,
      date: '2027-01-08',
      label: 'Updated with your scope and UK hosting',
      yearOneTotal: 486000,
      weeks: 22,
      changes: ['Added Suitability and Client mobile app from your feature choices', 'Updated UK London dedicated cloud with high-availability database'],
    },
  ] satisfies readonly ProposalVersionSummary[],
  phases: [
    { name: 'Phase 1: Foundation and brand', window: 'Weeks 1 to 6', deliverable: 'UK environments, single sign-on, your brand and sample portfolio migration' },
    { name: 'Phase 2: Core journeys and integration', window: 'Weeks 7 to 16', deliverable: 'Onboarding, discretionary rebalancing, broker routing and client statements' },
    { name: 'Phase 3: Acceptance and go-live', window: 'Weeks 17 to go-live', deliverable: 'Parallel run, regulatory checks, adviser training and live cut-over' },
  ] satisfies readonly ProposalPhase[],
  assumptions: [
    'Prices are in GBP, exclude VAT and remain valid until 31 March 2027.',
    'Hosting and platform fees adjust automatically if you change your feature or hosting choices in this room.',
    'Single sign-on uses your existing SAML 2.0 or OpenID Connect identity provider.',
    'Data migration covers up to 45,000 active client portfolios from a single source extract.',
  ],
};

export const ROOM_SANDBOX_STAGES: readonly SandboxStage[] = [
  { id: 'ST-1', title: 'UK London environment reserved', detail: 'Isolated UK cloud workspace with encryption keys generated.', state: 'done', updatedAt: '2027-01-08' },
  { id: 'ST-2', title: 'Selected modules enabled', detail: 'Core wealth modules plus your optional feature choices activated.', state: 'done', updatedAt: '2027-01-09' },
  { id: 'ST-3', title: 'Your brand colours applied', detail: 'Header, statements and client app styled with your saved brand choices.', state: 'done', updatedAt: '2027-01-09' },
  { id: 'ST-4', title: 'Sample UK wealth data loaded', detail: '120 households, 340 portfolios and 480 instruments ready for evaluation.', state: 'done', updatedAt: '2027-01-10' },
  { id: 'ST-5', title: 'Access ready for your team', detail: 'Evaluation logins and guided walkthroughs active for business and IT reviewers.', state: 'done', updatedAt: '2027-01-10' },
];

export const ROOM_SANDBOX_ROLES: readonly SandboxRole[] = [
  {
    id: 'role-rm',
    title: 'Relationship manager',
    audience: 'business',
    summary: 'Open a joint and minor family account, run suitability checks and review a household summary.',
    loginHint: 'rm.demo@ashcombe-eval.example',
    walkthrough: [
      'Open the Whitmore family household view to inspect combined assets and cash.',
      'Start a new junior account linked to the parents with guardian checks.',
      'Generate a branded quarterly portfolio review pack.',
    ],
  },
  {
    id: 'role-pm',
    title: 'Discretionary portfolio manager',
    audience: 'business',
    summary: 'Inspect model drift across client books, check mandate limits and stage bulk orders.',
    loginHint: 'pm.demo@ashcombe-eval.example',
    walkthrough: [
      'Open the Balanced Growth model and inspect portfolios drifting beyond 2%.',
      'Run a rebalance proposal and review pre-trade suitability alerts.',
      'Release staged orders and inspect simulated broker fills.',
    ],
  },
  {
    id: 'role-it',
    title: 'IT and security architect',
    audience: 'technical',
    summary: 'Test single sign-on claims, inspect OpenAPI services and review tamper-evident audit logs.',
    loginHint: 'it.demo@ashcombe-eval.example',
    walkthrough: [
      'Inspect the OIDC single sign-on configuration and role mapping.',
      'Call the portfolio holdings service with a scoped evaluation token.',
      'Verify audit log entries and UK London data residency headers.',
    ],
  },
];
