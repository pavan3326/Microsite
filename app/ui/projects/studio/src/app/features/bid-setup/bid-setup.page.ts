import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { LucideArrowLeft, LucideArrowRight, LucideFileUp, LucidePencil, LucidePlus, LucideScale, LucideTable2, LucideTrash2 } from '@lucide/angular';
import { BidSetupApi } from '@wc/api/lib/domains/bid-setup/bid-setup.api';
import type {
  BidSetup, BidSetupChange, BidSetupOptions, BidSetupPeople, NewBid, OpportunityOption, PersonOption,
} from '@wc/api/lib/domains/bid-setup/bid-setup.models';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcIconButton } from '@wc/ui/lib/actions/icon-button.component';
import { WcStatusChip } from '@wc/ui/lib/data/status-chip.component';
import { WcBanner, WcSkeleton, WcState, WcToastService } from '@wc/ui/lib/feedback';
import { WcDateInput, WcField, WcInput, WcSelect } from '@wc/ui/lib/forms';
import { WcTimeInput } from '@wc/ui/lib/forms/time-input.component';
import type { WcStep } from '@wc/ui/lib/navigation/stepper.component';
import { WcStepper } from '@wc/ui/lib/navigation/stepper.component';
import { WcPageHeader } from '@wc/ui/lib/shell';
import type { WcOption } from '@wc/ui/lib/core/types';
import { firstValueFrom } from 'rxjs';
import { screenById, taskOn } from '../../core/consoles';
import { BidPicker } from './bid-picker.component';
import {
  BID, TIME_ZONES, bidSetupContext, edits, fieldLabel, formatInZone, problemCode, problemText, shows, toDate, toIsoDate, zoneLabel, zonedInstant,
} from './bid-setup-context';

interface SectionDraft {
  key: number;
  code: string;
  name: string;
  owner: string | null;
}

type StepId = 'opportunity' | 'sections' | 'signoff' | 'review';
const STEPS: readonly StepId[] = ['opportunity', 'sections', 'signoff', 'review'];
const PEOPLE = ['productReviewer', 'commercialReviewer', 'finalApprover'] as const;
type PersonField = (typeof PEOPLE)[number];
const PEOPLE_LIST: Record<PersonField, keyof BidSetupPeople> = {
  productReviewer: 'productReviewers', commercialReviewer: 'commercialReviewers', finalApprover: 'finalApprovers',
};

/**
 * DS-BID-01 Bid set-up from the tracker template.
 *
 * Without `?bid=` it is the new-bid form, in four short steps: the opportunity and the deadline in the bank's own time
 * zone (with the person's own time beside it), the sections from the template with an owner each, the three sign-off
 * people, then a check and create. With `?bid=` it is the bid's plan: everyone on the deal team reads what the field
 * policy lets them see; the bid manager changes the deadline, owners and sign-off people in place.
 */
