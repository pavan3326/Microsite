import type { LucideIcon, LucideIconData } from '@lucide/angular';

/** An icon reference: a Lucide icon component class (e.g. `LucideCircleCheck`) or icon data. */
export type WcIconRef = LucideIcon | LucideIconData;

/** Status intents (04 section 4.1). `locked` is the lifecycle lock (03 B5.2). */
export type WcTone = 'success' | 'warning' | 'pending' | 'error' | 'info' | 'neutral' | 'locked';

/** Banner and toast tones (a subset of WcTone). */
export type WcFeedbackTone = 'info' | 'success' | 'warning' | 'error';

/** Alert severity (03 B9.10). */
export type WcSeverity = 'critical' | 'high' | 'medium' | 'low';

/** Alert class (03 B9.10). */
export type WcNudgeClass = 'compliance' | 'commercial';

/** An option for selects, radios, multi-selects and comboboxes. */
export interface WcOption<T = string> {
  value: T;
  label: string;
  hint?: string;
  group?: string;
  disabled?: boolean;
}

/** A menu command (03 B3.5). */
export interface WcMenuItem {
  id: string;
  label: string;
  icon?: WcIconRef;
  disabledReason?: string;
  destructive?: boolean;
  shortcut?: string;
}

/** A person acting on a record (maker, checker, owner, author). */
export interface WcActor {
  role: string;
  name?: string;
}

/** Save state of a form (03 B9.15). */
export type WcSaveState = 'saved' | 'saving' | 'unsaved' | 'failed' | 'offline' | 'conflict';

/** Loading state shared by data regions. */
export type WcLoadState = 'loading' | 'ready' | 'error';
