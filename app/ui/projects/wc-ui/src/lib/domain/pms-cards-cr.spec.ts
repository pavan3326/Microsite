import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { MatAutocompleteTrigger } from '@angular/material/autocomplete';
import { Router, provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { of } from 'rxjs';
import { WcOption } from '../core/types';
import { WcAutocomplete } from '../forms/autocomplete.component';
import { resetWcMarket, setWcMarket, wcIndiaMarket } from '../format/market';
import { WcChartCard, WcBulletRow } from './chart-card.component';
import { WcApprovalStatusCard } from './status-cards.component';
import rootBundle from '../../../../studio/public/i18n/en-GB.json';

/** PMS 7 Oct 2026: CR-ORD-02 (autocomplete disabled), CR-ORD-08 (approval time), CR-PERF-06 (yMin), CR-STR-04 (bullet link). */
const setup = () =>
  TestBed.configureTestingModule({
    providers: [provideRouter([])],
    imports: [TranslocoTestingModule.forRoot({ langs: { 'en-GB': rootBundle }, translocoConfig: { availableLangs: ['en-GB'], defaultLang: 'en-GB' }, preloadLangs: true })],
  });
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

describe('wc-autocomplete disabled options (CR-ORD-02)', () => {
  beforeEach(setup);

  it('renders a disabled option greyed with its hint, and it cannot be chosen', async () => {
    const items: WcOption<string>[] = [
      { value: 'INFY', label: 'Infosys', hint: 'IT' },
      { value: 'NUVAMA', label: 'Nuvama Wealth', hint: 'On the restricted list', disabled: true },
    ];
    const f = TestBed.createComponent(WcAutocomplete<string>);
    f.componentRef.setInput('search', () => of({ items }));
    f.detectChanges();
    document.body.appendChild(f.nativeElement);
    const input = (f.nativeElement as HTMLElement).querySelector('input')!;
    input.focus();
    input.value = 'nu';
    input.dispatchEvent(new Event('input'));
    // The 300 ms debounce is read when the component is built (the library default).
    await wait(450);
    f.detectChanges();
    f.debugElement.query(By.directive(MatAutocompleteTrigger)).injector.get(MatAutocompleteTrigger).openPanel();
    f.detectChanges();
    const options = [...document.querySelectorAll('mat-option')];
    const restricted = options.find((o) => o.textContent?.includes('Nuvama'))!;
    expect(restricted.getAttribute('aria-disabled')).toBe('true');
    expect(restricted.classList).toContain('wc-ac__opt--disabled');
    expect(restricted.textContent).toContain('On the restricted list');
    expect(options.find((o) => o.textContent?.includes('Infosys'))?.getAttribute('aria-disabled')).toBe('false');
    // Even if a selection event arrives for it, the value does not change.
    (f.componentInstance as unknown as { select(e: unknown): void }).select({ option: { value: items[1] } });
    expect(f.componentInstance.value()).toBeNull();
  }, 30_000);
});

describe('wc-approval-status showTime (CR-ORD-08)', () => {
  beforeEach(() => {
    setup();
    setWcMarket(wcIndiaMarket({ apiBasePath: '/api/pms/v1', recordNoun: 'client' }));
  });
  afterEach(() => resetWcMarket());

  const meta = async (showTime: boolean, decidedAt: string) => {
    const f = TestBed.createComponent(WcApprovalStatusCard);
    f.componentRef.setInput('approval', { name: 'Principal Officer', owner: { role: 'Principal Officer', name: 'R. Iyer' }, status: 'approved', decidedAt });
    f.componentRef.setInput('showTime', showTime);
    f.detectChanges();
    await f.whenStable();
    return (f.nativeElement as HTMLElement).querySelector('.wc-ap__meta')?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  };

  it('shows date and time when the timestamp carries one; a calendar date stays a date', async () => {
    expect(await meta(true, '2026-10-06T01:40:00Z')).toContain('6 Oct 2026, 07:10');
    expect(await meta(true, '2026-10-06')).not.toContain(',');
    expect(await meta(false, '2026-10-06T01:40:00Z')).not.toContain('07:10');
  });
});

describe('wc-chart-card yMin and bullet link (CR-PERF-06, CR-STR-04)', () => {
  beforeEach(setup);

  it("line yMin 'auto' fits the axis to the data; default stays 0-based", () => {
    const f = TestBed.createComponent(WcChartCard);
    f.componentRef.setInput('title', 'Growth of 100');
    f.componentRef.setInput('kind', 'line');
    f.componentRef.setInput('series', [{ name: 'Strategy', data: [100, 112, 128] }]);
    const option = () => f.componentInstance.options().yAxis as Record<string, unknown>;
    expect(option()['softMin']).toBe(0);
    expect(option()['min']).toBeUndefined();
    f.componentRef.setInput('yMin', 'auto');
    expect(option()['softMin']).toBeUndefined();
    expect(option()['min']).toBeUndefined();
    f.componentRef.setInput('yMin', 90);
    expect(option()['min']).toBe(90);
  });

  it('a bullet row with a link: the label links, the table row header links, Enter on the focused row navigates', async () => {
    const rows: WcBulletRow[] = [
      { label: 'Infosys', value: 9.1, target: 8, link: '/desk/strategies/IA1/drift/INFY' },
      { label: 'TCS', value: 7, target: 7 },
    ];
    const f = TestBed.createComponent(WcChartCard);
    f.componentRef.setInput('title', 'Drift');
    f.componentRef.setInput('kind', 'bullet');
    f.componentRef.setInput('series', []);
    f.componentRef.setInput('bullets', rows);
    f.detectChanges();
    await f.whenStable();
    const el = f.nativeElement as HTMLElement;
    const links = el.querySelectorAll<HTMLAnchorElement>('a.wc-cc__blink');
    expect(links).toHaveLength(1);
    expect(links[0].getAttribute('href')).toBe('/desk/strategies/IA1/drift/INFY');
    const router = TestBed.inject(Router);
    const nav = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    const box = el.querySelector<HTMLElement>('.wc-cc__bullets')!;
    box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home' }));
    box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(nav).toHaveBeenCalledWith('/desk/strategies/IA1/drift/INFY');
    f.componentInstance.view.set('table');
    f.detectChanges();
    await f.whenStable();
    expect(el.querySelector('th[scope="row"] a.wc-cc__blink')?.textContent?.trim()).toBe('Infosys');
  });
});
