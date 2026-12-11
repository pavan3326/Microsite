import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { SpineApi } from '@wc/api/lib/domains/spine/spine.api';
import type {
  SpineChangeImpact,
  SpineKnowledgeFact,
  SpineOpportunityContext,
  SpineProductMapping,
} from '@wc/api/lib/domains/spine/spine.models';
import { WcToastService } from '@wc/ui/lib/feedback/toast.service';
import { OpportunityContextBar } from './opportunity-context-bar.component';

function createSharedSpineStub() {
  let nextProductId = 10;
  let nextImpactId = 100;

  let products: SpineProductMapping[] = [
    {
      id: 1,
      oppRef: 'OPP-2027-014',
      productCode: 'EMACH_WEALTH',
      productName: 'eMACH.ai Wealth',
      candidateVersion: 'R26.3',
      assocRole: 'PRIMARY',
      scopeStatus: 'CONFIRMED',
      version: 1,
    },
  ];

  let facts: SpineKnowledgeFact[] = [
    {
      id: 11,
      ref: 'FCT-AH-001',
      scope: 'ORGANISATION',
      category: 'REGULATORY',
      statement: 'FCA MiFID II ex-post costs and charges reporting is mandatory.',
      factKind: 'OBSERVED',
      sourceRef: 'FCA COBS 6.1ZA',
      status: 'VERIFIED',
      visibility: 'INTERNAL',
      version: 1,
    },
  ];

  let impacts: SpineChangeImpact[] = [];

  const snapshot = (): SpineOpportunityContext => ({
    opportunity: {
      ref: 'OPP-2027-014',
      accountName: 'Ashcombe & Hale Private Bank',
      stage: 'P3',
      outcome: 'open',
      ownerName: 'Priya Menon',
    },
    organisation: {
      id: 1,
      ref: 'ORG-AH-2027',
      legalName: 'Ashcombe & Hale Private Bank Ltd',
      displayName: 'Ashcombe & Hale Private Bank',
      status: 'ACTIVE',
      version: 1,
    },
    products: [...products],
    stakeholders: [
      {
        id: 1,
        oppRef: 'OPP-2027-014',
        contactId: 1,
        contactRef: 'CON-AH-001',
        fullName: 'Jonathan Reeve',
        pursuitRole: 'SPONSOR',
        authorityStatus: 'CONFIRMED',
        invitationState: 'ACTIVE',
        version: 1,
      },
    ],
    linkedRooms: [{ roomRef: 'ROOM-1001', title: 'Wealth platform replacement', status: 'LIVE' }],
    linkedBids: [{ bidRef: 'BID-2027-001', title: 'Wealth platform replacement', stage: 'P3' }],
    facts: [...facts],
    impacts: [...impacts],
    openImpactCount: impacts.filter((i) => i.status === 'OPEN').length,
  });

  const api = {
    getOpportunityContext: vi.fn((_oppRef: string) => of(snapshot())),
    addOpportunityProduct: vi.fn((oppRef: string, body: { productCode: string; productName: string; assocRole: SpineProductMapping['assocRole'] }) => {
      const added: SpineProductMapping = {
        id: ++nextProductId,
        oppRef,
        productCode: body.productCode,
        productName: body.productName,
        assocRole: body.assocRole,
        scopeStatus: 'CANDIDATE',
        version: 1,
      };
      products = [...products, added];
      impacts = [
        {
          id: ++nextImpactId,
          oppRef,
          eventType: 'OpportunityProductChanged',
          summary: `Product ${body.productName} (${body.assocRole}) added; review team, requirement fitment, pricing, and room drafts.`,
          status: 'OPEN',
        },
        ...impacts,
      ];
      return of(added);
    }),
    reviewFact: vi.fn((oppRef: string, factId: number, _version: number, body: { status?: SpineKnowledgeFact['status'] }) => {
      const target = facts.find((f) => f.id === factId)!;
      const updated: SpineKnowledgeFact = {
        ...target,
        status: body.status ?? target.status,
        version: target.version + 1,
      };
      facts = facts.map((f) => (f.id === factId ? updated : f));
      if (updated.status === 'DISPUTED') {
        impacts = [
          {
            id: ++nextImpactId,
            oppRef,
            eventType: 'FactStatusChanged',
            summary: `Knowledge Book fact ${updated.ref} marked DISPUTED; review dependent claims and fitment.`,
            status: 'OPEN',
          },
          ...impacts,
        ];
      }
      return of(updated);
    }),
    resolveImpact: vi.fn((_oppRef: string, impactId: number, status: 'REVIEWED' | 'RESOLVED' = 'RESOLVED') => {
      impacts = impacts.map((imp) => (imp.id === impactId ? { ...imp, status } : imp));
      return of(impacts.find((imp) => imp.id === impactId));
    }),
  };

  return api;
}

