export type OfflineScopeType = 'OPPORTUNITY' | 'BID' | 'MEETING' | 'COMMERCIAL' | 'HANDOVER' | 'ROOM';

export interface OfflineArtifactCategory {
  readonly code: string;
  readonly label: string;
}

export interface OfflineArtifact {
  readonly id: number;
  readonly ref: string;
  readonly scopeType: OfflineScopeType;
  readonly scopeRef: string;
  readonly category: string;
  readonly title: string;
  readonly fileName: string;
  readonly contentType: string;
  readonly sizeBytes: number;
  readonly sha256Hash: string;
  readonly offlineNotes?: string | null;
  readonly uploadedBy: string;
  readonly uploadedByName: string;
  readonly uploadedAt: string;
}
