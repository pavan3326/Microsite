import { CurrencyPipe, DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { RoomApi } from '@wc/api/lib/domains/room/room.api';
import { estimateInfrastructure } from '@wc/api/lib/domains/room/room.mock';
import type {
  DatabaseOption, EnvironmentOption, HostingOption, InfrastructureChoices, InfrastructurePlan,
  RegionOption, ResilienceOption,
} from '@wc/api/lib/domains/room/room.models';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcBanner } from '@wc/ui/lib/feedback';
import { WcSkeleton } from '@wc/ui/lib/feedback/skeleton.component';
import { WcState } from '@wc/ui/lib/feedback/state.component';
import { WcToastService } from '@wc/ui/lib/feedback/toast.service';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { firstValueFrom } from 'rxjs';
import { ROOM, problemText, roomContext } from './room-context';
import { SectionTabs } from './section-tabs.component';

@Component({
  selector: 'dr-infrastructure',
  imports: [WcPageHeader, WcSkeleton, WcState, WcBanner, WcButton, TranslocoPipe, CurrencyPipe, DecimalPipe, FormsModule, SectionTabs],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['./room.scss', './infrastructure.page.scss'],
  templateUrl: './infrastructure.page.html',
})
export class InfrastructurePage {
  private readonly api = inject(RoomApi);
  private readonly toast = inject(WcToastService);
  private readonly i18n = inject(TranslocoService);
  protected readonly ctx = roomContext();
  protected readonly ROOM = ROOM;

  protected readonly plan = signal<InfrastructurePlan | null>(null);
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly saving = signal(false);
  protected readonly pickedFeatures = signal<readonly string[]>([]);

  protected readonly choices = signal<InfrastructureChoices>({
    hosting: 'dedicated-cloud',
    region: 'uk-london',
    database: 'managed-ha',
    advisers: 140,
    clients: 45000,
    resilience: 'high-999',
    environments: 'prod-uat-sit',
  });

  protected readonly canEdit = computed(() => this.plan()?.access.infrastructure === 'edit');
  protected readonly liveEstimate = computed(() => estimateInfrastructure(this.choices(), this.pickedFeatures()));

  protected readonly hostingOptions: readonly { readonly id: HostingOption; readonly title: string; readonly desc: string }[] = [
    { id: 'saas', title: 'room.infrastructure.hostingSaas', desc: 'room.infrastructure.hostingSaasDesc' },
    { id: 'dedicated-cloud', title: 'room.infrastructure.hostingDedicated', desc: 'room.infrastructure.hostingDedicatedDesc' },
    { id: 'private-vpc', title: 'room.infrastructure.hostingVpc', desc: 'room.infrastructure.hostingVpcDesc' },
  ];

  protected readonly regionOptions: readonly { readonly id: RegionOption; readonly title: string; readonly desc: string }[] = [
    { id: 'uk-london', title: 'room.infrastructure.regionUk', desc: 'room.infrastructure.regionUkDesc' },
    { id: 'eu-frankfurt', title: 'room.infrastructure.regionEu', desc: 'room.infrastructure.regionEuDesc' },
    { id: 'ch-zurich', title: 'room.infrastructure.regionCh', desc: 'room.infrastructure.regionChDesc' },
  ];

  protected readonly dbOptions: readonly { readonly id: DatabaseOption; readonly title: string; readonly desc: string }[] = [
    { id: 'managed-ha', title: 'room.infrastructure.dbManaged', desc: 'room.infrastructure.dbManagedDesc' },
    { id: 'dedicated-oracle', title: 'room.infrastructure.dbOracle', desc: 'room.infrastructure.dbOracleDesc' },
    { id: 'multi-region', title: 'room.infrastructure.dbMulti', desc: 'room.infrastructure.dbMultiDesc' },
  ];

  protected readonly resilienceOptions: readonly { readonly id: ResilienceOption; readonly title: string; readonly desc: string }[] = [
    { id: 'standard-995', title: 'room.infrastructure.resStandard', desc: 'room.infrastructure.resStandardDesc' },
    { id: 'high-999', title: 'room.infrastructure.resHigh', desc: 'room.infrastructure.resHighDesc' },
    { id: 'active-active-9999', title: 'room.infrastructure.resActive', desc: 'room.infrastructure.resActiveDesc' },
  ];

  protected readonly envOptions: readonly { readonly id: EnvironmentOption; readonly title: string; readonly desc: string }[] = [
    { id: 'prod-uat', title: 'room.infrastructure.envTwo', desc: 'room.infrastructure.envTwoDesc' },
    { id: 'prod-uat-sit', title: 'room.infrastructure.envThree', desc: 'room.infrastructure.envThreeDesc' },
    { id: 'prod-uat-sit-dr', title: 'room.infrastructure.envFour', desc: 'room.infrastructure.envFourDesc' },
  ];

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.state.set('loading');
    try {
      const data = await firstValueFrom(this.api.getInfrastructure(this.ctx.roomId()));
      this.plan.set(data);
      this.pickedFeatures.set(data.pickedFeatureIds);
      this.choices.set({ ...data.choices });
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  protected patch<K extends keyof InfrastructureChoices>(key: K, value: InfrastructureChoices[K]): void {
    if (!this.canEdit()) return;
    this.choices.set({ ...this.choices(), [key]: value });
  }

  protected async save(): Promise<void> {
    const current = this.plan();
    if (!current || !this.canEdit() || this.saving()) return;
    this.saving.set(true);
    try {
      const saved = await firstValueFrom(this.api.updateInfrastructure(this.ctx.roomId(), current.version, this.choices()));
      this.plan.set(saved);
      this.pickedFeatures.set(saved.pickedFeatureIds);
      this.choices.set({ ...saved.choices });
      this.toast.show({ tone: 'success', message: this.i18n.translate('room.infrastructure.saved') });
    } catch (e) {
      this.toast.show({ tone: 'error', message: problemText(e, this.i18n.translate('room.infrastructure.failed')) });
    } finally {
      this.saving.set(false);
    }
  }
}
