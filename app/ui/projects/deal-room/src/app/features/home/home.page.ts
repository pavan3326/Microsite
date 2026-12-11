import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import {
  LucideArrowRight, LucideBoxes, LucideCalendarCheck, LucideCirclePlay, LucideFileLock, LucideFileText, LucideListChecks, LucideMap,
  LucideMessagesSquare, LucideNetwork, LucidePalette, LucideServer, LucideSlidersHorizontal,
} from '@lucide/angular';
import { RoomApi } from '@wc/api/lib/domains/room/room.api';
import type { Room } from '@wc/api/lib/domains/room/room.models';
import { WcSessionService } from '@wc/core';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcIcon } from '@wc/ui/lib/core/icon.component';
import { WcIconRef } from '@wc/ui/lib/core/types';
import { WcAvatar } from '@wc/ui/lib/data/avatar.component';
import { WcStatusChip } from '@wc/ui/lib/data/status-chip.component';
import { WcSkeleton } from '@wc/ui/lib/feedback/skeleton.component';
import { WcState } from '@wc/ui/lib/feedback/state.component';
import { WcDatePipe } from '@wc/ui/lib/format/pipes';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { firstValueFrom } from 'rxjs';
import { DsThemeService } from '../../core/theme/theme';
import { ROOM, isOverdue, roomContext } from '../room/room-context';

const ICONS: Record<string, WcIconRef> = {
  'DR-ROOM-02': LucideMap,
  'DR-ROOM-03': LucideNetwork,
  'DR-ROOM-04': LucideListChecks,
  'DR-ROOM-05': LucideSlidersHorizontal,
  'DR-ROOM-06': LucidePalette,
  'DR-ROOM-07': LucideServer,
  'DR-ROOM-08': LucideFileLock,
  'DR-ROOM-09': LucideMessagesSquare,
  'DR-ROOM-10': LucideCalendarCheck,
  'DR-ROOM-11': LucideFileText,
  'DR-ROOM-12': LucideBoxes,
  'DR-ROOM-13': LucideCirclePlay,
};

const VALUE_ORDER = ['DR-ROOM-04', 'DR-ROOM-02', 'DR-ROOM-05', 'DR-ROOM-10', 'DR-ROOM-09', 'DR-ROOM-11', 'DR-ROOM-07', 'DR-ROOM-08', 'DR-ROOM-13', 'DR-ROOM-12', 'DR-ROOM-06', 'DR-ROOM-03'];
const rank = (id: string) => (VALUE_ORDER.indexOf(id) + 1 || 99);

/**
 * DR-ROOM-01 Room home (also DR-HOM-01, the room's own page). Where every guest lands, whatever their role:
 * a note from the deal lead, what we heard, the next step from the plan, the pages this guest can open (in order
 * of value, their own work tagged), and our team. It is the hub: Read pages open from here, by the scope pack's menu rule.
 */
@Component({
  selector: 'dr-home',
  imports: [WcPageHeader, WcButton, RouterLink, TranslocoPipe, WcIcon, WcAvatar, WcStatusChip, WcSkeleton, WcState, WcDatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../room/room.scss', './home.page.scss'],
  templateUrl: './home.page.html',
})
export class HomePage {
  private readonly api = inject(RoomApi);
  private readonly session = inject(WcSessionService);
  private readonly i18n = inject(TranslocoService);
  private readonly theme = inject(DsThemeService);
  protected readonly ctx = roomContext();
  protected readonly ROOM = ROOM;
  protected readonly arrow = LucideArrowRight;

  protected readonly room = signal<Room | null>(null);
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly today = computed(() => this.session.businessDate() ?? '');
  /** The guest's pages in order of value to a buying team (the room's build order), their own work tagged. */
  protected readonly cards = computed(() =>
    [...this.ctx.pages()]
      .sort((a, b) => rank(a.screenId) - rank(b.screenId))
      .map((t) => ({ ...t, icon: ICONS[t.screenId] ?? LucideListChecks })),
  );
  protected readonly overdue = computed(() => {
    const n = this.room()?.nextStep;
    return !!n && isOverdue(n.due, this.today());
  });

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.state.set('loading');
    try {
      const loaded = await firstValueFrom(this.api.getRoom(this.ctx.roomId()));
      this.room.set(loaded);
      this.theme.applyRoomBrand(loaded.brand);
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  protected sideLabel(side: 'bank' | 'intellect'): string {
    return this.i18n.translate(side === 'bank' ? 'room.home.yourSide' : 'room.home.ourSide');
  }
}
