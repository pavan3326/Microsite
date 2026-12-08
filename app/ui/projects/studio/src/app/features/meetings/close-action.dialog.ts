import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { MeetingApi } from '@wc/api/lib/domains/meeting/meeting.api';
import type { MeetingAction } from '@wc/api/lib/domains/meeting/meeting.models';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcBanner } from '@wc/ui/lib/feedback';
import { WcField, WcInput, WcSegmented } from '@wc/ui/lib/forms';
import { WcDialogShell } from '@wc/ui/lib/overlays';
import { firstValueFrom } from 'rxjs';
import { problemText } from './meeting-context';

export interface CloseActionDialogData {
  readonly action: MeetingAction;
}

/** Is a closing note good enough to send? Exported for the unit tests: blank or spaces only is not. */
export function closeNoteReason(note: string, reason: string): string {
  return note.trim() ? '' : reason;
}

/**
 * Close an action (DS-MTG-03): Done or Dropped, and the note the service requires ("Say what was done, or why it was
 * dropped"). The Close button stays unavailable, with that reason, until the note has words in it.
 */
@Component({
  selector: 'ds-close-action',
  imports: [WcDialogShell, WcButton, WcBanner, WcField, WcInput, WcSegmented, FormsModule, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <wc-dialog [title]="'meetings.actions.closeTitle' | transloco" [subtitle]="data.action.text ?? ''">
      <div class="ds-close">
        @if (error()) {
          <wc-banner tone="error" scope="form" [title]="'meetings.actions.failed' | transloco" [body]="error()" [announce]="true" />
        }
        <wc-segmented [label]="'meetings.actions.outcome' | transloco" [options]="outcomes" [value]="status()" (valueChange)="status.set($event ?? 'DONE')" />
        <wc-field [label]="'meetings.actions.note' | transloco" [required]="true" [maxLength]="4000" [hint]="(status() === 'DROPPED' ? 'meetings.actions.noteHintDropped' : 'meetings.actions.noteHintDone') | transloco">
          <textarea wcInput rows="4" [ngModel]="note()" (ngModelChange)="note.set($event)" data-testid="DS-MTG-03__close-note"></textarea>
        </wc-field>
      </div>
      <div wcDialogFooter class="ds-close__foot">
        <button wcButton variant="ghost" type="button" (click)="ref.close()">{{ 'common.cancel' | transloco }}</button>
        <button wcButton variant="primary" type="button" [loading]="busy()" [disabledReason]="reason()" (click)="save()" data-testid="DS-MTG-03__close-save">
          {{ (status() === 'DROPPED' ? 'meetings.actions.dropAction' : 'meetings.actions.closeAction') | transloco }}
        </button>
      </div>
    </wc-dialog>
  `,
  styles: `.ds-close { display: grid; gap: var(--wc-space-4); } .ds-close__foot { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: var(--wc-space-3); width: 100%; }`,
})
export class CloseActionDialog {
  protected readonly data = inject<CloseActionDialogData>(MAT_DIALOG_DATA);
  protected readonly ref = inject<MatDialogRef<CloseActionDialog, MeetingAction>>(MatDialogRef);
  private readonly api = inject(MeetingApi);
  private readonly i18n = inject(TranslocoService);

  protected readonly outcomes = [
    { value: 'DONE' as const, label: this.i18n.translate('meetings.actions.outcomeDone') },
    { value: 'DROPPED' as const, label: this.i18n.translate('meetings.actions.outcomeDropped') },
  ];
  protected readonly status = signal<'DONE' | 'DROPPED'>('DONE');
  protected readonly note = signal('');
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly reason = computed(() => closeNoteReason(this.note(), this.i18n.translate('meetings.actions.noteNeeded')));

  protected async save(): Promise<void> {
    if (this.reason() || this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      this.ref.close(await firstValueFrom(this.api.closeAction(this.data.action.id, this.data.action.version, this.note().trim(), this.status())));
    } catch (e) {
      this.error.set(problemText(e, this.i18n.translate('meetings.actions.failed')));
    } finally {
      this.busy.set(false);
    }
  }
}
