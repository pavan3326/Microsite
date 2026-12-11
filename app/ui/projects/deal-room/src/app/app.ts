import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { DsThemeService } from './core/theme/theme';
import { NavigationCancel, NavigationCancellationCode, NavigationEnd, NavigationError, Router, RouterOutlet } from '@angular/router';

/**
 * The application root. Frame first (D-014, the house boot frame): index.html shows the boot frame until the
 * app starts, but the first navigation then waits on its guards and the session (1-3 s on a slow network) with nothing
 * in the outlet. The root keeps the same frame up until that first navigation settles, so the page is never blank
 * between the bundles loading and the shell drawing. The skeleton inside it still waits 300 ms from the page's start.
 */
@Component({
  selector: 'dr-root',
  imports: [RouterOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (!started()) {
      <div class="dr-boot" aria-busy="true" data-testid="DR-GLB-00__boot">
        <div class="dr-boot__header">
          <span class="wc-shell-brand"><span class="wc-shell-brand__emach">Intellect Engage360</span><span class="wc-shell-brand__prod">· Deal Room</span></span> <!-- i18n-ok: product name, shown before the text bundles load -->
        </div>
        <div class="dr-boot__body">
          <div class="dr-boot__rail"></div>
          <div class="dr-boot__main" aria-hidden="true" [style.animation-delay.ms]="skeletonDelay">
            <div class="dr-boot__bar dr-boot__bar--title"></div>
            <div class="dr-boot__tiles"><div></div><div></div><div></div><div></div></div>
            <div class="dr-boot__bar"></div>
            <div class="dr-boot__bar dr-boot__bar--w60"></div>
            <div class="dr-boot__bar dr-boot__bar--w40"></div>
          </div>
        </div>
        <p class="dr-boot__sr" role="status">Loading the deal room</p> <!-- i18n-ok: shown before the text bundles load -->
      </div>
    }
    <router-outlet />
  `,
})
export class App {
  protected readonly started = signal(false);
  /** The boot skeleton appears 300 ms after the page started, wherever that moment falls (index.html's frame or this one). */
  protected readonly skeletonDelay = Math.max(0, 300 - Math.round(typeof performance === 'undefined' ? 300 : performance.now()));

  constructor() {
    // The colour theme applies before the first page draws, the sign-in page included (it sits outside the shell).
    inject(DsThemeService);
    const sub = inject(Router).events.subscribe((e) => {
      // A redirect (the root to the person's first area) cancels the first navigation and starts another: keep the frame.
      const settled = e instanceof NavigationEnd || e instanceof NavigationError || (e instanceof NavigationCancel && e.code !== NavigationCancellationCode.Redirect && e.code !== NavigationCancellationCode.SupersededByNewNavigation);
      if (settled) {
        this.started.set(true);
        sub.unsubscribe();
      }
    });
    inject(DestroyRef).onDestroy(() => sub.unsubscribe());
  }
}
