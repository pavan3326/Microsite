import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { WcEntitlementService, WcSessionService, personasFromCapabilities } from '@wc/core';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { DR_AREAS, DsPersonaTask, screenRoute, tasksIn } from '../../core/consoles';

/**
 * DR-HOM-01 · the room's own page for a guest: what they are asked to do here (their Work pages), then the rest of
 * the room they can read. Read pages open from here, never from the menu. Becomes the room home (DR-ROOM-01) when
 * that screen is built.
 */
@Component({
  selector: 'dr-home',
  imports: [WcPageHeader, RouterLink, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <wc-page-header [title]="'home.title' | transloco: { name: firstName() }" [description]="'home.actingAs' | transloco: { role: role(), room: room() }" />
    <div class="dr-home__grid">
      <section class="dr-home__card" aria-labelledby="dr-home-do" data-testid="DR-HOM-01__do">
        <h2 class="dr-home__h2" id="dr-home-do">{{ 'home.doHeading' | transloco }}</h2>
        @if (work().length) {
          <ul class="dr-home__tasks">
            @for (t of work(); track t.screenId) {
              <li class="dr-home__task">
                <a class="dr-home__link" [routerLink]="route(t)" [attr.data-testid]="'DR-HOM-01__task-' + t.screenId">{{ t.title }}</a>
                <span class="dr-home__purpose">{{ t.purpose }}</span>
              </li>
            }
          </ul>
        } @else {
          <p class="dr-home__purpose">{{ 'home.nothingToDo' | transloco }}</p>
        }
      </section>
      <section class="dr-home__card" aria-labelledby="dr-home-read" data-testid="DR-HOM-01__read">
        <h2 class="dr-home__h2" id="dr-home-read">{{ 'home.readHeading' | transloco }}</h2>
        <ul class="dr-home__tasks">
          @for (t of read(); track t.screenId) {
            <li class="dr-home__task">
              <a class="dr-home__link" [routerLink]="route(t)" [attr.data-testid]="'DR-HOM-01__read-' + t.screenId">{{ t.title }}</a>
              <span class="dr-home__purpose">{{ t.purpose }}</span>
            </li>
          }
        </ul>
      </section>
    </div>
  `,
  styles: `
    .dr-home__grid { display: grid; gap: var(--wc-space-4); grid-template-columns: repeat(auto-fill, minmax(min(100%, 380px), 1fr)); align-items: start; }
    .dr-home__card { min-width: 0; padding: var(--wc-space-5); border-radius: var(--wc-radius-card); background: var(--color-container); box-shadow: inset 0 0 0 1px var(--color-divider); }
    .dr-home__h2 { margin: 0 0 var(--wc-space-3); font: var(--wc-type-sh2); color: var(--color-heading); }
    .dr-home__tasks { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--wc-space-3); }
    .dr-home__task { display: grid; gap: 2px; justify-items: start; min-width: 0; }
    .dr-home__link { font: var(--wc-type-body-m-bold); color: var(--color-text-link); overflow-wrap: anywhere; }
    .dr-home__purpose { margin: 0; font: var(--wc-type-body-m); color: var(--color-body-m); overflow-wrap: anywhere; }
  `,
})
export class HomePage {
  private readonly session = inject(WcSessionService);
  private readonly entitlement = inject(WcEntitlementService);
  private readonly personas = computed(() => personasFromCapabilities(this.entitlement.granted()));
  private readonly all = computed(() => DR_AREAS.flatMap((a) => tasksIn(a, this.personas())));

  protected readonly firstName = computed(() => this.session.user()?.firstName ?? '');
  protected readonly role = computed(() => this.session.activeRole() ?? '');
  protected readonly room = computed(() => this.session.user()?.officeName ?? '');
  protected readonly work = computed(() => this.all().filter((t) => t.mode !== 'read'));
  // This page is the room home (DR-ROOM-01), so it does not link to itself.
  protected readonly read = computed(() => this.all().filter((t) => t.mode === 'read' && t.screenId !== 'DR-ROOM-01'));

  protected route(t: DsPersonaTask): string {
    return screenRoute(t.screenId);
  }
}
