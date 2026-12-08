import { ComponentType } from '@angular/cdk/portal';
import { DestroyRef, inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { WcSidePanel, WcSidePanelOptions, WcSidePanelRef } from './side-panel';

/**
 * A drawer that is a child route of its host (catalogue §0.4: "Drawer — child route of the host;
 * closing returns to the host with state intact"). Call from the route component's constructor (an
 * injection context): the panel opens over the host, closing it navigates to `closeTo` (default: the
 * parent route, with the host's query parameters kept), and leaving the route by any other means
 * closes the panel. Lifted from the client record so every area uses the one helper (CR-F3-07).
 */
export function openRoutedPanel<C, D>(
  component: ComponentType<C>,
  options: WcSidePanelOptions<D> & { closeTo?: string | (() => string) } = {},
): WcSidePanelRef<unknown> {
  const panels = inject(WcSidePanel);
  const router = inject(Router);
  const route = inject(ActivatedRoute);
  const destroyRef = inject(DestroyRef);
  let leaving = false;
  // The element that opened the drawer (the row's link, a button): the route is entered while it still has focus.
  const opener = openerOf(document.activeElement);

  const ref = panels.open<C, D, unknown>(component, { modal: true, ...options });
  ref.afterClosed().subscribe(() => {
    if (leaving) return;
    // The host is every segment of this route up: `accounts/:accountId` is two (`..` alone landed on `/today/accounts`).
    const up = route.snapshot.url.slice(1).reduce((p) => `${p}/..`, '..');
    const target = typeof options.closeTo === 'function' ? options.closeTo() : options.closeTo;
    const back = target ? router.navigateByUrl(target) : router.navigate([up], { relativeTo: route, queryParamsHandling: 'preserve' });
    // Back on the host: focus returns to the opener, without moving the page.
    void back.then((ok) => (ok === false ? undefined : setTimeout(() => focusOpener(opener))));
  });
  destroyRef.onDestroy(() => {
    leaving = true;
    ref.forceClose();
    // Left by browser Back: the same return, unless another surface has taken focus by then.
    setTimeout(() => {
      if (document.activeElement === document.body && !document.querySelector('.wc-side-panel-pane')) focusOpener(opener);
    });
  });
  return ref;
}

interface Opener {
  readonly el: HTMLElement | null;
  /** Finds the opener again when the host redrew its row while the drawer was open. */
  readonly selector: string | null;
}

function openerOf(active: Element | null): Opener {
  if (!(active instanceof HTMLElement) || active === document.body) return { el: null, selector: null };
  const q = (attr: string, v: string | null | undefined) => (v ? `[${attr}="${CSS.escape(v)}"]` : null);
  const row = q('data-row-id', active.closest('[data-row-id]')?.getAttribute('data-row-id'));
  const own = q('data-testid', active.getAttribute('data-testid')) ?? q('href', active.getAttribute('href'));
  return { el: active, selector: row && own && !active.matches('[data-row-id]') ? `${row} ${own}` : (own ?? row) };
}

/** Focus the opener (or its redrawn twin); a deep link has none, so the page heading takes focus once. */
function focusOpener(opener: Opener): void {
  const found = opener.el?.isConnected ? opener.el : opener.selector ? document.querySelector<HTMLElement>(opener.selector) : null;
  (found ?? document.querySelector<HTMLElement>('main h1'))?.focus({ preventScroll: true });
}
