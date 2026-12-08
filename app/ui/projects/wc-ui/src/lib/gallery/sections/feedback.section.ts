import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatDialogRef } from '@angular/material/dialog';
import { WcButton } from '../../actions/button.component';
import { WcLink } from '../../actions/link.component';
import { WcBanner } from '../../feedback/banner.component';
import { WcProgressBar } from '../../feedback/progress-bar.component';
import { WcSkeleton } from '../../feedback/skeleton.component';
import { WcSpinner } from '../../feedback/spinner.component';
import { WcState } from '../../feedback/state.component';
import { WcToastService } from '../../feedback/toast.service';
import { WcField } from '../../forms/field.component';
import { WcInput } from '../../forms/input.directive';
import { WcSelect } from '../../forms/select.component';
import { WcDialog, WcDialogShell } from '../../overlays/dialog';
import { WcPopover, WcTooltip } from '../../overlays/popover.directive';
import { WC_SIDE_PANEL_DATA, WcSidePanel, WcSidePanelRef, WcSidePanelShell } from '../../overlays/side-panel';
import { WcDescriptionList } from '../../data/description-list.component';
import { WcGrounding } from '../../domain/grounding.component';
import { G_GROUNDING } from '../gallery.data';
import { GALLERY_STYLES } from '../gallery.styles';

/** A demo dialog: "Raise task" (<= 5 fields, dialog per 04 section 6). */
@Component({
  selector: 'wc-gallery-task-dialog',
  imports: [WcDialogShell, WcField, WcInput, WcSelect, WcButton, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <wc-dialog title="Raise task" subtitle="Cedar account">
      <div class="g-stack">
        <wc-field label="Task" [required]="true"><input wcInput [(ngModel)]="task" placeholder="For example, chase the P60" /></wc-field>
        <wc-field label="Assign to"><wc-select [options]="people" [value]="'manager-a'" /></wc-field>
        <wc-field label="Details" [maxLength]="280"><textarea wcInput [(ngModel)]="details"></textarea></wc-field>
      </div>
      <ng-container wcDialogFooter>
        <button wcButton variant="ghost" (click)="ref.close()">Cancel</button>
        <button wcButton variant="primary" (click)="ref.close(true)">Raise task</button>
      </ng-container>
    </wc-dialog>
  `,
  styles: [GALLERY_STYLES],
})
export class WcGalleryTaskDialog {
  protected readonly ref = inject(MatDialogRef);
  protected task = '';
  protected details = '';
  protected readonly people = [
    { value: 'manager-a', label: 'Sample Manager A (you)' },
    { value: 'priya', label: 'Priya Shah' },
  ];
}

/** A demo side panel: grounding detail. */
@Component({
  selector: 'wc-gallery-panel',
  imports: [WcSidePanelShell, WcGrounding, WcDescriptionList, WcButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <wc-side-panel [title]="data.title" subtitle="Deep-linked with ?panel=…">
      <div class="g-stack">
        <wc-grounding [alert]="grounding" variant="panel" />
        <wc-description-list [pairs]="[{ term: 'Opened', value: '2026-08-14', kind: 'date' }, { term: 'Owner', value: 'Sample Manager A' }]" variant="inline" />
      </div>
      <div wcPanelFooter class="g-row">
        <button wcButton variant="ghost" (click)="ref.close()">Close</button>
        <button wcButton variant="primary" (click)="ref.close()">Book review meeting</button>
      </div>
    </wc-side-panel>
  `,
  styles: [':host { display: block; height: 100%; }', GALLERY_STYLES],
})
export class WcGalleryPanel {
  protected readonly data = inject<{ title: string }>(WC_SIDE_PANEL_DATA);
  protected readonly ref = inject(WcSidePanelRef);
  protected readonly grounding = G_GROUNDING;
}

/** Gallery: B7 feedback and B8 overlays. */
@Component({
  selector: 'wc-gallery-feedback',
  imports: [WcBanner, WcButton, WcLink, WcSkeleton, WcSpinner, WcProgressBar, WcState, WcPopover, WcTooltip, WcGrounding],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './feedback.section.html',
  styles: [GALLERY_STYLES],
})
export class WcGalleryFeedback {
  private readonly toasts = inject(WcToastService);
  private readonly dialog = inject(WcDialog);
  private readonly panel = inject(WcSidePanel);
  protected readonly grounding = G_GROUNDING;
  protected readonly lastResult = signal('');
  protected readonly progress = signal(6);

  protected toastUndo(): void {
    this.toasts.show({ message: 'Task archived: chase P60 from Mr Patel', undo: () => this.lastResult.set('Undo pressed') });
  }

  protected toastInfo(): void {
    this.toasts.show({ tone: 'info', message: 'Your report is being generated. We’ll notify you when it’s ready.', action: { label: 'View', run: () => undefined } });
  }

  protected toastError(): void {
    this.toasts.show({ tone: 'error', message: 'Export of the client book could not be completed' });
  }

  protected toastBurst(): void {
    ['Note added to Cedar account', 'Task completed for Birch account', 'Meeting booked for Alder account', 'Document filed for Elm account', 'Reminder sent for Fir account'].forEach((m) =>
      this.toasts.show({ message: m }),
    );
  }

  protected async confirmDanger(): Promise<void> {
    const ok = await this.dialog.confirm({
      tone: 'danger',
      title: 'Abandon the onboarding case for Rebecca Lowe?',
      body: 'The case will close as Abandoned and Rebecca Lowe will not become a client. The case, its documents and screening results are kept for the retention period. This cannot be undone.',
      confirmLabel: 'Abandon case',
    });
    this.lastResult.set(ok ? 'Case abandoned' : 'Cancelled');
  }

  protected async confirmTyped(): Promise<void> {
    const ok = await this.dialog.confirm({
      tone: 'danger',
      title: 'Supersede suitability report SR-2026-00812?',
      body: 'The Cedar account received this report on 14 Sep 2026. It will be marked Superseded and stays in the document vault. This cannot be undone.',
      confirmLabel: 'Supersede report',
      typedValue: 'SR-2026-00812',
      typedReason: 'Type the report reference to continue',
    });
    this.lastResult.set(ok ? 'Report superseded' : 'Cancelled');
  }

  protected async confirmDiscard(): Promise<void> {
    const ok = await this.dialog.confirmDiscard('Add asset', 3);
    this.lastResult.set(ok ? 'Changes discarded' : 'Kept editing');
  }

  protected openDialog(): void {
    this.dialog.open(WcGalleryTaskDialog, { size: 'medium', dirtyCheck: () => true, surfaceName: 'Raise task' });
  }

  protected openPanel(width: 'standard' | 'wide', modal: boolean): void {
    this.panel.open(WcGalleryPanel, {
      data: { title: 'Birch account — review overdue' },
      width,
      modal,
      label: 'Alert detail',
    });
  }

  protected step(): void {
    this.progress.update((p) => Math.min(50, p + 11));
  }
}