async function flushMicrotasks(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

describe('OpportunityContextBar (unified pursuit spine across modules)', () => {
  it('displays canonical organisation, mapped products, and surfaces impact banners across modules when adding a product or disputing a fact', async () => {
    TestBed.resetTestingModule();
    const spineStub = createSharedSpineStub();
    const toastStub = { show: vi.fn() };

    TestBed.configureTestingModule({
      imports: [OpportunityContextBar],
      providers: [
        { provide: SpineApi, useValue: spineStub },
        { provide: WcToastService, useValue: toastStub },
      ],
    });

    // 1. Mount Opportunity module context bar
    const opportunityFixture = TestBed.createComponent(OpportunityContextBar);
    opportunityFixture.componentRef.setInput('oppRef', 'OPP-2027-014');
    opportunityFixture.detectChanges();
    await flushMicrotasks();
    opportunityFixture.detectChanges();

    const oppEl: HTMLElement = opportunityFixture.nativeElement;
    expect(oppEl.querySelector('[data-testid="DS-SPINE-ORG"]')?.textContent).toContain('Ashcombe & Hale Private Bank (ORG-AH-2027)');
    expect(oppEl.querySelector('[data-testid="DS-SPINE-PRODUCT"]')?.textContent).toContain('eMACH.ai Wealth · PRIMARY');
    expect(oppEl.querySelector('[data-testid="DS-SPINE-IMPACTS"]')).toBeNull();

    // 2. Sales adds a second product from the Opportunity banner
    oppEl.querySelector<HTMLButtonElement>('[data-testid="DS-SPINE-TOGGLE"]')!.click();
    opportunityFixture.detectChanges();

    const productInput = oppEl.querySelector<HTMLInputElement>('[data-testid="DS-SPINE-PRODUCT-NAME"]')!;
    productInput.value = 'eMACH.ai Digital Engagement';
    productInput.dispatchEvent(new Event('input'));
    opportunityFixture.detectChanges();

    oppEl.querySelector<HTMLButtonElement>('[data-testid="DS-SPINE-PRODUCT-ADD"]')!.click();
    await flushMicrotasks();
    opportunityFixture.detectChanges();

    expect(spineStub.addOpportunityProduct).toHaveBeenCalledTimes(1);
    expect(oppEl.querySelector('[data-testid="DS-SPINE-IMPACTS"]')?.textContent).toContain('1 open change impact(s)');

    // 3. Presales opens the Workbench module -> immediately sees the open change-impact banner
    const workbenchFixture = TestBed.createComponent(OpportunityContextBar);
    workbenchFixture.componentRef.setInput('oppRef', 'OPP-2027-014');
    workbenchFixture.detectChanges();
    await flushMicrotasks();
    workbenchFixture.detectChanges();

    const wbEl: HTMLElement = workbenchFixture.nativeElement;
    expect(wbEl.querySelector('[data-testid="DS-SPINE-IMPACTS"]')?.textContent).toContain('1 open change impact(s)');
    expect(wbEl.querySelector('[data-testid="DS-SPINE-IMPACT-BANNER"]')?.textContent).toContain('eMACH.ai Digital Engagement');

    // 4. Presales disputes a Knowledge Book fact from the Workbench banner -> open impact count increases to 2
    wbEl.querySelector<HTMLButtonElement>('[data-testid="DS-SPINE-IMPACT-REVIEW-OPEN"]')!.click();
    workbenchFixture.detectChanges();

    wbEl.querySelector<HTMLButtonElement>('[data-testid="DS-SPINE-FACT-DISPUTE"]')!.click();
    await flushMicrotasks();
    workbenchFixture.detectChanges();

    expect(spineStub.reviewFact).toHaveBeenCalledWith('OPP-2027-014', 11, 1, { status: 'DISPUTED' });
    expect(wbEl.querySelector('[data-testid="DS-SPINE-IMPACTS"]')?.textContent).toContain('2 open change impact(s)');

    // 5. Commercial opens the Proposal module -> sees both open impacts and resolves them
    const proposalFixture = TestBed.createComponent(OpportunityContextBar);
    proposalFixture.componentRef.setInput('oppRef', 'OPP-2027-014');
    proposalFixture.detectChanges();
    await flushMicrotasks();
    proposalFixture.detectChanges();

    const propEl: HTMLElement = proposalFixture.nativeElement;
    expect(propEl.querySelector('[data-testid="DS-SPINE-IMPACTS"]')?.textContent).toContain('2 open change impact(s)');
    expect(propEl.querySelector('[data-testid="DS-SPINE-IMPACT-BANNER"]')?.textContent).toContain('FCT-AH-001');

    // Resolve first impact inline from collapsed banner
    propEl.querySelector<HTMLButtonElement>('[data-testid="DS-SPINE-IMPACT-QUICK-RESOLVE"]')!.click();
    await flushMicrotasks();
    proposalFixture.detectChanges();
    expect(propEl.querySelector('[data-testid="DS-SPINE-IMPACTS"]')?.textContent).toContain('1 open change impact(s)');

    // Expand and resolve remaining impact
    propEl.querySelector<HTMLButtonElement>('[data-testid="DS-SPINE-IMPACTS"]')!.click();
    proposalFixture.detectChanges();
    propEl.querySelector<HTMLButtonElement>('[data-testid="DS-SPINE-IMPACT-RESOLVE"]')!.click();
    await flushMicrotasks();
    proposalFixture.detectChanges();

    expect(propEl.querySelector('[data-testid="DS-SPINE-IMPACTS"]')).toBeNull();
    expect(propEl.querySelector('[data-testid="DS-SPINE-IMPACT-BANNER"]')).toBeNull();
  });
});
