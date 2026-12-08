import { ConnectedPosition, Overlay, OverlayRef } from '@angular/cdk/overlay';
import { TemplatePortal } from '@angular/cdk/portal';
import {
  DestroyRef,
  Directive,
  ElementRef,
  TemplateRef,
  ViewContainerRef,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { MatTooltip } from '@angular/material/tooltip';
import { wcUniqueId } from '../core/id';
import { WcBreakpoints } from '../core/breakpoints';

const POSITIONS: Record<string, ConnectedPosition[]> = {
  below: [
    { originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: 8 },
    { originX: 'start', originY: 'top', overlayX: 'start', overlayY: 'bottom', offsetY: -8 },
  ],
  above: [
    { originX: 'start', originY: 'top', overlayX: 'start', overlayY: 'bottom', offsetY: -8 },
    { originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: 8 },
  ],
  start: [{ originX: 'start', originY: 'center', overlayX: 'end', overlayY: 'center', offsetX: -8 }],
  end: [{ originX: 'end', originY: 'center', overlayX: 'start', overlayY: 'center', offsetX: 8 }],
};

/**
 * B8.5 Popover - `<button [wcPopover]="tpl">Why?</button>`. Rich, non-modal content anchored to its
 * trigger (CDK connected overlay, flips at viewport edges). Opens on click/Enter; hover-open only for
 * pure previews (300 ms delay, stays open while hovered - WCAG 1.4.13). Esc closes and returns focus.
 * On phones it becomes a bottom sheet (RS-06). Style the content with the `.wc-popover` panel class.
 */
@Directive({
  selector: '[wcPopover]',
  exportAs: 'wcPopover',
  host: {
    '[attr.aria-expanded]': 'open()',
    '[attr.aria-controls]': 'open() ? panelId : null',
    'aria-haspopup': 'dialog',
    '(click)': 'toggle()',
    '(mouseenter)': 'hover(true)',
    '(mouseleave)': 'hover(false)',
  },
})
export class WcPopover {
  readonly wcPopover = input.required<TemplateRef<unknown>>();
  readonly trigger = input<'click' | 'hover'>('click');
  readonly position = input<'above' | 'below' | 'start' | 'end'>('below');
  readonly label = input<string>('');

  readonly open = signal(false);
  protected readonly panelId = wcUniqueId('wc-popover');
  private readonly overlay = inject(Overlay);
  private readonly vcr = inject(ViewContainerRef);
  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly bp = inject(WcBreakpoints);
  private ref: OverlayRef | null = null;
  private hoverTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.hoverTimer);
      this.ref?.dispose();
    });
  }

  toggle(): void {
    if (this.open()) {
      this.close();
    } else {
      this.show();
    }
  }

  protected hover(entering: boolean): void {
    if (this.trigger() !== 'hover' || this.bp.coarse()) {
      return;
    }
    clearTimeout(this.hoverTimer);
    this.hoverTimer = setTimeout(() => (entering ? this.show() : this.close(false)), entering ? 300 : 200);
  }

  show(): void {
    if (this.open()) {
      return;
    }
    const sheet = this.bp.isXs();
    this.ref = this.overlay.create({
      positionStrategy: sheet
        ? this.overlay.position().global().bottom('0').centerHorizontally()
        : this.overlay.position().flexibleConnectedTo(this.el).withPositions(POSITIONS[this.position()]).withPush(true),
      hasBackdrop: sheet || this.trigger() === 'click',
      backdropClass: sheet ? 'wc-overlay-backdrop-light' : 'cdk-overlay-transparent-backdrop',
      panelClass: sheet ? ['wc-popover-pane', 'wc-popover-pane--sheet'] : ['wc-popover-pane'],
      width: sheet ? '100vw' : undefined,
      scrollStrategy: this.overlay.scrollStrategies.reposition(),
    });
    this.ref.attach(new TemplatePortal(this.wcPopover(), this.vcr));
    const pane = this.ref.overlayElement;
    pane.id = this.panelId;
    pane.setAttribute('role', 'dialog');
    if (this.label()) {
      pane.setAttribute('aria-label', this.label());
    }
    pane.addEventListener('mouseenter', () => clearTimeout(this.hoverTimer));
    pane.addEventListener('mouseleave', () => this.hover(false));
    this.ref.backdropClick().subscribe(() => this.close());
    this.ref.keydownEvents().subscribe((e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        this.close();
      }
    });
    this.open.set(true);
  }

  close(restoreFocus = true): void {
    this.ref?.dispose();
    this.ref = null;
    if (this.open()) {
      this.open.set(false);
      if (restoreFocus) {
        this.el.nativeElement.focus();
      }
    }
  }
}

/**
 * B8.6 Tooltip - `<button wcTooltip="Download">`. matTooltip with a 300 ms hover delay, shown at once on
 * keyboard focus, dismissed with Esc (WCAG 1.4.13). On coarse pointers it opens on tap (RS-12).
 * Supplementary only - never the only route to task information.
 */
@Directive({
  selector: '[wcTooltip]',
  hostDirectives: [{ directive: MatTooltip, inputs: ['matTooltipPosition: wcTooltipPosition'] }],
  host: { '(click)': 'tap()' },
})
export class WcTooltip {
  readonly wcTooltip = input.required<string>();
  private readonly tooltip = inject(MatTooltip);
  private readonly bp = inject(WcBreakpoints);

  constructor() {
    this.tooltip.showDelay = 300;
    this.tooltip.touchGestures = 'off';
    effect(() => {
      this.tooltip.message = this.wcTooltip();
    });
  }

  protected tap(): void {
    if (this.bp.coarse()) {
      this.tooltip.toggle();
    }
  }
}
