import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { MatMenu, MatMenuItem, MatMenuTrigger } from '@angular/material/menu';
import { LucideChevronDown, LucideChevronRight, LucideCircleAlert } from '@lucide/angular';
import { WcButton } from '../actions/button.component';
import { WcIconButton } from '../actions/icon-button.component';
import { WcIcon } from '../core/icon.component';
import { WcNudgeClass, WcSeverity } from '../core/types';
import { WcSeverityMarker } from '../data/severity.component';
import { WcStatusChip } from '../data/status-chip.component';
import { formatDate, relativeDays } from '../format/format';
import { WcAlertGrounding, WcGrounding } from './grounding.component';
import { RouterLink } from '@angular/router';

/**
 * The record a queue item is about. Kept from WealthConnect's household link (removed 6 Oct 2026) so the row
 * still names and links its subject; see docs/dev/INDIA_CONFIG_BACKLOG.md ("household" naming).
 */
export interface WcHouseholdRef {
  id: string;
  name: string;
  canOpen: boolean;
  route?: string;
}

export type WcDraftKind = 'Review agenda' | 'Client request' | 'Meeting note skeleton' | 'Task description';

/** Text key for each draft kind code (wc.json). */
const DRAFT_KEYS: Record<WcDraftKind, string> = {
  'Review agenda': 'wc.queueRow.draftKind.reviewAgenda',
  'Client request': 'wc.queueRow.draftKind.clientRequest',
  'Meeting note skeleton': 'wc.queueRow.draftKind.meetingNote',
  'Task description': 'wc.queueRow.draftKind.taskDescription',
};

export interface WcQueueItem {
  id: string;
  severity: WcSeverity;
  nudgeClass: WcNudgeClass;
  household: WcHouseholdRef;
  title: string;
  stage: 'First' | 'Escalated' | 'Final';
  due: Date | string;
  /** Verb of the action target: "Open review", "Open AML file". */
  actionLabel: string;
  status?: 'raised' | 'actioned' | 'snoozed';
  snoozedUntil?: Date | string;
  /** Consecutive snoozes so far (two in a row is the limit). */
  snoozeCount?: number;
  grounding?: WcAlertGrounding;
}

/**
 * B9.11 Queue row: one action-queue item with severity and class, household, alert, stage, due
 * ("Overdue by 3 days" in Error 600), the action target's verb, "Draft…", "Snooze" (Commercial only -
 * Compliance alerts can never be snoozed) and an expand toggle showing the grounding inline.
 * Stacks into a card on phones.
 */
@Component({
  selector: 'wc-queue-row',
  imports: [WcSeverityMarker, RouterLink, WcStatusChip, WcButton, WcIconButton, WcIcon, WcGrounding, MatMenu, MatMenuItem, MatMenuTrigger, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wc-queue-row', '[class.is-actioned]': 'item().status === "actioned"', role: 'listitem' },
  templateUrl: './queue-row.component.html',
  styleUrl: './queue-row.component.scss',
})
export class WcQueueRow {
  readonly item = input.required<WcQueueItem>();
  readonly today = input<Date>(new Date());
  readonly act = output<WcQueueItem>();
  readonly snooze = output<7 | 14 | 30>();
  readonly draft = output<WcDraftKind>();
  readonly expandedChange = output<boolean>();

  protected readonly expanded = signal(false);
  protected readonly icons = { expand: LucideChevronRight, collapse: LucideChevronDown, overdue: LucideCircleAlert };
  protected readonly draftKinds: WcDraftKind[] = ['Review agenda', 'Client request', 'Meeting note skeleton', 'Task description'];
  protected readonly snoozeDays = [7, 14, 30] as const;
  private readonly i18n = inject(TranslocoService);
  protected readonly due = computed(() => relativeDays(this.item().due, this.today(), (k, p) => this.i18n.translate(k, p)));
  protected readonly stageKey = computed(() => `wc.alertStage.${this.item().stage.toLowerCase()}`);
  protected readonly dueDate = computed(() => formatDate(this.item().due));
  protected readonly snoozedText = computed(() => formatDate(this.item().snoozedUntil));
  protected readonly canSnooze = computed(() => this.item().nudgeClass === 'commercial');
  protected readonly snoozeLimit = computed(() => (this.item().snoozeCount ?? 0) >= 2);
  protected readonly stageTone = computed(() => (this.item().stage === 'First' ? 'neutral' : 'warning'));

  protected draftKey(k: WcDraftKind): string {
    return DRAFT_KEYS[k];
  }

  protected toggle(): void {
    this.expanded.set(!this.expanded());
    this.expandedChange.emit(this.expanded());
  }
}
