import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { PursuitApi } from '@wc/api/lib/domains/pursuit/pursuit.api';
import { IdempotentAction, injectApiUrl } from '@wc/api/lib/common/api-base';
import type { BrandExtraction, EngagementType } from '@wc/api/lib/domains/pursuit/pursuit.models';
import { PURSUIT_TEMPLATES } from '@wc/api/lib/domains/pursuit/pursuit.seed';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcToastService } from '@wc/ui/lib/feedback/toast.service';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { firstValueFrom } from 'rxjs';
import { PURSUIT, problemText, pursuitContext } from './pursuit-context';

/**
 * DEF-001 (11-Dec-2026): the response of POST /pursuit/quick-pursuit as QuickPursuitAndComposerController.createQuickPursuit
 * returns it. Only the fields this page shows are typed.
 */
interface QuickPursuitResponse {
  readonly organisation?: { readonly ref?: string; readonly displayName?: string } | null;
  readonly reusedExistingOrganisation?: boolean;
  readonly queuedAiJobs?: readonly { readonly ref?: string }[];
  readonly recommendedMicrosite?: { readonly template?: { readonly name?: string } | null } | null;
}

/** What the Quick Pursuit confirmation line shows, mapped from QuickPursuitResponse. */
export interface QuickPursuitResult {
  readonly organisationRef: string;
  readonly organisationName: string;
  readonly reusedOrganisation: boolean;
  readonly aiJobRefs: readonly string[];
  readonly templateName: string;
}

