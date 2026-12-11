/** The rows the admin stand-in keeps, shaped like the service's tables (V1, V3, V104, V107, V130, V131). */
export interface PersonRec { userId: number; login: string; name: string; email: string | null; jobTitle: string | null; region: string | null; source: string; status: string; version: number }
export interface GrantRec {
  grantId: number; userId: number; role: string; scopeType: string; scopeValue: string | null; bu: string | null; productLine: string | null;
  region: string | null; oppType: string | null; bidId: number | null; validTo: string | null; grantedBy: string; approvedBy: string | null;
  revokedBy: string | null; revokeReason: string | null; version: number; ended?: boolean;
}
export interface RoleRec { code: string; name: string; kind: string; group: string; description: string; wholeScope: boolean }
export interface ScopeRec { type: string; code: string; name: string; bu: string | null; active: boolean }
export interface ListRec { code: string; name: string; ownerRole: string; usualScope: string; fixed: boolean }
export interface ValueRec { id: number; list: string; code: string; label: string; order: number; active: boolean; protected: boolean; scopeType: string; scopeValue: string | null; version: number }
export interface DealRec { bidId: number; ref: string; account: string; title: string; bu: string; productLine: string; region: string; oppType: string; release: string | null; status: string }
export interface LineRec { code: string; summary: string | null; currentRelease: string | null; knowledgeSource: string | null; status: string; registeredBy: string; bu: string; version: number }
export interface GroupRec { id: number; productLine: string; name: string; bu: string; version: number }
export interface RequestRec {
  id: number; userId: number; role: string; scopeType: string; scopeValue: string | null; bu: string | null; productLine: string | null; region: string | null;
  oppType: string | null; bidId: number | null; validTo: string | null; reason: string; status: string; requestedBy: string; requestedAt: string;
  decidedBy: string | null; decisionNote: string | null; grantId: number | null; teamAdded: boolean; version: number;
}
export interface ReviewRec { id: number; period: string; dueDate: string; status: string; preparedBy: string; confirmedBy: string | null; confirmedAt: string | null; confirmNote: string | null; returnNote: string | null; version: number }
export interface ReviewItemRec { id: number; reviewId: number; grantId: number; decision: string | null; decidedBy: string | null; note: string | null }
export interface TeamRec { bidRef: string; login: string; role: string }

export interface AdminSeed {
  people: PersonRec[]; grants: GrantRec[]; roles: RoleRec[]; scopes: ScopeRec[]; lists: ListRec[]; values: ValueRec[]; deals: DealRec[];
  lines: LineRec[]; lineRegions: [string, string][]; lineTypes: [string, string][]; groups: GroupRec[]; requests: RequestRec[];
  reviews: ReviewRec[]; reviewItems: ReviewItemRec[]; team: TeamRec[];
}
