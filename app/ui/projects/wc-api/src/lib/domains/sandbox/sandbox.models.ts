export interface SandboxRequestInput {
  readonly roomId: string;
  readonly roomName: string;
  readonly selectedFeatures: readonly string[];
  readonly region: string;
  readonly requestedDays: number;
  readonly entities: readonly string[];
  readonly day0Target?: string;
  readonly notes?: string;
}
export type SandboxStatus = 'requested' | 'queued' | 'in-progress' | 'awaiting-readiness' | 'ready' | 'failed' | 'expired' | 'reclaimed';
export interface Day0Check {
  readonly key: string;
  readonly label: string;
  readonly passed: boolean;
  readonly checkedAt: string;
  readonly checkedBy: string;
  readonly note?: string;
}
export interface SandboxRequest {
  readonly id: string;
  readonly version: number;
  readonly roomId: string;
  readonly roomName: string;
  readonly selectedFeatures: readonly string[];
  readonly region: string;
  readonly requestedDays: number;
  readonly entities: readonly string[];
  readonly sharedMultiEntity: boolean;
  readonly day0Target?: string;
  readonly notes?: string;
  readonly status: SandboxStatus;
  readonly requestedBy: string;
  readonly requestedAt: string;
  readonly expiresAt: string;
  readonly lifecycleNote?: string;
  readonly readiness: readonly Day0Check[];
  readonly internalOnly: true;
  readonly access: { readonly operate: boolean; readonly extend: boolean; readonly viewCost: boolean };
}
export type SandboxLifecycleAction = 'claim' | 'mark-failed' | 'retry' | 'extend' | 'expire' | 'reclaim' | 'day0-check';
export interface SandboxLifecycleInput {
  readonly note?: string;
  readonly days?: number;
  readonly readinessKey?: string;
  readonly passed?: boolean;
}
export interface SandboxRequestList {
  readonly items: readonly SandboxRequest[];
  readonly day0Checklist: readonly { readonly key: string; readonly label: string }[];
  readonly monthlyCostPerDay: number;
}
