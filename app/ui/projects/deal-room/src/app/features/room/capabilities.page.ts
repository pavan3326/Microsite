import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { RoomApi } from '@wc/api/lib/domains/room/room.api';
import type { CapabilityLayer, CapabilityMap } from '@wc/api/lib/domains/room/room.models';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcSkeleton } from '@wc/ui/lib/feedback/skeleton.component';
import { WcState } from '@wc/ui/lib/feedback/state.component';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { firstValueFrom } from 'rxjs';
import { ROOM, roomContext } from './room-context';
import { SectionTabs } from './section-tabs.component';

type LayerFilter = 'all' | CapabilityLayer;

@Component({
  selector: 'dr-capabilities',
  imports: [WcPageHeader, WcSkeleton, WcState, WcButton, TranslocoPipe, RouterLink, SectionTabs],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['./room.scss', './capabilities.page.scss'],
  templateUrl: './capabilities.page.html',
})
export class CapabilitiesPage {
  private readonly api = inject(RoomApi);
  protected readonly ctx = roomContext();
  protected readonly ROOM = ROOM;

  protected readonly map = signal<CapabilityMap | null>(null);
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly layer = signal<LayerFilter>('all');

  protected readonly layers: readonly { readonly id: LayerFilter; readonly labelKey: string }[] = [
    { id: 'all', labelKey: 'room.capabilities.layerAll' },
    { id: 'channels', labelKey: 'room.capabilities.layerChannels' },
    { id: 'core', labelKey: 'room.capabilities.layerCore' },
    { id: 'operations', labelKey: 'room.capabilities.layerOperations' },
    { id: 'foundation', labelKey: 'room.capabilities.layerFoundation' },
  ];

  protected readonly visibleDomains = computed(() => {
    const domains = this.map()?.domains ?? [];
    const active = this.layer();
    return active === 'all' ? domains : domains.filter((d) => d.layer === active);
  });

  protected readonly capabilityCount = computed(() =>
    this.visibleDomains().reduce((sum, d) => sum + d.capabilities.length, 0),
  );

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.state.set('loading');
    try {
      this.map.set(await firstValueFrom(this.api.getCapabilities(this.ctx.roomId())));
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }
}
