/** `contracts/admin.yaml`: the admin area as app/api AdminController serves it. */
export type FieldMode = 'edit' | 'read';
export type AccessMap = Readonly<Record<string, FieldMode>>;
export type ScopeKind = 'global' | 'businessUnit' | 'productLine' | 'region' | 'deal';

export interface Who { readonly login: string; readonly name: string }
export interface Scope { readonly kind: ScopeKind; readonly code?: string; readonly name: string; readonly productLine?: string }
export interface ScopeInput { readonly kind: ScopeKind; readonly code?: string; readonly productLine?: string }

export interface PersonRow { readonly login: string; readonly name: string; readonly jobTitle?: string | null; readonly status?: string; readonly roles: readonly string[]; readonly pending?: number }
export interface PeoplePage { readonly items: readonly PersonRow[]; readonly counts?: { readonly people: number; readonly pending: number; readonly withoutAccess: number }; readonly actions: readonly string[] }
export interface Grant {
  readonly id: number; readonly role: string; readonly roleName: string; readonly scope: Scope; readonly active: boolean; readonly grantedBy?: Who; readonly approvedBy?: Who;
  readonly revokedBy?: Who; readonly revokeReason?: string; readonly validTo?: string; readonly lastReview?: string; readonly version: number; readonly actions: readonly string[];
}
export type RequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN';
export interface GrantRequest {
  readonly id: number; readonly person: Who; readonly role: string; readonly roleName: string; readonly scope: Scope; readonly reason: string; readonly validTo?: string;
  readonly status: RequestStatus; readonly requestedBy: Who; readonly createdAt: string | null; readonly decidedBy?: Who; readonly decisionNote?: string;
  readonly heldBack?: 'OWN_REQUEST' | 'OWN_ROLE'; readonly version: number; readonly actions: readonly string[];
}
export interface Person {
  readonly login: string; readonly name: string; readonly jobTitle?: string | null; readonly email?: string | null; readonly status?: 'ACTIVE' | 'DISABLED' | 'LEFT'; readonly source?: string;
  readonly region?: Scope; readonly createdAt: string | null; readonly version: number; readonly access: AccessMap; readonly grants: readonly Grant[];
  readonly requests?: readonly GrantRequest[]; readonly actions: readonly string[];
}
export interface NewPerson { name: string; jobTitle?: string; email?: string; region?: string; login?: string }
export interface PersonChange { name?: string; jobTitle?: string; email?: string; region?: string; status?: string }
export interface RoleOption { readonly code: string; readonly name: string; readonly group: string; readonly does: string; readonly wholeScope: boolean }
export interface ScopeOption { readonly code: string; readonly name: string; readonly businessUnit?: string | null; readonly productLine?: string }
export interface AccessOptions {
  readonly roles: readonly RoleOption[];
  readonly scopes: { readonly businessUnits: readonly ScopeOption[]; readonly productLines: readonly ScopeOption[]; readonly regions: readonly ScopeOption[]; readonly deals: readonly ScopeOption[] };
  readonly groupRoles: readonly string[];
}
export interface NewGrantRequest { role: string; scope: ScopeInput; reason: string; validTo?: string }
export interface GrantRequestPage { readonly status: string; readonly items: readonly GrantRequest[] }

export type ReviewStatus = 'OPEN' | 'SUBMITTED' | 'CONFIRMED';
export interface ReviewItem {
  readonly id: number; readonly grantId: number; readonly person: Who; readonly role: string; readonly roleName: string; readonly scope: Scope; readonly decision?: 'KEEP' | 'REMOVE';
  readonly decidedBy?: Who; readonly note?: string; readonly own?: boolean; readonly ended?: boolean; readonly actions: readonly string[];
}
export interface Review {
  readonly id: number; readonly period: string; readonly dueDate: string; readonly status: ReviewStatus; readonly preparedBy: Who; readonly confirmedBy?: Who; readonly confirmedAt?: string | null;
  readonly confirmNote?: string; readonly returnNote?: string; readonly heldBack?: 'OWN_REVIEW'; readonly version: number; readonly items: readonly ReviewItem[];
  readonly counts: { readonly total: number; readonly kept: number; readonly removed: number; readonly open: number; readonly ended: number }; readonly access: AccessMap; readonly actions: readonly string[];
}
export interface ReviewState { readonly period: string; readonly dueDate: string; readonly review?: Review; readonly last?: { readonly period: string; readonly confirmedBy: Who; readonly preparedBy: Who; readonly note?: string }; readonly actions: readonly string[] }

export interface ListOwner { readonly role: string; readonly name: string }
export interface ListSummary { readonly code: string; readonly name: string; readonly owner: ListOwner; readonly usualScope: string; readonly fixed: boolean; readonly counts: { readonly active: number; readonly retired: number }; readonly canEdit: boolean }
export interface ListValue { readonly id: number; readonly code: string; readonly label: string; readonly order: number; readonly active: boolean; readonly protected?: boolean; readonly scope: Scope; readonly usedBy?: number; readonly version: number; readonly actions: readonly string[] }
export interface ListDetail { readonly code: string; readonly name: string; readonly owner: ListOwner; readonly usualScope: string; readonly fixed: boolean; readonly values: readonly ListValue[]; readonly access: AccessMap; readonly actions: readonly string[] }
export interface NewListValue { label: string; scope?: ScopeInput }
export interface ListValueChange { label?: string; order?: number }

export interface LineSummary { readonly code: string; readonly name: string; readonly businessUnit: Scope; readonly status: 'REGISTERED' | 'DETAILS_DONE'; readonly regions: readonly Scope[]; readonly opportunityTypes: readonly string[]; readonly missing: readonly string[]; readonly canEdit?: boolean; readonly mine?: boolean }
export interface Line extends LineSummary { readonly summary?: string; readonly currentRelease?: string; readonly knowledgeSource?: 'MSOCK' | 'TEMPLATE'; readonly registeredBy: Who; readonly ownerGroup?: { readonly name: string; readonly members: number }; readonly version: number; readonly access: AccessMap; readonly actions: readonly string[] }
export interface LinePage { readonly items: readonly LineSummary[]; readonly actions: readonly string[] }
export interface NewLine { name: string; businessUnit: string; regions: string[]; opportunityTypes: string[] }
export interface LineChange { name?: string; regions?: string[]; opportunityTypes?: string[]; summary?: string | null; currentRelease?: string | null; knowledgeSource?: string | null }
export interface GroupMember { readonly grantId: number; readonly person: Who; readonly scope: Scope; readonly version: number; readonly actions: readonly string[] }
export interface GroupSlot { readonly role: string; readonly roleName: string; readonly does: string | null; readonly members: readonly GroupMember[]; readonly waiting: readonly { readonly id: number; readonly person: Who; readonly requestedBy: Who }[] }
export interface OwnerGroup {
  readonly productLine: { readonly code: string; readonly name: string }; readonly name: string; readonly version: number; readonly slots: readonly GroupSlot[]; readonly regions: readonly Scope[];
  readonly candidates?: readonly { readonly login: string; readonly name: string; readonly jobTitle: string | null }[]; readonly access: AccessMap; readonly actions: readonly string[];
}

/** GET /lists/{code}: what the other screens read. A value scoped to a line carries `scope`. */
export interface ConfigList { readonly listCode: string; readonly name: string; readonly fixed: boolean; readonly values: readonly { readonly code: string; readonly label: string; readonly scope?: { readonly type: string; readonly value: string }; readonly retired?: boolean }[] }
