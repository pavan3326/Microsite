import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { LucideCalendarPlus, LucideFileUp, LucideListChecks, LucideScale } from '@lucide/angular';
import { MeetingApi } from '@wc/api/lib/domains/meeting/meeting.api';
import type { Meeting } from '@wc/api/lib/domains/meeting/meeting.models';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcStatusChip } from '@wc/ui/lib/data/status-chip.component';
import { WcBanner, WcSkeleton, WcState } from '@wc/ui/lib/feedback';
import { WcDatePipe, WcDateTimePipe } from '@wc/ui/lib/format/pipes';
import { WcSidePanel } from '@wc/ui/lib/overlays';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { firstValueFrom } from 'rxjs';
import { screenById } from '../../core/consoles';
import { MTG, dealOf, edits, fieldLabel, meetingPageContext, problemText, shows } from './meeting-context';
import type { MeetingListId } from './meeting-refs';
import { actionTone, meetingStatusTone, visibilityTone } from './meeting-tones';
import { RecordMeetingPanel, RecordMeetingPanelData } from './record-meeting.panel';
import { OfflineUploadPanel } from '../../shared/offline-upload-panel.component';

/**
 * DS-MTG-01 Meeting notes on the deal (slice 1a). One page, master and detail: the deal's meetings on the left, newest
 * first, the chosen one on the right (`?meeting=` keeps the choice on the address). On a phone the detail follows the
 * list. Recording a meeting opens a side panel; adding minutes goes to DS-MTG-02 for that meeting.
 *
 * What a person sees is the server's answer: meetings they may not see are simply not in the list, and each field
 * shows only where the meeting's `access` map names it.
 */
@Component({
  selector: 'ds-meetings',
  imports: [WcPageHeader, WcButton, WcStatusChip, WcState, WcBanner, WcSkeleton, RouterLink, TranslocoPipe, WcDatePipe, WcDateTimePipe, OfflineUploadPanel],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './meetings.page.html',
  styleUrl: './meetings.page.scss',
})
export class MeetingsPage {
  private readonly api = inject(MeetingApi);
  private readonly router = inject(Router);
  private readonly panel = inject(WcSidePanel);
  protected readonly ctx = meetingPageContext();
  protected readonly icons = { record: LucideCalendarPlus, minutes: LucideFileUp, actions: LucideListChecks, decisions: LucideScale };
  protected readonly MTG = MTG;

  protected readonly screen = screenById(MTG.list);
  protected readonly deal = computed(() => dealOf(this.ctx.deal()));
  protected readonly canRecord = computed(() => this.ctx.modeOn(MTG.list) === 'work');
  protected readonly canCheck = computed(() => this.ctx.modeOn(MTG.minutes) === 'work');
  protected readonly canSeeDecisions = computed(() => this.ctx.modeOn(MTG.decisions) !== null);
  protected readonly canSeeActions = computed(() => this.ctx.modeOn(MTG.actions) !== null);

  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly error = signal('');
  protected readonly meetings = signal<readonly Meeting[]>([]);
  protected readonly detail = signal<Meeting | null>(null);
  protected readonly detailState = signal<'idle' | 'loading' | 'ready' | 'gone'>('idle');

  protected readonly selectedId = computed(() => {
    const raw = Number(this.ctx.params().get('meeting'));
    const list = this.meetings();
    if (raw && list.some((m) => m.id === raw)) return raw;
    return list[0]?.id ?? null;
  });

  protected readonly label = (field: string) => fieldLabel(MTG.list, field);
  protected readonly shows = shows;
  protected readonly listLabel = (list: MeetingListId, code: string | undefined | null) => this.ctx.refs.label(list, code);
  protected readonly statusTone = meetingStatusTone;
  protected readonly visibilityTone = visibilityTone;
  protected readonly actionTone = actionTone;

  constructor() {
    effect(() => void this.load(this.ctx.deal()));
    effect(() => {
      const id = this.selectedId();
      if (id) void this.open(id);
      else this.detail.set(null);
    });
  }

  protected async load(deal: string): Promise<void> {
    this.state.set('loading');
    try {
      const page = await firstValueFrom(this.api.listMeetings(deal));
      this.meetings.set(page.items);
      this.state.set('ready');
    } catch (e) {
      this.error.set(problemText(e, ''));
      this.state.set('error');
    }
  }

  private async open(id: number): Promise<void> {
    this.detailState.set('loading');
    try {
      this.detail.set(await firstValueFrom(this.api.getMeeting(id)));
      this.detailState.set('ready');
    } catch {
      this.detail.set(null);
      this.detailState.set('gone');
    }
  }

  protected select(id: number): void {
    void this.router.navigate([], { queryParams: { meeting: id }, queryParamsHandling: 'merge', replaceUrl: true });
    // On a phone the detail sits under the list: bring it into view.
    if (typeof window !== 'undefined' && window.innerWidth < 900) {
      setTimeout(() => document.querySelector('[data-testid="DS-MTG-01__detail"]')?.scrollIntoView({ block: 'start' }), 50);
    }
  }

  /** The minutes step for a meeting: open to its recorder (the server's access map says who that is). */
  protected minutesAction(m: Meeting): 'add' | 'check' | null {
    if (!this.canCheck() || m.status === 'confirmed' || !edits(m.access, 'summary')) return null;
    return m.status === 'drafted' ? 'check' : 'add';
  }

  protected minutesLink(m: Meeting): { route: string; query: Record<string, string> } {
    return { route: this.ctx.routeOf(MTG.minutes), query: { deal: this.ctx.deal(), meeting: String(m.id) } };
  }

  protected record(): void {
    const ref = this.panel.open<RecordMeetingPanel, RecordMeetingPanelData, Meeting>(RecordMeetingPanel, {
      data: { deal: this.ctx.deal(), team: this.ctx.team(), personas: this.ctx.personas() },
      modal: true,
      width: 'medium',
      surfaceName: 'meetings.record.title',
    });
    ref.afterClosed().subscribe((made) => {
      if (!made) return;
      this.meetings.update((list) => [made, ...list.filter((m) => m.id !== made.id)]);
      this.select(made.id);
    });
  }

  /** Up to three names; more than that, two names and how many others. */
  protected attendees(m: Meeting): { names: string; more: number } {
    const names = (m.attendees ?? []).map((a) => a.name);
    return names.length <= 3 ? { names: names.join(', '), more: 0 } : { names: names.slice(0, 2).join(', '), more: names.length - 2 };
  }
}
