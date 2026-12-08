import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { TranslocoTestingModule } from '@jsverse/transloco';
import rootBundle from '../../../../studio/public/i18n/en-GB.json';
import { WcField } from './field.component';
import { WcTimeInput, wcParseTime, wcTimeDisplay } from './time-input.component';

@Component({
  imports: [ReactiveFormsModule, WcField, WcTimeInput],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<wc-field label="Start time"><wc-time-input [formControl]="time" min="08:00" max="18:00" /></wc-field>`,
})
class Host {
  readonly time = new FormControl<string | null>('10:00');
}

describe('B4.14 wc-time-input (CR-F4-03, CR-F1-15)', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [TranslocoTestingModule.forRoot({ langs: { 'en-GB': rootBundle }, translocoConfig: { availableLangs: ['en-GB'], defaultLang: 'en-GB' }, preloadLangs: true })],
    });
  });

  async function render() {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const input = (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>('wc-time-input input')!;
    return { fixture, input, host: fixture.componentInstance };
  }

  function type(input: HTMLInputElement, text: string) {
    input.dispatchEvent(new Event('focus'));
    input.value = text;
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new Event('blur'));
  }

  function key(el: HTMLElement, k: string) {
    el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
  }

  it('reads 24-hour, compact and 12-hour entry into the stored HH:mm', () => {
    expect(wcParseTime('17:30')).toBe('17:30');
    expect(wcParseTime('1730')).toBe('17:30');
    expect(wcParseTime('9')).toBe('09:00');
    expect(wcParseTime('9.15')).toBe('09:15');
    expect(wcParseTime('5:30pm')).toBe('17:30');
    expect(wcParseTime('5 PM')).toBe('17:00');
    expect(wcParseTime('12am')).toBe('00:00');
    expect(wcParseTime('midday')).toBe('12:00');
    expect(wcParseTime('25:00')).toBeNull();
    expect(wcParseTime('13pm')).toBeNull();
    expect(wcParseTime('9:75')).toBeNull();
    expect(wcTimeDisplay('17:30')).toBe('5:30pm');
    expect(wcTimeDisplay('09:00')).toBe('9:00am');
  });

  it('is a spinbutton showing the time; typing stores HH:mm and normalises the text on blur', async () => {
    const { fixture, input, host } = await render();
    expect(input.getAttribute('role')).toBe('spinbutton');
    expect(input.value).toBe('10:00am');
    expect(input.getAttribute('aria-valuetext')).toBe('10:00am');
    type(input, '1445');
    fixture.detectChanges();
    expect(host.time.value).toBe('14:45');
    expect(input.value).toBe('2:45pm');
    expect(host.time.valid).toBe(true);
  });

  it('flags text that is not a time and a time outside min / max, stating the limit', async () => {
    const { fixture, input, host } = await render();
    type(input, 'soon');
    fixture.detectChanges();
    expect(host.time.errors).toEqual({ wcTime: true });
    type(input, '19:00');
    fixture.detectChanges();
    expect(host.time.value).toBe('19:00');
    expect(host.time.errors).toEqual({ wcTimeMax: { max: '6:00pm' } });
  });

  it('steps by the interval with the arrow keys (snapping to it) and by an hour with Page Up / Down, within min and max', async () => {
    const { fixture, input, host } = await render();
    key(input, 'ArrowUp');
    expect(host.time.value).toBe('10:15');
    key(input, 'PageUp');
    expect(host.time.value).toBe('11:15');
    type(input, '10:07');
    key(input, 'ArrowDown');
    expect(host.time.value).toBe('10:00');
    host.time.setValue('17:50');
    fixture.detectChanges();
    key(input, 'PageUp');
    expect(host.time.value).toBe('18:00');
    host.time.setValue('08:00');
    key(input, 'ArrowDown');
    expect(host.time.value).toBe('08:00');
  });

  it('opens a listbox of interval slots from the clock button; arrows and Enter choose one', async () => {
    const { fixture, host } = await render();
    const toggle = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('wc-time-input button')!;
    expect(toggle.getAttribute('aria-label')).toBe('Choose start time');
    toggle.click();
    fixture.detectChanges();
    await fixture.whenStable();
    const list = document.querySelector<HTMLElement>('.wc-time__list')!;
    expect(list.getAttribute('role')).toBe('listbox');
    const options = list.querySelectorAll('[role="option"]');
    expect(options.length).toBe(41);
    expect(options[0].textContent?.trim()).toBe('8:00am');
    expect(list.getAttribute('aria-activedescendant')).toBe(options[8].id);
    key(list, 'ArrowDown');
    key(list, 'Enter');
    fixture.detectChanges();
    expect(host.time.value).toBe('10:15');
    expect(document.querySelector('.wc-time__list')).toBeNull();
  });
});
