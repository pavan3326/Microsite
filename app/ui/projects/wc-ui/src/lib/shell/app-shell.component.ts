import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { WcBand } from '../core/breakpoints';
import { WcSkipLink } from './skip-link.component';

/**
 * The persistent frame (03 B1.1). A layout only: the application projects the header, navigation,
 * main content, the docked panel and the phone bottom bar into named slots.
 *
 *   <wc-app-shell [band]="band" [railMode]="mode" [panelOpen]="…">
 *     <wc-app-header wcShellHeader … />
 *     <wc-side-nav wcShellRail … />
 *     <router-outlet /> (default slot → main#main)
 *     <wc-right-panel wcShellAside … />
 *     <wc-bottom-nav wcShellBottom … />
 *   </wc-app-shell>
 *
 * Grid per band (01 D11): LG/MD header + rail + main (+ docked aside); SM/XS header + main,
 * navigation in the drawer; XS adds the bottom bar.
 */
@Component({
  selector: 'wc-app-shell',
  imports: [WcSkipLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'wc-shell',
    '[attr.data-band]': 'band()',
    '[class.wc-shell--rail-expanded]': "railMode() === 'expanded' && hasRail()",
    '[class.wc-shell--rail-collapsed]': "railMode() === 'collapsed' && hasRail()",
    '[class.wc-shell--no-rail]': '!hasRail()',
    '[class.wc-shell--aside-docked]': 'asideDocked()',
    '[class.wc-density-compact]': "density() === 'compact'",
  },
  template: `
    <wc-skip-link />
    <ng-content select="[wcShellHeader]" />
    @if (hasRail()) {
      <div class="wc-shell__rail"><ng-content select="[wcShellRail]" /></div>
    }
    <main id="main" class="wc-shell__main" tabindex="-1">
      <ng-content />
    </main>
    <ng-content select="[wcShellAside]" />
    <ng-content select="[wcShellBottom]" />
    <ng-content select="[wcShellOverlay]" />
    <div class="wc-visually-hidden" aria-live="polite" aria-atomic="true">{{ announcement() }}</div>
  `,
})
export class WcAppShell {
  readonly band = input<WcBand>('lg');
  readonly railMode = input<'expanded' | 'collapsed'>('expanded');
  /**
   * True removes the rail from the DOM at every band (for a mode in which every rail entry
   * would lead outside the one record in view).
   */
  readonly railHidden = input(false);
  readonly density = input<'comfortable' | 'compact'>('comfortable');
  /** A docked (non-modal, content-pushing) aside is open. */
  readonly asideDocked = input(false);
  /** Route-change announcement: "Client book, page loaded" (03 B1.1). */
  readonly announcement = input('');

  protected hasRail(): boolean {
    return !this.railHidden() && (this.band() === 'md' || this.band() === 'lg');
  }
}
