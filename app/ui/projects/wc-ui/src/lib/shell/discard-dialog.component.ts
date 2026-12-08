import { TranslocoPipe } from '@jsverse/transloco';
import { ChangeDetectionStrategy, Component, Injectable, inject } from '@angular/core';
import { DIALOG_DATA, Dialog, DialogRef } from '@angular/cdk/dialog';
import { LucideTriangleAlert } from '@lucide/angular';
import { firstValueFrom } from 'rxjs';
import { WcIcon } from '../core/icon.component';

export interface WcDiscardDialogData {
  readonly objectName: string;
  readonly saveFailed: boolean;
}

/**
 * "Discard changes?" (03 B8.3): warning variant, small, initial focus on Keep editing, Esc = keep.
 * TODO(wc-ui): swap to `WcDialog.confirm()` when it ships.
 */
@Component({
  selector: 'wc-discard-dialog',
  imports: [WcIcon, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wc-shell-dialog', role: 'alertdialog', 'aria-labelledby': 'wc-discard-title', 'aria-describedby': 'wc-discard-body' },
  template: `
    <span class="wc-shell-dialog__icon" aria-hidden="true"><wc-icon [icon]="warn" size="default" /></span>
    <h2 id="wc-discard-title">{{ 'wc.discardDialog.title' | transloco }}</h2>
    <p id="wc-discard-body">
      @if (data.saveFailed) {
        {{ 'wc.discardDialog.saveFailed' | transloco }}
      } @else {
        {{ 'wc.discardDialog.unsaved' | transloco: { object: data.objectName } }}
      }
    </p>
    <div class="wc-shell-dialog__actions">
      <button type="button" class="wc-shell-btn wc-shell-btn--ghost" cdkFocusInitial (click)="ref.close(false)" data-testid="wc-discard-dialog--keep">{{ 'common.keepEditing' | transloco }}</button>
      <button type="button" class="wc-shell-btn wc-shell-btn--danger" (click)="ref.close(true)" data-testid="wc-discard-dialog--discard">{{ 'wc.discard.confirm' | transloco }}</button>
    </div>
  `,
})
export class WcDiscardDialog {
  protected readonly data = inject<WcDiscardDialogData>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<boolean>>(DialogRef);
  protected readonly warn = LucideTriangleAlert;
}

/** Implements @wc/core's `WcDiscardPrompt` (provide it as `WC_DISCARD_PROMPT`). */
@Injectable({ providedIn: 'root' })
export class WcDiscardDialogService {
  private readonly dialog = inject(Dialog);

  async confirm(options: WcDiscardDialogData): Promise<boolean> {
    const ref = this.dialog.open<boolean, WcDiscardDialogData>(WcDiscardDialog, {
      data: options,
      disableClose: true,
      backdropClass: 'wc-overlay-backdrop',
      panelClass: 'wc-shell-dialog-pane',
    });
    ref.keydownEvents.subscribe((e) => {
      if (e.key === 'Escape') ref.close(false);
    });
    return (await firstValueFrom(ref.closed)) === true;
  }
}