/** Host name of a website the user typed ("https://www.bank.co.id/en" -> "www.bank.co.id"); null when blank or not a URL. */
export function domainOf(website: string): string | null {
  const raw = website.trim();
  if (!raw) return null;
  try {
    return new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`).hostname.toLowerCase() || null;
  } catch {
    return null;
  }
}

@Component({
  selector: 'ds-intake-wizard',
  imports: [FormsModule, TranslocoPipe, WcPageHeader, WcButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['./pursuit.scss'],
  templateUrl: './intake-wizard.page.html',
})
export class IntakeWizardPage {
  private readonly api = inject(PursuitApi);
  private readonly http = inject(HttpClient);
  /**
   * DEF-001 (11-Dec-2026): Quick Pursuit posted to the hard-coded prefix /api/deal-studio/v1, which no controller serves
   * (QuickPursuitAndComposerController is under WebConfig.API = /api/ds/v1). The URL now comes from the shared
   * `injectApiUrl` helper, so it follows APP_MARKET.apiBasePath and carries the bearer token.
   */
  private readonly pursuitUrl = injectApiUrl('pursuit');
  private readonly router = inject(Router);
  private readonly toast = inject(WcToastService);
  private readonly i18n = inject(TranslocoService);
  private readonly createAction = new IdempotentAction();
  protected readonly ctx = pursuitContext();
  protected readonly templates = PURSUIT_TEMPLATES;

  protected readonly quickMode = signal(true);
  protected readonly quickRegion = signal('APAC');
  protected readonly quickResult = signal<QuickPursuitResult | null>(null);

  protected readonly step = signal<1 | 2 | 3>(1);
  protected readonly accountName = signal('');
  protected readonly websiteUrl = signal('');
  protected readonly primaryColor = signal('#1D4A33');
  protected readonly accentColor = signal('#BF9659');
  protected readonly extracted = signal<BrandExtraction | null>(null);
  protected readonly productLine = signal('Intellect Wealth');
  protected readonly engagementType = signal<EngagementType>('new-logo');
  protected readonly templateId = signal<string>(PURSUIT_TEMPLATES[0].id);
  protected readonly expiryDays = signal(45);
  protected readonly rfpFileName = signal('');
  protected readonly notes = signal('');
  protected readonly busy = signal(false);

  protected readonly monogram = computed(() => {
    const ext = this.extracted();
    if (ext) return ext.monogram;
    const words = this.accountName().trim().split(/\s+/).filter(Boolean);
    if (words.length >= 2) return `${words[0][0]}${words[1][0]}`.toUpperCase();
    return (this.accountName().trim().slice(0, 2) || 'IB').toUpperCase();
  });

  protected readonly selectedTemplate = computed(() => this.templates.find((t) => t.id === this.templateId()) ?? this.templates[0]);

  protected readonly canNextStep1 = computed(() => this.accountName().trim().length >= 2 && this.websiteUrl().trim().length >= 4);

  protected async extractBrand(): Promise<void> {
    if (!this.canNextStep1() || this.busy()) return;
    this.busy.set(true);
    try {
      const res = await firstValueFrom(this.api.extractBrand(this.accountName(), this.websiteUrl()));
      this.extracted.set(res);
      this.primaryColor.set(res.primaryColor);
      this.accentColor.set(res.accentColor);
    } catch (e) {
      this.toast.show({ tone: 'error', message: problemText(e, this.i18n.translate('pursuit.intake.failed')) });
    } finally {
      this.busy.set(false);
    }
  }

  protected selectTemplate(id: string): void {
    this.templateId.set(id);
    const tpl = this.templates.find((t) => t.id === id);
    if (tpl) this.productLine.set(tpl.productLine);
  }

  protected async launchQuickPursuit(): Promise<void> {
    if (this.busy() || this.accountName().trim().length < 2) return;
    this.busy.set(true);
    try {
      // DEF-001 (11-Dec-2026): the body used names the controller does not read (prospectName, websiteUrl, productLine,
      // region, triggerAiResearch), so the required organisationName was always missing and every call was refused with
      // VAL_REQ. It now sends the controller's own names: organisationName, domain (host of the website, used for the
      // organisation de-duplication) and products. The controller has no region field (countryCode is an ISO country,
      // defaulting to GB), so the region choice is not sent; it is reported as an open item rather than guessed here.
      const products = this.productLine().trim() ? [this.productLine().trim()] : [];
      const res = await firstValueFrom(
        this.http.post<QuickPursuitResponse>(this.pursuitUrl('quick-pursuit'), {
          organisationName: this.accountName().trim(),
          domain: domainOf(this.websiteUrl()) ?? undefined,
          products,
        }),
      );
      // DEF-001: the page read opportunityRef / roomId / aiJobIds, none of which the controller returns. Map what it does
      // return (organisation, reuse flag, queued AI jobs, recommended template) instead of showing "linked"/"created".
      this.quickResult.set({
        organisationRef: res.organisation?.ref ?? '',
        organisationName: res.organisation?.displayName ?? this.accountName().trim(),
        reusedOrganisation: !!res.reusedExistingOrganisation,
        aiJobRefs: (res.queuedAiJobs ?? []).map((j) => j.ref ?? '').filter((r) => !!r),
        templateName: res.recommendedMicrosite?.template?.name ?? '',
      });
      this.toast.show({ tone: 'success', message: `Quick Pursuit created for ${this.accountName().trim()} with AI research queued.` });
    } catch (e) {
      this.toast.show({ tone: 'error', message: problemText(e, this.i18n.translate('pursuit.intake.failed')) });
    } finally {
      this.busy.set(false);
    }
  }

  protected async generate(): Promise<void> {
    if (this.busy() || !this.canNextStep1()) return;
    this.busy.set(true);
    try {
      const body = {
        accountName: this.accountName().trim(),
        websiteUrl: this.websiteUrl().trim(),
        productLine: this.productLine(),
        engagementType: this.engagementType(),
        templateId: this.templateId(),
        expiryDays: this.expiryDays(),
        rfpFileName: this.rfpFileName().trim() || undefined,
        notes: this.notes().trim() || undefined,
        primaryColor: this.primaryColor(),
        accentColor: this.accentColor(),
      };
      const created = await firstValueFrom(this.api.createMicrosite(body, this.createAction.key(body)));
      this.createAction.done();
      this.toast.show({ tone: 'success', message: this.i18n.translate('pursuit.intake.createdToast', { name: created.accountName }) });
      void this.router.navigate([this.ctx.routeOf(PURSUIT.review)], { queryParams: { room: created.id } });
    } catch (e) {
      this.toast.show({ tone: 'error', message: problemText(e, this.i18n.translate('pursuit.intake.failed')) });
    } finally {
      this.busy.set(false);
    }
  }
}
