import { WcLabelPipe } from '../core/text';
import { TranslocoPipe } from '@jsverse/transloco';
import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';
import { MatMenu, MatMenuItem, MatMenuTrigger } from '@angular/material/menu';
import { LucideChevronDown } from '@lucide/angular';
import { WcIcon } from '../core/icon.component';
import { WcIconRef } from '../core/types';

/**
 * B3.4 Split button: a default action plus close alternatives ("Export CSV" + Excel).
 * Two tab stops; the chevron is named, has aria-haspopup/expanded and rotates when open.
 */
@Component({
  selector: 'wc-split-button',
  imports: [WcIcon, MatMenu, MatMenuItem, MatMenuTrigger, TranslocoPipe, WcLabelPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wc-split-button', '[class]': '"wc-split-button--" + variant()' },
  template: `
    <button type="button" class="wc-split-button__main" (click)="action.emit()">
      @if (icon()) {
        <wc-icon [icon]="icon()!" size="xs" />
      }
      {{ label() | wcLabel }}
    </button>
    <button
      type="button"
      class="wc-split-button__more"
      [attr.aria-label]="moreLabel() || ('wc.splitButton.more' | transloco)"
      [matMenuTriggerFor]="menu"
      (menuOpened)="open.set(true)"
      (menuClosed)="open.set(false)"
    >
      <wc-icon [icon]="chevron" size="xs" [class.wc-split-button__chevron--open]="open()" class="wc-split-button__chevron" />
    </button>
    <mat-menu #menu="matMenu" xPosition="before">
      @for (o of options(); track o.id) {
        <button mat-menu-item type="button" (click)="optionSelect.emit(o.id)">{{ o.label | wcLabel }}</button>
      }
    </mat-menu>
  `,
  styles: `
    :host {
      --_bg: transparent;
      --_bg-hover: var(--color-aurum-50);
      --_fg: var(--color-btn-active);
      --_divider: var(--color-btn-active);
      display: inline-flex;
      border: 1px solid var(--color-btn-active);
      border-radius: var(--wc-radius-control);
      background: var(--_bg);
      vertical-align: middle;
    }
    :host(.wc-split-button--primary) {
      --_bg: var(--color-btn-active);
      --_bg-hover: var(--color-btn-hover);
      --_fg: var(--color-slate-0);
      --_divider: color-mix(in srgb, var(--color-slate-0) 55%, transparent);
    }
    button {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-height: max(36px, var(--wc-target-comfortable));
      border: 0;
      background: transparent;
      color: var(--_fg);
      font: var(--wc-type-button);
      cursor: pointer;
      transition: background-color 0.15s ease;
    }
    button:hover { background: var(--_bg-hover); }
    .wc-split-button__main { padding: 7px 20px 7px 23px; border-radius: 7px 0 0 7px; }
    .wc-split-button__more {
      justify-content: center;
      width: 38px;
      border-inline-start: 1px solid var(--_divider);
      border-radius: 0 7px 7px 0;
    }
    .wc-split-button__chevron { transition: transform var(--wc-motion-control) ease; }
    .wc-split-button__chevron--open { transform: rotate(180deg); }
  `,
})
export class WcSplitButton {
  readonly label = input.required<string>();
  /** Accessible name of the chevron; defaults to the library's "More options". */
  readonly moreLabel = input<string>('');
  readonly variant = input<'primary' | 'ghost'>('ghost');
  readonly icon = input<WcIconRef | null>(null);
  readonly options = input<{ id: string; label: string }[]>([]);
  readonly action = output<void>();
  readonly optionSelect = output<string>();

  protected readonly open = signal(false);
  protected readonly chevron = LucideChevronDown;
}