@Component({
  selector: 'ds-bid-setup',
  imports: [
    FormsModule, RouterLink, TranslocoPipe, WcPageHeader, WcButton, WcIconButton, WcBanner, WcSkeleton, WcState, WcStatusChip, WcField, WcInput,
    WcSelect, WcDateInput, WcTimeInput, WcStepper, BidPicker,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './bid-setup.page.html',
  styleUrl: './bid-setup.page.scss',
})
export class BidSetupPage {
  private readonly api = inject(BidSetupApi);
  private readonly router = inject(Router);
  private readonly toast = inject(WcToastService);
  private readonly i18n = inject(TranslocoService);
  protected readonly ctx = bidSetupContext();
  protected readonly screen = screenById(BID.setup);
  protected readonly icons = {
    back: LucideArrowLeft, next: LucideArrowRight, add: LucidePlus, remove: LucideTrash2, edit: LucidePencil, import: LucideFileUp,
    scale: LucideScale, workbench: LucideTable2,
  };
  protected readonly label = (field: string) => fieldLabel(BID.setup, field);
  protected readonly shows = shows;
  protected readonly edits = edits;
  protected readonly zoneLabel = zoneLabel;
  protected readonly PEOPLE = PEOPLE;

  protected readonly canWork = computed(() => this.ctx.modeOn(BID.setup) === 'work');
  /** The new-bid form: only for a person who works set-up. Anyone else with no bid on the address picks one. */
  protected readonly isNew = computed(() => !this.ctx.bid() && this.canWork());
  protected readonly ownRoute = this.ctx.routeOf(BID.setup);
  protected readonly purpose = (this.screen && taskOn(this.screen, this.ctx.personas())?.purpose) ?? '';

  // ------------------------------------------------------------------ new bid

  protected readonly optState = signal<'loading' | 'ready' | 'error' | 'denied'>('loading');
  protected readonly options = signal<BidSetupOptions | null>(null);
  protected readonly people = signal<BidSetupPeople | null>(null);
  protected readonly step = signal<StepId>('opportunity');
  protected readonly opportunity = signal<string | null>(null);
  protected readonly dueDate = signal<Date | null>(null);
  protected readonly dueTime = signal<string | null>('17:00');
  protected readonly timeZone = signal<string | null>(null);
  protected readonly template = signal<string | null>(null);
  protected readonly scale = signal<string | null>(null);
  protected readonly sections = signal<SectionDraft[]>([]);
  protected readonly signers = signal<Record<PersonField, string | null>>({ productReviewer: null, commercialReviewer: null, finalApprover: null });
  protected readonly createError = signal('');
  protected readonly createErrorField = signal<string | null>(null);
  protected readonly busy = signal(false);
  private nextKey = 1;

  protected readonly opp = computed<OpportunityOption | null>(() => this.options()?.opportunities.find((o) => o.ref === this.opportunity()) ?? null);
  protected readonly oppOptions = computed<WcOption<string>[]>(() =>
    (this.options()?.opportunities ?? []).map((o) => ({
      value: o.ref,
      label: `${o.account}: ${o.title}`,
      hint: o.bidRef ? this.i18n.translate('bidSetup.new.hasBid', { ref: o.bidRef }) : `${o.ref} · ${o.stage}`,
    })),
  );
  protected readonly templateOptions = computed<WcOption<string>[]>(() =>
    (this.options()?.templates ?? []).map((t) => ({ value: t.code, label: t.name, hint: t.description })),
  );
  protected readonly scaleOptions = computed<WcOption<string>[]>(() =>
    (this.options()?.scales ?? []).map((s) => ({ value: s.code, label: s.name, hint: s.codes.map((c) => c.code).join(' · ') })),
  );
  protected readonly zoneOptions = computed<WcOption<string>[]>(() => {
    const list = TIME_ZONES.map((z) => ({ value: z.value, label: z.label }));
    const own = this.opp()?.timeZone ?? this.plan()?.timeZone;
    if (own && !list.some((z) => z.value === own)) list.unshift({ value: own, label: zoneLabel(own) });
    return list;
  });
  protected readonly ownerOptions = computed<WcOption<string>[]>(() => this.personOptions(this.people()?.sectionOwners ?? []));
  protected readonly signerOptions = (f: PersonField) => this.personOptions(this.people()?.[PEOPLE_LIST[f]] ?? []);
  protected readonly selectedScale = computed(() => this.options()?.scales.find((s) => s.code === this.scale()) ?? null);
  protected readonly selectedTemplate = computed(() => this.options()?.templates.find((t) => t.code === this.template()) ?? null);

  /** The deadline as an instant, from the bank's date, time and zone; and the person's own reading of it. */
  protected readonly dueInstant = computed(() => {
    const d = toIsoDate(this.dueDate());
    const t = this.dueTime();
    const z = this.timeZone();
    return d && t && z ? zonedInstant(d, t, z) : null;
  });
  protected readonly dueYours = computed(() => {
    const at = this.dueInstant();
    return at ? formatInZone(at) : '';
  });
  protected readonly dueBank = computed(() => {
    const at = this.dueInstant();
    return at ? formatInZone(at, this.timeZone() ?? undefined) : '';
  });
  protected readonly duePast = computed(() => {
    const at = this.dueInstant();
    return !!at && at.getTime() <= Date.now();
  });

  /** What is still missing on each step, as the field's own label (the first gap shows under Next). */
  protected readonly gaps = computed<Record<StepId, string[]>>(() => {
    const opp: string[] = [];
    if (!this.opportunity() || this.opp()?.bidRef) opp.push(this.label('account'));
    if (!this.dueDate()) opp.push(this.i18n.translate('bidSetup.new.dueDate'));
    if (!this.dueTime()) opp.push(this.i18n.translate('bidSetup.new.dueTime'));
    if (!this.timeZone()) opp.push(this.i18n.translate('bidSetup.new.timeZone'));
    if (!this.template()) opp.push(this.label('trackerTemplate'));
    if (!this.scale()) opp.push(this.label('scale'));
    const secs: string[] = [];
    if (!this.sections().length) secs.push(this.i18n.translate('bidSetup.plan.sectionsHeading'));
    for (const s of this.sections()) if (!s.code.trim() || !s.name.trim() || !s.owner) secs.push(s.code.trim() || this.i18n.translate('bidSetup.new.code'));
    const sign: string[] = PEOPLE.filter((f) => !this.signers()[f]).map((f) => this.label(f));
    return { opportunity: opp, sections: secs, signoff: sign, review: [] };
  });

  protected readonly steps = computed<WcStep[]>(() => {
    const at = STEPS.indexOf(this.step());
    return STEPS.map((id, i) => ({
      id,
      label: this.i18n.translate(`bidSetup.new.step.${id}`),
      state: i === at ? 'current' : i < at ? (this.gaps()[id].length ? 'error' : 'complete') : this.reachable(i) ? 'available' : 'locked',
      errorCount: i < at && this.gaps()[id].length ? this.gaps()[id].length : undefined,
    }));
  });

  // ------------------------------------------------------------------ the bid's plan

  protected readonly planState = signal<'loading' | 'ready' | 'error' | 'gone'>('loading');
  protected readonly plan = signal<BidSetup | null>(null);
  protected readonly planError = signal('');
  protected readonly editing = signal(false);
  protected readonly saveError = signal('');
  protected readonly staleNote = signal(false);
  protected readonly ownerEdits = signal<Record<string, string>>({});

  protected readonly canEditPlan = computed(() => {
    const p = this.plan();
    if (!p || p.status !== 'open') return false;
    return ['dueAt', 'sectionOwner', 'productReviewer', 'commercialReviewer', 'finalApprover'].some((f) => edits(p.access, f));
  });
  protected readonly planDueBank = computed(() => {
    const p = this.plan();
    return p?.dueAt ? formatInZone(new Date(p.dueAt), p.timeZone) : '';
  });
  protected readonly planDueYours = computed(() => {
    const p = this.plan();
    return p?.dueAt ? formatInZone(new Date(p.dueAt)) : '';
  });
  protected readonly statusTone = (s: string) => (s === 'open' ? 'info' : s === 'won' ? 'success' : s === 'lost' ? 'error' : 'neutral');
  protected readonly importTone = (s: string) => (s === 'committed' ? 'success' : s === 'none' ? 'neutral' : 'pending');

  constructor() {
    effect(() => {
      const ref = this.ctx.bid();
      untracked(() => (ref ? void this.loadPlan(ref) : this.canWork() ? void this.loadOptions() : undefined));
    });
    // The opportunity sets the bank's time zone; a later change of zone is the person's own.
    effect(() => {
      const o = this.opp();
      if (o?.timeZone) untracked(() => this.timeZone.set(o.timeZone ?? null));
      if (o && !o.bidRef) untracked(() => void this.loadPeople(o.ref));
    });
  }

  // ------------------------------------------------------------------ new bid: data

  protected async loadOptions(): Promise<void> {
    if (!this.canWork()) {
      this.optState.set('denied');
      return;
    }
    this.optState.set('loading');
    try {
      const o = await firstValueFrom(this.api.options());
      this.options.set(o);
      const first = o.templates[0];
      if (first && !this.template()) this.pickTemplate(first.code);
      this.optState.set('ready');
    } catch (e) {
      this.createError.set(problemText(e, ''));
      this.optState.set(problemCode(e)?.startsWith('ACCESS') ? 'denied' : 'error');
    }
  }

  private async loadPeople(oppRef: string): Promise<void> {
    try {
      this.people.set(await firstValueFrom(this.api.people(oppRef)));
    } catch {
      this.people.set({ sectionOwners: [], productReviewers: [], commercialReviewers: [], finalApprovers: [] });
    }
  }

  private personOptions(list: readonly PersonOption[]): WcOption<string>[] {
    return list.map((p) => ({ value: p.login, label: p.name }));
  }

  protected pickOpportunity(ref: string | null): void {
    this.opportunity.set(ref);
    this.createError.set('');
  }

  /** A template sets the sections; owners are proposed from people holding the section's lead role. */
  protected pickTemplate(code: string | null): void {
    this.template.set(code);
    const t = this.options()?.templates.find((x) => x.code === code);
    if (!t) return;
    this.sections.set(t.sections.map((s) => ({ key: this.nextKey++, code: s.code, name: s.name, owner: null })));
  }

  protected patchSection(key: number, patch: Partial<SectionDraft>): void {
    this.sections.update((list) => list.map((s) => (s.key === key ? { ...s, ...patch } : s)));
  }

  protected addSection(): void {
    const used = new Set(this.sections().map((s) => s.code.toUpperCase()));
    let code = 'A';
    for (let i = 0; i < 26 && used.has(code); i++) code = String.fromCharCode(65 + i);
    this.sections.update((list) => [...list, { key: this.nextKey++, code: used.has(code) ? '' : code, name: '', owner: null }]);
    setTimeout(() => document.querySelector<HTMLInputElement>('[data-testid="DS-BID-01__section-name-last"] input, [data-testid="DS-BID-01__section-name-last"]')?.focus(), 30);
  }

  protected removeSection(key: number): void {
    this.sections.update((list) => list.filter((s) => s.key !== key));
  }

  protected setSigner(f: PersonField, login: string | null): void {
    this.signers.update((s) => ({ ...s, [f]: login }));
  }

  protected signerName(f: PersonField): string {
    const login = this.signers()[f];
    return this.people()?.[PEOPLE_LIST[f]].find((p) => p.login === login)?.name ?? '';
  }

  protected ownerName(login: string | null): string {
    return this.people()?.sectionOwners.find((p) => p.login === login)?.name ?? '';
  }

  // ------------------------------------------------------------------ new bid: steps

  private reachable(i: number): boolean {
    return STEPS.slice(0, i).every((id) => !this.gaps()[id].length);
  }

  protected goTo(step: WcStep): void {
    const i = STEPS.indexOf(step.id as StepId);
    if (i >= 0 && (i <= STEPS.indexOf(this.step()) || this.reachable(i))) this.step.set(STEPS[i]);
  }

  protected next(): void {
    const at = STEPS.indexOf(this.step());
    if (this.gaps()[this.step()].length || this.duePast()) return;
    this.step.set(STEPS[Math.min(at + 1, STEPS.length - 1)]);
    this.focusStep();
  }

  protected back(): void {
    this.step.set(STEPS[Math.max(STEPS.indexOf(this.step()) - 1, 0)]);
    this.focusStep();
  }

  private focusStep(): void {
    setTimeout(() => document.querySelector<HTMLElement>('[data-testid="DS-BID-01__step-heading"]')?.focus(), 30);
  }

  protected firstGap(): string {
    const g = this.gaps()[this.step()];
    return g.length ? this.i18n.translate('bidSetup.new.missing', { field: g[0] }) : '';
  }

  protected async create(): Promise<void> {
    if (this.busy()) return;
    const body: NewBid = {
      opportunity: this.opportunity() ?? '',
      dueDate: toIsoDate(this.dueDate()) ?? '',
      dueTime: this.dueTime() ?? '',
      timeZone: this.timeZone() ?? '',
      template: this.template() ?? '',
      scale: this.scale() ?? '',
      sections: this.sections().map((s) => ({ code: s.code.trim(), name: s.name.trim(), owner: s.owner ?? '' })),
      productReviewer: this.signers().productReviewer ?? '',
      commercialReviewer: this.signers().commercialReviewer ?? '',
      finalApprover: this.signers().finalApprover ?? '',
    };
    this.busy.set(true);
    this.createError.set('');
    this.createErrorField.set(null);
    try {
      const bid = await firstValueFrom(this.api.createBid(body));
      this.toast.show({ tone: 'success', message: this.i18n.translate('bidSetup.new.created', { ref: bid.ref }) });
      void this.router.navigate([this.ctx.routeOf(BID.import)], { queryParams: { bid: bid.ref } });
    } catch (e) {
      this.createError.set(problemText(e, this.i18n.translate('bidSetup.loadError')));
      const field = e && typeof e === 'object' && 'fieldErrors' in e ? ((e as { fieldErrors: { field: string }[] }).fieldErrors[0]?.field ?? null) : null;
      this.createErrorField.set(field);
    } finally {
      this.busy.set(false);
    }
  }

  // ------------------------------------------------------------------ the plan

  protected async loadPlan(ref: string): Promise<void> {
    this.planState.set('loading');
    this.editing.set(false);
    try {
      this.plan.set(await firstValueFrom(this.api.setup(ref)));
      this.planState.set('ready');
    } catch (e) {
      this.planError.set(problemText(e, ''));
      const code = problemCode(e);
      this.planState.set(code === 'NOT-FOUND' || code?.startsWith('ACCESS') ? 'gone' : 'error');
    }
  }

  protected async startEdit(): Promise<void> {
    const p = this.plan();
    if (!p?.opportunity) return;
    this.saveError.set('');
    this.staleNote.set(false);
    this.dueDate.set(toDate(p.dueDate));
    this.dueTime.set(p.dueTime ?? null);
    this.timeZone.set(p.timeZone ?? null);
    this.signers.set({
      productReviewer: p.signOff.productReviewer?.login ?? null,
      commercialReviewer: p.signOff.commercialReviewer?.login ?? null,
      finalApprover: p.signOff.finalApprover?.login ?? null,
    });
    this.ownerEdits.set(Object.fromEntries(p.sections.map((s) => [s.code, s.sectionOwner?.login ?? ''])));
    await this.loadPeople(p.opportunity);
    this.editing.set(true);
  }

  protected setOwner(code: string, login: string | null): void {
    this.ownerEdits.update((m) => ({ ...m, [code]: login ?? '' }));
  }

  protected planOwnerOptions(current: PersonOption | undefined): WcOption<string>[] {
    const list = this.ownerOptions();
    return current && !list.some((o) => o.value === current.login) ? [{ value: current.login, label: current.name }, ...list] : list;
  }

  protected planSignerOptions(f: PersonField): WcOption<string>[] {
    const list = this.signerOptions(f);
    const current = this.plan()?.signOff[f];
    return current && !list.some((o) => o.value === current.login) ? [{ value: current.login, label: current.name }, ...list] : list;
  }

  /** Only what changed is sent, so a field the person cannot edit is never in the body. */
  protected async save(): Promise<void> {
    const p = this.plan();
    if (!p || this.busy()) return;
    const body: { -readonly [K in keyof BidSetupChange]: BidSetupChange[K] } = {};
    const d = toIsoDate(this.dueDate());
    if (edits(p.access, 'dueAt') && (d !== p.dueDate || this.dueTime() !== p.dueTime || this.timeZone() !== p.timeZone)) {
      body.dueDate = d ?? '';
      body.dueTime = this.dueTime() ?? '';
      body.timeZone = this.timeZone() ?? '';
    }
    if (edits(p.access, 'sectionOwner')) {
      const changed = p.sections.filter((s) => (this.ownerEdits()[s.code] ?? '') !== (s.sectionOwner?.login ?? '') && this.ownerEdits()[s.code]);
      if (changed.length) body.sections = changed.map((s) => ({ code: s.code, owner: this.ownerEdits()[s.code] }));
    }
    for (const f of PEOPLE) {
      if (edits(p.access, f) && this.signers()[f] && this.signers()[f] !== p.signOff[f]?.login) body[f] = this.signers()[f] ?? undefined;
    }
    if (!Object.keys(body).length) {
      this.editing.set(false);
      return;
    }
    this.busy.set(true);
    this.saveError.set('');
    try {
      const next = await firstValueFrom(this.api.updateSetup(p.ref, p.version, body));
      this.plan.set(next);
      this.editing.set(false);
      this.toast.show({ tone: 'success', message: this.i18n.translate(body.sections && p.lineCount ? 'bidSetup.plan.savedMoved' : 'bidSetup.saved') });
    } catch (e) {
      if (problemCode(e) === 'VERSION-STALE') {
        await this.loadPlan(p.ref);
        this.staleNote.set(true);
      } else {
        this.saveError.set(problemText(e, this.i18n.translate('bidSetup.loadError')));
      }
    } finally {
      this.busy.set(false);
    }
  }

  protected linkTo(screenId: string): string {
    return this.ctx.routeOf(screenId);
  }

  protected opens(screenId: string): boolean {
    return this.ctx.modeOn(screenId) !== null;
  }
}
