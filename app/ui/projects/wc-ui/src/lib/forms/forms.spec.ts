import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { WcCheckboxGroup, WcRadioGroup } from './choice-controls.component';
import { WcErrorSummary } from './error-summary.component';
import { UK_DEFAULT_PRESETS, taxYearStart } from './date-range';
import { resolveErrorMessage } from './error-messages';
import { WcField } from './field.component';
import { WcCurrencyInput } from './numeric-inputs.component';
import { WcNiNumberInput } from './uk-inputs.component';
import { formatUkDateInput, parseUkDate } from './uk-date';
import { WcFileUpload, WcUploadResponse } from './file-upload.component';
import { WcSelect } from './select.component';
import { HttpEvent, HttpEventType, HttpResponse } from '@angular/common/http';
import { NEVER, Observable, of } from 'rxjs';
// The real root text bundle (generated from public/i18n/_root by tools/merge-root-bundle.mjs), so the
// assertions check the wording users see.
import rootBundle from '../../../../studio/public/i18n/en-GB.json';

/** Resolves a dotted key in the root bundle with {{param}} interpolation, as Transloco does. */
const t = (key: string, params: Record<string, unknown> = {}): string => {
  const raw = key.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], rootBundle);
  return typeof raw === 'string' ? raw.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, p: string) => String(params[p] ?? '')) : key;
};

describe('parseUkDate (B9.26)', () => {
  const today = new Date(2026, 8, 29);
  const iso = (d: Date | null) => (d ? `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}` : null);

  it('accepts UK typed formats', () => {
    expect(iso(parseUkDate('29/09/2026').date)).toBe('2026-9-29');
    expect(iso(parseUkDate('29/9/26', { today }).date)).toBe('2026-9-29');
    expect(iso(parseUkDate('29-09-2026').date)).toBe('2026-9-29');
    expect(iso(parseUkDate('29 Sep 2026').date)).toBe('2026-9-29');
    expect(iso(parseUkDate('4 June 2026').date)).toBe('2026-6-4');
    expect(iso(parseUkDate('2026-09-29').date)).toBe('2026-9-29');
  });

  it('resolves two-digit birth years to the past', () => {
    expect(iso(parseUkDate('27/03/68', { pastOnly: true, today }).date)).toBe('1968-3-27');
    expect(iso(parseUkDate('01/01/30', { pastOnly: true, today }).date)).toBe('1930-1-1');
  });

  it('rejects impossible dates and junk', () => {
    expect(parseUkDate('31/02/2026').invalid).toBe(true);
    expect(parseUkDate('13/13/2026').invalid).toBe(true);
    expect(parseUkDate('tomorrow').invalid).toBe(true);
    expect(parseUkDate('').invalid).toBe(false);
  });

  it('normalises to dd/mm/yyyy', () => {
    expect(formatUkDateInput(new Date(2026, 5, 4))).toBe('04/06/2026');
  });
});

describe('UK date presets (B9.27)', () => {
  it('knows the 6 April tax-year boundary', () => {
    expect(taxYearStart(new Date(2026, 3, 5))).toBe(2025);
    expect(taxYearStart(new Date(2026, 3, 6))).toBe(2026);
    const thisYear = UK_DEFAULT_PRESETS.find((p) => p.id === 'this-tax-year')!.range(new Date(2026, 8, 29));
    expect(formatUkDateInput(thisYear.start)).toBe('06/04/2026');
    expect(formatUkDateInput(thisYear.end)).toBe('05/04/2027');
    const last = UK_DEFAULT_PRESETS.find((p) => p.id === 'last-month')!.range(new Date(2026, 8, 29));
    expect(formatUkDateInput(last.start)).toBe('01/08/2026');
    expect(formatUkDateInput(last.end)).toBe('31/08/2026');
  });
});

describe('error message registry (04 section 3)', () => {
  it('phrases missing values as an instruction', () => {
    expect(resolveErrorMessage({ required: true }, 'Date of birth', {}, null, 'Enter', t)).toBe('Enter date of birth');
    expect(resolveErrorMessage({ required: true }, 'Client type', {}, null, 'Select', t)).toBe('Select client type');
  });

  it('prefers field overrides and uses server messages', () => {
    expect(resolveErrorMessage({ required: true }, 'X', { required: "Enter the client's surname" }, null)).toBe("Enter the client's surname");
    expect(resolveErrorMessage({ 'VAL-08': 'ISA subscription must be £6,500.00 or less' }, 'X', {}, null)).toBe(
      'ISA subscription must be £6,500.00 or less',
    );
    expect(resolveErrorMessage({ ukSortCode: true }, 'Sort code', {}, null, 'Enter', t)).toBe('Sort code must be 6 digits, like 30 94 51');
  });
});

