import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { PursuitApi } from '@wc/api/lib/domains/pursuit/pursuit.api';
import type { MicrositeRecord } from '@wc/api/lib/domains/pursuit/pursuit.models';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcSkeleton } from '@wc/ui/lib/feedback/skeleton.component';
import { WcState } from '@wc/ui/lib/feedback/state.component';
import { WcToastService } from '@wc/ui/lib/feedback/toast.service';
import { WcDateTimePipe } from '@wc/ui/lib/format/pipes';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { firstValueFrom } from 'rxjs';
import { problemText } from './pursuit-context';

@Component({
  selector: 'ds-room-versions',
  imports: [FormsModule, TranslocoPipe, WcPageHeader, WcButton, WcSkeleton, WcState, WcDateTimePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['./pursuit.scss'],
  templateUrl: './room-versions.page.html',
})
export class RoomVersionsPage {
  private readonly api = inject(PursuitApi);
  private readonly toast = inject(WcToastService);
  private readonly i18n = inject(TranslocoService);

  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly rooms = signal<readonly MicrositeRecord[]>([]);
  protected readonly selectedId = signal('');
  protected readonly summary = signal('');
  protected readonly busy = signal(false);

  protected readonly current = computed(() => this.rooms().find((r) => r.id === this.selectedId()) ?? this.rooms()[0] ?? null);

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.state.set('loading');
    try {
      const res = await firstValueFrom(this.api.listMicrosites());
      this.rooms.set(res.items);
      this.selectedId.set(res.items[0]?.id ?? '');
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  private replace(updated: MicrositeRecord): void {
    this.rooms.update((list) => list.map((r) => (r.id === updated.id ? updated : r)));
  }

  protected async createVersion(): Promise<void> {
    const r = this.current();
    if (!r || this.busy() || this.summary().trim().length < 4) return;
    this.busy.set(true);
    try {
      this.replace(await firstValueFrom(this.api.createRoomVersion(r.id, r.version, this.summary().trim())));
      this.summary.set('');
      this.toast.show({ tone: 'success', message: this.i18n.translate('pursuit.versions.createdToast') });
    } catch (e) {
      this.toast.show({ tone: 'error', message: problemText(e, this.i18n.translate('pursuit.versions.failed')) });
    } finally {
      this.busy.set(false);
    }
  }

  protected async approveVersion(versionNumber: number): Promise<void> {
    const r = this.current();
    if (!r || this.busy()) return;
    this.busy.set(true);
    try {
      this.replace(await firstValueFrom(this.api.approveRoomVersion(r.id, versionNumber, r.version)));
      this.toast.show({ tone: 'success', message: this.i18n.translate('pursuit.versions.approvedToast') });
    } catch (e) {
      this.toast.show({ tone: 'error', message: problemText(e, this.i18n.translate('pursuit.versions.failed')) });
    } finally {
      this.busy.set(false);
    }
  }
}
