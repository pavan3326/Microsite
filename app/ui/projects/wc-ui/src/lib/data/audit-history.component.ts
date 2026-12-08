import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { WcButtonGroup } from '../actions/button-group.component';
import { WcLabelPipe } from '../core/text';
import { WcSkeleton } from '../feedback/skeleton.component';
import { WcState } from '../feedback/state.component';
import { formatDateTime } from '../format/format';

/** One field change on an audit entry: "field: old value → new value". */
export interface WcAuditChange {
  field: string;
  from: string | null;
  to: string | null;
}

/** One audited event on a regulated record (04 RG-07). Text is already resolved by the host. */
export interface WcAuditEntry {
  id: string;
  /** ISO date-time of the audit record. */
  at: string;
  /** Who: a person's name, or the system's name for a system event. */
  who: string;
  role?: string;
  /** "on behalf of …" where one person acted for another. */
  onBehalfOf?: string;
  /** What happened, e.g. "Report issued". */
  what: string;
  changes?: WcAuditChange[];
  /** Why: the reason, where one was captured. */
  why?: string;
  /** People or system — the filter. */
  kind: 'person' | 'system';
  /** Source wording: Adviser · Client portal · System · "Assistant draft, accepted by Meera Iyer". */
  source?: string;
}

type Filter = 'all' | 'person' | 'system';

/**
 * B9.x Audit history (04 RG-07, WS-13): the read-only History of a regulated record — newest first:
 * who (name, role, on behalf of) · when (audit timestamp) · what (field: old → new) · why · source —
 * filterable to people or system events. Nothing in it can be edited. Hosts place it in a side panel.
 */
@Component({
  selector: 'wc-audit-history',
  imports: [WcButtonGroup, WcSkeleton, WcState, TranslocoPipe, WcLabelPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wc-audit-history' },
  templateUrl: './audit-history.component.html',
  styleUrl: './audit-history.component.scss',
})
export class WcAuditHistory {
  readonly entries = input<WcAuditEntry[]>([]);
  readonly state = input<'loading' | 'ready' | 'error'>('ready');
  /** Accessible name of the list (text or key). */
  readonly label = input<string>('');

  protected readonly filter = signal<Filter>('all');
  protected readonly filterOptions = [
    { value: 'all', label: 'wc.auditHistory.filter.all' },
    { value: 'person', label: 'wc.auditHistory.filter.people' },
    { value: 'system', label: 'wc.auditHistory.filter.system' },
  ];
  protected readonly shown = computed(() => {
    const f = this.filter();
    return [...this.entries()].filter((e) => f === 'all' || e.kind === f).sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  });
  protected readonly when = (at: string) => formatDateTime(at);

  protected setFilter(v: unknown): void {
    this.filter.set(v === 'person' || v === 'system' ? v : 'all');
  }
}
