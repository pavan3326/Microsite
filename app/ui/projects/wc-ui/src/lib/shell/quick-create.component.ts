import { WcLabelPipe } from '../core/text';
import { TranslocoPipe } from '@jsverse/transloco';
import { ChangeDetectionStrategy, Component, input, output, viewChild } from '@angular/core';
import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { LucidePlus } from '@lucide/angular';
import { WcIcon } from '../core/icon.component';
import { WcQuickCreateItem, WcQuickCreateKind } from './shell.models';

/**
 * Quick create (03 B1.6, PP-GLB-03): New enquiry · New lead · Task · Note · Book meeting. Items the
 * role cannot use are not passed in (entitlement is applied by the application).
 * TODO(wc-ui): swap to `wc-menu` when it ships.
 */
@Component({
  selector: 'wc-quick-create',
  imports: [CdkMenuTrigger, CdkMenu, CdkMenuItem, WcIcon, TranslocoPipe, WcLabelPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button
      type="button"
      class="wc-shell-hbtn wc-shell-hbtn--create"
      [cdkMenuTriggerFor]="menu"
      [cdkMenuPosition]="[{ originX: 'end', originY: 'bottom', overlayX: 'end', overlayY: 'top', offsetY: 8 }]"
      aria-haspopup="menu"
      [attr.aria-label]="'wc.quickCreate.label' | transloco"
      aria-keyshortcuts="C"
      data-testid="PP-GLB-03__trigger"
    >
      <wc-icon [icon]="plus" size="sm" /><span>{{ 'wc.quickCreate.create' | transloco }}</span>
    </button>
    <ng-template #menu>
      <div cdkMenu class="wc-shell-menu" data-testid="PP-GLB-03__menu">
        @for (item of items(); track item.kind) {
          <button cdkMenuItem class="wc-shell-menu__item" (cdkMenuItemTriggered)="create.emit(item.kind)" [attr.data-testid]="'PP-GLB-03__' + item.kind">
            <wc-icon [icon]="item.icon" size="sm" />
            <span class="wc-shell-menu__grow">{{ item.label | wcLabel }}</span>
            @if (item.shortcut) {
              <small class="wc-shell-menu__hint">{{ item.shortcut }}</small>
            }
          </button>
        }
      </div>
    </ng-template>
  `,
})
export class WcQuickCreate {
  readonly items = input.required<readonly WcQuickCreateItem[]>();
  readonly create = output<WcQuickCreateKind>();

  protected readonly plus = LucidePlus;
  private readonly trigger = viewChild(CdkMenuTrigger);

  /** Opens the menu (the "C" shortcut, 04 §12.1). */
  open(): void {
    this.trigger()?.open();
  }
}
