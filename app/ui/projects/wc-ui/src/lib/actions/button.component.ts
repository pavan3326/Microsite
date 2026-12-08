import { TranslocoPipe } from '@jsverse/transloco';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { MatTooltip } from '@angular/material/tooltip';
import { WcIcon } from '../core/icon.component';
import { WcIconRef } from '../core/types';
import { wcIndicator } from '../feedback/indicator-timing';
import { WcSpinner } from '../feedback/spinner.component';

export type WcButtonVariant = 'primary' | 'ghost' | 'tertiary' | 'danger' | 'danger-ghost';

/**
 * B3.1 Button - `<button wcButton variant="primary">Issue report</button>`.
 * Symphony geometry, exact: 38 px min-height, padding 8 x 24, radius 8, Lato 700 14/22, 16 px icon,
 * 6 px gap, 0.15s ease. Loading (after 300 ms) swaps the label for `loadingLabel`, locks the width,
 * sets aria-busy and swallows clicks (BT-05). `disabledReason` makes the button aria-disabled but
 * focusable, with the reason in a keyboard-reachable tooltip (BT-08).
 */
@Component({
  // eslint-disable-next-line @angular-eslint/component-selector -- attribute component on a native element (03 B3.1 API: button[wcButton])
  selector: 'button[wcButton], a[wcButton]',
  imports: [WcIcon, WcSpinner, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  hostDirectives: [MatTooltip],
  host: {
    class: 'wc-button',
    '[class]': '"wc-button--" + variant()',
    '[class.wc-button--small]': 'size() === "small"',
    '[class.wc-button--full]': 'fullWidth()',
    '[class.wc-button--inactive]': 'inactive()',
    '[class.wc-button--loading]': 'busy()',
    '[attr.aria-disabled]': 'inactive() ? "true" : null',
    '[attr.aria-busy]': 'busy() ? "true" : null',
    '[attr.type]': 'isAnchor ? null : (type() || "button")',
    '[style.min-width]': 'lockedWidth()',
  },
  template: `
    @if (showSpinner()) {
      <wc-spinner size="sm" [delay]="0" [hideLabel]="true" [inverse]="inverseSpinner()" [label]="loadingLabel() || ('wc.button.working' | transloco)" />
    } @else if (icon() && iconPosition() === 'leading') {
      <wc-icon [icon]="icon()!" size="xs" />
    }
    <span class="wc-button__label" [class.wc-button__label--hidden]="showSpinner() && !!loadingLabel()"><ng-content /></span>
    @if (showSpinner() && loadingLabel()) {
      <span class="wc-button__label">{{ loadingLabel() }}</span>
    }
    @if (icon() && iconPosition() === 'trailing' && !showSpinner()) {
      <wc-icon [icon]="icon()!" size="xs" />
    }
  `,
  styles: `
    :host {
      --_bg: transparent;
      --_bd: transparent;
      --_fg: var(--wc-color-action-text); /* ghost and tertiary label: Aurum 800 (wave 11, 4.27 -> 6.26 on the canvas) */
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      min-height: max(38px, var(--wc-target-comfortable));
      padding: 7px 23px; /* 8 x 24 including the 1 px border */
      border: 1px solid var(--_bd);
      border-radius: var(--wc-radius-control);
      background: var(--_bg);
      color: var(--_fg);
      font: var(--wc-type-button);
      text-decoration: none;
      white-space: nowrap;
      cursor: pointer;
      user-select: none;
      box-sizing: border-box;
      vertical-align: middle;
      -webkit-tap-highlight-color: transparent;
      transition:
        background-color 0.15s ease,
        border-color 0.15s ease,
        color 0.15s ease,
        box-shadow 0.15s ease;
    }
    :host(.wc-button--primary) { --_bg: var(--color-btn-active); --_bd: var(--color-btn-active); --_fg: var(--color-btn-text); }
    :host(.wc-button--primary:hover) { --_bg: var(--color-btn-hover); --_bd: var(--color-btn-hover); }
    :host(.wc-button--primary:active) { --_bg: var(--color-btn-pressed); --_bd: var(--color-btn-pressed); }
    :host(.wc-button--ghost) { --_bd: var(--color-btn-active); }
    :host(.wc-button--ghost:hover) { --_bg: var(--color-aurum-50); --_bd: var(--color-btn-hover); }
    :host(.wc-button--ghost:active) { --_bg: var(--color-aurum-100); --_bd: var(--color-btn-pressed); }
    :host(.wc-button--tertiary) { padding-inline: 11px; }
    :host(.wc-button--tertiary:hover) { --_bg: var(--color-aurum-50); }
    :host(.wc-button--tertiary:active) { --_bg: var(--color-aurum-100); }
    :host(.wc-button--danger) { --_bg: var(--color-error-600); --_bd: var(--color-error-600); --_fg: var(--color-slate-0); }
    :host(.wc-button--danger:hover) { --_bg: var(--color-error-700); --_bd: var(--color-error-700); }
    :host(.wc-button--danger:active) { --_bg: var(--color-error-800); --_bd: var(--color-error-800); }
    :host(.wc-button--danger-ghost) { --_bd: var(--color-error-600); --_fg: var(--color-error-600); }
    :host(.wc-button--danger-ghost:hover) { --_bg: var(--color-error-100); }
    :host(.wc-button--danger-ghost:active) { --_bg: var(--color-error-200); }

    :host(:disabled),
    :host(.wc-button--inactive) {
      cursor: not-allowed;
      --_fg: var(--color-btn-disabled-text);
      --_bg: transparent;
      --_bd: var(--color-btn-disabled);
    }
    :host(.wc-button--primary:disabled),
    :host(.wc-button--danger:disabled),
    :host(.wc-button--primary.wc-button--inactive),
    :host(.wc-button--danger.wc-button--inactive) {
      --_bg: var(--color-btn-disabled);
      --_bd: var(--color-btn-disabled);
    }
    :host(.wc-button--tertiary:disabled),
    :host(.wc-button--tertiary.wc-button--inactive) { --_bd: transparent; }
    :host(.wc-button--loading) { cursor: progress; }

    :host(.wc-button--small) {
      min-height: max(32px, var(--wc-target-min));
      padding: 4px 15px;
      font-size: 0.8125rem;
    }
    :host(.wc-button--full) { display: flex; width: 100%; }
    .wc-button__label--hidden { display: none; }
  `,
})
export class WcButton {
  readonly variant = input<WcButtonVariant>('ghost');
  readonly loading = input<boolean>(false);
  readonly loadingLabel = input<string>('');
  readonly disabledReason = input<string>('');
  readonly icon = input<WcIconRef | null>(null);
  readonly iconPosition = input<'leading' | 'trailing'>('leading');
  readonly size = input<'default' | 'small'>('default');
  readonly fullWidth = input<boolean>(false);
  readonly type = input<'button' | 'submit' | 'reset' | ''>('');

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly tooltip = inject(MatTooltip);
  protected readonly isAnchor = this.host.nativeElement.tagName === 'A';

  /** LD-03 / BT-05 (D-014): the spinner appears after 300 ms and, once shown, stays at least 500 ms. */
  protected readonly showSpinner = wcIndicator(() => this.loading());
  protected readonly lockedWidth = signal<string | null>(null);
  protected readonly busy = computed(() => this.loading());
  protected readonly inactive = computed(() => !!this.disabledReason());
  protected readonly inverseSpinner = computed(() => this.variant() === 'primary' || this.variant() === 'danger');

  constructor() {
    // Swallow activation while loading or aria-disabled (capture runs before template listeners).
    const el = this.host.nativeElement;
    const guard = (e: Event) => {
      if (this.loading() || this.inactive()) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    };
    el.addEventListener('click', guard, { capture: true });
    inject(DestroyRef).onDestroy(() => el.removeEventListener('click', guard, { capture: true }));

    this.tooltip.showDelay = 300;
    this.tooltip.touchGestures = 'off';
    effect(() => {
      this.tooltip.message = this.disabledReason();
    });

    // The width is locked from the moment loading starts until the spinner has gone, so the button never jumps.
    effect(() => {
      if (this.loading()) {
        if (!this.lockedWidth()) untracked(() => this.lockedWidth.set(`${el.getBoundingClientRect().width}px`));
      } else if (!this.showSpinner()) {
        untracked(() => this.lockedWidth.set(null));
      }
    });
  }
}
