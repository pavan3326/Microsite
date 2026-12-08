/**
 * The meetings stand-in's stored rows: what the service keeps in DS_MTG_MEETING, DS_MTG_ATTENDEE, DS_MTG_MINUTES,
 * DS_MTG_DECISION and DS_MTG_ACTION, not what it sends. People are logins; codes are upper case as stored. The mock
 * (meeting.mock.ts) turns them into responses the way MeetingService does. Not part of the contract: screens use
 * meeting.models.ts.
 */
export interface MeetingPersonRecord {
  readonly userId: number;
  readonly login: string;
  readonly name: string;
  readonly jobTitle: string;
  readonly roles: readonly string[];
}

export interface MeetingRecord {
  readonly id: number;
  /** The confirmed minutes row (seeded meetings are confirmed). */
  readonly minutesId: number | null;
  readonly type: string;
  readonly title: string;
  readonly at: string;
  readonly visibility: string;
  readonly recordedBy: string;
  readonly attendees: readonly string[];
  readonly summary: string | null;
  readonly pricePoints: string | null;
  readonly status?: 'RECORDED' | 'DRAFTED' | 'CONFIRMED';
  readonly version?: number;
  readonly confirmedVersion?: number;
}

export interface DecisionRecord {
  readonly id: number;
  readonly meetingId: number;
  readonly text: string;
  readonly decidedBy: string | null;
  readonly reason: string | null;
  readonly sourceLine: number | null;
  readonly recordedAt: string;
}

export interface ActionRecord {
  readonly id: number;
  readonly meetingId: number;
  readonly text: string;
  readonly owner: string;
  readonly dueDate: string;
  readonly status: string;
  readonly closingNote: string | null;
  readonly closedBy: string | null;
  readonly closedAt: string | null;
  readonly sourceLine: number | null;
  readonly version?: number;
}

export interface MeetingSeed {
  readonly people: readonly MeetingPersonRecord[];
  readonly lists: Readonly<Record<string, readonly { readonly code: string; readonly label: string }[]>>;
  /** Each list's name and whether a business unit may change it (DS_CFG_LIST). */
  readonly listInfo: Readonly<Record<string, { readonly name: string; readonly fixed: boolean }>>;
  /** The demo bid's team and the role each plays on it (DS_BID_TEAM, V100). */
  readonly team: readonly { readonly login: string; readonly bidRole: string }[];
  /** Role code -> its meeting permissions (MEETING_READ, MEETING_RECORD, ACTION_WORK). */
  readonly permissions: Readonly<Record<string, readonly string[]>>;
  readonly meetings: readonly MeetingRecord[];
  readonly decisions: readonly DecisionRecord[];
  readonly actions: readonly ActionRecord[];
}
