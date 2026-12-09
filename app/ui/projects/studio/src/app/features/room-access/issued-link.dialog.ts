import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { TranslocoPipe } from '@jsverse/transloco';
import type { InviteIssued } from '@wc/api/lib/domains/room/room.models';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcField, WcInput } from '@wc/ui/lib/forms';
import { WcDatePipe } from '@wc/ui/lib/format/pipes';
import { WcDialogShell } from '@wc/ui/lib/overlays';

/**
 * The personal link, shown once (the service keeps only its fingerprint). Copy puts it on the clipboard; the field is
 * read-only and selectable for a browser that blocks the clipboard.
 */
@Component({
  selector: 'ds-issued-link',
  imports: [WcDialogShell, WcButton, WcField, WcInput, TranslocoPipe, WcDatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <wc-dialog [title]="'roomAccess.link.title' | transloco: { name: data.guest.name }" [subtitle]="data.guest.roleTitle">
      <div class="ds-link">
        <p class="ds-link__body">{{ 'roomAccess.link.body' | transloco: { name: data.guest.name } }}</p>
        <wc-field [label]="'roomAccess.link.label' | transloco" [hint]="'roomAccess.link.until' | transloco: { date: (data.invite.expiresOn | wcDate: 'long') }">
          <input wcInput type="text" readonly [value]="data.invite.link" (focus)="select($event)" data-testid="DS-SEL-01__link" />
        </wc-field>
        <p class="ds-link__copied" aria-live="polite">{{ copied() ? ('roomAccess.link.copied' | transloco) : '' }}</p>
      </div>
      <div wcDialogFooter class="ds-link__foot">
        <button wcButton variant="ghost" type="button" (click)="ref.close()" data-testid="DS-SEL-01__link-done">{{ 'roomAccess.link.done' | transloco }}</button>
        <button wcButton variant="primary" type="button" (click)="copy()" data-testid="DS-SEL-01__link-copy">{{ 'roomAccess.link.copy' | transloco }}</button>
      </div>
    </wc-dialog>
  `,
  styles: `
    .ds-link { display: grid; gap: var(--wc-space-3); }
    .ds-link__body { margin: 0; font: var(--wc-type-body-m); }
    .ds-link__copied { margin: 0; min-height: 1.4em; font: var(--wc-type-body-s-bold); color: var(--color-status-success, inherit); }
    .ds-link__foot { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: var(--wc-space-3); width: 100%; }
  `,
})
export class IssuedLinkDialog {
  protected readonly data = inject<InviteIssued>(MAT_DIALOG_DATA);
  protected readonly ref = inject<MatDialogRef<IssuedLinkDialog>>(MatDialogRef);
  protected readonly copied = signal(false);

  protected select(e: Event): void {
    (e.target as HTMLInputElement).select();
  }

  protected async copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.data.invite.link);
      this.copied.set(true);
    } catch {
      this.copied.set(false);
    }
  }
}
