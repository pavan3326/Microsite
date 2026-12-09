import { inject } from '@angular/core';
import { CanActivateFn, CanMatchFn, Route, Router, Routes, UrlTree } from '@angular/router';
import { provideTranslocoScope } from '@jsverse/transloco';
import { WcEntitlementService, matchCapability, personasFromCapabilities } from '@wc/core';
import { requireSignIn } from './core/auth/auth';
import { DS_CONSOLE_AREAS, DsConsoleArea, screenRoute, taskOn, tasksIn } from './core/consoles';
import { DS_SCREENS } from './policy/policy.generated';
import { ShellLayout } from './shell/shell-layout.component';

/** The persona codes of the role acted in. */
function personas(): string[] {
  return personasFromCapabilities(inject(WcEntitlementService).granted());
}

/** Landing: Home for everyone (every role holds `area.home`); `/no-access` otherwise. */
export const landingGuard = (): UrlTree => {
  const router = inject(Router);
  return router.parseUrl(inject(WcEntitlementService).can('area.home') ? '/home' : '/no-access');
};

/**
 * A console matches when the person may open any of its screens. That includes Read screens, which are not in the
 * menu but open from the record they belong to, so a console can be reachable by link without being on the rail.
 */
const matchConsole = (area: DsConsoleArea): CanMatchFn => () => tasksIn(area.console, personas()).length > 0;

/** A screen matches when the person holds a persona listed on it (Work, Review or Read). */
const matchScreen = (screenId: string): CanMatchFn => () => {
  const screen = DS_SCREENS.find((s) => s.screenId === screenId);
  return !!screen && taskOn(screen, personas()) !== null;
};

/** A console's own address opens its first menu screen; with none (Read only), its first readable screen. */
const consoleLanding = (area: DsConsoleArea): CanActivateFn => () => {
  const mine = tasksIn(area.console, personas());
  const first = mine.find((t) => t.mode !== 'read') ?? mine[0];
  const screen = first && DS_SCREENS.find((s) => s.screenId === first.screenId);
  return inject(Router).parseUrl(screen ? screenRoute(screen) : '/no-access');
};

/**
 * Screens that are built (slice 1a, 8 Dec 2026: the four meeting screens). Every other screen stays a placeholder.
 * Their text is in the root bundle (_root/meetings.json), so side panels and dialogs have it too. Meetings are staff-only: they live in the Seller workspace console and nowhere in the deal-room app.
 */
