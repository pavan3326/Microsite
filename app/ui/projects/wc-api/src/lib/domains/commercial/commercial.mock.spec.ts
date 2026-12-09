import { discountApprovalLevel, discountPreservesMargin, proposalYearOneTotal } from './commercial.mock';

describe('commercial approval guardrails', () => {
  it('routes discount requests to the correct authority band', () => {
    expect(discountApprovalLevel(5)).toBe('within-guidance');
    expect(discountApprovalLevel(9.5)).toBe('business-unit');
    expect(discountApprovalLevel(12.5)).toBe('executive');
  });

  it('rejects a discount that would breach the estimated margin floor', () => {
    expect(discountPreservesMargin(10, 46.8)).toBe(true);
    expect(discountPreservesMargin(18, 32)).toBe(false);
    expect(discountPreservesMargin(0, 27.9)).toBe(false);
  });

  it('uses the room feature premiums and infrastructure estimate without double counting', () => {
    const amount = proposalYearOneTotal(
      [{ id: 'O-SUIT', name: 'Suitability', kind: 'optional', weeks: 4, price: 18000 }],
      { monthlyHosting: 10000, annualPlatform: 200000, implementationOnce: 145000, region: 'uk-london' },
    );
    expect(amount).toBe(465000);
    expect(proposalYearOneTotal(
      [{ id: 'O-SUIT', name: 'Suitability', kind: 'optional', weeks: 4, price: 18000 }],
      { monthlyHosting: 10000, annualPlatform: 200000, implementationOnce: 145000, region: 'uk-london' }, 10,
    )).toBe(418500);
  });
});
