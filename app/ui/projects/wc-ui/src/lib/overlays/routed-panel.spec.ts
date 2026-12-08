import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { openRoutedPanel } from './routed-panel';
import { WcSidePanel } from './side-panel';

@Component({ selector: 'wc-test-rp-panel', template: 'Panel' })
class Panel {}
@Component({ selector: 'wc-test-rp-drawer', template: '' })
class DrawerRoute {
  readonly ref = openRoutedPanel(Panel, { closeTo: '/host' });
}
@Component({ selector: 'wc-test-rp-blank', template: '' })
class Blank {}

const tick = () => new Promise((r) => setTimeout(r, 5));

describe('openRoutedPanel: closing returns focus to the opener (13 Oct 2026)', () => {
  let closed: () => void;
  let page: HTMLElement;

  beforeEach(() => {
    closed = () => undefined;
    const ref = { afterClosed: () => ({ subscribe: (fn: () => void) => (closed = fn) }), forceClose: vi.fn() };
    TestBed.configureTestingModule({ providers: [provideRouter([{ path: '**', component: Blank }]), { provide: WcSidePanel, useValue: { open: () => ref } }] });
    page = document.createElement('main');
    page.innerHTML = `<h1 tabindex="-1">Today</h1>
      <table><tr data-row-id="AC-1"><td><a href="/today/accounts/AC-1">Mehta</a></td></tr>
      <tr data-row-id="AC-2"><td><a href="/today/accounts/AC-2">Rao</a></td></tr></table>`;
    document.body.appendChild(page);
  });
  afterEach(async () => {
    // Destroying the drawer route is "left by Back": let that return of focus run before the next test's page exists.
    TestBed.resetTestingModule();
    await tick();
    page.remove();
  });

  const link = (id: string) => page.querySelector<HTMLElement>(`[data-row-id="${id}"] a`)!;

  it('focuses the link that opened the drawer once the host address is back, without scrolling', async () => {
    vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    link('AC-2').focus();
    const focus = vi.spyOn(link('AC-2'), 'focus');
    TestBed.createComponent(DrawerRoute);
    (document.activeElement as HTMLElement).blur(); // the drawer took focus meanwhile
    closed();
    await tick();
    expect(document.activeElement).toBe(link('AC-2'));
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
  });

  it('finds the same row again when the host redrew it while the drawer was open', async () => {
    vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    link('AC-2').focus();
    TestBed.createComponent(DrawerRoute);
    const row = page.querySelector('[data-row-id="AC-2"]')!;
    row.replaceWith(row.cloneNode(true)); // a new node with the same identity
    closed();
    await tick();
    expect(document.activeElement).toBe(link('AC-2'));
    expect(document.activeElement?.textContent).toBe('Rao');
  });

  it('a deep link has no opener: the page heading takes focus once', async () => {
    vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    (document.activeElement as HTMLElement | null)?.blur();
    TestBed.createComponent(DrawerRoute);
    closed();
    await tick();
    expect(document.activeElement).toBe(page.querySelector('h1'));
  });

  it('leaves focus alone when the close navigation was refused', async () => {
    vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(false);
    link('AC-1').focus();
    TestBed.createComponent(DrawerRoute);
    (document.activeElement as HTMLElement).blur();
    closed();
    await tick();
    expect(document.activeElement).toBe(document.body);
  });

  it('browser Back (the route is destroyed) returns focus too, unless another surface holds it', async () => {
    link('AC-1').focus();
    const fixture = TestBed.createComponent(DrawerRoute);
    (document.activeElement as HTMLElement).blur();
    fixture.destroy();
    await tick();
    expect(document.activeElement).toBe(link('AC-1'));
  });
});
