import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { CommercialApi } from '@wc/api/lib/domains/commercial/commercial.api';
import type { CommercialProposal } from '@wc/api/lib/domains/commercial/commercial.models';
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
  selector: 'ds-proposal-builder',
  imports: [FormsModule, TranslocoPipe, WcButton, WcSkeleton, WcState, WcPageHeader],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['./commercial.scss'],
  templateUrl: './proposal-builder.page.html',
})
export class ProposalBuilderPage {
  private readonly api = inject(CommercialApi);
  private readonly i18n = inject(TranslocoService);
  protected readonly ctx = commercialContext();
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly error = signal('');
  protected readonly proposals = signal<readonly CommercialProposal[]>([]);
  protected readonly selectedId = signal('');
  protected readonly room = signal<Room | null>(null);
  protected readonly board = signal<FeatureBoard | null>(null);
  protected readonly infrastructure = signal<InfrastructurePlan | null>(null);
  protected readonly validUntil = signal('2027-02-14');
  protected readonly discountPct = signal(0);
  protected readonly assumptions = signal('Scope reflects the current Deal Room selection.\nInfrastructure estimate reflects the current hosting and resilience choices.');
  protected readonly busy = signal(false);
  protected readonly message = signal('');

  constructor() { void this.load(); }

  protected get current(): CommercialProposal | null {
    return this.proposals().find((p) => p.id === this.selectedId()) ?? this.proposals()[0] ?? null;
  }
  protected get canEdit(): boolean { return this.ctx.hasRole('COM'); }
  protected money(value: number, currency = this.current?.currency ?? this.infrastructure()?.estimate.currency ?? 'GBP'): string {
    return new Intl.NumberFormat('en-GB', { style: 'currency', currency, maximumFractionDigits: 0 }).format(value);
  }
  protected infrastructureBase(proposal: CommercialProposal): number {
    const featureAddOns = proposal.features.reduce((sum, feature) => sum + feature.price, 0);
    return proposal.monthlyHosting * 12 + proposal.annualPlatform + proposal.implementationOnce - featureAddOns;
  }
  protected async load(): Promise<void> {
    this.state.set('loading');
    this.error.set('');
    try {
      const list = await firstValueFrom(this.api.listProposals());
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
      this.proposals.set(list.items);
      this.room.set(room);
      this.board.set(board);
      this.infrastructure.set(infra);
      this.selectedId.set(list.items[0]?.id ?? '');
      if (list.items[0]) this.fill(list.items[0]);
      this.state.set('ready');
    } catch (e) {
      this.error.set(commercialProblemText(e, this.i18n.translate('commercial.common.loadError')));
      this.state.set('error');
    }
  }
  protected select(id: string): void {
    this.selectedId.set(id);
    const proposal = this.proposals().find((p) => p.id === id);
    if (proposal) this.fill(proposal);
  }
  private fill(proposal: CommercialProposal): void {
    this.validUntil.set(proposal.validUntil);
    this.discountPct.set(proposal.discountPct);
    this.assumptions.set(proposal.assumptions.join('\n'));
  }
  protected async create(): Promise<void> {
    const room = this.room();
    const board = this.board();
    const infra = this.infrastructure();
    if (!room || !board || !infra || this.busy() || !this.canEdit) return;
    this.busy.set(true);
    this.message.set('');
    try {
      const picked = new Set(board.selection.featureIds);
      const features = board.items.filter((item) => item.kind === 'platform' || picked.has(item.id)).map((item) => ({
        id: item.id, name: item.name, kind: item.kind, weeks: item.weeks,
        // Optional implementation work is priced from the room feature's effort; platform scope is included.
        price: item.kind === 'optional' ? 18000 : 0,
      }));
      const proposal = await firstValueFrom(this.api.createProposal({
        roomId: room.id,
        roomName: room.bank,
        currency: infra.estimate.currency,
        features,
        infrastructure: {
          monthlyHosting: infra.estimate.monthlyHosting,
          annualPlatform: infra.estimate.annualPlatform,
          implementationOnce: infra.estimate.implementationOnce,
          region: infra.choices.region,
        },
      }));
      this.proposals.update((items) => [proposal, ...items]);
      this.selectedId.set(proposal.id);
      this.fill(proposal);
      this.message.set(this.i18n.translate('commercial.proposal.created'));
    } catch (e) {
      this.error.set(commercialProblemText(e, this.i18n.translate('commercial.common.saveError')));
    } finally { this.busy.set(false); }
  }
  protected async saveTerms(): Promise<void> {
    const proposal = this.current;
    if (!proposal || this.busy() || !this.canEdit) return;
    this.busy.set(true);
    this.error.set('');
    try {
      const updated = await firstValueFrom(this.api.updateProposal(proposal.id, proposal.version, {
        validUntil: this.validUntil(),
        discountPct: Number(this.discountPct()),
        assumptions: this.assumptions().split('\n').map((line) => line.trim()).filter(Boolean),
      }));
      this.replace(updated);
      this.message.set(this.i18n.translate('commercial.proposal.saved'));
    } catch (e) {
      this.error.set(commercialProblemText(e, this.i18n.translate('commercial.common.saveError')));
    } finally { this.busy.set(false); }
  }
  private replace(updated: CommercialProposal): void {
    this.proposals.update((items) => items.map((item) => item.id === updated.id ? updated : item));
  }
}
