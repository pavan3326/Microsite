import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { LucideArrowLeft, LucideTable2 } from '@lucide/angular';
import { BidSetupApi } from '@wc/api/lib/domains/bid-setup/bid-setup.api';
import type { MoneyRule, ScaleMapping, ScaleMappingChange } from '@wc/api/lib/domains/bid-setup/bid-setup.models';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcStatusChip } from '@wc/ui/lib/data/status-chip.component';
import { WcBanner, WcSkeleton, WcState, WcToastService } from '@wc/ui/lib/feedback';
import { WcField, WcInput, WcSelect } from '@wc/ui/lib/forms';
import { formatMoney } from '@wc/ui/lib/format/format';
import { WcPageHeader } from '@wc/ui/lib/shell';
import type { WcOption } from '@wc/ui/lib/core/types';
import { firstValueFrom } from 'rxjs';
import { screenById, taskOn } from '../../core/consoles';
import { BidPicker } from './bid-picker.component';
import { BID, bidSetupContext, edits, fieldLabel, problemCode, problemText, shows } from './bid-setup-context';

const RULES: readonly MoneyRule[] = ['priced', 'dated', 'free', 'none'];

/**
 * DS-BID-03 Scale mapping for the bid. Two tables, side by side when wide and stacked on a phone: our six fits with
 * the bank's code for each (the functional lead edits), and the bank's codes with their score and money rule
 * (commercial edits the rule). The scale starts as the library's; the first save makes this bid's own copy, which the
 * page says plainly. Only changed parts are sent, so a person never sends a field they cannot edit.
 */
@Component({
  selector: 'ds-scale-mapping',
  imports: [FormsModule, RouterLink, TranslocoPipe, WcField, WcInput, WcPageHeader, WcButton, WcBanner, WcSkeleton, WcState, WcStatusChip, WcSelect, BidPicker],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './scale-mapping.page.html',
  styleUrl: './scale-mapping.page.scss',
})
export class ScaleMappingPage {
  private readonly api = inject(BidSetupApi);
  private readonly toast = inject(WcToastService);
  private readonly i18n = inject(TranslocoService);
  protected readonly ctx = bidSetupContext();
  protected readonly screen = screenById(BID.scale);
  /** With no bid on the address: this screen's own route, and what the person comes here to do, for the bid picker. */
  protected readonly ownRoute = this.ctx.routeOf(BID.scale);
  protected readonly purpose = (this.screen && taskOn(this.screen, this.ctx.personas())?.purpose) ?? '';
  protected readonly icons = { back: LucideArrowLeft, workbench: LucideTable2 };
  protected readonly label = (field: string) => fieldLabel(BID.scale, field);
  protected readonly shows = shows;
  protected readonly edits = edits;

  protected readonly state = signal<'loading' | 'ready' | 'error' | 'gone'>('loading');
  protected readonly error = signal('');
  protected readonly scale = signal<ScaleMapping | null>(null);
  protected readonly fits = signal<Record<string, string | null>>({});
  protected readonly rules = signal<Record<string, MoneyRule>>({});
  protected readonly busy = signal(false);
  protected readonly saveError = signal('');
  protected readonly staleNote = signal(false);

  protected readonly codeOptions = computed<WcOption<string>[]>(() =>
    (this.scale()?.codes ?? []).map((c) => ({ value: c.code, label: `${c.code}: ${c.label}` })),
  );
  protected readonly ruleOptions = computed<WcOption<MoneyRule>[]>(() =>
    RULES.map((r) => ({ value: r, label: this.i18n.translate(`bidSetup.scale.rule.${r}`), hint: this.i18n.translate(`bidSetup.scale.ruleHint.${r}`) })),
  );
  protected readonly fitsDirty = computed(() => (this.scale()?.fits ?? []).some((f) => (this.fits()[f.fit] ?? null) !== (f.code ?? null)));
  protected readonly rulesDirty = computed(() => (this.scale()?.codes ?? []).some((c) => c.moneyRule !== undefined && this.rules()[c.code] !== c.moneyRule));
  // 10 Dec 2026: the bid's blended day rate, set by commercial (DS-BID-03 "Day rate").
  protected readonly rate = signal('');
  protected readonly ccy = signal('');
  protected readonly rateDirty = computed(() => {
    const d = this.scale()?.dayRate;
    if (!edits(this.scale()?.access, 'dayRate')) return false;
    return this.rate().trim() !== (d ? String(d.amount) : '') || this.ccy().trim().toUpperCase() !== (d?.currency ?? '');
  });
  protected readonly rateText = computed(() => {
    const d = this.scale()?.dayRate;
    return d ? this.i18n.translate('bidSetup.scale.ratePerDay', { money: formatMoney(d.amount, { currency: d.currency }) }) : '';
  });
  protected readonly dirty = computed(() => this.fitsDirty() || this.rulesDirty() || this.rateDirty());
  /** What the idle save bar says, by what this person may change. */
  protected readonly idleHint = computed(() => {
    const a = this.scale()?.access;
    const fits = edits(a, 'bankCodeForEachOfOurFits');
    const rules = edits(a, 'moneyRulePerCode');
    if (!fits && rules && edits(a, 'dayRate')) return 'bidSetup.scale.noChangesRate';
    return fits && rules ? 'bidSetup.scale.noChanges' : fits ? 'bidSetup.scale.noChangesFits' : 'bidSetup.scale.noChangesRules';
  });
  protected readonly canEdit = computed(() => ['bankCodeForEachOfOurFits', 'moneyRulePerCode', 'dayRate'].some((k) => edits(this.scale()?.access, k)));
  protected readonly missingFit = computed(() => (this.scale()?.fits ?? []).find((f) => !this.fits()[f.fit])?.fit ?? null);
  protected readonly saveBlock = computed(() => {
    if (this.fitsDirty() && this.missingFit()) return this.i18n.translate('bidSetup.scale.pickCode', { fit: this.missingFit() });
    if (this.rateDirty()) {
      const n = Number(this.rate());
      if (!this.rate().trim() || !Number.isFinite(n) || n <= 0 || n >= 1_000_000 || Math.round(n * 100) !== n * 100) return this.i18n.translate('bidSetup.scale.rateBad');
      if (!/^[A-Za-z]{3}$/.test(this.ccy().trim())) return this.i18n.translate('bidSetup.scale.rateBadCcy');
    }
    return '';
  });

