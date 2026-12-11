import { CurrencyPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { PursuitApi } from '@wc/api/lib/domains/pursuit/pursuit.api';
import { IdempotentAction } from '@wc/api/lib/common/api-base';
import { calculateDwpScore, missingStageFields } from '@wc/api/lib/domains/pursuit/pursuit.mock';
import type { EngagementType, OpportunityRecord, SalesStage } from '@wc/api/lib/domains/pursuit/pursuit.models';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcBanner } from '@wc/ui/lib/feedback';
import { WcSkeleton } from '@wc/ui/lib/feedback/skeleton.component';
import { WcState } from '@wc/ui/lib/feedback/state.component';
import { WcToastService } from '@wc/ui/lib/feedback/toast.service';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { firstValueFrom } from 'rxjs';
import { OpportunityContextBar } from './opportunity-context-bar.component';
import { PURSUIT, problemText, pursuitContext } from './pursuit-context';

const STAGES: readonly SalesStage[] = ['P0', 'P1', 'P2', 'P3', 'P4', 'P5'];

@Component({
  selector: 'ds-opportunity',
  imports: [CurrencyPipe, FormsModule, RouterLink, TranslocoPipe, WcPageHeader, WcButton, WcBanner, WcSkeleton, WcState, OpportunityContextBar],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['./pursuit.scss'],
  templateUrl: './opportunity.page.html',
})
export class OpportunityPage {
  private readonly api = inject(PursuitApi);
  private readonly toast = inject(WcToastService);
  private readonly i18n = inject(TranslocoService);
  private readonly createAction = new IdempotentAction();
  protected readonly ctx = pursuitContext();
  protected readonly PURSUIT = PURSUIT;
  protected readonly stages = STAGES;

  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly items = signal<readonly OpportunityRecord[]>([]);
  protected readonly stageFilter = signal<'ALL' | SalesStage>('ALL');
  protected readonly selectedRef = signal('');
  protected readonly creating = signal(false);
  protected readonly busy = signal(false);

  // New lead form
  protected readonly newAccount = signal('');
  protected readonly newContact = signal('');
  protected readonly newTopic = signal('');
  protected readonly newSource = signal('Executive Referral');
  protected readonly newBu = signal('iGCB / Wealth');
  protected readonly newCategory = signal<'Prospect' | 'Existing Customer'>('Prospect');
  protected readonly newLob = signal('Private Banking');
  protected readonly newInitialStage = signal<'P0' | 'P3'>('P0');

  // Editable stage fields for active opportunity
  protected readonly draft = signal<OpportunityRecord | null>(null);

  protected readonly visible = computed(() => {
    const f = this.stageFilter();
    return f === 'ALL' ? this.items() : this.items().filter((o) => o.stage === f);
  });

  protected readonly missing = computed(() => {
    const d = this.draft();
    return d ? missingStageFields(d) : [];
  });

  protected readonly nextStage = computed<SalesStage | null>(() => {
    const d = this.draft();
    if (!d) return null;
    const i = STAGES.indexOf(d.stage);
    return i >= 0 && i < STAGES.length - 1 ? STAGES[i + 1] : null;
  });

