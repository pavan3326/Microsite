import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { ROOM, roomContext } from './room-context';
import { SectionTabs } from './section-tabs.component';

/**
 * Wave 1 (UXR-003): Sandbox provisioning is an explicit out-of-scope planned integration.
 * Retains the navigation seam with an honest "Planned integration / not connected" notice.
 */
@Component({
  selector: 'dr-sandbox-setup',
  imports: [WcPageHeader, TranslocoPipe, RouterLink, SectionTabs],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['./room.scss', './sandbox-setup.page.scss'],
  templateUrl: './sandbox-setup.page.html',
})
export class SandboxSetupPage {
  protected readonly ctx = roomContext();
  protected readonly ROOM = ROOM;
}
