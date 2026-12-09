import { CurrencyPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { RoomApi } from '@wc/api/lib/domains/room/room.api';
import type { RoomProposal } from '@wc/api/lib/domains/room/room.models';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcBanner } from '@wc/ui/lib/feedback';
import { WcSkeleton } from '@wc/ui/lib/feedback/skeleton.component';
import { WcState } from '@wc/ui/lib/feedback/state.component';
import { WcToastService } from '@wc/ui/lib/feedback/toast.service';
import { WcDatePipe, WcDateTimePipe } from '@wc/ui/lib/format/pipes';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { firstValueFrom } from 'rxjs';
import { ROOM, problemText, roomContext } from './room-context';
import { SectionTabs } from './section-tabs.component';

@Component({
  selector: 'dr-proposal',
  imports: [WcPageHeader, WcSkeleton, WcState, WcBanner, WcButton, TranslocoPipe, CurrencyPipe, WcDatePipe, WcDateTimePipe, FormsModule, SectionTabs],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['./room.scss', './proposal.page.scss'],
  templateUrl: './proposal.page.html',
})
export class ProposalPage {
  private readonly api = inject(RoomApi);
  private readonly toast = inject(WcToastService);
  private readonly i18n = inject(TranslocoService);
  protected readonly ctx = roomContext();
  protected readonly ROOM = ROOM;

  protected readonly proposal = signal<RoomProposal | null>(null);
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly busy = signal(false);
  protected readonly changeNote = signal('');
  protected readonly acceptNote = signal('');

  protected readonly canDecide = computed(() => {
    const p = this.proposal();
    return !!p && p.access.decide === 'edit' && p.status !== 'accepted';
  });

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.state.set('loading');
    try {
      this.proposal.set(await firstValueFrom(this.api.getProposal(this.ctx.roomId())));
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  protected async requestChange(): Promise<void> {
    const p = this.proposal();
    if (!p || !this.canDecide() || this.busy() || !this.changeNote().trim()) return;
    this.busy.set(true);
    try {
      const updated = await firstValueFrom(this.api.requestProposalChange(this.ctx.roomId(), p.version, this.changeNote().trim()));
      this.proposal.set(updated);
      this.changeNote.set('');
      this.toast.show({ tone: 'info', message: this.i18n.translate('room.proposal.changeSent') });
    } catch (e) {
      this.toast.show({ tone: 'error', message: problemText(e, this.i18n.translate('room.proposal.failed')) });
    } finally {
      this.busy.set(false);
    }
  }

  protected async accept(): Promise<void> {
    const p = this.proposal();
    if (!p || !this.canDecide() || this.busy()) return;
    this.busy.set(true);
    try {
      const updated = await firstValueFrom(this.api.acceptProposal(this.ctx.roomId(), p.version, this.acceptNote().trim() || undefined));
      this.proposal.set(updated);
      this.acceptNote.set('');
      this.toast.show({ tone: 'success', message: this.i18n.translate('room.proposal.acceptedToast') });
    } catch (e) {
      this.toast.show({ tone: 'error', message: problemText(e, this.i18n.translate('room.proposal.failed')) });
    } finally {
      this.busy.set(false);
    }
  }
}