const BUILT_SCREENS: Readonly<Record<string, Route['loadComponent']>> = {
  'DS-MTG-01': () => import('./features/meetings/meetings.page').then((m) => m.MeetingsPage),
  'DS-MTG-02': () => import('./features/meetings/minutes-check.page').then((m) => m.MinutesCheckPage),
  'DS-MTG-03': () => import('./features/meetings/actions.page').then((m) => m.ActionsPage),
  'DS-MTG-04': () => import('./features/meetings/decision-log.page').then((m) => m.DecisionLogPage),
  // Slice 1b: the requirements workbench and its grid are one page (the grid is its second view); bulk accept
  // (DS-BID-05) is an action inside it, so its own address opens the workbench on the Confident lane.
  'DS-BID-04': () => import('./features/workbench/workbench.page').then((m) => m.WorkbenchPage),
  'DS-BID-05': () => import('./features/workbench/workbench.page').then((m) => m.WorkbenchPage),
  'DS-BID-06': () => import('./features/bid-workbench/expert-queries.page').then((m) => m.ExpertQueriesPage),
  'DS-BID-07': () => import('./features/workbench/workbench.page').then((m) => m.WorkbenchPage),
  'DS-BID-08': () => import('./features/bid-workbench/bid-cockpit.page').then((m) => m.BidCockpitPage),
  'DS-BID-09': () => import('./features/bid-workbench/deliverables.page').then((m) => m.BidDeliverablesPage),
  'DS-BID-10': () => import('./features/bid-workbench/prebid-questions.page').then((m) => m.PrebidQuestionsPage),
  'DS-BID-11': () => import('./features/submission/submission.page').then((m) => m.SubmissionPage),
  'DS-BID-12': () => import('./features/bid-workbench/kit-assembly.page').then((m) => m.KitAssemblyPage),
  'DS-BID-13': () => import('./features/bid-workbench/clarifications.page').then((m) => m.ClarificationsPage),
  'DS-BID-01': () => import('./features/bid-setup/bid-setup.page').then((m) => m.BidSetupPage),
  'DS-BID-02': () => import('./features/bid-setup/rfp-import.page').then((m) => m.RfpImportPage),
  'DS-BID-03': () => import('./features/bid-setup/scale-mapping.page').then((m) => m.ScaleMappingPage),
  'DS-STU-01': () => import('./features/pursuit/intake-wizard.page').then((m) => m.IntakeWizardPage),
  'DS-STU-02': () => import('./features/pursuit/studio-review.page').then((m) => m.StudioReviewPage),
  'DS-STU-03': () => import('./features/pursuit/room-versions.page').then((m) => m.RoomVersionsPage),
  'DS-STU-04': () => import('./features/pursuit/campaign-rooms.page').then((m) => m.CampaignRoomsPage),
  'DS-SEL-01': () => import('./features/pursuit/buying-team.page').then((m) => m.BuyingTeamPage),
  'DS-SEL-03': () => import('./features/pursuit/assisted-mode.page').then((m) => m.AssistedModePage),
  'DS-SEL-04': () => import('./features/pursuit/opportunity.page').then((m) => m.OpportunityPage),
  'DS-SEL-05': () => import('./features/pursuit/bid-decision.page').then((m) => m.BidDecisionPage),
  'DS-SEL-06': () => import('./features/pursuit/close-deal.page').then((m) => m.CloseDealPage),
  'DS-SEL-08': () => import('./features/pursuit/handover.page').then((m) => m.HandoverPage),
  'DS-SEL-02': () => import('./features/engagement/seller-workspace.page').then((m) => m.SellerWorkspacePage),
  'DS-SEL-09': () => import('./features/engagement/prospect-intelligence.page').then((m) => m.ProspectIntelligencePage),
  'DS-LDR-01': () => import('./features/engagement/leadership-pipeline.page').then((m) => m.LeadershipPipelinePage),
  'DS-LDR-02': () => import('./features/engagement/win-loss-learning.page').then((m) => m.WinLossLearningPage),
  'DS-LDR-03': () => import('./features/engagement/pilot-measures.page').then((m) => m.PilotMeasuresPage),
  'DS-DSK-01': () => import('./features/commercial/price-book.page').then((m) => m.PriceBookPage),
  'DS-DSK-02': () => import('./features/commercial/proposal-builder.page').then((m) => m.ProposalBuilderPage),
  'DS-DSK-03': () => import('./features/commercial/discount-approval.page').then((m) => m.DiscountApprovalPage),
  'DS-DSK-04': () => import('./features/commercial/proposal-versions.page').then((m) => m.ProposalVersionsPage),
  'DS-SEL-07': () => import('./features/commercial/sandbox-request.page').then((m) => m.SandboxRequestPage),
  'DS-SBX-01': () => import('./features/enablement/sandbox-mapping.page').then((m) => m.SandboxMappingPage),
  'DS-SBX-02': () => import('./features/commercial/sandbox-operations.page').then((m) => m.SandboxOperationsPage),
  'DS-SBX-03': () => import('./features/commercial/sandbox-lifetime.page').then((m) => m.SandboxLifetimePage),
  'DS-SBX-04': () => import('./features/enablement/developer-kit.page').then((m) => m.DeveloperKitPage),
  'DS-ENB-01': () => import('./features/enablement/enablement-hub.page').then((m) => m.EnablementHubPage),
  'DS-ENB-02': () => import('./features/enablement/practice-rooms.page').then((m) => m.PracticeRoomsPage),
  'DS-PTR-01': () => import('./features/enablement/partner-portal.page').then((m) => m.PartnerPortalPage),
  'DS-KNW-01': () => import('./features/knowledge/knowledge-workspace.page').then((m) => m.KnowledgeWorkspacePage),
  'DS-KNW-02': () => import('./features/knowledge/knowledge-workspace.page').then((m) => m.KnowledgeWorkspacePage),
  'DS-KNW-03': () => import('./features/knowledge/knowledge-workspace.page').then((m) => m.KnowledgeWorkspacePage),
  'DS-KNW-04': () => import('./features/knowledge/knowledge-workspace.page').then((m) => m.KnowledgeWorkspacePage),
  'DS-KNW-05': () => import('./features/knowledge/knowledge-workspace.page').then((m) => m.KnowledgeWorkspacePage),
  'DS-KNW-06': () => import('./features/knowledge/knowledge-workspace.page').then((m) => m.KnowledgeWorkspacePage),
  'DS-KNW-07': () => import('./features/knowledge/knowledge-workspace.page').then((m) => m.KnowledgeWorkspacePage),
  'DS-KNW-08': () => import('./features/knowledge/knowledge-workspace.page').then((m) => m.KnowledgeWorkspacePage),
  'DS-KNW-09': () => import('./features/knowledge/knowledge-workspace.page').then((m) => m.KnowledgeWorkspacePage),
  'DS-KNW-10': () => import('./features/knowledge/knowledge-workspace.page').then((m) => m.KnowledgeWorkspacePage),
  'DS-KNW-11': () => import('./features/knowledge/knowledge-workspace.page').then((m) => m.KnowledgeWorkspacePage),
  'DS-KNW-12': () => import('./features/knowledge/knowledge-workspace.page').then((m) => m.KnowledgeWorkspacePage),
  'DS-KNW-13': () => import('./features/knowledge/knowledge-workspace.page').then((m) => m.KnowledgeWorkspacePage),
  'DS-KNW-14': () => import('./features/knowledge/knowledge-workspace.page').then((m) => m.KnowledgeWorkspacePage),
  'DS-ADM-01': () => import('./features/admin/admin-workspace.page').then((m) => m.AdminWorkspacePage),
  'DS-ADM-02': () => import('./features/admin/admin-workspace.page').then((m) => m.AdminWorkspacePage),
  'DS-ADM-03': () => import('./features/admin/admin-workspace.page').then((m) => m.AdminWorkspacePage),
  'DS-ADM-04': () => import('./features/admin/admin-workspace.page').then((m) => m.AdminWorkspacePage),
  'DS-ADM-05': () => import('./features/admin/admin-workspace.page').then((m) => m.AdminWorkspacePage),
  'DS-ADM-06': () => import('./features/admin/admin-workspace.page').then((m) => m.AdminWorkspacePage),
  'DS-ADM-07': () => import('./features/admin/admin-workspace.page').then((m) => m.AdminWorkspacePage),
  'DS-ADM-08': () => import('./features/admin/admin-workspace.page').then((m) => m.AdminWorkspacePage),
  'DS-ADM-09': () => import('./features/admin/admin-workspace.page').then((m) => m.AdminWorkspacePage),
  'DS-ADM-10': () => import('./features/admin/admin-workspace.page').then((m) => m.AdminWorkspacePage),
  'DS-ADM-11': () => import('./features/admin/admin-workspace.page').then((m) => m.AdminWorkspacePage),
};