  constructor() {
    effect(() => {
      const ref = this.ctx.bid();
      untracked(() => (ref ? void this.load(ref) : this.state.set('gone')));
    });
  }

  protected async load(ref: string): Promise<void> {
    this.state.set('loading');
    try {
      this.use(await firstValueFrom(this.api.scaleMapping(ref)));
      this.state.set('ready');
    } catch (e) {
      this.error.set(problemText(e, ''));
      const code = problemCode(e);
      this.state.set(code === 'NOT-FOUND' || code?.startsWith('ACCESS') ? 'gone' : 'error');
    }
  }

  private use(s: ScaleMapping): void {
    this.scale.set(s);
    this.fits.set(Object.fromEntries((s.fits ?? []).map((f) => [f.fit, f.code ?? null])));
    this.rules.set(Object.fromEntries(s.codes.filter((c) => c.moneyRule).map((c) => [c.code, c.moneyRule!])));
    this.rate.set(s.dayRate ? String(s.dayRate.amount) : '');
    this.ccy.set(s.dayRate?.currency ?? '');
  }

  protected setFit(fit: string, code: string | null): void {
    this.fits.update((m) => ({ ...m, [fit]: code }));
  }

  protected setRule(code: string, rule: MoneyRule | null): void {
    if (rule) this.rules.update((m) => ({ ...m, [code]: rule }));
  }

  protected reset(): void {
    const s = this.scale();
    if (s) this.use(s);
  }

  protected async save(): Promise<void> {
    const s = this.scale();
    if (!s || this.busy() || this.saveBlock()) return;
    const body: { -readonly [K in keyof ScaleMappingChange]: ScaleMappingChange[K] } = {};
    if (this.fitsDirty() && edits(s.access, 'bankCodeForEachOfOurFits')) {
      body.fits = Object.fromEntries(Object.entries(this.fits()).map(([k, v]) => [k, v ?? '']));
    }
    if (this.rulesDirty() && edits(s.access, 'moneyRulePerCode')) {
      body.moneyRules = Object.fromEntries(s.codes.filter((c) => this.rules()[c.code] !== c.moneyRule).map((c) => [c.code, this.rules()[c.code]]));
    }
    if (this.rateDirty() && edits(s.access, 'dayRate')) {
      body.dayRate = { amount: Number(this.rate()), currency: this.ccy().trim().toUpperCase() };
    }
    if (!body.fits && !body.moneyRules && !body.dayRate) return;
    this.busy.set(true);
    this.saveError.set('');
    this.staleNote.set(false);
    try {
      this.use(await firstValueFrom(this.api.updateScaleMapping(s.bidRef, s.version, body)));
      this.toast.show({ tone: 'success', message: this.i18n.translate(body.fits ? 'bidSetup.scale.savedFits' : body.moneyRules ? 'bidSetup.scale.savedRules' : 'bidSetup.scale.savedRate') });
    } catch (e) {
      if (problemCode(e) === 'VERSION-STALE') {
        await this.load(s.bidRef);
        this.staleNote.set(true);
      } else {
        this.saveError.set(problemText(e, this.i18n.translate('bidSetup.loadError')));
      }
    } finally {
      this.busy.set(false);
    }
  }

  protected ruleTone(r: MoneyRule | undefined): 'info' | 'warning' | 'pending' | 'neutral' {
    return r === 'priced' ? 'info' : r === 'dated' ? 'pending' : r === 'free' ? 'warning' : 'neutral';
  }

  protected codeLabel(code: string | null | undefined): string {
    return this.scale()?.codes.find((c) => c.code === code)?.label ?? '';
  }

  protected linkTo(screenId: string): string {
    return this.ctx.routeOf(screenId);
  }

  protected opens(screenId: string): boolean {
    return this.ctx.modeOn(screenId) !== null;
  }
}
