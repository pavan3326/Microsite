import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { WcExportMenu } from './export-menu.component';
import rootBundle from '../../../../studio/public/i18n/en-GB.json';

@Component({
  imports: [WcExportMenu],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<wc-export-menu [preparing]="preparing()" />`,
})
class MenuHost {
  readonly preparing = signal(false);
}

describe('B6.8 Export menu — asynchronous export (Decision WS-11 / I-03)', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [TranslocoTestingModule.forRoot({ langs: { 'en-GB': rootBundle }, translocoConfig: { availableLangs: ['en-GB'], defaultLang: 'en-GB' }, preloadLangs: true })],
    });
  });

  it('shows "Preparing your export…" as a status and disables the trigger while the job runs', async () => {
    const fixture = TestBed.createComponent(MenuHost);
    fixture.detectChanges();
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const trigger = () => el.querySelector('wc-export-menu button') as HTMLButtonElement;
    expect(el.querySelector('[data-testid="wc-export-preparing"]')).toBeNull();
    expect(trigger().disabled).toBe(false);
    fixture.componentInstance.preparing.set(true);
    fixture.detectChanges();
    await fixture.whenStable();
    const status = el.querySelector('[data-testid="wc-export-preparing"]')!;
    expect(status.getAttribute('role')).toBe('status');
    expect(status.textContent).toContain('Preparing your export…');
    expect(trigger().disabled).toBe(true);
    expect(trigger().getAttribute('aria-busy')).toBe('true');
  });

  // 01-Dec-2026 (usability run, a11y): every item's accessible name says its format, not just "This page (1)".
  it('names each item with its format', async () => {
    const fixture = TestBed.createComponent(MenuHost);
    fixture.detectChanges();
    await fixture.whenStable();
    (fixture.nativeElement.querySelector('wc-export-menu button') as HTMLButtonElement).click();
    fixture.detectChanges();
    await fixture.whenStable();
    const names = [...document.querySelectorAll('.mat-mdc-menu-panel [mat-menu-item]')].map((b) => b.getAttribute('aria-label'));
    expect(names.length).toBeGreaterThan(0);
    expect(new Set(names).size).toBe(names.length);
    expect(names).toContain('CSV, this page (0)');
    expect(names).toContain('Excel, all matching filters (0)');
  });
});
