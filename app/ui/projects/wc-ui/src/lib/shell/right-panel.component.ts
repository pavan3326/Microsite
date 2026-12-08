import { WcLabelPipe } from '../core/text';
import { TranslocoPipe } from '@jsverse/transloco';
import { ChangeDetectionStrategy, Component, ElementRef, afterNextRender, input, model, output, viewChild } from '@angular/core';
import { A11yModule } from '@angular/cdk/a11y';
import { LucideArrowLeft, LucideMaximize2, LucideX } from '@lucide/angular';
import { WcIcon } from '../core/icon.component';

export type WcPanelMode = 'docked' | 'overlay' | 'sheet';

/**
 * Right-panel host (03 B1.1 `aside`): the notification centre, assistant and help render inside it.
 * Mode follows the band (01 D11): docked (non-modal, pushes content) at MD/LG, overlay drawer at SM,
 * full-screen sheet at XS (modal: focus trapped, Back in the header). Esc closes in every mode.
 */
@Component({
  selector: 'wc-right-panel',
  imports: [A11yModule, WcIcon, TranslocoPipe, WcLabelPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'wc-shell-panel',
    '[class.wc-shell-panel--docked]': "mode() === 'docked'",
    '[class.wc-shell-panel--overlay]': "mode() === 'overlay'",
    '[class.wc-shell-panel--sheet]': "mode() === 'sheet'",
    '[class.wc-shell-panel--wide]': "widthToggle() && wide() && mode() === 'docked'",
    '[attr.role]': "mode() === 'docked' ? 'complementary' : 'dialog'",
    '[attr.aria-modal]': "mode() === 'docked' ? null : 'true'",
    '[attr.aria-labelledby]': 'headingId()',
    '(keydown.escape)': 'closed.emit()',
  },
  template: `
    <div class="wc-shell-panel__inner" [cdkTrapFocus]="mode() !== 'docked'">
      <div class="wc-shell-panel__head">
        @if (mode() === 'sheet') {
          <button type="button" class="wc-shell-iconbtn" (click)="closed.emit()" [attr.aria-label]="'common.back' | transloco" [attr.data-testid]="testId() + '__back'">
            <wc-icon [icon]="icons.back" size="sm" />
          </button>
        }
        <ng-content select="[wcPanelLead]" />
        <h2 class="wc-shell-panel__title" [id]="headingId()" tabindex="-1" #heading>{{ title() | wcLabel }}</h2>
        <span class="wc-shell-panel__spacer"></span>
        <ng-content select="[wcPanelActions]" />
        @if (widthToggle() && mode() === 'docked') {
          <!-- Decision GAP-74 (5 Oct 2026): a single-pointer Widen / Narrow toggle (400 / 640 px), no drag handle (WCAG 2.5.7). -->
          <button
            type="button"
            class="wc-shell-iconbtn"
            (click)="wide.set(!wide())"
            [attr.aria-pressed]="wide()"
            [attr.aria-label]="'wc.rightPanel.wide' | transloco"
            [attr.title]="(wide() ? 'wc.rightPanel.narrow' : 'wc.rightPanel.widen') | transloco"
            [attr.data-testid]="testId() + '__width'"
          >
            <wc-icon [icon]="icons.widen" size="sm" />
          </button>
        }
        @if (mode() !== 'sheet') {
          <button type="button" class="wc-shell-iconbtn" (click)="closed.emit()" [attr.aria-label]="'wc.rightPanel.close' | transloco: { title: (title() | wcLabel) }" [attr.data-testid]="testId() + '__close'">
            <wc-icon [icon]="icons.close" size="sm" />
          </button>
        }
      </div>
      <div class="wc-shell-panel__body">
        <ng-content />
      </div>
    </div>
  `,
})
export class WcRightPanel {
  readonly title = input.required<string>();
  readonly mode = input<WcPanelMode>('docked');
  readonly headingId = input('wc-panel-title');
  readonly testId = input('wc-right-panel');
  readonly closed = output<void>();
  /** Offer the Widen / Narrow toggle (docked mode only; Decision GAP-74). */
  readonly widthToggle = input(false);
  /** 640 px instead of 400 px while docked. */
  readonly wide = model(false);

  protected readonly icons = { back: LucideArrowLeft, close: LucideX, widen: LucideMaximize2 };
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');

  constructor() {
    // Opening a panel moves focus to its heading (04 FC-01 "Open a drawer").
    afterNextRender(() => this.heading()?.nativeElement.focus({ preventScroll: true }));
  }
}
