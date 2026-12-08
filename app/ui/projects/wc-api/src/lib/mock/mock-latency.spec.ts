import { latencyOverride } from './mock-engine';

/** Slow mode for testing loading states: set from the page URL, kept for the browser session. */
describe('mock slow mode (__mock_latency)', () => {
  const visit = (search: string) => window.history.replaceState(null, '', `/home${search}`);
  afterEach(() => {
    sessionStorage.clear();
    visit('');
  });

  it('is off by default', () => {
    visit('');
    expect(latencyOverride()).toBeNull();
  });

  it('takes a range from the page URL and keeps it after navigation', () => {
    visit('?__mock_latency=2000,5000');
    expect(latencyOverride()).toEqual([2000, 5000]);
    visit('');
    expect(latencyOverride()).toEqual([2000, 5000]);
  });

  it('accepts a single value, ignores nonsense and turns off with "off"', () => {
    visit('?__mock_latency=1200');
    expect(latencyOverride()).toEqual([1200, 1200]);
    visit('?__mock_latency=off');
    expect(latencyOverride()).toBeNull();
    visit('?__mock_latency=abc');
    expect(latencyOverride()).toBeNull();
  });
});
