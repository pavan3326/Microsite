import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { MeetingApi } from '@wc/api/lib/domains/meeting/meeting.api';
import type { MeetingAction, MeetingActionUpdate, MeetingPerson } from '@wc/api/lib/domains/meeting/meeting.models';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcBanner } from '@wc/ui/lib/feedback';
import { WcDateInput, WcField, WcInput, WcSelect } from '@wc/ui/lib/forms';
import { WC_SIDE_PANEL_DATA, WcSidePanelRef, WcSidePanelShell } from '@wc/ui/lib/overlays';
import { firstValueFrom } from 'rxjs';
import { MTG, edits, fieldLabel, problemText, toDate, toIsoDate } from './meeting-context';
import { MeetingRefs } from './meeting-refs';

export interface UpdateActionPanelData {
  readonly action: MeetingAction;
  readonly team: readonly MeetingPerson[];
}

/** Statuses an open action can move between here; Done and Dropped go through Close, which asks for the note. */
const OPEN_STATUSES = new Set(['OPEN', 'IN_PROGRESS', 'WAITING_ON_SOMEONE']);

/**
 * Update an action (DS-MTG-03, side panel): what it says, who owns it, when it is due and how it stands. Each field is
 * editable only where the action's access map says so; the rest are shown as text. Only changed fields are sent.
 */
@Component({
  selector: 'ds-update-action',
  imports: [WcSidePanelShell, WcButton, WcBanner, WcField, WcInput, WcSelect, WcDateInput, FormsModule, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <wc-side-panel [title]="'meetings.actions.updateTitle' | transloco" [subtitle]="a.sourceMeeting?.title ?? ''">
      <div class="ds-upd">
        @if (error()) {
          <wc-banner tone="error" scope="form" [title]="'meetings.actions.failed' | transloco" [body]="error()" [announce]="true" />
        }
        <wc-field [label]="label('text')" [required]="true">
          <textarea wcInput rows="3" [readonly]="!edits(a.access, 'text')" [ngModel]="text()" (ngModelChange)="text.set($event)" data-testid="DS-MTG-03__upd-text"></textarea>
        </wc-field>
        <wc-field [label]="label('owner')">
          <wc-select [options]="owners" [value]="owner()" (valueChange)="owner.set($event)" [readonly]="!edits(a.access, 'owner')" data-testid="DS-MTG-03__upd-owner" />
        </wc-field>
        <wc-field [label]="label('dueDate')">
          <wc-date-input [ngModel]="due()" (ngModelChange)="due.set($event)" [readonly]="!edits(a.access, 'dueDate')" data-testid="DS-MTG-03__upd-due" />
        </wc-field>
        <wc-field [label]="label('status')" [hint]="'meetings.actions.statusHint' | transloco">
          <wc-select [options]="statuses()" [value]="status()" (valueChange)="status.set($event)" [readonly]="!edits(a.access, 'status')" data-testid="DS-MTG-03__upd-status" />
        </wc-field>
      </div>
      <div wcPanelFooter>
        <button wcButton variant="ghost" type="button" (click)="ref.close()">{{ 'common.cancel' | transloco }}</button>
        <button wcButton variant="primary" type="button" [loading]="busy()" [disabledReason]="text().trim() ? '' : ('meetings.minutes.fillText' | transloco)" (click)="save()" data-testid="DS-MTG-03__upd-save">
          {{ 'meetings.actions.save' | transloco }}
        </button>
      </div>
    </wc-side-panel>
  `,
  styles: `.ds-upd { display: grid; gap: var(--wc-space-4); }`,
})
export class UpdateActionPanel {
  private readonly data = inject<UpdateActionPanelData>(WC_SIDE_PANEL_DATA);
  protected readonly ref = inject<WcSidePanelRef<MeetingAction>>(WcSidePanelRef);
  private readonly api = inject(MeetingApi);
  private readonly i18n = inject(TranslocoService);
  protected readonly a = this.data.action;
  protected readonly edits = edits;

  protected readonly owners = this.data.team.map((p) => ({ value: p.login, label: p.name }));
  private readonly refs = inject(MeetingRefs);
  protected readonly statuses = computed(() => this.refs.options('ACTION_STATUS').filter((o) => OPEN_STATUSES.has(o.value)));
  protected readonly text = signal(this.a.text ?? '');
  protected readonly owner = signal<string | null>(this.a.owner?.login ?? null);
  protected readonly due = signal<Date | null>(toDate(this.a.dueDate));
  protected readonly status = signal<string | null>(this.a.status ?? 'OPEN');
  protected readonly busy = signal(false);
  protected readonly error = signal('');

  protected label(field: string): string {
    return fieldLabel(MTG.actions, field);
  }

  protected async save(): Promise<void> {
    if (this.busy() || !this.text().trim()) return;
    const change: { -readonly [K in keyof MeetingActionUpdate]: MeetingActionUpdate[K] } = {};
    if (this.text().trim() !== (this.a.text ?? '')) change.text = this.text().trim();
    if (this.owner() && this.owner() !== this.a.owner?.login) change.owner = this.owner()!;
    const due = toIsoDate(this.due());
    if (due && due !== this.a.dueDate) change.dueDate = due;
    if (this.status() && this.status() !== this.a.status) change.status = this.status()!;
    if (!Object.keys(change).length) {
      this.ref.close();
      return;
    }
    this.busy.set(true);
    this.error.set('');
    try {
      this.ref.forceClose(await firstValueFrom(this.api.updateAction(this.a.id, this.a.version, change)));
    } catch (e) {
      this.error.set(problemText(e, this.i18n.translate('meetings.actions.failed')));
    } finally {
      this.busy.set(false);
    }
  }
}
