/**
 * DEF-001 (11-Dec-2026) regression: every Engage360 studio consumer that used the non-existent prefix /api/deal-studio/v1
 * now resolves its URL through the shared `injectApiUrl` helper (/api/ds/v1, WebConfig.API), and sends the field names
 * the backend controller reads.
 */
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTransloco, TranslocoLoader } from '@jsverse/transloco';
import { EngagementApi } from '@wc/api/lib/domains/engagement/engagement.api';
import { WC_ENVIRONMENT, WC_MARKET, WcEntitlementService } from '@wc/core';
import { WcToastService } from '@wc/ui/lib/feedback/toast.service';
import { asyncScheduler, of, scheduled } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LeadershipPipelinePage } from './engagement/leadership-pipeline.page';
import { OpportunitySignalRadarComponent } from './engagement/opportunity-signal-radar.component';
import { IntakeWizardPage, domainOf } from './pursuit/intake-wizard.page';
import { StudioReviewPage } from './pursuit/studio-review.page';
import { PursuitApi } from '@wc/api/lib/domains/pursuit/pursuit.api';

class InlineTranslocoLoader implements TranslocoLoader {
  getTranslation() {
    return scheduled([{}], asyncScheduler);
  }
}

const settle = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};

function configure(extra: unknown[] = []): HttpTestingController {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideRouter([]),
      provideTransloco({ config: { availableLangs: ['en'], defaultLang: 'en' }, loader: InlineTranslocoLoader }),
      { provide: WC_ENVIRONMENT, useValue: { apiBaseUrl: '', useMockApi: false } },
      { provide: WC_MARKET, useValue: { apiBasePath: '/api/ds/v1' } },
      { provide: WcToastService, useValue: { show: vi.fn() } },
      { provide: WcEntitlementService, useValue: { granted: signal(new Set<string>()) } },
      ...(extra as never[]),
    ],
  });
  return TestBed.inject(HttpTestingController);
}

describe('DEF-001 studio API paths', () => {
  let http: HttpTestingController | undefined;
  afterEach(() => http?.verify());

  it('signal radar lists, validates and converts under /api/ds/v1/signals', async () => {
    http = configure();
    const fixture = TestBed.createComponent(OpportunitySignalRadarComponent);
    http.expectOne({ method: 'GET', url: '/api/ds/v1/signals' }).flush({ items: [] });
    await settle();

    const radar = fixture.componentInstance as unknown as { decide(id: string, d: string): Promise<void>; convert(id: string): Promise<void> };
    const decided = radar.decide('SIG-1', 'VALIDATE');
    const v = http.expectOne('/api/ds/v1/signals/SIG-1/actions/validate');
    expect(v.request.body).toEqual({ decision: 'VALIDATE' });
    v.flush({});
    await settle();
    http.expectOne({ method: 'GET', url: '/api/ds/v1/signals' }).flush({ items: [] });
    await decided;

    const converted = radar.convert('SIG-1');
    http.expectOne({ method: 'POST', url: '/api/ds/v1/signals/SIG-1/actions/convert' }).flush({ id: 'SIG-1', convertedOppRef: 'OPP-SIG-1' });
    await settle();
    http.expectOne({ method: 'GET', url: '/api/ds/v1/signals' }).flush({ items: [] });
    await converted;
  });

  it('leadership page reads /api/ds/v1/leadership/portfolio-health', async () => {
    const pipeline = { stages: [], engagement: [], alerts: [], activeRooms: 0 };
    http = configure([{ provide: EngagementApi, useValue: { getLeadershipPipeline: () => of(pipeline) } }]);
    TestBed.createComponent(LeadershipPipelinePage);
    await settle();
    http.expectOne({ method: 'GET', url: '/api/ds/v1/leadership/portfolio-health' })
      .flush({ kpis: { activePursuits: 1, awaitingAction: 0, upcomingMilestones: 2, coverageGaps: 0 }, pursuitHealth: [], attentionNeeded: [], teamAllocation: [] });
    await settle();
  });

  it('quick pursuit posts the controller field names and maps its response', async () => {
    http = configure();
    const fixture = TestBed.createComponent(IntakeWizardPage);
    const page = fixture.componentInstance as unknown as {
      accountName: { set(v: string): void }; websiteUrl: { set(v: string): void }; productLine: { set(v: string): void };
      launchQuickPursuit(): Promise<void>; quickResult(): unknown;
    };
    page.accountName.set('Bank Danamon Indonesia');
    page.websiteUrl.set('https://www.danamon.co.id/en');
    page.productLine.set('Intellect Wealth');
    const done = page.launchQuickPursuit();

    const req = http.expectOne({ method: 'POST', url: '/api/ds/v1/pursuit/quick-pursuit' });
    expect(req.request.body).toEqual({ organisationName: 'Bank Danamon Indonesia', domain: 'www.danamon.co.id', products: ['Intellect Wealth'] });
    req.flush({
      organisation: { ref: 'ORG-1A2B3C4D', displayName: 'Bank Danamon Indonesia' },
      reusedExistingOrganisation: true,
      queuedAiJobs: [{ ref: 'AIJ-1' }, { ref: 'AIJ-2' }],
      recommendedMicrosite: { template: { name: 'Executive Transformation Proposal (8 Sections)' } },
    });
    await done;
    expect(page.quickResult()).toEqual({
      organisationRef: 'ORG-1A2B3C4D',
      organisationName: 'Bank Danamon Indonesia',
      reusedOrganisation: true,
      aiJobRefs: ['AIJ-1', 'AIJ-2'],
      templateName: 'Executive Transformation Proposal (8 Sections)',
    });
  });

  it('studio review composes the editorial under /api/ds/v1/rooms with the controller templateCode', async () => {
    // DEF-001: the old call posted templateId 'TPL-TRANSFORMATION-8' to /api/deal-studio/v1; the controller reads templateCode.
    const record = { id: 'ROOM-7001', version: 1, sections: [], documents: [] };
    http = configure([{ provide: PursuitApi, useValue: { listMicrosites: () => of({ items: [record] }) } }]);
    const fixture = TestBed.createComponent(StudioReviewPage);
    await settle();
    const page = fixture.componentInstance as unknown as { composeEditorial(): Promise<void> };
    const done = page.composeEditorial();
    const req = http.expectOne({ method: 'POST', url: '/api/ds/v1/rooms/ROOM-7001/compose-editorial' });
    expect(req.request.body).toEqual({ templateCode: 'EXECUTIVE_TRANSFORMATION' });
    req.flush({ roomId: 'ROOM-7001', templateCode: 'EXECUTIVE_TRANSFORMATION', sections: [] });
    await done;
  });

  it('domainOf takes the host of a typed website', () => {
    expect(domainOf('https://www.bank.co.id/en')).toBe('www.bank.co.id');
    expect(domainOf('bank.example')).toBe('bank.example');
    expect(domainOf('   ')).toBeNull();
  });
});