@Component({
  imports: [ReactiveFormsModule, WcField, WcCurrencyInput, WcNiNumberInput],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <wc-field label="Monthly contribution"><wc-currency-input [formControl]="money" [max]="6000000" /></wc-field>
    <wc-field label="National Insurance number"><wc-ni-number-input [formControl]="nino" /></wc-field>
  `,
})
class Host {
  money = new FormControl<number | null>(null, [Validators.required]);
  nino = new FormControl<string | null>(null);
}

describe('typed inputs with Reactive Forms (B9.21, B9.29)', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [TranslocoTestingModule.forRoot({ langs: { 'en-GB': rootBundle }, translocoConfig: { availableLangs: ['en-GB'], defaultLang: 'en-GB' }, preloadLangs: true })],
    });
  });

  const type = (el: HTMLInputElement, text: string) => {
    el.dispatchEvent(new Event('focus'));
    el.value = text;
    el.dispatchEvent(new Event('input'));
    el.dispatchEvent(new Event('blur'));
  };

  it('parses "1,234.5" to pence, formats on blur and validates the maximum', async () => {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    await fixture.whenStable();
    const input = fixture.nativeElement.querySelector('wc-currency-input input') as HTMLInputElement;
    type(input, '1,234.5');
    fixture.detectChanges();
    expect(fixture.componentInstance.money.value).toBe(123450);
    expect(input.value).toBe('1,234.50');
    expect(fixture.componentInstance.money.valid).toBe(true);

    type(input, '70,000');
    expect(fixture.componentInstance.money.errors).toEqual({ wcMoneyMax: { max: 6000000 } });

    type(input, '12k');
    // An unparseable entry leaves the value empty, so a required control also reports `required`.
    expect(fixture.componentInstance.money.errors).toMatchObject({ wcMoney: true });
    expect(input.value).toBe('12k'); // input is never cleared on error (ER-06)
  });

  it('stores NI numbers compact and shows them grouped', async () => {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    await fixture.whenStable();
    const input = fixture.nativeElement.querySelector('wc-ni-number-input input') as HTMLInputElement;
    type(input, 'ab 123456 c');
    fixture.detectChanges();
    expect(fixture.componentInstance.nino.value).toBe('AB123456C');
    expect(input.value).toBe('AB 12 34 56 C');
    type(input, 'tn123456a');
    expect(fixture.componentInstance.nino.errors).toEqual({ ukNinoTemporary: true });
  });
});

describe('file upload accepts by type or extension (MRP-12, CR-F9-10)', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [TranslocoTestingModule.forRoot({ langs: { 'en-GB': rootBundle }, translocoConfig: { availableLangs: ['en-GB'], defaultLang: 'en-GB' }, preloadLangs: true })],
    });
  });

  it('accepts a transcript the browser reports with no MIME type, by its extension; still rejects other types', () => {
    const fixture = TestBed.createComponent(WcFileUpload);
    fixture.componentRef.setInput('accept', ['text/vtt', 'application/x-subrip']);
    fixture.componentRef.setInput('upload', () => NEVER);
    fixture.detectChanges();
    const cmp = fixture.componentInstance as unknown as { picked(l: File[]): void };
    cmp.picked([new File(['1'], 'call.srt', { type: '' }), new File(['1'], 'call.vtt', { type: '' }), new File(['1'], 'photo.png', { type: 'image/png' })]);
    const status = fixture.componentInstance.files().map((f) => `${f.name}:${f.status}`);
    expect(status).toEqual(['call.srt:uploading', 'call.vtt:uploading', 'photo.png:rejected']);
  });
});

@Component({
  imports: [ReactiveFormsModule, WcErrorSummary, WcRadioGroup, WcCheckboxGroup],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form [formGroup]="form" (ngSubmit)="submitted.set(true); summary.focus()">
      <wc-error-summary #summary [form]="form" [submitted]="submitted()" [labels]="{ appetite: 'Investment appetite', channels: 'Contact channels' }" />
      <wc-radio-group legend="Investment appetite" formControlName="appetite" [options]="appetite" />
      <div formGroupName="contact">
        <wc-checkbox-group legend="Contact channels" formControlName="channels" [options]="channels" />
      </div>
      <button type="submit">Continue</button>
    </form>
  `,
})
class ChoiceHost {
  readonly appetite = [{ value: 'low', label: 'Low' }, { value: 'high', label: 'High' }];
  readonly channels = [{ value: 'email', label: 'Email' }, { value: 'post', label: 'Post' }];
  readonly form = new FormGroup({
    appetite: new FormControl<string | null>(null, Validators.required),
    contact: new FormGroup({ channels: new FormControl<string[]>([], Validators.required) }),
  });
  readonly submitted = signal(false);
}

