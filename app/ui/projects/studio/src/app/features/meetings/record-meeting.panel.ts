import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { WcBusinessDateService, resolveFieldMode } from '@wc/core';
import { MeetingApi } from '@wc/api/lib/domains/meeting/meeting.api';
import type { Meeting, MeetingPerson } from '@wc/api/lib/domains/meeting/meeting.models';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcBanner } from '@wc/ui/lib/feedback';
import { WcDateInput, WcField, WcInput, WcMultiSelect, WcSelect } from '@wc/ui/lib/forms';
import { WcTimeInput } from '@wc/ui/lib/forms/time-input.component';
import { WC_SIDE_PANEL_DATA, WcSidePanelRef, WcSidePanelShell } from '@wc/ui/lib/overlays';
import { firstValueFrom } from 'rxjs';
import { DS_FIELD_POLICIES } from '../../policy/field-policies.generated';
import { MTG, fieldLabel, problemText, toDate, toIsoDate } from './meeting-context';
import { MeetingRefs } from './meeting-refs';

export interface RecordMeetingPanelData {
  readonly deal: string;
  readonly team: readonly MeetingPerson[];
  readonly personas: readonly string[];
}

const PRICING = 'PRICING_REVIEW';
const CIC = 'COMMERCIAL_IN_CONFIDENCE';

/**
 * Record a meeting (DS-MTG-01, side panel). Title, type, date and time are needed; attendees, who may see it and a
 * summary are optional. Who may see it follows the type until the person changes it: a pricing review starts as
 * commercial in confidence, anything else as the deal team, as the service defaults. The recorder is always an
 * attendee (the service adds them), so they are not offered in the attendee list.
 *
 * Which fields show is the generated field policy for DS-MTG-01, resolved as the meeting's recorder.
 */
