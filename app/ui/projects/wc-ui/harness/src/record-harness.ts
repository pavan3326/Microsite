import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { WcRecordHeader } from '../../src/lib/domain/record-header.component';
import { WcSectionRail } from '../../src/lib/navigation/section-rail.component';
import { G_ONBOARDING_STEPS, G_SECTIONS } from '../../src/lib/gallery/sections/navigation.section';

/**
 * Reproduces a record frame (sticky 64 px app header, record header, section rail, body) so the record
 * header's scroll behaviour can be tested without an application.
 * `#record-long` (overview-like) and `#record-short` (page barely taller than the viewport).
 */
@Component({
  selector: 'wc-record-harness',
  imports: [WcRecordHeader, WcSectionRail],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="h-app">eMACH Wealth UI (harness app header, 64 px, sticky)</header>
    <main class="h-main">
      <wc-record-header
        [household]="{ name: 'Birch account', type: 'Joint', adviser: 'Sample Manager A', members: [{ name: 'Sample Holder One' }, { name: 'Sample Holder Two' }] }"
        [crumbs]="[{ label: 'Clients', route: '/' }, { label: 'Accounts', route: '/' }, { label: 'Birch account' }]"
        [statuses]="statuses"
        [alerts]="alerts"
        [nextAction]="{ id: 'review', label: 'Schedule review' }"
      />
      <div class="h-body">
        <div class="h-rail"><wc-section-rail [sections]="sections" current="overview" /></div>
        <div class="h-content" [style.min-height]="short() ? 'calc(100vh - 360px)' : '2600px'">
          <h2>Overview</h2>
          <p>{{ short() ? 'Short section: the page is barely taller than the viewport.' : 'Long section.' }}</p>
        </div>
      </div>
    </main>
  `,
  styles: `
    :host { display: block; --wc-shell-header-h: 64px; --wc-shell-header-h-xs: 56px; }
    .h-app {
      position: sticky; top: 0; z-index: 110; height: 64px; display: flex; align-items: center; padding: 0 20px;
      background: linear-gradient(180deg, var(--color-header-from), var(--color-header-to)); color: var(--color-slate-0); font: var(--wc-type-body-m-bold);
    }
    .h-main { display: flex; flex-direction: column; gap: 16px; padding: 24px 32px; }
    .h-body { display: grid; grid-template-columns: 220px minmax(0, 1fr); gap: 20px; align-items: start; }
    .h-rail { position: sticky; top: calc(64px + var(--wc-record-header-height, 0px) + 16px); }
    .h-content { padding: 20px; border-radius: 12px; background: var(--color-container); }
    @media (max-width: 1023.98px) {
      .h-body { grid-template-columns: minmax(0, 1fr); }
      .h-rail { top: calc(64px + var(--wc-record-header-height, 0px)); z-index: 20; }
    }
  `,
})
export class WcRecordHarness {
  readonly short = input(false);
  protected readonly sections = G_SECTIONS;
  protected readonly steps = G_ONBOARDING_STEPS;
  protected readonly statuses = [
    { term: 'Risk profile', label: 'In date', tone: 'success' as const, detail: '4 · Moderate · expires 14 Mar 2027' },
    { term: 'KYC', label: 'Expiring', tone: 'warning' as const, detail: 'Expires 18 Oct 2026' },
    { term: 'Next review', label: 'Overdue', tone: 'error' as const, detail: 'Overdue by 46 days' },
  ];
  protected readonly alerts = [
    { id: 'a1', severity: 'high' as const, nudgeClass: 'compliance' as const, title: 'Review overdue', due: 'Overdue by 46 days', actionLabel: 'Schedule review' },
  ];
}