describe('choice groups read the bound control errors (CR-F4-06)', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [TranslocoTestingModule.forRoot({ langs: { 'en-GB': rootBundle }, translocoConfig: { availableLangs: ['en-GB'], defaultLang: 'en-GB' }, preloadLangs: true })],
    });
  });

  it('shows an empty required radio group error on submit, lists it (and a nested group) in the summary, and the link focuses the first option', async () => {
    const fixture = TestBed.createComponent(ChoiceHost);
    fixture.detectChanges();
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('wc-radio-group .wc-choice__error')).toBeNull(); // not before touch or submit

    (el.querySelector('button[type=submit]') as HTMLButtonElement).click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const radioErr = el.querySelector('wc-radio-group .wc-choice__error');
    expect(radioErr?.textContent).toContain(t('wc.errors.requiredSelect', { label: 'investment appetite' }));
    expect(el.querySelector('wc-radio-group fieldset')?.getAttribute('aria-describedby')).toContain(radioErr?.id ?? 'missing');
    expect(el.querySelector('wc-checkbox-group .wc-choice__error')?.textContent).toContain(t('wc.errors.requiredSelect', { label: 'contact channels' }));

    const links = [...el.querySelectorAll<HTMLAnchorElement>('wc-error-summary a')];
    expect(links.map((a) => a.textContent?.trim())).toEqual([
      t('wc.errors.requiredSelect', { label: 'investment appetite' }),
      t('wc.errors.requiredSelect', { label: 'contact channels' }),
    ]);
    links[0].click();
    expect(document.activeElement).toBe(el.querySelector('wc-radio-group input[type=radio]'));
    links[1].click();
    expect(document.activeElement).toBe(el.querySelector('wc-checkbox-group input[type=checkbox]'));
  });

  it('shows the error after touch and clears it once a choice is made', async () => {
    const fixture = TestBed.createComponent(ChoiceHost);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.componentInstance.form.controls.appetite.markAsTouched();
    fixture.detectChanges();
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('wc-radio-group .wc-choice__error')?.textContent).toContain(t('wc.errors.requiredSelect', { label: 'investment appetite' }));
    fixture.componentInstance.form.controls.appetite.setValue('low');
    fixture.detectChanges();
    expect(el.querySelector('wc-radio-group .wc-choice__error')).toBeNull();
  });
});

describe('select shows the label only in the closed box (CR-F6-07)', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [TranslocoTestingModule.forRoot({ langs: { 'en-GB': rootBundle }, translocoConfig: { availableLangs: ['en-GB'], defaultLang: 'en-GB' }, preloadLangs: true })],
    });
  });

  it('renders the selected option label without its hint in the trigger; the hint stays on the option', async () => {
    const fixture = TestBed.createComponent(WcSelect<string>);
    fixture.componentRef.setInput('options', [
      { value: 'hh', label: 'Joint account', hint: 'A shared goal' },
      { value: 'me', label: 'Sarah Ahmed', hint: 'Her own goal' },
    ]);
    fixture.componentInstance.value.set('hh');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const shown = el.querySelector('.mat-mdc-select-value')?.textContent?.trim();
    expect(shown).toBe('Joint account');
    expect(el.querySelector('mat-select-trigger')?.textContent?.trim()).toBe('Joint account');
    // Open the list: the option still carries its hint.
    (el.querySelector('.mat-mdc-select-trigger') as HTMLElement).click();
    fixture.detectChanges();
    await fixture.whenStable();
    const option = document.querySelector('.wc-select-panel mat-option');
    expect(option?.querySelector('small')?.textContent).toBe('A shared goal');
  });
});

describe('file upload hands back the response body (CR-F4-05)', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [TranslocoTestingModule.forRoot({ langs: { 'en-GB': rootBundle }, translocoConfig: { availableLangs: ['en-GB'], defaultLang: 'en-GB' }, preloadLangs: true })],
    });
  });

  it('emits each upload with the server body and still marks the file uploaded', () => {
    const fixture = TestBed.createComponent(WcFileUpload);
    const body = { id: 'F-901', name: 'passport.pdf' };
    fixture.componentRef.setInput('upload', (): Observable<HttpEvent<unknown>> => of<HttpEvent<unknown>[]>({ type: HttpEventType.UploadProgress, loaded: 50, total: 100 }, new HttpResponse({ status: 201, body })));
    fixture.detectChanges();
    const got: WcUploadResponse[] = [];
    fixture.componentInstance.uploaded.subscribe((r) => got.push(r));
    (fixture.componentInstance as unknown as { picked(l: File[]): void }).picked([new File(['1'], 'passport.pdf', { type: 'application/pdf' })]);
    expect(fixture.componentInstance.files().map((f) => f.status)).toEqual(['uploaded']);
    expect(got).toHaveLength(1);
    expect(got[0].body).toEqual(body);
    expect(got[0].file).toMatchObject({ name: 'passport.pdf', status: 'uploaded' });
  });
});
