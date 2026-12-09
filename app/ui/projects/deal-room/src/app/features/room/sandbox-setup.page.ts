import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { RoomApi } from '@wc/api/lib/domains/room/room.api';
import type { RoomSandbox } from '@wc/api/lib/domains/room/room.models';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcSkeleton } from '@wc/ui/lib/feedback/skeleton.component';
import { WcState } from '@wc/ui/lib/feedback/state.component';
import { WcDatePipe } from '@wc/ui/lib/format/pipes';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { firstValueFrom } from 'rxjs';
import { ROOM, roomContext } from './room-context';
import { SectionTabs } from './section-tabs.component';

@Component({
  selector: 'dr-sandbox-setup',
  imports: [WcPageHeader, WcSkeleton, WcState, WcButton, TranslocoPipe, DecimalPipe, WcDatePipe, RouterLink, SectionTabs],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['./room.scss', './sandbox-setup.page.scss'],
  templateUrl: './sandbox-setup.page.html',
})
export class SandboxSetupPage {
  private readonly api = inject(RoomApi);
  protected readonly ctx = roomContext();
  protected readonly ROOM = ROOM;

  protected readonly sandbox = signal<RoomSandbox | null>(null);
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.state.set('loading');
    try {
      this.sandbox.set(await firstValueFrom(this.api.getSandbox(this.ctx.roomId())));
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }
}
