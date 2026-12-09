import { day0ReadinessComplete } from './sandbox.mock';
import type { Day0Check } from './sandbox.models';

describe('sandbox Day-0 readiness', () => {
  const full: Day0Check[] = [
    { key: 'scope', label: 'Scope', passed: true, checkedAt: '', checkedBy: '' },
    { key: 'identity', label: 'Identity', passed: true, checkedAt: '', checkedBy: '' },
    { key: 'data', label: 'Data', passed: true, checkedAt: '', checkedBy: '' },
    { key: 'security', label: 'Security', passed: true, checkedAt: '', checkedBy: '' },
    { key: 'day0', label: 'Day zero', passed: true, checkedAt: '', checkedBy: '' },
  ];

  it('requires all five readiness controls to pass', () => {
    expect(day0ReadinessComplete(full)).toBe(true);
    expect(day0ReadinessComplete(full.slice(0, 4))).toBe(false);
    expect(day0ReadinessComplete(full.map((item, index) => index === 2 ? { ...item, passed: false } : item))).toBe(false);
  });
});
