import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { RoomApi } from '@wc/api/lib/domains/room/room.api';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcBanner } from '@wc/ui/lib/feedback';
import { WcToastService } from '@wc/ui/lib/feedback/toast.service';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { firstValueFrom } from 'rxjs';
import { ROOM, problemText, roomContext } from './room-context';
import { SectionTabs } from './section-tabs.component';

/**
 * Wave 1 (UXR-003): Sandbox provisioning is an explicit out-of-scope planned integration.
 * Keep the navigation seam honest with zero fake readiness badges, URLs, or dummy credentials,
 * and let prospects request a guided demo persisted as a real room question.
 */
@Component({
  selector: 'dr-sandbox-try',
  imports: [WcPageHeader, WcBanner, WcButton, TranslocoPipe, RouterLink, SectionTabs],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['./room.scss', './sandbox-try.page.scss'],
  templateUrl: './sandbox-try.page.html',
})
export class SandboxTryPage {
  private readonly api = inject(RoomApi);
  private readonly toast = inject(WcToastService);
  protected readonly ctx = roomContext();
  protected readonly ROOM = ROOM;

  protected readonly requesting = signal(false);
  protected readonly requested = signal(false);

  protected async requestGuidedDemo(): Promise<void> {
    if (this.requesting() || this.requested()) return;
    this.requesting.set(true);
    try {
      await firstValueFrom(
        this.api.askQuestion(this.ctx.roomId(), {
          topic: 'product',
          text: 'Guided demo request: please schedule a live walkthrough of the platform capabilities for our team.',
        }),
      );
      this.requested.set(true);
      this.toast.show({ tone: 'success', message: 'Your guided demo request has been sent to your deal team.' });
    } catch (e) {
      this.toast.show({ tone: 'error', message: problemText(e, 'Could not send your guided demo request right now.') });
    } finally {
      this.requesting.set(false);
    }
  }
}
