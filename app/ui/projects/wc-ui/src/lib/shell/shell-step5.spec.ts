import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { LucideScale, LucideSun } from '@lucide/angular';
import { WcSegmented } from '../forms/segmented.component';
import { wcSidePanelWidth } from '../overlays/side-panel';
import { WcBottomNav } from './bottom-nav.component';
import { WcNavItem } from './shell.models';
import { WcSideNav } from './side-nav.component';
import rootBundle from '../../../../studio/public/i18n/en-GB.json';

/** Step 5 (7 Oct 2026): area counts on the rail and the phone bar (N1, N10), drawer width (N4), segmented limit. */
const ITEMS: WcNavItem[] = [
  { id: 'today', label: 'Today', icon: LucideSun, route: '/today' },
  {
    id: 'rebalance', label: 'Rebalance & cash', icon: LucideScale, route: '/rebalance', badge: 15, matchPrefixes: ['/rebalance'],
    children: [{ id: 'rebalance-drift', label: 'Drift monitor', route: '/rebalance/drift', badge: 15 }, { id: 'rebalance-cash', label: 'Cash & liquidity', route: '/rebalance/cash' }],
  },
];

@Component({
  imports: [WcSideNav, WcBottomNav, WcSegmented],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <wc-side-nav [items]="items" [mode]="mode()" currentUrl="/rebalance/drift" />
    <wc-bottom-nav [primary]="items" currentUrl="/today" />
    <wc-segmented ariaLabel="Window" [options]="options()" [(value)]="value" />
  `,
})
class Host {
  readonly items = ITEMS;
  readonly mode = signal<'expanded' | 'collapsed'>('expanded');
  readonly options = signal([1, 2, 3].map((n) => ({ value: `w${n}`, label: `W${n}` })));
  value = 'w1';
}

describe('shell counts, drawer width and segmented limit (step 5)', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter([])],
      imports: [TranslocoTestingModule.forRoot({ langs: { 'en-GB': rootBundle }, translocoConfig: { availableLangs: ['en-GB'], defaultLang: 'en-GB' }, preloadLangs: true })],
    });
  });

  async function render(setup: (h: Host) => void = () => undefined) {
    const f = TestBed.createComponent(Host);
    setup(f.componentInstance);
    f.detectChanges();
    await f.whenStable();
    f.detectChanges();
    return f.nativeElement as HTMLElement;
  }

  it('shows the area count beside its label when expanded, and only where the area has one', async () => {
    const el = await render();
    expect(el.querySelector('wc-side-nav [data-testid="PP-GLB-01__badge-rebalance"]')?.textContent?.trim()).toBe('15');
    expect(el.querySelector('wc-side-nav [data-testid="PP-GLB-01__badge-today"]')).toBeNull();
    expect(el.querySelector('[data-testid="PP-GLB-01__rail-rebalance-drift"] .wc-shell-rsub__n')?.textContent?.trim()).toBe('15');
  });

  it('keeps the count on the icon when collapsed, and an area without views is a direct link', async () => {
    const el = await render((h) => h.mode.set('collapsed'));
    const area = el.querySelector('wc-side-nav [data-testid="PP-GLB-01__rail-rebalance"]');
    expect(area?.querySelector('.wc-shell-ritem__badge')?.textContent?.trim()).toBe('15');
    expect(area?.getAttribute('aria-label')).toBe('Rebalance & cash, 15 open');
    expect(el.querySelector('wc-side-nav [data-testid="PP-GLB-01__rail-today"]')?.tagName).toBe('A');
  });

  it('puts the area count on the phone bar item', async () => {
    const el = await render();
    expect(el.querySelector('[data-testid="PP-GLB-01__bottom-badge-rebalance"]')?.textContent?.trim()).toBe('15');
    expect(el.querySelector('[data-testid="PP-GLB-01__bottom-badge-today"]')).toBeNull();
  });

  it('never lets a drawer exceed the viewport: min(width, 100vw - 48px); phones full width', () => {
    expect(wcSidePanelWidth('wide', false)).toBe('min(720px, calc(100vw - 48px))');
    expect(wcSidePanelWidth('standard', false)).toBe('min(480px, calc(100vw - 48px))');
    expect(wcSidePanelWidth('wide', true)).toBe('100vw');
  });

  it('renders a select (and warns in development) above five segmented options', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const few = await render();
    expect(few.querySelector('[data-testid="wc-segmented__select"]')).toBeNull();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [provideRouter([])],
      imports: [TranslocoTestingModule.forRoot({ langs: { 'en-GB': rootBundle }, translocoConfig: { availableLangs: ['en-GB'], defaultLang: 'en-GB' }, preloadLangs: true })],
    });
    const many = await render((h) => h.options.set([1, 2, 3, 4, 5, 6].map((n) => ({ value: `w${n}`, label: `W${n}` }))));
    const select = many.querySelector<HTMLSelectElement>('[data-testid="wc-segmented__select"]');
    expect(select?.options.length).toBe(6);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});
