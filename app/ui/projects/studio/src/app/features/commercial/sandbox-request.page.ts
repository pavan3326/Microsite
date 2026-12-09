import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { SandboxApi } from '@wc/api/lib/domains/sandbox/sandbox.api';
import type { SandboxRequest } from '@wc/api/lib/domains/sandbox/sandbox.models';
import {
  ROOM_BASE_WEEKS, ROOM_FEATURES, ROOM_FEATURE_GROUPS, ROOM_HOME, ROOM_INFRA_DEFAULT, ROOM_SELECTION, ROOM_SNAPSHOT,
} from '@wc/api/lib/domains/room/room.seed';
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
  private readonly i18n = inject(TranslocoService);
  protected readonly ctx = commercialContext();
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly error = signal('');
  protected readonly notice = signal('');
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
  protected async load(): Promise<void> {
    this.state.set('loading'); this.error.set('');
    try {
      const room: Room = { ...ROOM_HOME, id: 'RM-AH-2027', snapshot: ROOM_SNAPSHOT };
      const pickedFeatures = ROOM_FEATURES.filter((f) => f.kind === 'platform' || ROOM_SELECTION.featureIds.includes(f.id));
      const board: FeatureBoard = {
        snapshot: ROOM_SNAPSHOT,
        groups: ROOM_FEATURE_GROUPS,
        items: ROOM_FEATURES,
        selection: ROOM_SELECTION,
        scope: {
          features: ROOM_FEATURES.length,
          picked: pickedFeatures.length,
          weeks: ROOM_BASE_WEEKS + ROOM_FEATURES.filter((f) => ROOM_SELECTION.featureIds.includes(f.id)).reduce((s, f) => s + f.weeks, 0),
          covered: 40,
          shared: 40,
        },
        access: { selection: 'read' },
      };
      const infra: InfrastructurePlan = {
        ...ROOM_INFRA_DEFAULT,
        pickedFeatureIds: ROOM_SELECTION.featureIds,
        estimate: {
          currency: 'GBP', monthlyHosting: 28000, annualPlatform: 185000, implementationOnce: 57600, yearOneTotal: 578600,
          rto: '1 hour', rpo: '15 minutes', residencyOk: true, residencyNote: 'UK London dedicated cloud meets UK data residency.',
        },
        access: { infrastructure: 'read' },
      };
      this.room.set(room); this.board.set(board); this.infra.set(infra); this.state.set('ready');
    } catch (e) { this.error.set(commercialProblemText(e, this.i18n.translate('sandbox.common.loadError'))); this.state.set('error'); }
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
