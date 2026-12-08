import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import rootBundle from '../../../../studio/public/i18n/en-GB.json';
import { MatMenuTrigger } from '@angular/material/menu';
import { WcMenu } from '../actions/menu.component';
import { openRoutedPanel } from '../overlays/routed-panel';
import { WcSidePanel } from '../overlays/side-panel';
import { WcSectionHeader } from './section-header.component';

@Component({
  imports: [WcSectionHeader],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <wc-section-header [title]="title()" [loading]="loading()">
      <span wcSectionMeta class="meta">Draft</span>
      <button wcSectionActions type="button">Issue report</button>
    </wc-section-header>
  `,
})
class Host {
  readonly title = signal('Suitability report');
  readonly loading = signal(false);
}

const i18n = () => TranslocoTestingModule.forRoot({ langs: { 'en-GB': rootBundle }, translocoConfig: { availableLangs: ['en-GB'], defaultLang: 'en-GB' }, preloadLangs: true });

describe('wc-section-header (CR-F7-03)', () => {
  beforeEach(() => TestBed.configureTestingModule({ imports: [i18n()] }));

  it('renders an H2 (the record frame owns the H1 and breadcrumb) with the meta beside it and the actions after', async () => {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('h1')).toBeNull();
    const h2 = el.querySelector('wc-section-header h2')!;
    expect(h2.textContent).toBe('Suitability report');
    expect(h2.getAttribute('tabindex')).toBe('-1');
    expect(el.querySelector('.wc-sh__titles .meta')?.textContent).toBe('Draft');
    expect(el.querySelector('.wc-sh__actions button')?.textContent).toBe('Issue report');
    fixture.componentInstance.loading.set(true);
    fixture.detectChanges();
    expect(el.querySelector('wc-section-header h2')).toBeNull();
    expect(el.querySelector('wc-section-header wc-skeleton')).toBeTruthy();
  });
});

@Component({ selector: 'wc-test-panel', template: 'Panel' })
class Panel {}

@Component({ selector: 'wc-test-drawer-route', template: '' })
class DrawerRoute {
  readonly ref = openRoutedPanel(Panel, { closeTo: '/host' });
}

@Component({ selector: 'wc-test-blank', template: '' })
class Blank {}

describe('openRoutedPanel in @wc/ui overlays (CR-F3-07)', () => {
  it('opens the drawer over its host route and returns to the host when the drawer closes', async () => {
    const open = vi.fn();
    let closed: () => void = () => undefined;
    const ref = { afterClosed: () => ({ subscribe: (fn: () => void) => (closed = fn) }), forceClose: vi.fn() };
    TestBed.configureTestingModule({
      providers: [provideRouter([{ path: '**', component: Blank }]), { provide: WcSidePanel, useValue: { open: (...a: unknown[]) => (open(...a), ref) } }],
    });
    const nav = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const fixture = TestBed.createComponent(DrawerRoute);
    expect(open).toHaveBeenCalledWith(Panel, expect.objectContaining({ modal: true, closeTo: '/host' }));
    closed();
    expect(nav).toHaveBeenCalledWith('/host');
    fixture.destroy();
    expect(ref.forceClose).toHaveBeenCalled();
  });
});

@Component({
  imports: [WcMenu, MatMenuTrigger],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<button type="button" class="trigger" [matMenuTriggerFor]="m.panel()">More</button><wc-menu #m [items]="items" />`,
})
class MenuHost {
  readonly items = [
    { id: 'park', label: 'Park case', disabledReason: 'With the MLRO' },
    { id: 'abandon', label: 'Abandon case', destructive: true, disabledReason: 'Submitted for AML sign-off' },
  ];
}

describe('wc-menu destructive items (CR-F4-01)', () => {
  beforeEach(() => TestBed.configureTestingModule({ imports: [i18n()] }));

  it('states why a destructive item is disabled, as it does for the others', async () => {
    const fixture = TestBed.createComponent(MenuHost);
    fixture.detectChanges();
    await fixture.whenStable();
    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.trigger')!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    const items = [...document.querySelectorAll<HTMLButtonElement>('.mat-mdc-menu-item')];
    expect(items.length).toBe(2);
    expect(items.every((b) => b.disabled || b.getAttribute('aria-disabled') === 'true')).toBe(true);
    expect(items[1].classList).toContain('wc-menu__danger');
    const text = items.map((b) => b.textContent ?? '').join(' ');
    expect(text).toContain('With the MLRO');
    expect(text).toContain('Submitted for AML sign-off');
  });
});
