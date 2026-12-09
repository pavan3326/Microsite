import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { RoomApi } from '@wc/api/lib/domains/room/room.api';
import type { RoomSandbox, SandboxRole } from '@wc/api/lib/domains/room/room.models';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcBanner } from '@wc/ui/lib/feedback';
import { WcSkeleton } from '@wc/ui/lib/feedback/skeleton.component';
import { WcState } from '@wc/ui/lib/feedback/state.component';
import { WcToastService } from '@wc/ui/lib/feedback/toast.service';
import { WcDateTimePipe } from '@wc/ui/lib/format/pipes';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { firstValueFrom } from 'rxjs';
import { ROOM, problemText, roomContext } from './room-context';
import { SectionTabs } from './section-tabs.component';

@Component({
  selector: 'dr-sandbox-try',
  imports: [WcPageHeader, WcSkeleton, WcState, WcBanner, WcButton, TranslocoPipe, WcDateTimePipe, SectionTabs],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['./room.scss', './sandbox-try.page.scss'],
  templateUrl: './sandbox-try.page.html',
})
export class SandboxTryPage {
  private readonly api = inject(RoomApi);
  private readonly toast = inject(WcToastService);
  private readonly i18n = inject(TranslocoService);
  protected readonly ctx = roomContext();
  protected readonly ROOM = ROOM;

  protected readonly sandbox = signal<RoomSandbox | null>(null);
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly launching = signal<string | null>(null);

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

  protected async launch(role: SandboxRole): Promise<void> {
    if (this.launching()) return;
    this.launching.set(role.id);
    try {
      const updated = await firstValueFrom(this.api.launchSandbox(this.ctx.roomId(), role.id));
      this.sandbox.set(updated);
      this.toast.show({ tone: 'success', message: this.i18n.translate('room.sandboxTry.launched', { role: role.title }) });
    } catch (e) {
      this.toast.show({ tone: 'error', message: problemText(e, this.i18n.translate('room.sandboxTry.failed')) });
    } finally {
      this.launching.set(null);
    }
  }
}
