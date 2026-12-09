import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { TranslocoPipe } from '@jsverse/transloco';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcBanner } from '@wc/ui/lib/feedback';
import { WcField, WcInput } from '@wc/ui/lib/forms';
import { WcDialogShell } from '@wc/ui/lib/overlays';
import { Observable, firstValueFrom } from 'rxjs';
import { isStale, problemText } from './admin.shared';

export interface NoteDialogData<T> {
  readonly title: string;
  readonly subtitle?: string;
  readonly body: string;
  readonly label: string;
  readonly hint?: string;
  /** When set, the text box starts with it (a rename). */
  readonly initial?: string;
  readonly required: boolean;
  readonly multiline: boolean;
  readonly maxLength: number;
  readonly confirmLabel: string;
  readonly danger?: boolean;
  readonly fillReason: string;
  readonly failed: string;
  /** Sends the change; a refusal stays in the dialog with the service's sentence. */
  readonly send: (text: string) => Observable<T>;
  readonly testId: string;
}

export type NoteDialogResult<T> = { readonly kind: 'done'; readonly value: T } | { readonly kind: 'stale' };

/**
 * One question and a short text: the reason to remove a role, a note to reject, a new name for a list value. The
 * dialog sends the change itself, so a refusal is read where the text was typed and the text is not lost.
 */
@Component({
  selector: 'ds-adm-note',
  imports: [WcDialogShell, WcButton, WcBanner, WcField, WcInput, FormsModule, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <wc-dialog [title]="data.title" [subtitle]="data.subtitle ?? ''">
      <div class="ds-note">
        @if (error()) {
          <wc-banner tone="error" scope="form" [title]="data.failed" [body]="error()" [announce]="true" />
        }
        @if (data.body) { <p class="ds-note__body">{{ data.body }}</p> }
        <wc-field [label]="data.label" [hint]="data.hint ?? ''" [required]="data.required" [maxLength]="data.maxLength">
          @if (data.multiline) {
            <textarea wcInput rows="3" [attr.maxlength]="data.maxLength" [ngModel]="text()" (ngModelChange)="text.set($event)" [attr.data-testid]="data.testId + '-text'"></textarea>
          } @else {
            <input wcInput type="text" [attr.maxlength]="data.maxLength" [ngModel]="text()" (ngModelChange)="text.set($event)" (keydown.enter)="save()" [attr.data-testid]="data.testId + '-text'" />
          }
        </wc-field>
      </div>
      <div wcDialogFooter class="ds-note__foot">
        <button wcButton variant="ghost" type="button" (click)="ref.close()">{{ 'common.cancel' | transloco }}</button>
        <button wcButton [variant]="data.danger ? 'danger' : 'primary'" type="button" [loading]="busy()" [disabledReason]="reason()" (click)="save()" [attr.data-testid]="data.testId + '-do'">
          {{ data.confirmLabel }}
        </button>
      </div>
    </wc-dialog>
  `,
  styles: `
    .ds-note { display: grid; gap: var(--wc-space-4); }
    .ds-note__body { margin: 0; font: var(--wc-type-body-m); overflow-wrap: anywhere; }
    .ds-note__foot { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: var(--wc-space-3); width: 100%; }
  `,
})
export class NoteDialog<T> {
  protected readonly data = inject<NoteDialogData<T>>(MAT_DIALOG_DATA);
  protected readonly ref = inject<MatDialogRef<NoteDialog<T>, NoteDialogResult<T>>>(MatDialogRef);
  protected readonly text = signal(this.data.initial ?? '');
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly reason = computed(() => (this.data.required && !this.text().trim() ? this.data.fillReason : ''));

  protected async save(): Promise<void> {
    if (this.busy() || this.reason()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      this.ref.close({ kind: 'done', value: await firstValueFrom(this.data.send(this.text().trim())) });
    } catch (e) {
      if (isStale(e)) this.ref.close({ kind: 'stale' });
      else this.error.set(problemText(e, this.data.failed));
    } finally {
      this.busy.set(false);
    }
  }
}
