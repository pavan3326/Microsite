import { ChangeDetectionStrategy, Component, computed, effect, inject, input, isDevMode, model } from '@angular/core';
import { MatTooltip } from '@angular/material/tooltip';
import { WcIcon } from '../core/icon.component';
import { WcIconRef } from '../core/types';

export type WcIconButtonVariant = 'plain' | 'tile' | 'outline-inverse' | 'danger';

/**
 * B3.2 Icon button - `<button wcIconButton [icon]="LucideDownload" label="Download"></button>`.
 * The label is the accessible name and the tooltip (BT-11). 38 x 38 (toolbars) or 32 x 32 (dense rows),
 * 44 x 44 on coarse pointers. `pressed` renders a toggle with aria-pressed.
 */
@Component({
  // eslint-disable-next-line @angular-eslint/component-selector -- attribute component on a native element (03 B3.1 API: button[wcButton])
  selector: 'button[wcIconButton], a[wcIconButton]',
  imports: [WcIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  hostDirectives: [MatTooltip],
  host: {
    class: 'wc-icon-button',
    '[class]': '"wc-icon-button--" + variant()',
    '[class.wc-icon-button--dense]': 'size() === "dense"',
    '[class.wc-icon-button--pressed]': 'pressed() === true',
    '[class.wc-icon-button--actionable]': 'actionable()',
    '[attr.aria-label]': 'label()',
    '[attr.aria-pressed]': 'pressed() === null ? null : pressed()',
    '[attr.aria-disabled]': 'disabledReason() ? "true" : null',
    '[attr.type]': '"button"',
    '(click)': 'toggle()',
  },
  template: `<wc-icon [icon]="icon()" [size]="iconSize()" />
    @if (badge()) {
      <span class="wc-icon-button__dot" aria-hidden="true"></span>
    }`,
  styles: `
    :host {
      --_size: 38px;
      --_fg: var(--color-icon-default);
      --_bg: transparent;
      position: relative;
      display: inline-grid;
      place-items: center;
      flex: none;
      width: max(var(--_size), var(--wc-target-min));
      height: max(var(--_size), var(--wc-target-min));
      padding: 0;
      border: 1px solid transparent;
      border-radius: var(--wc-radius-control);
      background: var(--_bg);
      color: var(--_fg);
      cursor: pointer;
      -webkit-tap-highlight-color: transparent;
      transition: background-color 0.15s ease, color 0.15s ease, border-color 0.15s ease;
    }
    :host(.wc-icon-button--dense) { --_size: 32px; }
    :host(.wc-icon-button--actionable) { --_fg: var(--color-icon-action); }
    :host(:hover) { --_bg: var(--color-aurum-50); }
    :host(:active) { --_bg: var(--color-aurum-100); }
    :host(.wc-icon-button--tile) { --_bg: var(--color-aurum-50); --_fg: var(--color-icon-action); }
    :host(.wc-icon-button--tile:hover) { --_bg: var(--color-aurum-100); }
    :host(.wc-icon-button--tile:active) { --_bg: var(--color-aurum-200); }
    :host(.wc-icon-button--outline-inverse) {
      --_fg: var(--color-slate-0);
      border-color: color-mix(in srgb, var(--color-slate-0) 22%, transparent);
    }
    :host(.wc-icon-button--outline-inverse:hover) { --_bg: var(--color-forest-800); }
    :host(.wc-icon-button--danger) { --_fg: var(--wc-color-icon-destructive); }
    :host(.wc-icon-button--danger:hover) { --_bg: var(--color-error-100); }
    :host(.wc-icon-button--pressed) { --_bg: var(--color-aurum-200); --_fg: var(--color-aurum-800); }
    :host(:disabled),
    :host([aria-disabled='true']) { --_fg: var(--color-icon-disabled); --_bg: transparent; cursor: not-allowed; }
    .wc-icon-button__dot {
      position: absolute;
      top: 6px;
      inset-inline-end: 6px;
      width: 8px;
      height: 8px;
      border-radius: var(--wc-radius-pill);
      background: var(--color-aurum-600);
      box-shadow: 0 0 0 2px var(--color-container);
    }
  `,
})
export class WcIconButton {
  readonly label = input.required<string>();
  readonly icon = input.required<WcIconRef>();
  readonly variant = input<WcIconButtonVariant>('plain');
  readonly size = input<'default' | 'dense'>('default');
  /** Actionable icons are Aurum 600 ("Aurum marks actionable"); inert ones Slate 800. */
  readonly actionable = input<boolean>(true);
  readonly pressed = model<boolean | null>(null);
  readonly disabledReason = input<string>('');
  /** A presence dot (e.g. "column set modified"). */
  readonly badge = input<boolean>(false);

  protected readonly iconSize = computed(() => (this.size() === 'dense' ? 16 : 20));
  private readonly tooltip = inject(MatTooltip);

  constructor() {
    this.tooltip.showDelay = 300;
    this.tooltip.touchGestures = 'off';
    effect(() => {
      const reason = this.disabledReason();
      this.tooltip.message = reason ? `${this.label()} - ${reason}` : this.label();
      if (isDevMode() && !this.label()) {
        throw new Error('wcIconButton requires a label (accessible name).');
      }
    });
  }

  protected toggle(): void {
    if (this.pressed() !== null && !this.disabledReason()) {
      this.pressed.set(!this.pressed());
    }
  }
}
