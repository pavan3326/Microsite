import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { WcLockedNotice } from '../../domain/workflow.component';
import { WcBreadcrumbs } from '../../navigation/breadcrumbs.component';
import { WcPagination } from '../../navigation/pagination.component';
import { WcSection, WcSectionRail } from '../../navigation/section-rail.component';
import { WcStep, WcStepper } from '../../navigation/stepper.component';
import { WcTabs } from '../../navigation/tabs.component';
import { GALLERY_STYLES } from '../gallery.styles';

export const G_ONBOARDING_STEPS: WcStep[] = [
  { id: 'enquiry', label: 'Enquiry', state: 'complete' },
  { id: 'client-type', label: 'Client type', state: 'complete' },
  { id: 'people', label: 'People and roles', state: 'complete', subLabel: '2 people' },
  { id: 'contact', label: 'Contact details', state: 'complete' },
  { id: 'consents', label: 'Consents', state: 'error', errorCount: 2 },
  { id: 'aml', label: 'AML / KYC', state: 'current', subLabel: 'Person 1 of 2: Sample Holder One' },
  { id: 'screening', label: 'Screening', state: 'available' },
  { id: 'sof', label: 'Source of wealth', state: 'available' },
  { id: 'terms', label: 'Terms and fees', state: 'available' },
  { id: 'documents', label: 'Documents', state: 'available' },
  { id: 'signoff', label: 'AML sign-off', state: 'locked', lockedReason: 'Unlocks when screening is complete' },
  { id: 'activation', label: 'Activation', state: 'locked', lockedReason: 'Unlocks after AML sign-off' },
];

export const G_SECTIONS: WcSection[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'risk-profile', label: 'Risk profile', group: 'Discover', count: 2 },
  { id: 'risk', label: 'Risk profile', group: 'Discover' },
  { id: 'goals', label: 'Goals', group: 'Plan' },
  { id: 'plan', label: 'Investment proposal', group: 'Plan', lockedReason: 'Unlocks when the risk profile is completed' },
  { id: 'recommendations', label: 'Recommendations', group: 'Advise', lockedReason: 'Unlocks when the plan is agreed' },
  { id: 'portfolio', label: 'Portfolio', group: 'Serve' },
  { id: 'reviews', label: 'Reviews', group: 'Serve', count: 1 },
  { id: 'documents', label: 'Documents', group: 'Records', count: 5 },
  { id: 'notes', label: 'Notes & activity', group: 'Records' },
];

/** Gallery: B2 navigation and B9.13 stepper. */
@Component({
  selector: 'wc-gallery-navigation',
  imports: [WcTabs, WcBreadcrumbs, WcPagination, WcStepper, WcSectionRail, WcLockedNotice],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="g-section" id="navigation">
      <div class="g-head">
        <span class="g-kicker">B2 · Navigation</span>
        <h2 class="g-h2">Tabs, breadcrumbs, pagination, stepper and section rail</h2>
        <p class="g-lead">Below 1024 px the stepper becomes a compact "Step 6 of 12" bar and the section rail a sticky Sections selector (resize the window, or see the forced-compact examples).</p>
      </div>
      <div class="g-demo">
        <wc-breadcrumbs [crumbs]="crumbs" />
        <wc-tabs label="Meetings" [tabs]="tabs" [selected]="tab()" (selectedChange)="tab.set($event)">
          @switch (tab()) {
            @case ('upcoming') { <p>4 meetings in the next 7 days. The next is the Birch account review on 9 Oct 2026 at 9:30am.</p> }
            @case ('unfinished') { <p>3 meetings need an outcome recorded.</p> }
            @default { <p>Past meetings, most recent first.</p> }
          }
        </wc-tabs>
      </div>
      <div class="g-demo g-demo--flush">
        <wc-pagination [length]="1312" [pageIndex]="page()" (pageIndexChange)="page.set($event)" noun="accounts" />
      </div>
      <div class="g-grid-3">
        <div class="g-demo">
          <div class="g-demo-head"><h3 class="g-demo-title">Vertical stepper (onboarding)</h3><p class="g-note">Complete · error · current · available · locked with reason.</p></div>
          <wc-stepper [steps]="steps" label="Onboarding steps" />
        </div>
        <div class="g-demo">
          <div class="g-demo-head"><h3 class="g-demo-title">Section rail (client record)</h3></div>
          <wc-section-rail [sections]="sections" [current]="section()" (sectionSelect)="section.set($event.id)" (lockedSelect)="locked.set($event.label)" />
        </div>
        <div class="g-stack">
          <div class="g-demo">
            <div class="g-demo-head"><h3 class="g-demo-title">Compact (below 1024 px)</h3></div>
            <wc-stepper [steps]="steps" [forceCompact]="true" label="Onboarding steps" />
            <wc-section-rail [sections]="sections" [current]="section()" [forceCompact]="true" (sectionSelect)="section.set($event.id)" />
          </div>
          @if (locked()) {
            <div class="g-demo">
              <wc-locked-notice [section]="locked()" reason="It unlocks when the risk profile is completed." [progress]="{ done: 4, total: 6, label: 'Risk profile' }" [action]="{ label: 'Continue risk profile', route: '/' }" />
            </div>
          }
        </div>
      </div>
      <div class="g-demo">
        <div class="g-demo-head"><h3 class="g-demo-title">Horizontal stepper (meeting record)</h3></div>
        <wc-stepper orientation="horizontal" [steps]="meetingSteps" label="Meeting steps" />
      </div>
    </section>
  `,
  styles: [GALLERY_STYLES],
})
export class WcGalleryNavigation {
  protected readonly crumbs = [
    { label: 'Clients', route: '/' },
    { label: 'Client book', route: '/' },
    { label: 'Cedar account', route: '/' },
    { label: 'Risk profile', route: '/' },
    { label: 'Employment and income — Sample Holder One' },
  ];
  protected readonly tabs = [
    { id: 'upcoming', label: 'Upcoming', count: 4 },
    { id: 'unfinished', label: 'Unfinished', count: 3 },
    { id: 'past', label: 'Past' },
    { id: 'cancelled', label: 'Cancelled', disabled: 'No cancelled meetings in the last 12 months' },
  ];
  protected readonly tab = signal('upcoming');
  protected readonly page = signal(1);
  protected readonly steps = G_ONBOARDING_STEPS;
  protected readonly sections = G_SECTIONS;
  protected readonly section = signal('risk-profile');
  protected readonly locked = signal('');
  protected readonly meetingSteps: WcStep[] = [
    { id: 'prep', label: 'Prep pack', state: 'complete', subLabel: 'Reviewed' },
    { id: 'email', label: 'Client email', state: 'current' },
    { id: 'capture', label: 'Capture', state: 'available' },
    { id: 'updates', label: 'Proposed fact updates', state: 'submitted', subLabel: 'With the operations team' },
  ];
}
