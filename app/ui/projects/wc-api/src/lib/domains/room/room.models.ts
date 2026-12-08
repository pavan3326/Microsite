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

export interface Room {
  readonly id: string;
  readonly title: string;
  readonly bank: string;
  readonly snapshot: RoomSnapshot;
  readonly lead: RoomPerson & { readonly note: string };
  readonly understanding: { readonly summary: string; readonly priorities: readonly { readonly title: string; readonly line: string }[] };
  readonly nextStep?: { readonly id: string; readonly title: string; readonly due: string; readonly side: PlanSide; readonly owner?: string };
  readonly team: readonly RoomPerson[];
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
