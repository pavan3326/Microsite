import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { TranslocoTestingModule } from '@jsverse/transloco';
import rootBundle from '../../../../studio/public/i18n/en-GB.json';
import { WcChipSelect } from '../forms/chip-select.component';
import { wcRovingKey } from '../forms/choice-base';
import { WcField } from '../forms/field.component';
import { WcInput } from '../forms/input.directive';
import { WcSegmented } from '../forms/segmented.component';
import { wcSectionState } from './form-layout.models';

@Component({
  imports: [ReactiveFormsModule, WcSegmented, WcChipSelect, WcField, WcInput],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <wc-segmented [formControl]="kind" [options]="kinds" label="Subject type" />
    <wc-chip-select [formControl]="goals" [options]="goalOptions" label="Broad objective" />
    <wc-field label="Name" hint="As on the passport"><input wcInput [formControl]="name" /></wc-field>
  `,
})
class Host {
  readonly kind = new FormControl<string | null>('a');
  readonly goals = new FormControl<string[]>([], { nonNullable: true });
  readonly name = new FormControl('', { nonNullable: true, validators: [Validators.required] });
  readonly kinds = [
    { value: 'a', label: 'Individual' },
    { value: 'b', label: 'Joint', disabled: true },
    { value: 'c', label: 'Business' },
  ];
  readonly goalOptions = [
    { value: 'x', label: 'Retirement' },
    { value: 'y', label: 'Protection' },
    { value: 'z', label: 'Other' },
  ];
}

describe('v2 form controls (08 §3-§4)', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [TranslocoTestingModule.forRoot({ langs: { 'en-GB': rootBundle }, translocoConfig: { availableLangs: ['en-GB'], defaultLang: 'en-GB' }, preloadLangs: true })],
    });
  });

  async function render() {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    await fixture.whenStable();
    return { fixture, el: fixture.nativeElement as HTMLElement, host: fixture.componentInstance };
  }

  it('wc-segmented is a radio group with one tab stop; arrows skip disabled options and select (CVA)', async () => {
    const { fixture, el, host } = await render();
    const radios = [...el.querySelectorAll<HTMLButtonElement>('wc-segmented [role="radio"]')];
    expect(el.querySelector('wc-segmented [role="radiogroup"]')?.getAttribute('aria-labelledby')).toBeTruthy();
    expect(radios.map((r) => r.tabIndex)).toEqual([0, -1, -1]);
    expect(radios[0].getAttribute('aria-checked')).toBe('true');
    radios[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    fixture.detectChanges();
    expect(host.kind.value).toBe('c');
    radios[2].click();
    host.kind.setValue('a');
    fixture.detectChanges();
    expect(radios[0].getAttribute('aria-checked')).toBe('true');
  });

  it('wc-chip-select toggles chips, keeps option order and marks the form control touched on leaving', async () => {
    const { fixture, el, host } = await render();
    const chips = [...el.querySelectorAll<HTMLButtonElement>('wc-chip-select button')];
    chips[2].click();
    chips[0].click();
    fixture.detectChanges();
    expect(host.goals.value).toEqual(['x', 'z']);
    expect(chips[0].getAttribute('aria-pressed')).toBe('true');
    chips[0].click();
    expect(host.goals.value).toEqual(['z']);
    chips[0].dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: null }));
    expect(host.goals.touched).toBe(true);
  });

  it('wc-field puts the hint below the input box (08 §3)', async () => {
    const { el } = await render();
    const field = el.querySelector('wc-field')!;
    const box = field.querySelector('.wc-field__box')!;
    const hint = field.querySelector('.wc-field__hint')!;
    expect(box.compareDocumentPosition(hint) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe('form layout helpers', () => {
  const ctl = (value: unknown, invalid = false, touched = false) => ({ value, invalid, touched });

  it('works out a section state from its controls', () => {
    expect(wcSectionState([ctl(''), ctl(null)])).toBe('not-started');
    expect(wcSectionState([ctl('', false, true)])).toBe('not-started');
    expect(wcSectionState([ctl('Ada'), ctl('', true)])).toBe('in-progress');
    expect(wcSectionState([ctl('Ada'), ctl('Hartley')])).toBe('complete');
    expect(wcSectionState([ctl('', true, true)])).toBe('error');
    expect(wcSectionState([ctl('', true)], { submitted: true })).toBe('error');
    expect(wcSectionState([ctl(''), ctl([])], { requireValue: false })).toBe('complete');
  });

  it('moves roving focus with arrows, Home and End, skipping disabled items', () => {
    const key = (k: string) => new KeyboardEvent('keydown', { key: k });
    const disabled = [false, true, false, false];
    expect(wcRovingKey(key('ArrowRight'), 0, disabled)).toBe(2);
    expect(wcRovingKey(key('ArrowLeft'), 0, disabled)).toBe(3);
    expect(wcRovingKey(key('Home'), 3, disabled)).toBe(0);
    expect(wcRovingKey(key('End'), 0, disabled)).toBe(3);
    expect(wcRovingKey(key('Tab'), 0, disabled)).toBeNull();
  });
});
