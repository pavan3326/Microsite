import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { vi } from 'vitest';
import rootBundle from '../../../../studio/public/i18n/en-GB.json';
import { WcButton } from '../actions/button.component';
import { WcDataTable } from '../table/data-table.component';
import { WcTableToolbar } from '../table/table-toolbar.component';
import type { WcColumn, WcTableState } from '../table/table.models';
import { WcSkeleton } from './skeleton.component';
import { WC_INDICATOR_DELAY_MS, WC_INDICATOR_MIN_MS, wcIndicator } from './indicator-timing';

/** LD-03 "No spinner flash" (ported from WealthConnect, D-014): nothing under 300 ms; once shown, at least 500 ms. */
describe('LD-03 indicator timing', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({
      imports: [TranslocoTestingModule.forRoot({ langs: { 'en-GB': rootBundle }, translocoConfig: { availableLangs: ['en-GB'], defaultLang: 'en-GB' }, preloadLangs: true })],
    });
  });
  afterEach(() => vi.useRealTimers());

  function indicator() {
    const active = signal(false);
    const shown = TestBed.runInInjectionContext(() => wcIndicator(() => active()));
    const set = (v: boolean) => {
      active.set(v);
      TestBed.tick();
    };
    return { shown, set };
  }

  it('shows nothing when the work finishes within 300 ms', () => {
    const { shown, set } = indicator();
    set(true);
    vi.advanceTimersByTime(WC_INDICATOR_DELAY_MS - 50);
    set(false);
    vi.advanceTimersByTime(1000);
    expect(shown()).toBe(false);
  });

  it('appears at 300 ms and, if the work then finishes at once, stays until 500 ms have passed', () => {
    const { shown, set } = indicator();
    set(true);
    vi.advanceTimersByTime(WC_INDICATOR_DELAY_MS);
    expect(shown()).toBe(true);
    vi.advanceTimersByTime(20);
    set(false);
    expect(shown()).toBe(true);
    vi.advanceTimersByTime(WC_INDICATOR_MIN_MS - 30);
    expect(shown()).toBe(true);
    vi.advanceTimersByTime(20);
    expect(shown()).toBe(false);
  });

  it('hides at once when it has already been shown for 500 ms', () => {
    const { shown, set } = indicator();
    set(true);
    vi.advanceTimersByTime(WC_INDICATOR_DELAY_MS + WC_INDICATOR_MIN_MS + 100);
    set(false);
    expect(shown()).toBe(false);
  });

  it('stays shown, without a blink, when new work starts during the hold', () => {
    const { shown, set } = indicator();
    set(true);
    vi.advanceTimersByTime(WC_INDICATOR_DELAY_MS + 50);
    set(false);
    vi.advanceTimersByTime(100);
    set(true);
    vi.advanceTimersByTime(WC_INDICATOR_MIN_MS);
    expect(shown()).toBe(true);
  });

  it('the skeleton keeps its space but is invisible for the first 300 ms', () => {
    const f = TestBed.createComponent(WcSkeleton);
    f.detectChanges();
    expect(f.nativeElement.classList).toContain('wc-skeleton--pending');
    vi.advanceTimersByTime(WC_INDICATOR_DELAY_MS);
    f.detectChanges();
    expect(f.nativeElement.classList).not.toContain('wc-skeleton--pending');
  });

  it('a button spinner (BT-05) follows the same timing and keeps the button width', () => {
    @Component({ imports: [WcButton], template: `<button wcButton variant="primary" [loading]="busy()" loadingLabel="Saving…">Save</button>` })
    class Host {
      readonly busy = signal(false);
    }
    const f = TestBed.createComponent(Host);
    f.detectChanges();
    const btn = () => f.nativeElement.querySelector('button') as HTMLButtonElement;
    f.componentInstance.busy.set(true);
    f.detectChanges();
    expect(btn().getAttribute('aria-busy')).toBe('true');
    expect(btn().querySelector('wc-spinner')).toBeNull();
    vi.advanceTimersByTime(WC_INDICATOR_DELAY_MS);
    f.detectChanges();
    expect(btn().querySelector('wc-spinner')).not.toBeNull();
    expect(btn().textContent).toContain('Saving…');
    f.componentInstance.busy.set(false);
    f.detectChanges();
    expect(btn().querySelector('wc-spinner')).not.toBeNull();
    vi.advanceTimersByTime(WC_INDICATOR_MIN_MS);
    f.detectChanges();
    expect(btn().querySelector('wc-spinner')).toBeNull();
    expect(btn().getAttribute('aria-busy')).toBeNull();
  });

  it('a table (LT-22): skeleton held 500 ms once shown; the refresh bar waits 300 ms', () => {
    @Component({ imports: [WcDataTable], template: `<wc-data-table [columns]="cols" [rows]="rows" [trackBy]="id" [state]="state()" caption="Test" />` })
    class Host {
      readonly cols: WcColumn<{ id: string; name: string }>[] = [{ id: 'name', header: 'Name', type: 'text', value: (r) => r.name }];
      readonly rows = [{ id: '1', name: 'A' }];
      readonly id = (r: { id: string }) => r.id;
      readonly state = signal<WcTableState>('loading');
    }
    const f = TestBed.createComponent(Host);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    vi.advanceTimersByTime(WC_INDICATOR_DELAY_MS);
    f.detectChanges();
    f.componentInstance.state.set('ready');
    f.detectChanges();
    expect(el.querySelector('wc-skeleton')).not.toBeNull();
    vi.advanceTimersByTime(WC_INDICATOR_MIN_MS);
    f.detectChanges();
    expect(el.querySelector('wc-skeleton')).toBeNull();
    f.componentInstance.state.set('refreshing');
    f.detectChanges();
    expect(el.querySelector('mat-progress-bar')).toBeNull();
    vi.advanceTimersByTime(WC_INDICATOR_DELAY_MS);
    f.detectChanges();
    expect(el.querySelector('mat-progress-bar')).not.toBeNull();
  });

  it('LS-04: a list that is still loading shows no count, then shows it', () => {
    @Component({
      imports: [WcDataTable, WcTableToolbar],
      template: `<wc-data-table [columns]="cols" [rows]="rows" [trackBy]="id" [state]="state()" caption="Test">
        <wc-table-toolbar wcTableToolbar title="Households" noun="households" [count]="{ shown: rows.length, total: rows.length }" />
      </wc-data-table>`,
    })
    class Host {
      readonly cols: WcColumn<{ id: string; name: string }>[] = [{ id: 'name', header: 'Name', type: 'text', value: (r) => r.name }];
      readonly rows = [{ id: '1', name: 'A' }];
      readonly id = (r: { id: string }) => r.id;
      readonly state = signal<WcTableState>('loading');
    }
    const f = TestBed.createComponent(Host);
    f.detectChanges();
    const text = () => (f.nativeElement as HTMLElement).querySelector('wc-table-toolbar')?.textContent ?? '';
    expect(text()).not.toMatch(/\d+ households/);
    f.componentInstance.state.set('ready');
    f.detectChanges();
    expect(text()).toMatch(/1 households?/);
  });
});
