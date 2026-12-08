import { WcLabelPipe } from '../core/text';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { ConfigurableFocusTrapFactory, FocusTrap } from '@angular/cdk/a11y';
import { Overlay, OverlayRef } from '@angular/cdk/overlay';
import { ComponentPortal, ComponentType } from '@angular/cdk/portal';
import {
  ChangeDetectionStrategy,
  Component,
  Injectable,
  InjectionToken,
  Injector,
  inject,
  input,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { LucideArrowLeft, LucideX } from '@lucide/angular';
import { Observable, Subject, filter, take } from 'rxjs';
import { WcBreakpoints } from '../core/breakpoints';
import { WcIcon } from '../core/icon.component';
import { isWcTextKey } from '../core/text';
import { WcDialog } from './dialog';

export const WC_SIDE_PANEL_DATA = new InjectionToken<unknown>('WC_SIDE_PANEL_DATA');

/** Drawer widths (N4): standard 480 px, medium 600 px (CR-RB-S6-07: the rebalance record drawers), wide 720 px. */
export type WcSidePanelWidth = 'standard' | 'medium' | 'wide';
const WC_SIDE_PANEL_PX: Record<WcSidePanelWidth, number> = { standard: 480, medium: 600, wide: 720 };

export interface WcSidePanelOptions<D> {
  data?: D;
  /** Modal (edits, filters): backdrop + focus trap. Non-modal (previews): page stays usable. */
  modal?: boolean;
  width?: WcSidePanelWidth;
  /** Deep link: adds `?panel=<urlKey>` while open (SF-06). */
  urlKey?: string;
  dirtyCheck?: () => boolean;
  surfaceName?: string;
  /** Accessible name when non-modal (the complementary region label). */
  label?: string;
}

/**
 * A drawer never exceeds the viewport (PMS N4, review X-07/ORDERS-20): `min(width, 100vw - 48px)`, so a 48 px strip of
 * the page stays visible and the drawer is never clipped; phones get the full width (a sheet). Anything wider than
 * the drawer (a wide table) scrolls inside its own region (`wc-data-table`'s scroller), never the page.
 */
export function wcSidePanelWidth(width: WcSidePanelWidth, full: boolean): string {
  if (full) {
    return '100vw';
  }
  return `min(${WC_SIDE_PANEL_PX[width] ?? 480}px, calc(100vw - 48px))`;
}

/** Handle for an open side panel. */
export class WcSidePanelRef<R = unknown> {
  private readonly closed = new Subject<R | undefined>();
  constructor(
    private readonly overlayRef: OverlayRef,
    private readonly beforeClose: () => Promise<boolean>,
    private readonly cleanup: () => void,
  ) {}

  /** Close, running the discard guard first when the panel is dirty. */
  async close(result?: R): Promise<void> {
    if (!(await this.beforeClose())) {
      return;
    }
    this.forceClose(result);
  }

  forceClose(result?: R): void {
    this.cleanup();
    this.overlayRef.dispose();
    this.closed.next(result);
    this.closed.complete();
  }

  afterClosed(): Observable<R | undefined> {
    return this.closed.asObservable();
  }
}

/**
 * B8.4 Side panel service: a right-hand drawer, 480 px (600 medium, 720 wide), full width on phones (RS-06).
 * Modal panels trap focus and show the scrim; non-modal ones leave the page usable. Esc closes
 * through the discard guard; focus returns to the trigger. Deep-linkable with `urlKey`.
 * Never a panel from a panel (SF-05): opening a second one closes the first.
 */
@Injectable({ providedIn: 'root' })
export class WcSidePanel {
  private readonly overlay = inject(Overlay);
  private readonly injector = inject(Injector);
  private readonly bp = inject(WcBreakpoints);
  private readonly focusTrapFactory = inject(ConfigurableFocusTrapFactory);
  private readonly dialog = inject(WcDialog);
  private readonly router = inject(Router, { optional: true });
  private current: WcSidePanelRef<unknown> | null = null;

  open<C, D = unknown, R = unknown>(component: ComponentType<C>, options: WcSidePanelOptions<D> = {}): WcSidePanelRef<R> {
    this.current?.forceClose();
    const modal = options.modal ?? true;
    const full = this.bp.isXs();
    const width = wcSidePanelWidth(options.width ?? 'standard', full);
    const trigger = document.activeElement as HTMLElement | null;

    const overlayRef = this.overlay.create({
      positionStrategy: this.overlay.position().global().right('0').top('0'),
      height: '100%',
      width,
      maxWidth: full ? '100vw' : 'calc(100vw - 48px)',
      hasBackdrop: modal,
      backdropClass: 'wc-overlay-backdrop',
      panelClass: ['wc-side-panel-pane', full ? 'wc-side-panel-pane--full' : 'wc-side-panel-pane--docked'],
      scrollStrategy: this.overlay.scrollStrategies.block(),
    });

    let trap: FocusTrap | null = null;
    const beforeClose = async () => {
      if (options.dirtyCheck?.()) {
        return this.dialog.confirmDiscard(options.surfaceName);
      }
      return true;
    };
    const cleanup = () => {
      trap?.destroy();
      if (options.urlKey && this.router) {
        void this.router.navigate([], { queryParams: { panel: null }, queryParamsHandling: 'merge', replaceUrl: true });
      }
      if (this.current === ref) {
        this.current = null;
      }
      setTimeout(() => trigger?.focus?.({ preventScroll: true }));
    };
    const ref = new WcSidePanelRef<R>(overlayRef, beforeClose, cleanup);

    const inj = Injector.create({
      parent: this.injector,
      providers: [
        { provide: WC_SIDE_PANEL_DATA, useValue: options.data },
        { provide: WcSidePanelRef, useValue: ref },
      ],
    });
    overlayRef.attach(new ComponentPortal(component, null, inj));
    const pane = overlayRef.overlayElement;
    pane.setAttribute('role', modal ? 'dialog' : 'complementary');
    if (modal) {
      pane.setAttribute('aria-modal', 'true');
    }
    if (options.label) {
      // A text key (the library's own defaults) is resolved here; features pass their own text.
      const label = isWcTextKey(options.label) ? (this.injector.get(TranslocoService, null)?.translate(options.label) ?? options.label) : options.label;
      pane.setAttribute('aria-label', label);
    }
    if (modal) {
      trap = this.focusTrapFactory.create(pane);
      void trap.focusInitialElementWhenReady();
    } else {
      setTimeout(() => pane.querySelector<HTMLElement>('button, [href], input, [tabindex="0"]')?.focus());
    }

    overlayRef.backdropClick().subscribe(() => void ref.close());
    overlayRef
      .keydownEvents()
      .pipe(filter((e) => e.key === 'Escape'))
      .subscribe((e) => {
        e.preventDefault();
        void ref.close();
      });

    if (options.urlKey && this.router) {
      void this.router.navigate([], { queryParams: { panel: options.urlKey }, queryParamsHandling: 'merge' });
      // Browser Back removes the parameter: close with it.
      const route = this.injector.get(ActivatedRoute, null);
      route?.queryParamMap
        .pipe(
          filter((q) => q.get('panel') !== options.urlKey),
          take(1),
        )
        .subscribe(() => {
          if (this.current === ref) {
            ref.forceClose();
          }
        });
    }
    this.current = ref as WcSidePanelRef<unknown>;
    return ref;
  }
}

/**
 * B8.4 Side panel shell for panel content components:
 * `<wc-side-panel title="Filters">body<div wcPanelFooter>…</div></wc-side-panel>`.
 * Header (SH1 title, subtitle, Close - or Back on phones), scrolling body, sticky footer.
 * Wave 11 (28 Oct 2026; WCAG 2.1.1, axe scrollable-region-focusable): the body scrolls, and a panel of read-only facts
 * has nothing in it to Tab to, so the body itself is a named, focusable region the arrow keys scroll (as the data
 * table's scroller).
 */
@Component({
  selector: 'wc-side-panel',
  imports: [WcIcon, TranslocoPipe, WcLabelPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wc-side-panel' },
  template: `
    <header class="wc-panel__header">
      @if (bp.isXs()) {
        <button type="button" class="wc-panel__btn" [attr.aria-label]="'common.back' | transloco" (click)="close()"><wc-icon [icon]="backIcon" size="sm" /></button>
      }
      <div class="wc-panel__titles">
        <h2 class="wc-panel__title">{{ title() | wcLabel }}</h2>
        @if (subtitle()) {
          <p class="wc-panel__subtitle">{{ subtitle() | wcLabel }}</p>
        }
      </div>
      @if (!bp.isXs()) {
        <button type="button" class="wc-panel__btn" [attr.aria-label]="'wc.sidePanel.close' | transloco" (click)="close()"><wc-icon [icon]="closeIcon" size="sm" /></button>
      }
    </header>
    <div class="wc-panel__body" tabindex="0" role="region" [attr.aria-label]="title() | wcLabel"><ng-content /></div>
    <div class="wc-panel__footer"><ng-content select="[wcPanelFooter]" /></div>
  `,
  styles: `
    :host {
      display: flex; flex-direction: column; height: 100%; background: var(--color-container);
      box-shadow: var(--wc-elevation-3); border-radius: var(--wc-radius-card) 0 0 var(--wc-radius-card);
      animation: wc-panel-in var(--wc-motion-enter-l) var(--wc-ease-enter);
    }
    .wc-panel__header { display: flex; align-items: flex-start; gap: var(--wc-space-3); padding: 20px 16px 16px 24px; border-bottom: 1px solid var(--color-divider); }
    .wc-panel__titles { flex: 1 1 auto; min-width: 0; }
    .wc-panel__title { font: var(--wc-type-sh1); color: var(--color-heading); }
    .wc-panel__subtitle { margin-top: 2px; font: var(--wc-type-body-s); color: var(--wc-color-text-secondary); }
    .wc-panel__btn {
      display: inline-grid; place-items: center; flex: none; width: max(32px, var(--wc-target-min)); height: max(32px, var(--wc-target-min));
      padding: 0; border: 0; border-radius: var(--wc-radius-control); background: none; color: var(--color-icon-default); cursor: pointer;
    }
    .wc-panel__btn:hover { background: var(--color-aurum-50); }
    .wc-panel__body { flex: 1 1 auto; min-width: 0; overflow: auto; padding: 20px 24px 24px; }
    .wc-panel__body:focus { outline: none; }
    .wc-panel__body:focus-visible { outline: 2px solid var(--wc-color-focus-ring); outline-offset: -2px; }
    .wc-panel__footer {
      display: flex; justify-content: flex-end; flex-wrap: wrap; gap: var(--wc-space-3);
      padding: 16px 24px calc(16px + env(safe-area-inset-bottom, 0px)); border-top: 1px solid var(--color-divider);
    }
    .wc-panel__footer:not(:has(*)) { display: none; }
    @keyframes wc-panel-in { from { transform: translateX(24px); opacity: 0; } to { transform: none; opacity: 1; } }
    @media (max-width: 599.98px) {
      :host { border-radius: 0; }
      .wc-panel__header { padding-inline-start: 8px; }
    }
  `,
})
export class WcSidePanelShell {
  readonly title = input.required<string>();
  readonly subtitle = input<string>('');
  protected readonly bp = inject(WcBreakpoints);
  private readonly ref = inject(WcSidePanelRef, { optional: true });
  protected readonly closeIcon = LucideX;
  protected readonly backIcon = LucideArrowLeft;

  close(): void {
    void this.ref?.close();
  }
}