@Component({
  selector: 'ds-record-meeting',
  imports: [WcSidePanelShell, WcButton, WcBanner, WcField, WcInput, WcSelect, WcMultiSelect, WcDateInput, WcTimeInput, ReactiveFormsModule, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <wc-side-panel [title]="'meetings.record.title' | transloco" [subtitle]="'meetings.record.subtitle' | transloco">
      <form class="ds-rec" [formGroup]="form" (ngSubmit)="save()" id="ds-record-meeting" novalidate>
        @if (error()) {
          <wc-banner tone="error" scope="form" [title]="'meetings.record.failed' | transloco" [body]="error()" [announce]="true" />
        }
        <wc-field [label]="'meetings.record.titleLabel' | transloco" [required]="true" [maxLength]="300" [hint]="'meetings.record.titleHint' | transloco">
          <input wcInput formControlName="title" data-testid="DS-MTG-01__rec-title" />
        </wc-field>
        @if (mode('meetingType') === 'edit') {
          <wc-field [label]="label('meetingType')" [required]="true">
            <wc-select formControlName="meetingType" [options]="types()" [placeholder]="'meetings.record.choose' | transloco" data-testid="DS-MTG-01__rec-type" />
          </wc-field>
        }
        @if (mode('meetingAt') === 'edit') {
          <div class="ds-rec__when">
            <wc-field [label]="'meetings.record.date' | transloco" [required]="true"><wc-date-input formControlName="date" data-testid="DS-MTG-01__rec-date" /></wc-field>
            <wc-field [label]="'meetings.record.time' | transloco" [required]="true"><wc-time-input formControlName="time" data-testid="DS-MTG-01__rec-time" /></wc-field>
          </div>
        }
        @if (mode('attendees') === 'edit') {
          <wc-field [label]="'meetings.record.attendees' | transloco" [hint]="'meetings.record.attendeesHint' | transloco">
            <wc-multi-select formControlName="attendees" [options]="people" [placeholder]="'meetings.record.choosePeople' | transloco" data-testid="DS-MTG-01__rec-attendees" />
          </wc-field>
        }
        @if (mode('visibility') === 'edit') {
          <wc-field [label]="label('visibility')" [hint]="visibilityHint()">
            <wc-select formControlName="visibility" [options]="visibilities()" data-testid="DS-MTG-01__rec-visibility" />
          </wc-field>
        }
        @if (mode('summary') === 'edit') {
          <wc-field [label]="label('summary')" [hint]="'meetings.record.summaryHint' | transloco">
            <textarea wcInput formControlName="summary" rows="4" data-testid="DS-MTG-01__rec-summary"></textarea>
          </wc-field>
        }
      </form>
      <div wcPanelFooter>
        <button wcButton variant="ghost" type="button" (click)="ref.close()">{{ 'common.cancel' | transloco }}</button>
        <button wcButton variant="primary" type="submit" form="ds-record-meeting" [loading]="saving()" [loadingLabel]="'meetings.record.saving' | transloco" data-testid="DS-MTG-01__rec-save">
          {{ 'meetings.record.save' | transloco }}
        </button>
      </div>
    </wc-side-panel>
  `,
  styles: `
    .ds-rec { display: grid; gap: var(--wc-space-4); }
    .ds-rec__when { display: grid; gap: var(--wc-space-3); grid-template-columns: repeat(auto-fit, minmax(min(100%, 160px), 1fr)); }
  `,
})
export class RecordMeetingPanel {
  protected readonly data = inject<RecordMeetingPanelData>(WC_SIDE_PANEL_DATA);
  protected readonly ref = inject<WcSidePanelRef<Meeting>>(WcSidePanelRef);
  private readonly api = inject(MeetingApi);
  private readonly i18n = inject(TranslocoService);

  private readonly refs = inject(MeetingRefs);
  /** The lists come from the service; the open meeting page has already asked for them. */
  protected readonly types = computed(() => this.refs.options('MEETING_TYPE'));
  protected readonly visibilities = computed(() => this.refs.options('MEETING_VISIBILITY'));
  protected readonly people = this.data.team.map((p) => ({ value: p.login, label: p.name }));
  protected readonly saving = signal(false);
  protected readonly error = signal('');

  protected readonly form = new FormGroup({
    title: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(300)] }),
    meetingType: new FormControl<string | null>(null, Validators.required),
    date: new FormControl<Date | null>(toDate(inject(WcBusinessDateService).businessDate()), Validators.required),
    time: new FormControl<string | null>('10:00', Validators.required),
    attendees: new FormControl<string[]>([], { nonNullable: true }),
    visibility: new FormControl<string>('DEAL_TEAM', { nonNullable: true }),
    summary: new FormControl('', { nonNullable: true }),
  });

  private readonly visibility = toSignal(this.form.controls.visibility.valueChanges, { initialValue: 'DEAL_TEAM' });
  protected readonly visibilityHint = computed(() =>
    this.i18n.translate(this.visibility() === CIC ? 'meetings.record.visibilityCic' : this.visibility() === 'NAMED_ATTENDEES_ONLY' ? 'meetings.record.visibilityNamed' : 'meetings.record.visibilityTeam'),
  );

  private visibilityTouched = false;

  constructor() {
    this.form.controls.visibility.valueChanges.subscribe(() => (this.visibilityTouched = true));
    this.form.controls.meetingType.valueChanges.subscribe((t) => {
      if (this.visibilityTouched) return;
      this.form.controls.visibility.setValue(t === PRICING ? CIC : 'DEAL_TEAM', { emitEvent: false });
      this.form.controls.visibility.updateValueAndValidity({ emitEvent: true });
      this.visibilityTouched = false;
    });
  }

  protected label(field: string): string {
    return fieldLabel(MTG.list, field);
  }

  /** The generated policy for DS-MTG-01, as the person who will record this meeting. */
  protected mode(field: string) {
    return resolveFieldMode(DS_FIELD_POLICIES[MTG.list], field, { personas: this.data.personas, isOwner: true });
  }

  protected async save(): Promise<void> {
    this.form.markAllAsTouched();
    if (this.form.invalid || this.saving()) return;
    const v = this.form.getRawValue();
    const date = toIsoDate(v.date);
    if (!date || !v.time || !v.meetingType) return;
    this.saving.set(true);
    this.error.set('');
    try {
      const made = await firstValueFrom(
        this.api.createMeeting(this.data.deal, {
          title: v.title.trim(),
          meetingType: v.meetingType,
          meetingAt: `${date}T${v.time}:00Z`,
          ...(v.attendees.length ? { attendees: v.attendees } : {}),
          ...(this.mode('visibility') === 'edit' ? { visibility: v.visibility } : {}),
          ...(v.summary.trim() ? { summary: v.summary.trim() } : {}),
        }),
      );
      this.ref.forceClose(made);
    } catch (e) {
      this.error.set(problemText(e, this.i18n.translate('meetings.record.failedBody')));
    } finally {
      this.saving.set(false);
    }
  }
}
