/**
 * The meetings contract (`contracts/meetings.yaml`), as the Studio service serves it (app/api MeetingController).
 * Hidden fields are left out, never sent as null; so is any empty value. `access` says, per field, edit or read for
 * this person on this record; a field it does not list is hidden.
 */
export interface MeetingPerson {
  readonly userId: number;
  readonly login: string;
  readonly name: string;
}

export type FieldAccessMap = Readonly<Record<string, 'edit' | 'read'>>;

export interface MeetingDecision {
  readonly id: number;
  readonly text: string;
  readonly decidedBy?: MeetingPerson;
  readonly reason?: string;
  readonly sourceMeeting: { readonly id: number; readonly title: string; readonly meetingAt: string };
  readonly sourceLine?: number;
  readonly recordedAt?: string;
}

export interface MeetingActionBrief {
  readonly id: number;
  readonly text: string;
  readonly owner: MeetingPerson;
  readonly dueDate?: string;
  readonly status: string;
  readonly sourceLine?: number;
}

export interface Meeting {
  readonly id: number;
  readonly title: string;
  readonly status: 'recorded' | 'drafted' | 'confirmed';
  readonly version: number;
  readonly confirmedVersion: number;
  readonly recordedBy: MeetingPerson;
  readonly bidRef?: string;
  readonly meetingType?: string;
  readonly meetingAt?: string;
  readonly visibility?: string;
  readonly attendees?: readonly MeetingPerson[];
  readonly summary?: string;
  readonly decisions?: readonly MeetingDecision[];
  readonly actions?: readonly MeetingActionBrief[];
  readonly pricePoints?: string;
  readonly access: FieldAccessMap;
}

export interface MeetingCreate {
  readonly title: string;
  readonly meetingType: string;
  readonly meetingAt: string;
  readonly attendees?: readonly string[];
  readonly visibility?: string;
  readonly summary?: string;
  readonly pricePoints?: string;
}

export interface DraftDecision {
  readonly id: string;
  readonly text: string;
  readonly decidedById?: number;
  readonly decidedByRaw?: string;
  readonly decidedBy?: MeetingPerson;
  readonly reason?: string;
  readonly sourceLine?: number;
}

export interface DraftAction {
  readonly id: string;
  readonly text: string;
  readonly ownerId?: number;
  readonly ownerRaw?: string;
  readonly owner?: MeetingPerson;
  readonly dueDate?: string;
  readonly dueRaw?: string;
  readonly sourceLine?: number;
}

export interface Unmatched {
  readonly item: string;
  readonly field: 'owner' | 'dueDate';
  readonly value?: string;
  readonly sourceLine?: number;
}

export interface MinutesDraft {
  readonly minutesId: number;
  readonly meetingId: number;
  readonly version: number;
  readonly status: string;
  readonly source: 'TYPED' | 'UPLOADED_DOCUMENT' | 'MEETING_TRANSCRIPT';
  readonly reader: string;
  readonly createdAt: string;
  readonly document?: { readonly fileName: string; readonly mimeType?: string; readonly size?: number; readonly sha256?: string };
  readonly summary?: string;
  readonly decisions?: readonly DraftDecision[];
  readonly actions?: readonly DraftAction[];
  readonly unmatched?: readonly Unmatched[];
  readonly canConfirm: boolean;
  readonly confirmBlockers: readonly string[];
  readonly access: FieldAccessMap;
}

/** What editDraft takes: each list replaces the old one. A row that keeps its id keeps its source line. */
export interface MinutesDraftEdit {
  readonly summary?: string | null;
  readonly decisions?: readonly { id?: string; text: string; decidedById?: number | null; reason?: string | null }[];
  readonly actions?: readonly { id?: string; text: string; ownerId?: number | null; dueDate?: string | null }[];
}

export interface MeetingAction {
  readonly id: number;
  readonly bidRef: string;
  readonly version: number;
  readonly text?: string;
  readonly owner?: MeetingPerson;
  readonly dueDate?: string;
  readonly status?: string;
  readonly closingNote?: string;
  readonly closed: boolean;
  readonly closedBy?: MeetingPerson;
  readonly closedAt?: string;
  readonly overdue: boolean;
  readonly sourceMeeting?: { readonly id: number; readonly title: string };
  readonly sourceLine?: number;
  readonly access: FieldAccessMap;
}

export interface MeetingActionUpdate {
  readonly text?: string;
  /** A login on the deal team. */
  readonly owner?: string;
  readonly dueDate?: string;
  readonly status?: string;
  readonly closingNote?: string | null;
}

export interface MeetingList<T> {
  readonly items: readonly T[];
  readonly total: number;
}
