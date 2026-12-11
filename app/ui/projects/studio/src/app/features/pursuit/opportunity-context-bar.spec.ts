import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '@wc/core';
import { SpineApi } from '@wc/api/lib/domains/spine/spine.api';
import type {
  SpineChangeImpact,
  SpineKnowledgeFact,
  SpineOpportunityContext,
  SpineProductMapping,
  SpineStakeholder,
} from '@wc/api/lib/domains/spine/spine.models';
import { WcToastService } from '@wc/ui/lib/feedback/toast.service';
import { OpportunityContextBar } from './opportunity-context-bar.component';

function createSharedSpineStub(opts?: {
  initialProducts?: SpineProductMapping[];
  initialStakeholders?: SpineStakeholder[];
}) {
  let nextProductId = 10;
  let nextImpactId = 100;

  let products: SpineProductMapping[] = opts?.initialProducts ?? [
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

  let stakeholders: SpineStakeholder[] = opts?.initialStakeholders ?? [
    {
      id: 1,
      oppRef: 'OPP-2027-014',
      contactId: 1,
      contactRef: 'CON-AH-001',
      fullName: 'Jonathan Reeve',
      jobTitle: 'Head of Wealth',
      pursuitRole: 'SPONSOR',
      authorityStatus: 'CONFIRMED',
      invitationState: 'ACTIVE',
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
    stakeholders: [...stakeholders],
    linkedRooms: [{ roomRef: 'ROOM-1001', title: 'Wealth platform replacement', status: 'LIVE' }],
    linkedBids: [{ bidRef: 'BID-2027-001', title: 'Wealth platform replacement', stage: 'P3' }],
    facts: [...facts],
    impacts: [...impacts],
    openImpactCount: impacts.filter((i) => i.status === 'OPEN').length,
  });

  const api = {
    getOpportunityContext: vi.fn(() => of(snapshot())),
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
    updateOpportunityProduct: vi.fn(
      (
        oppRef: string,
        oppProductId: number,
        expectedVersion: number,
        body: {
          assocRole?: SpineProductMapping['assocRole'];
          scopeStatus?: SpineProductMapping['scopeStatus'];
          justification?: string | null;
        },
      ) => {
        const target = products.find((p) => p.id === oppProductId)!;
        if (target.version !== expectedVersion) {
          return throwError(
            () =>
              new ApiError({
                status: 412,
                title: 'Precondition Failed',
                detail: 'This product mapping was updated by someone else. Refresh and retry.',
                fieldErrors: [{ field: '', code: 'VERSION-STALE', message: 'This product mapping was updated by someone else. Refresh and retry.' }],
              }),
          );
        }
        const nextRole = body.assocRole ?? target.assocRole;
        const nextScope = body.scopeStatus ?? target.scopeStatus;
        if (nextRole === 'PRIMARY' && target.assocRole !== 'PRIMARY') {
          products = products.map((p) =>
            p.assocRole === 'PRIMARY' ? { ...p, assocRole: 'SECONDARY', version: p.version + 1 } : p,
          );
        }
        const updated: SpineProductMapping = {
          ...target,
          assocRole: nextRole,
          scopeStatus: nextScope,
          justification: body.justification !== undefined ? body.justification : target.justification,
          version: target.version + 1,
        };
        products = products.map((p) => (p.id === oppProductId ? updated : p));
        impacts = [
          {
            id: ++nextImpactId,
            oppRef,
            eventType: 'OpportunityProductChanged',
            summary: `Product ${updated.productName} updated to ${updated.assocRole}/${updated.scopeStatus}.`,
            status: 'OPEN',
          },
          ...impacts,
        ];
        return of(updated);
      },
    ),
    updateStakeholder: vi.fn(
      (
        oppRef: string,
        stakeholderId: number,
        expectedVersion: number,
        body: {
          pursuitRole?: string;
          authorityStatus?: SpineStakeholder['authorityStatus'];
        },
      ) => {
        const target = stakeholders.find((s) => s.id === stakeholderId)!;
        if (target.version !== expectedVersion) {
          return throwError(
            () =>
              new ApiError({
                status: 412,
                title: 'Precondition Failed',
                detail: 'This stakeholder record was updated by someone else. Refresh and retry.',
                fieldErrors: [{ field: '', code: 'VERSION-STALE', message: 'This stakeholder record was updated by someone else. Refresh and retry.' }],
              }),
          );
        }
        const updated: SpineStakeholder = {
          ...target,
          pursuitRole: body.pursuitRole ?? target.pursuitRole,
          authorityStatus: body.authorityStatus ?? target.authorityStatus,
          version: target.version + 1,
        };
        stakeholders = stakeholders.map((s) => (s.id === stakeholderId ? updated : s));
        impacts = [
          {
            id: ++nextImpactId,
            oppRef,
            eventType: 'StakeholderRoleChanged',
            summary: `Stakeholder ${updated.fullName} authority/role updated (${updated.pursuitRole} / ${updated.authorityStatus}); review room access separately.`,
            status: 'OPEN',
          },
          ...impacts,
        ];
        return of(updated);
      },
    ),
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
    bumpProductVersionExternally: (productId: number) => {
      products = products.map((p) => (p.id === productId ? { ...p, version: p.version + 1 } : p));
    },
    bumpStakeholderExternally: (stakeholderId: number, authorityStatus: SpineStakeholder['authorityStatus']) => {
      stakeholders = stakeholders.map((s) =>
        s.id === stakeholderId ? { ...s, authorityStatus, version: s.version + 1 } : s,
      );
    },
  };

  return api;
}

async function flushMicrotasks(): Promise<void> {
  for (let i = 0; i < 6; i++) {
    await Promise.resolve();
  }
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

  it('promotes a Discovery product to Primary and removes a product with a required reason', async () => {
    TestBed.resetTestingModule();
    const spineStub = createSharedSpineStub({
      initialProducts: [
        {
          id: 1,
          oppRef: 'OPP-2027-014',
          productCode: 'EMACH_WEALTH',
          productName: 'eMACH.ai Wealth',
          assocRole: 'PRIMARY',
          scopeStatus: 'CONFIRMED',
          version: 1,
        },
        {
          id: 2,
          oppRef: 'OPP-2027-014',
          productCode: 'DISCOVERY_CORE',
          productName: 'WealthForce.ai',
          assocRole: 'DISCOVERY',
          scopeStatus: 'CANDIDATE',
          justification: 'Awaiting discovery workshop',
          version: 1,
        },
      ],
    });
    const toastStub = { show: vi.fn() };

    TestBed.configureTestingModule({
      imports: [OpportunityContextBar],
      providers: [
        { provide: SpineApi, useValue: spineStub },
        { provide: WcToastService, useValue: toastStub },
      ],
    });

    const fixture = TestBed.createComponent(OpportunityContextBar);
    fixture.componentRef.setInput('oppRef', 'OPP-2027-014');
    fixture.detectChanges();
    await flushMicrotasks();
    fixture.detectChanges();

    const el: HTMLElement = fixture.nativeElement;
    el.querySelector<HTMLButtonElement>('[data-testid="DS-SPINE-TOGGLE"]')!.click();
    fixture.detectChanges();

    // Promote Discovery product (id=2) to Primary
    el.querySelector<HTMLButtonElement>('[data-testid="DS-SPINE-PRODUCT-PROMOTE-2"]')!.click();
    await flushMicrotasks();
    fixture.detectChanges();

    expect(spineStub.updateOpportunityProduct).toHaveBeenCalledWith('OPP-2027-014', 2, 1, {
      assocRole: 'PRIMARY',
      scopeStatus: 'CONFIRMED',
    });
    const productPills = Array.from(el.querySelectorAll('[data-testid="DS-SPINE-PRODUCT"]')).map((n) => n.textContent?.trim());
    expect(productPills).toContain('WealthForce.ai · PRIMARY');
    expect(productPills).toContain('eMACH.ai Wealth · SECONDARY');
    expect(el.querySelector('[data-testid="DS-SPINE-IMPACTS"]')?.textContent).toContain('1 open change impact(s)');

    // Start removing the demoted Secondary product (id=1) — confirm disabled until reason is entered
    el.querySelector<HTMLButtonElement>('[data-testid="DS-SPINE-PRODUCT-REMOVE-START-1"]')!.click();
    fixture.detectChanges();

    const confirmBtn = el.querySelector<HTMLButtonElement>('[data-testid="DS-SPINE-PRODUCT-REMOVE-CONFIRM-1"]')!;
    expect(confirmBtn.disabled).toBe(true);

    const reasonInput = el.querySelector<HTMLInputElement>('[data-testid="DS-SPINE-PRODUCT-REMOVE-REASON-1"]')!;
    reasonInput.value = 'Consolidated into WealthForce.ai platform scope';
    reasonInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(confirmBtn.disabled).toBe(false);

    confirmBtn.click();
    await flushMicrotasks();
    fixture.detectChanges();

    expect(spineStub.updateOpportunityProduct).toHaveBeenCalledWith('OPP-2027-014', 1, 2, {
      assocRole: 'REMOVED',
      scopeStatus: 'EXCLUDED',
      justification: 'Consolidated into WealthForce.ai platform scope',
    });
    expect(el.querySelector('[data-testid="DS-SPINE-PRODUCT-ITEM-1"]')).toBeNull();
    expect(el.querySelectorAll('[data-testid="DS-SPINE-PRODUCT"]').length).toBe(1);
    expect(el.querySelector('[data-testid="DS-SPINE-IMPACTS"]')?.textContent).toContain('2 open change impact(s)');
  });

  it('shows separate Deal Room invitation state and updates stakeholder decision authority to raise a room-access review impact', async () => {
    TestBed.resetTestingModule();
    const spineStub = createSharedSpineStub({
      initialStakeholders: [
        {
          id: 1,
          oppRef: 'OPP-2027-014',
          contactId: 1,
          contactRef: 'CON-AH-001',
          fullName: 'Jonathan Reeve',
          jobTitle: 'Head of Wealth',
          pursuitRole: 'SPONSOR',
          authorityStatus: 'CONFIRMED',
          invitationState: 'ACTIVE',
          version: 1,
        },
        {
          id: 2,
          oppRef: 'OPP-2027-014',
          contactId: 2,
          contactRef: 'CON-AH-002',
          fullName: 'Rina Kusuma',
          jobTitle: 'Chief Information Officer',
          pursuitRole: 'DECISION_MAKER',
          authorityStatus: 'PROPOSED',
          invitationState: 'NOT_INVITED',
          version: 1,
        },
      ],
    });
    const toastStub = { show: vi.fn() };

    TestBed.configureTestingModule({
      imports: [OpportunityContextBar],
      providers: [
        { provide: SpineApi, useValue: spineStub },
        { provide: WcToastService, useValue: toastStub },
      ],
    });

    const fixture = TestBed.createComponent(OpportunityContextBar);
    fixture.componentRef.setInput('oppRef', 'OPP-2027-014');
    fixture.detectChanges();
    await flushMicrotasks();
    fixture.detectChanges();

    const el: HTMLElement = fixture.nativeElement;
    el.querySelector<HTMLButtonElement>('[data-testid="DS-SPINE-TOGGLE"]')!.click();
    fixture.detectChanges();

    expect(el.querySelector('[data-testid="DS-SPINE-STAKEHOLDER-INVITE-1"]')?.textContent).toContain('Deal Room: Active');
    expect(el.querySelector('[data-testid="DS-SPINE-STAKEHOLDER-INVITE-2"]')?.textContent).toContain('Deal Room: Not invited');

    const authoritySelect = el.querySelector<HTMLSelectElement>('[data-testid="DS-SPINE-STAKEHOLDER-AUTHORITY-2"]')!;
    expect(authoritySelect.value).toBe('PROPOSED');

    authoritySelect.value = 'CONFIRMED';
    authoritySelect.dispatchEvent(new Event('change'));
    await flushMicrotasks();
    fixture.detectChanges();

    expect(spineStub.updateStakeholder).toHaveBeenCalledWith('OPP-2027-014', 2, 1, {
      authorityStatus: 'CONFIRMED',
    });
    // Deal Room invitation state remains decoupled (still Not invited)
    expect(el.querySelector('[data-testid="DS-SPINE-STAKEHOLDER-INVITE-2"]')?.textContent).toContain('Deal Room: Not invited');
    // Room-access review impact is raised
    expect(el.querySelector('[data-testid="DS-SPINE-IMPACTS"]')?.textContent).toContain('1 open change impact(s)');
    expect(el.querySelector('[data-testid="DS-SPINE-IMPACTS-LIST"]')?.textContent).toContain('review room access separately');
  });

  it('surfaces stale-version conflict feedback and refreshes context when another user edited a product or stakeholder', async () => {
    TestBed.resetTestingModule();
    const spineStub = createSharedSpineStub({
      initialProducts: [
        {
          id: 1,
          oppRef: 'OPP-2027-014',
          productCode: 'EMACH_WEALTH',
          productName: 'eMACH.ai Wealth',
          assocRole: 'PRIMARY',
          scopeStatus: 'CONFIRMED',
          version: 1,
        },
        {
          id: 2,
          oppRef: 'OPP-2027-014',
          productCode: 'DISCOVERY_CORE',
          productName: 'WealthForce.ai',
          assocRole: 'DISCOVERY',
          scopeStatus: 'CANDIDATE',
          version: 1,
        },
      ],
      initialStakeholders: [
        {
          id: 2,
          oppRef: 'OPP-2027-014',
          contactId: 2,
          contactRef: 'CON-AH-002',
          fullName: 'Rina Kusuma',
          pursuitRole: 'DECISION_MAKER',
          authorityStatus: 'PROPOSED',
          invitationState: 'NOT_INVITED',
          version: 1,
        },
      ],
    });
    const toastStub = { show: vi.fn() };

    TestBed.configureTestingModule({
      imports: [OpportunityContextBar],
      providers: [
        { provide: SpineApi, useValue: spineStub },
        { provide: WcToastService, useValue: toastStub },
      ],
    });

    const fixture = TestBed.createComponent(OpportunityContextBar);
    fixture.componentRef.setInput('oppRef', 'OPP-2027-014');
    fixture.detectChanges();
    await flushMicrotasks();
    fixture.detectChanges();

    const el: HTMLElement = fixture.nativeElement;
    el.querySelector<HTMLButtonElement>('[data-testid="DS-SPINE-TOGGLE"]')!.click();
    fixture.detectChanges();

    // Another user updates product 2 concurrently
    spineStub.bumpProductVersionExternally(2);

    el.querySelector<HTMLButtonElement>('[data-testid="DS-SPINE-PRODUCT-PROMOTE-2"]')!.click();
    await flushMicrotasks();
    fixture.detectChanges();

    expect(el.querySelector('[data-testid="DS-SPINE-CONFLICT-BANNER"]')?.textContent).toContain(
      'This product mapping was updated by someone else. Refresh and retry.',
    );
    expect(toastStub.show).toHaveBeenCalledWith(
      expect.objectContaining({
        tone: 'error',
        message: 'This product mapping was updated by someone else. Refresh and retry.',
      }),
    );

    // Dismiss banner
    el.querySelector<HTMLButtonElement>('[data-testid="DS-SPINE-CONFLICT-DISMISS"]')!.click();
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="DS-SPINE-CONFLICT-BANNER"]')).toBeNull();

    // Another user updates stakeholder 2 concurrently to NOT_DECISION_MAKER
    spineStub.bumpStakeholderExternally(2, 'NOT_DECISION_MAKER');

    const authoritySelect = el.querySelector<HTMLSelectElement>('[data-testid="DS-SPINE-STAKEHOLDER-AUTHORITY-2"]')!;
    authoritySelect.value = 'CONFIRMED';
    authoritySelect.dispatchEvent(new Event('change'));
    await flushMicrotasks();
    fixture.detectChanges();

    expect(el.querySelector('[data-testid="DS-SPINE-CONFLICT-BANNER"]')?.textContent).toContain(
      'This stakeholder record was updated by someone else. Refresh and retry.',
    );
    // Context refreshed and select synced to latest server status
    expect(el.querySelector<HTMLSelectElement>('[data-testid="DS-SPINE-STAKEHOLDER-AUTHORITY-2"]')!.value).toBe('NOT_DECISION_MAKER');
  });
});
