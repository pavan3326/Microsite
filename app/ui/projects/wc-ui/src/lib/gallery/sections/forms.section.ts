import { HttpEvent, HttpEventType, HttpResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, signal, viewChild } from '@angular/core';
import { FormControl, FormGroup, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { Observable, delay, of, throwError, timer, map, concat, takeWhile } from 'rxjs';
import { WcButton } from '../../actions/button.component';
import { WcOption } from '../../core/types';
import { WcAutocomplete } from '../../forms/autocomplete.component';
import { WcCheckbox, WcCheckboxGroup, WcRadioGroup, WcToggle } from '../../forms/choice-controls.component';
import { WcDateInput } from '../../forms/date-input.component';
import { WcDateRangeInput } from '../../forms/date-range-input.component';
import { wcDefaultPresets } from '../../forms/date-range';
import { WcErrorSummary } from '../../forms/error-summary.component';
import { WcField } from '../../forms/field.component';
import { WcFieldset } from '../../forms/fieldset.component';
import { WcFileUpload, WcUploadedFile } from '../../forms/file-upload.component';
import { WcAutosize, WcInput } from '../../forms/input.directive';
import { WcMultiSelect } from '../../forms/multi-select.component';
import { WcCurrencyInput, WcNumberInput, WcPercentageInput } from '../../forms/numeric-inputs.component';
import { WcSearchField } from '../../forms/search-field.component';
import { WcSelect } from '../../forms/select.component';
import { WcAccountNumberInput, WcNiNumberInput, WcPostcodeInput, WcSortCodeInput } from '../../forms/uk-inputs.component';
import { WcToastService } from '../../feedback/toast.service';
import { WcFormSection } from '../../form-layout/form-section.component';
import { WcSpan } from '../../form-layout/form-span.directive';
import { WcChipSelect } from '../../forms/chip-select.component';
import { WcDerivedValue } from '../../forms/derived-value.component';
import { WcSegmented } from '../../forms/segmented.component';
import { G_FUNDS } from '../gallery.data';
import { GALLERY_STYLES } from '../gallery.styles';

/** Gallery: B4 inputs, B9.21-B9.31 domain inputs, B7.3 error summary. */
@Component({
  selector: 'wc-gallery-forms',
  imports: [
    ReactiveFormsModule,
    FormsModule,
    WcButton,
    WcField,
    WcFieldset,
    WcInput,
    WcAutosize,
    WcSelect,
    WcMultiSelect,
    WcAutocomplete,
    WcCheckbox,
    WcCheckboxGroup,
    WcRadioGroup,
    WcToggle,
    WcNumberInput,
    WcCurrencyInput,
    WcPercentageInput,
    WcDateInput,
    WcDateRangeInput,
    WcPostcodeInput,
    WcNiNumberInput,
    WcSortCodeInput,
    WcAccountNumberInput,
    WcFileUpload,
    WcErrorSummary,
    WcSearchField,
    WcFormSection,
    WcSpan,
    WcSegmented,
    WcChipSelect,
    WcDerivedValue,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './forms.section.html',
  styles: [GALLERY_STYLES, `.f-form { display: flex; flex-direction: column; gap: 24px; max-width: 880px; } .f-actions { display: flex; justify-content: flex-end; gap: 12px; }`],
})
export class WcGalleryForms {
  private readonly toasts = inject(WcToastService);
  protected readonly summary = viewChild(WcErrorSummary);

  protected readonly form = new FormGroup({
    firstName: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    surname: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    email: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.email] }),
    dateOfBirth: new FormControl<Date | null>(null, [Validators.required]),
    niNumber: new FormControl<string | null>(null, [Validators.required]),
    postcode: new FormControl<string | null>('gl502pr'),
    clientType: new FormControl<string | null>(null, [Validators.required]),
    identityMethod: new FormControl<string | null>('electronic'),
    contribution: new FormControl<number | null>(null, [Validators.required]),
    growth: new FormControl<number | null>(4.5),
    dependants: new FormControl<number | null>(2),
    sortCode: new FormControl<string | null>(null),
    accountNumber: new FormControl<string | null>(null),
    notes: new FormControl('', { nonNullable: true }),
    consent: new FormControl(false, { nonNullable: true, validators: [Validators.requiredTrue] }),
  });

  protected readonly labels: Record<string, string> = {
    firstName: 'First name',
    surname: 'Surname',
    email: 'Email address',
    dateOfBirth: 'Date of birth',
    niNumber: 'National Insurance number',
    clientType: 'Client type',
    contribution: 'Monthly contribution',
    consent: 'the declaration',
  };

  protected readonly messages = {
    firstName: { required: "Enter the client's first name" },
    surname: { required: "Enter the client's surname" },
    dateOfBirth: { required: "Enter the client's date of birth" },
    niNumber: { required: "Enter the client's National Insurance number" },
    clientType: { required: 'Select the client type' },
    contribution: { required: 'Enter the monthly contribution' },
    consent: { required: 'Confirm the client has read the declaration' },
  };

  protected readonly submitted = signal(false);
  protected readonly clientTypes: WcOption<string>[] = [
    { value: 'individual', label: 'Individual' },
    { value: 'joint', label: 'Joint' },
    { value: 'trust', label: 'Trust', hint: 'Bare, discretionary or interest in possession' },
    { value: 'company', label: 'Company' },
  ];
  protected readonly identityOptions: WcOption<string>[] = [
    { value: 'electronic', label: 'Electronic', hint: 'Checked against credit reference data' },
    { value: 'documentary', label: 'Documentary', hint: 'Certified passport or photocard driving licence' },
  ];
  protected readonly objectives: WcOption<string>[] = [
    'Retirement income',
    'Capital growth',
    'Inheritance tax planning',
    'Education funding',
    'Protection',
    'Emergency fund',
    'House purchase',
    'Portfolio consolidation',
    'Charitable giving',
    'Business succession',
    'Long-term care',
    'Debt reduction',
  ].map((l) => ({ value: l.toLowerCase().replace(/ /g, '-'), label: l }));
  protected readonly wrapperOptions: WcOption<string>[] = [
    { value: 'discretionary', label: 'Discretionary' },
    { value: 'non-discretionary', label: 'Non-discretionary' },
    { value: 'advisory', label: 'Advisory' },
    { value: 'gia', label: 'General investment account' },
    { value: 'onshore', label: 'Onshore bond', group: 'Bonds' },
    { value: 'offshore', label: 'Offshore bond', group: 'Bonds' },
  ];

  // State demos (standalone controls)
  protected readonly errorCtrl = errorControl('qq123', [Validators.required]);
  protected readonly requiredEmpty = errorControl('', [Validators.required]);
  protected readonly disabledCtrl = new FormControl({ value: 'Sample Manager A', disabled: true });
  protected readonly readonlyValue = 'Cedar account';
  protected readonly objectivesValue = signal<string[]>(['retirement-income', 'inheritance-tax-planning', 'capital-growth']);
  protected readonly fundValue = signal<WcOption<string> | null>(null);
  // The market's first preset (UK "This tax year", India "This financial year"; D-003) on the gallery's today.
  private readonly fyPreset = wcDefaultPresets()[0];
  protected readonly range = signal({ ...this.fyPreset.range(new Date(2026, 9, 6)), preset: this.fyPreset.id });
  protected readonly toggleOn = signal(true);
  protected readonly togglePending = signal(false);
  protected readonly files = signal<WcUploadedFile[]>([
    { id: 'f1', name: 'Passport — Sample Holder One.pdf', size: 2_310_000, type: 'application/pdf', status: 'uploaded' },
    { id: 'f2', name: 'Council tax bill September 2026 scan high resolution.png', size: 35_600_000, type: 'image/png', status: 'rejected', error: 'This file is 36 MB. Files must be 20 MB or smaller.' },
    { id: 'f3', name: 'Bank statement August.pdf', size: 845_000, type: 'application/pdf', status: 'failed', error: 'Upload failed' },
  ]);
  protected readonly query = signal('');
  protected readonly v2Assets = new FormControl<number | null>(75_000_000);
  protected readonly subjectKinds: WcOption<string>[] = [
    { value: 'individual', label: 'Individual' },
    { value: 'joint', label: 'Couple / joint' },
    { value: 'entity', label: 'Business / entity' },
    { value: 'client', label: 'Existing client' },
  ];
  protected readonly segmentsDemo: WcOption<string>[] = [
    { value: 'mass', label: 'Mass-affluent (below £500k)' },
    { value: 'hnw', label: 'HNW (£500k to under £5m)' },
    { value: 'uhnw', label: 'UHNW (£5m and above)' },
  ];

  protected readonly searchFunds = (q: string): Observable<{ items: WcOption<string>[]; total: number }> => {
    if (q.toLowerCase().startsWith('err')) {
      return throwError(() => new Error('unavailable')).pipe(delay(500));
    }
    const items = G_FUNDS.filter((f) => f.label.toLowerCase().includes(q.toLowerCase()) || f.value.toLowerCase().includes(q.toLowerCase()));
    return of({ items: items.slice(0, 5), total: items.length }).pipe(delay(450));
  };

  protected readonly fakeUpload = (f: File): Observable<HttpEvent<unknown>> => {
    const total = f.size || 1;
    const progress = timer(0, 250).pipe(
      map((i) => ({ type: HttpEventType.UploadProgress, loaded: Math.min(total, (total * (i + 1)) / 6), total }) as HttpEvent<unknown>),
      takeWhile((e) => (e as { loaded: number }).loaded < total, true),
    );
    return concat(progress, of(new HttpResponse({ status: 201 })).pipe(delay(900)));
  };

  constructor() {
    this.errorCtrl.markAsTouched();
    this.requiredEmpty.markAsTouched();
  }

  protected submit(): void {
    this.submitted.set(true);
    this.form.markAllAsTouched();
    if (this.form.invalid) {
      this.summary()?.focus();
      return;
    }
    this.toasts.show({ message: 'Client details saved for Cedar account', tone: 'success', undo: () => undefined });
  }

  protected setPending(v: boolean): void {
    this.togglePending.set(true);
    setTimeout(() => {
      this.togglePending.set(false);
      this.toggleOn.set(v);
    }, 1200);
  }
}

function errorControl(value: string, validators: Parameters<typeof Validators.compose>[0]) {
  return new FormControl(value, { validators: Validators.compose(validators) ?? [] });
}