/** One console: its landing and one route per screen, a placeholder until the screen is built. */
function consoleRoute(area: DsConsoleArea): Route {
  const screens = DS_SCREENS.filter((s) => s.console === area.console);
  return {
    path: area.route.slice(1),
    canMatch: [matchConsole(area)],
    providers: [provideTranslocoScope('screens')],
    data: { breadcrumb: `nav.area.${area.id}` },
    children: [
      { path: '', pathMatch: 'full', canActivate: [consoleLanding(area)], children: [] },
      ...screens.map((s) => ({
        path: s.screenId.toLowerCase(),
        canMatch: [matchScreen(s.screenId)],
        loadComponent: BUILT_SCREENS[s.screenId] ?? (() => import('./shared/placeholder/screen-placeholder.page').then((m) => m.ScreenPlaceholderPage)),
        title: s.title,
        data: { screenId: s.screenId, console: area.console, breadcrumb: s.title },
      })),
    ],
  };
}

/**
 * Foundation-owned. Home, then the nine consoles on the rail (C02-C09, C11), each behind its persona's screens.
 * The rail shows a console only where the person works or reviews there (`area.*`); the routes also admit Read
 * screens, reached from their record.
 */
export const routes: Routes = [
  // The demo sign-in page (DS-GLB-00), outside the shell. Removed at single sign-on integration (core/auth/auth.ts).
  {
    path: 'login',
    loadComponent: () => import('./shell/login/login.page').then((m) => m.LoginPage),
    title: 'nav.shell.login.pageTitle',
    data: { screenId: 'DS-GLB-00' },
  },
  {
    path: 'signed-out',
    loadComponent: () => import('./shell/error-pages').then((m) => m.SignedOutPage),
    title: 'nav.shell.page.signedOut',
    data: { screenId: 'DS-GLB-13' },
  },
  {
    path: '',
    component: ShellLayout,
    // No session (a fresh tab), no workspace: to the sign-in page, the requested address kept as ?returnUrl=.
    canMatch: [requireSignIn],
    children: [
      { path: '', pathMatch: 'full', canActivate: [landingGuard], children: [] },
      {
        path: 'home',
        canMatch: [matchCapability('area.home')],
        loadComponent: () => import('./features/home/home.page').then((m) => m.HomePage),
        providers: [provideTranslocoScope('home')],
        title: 'nav.area.home',
        data: { screenId: 'DS-HOM-01', breadcrumb: 'nav.area.home' },
      },
      ...DS_CONSOLE_AREAS.map(consoleRoute),
      {
        path: 'ds-ptr-01',
        canMatch: [matchScreen('DS-PTR-01')],
        loadComponent: BUILT_SCREENS['DS-PTR-01'],
        title: 'Partner portal',
        data: { screenId: 'DS-PTR-01', console: 'C10', breadcrumb: 'Partner portal' },
      },
      {
        path: 'no-access',
        loadComponent: () => import('./shell/error-pages').then((m) => m.NotAvailablePage),
        data: { title: 'nav.shell.page.notAvailable', screenId: 'DS-GLB-12' },
      },
      {
        path: '**',
        loadComponent: () => import('./shell/error-pages').then((m) => m.NotAvailablePage),
        data: { title: 'nav.shell.page.notAvailable', screenId: 'DS-GLB-12' },
      },
    ],
  },
];