  protected readonly canCreate = computed(() => this.ctx.hasRole('SEL'));

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.state.set('loading');
    try {
      const res = await firstValueFrom(this.api.listOpportunities());
      this.items.set(res.items);
      const pick = res.items.find((o) => o.ref === this.selectedRef()) ?? res.items[0] ?? null;
      this.select(pick);
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  protected select(opp: OpportunityRecord | null): void {
    this.selectedRef.set(opp?.ref ?? '');
    this.draft.set(opp ? { ...opp, dwpFactors: opp.dwpFactors ?? { sponsorAccess: 30, solutionFit: 30, commercialAlignment: 20, competitiveEdge: 20 } } : null);
  }

  protected stageIndex(stage: SalesStage): number {
    return STAGES.indexOf(stage);
  }

  protected patchDraft(patch: Partial<OpportunityRecord>): void {
    this.draft.update((cur) => (cur ? { ...cur, ...patch } : null));
  }

  protected patchDwp(key: keyof NonNullable<OpportunityRecord['dwpFactors']>, value: number): void {
    if (value !== 10 && value !== 20 && value !== 30 && value !== 40) return;
    const val = value;
    this.draft.update((cur) => {
      if (!cur) return null;
      const base = cur.dwpFactors ?? { sponsorAccess: 20, solutionFit: 20, commercialAlignment: 20, competitiveEdge: 20 };
      const nextFactors = { ...base, [key]: val };
      return { ...cur, dwpFactors: nextFactors, dwpScore: calculateDwpScore(nextFactors) };
    });
  }

  protected async createLead(): Promise<void> {
    if (this.busy() || !this.newAccount().trim() || !this.newContact().trim() || !this.newTopic().trim()) return;
    this.busy.set(true);
    try {
      const body = {
        accountName: this.newAccount().trim(),
        contactName: this.newContact().trim(),
        topic: this.newTopic().trim(),
        leadSource: this.newSource(),
        businessUnit: this.newBu(),
        leadCategory: this.newCategory(),
        lob: this.newLob(),
        initialStage: this.newInitialStage(),
      };
      const created = await firstValueFrom(this.api.createOpportunity(body, this.createAction.key(body)));
      this.createAction.done();
      this.items.update((list) => [created, ...list]);
      this.select(created);
      this.creating.set(false);
      this.newAccount.set('');
      this.newContact.set('');
      this.newTopic.set('');
      this.toast.show({ tone: 'success', message: this.i18n.translate('pursuit.opp.createdToast', { ref: created.ref }) });
    } catch (e) {
      this.toast.show({ tone: 'error', message: problemText(e, this.i18n.translate('pursuit.opp.failed')) });
    } finally {
      this.busy.set(false);
    }
  }

  protected async save(): Promise<void> {
    const d = this.draft();
    if (!d || !d.access.edit || this.busy()) return;
    this.busy.set(true);
    try {
      const updated = await firstValueFrom(
        this.api.updateOpportunity(d.ref, d.version, {
          productPillar: d.productPillar,
          demoType: d.demoType,
          demoDate: d.demoDate,
          painPoints: d.painPoints,
          ddrSubmitted: d.ddrSubmitted,
          dealType: d.dealType as EngagementType | undefined,
          estRevenue: d.estRevenue,
          estCloseDate: d.estCloseDate,
          competitor: d.competitor,
          fitmentPct: d.fitmentPct,
          dwpFactors: d.dwpFactors,
          sowStatus: d.sowStatus,
          legalStatus: d.legalStatus,
        }),
      );
      this.items.update((list) => list.map((o) => (o.ref === updated.ref ? updated : o)));
      this.select(updated);
      this.toast.show({ tone: 'success', message: this.i18n.translate('pursuit.common.saved') });
    } catch (e) {
      this.toast.show({ tone: 'error', message: problemText(e, this.i18n.translate('pursuit.opp.failed')) });
    } finally {
      this.busy.set(false);
    }
  }

  protected async advance(): Promise<void> {
    const d = this.draft();
    if (!d || !d.access.edit || this.busy()) return;
    this.busy.set(true);
    try {
      const saved = await firstValueFrom(
        this.api.updateOpportunity(d.ref, d.version, {
          productPillar: d.productPillar,
          demoType: d.demoType,
          demoDate: d.demoDate,
          painPoints: d.painPoints,
          ddrSubmitted: d.ddrSubmitted,
          dealType: d.dealType,
          estRevenue: d.estRevenue,
          estCloseDate: d.estCloseDate,
          competitor: d.competitor,
          fitmentPct: d.fitmentPct,
          dwpFactors: d.dwpFactors,
          sowStatus: d.sowStatus,
          legalStatus: d.legalStatus,
        }),
      );
      const advanced = await firstValueFrom(this.api.advanceStage(saved.ref, saved.version));
      this.items.update((list) => list.map((o) => (o.ref === advanced.ref ? advanced : o)));
      this.select(advanced);
      this.toast.show({ tone: 'success', message: this.i18n.translate('pursuit.opp.advancedToast', { ref: advanced.ref, stage: advanced.stage }) });
    } catch (e) {
      this.toast.show({ tone: 'error', message: problemText(e, this.i18n.translate('pursuit.opp.failed')) });
    } finally {
      this.busy.set(false);
    }
  }
}
