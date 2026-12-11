import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { CommercialApi, CommercialRoomSummary } from '@wc/api/lib/domains/commercial/commercial.api';
import { SandboxApi } from '@wc/api/lib/domains/sandbox/sandbox.api';
import type { SandboxRequest } from '@wc/api/lib/domains/sandbox/sandbox.models';
import type { FeatureBoard, InfrastructurePlan, Room } from '@wc/api/lib/domains/room/room.models';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcSkeleton } from '@wc/ui/lib/feedback/skeleton.component';
import { WcState } from '@wc/ui/lib/feedback/state.component';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { firstValueFrom } from 'rxjs';
import { commercialContext, commercialProblemText } from './commercial-context';

@Component({
  selector: 'ds-sandbox-request',
  imports: [FormsModule, TranslocoPipe, WcButton, WcSkeleton, WcState, WcPageHeader],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['./commercial.scss'],
  templateUrl: './sandbox-request.page.html',
})
export class SandboxRequestPage {
  private readonly api = inject(SandboxApi);
  private readonly commercial = inject(CommercialApi);
  private readonly i18n = inject(TranslocoService);
  protected readonly ctx = commercialContext();
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly error = signal('');
  protected readonly notice = signal('');
  protected readonly rooms = signal<readonly CommercialRoomSummary[]>([]);
  protected readonly selectedRoomId = signal('RM-AH-2027');
  protected readonly room = signal<Room | null>(null);
  protected readonly board = signal<FeatureBoard | null>(null);
  protected readonly infra = signal<InfrastructurePlan | null>(null);
  protected readonly requestedDays = signal(30);
  protected readonly entities = signal('Ashcombe & Hale Private Bank');
  protected readonly day0Target = signal('2027-02-01');
  protected readonly notes = signal('');
  protected readonly busy = signal(false);
  protected readonly created = signal<SandboxRequest | null>(null);
  constructor() { void this.load(); }
  protected get canRequest(): boolean { return this.ctx.hasRole('SEL'); }
  protected async load(roomId?: string): Promise<void> {
    this.state.set('loading'); this.error.set('');
    try {
      const list = this.rooms().length
        ? { items: this.rooms() }
        : await firstValueFrom(this.commercial.listRooms()).catch(() => ({ items: [] as CommercialRoomSummary[] }));
      this.rooms.set(list.items);
      const targetId = roomId ?? (list.items.some((r) => r.roomId === this.selectedRoomId()) ? this.selectedRoomId() : (list.items[0]?.roomId ?? 'RM-AH-2027'));
      this.selectedRoomId.set(targetId);
      const scope = await firstValueFrom(this.commercial.roomScope(targetId));
      this.room.set(scope.room);
      this.board.set(scope.board);
      this.infra.set(scope.infrastructure);
      if (scope.room?.bank) this.entities.set(scope.room.bank);
      this.state.set('ready');
    } catch (e) { this.error.set(commercialProblemText(e, this.i18n.translate('sandbox.common.loadError'))); this.state.set('error'); }
  }
  protected onRoomChange(roomId: string): void {
    this.created.set(null);
    void this.load(roomId);
  }
  protected get selectedNames(): string[] {
    const board = this.board();
    if (!board) return [];
    const selected = new Set(board.selection.featureIds);
    return board.items.filter((item) => item.kind === 'platform' || selected.has(item.id)).map((item) => item.name);
  }
  protected async request(): Promise<void> {
    const room = this.room(); const infra = this.infra();
    if (!room || !infra || this.busy() || !this.canRequest) return;
    const entities = this.entities().split('\n').map((value) => value.trim()).filter(Boolean);
    this.busy.set(true); this.error.set('');
    try {
      const result = await firstValueFrom(this.api.createRequest({
        roomId: room.id, roomName: room.bank, selectedFeatures: this.selectedNames,
        region: infra.choices.region, requestedDays: Number(this.requestedDays()), entities,
        day0Target: this.day0Target() || undefined, notes: this.notes() || undefined,
      }));
      this.created.set(result);
      this.notice.set(this.i18n.translate('sandbox.request.created'));
    } catch (e) { this.error.set(commercialProblemText(e, this.i18n.translate('sandbox.common.saveError'))); }
    finally { this.busy.set(false); }
  }
  protected currency(value: number): string { return new Intl.NumberFormat('en-GB', { style: 'currency', currency: this.infra()?.estimate.currency ?? 'GBP', maximumFractionDigits: 0 }).format(value); }
}
