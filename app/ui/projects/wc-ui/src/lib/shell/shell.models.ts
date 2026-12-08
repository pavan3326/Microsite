import { WcIconRef } from '../core/types';

/** One rail entry (03 B1.3). Built by the application from a typed config, already entitlement-filtered. */
export interface WcNavItem {
  readonly id: string;
  readonly label: string;
  readonly icon?: WcIconRef;
  /** Router link; for an L1 with sections, its default section. */
  readonly route: string;
  readonly children?: readonly WcNavItem[];
  /** Count badge (number of open items). Null = no badge. */
  readonly badge?: number | null;
  /** `G then <key>` shortcut letter for L1 (04 §12.1). */
  readonly shortcutKey?: string;
  /** Route prefixes that make this item current, beyond `route` itself. */
  readonly matchPrefixes?: readonly string[];
}

export type WcRailMode = 'expanded' | 'collapsed';

export type WcShellPanel = 'notifications' | 'assistant' | 'help';

export type WcQuickCreateKind = 'enquiry' | 'lead' | 'task' | 'note' | 'meeting';

export interface WcQuickCreateItem {
  readonly kind: WcQuickCreateKind;
  readonly label: string;
  readonly icon: WcIconRef;
  readonly shortcut?: string;
}

export interface WcShellUser {
  readonly name: string;
  readonly initials: string;
  readonly role: string;
  /** "29 Sep 2026" */
  readonly businessDate: string;
}

export interface WcCrumb {
  readonly label: string;
  /** Null for the current page (last crumb, not a link; 04 NV-01). */
  readonly route: string | null;
}

// ------------------------------------------------------------------ command palette (03 B8.8)

/** Result groups. The partner portal's are named; an application may add its own (PMS: accounts, strategies, securities, references). */
export type WcPaletteGroupKey = 'recent' | 'clients' | 'cases' | 'leads' | 'commands' | (string & {});

export interface WcPaletteItem {
  readonly id: string;
  readonly group: WcPaletteGroupKey;
  readonly title: string;
  readonly subtitle?: string;
  readonly icon: WcIconRef;
  /** Route to open, or null for a command handled by `run`. */
  readonly route: string | null;
  readonly tags?: readonly string[];
  readonly shortcut?: readonly string[];
  readonly run?: () => void;
}

export interface WcPaletteGroup {
  readonly key: WcPaletteGroupKey;
  readonly label: string;
  readonly items: readonly WcPaletteItem[];
  readonly total: number;
  /** "See all {n} clients" target. */
  readonly seeAll?: { readonly label: string; readonly route: string } | null;
}

// ------------------------------------------------------------------ notification centre (03 B8.7)

/** Partner portal: Critical · High · Medium · Low. PMS (today.md 3.1): Critical · Warning · Info. */
export type WcNotificationSeverity = 'Critical' | 'High' | 'Medium' | 'Low' | 'Warning' | 'Info';

export interface WcNotificationView {
  readonly id: string;
  readonly title: string;
  readonly severity: WcNotificationSeverity;
  readonly subjectLabel: string;
  readonly grounding: string;
  /** ISO date-time. */
  readonly raisedAt: string;
  /** "2 hours ago" */
  readonly relativeTime: string;
  /** "29 Sep 2026, 7:00am" — the absolute value in the tooltip (03 A.14). */
  readonly absoluteTime: string;
  /** Alert stage (First / Escalated / Final); empty when the feed has no stages (PMS notifications). */
  readonly stage: string;
  readonly read: boolean;
  readonly resolution: string | null;
  readonly route: string;
  readonly isToday: boolean;
}

/**
 * A reversible action just reported by a toast, logged in the notification centre with its action (04 FB-05) while
 * the action is still allowed — e.g. the Undo of a queue snooze for 15 minutes (Decision TA-14, 5 Oct 2026).
 */
export interface WcNotificationAction {
  readonly id: string;
  readonly text: string;
  /** "Undo" */
  readonly actionLabel: string;
}

// ------------------------------------------------------------------ shortcuts (03 B8.10)

export interface WcShortcutRow {
  readonly group: string;
  readonly display: readonly string[];
  readonly description: string;
}
