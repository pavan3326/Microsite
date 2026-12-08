import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { LucideWallet } from '@lucide/angular';
import { WcKpiTile } from '../data/kpi-tile.component';
import { WcQueueTile } from './queue-tile.component';
import rootBundle from '../../../../studio/public/i18n/en-GB.json';

/** PMS 7 Oct 2026: CR-STR-03 / CR-PERF-01 (kpi-tile display, pp, signed, decimals) and CR-T1 (queue-tile lines, retry). */
const setup = () =>
  TestBed.configureTestingModule({
    providers: [provideRouter([])],
    imports: [TranslocoTestingModule.forRoot({ langs: { 'en-GB': rootBundle }, translocoConfig: { availableLangs: ['en-GB'], defaultLang: 'en-GB' }, preloadLangs: true })],
  });

async function kpi(inputs: Record<string, unknown>) {
  const f = TestBed.createComponent(WcKpiTile);
  f.componentRef.setInput('label', 'Return vs benchmark');
  for (const [k, v] of Object.entries(inputs)) f.componentRef.setInput(k, v);
  f.detectChanges();
  await f.whenStable();
  const el = f.nativeElement as HTMLElement;
  return { value: el.querySelector('.wc-kpi__value')?.textContent?.trim(), name: el.querySelector('.wc-kpi__body')?.getAttribute('aria-label') };
}

describe('wc-kpi-tile display, pp and signed percent (CR-STR-03, CR-PERF-01)', () => {
  beforeEach(setup);

  it('signed 2-dp percent', async () => {
    expect((await kpi({ value: 14.2, format: 'percent', decimals: 2, signed: true })).value).toBe('+14.20%');
    expect((await kpi({ value: -3.1, format: 'percent', decimals: 2, signed: true })).value).toBe('−3.10%');
  });

  it('percentage points, unsigned and signed', async () => {
    expect((await kpi({ value: 0.23, format: 'pp', decimals: 2 })).value).toBe('0.23 pp');
    const signed = await kpi({ value: 2.4, format: 'pp', decimals: 2, signed: true });
    expect(signed.value).toBe('+2.40 pp');
    expect(signed.name).toBe('Return vs benchmark, +2.40 pp');
  });

  it('preformatted display text is the value and the accessible name, without a value', async () => {
    const r = await kpi({ display: '6.00% (4 months)' });
    expect(r.value).toBe('6.00% (4 months)');
    expect(r.name).toBe('Return vs benchmark, 6.00% (4 months)');
  });

  it('unchanged when none is set: 1-dp unsigned percent and the missing dash', async () => {
    expect((await kpi({ value: 14.2, format: 'percent' })).value).toBe('14.2%');
    const missing = await kpi({ value: null });
    expect(missing.value).toBe('—');
    expect(missing.name).toBe('Return vs benchmark, Not available');
  });
});

describe('wc-queue-tile lines and Unavailable / Try again (CR-T1)', () => {
  beforeEach(setup);

  const make = () => {
    const f = TestBed.createComponent(WcQueueTile);
    f.componentRef.setInput('queue', { id: 'deploy', label: 'Cash to deploy', icon: LucideWallet });
    f.componentRef.setInput('link', '/desk/deploy');
    return f;
  };

  it('shows at most two worded lines in place of the overdue / due now lines', async () => {
    const f = make();
    f.componentRef.setInput('open', 4);
    f.componentRef.setInput('query', { status: 'open' });
    f.componentRef.setInput('lines', [
      { text: '₹3.2 Cr investible', tone: 'info' },
      { text: '2 passive · nearest cure by 27 Oct', tone: 'warning' },
      { text: 'never shown', tone: 'error' },
    ]);
    f.detectChanges();
    await f.whenStable();
    const el = f.nativeElement as HTMLElement;
    const lines = [...el.querySelectorAll('.wc-qt__line')].map((l) => l.textContent?.trim());
    expect(lines).toEqual(['₹3.2 Cr investible', '2 passive · nearest cure by 27 Oct']);
    expect(el.querySelector('.wc-qt__line.is-tone-warning')).not.toBeNull();
    const a = el.querySelector('a.wc-qt')!;
    expect(a.getAttribute('href')).toBe('/desk/deploy?status=open');
    expect(a.getAttribute('aria-label')).toBe('Cash to deploy queue: 4 open, ₹3.2 Cr investible, 2 passive · nearest cure by 27 Oct');
  });

  it('error: "Unavailable" with Try again emitting retry, and the tile is not a link', async () => {
    const f = make();
    f.componentRef.setInput('state', 'error');
    let retried = 0;
    f.componentInstance.retry.subscribe(() => retried++);
    f.detectChanges();
    await f.whenStable();
    const el = f.nativeElement as HTMLElement;
    expect(el.querySelector('a')).toBeNull();
    expect(el.querySelector('.wc-qt__error')?.textContent).toContain('Unavailable');
    const btn = el.querySelector<HTMLButtonElement>('.wc-qt__retry')!;
    expect(btn.textContent?.trim()).toBe('Try again');
    btn.click();
    expect(retried).toBe(1);
    expect(el.querySelector('section.wc-qt')?.getAttribute('aria-label')).toBe('Cash to deploy queue: Unavailable');
  });
});
