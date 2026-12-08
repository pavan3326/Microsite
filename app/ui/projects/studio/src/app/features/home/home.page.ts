import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { WcEntitlementService, WcSessionService, personasFromCapabilities } from '@wc/core';
import { WcStatusChip } from '@wc/ui/lib/data/status-chip.component';
import { WcTone } from '@wc/ui/lib/core/types';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { DS_CONSOLE_AREAS, consoleName, screenById, screenRoute, tasksIn } from '../../core/consoles';

const MODE_TONE: Record<string, WcTone> = { work: 'info', review: 'pending', read: 'neutral' };

/**
 * DS-HOM-01 · Home: the start page for every role. One card per console where the person works or reviews, each
 * listing those screens with the one line of what they do there. Work is the default and carries no chip; Review is
 * marked, so a reviewer sees at a glance where they only sign off. Read screens are not listed (they open from the
 * deal, bid or room they belong to). Replaced by the persona's own start page as the consoles are built.
 */
@Component({
  selector: 'ds-home',
  imports: [WcPageHeader, WcStatusChip, RouterLink, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <wc-page-header [title]="'home.title' | transloco: { name: firstName() }" [description]="'home.actingAs' | transloco: { role: role(), scope: scope() }" />
    <p class="ds-home__intro">{{ 'home.intro' | transloco: { count: total() } }}</p>
    <div class="ds-home__grid" data-testid="DS-HOM-01__consoles">
      @for (c of consoles(); track c.id) {
        <section class="ds-home__card" [attr.aria-labelledby]="'ds-home-' + c.id" [attr.data-testid]="'DS-HOM-01__console-' + c.id">
          <h2 class="ds-home__h2" [id]="'ds-home-' + c.id">{{ c.name }}</h2>
          <ul class="ds-home__tasks">
            @for (t of c.tasks; track t.screenId) {
              <li class="ds-home__task">
                <a class="ds-home__link" [routerLink]="t.route" [attr.data-testid]="'DS-HOM-01__task-' + t.screenId">{{ t.title }}</a>
                <span class="ds-home__purpose">{{ t.purpose }}</span>
                @if (t.mode !== 'work') {
                  <wc-status-chip [label]="'screens.mode.' + t.mode | transloco" [tone]="modeTone(t.mode)" [plain]="true" />
                }
              </li>
            }
          </ul>
        </section>
      }
    </div>
  `,
  styles: `
    .ds-home__intro { margin: 0 0 var(--wc-space-4); font: var(--wc-type-body-m); color: var(--color-body-m); }
    .ds-home__grid { display: grid; gap: var(--wc-space-4); grid-template-columns: repeat(auto-fill, minmax(min(100%, 340px), 1fr)); align-items: start; }
    .ds-home__card { min-width: 0; padding: var(--wc-space-5); border-radius: var(--wc-radius-card); background: var(--color-container); box-shadow: inset 0 0 0 1px var(--color-divider); }
    .ds-home__h2 { margin: 0 0 var(--wc-space-3); font: var(--wc-type-sh2); color: var(--color-heading); text-wrap: balance; }
    .ds-home__tasks { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--wc-space-3); }
    .ds-home__task { display: grid; gap: 2px; justify-items: start; min-width: 0; }
    .ds-home__link { font: var(--wc-type-body-m-bold); color: var(--color-text-link); overflow-wrap: anywhere; }
    .ds-home__purpose { font: var(--wc-type-body-m); color: var(--color-body-m); overflow-wrap: anywhere; }
  `,
})
export class HomePage {
  private readonly session = inject(WcSessionService);
  private readonly entitlement = inject(WcEntitlementService);
  private readonly personas = computed(() => personasFromCapabilities(this.entitlement.granted()));

  protected readonly firstName = computed(() => this.session.user()?.firstName ?? '');
  protected readonly role = computed(() => this.session.activeRole() ?? '');
  protected readonly scope = computed(() => this.session.user()?.officeName ?? '');

  protected readonly consoles = computed(() =>
    DS_CONSOLE_AREAS.map((a) => ({
      id: a.id,
      name: consoleName(a.console),
      tasks: tasksIn(a.console, this.personas(), true).map((t) => ({ ...t, route: screenRoute(screenById(t.screenId)!) })),
    })).filter((c) => c.tasks.length),
  );
  protected readonly total = computed(() => this.consoles().reduce((n, c) => n + c.tasks.length, 0));

  protected modeTone(mode: string): WcTone {
    return MODE_TONE[mode] ?? 'neutral';
  }
}
