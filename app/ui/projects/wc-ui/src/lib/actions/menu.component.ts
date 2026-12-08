import { WcLabelPipe } from '../core/text';
import { TranslocoPipe } from '@jsverse/transloco';
import { ChangeDetectionStrategy, Component, computed, input, model, output, viewChild } from '@angular/core';
import { MatDivider } from '@angular/material/divider';
import { MatMenu, MatMenuItem } from '@angular/material/menu';
import { LucideStar } from '@lucide/angular';
import { WcIcon } from '../core/icon.component';
import { WcMenuItem } from '../core/types';
import { MatTooltip } from '@angular/material/tooltip';

/**
 * B3.5 Menu: a list of commands from a trigger. Destructive items sit last, below a divider, in
 * Error 600 (DA-10); disabled items show their reason as secondary text. Items that open a dialog end
 * in "…". Use: `<button wcIconButton [matMenuTriggerFor]="m.panel()" …></button><wc-menu #m [items]="items" (select)="…" />`.
 */
@Component({
  selector: 'wc-menu',
  exportAs: 'wcMenu',
  imports: [MatMenu, MatMenuItem, MatDivider, WcIcon, WcLabelPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <mat-menu #panel="matMenu" [xPosition]="xPosition()" class="wc-menu-panel">
      @for (i of safe(); track i.id) {
        <button mat-menu-item [disabled]="!!i.disabledReason" (click)="itemSelect.emit(i.id)">
          @if (i.icon) {<wc-icon [icon]="i.icon" size="sm" />}
          <span class="wc-menu__text">
            <span>{{ i.label | wcLabel }}</span>
            @if (i.disabledReason) {<small>{{ i.disabledReason }}</small>}
          </span>
          @if (i.shortcut) {<kbd class="wc-menu__kbd">{{ i.shortcut }}</kbd>}
        </button>
      }
      @if (destructive().length && safe().length) {
        <mat-divider />
      }
      @for (i of destructive(); track i.id) {
        <button mat-menu-item class="wc-menu__danger" [disabled]="!!i.disabledReason" (click)="itemSelect.emit(i.id)">
          @if (i.icon) {<wc-icon [icon]="i.icon" size="sm" />}
          <span class="wc-menu__text">
            <span>{{ i.label | wcLabel }}</span>
            @if (i.disabledReason) {<small>{{ i.disabledReason }}</small>}
          </span>
        </button>
      }
    </mat-menu>
  `,
  styles: `
    .wc-menu__text { display: inline-flex; flex-direction: column; line-height: 1.25; }
    .wc-menu__text small { font: var(--wc-type-body-s); color: var(--wc-color-text-secondary); }
    .wc-menu__danger { color: var(--color-error-600); --mat-menu-item-icon-color: var(--color-error-600); }
    .wc-menu__danger wc-icon { color: var(--color-error-600); }
    .wc-menu__kbd { margin-inline-start: auto; padding: 0 6px; border: 1px solid var(--color-slate-300); border-radius: var(--wc-radius-inner); font: var(--wc-type-body-s-bold); }
  `,
})
export class WcMenu {
  readonly items = input.required<WcMenuItem[]>();
  readonly xPosition = input<'before' | 'after'>('before');
  readonly itemSelect = output<string>();

  /** The MatMenu to pass to `[matMenuTriggerFor]`. */
  readonly panel = viewChild.required<MatMenu>('panel');
  protected readonly safe = computed(() => this.items().filter((i) => !i.destructive));
  protected readonly destructive = computed(() => this.items().filter((i) => i.destructive));
}

/**
 * B3.7 Favourite toggle: 32 x 32 star; outline Aurum 600 when off, filled when on; aria-pressed.
 * Optimistic: the owner reverts and toasts on failure ("Added to favourites" / "Removed from favourites").
 */
@Component({
  selector: 'wc-favourite',
  imports: [WcIcon, MatTooltip, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wc-favourite' },
  template: `
    <button
      type="button"
      class="wc-fav"
      [attr.aria-label]="'wc.favourite.label' | transloco: { name: recordName() }"
      [attr.aria-pressed]="on()"
      [matTooltip]="(on() ? 'wc.favourite.remove' : 'wc.favourite.add') | transloco"
      (click)="on.set(!on())"
    >
      <wc-icon [icon]="star" size="sm" [filled]="on()" />
    </button>
  `,
  styles: `
    :host { display: inline-flex; }
    .wc-fav {
      display: inline-grid; place-items: center; width: max(32px, var(--wc-target-min)); height: max(32px, var(--wc-target-min));
      padding: 0; border: 0; border-radius: var(--wc-radius-control); background: none; color: var(--color-icon-action); cursor: pointer;
      transition: background-color var(--wc-motion-control) ease;
    }
    .wc-fav:hover { background: var(--color-aurum-50); }
  `,
})
export class WcFavourite {
  readonly recordName = input.required<string>();
  readonly on = model<boolean>(false);
  protected readonly star = LucideStar;
}
