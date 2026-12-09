import { ChangeDetectionStrategy, Component, TemplateRef, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { LucideCircleCheck, LucidePencil, LucideRotateCcw } from '@lucide/angular';
import { MeetingApi } from '@wc/api/lib/domains/meeting/meeting.api';
import type { MeetingAction } from '@wc/api/lib/domains/meeting/meeting.models';
import { WcStatusChip } from '@wc/ui/lib/data/status-chip.component';
import { WcBanner, WcToastService } from '@wc/ui/lib/feedback';
import { WcDatePipe } from '@wc/ui/lib/format/pipes';
import { WcSegmented } from '@wc/ui/lib/forms';
import { WcTabs } from '@wc/ui/lib/navigation/tabs.component';
import { WcDialog, WcSidePanel } from '@wc/ui/lib/overlays';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { WcDataTable, WcRowAction } from '@wc/ui/lib/table/data-table.component';
import type { WcColumn, WcTableState } from '@wc/ui/lib/table/table.models';
import type { WcMenuItem } from '@wc/ui/lib/core/types';
import { firstValueFrom } from 'rxjs';
import { screenById } from '../../core/consoles';
import { CloseActionDialog, CloseActionDialogData } from './close-action.dialog';
import { MTG, dealOf, edits, meetingPageContext, problemText } from './meeting-context';
import { actionTone } from './meeting-tones';
import { UpdateActionPanel, UpdateActionPanelData } from './update-action.panel';

type Tab = 'mine' | 'deal';

/**
 * Open before closed; among open ones, overdue first, then by due date (no date last), then by id. Closed ones keep
 * the service's order underneath. Exported for the unit tests.
 */
export function orderActions(rows: readonly MeetingAction[], todayIso: string): MeetingAction[] {
  const overdue = (a: MeetingAction) => !a.closed && !!a.dueDate && a.dueDate < todayIso;
  const rank = (a: MeetingAction) => (a.closed ? 2 : overdue(a) ? 0 : 1);
  return [...rows].sort((a, b) => rank(a) - rank(b) || (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999') || a.id - b.id);
}

/**
 * DS-MTG-03 My actions and the deal's actions (slice 1a). Two peer tabs: the actions I own on every deal, and every
 * action on this deal from meetings I may see. Open first, overdue first, then by due date.
 *
 * Update opens a side panel; Close asks for the note the service requires (Done or Dropped); Reopen sets the action
 * back to open. Each is offered only where the action's `access` map allows the change, so a reader sees the list and
 * nothing to press. Overdue is worked out on the session's business date, the date the service judges it against.
 * The Deal column on My actions shows the deal's name (`dealName`), not its code.
 */
@Component({
  selector: 'ds-actions',
  imports: [WcPageHeader, WcTabs, WcDataTable, WcStatusChip, WcBanner, WcSegmented, RouterLink, TranslocoPipe, WcDatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './actions.page.html',
  styleUrl: './actions.page.scss',
})
export class ActionsPage {
  private readonly api = inject(MeetingApi);
  private readonly router = inject(Router);
  private readonly panel = inject(WcSidePanel);
  private readonly dialog = inject(WcDialog);
  private readonly toast = inject(WcToastService);
  private readonly i18n = inject(TranslocoService);
  protected readonly ctx = meetingPageContext();
  protected readonly screen = screenById(MTG.actions);
  protected readonly deal = computed(() => dealOf(this.ctx.deal()));
  protected readonly listLabel = (list: 'ACTION_STATUS', code: string | undefined | null) => this.ctx.refs.label(list, code);
  protected readonly MTG = MTG;

  /**
   * Read only here (the BU head): they own no actions, so My actions would always be empty. They open on this deal's
   * actions, filtered to the overdue ones, which is what they come to see (slice 1 review, 9 Dec 2026).
   */
  protected readonly reader = computed(() => this.ctx.modeOn(MTG.actions) === 'read');
  protected readonly tab = computed<Tab>(() => {
    const t = this.ctx.params().get('tab');
    return t === 'deal' || (this.reader() && t !== 'mine') ? 'deal' : 'mine';
  });
  /** Overdue only: on by default for a reader, off for everyone else; `?due=all` or `?due=overdue` on the address. */
  protected readonly overdueOnly = computed(() => {
    const d = this.ctx.params().get('due');
    return d === 'overdue' || (d !== 'all' && this.reader());
  });
  protected readonly dueOptions = computed(() => [
    { value: 'overdue' as const, label: this.i18n.translate('meetings.actions.dueOverdue') },
    { value: 'all' as const, label: this.i18n.translate('meetings.actions.dueAll') },
  ]);
  protected readonly mine = signal<readonly MeetingAction[]>([]);
  protected readonly dealRows = signal<readonly MeetingAction[]>([]);
  protected readonly state = signal<WcTableState>('loading');
  protected readonly error = signal('');

  private readonly textCell = viewChild.required<TemplateRef<{ $implicit: MeetingAction }>>('textCell');
  private readonly dueCell = viewChild.required<TemplateRef<{ $implicit: MeetingAction }>>('dueCell');
  private readonly statusCell = viewChild.required<TemplateRef<{ $implicit: MeetingAction }>>('statusCell');

  protected readonly rows = computed(() => {
    const all = orderActions(this.tab() === 'mine' ? this.mine() : this.dealRows(), this.ctx.today());
    return this.overdueOnly() ? all.filter((a) => this.overdue(a)) : all;
  });
  protected readonly tabs = computed(() => [
    ...(this.reader() && !this.mine().length ? [] : [{ id: 'mine', label: this.i18n.translate('meetings.actions.tabMine'), count: this.mine().length }]),
    { id: 'deal', label: this.i18n.translate('meetings.actions.tabDeal'), count: this.dealRows().length },
  ]);

  protected readonly columns = computed<WcColumn<MeetingAction>[]>(() => {
    // The policy names these fields in one row ("Action, owner and due date"), so the headers have their own words.
    const l = (f: string) => this.i18n.translate(`meetings.actions.col.${f}`);
    const cols: WcColumn<MeetingAction>[] = [
      { id: 'text', header: l('text'), type: 'custom', value: (a) => a.text ?? '', cell: this.textCell(), priority: 'title', width: '44%' },
      // On My actions every row is mine, so the owner column would repeat my name: it shows the deal instead, by the
      // name people know it by (the code only when the service sends no name).
      this.tab() === 'mine'
        ? { id: 'deal', header: l('deal'), type: 'text', value: (a) => a.dealName || a.bidRef, priority: 'key', hidePriority: 2 }
        : { id: 'owner', header: l('owner'), type: 'text', value: (a) => a.owner?.name ?? '', priority: 'key', hidePriority: 2 },
      { id: 'dueDate', header: l('dueDate'), type: 'custom', value: (a) => a.dueDate ?? '', cell: this.dueCell(), priority: 'key', minWidth: 130 },
      { id: 'status', header: l('status'), type: 'custom', value: (a) => a.status ?? '', cell: this.statusCell(), priority: 'status', minWidth: 150 },
    ];
    return cols;
  });

  constructor() {
    effect(() => {
      const deal = this.ctx.deal();
      untracked(() => void this.load(deal));
    });
  }

  protected async load(deal: string): Promise<void> {
    this.state.set('loading');
    try {
      const [mine, all] = await Promise.all([firstValueFrom(this.api.myActions()), firstValueFrom(this.api.dealActions(deal))]);
      this.mine.set(mine.items);
      this.dealRows.set(all.items);
      this.state.set('ready');
    } catch (e) {
      this.error.set(problemText(e, ''));
      this.state.set('error');
    }
  }

  protected readonly trackBy = (a: MeetingAction) => String(a.id);

  protected tableState(): WcTableState {
    const s = this.state();
    return s === 'ready' && !this.rows().length ? 'empty' : s;
  }

  protected setDue(v: string | null): void {
    void this.router.navigate([], { queryParams: { due: v === 'overdue' ? 'overdue' : 'all' }, queryParamsHandling: 'merge', replaceUrl: true });
  }

  protected selectTab(id: string): void {
    void this.router.navigate([], { queryParams: { tab: id === 'deal' ? 'deal' : null }, queryParamsHandling: 'merge', replaceUrl: true });
  }

  protected overdue(a: MeetingAction): boolean {
    return !a.closed && !!a.dueDate && a.dueDate < this.ctx.today();
  }

  protected tone(a: MeetingAction) {
    return actionTone(a.status);
  }

  protected meetingLink(a: MeetingAction) {
    return { route: this.ctx.routeOf(MTG.list), query: { deal: a.bidRef, meeting: String(a.sourceMeeting?.id ?? '') } };
  }

  /** What the person may do to an action, from the action's own access map. */
  protected readonly rowActions = (a: MeetingAction): WcMenuItem[] => {
    const t = (k: string) => this.i18n.translate(k);
    const items: WcMenuItem[] = [];
    if (!a.closed && (edits(a.access, 'text') || edits(a.access, 'owner') || edits(a.access, 'dueDate') || edits(a.access, 'status'))) {
      items.push({ id: 'update', label: t('meetings.actions.update'), icon: LucidePencil });
    }
    if (!a.closed && edits(a.access, 'closingNote')) items.push({ id: 'close', label: t('meetings.actions.close'), icon: LucideCircleCheck });
    if (a.closed && edits(a.access, 'status')) items.push({ id: 'reopen', label: t('meetings.actions.reopen'), icon: LucideRotateCcw });
    return items;
  };

  protected onRowAction(e: WcRowAction<MeetingAction>): void {
    if (e.id === 'update') void this.update(e.row);
    else if (e.id === 'close') void this.close(e.row);
    else if (e.id === 'reopen') void this.reopen(e.row);
  }

  private replace(next: MeetingAction): void {
    const swap = (rows: readonly MeetingAction[]) => rows.map((r) => (r.id === next.id ? next : r));
    this.mine.update(swap);
    this.dealRows.update(swap);
  }

  private async update(a: MeetingAction): Promise<void> {
    const team = await this.ctx.refs.loadTeam(a.bidRef);
    const ref = this.panel.open<UpdateActionPanel, UpdateActionPanelData, MeetingAction>(UpdateActionPanel, {
      data: { action: a, team },
      modal: true,
      surfaceName: 'meetings.actions.update',
    });
    ref.afterClosed().subscribe((next) => {
      if (!next) return;
      this.replace(next);
      if (next.owner?.login !== a.owner?.login) void this.load(this.ctx.deal());
    });
  }

  private async close(a: MeetingAction): Promise<void> {
    const ref = this.dialog.open<CloseActionDialog, CloseActionDialogData, MeetingAction>(CloseActionDialog, { data: { action: a }, size: 'medium' });
    const next = await firstValueFrom(ref.afterClosed());
    if (!next) return;
    this.replace(next);
    this.toast.show({ tone: 'success', message: this.i18n.translate(next.status === 'DROPPED' ? 'meetings.actions.dropped' : 'meetings.actions.closed') });
  }

  private async reopen(a: MeetingAction): Promise<void> {
    try {
      const next = await firstValueFrom(this.api.updateAction(a.id, a.version, { status: 'OPEN' }));
      this.replace(next);
      this.toast.show({ tone: 'success', message: this.i18n.translate('meetings.actions.reopened') });
    } catch (e) {
      this.toast.show({ tone: 'error', message: problemText(e, this.i18n.translate('meetings.actions.failed')) });
    }
  }
}
