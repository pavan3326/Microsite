import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { WcEntitlementService, WcSessionService, personasFromCapabilities } from '@wc/core';
import { WcStatusChip } from '@wc/ui/lib/data/status-chip.component';
import { WcTone } from '@wc/ui/lib/core/types';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { screenById, taskOn } from '../../core/consoles';

const MODE_TONE: Record<string, WcTone> = { work: 'info', review: 'pending', read: 'neutral' };

/**
 * DR-ROOM-nn until each page is built: the screen's name, what the signed-in persona comes here to do (one line,
 * from the scope pack's screen policy) and how they stand on it (work or read).
 */
@Component({
  selector: 'dr-screen-placeholder',
  imports: [WcPageHeader, WcStatusChip, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <wc-page-header [title]="screen()?.title ?? ''" [description]="consoleLabel()" />
    @if (task(); as t) {
      <section class="dr-screen" [attr.data-testid]="screenId() + '__placeholder'">
        <div class="dr-screen__you">
          <wc-status-chip [label]="'screens.mode.' + t.mode | transloco" [tone]="modeTone(t.mode)" [attr.data-testid]="screenId() + '__mode'" />
          <h2 class="dr-screen__purpose" [attr.data-testid]="screenId() + '__purpose'">{{ t.purpose }}</h2>
        </div>
        <p class="dr-screen__state">{{ 'screens.notBuilt' | transloco }}</p>

      </section>
    }
  `,
  styles: `
    .dr-screen { display: grid; gap: var(--wc-space-4); max-width: 960px; }
    .dr-screen__you {
      display: grid; gap: var(--wc-space-2); justify-items: start;
      padding: var(--wc-space-5); border-radius: var(--wc-radius-card); background: var(--color-container);
      box-shadow: inset 0 0 0 1px var(--color-divider);
    }
    .dr-screen__purpose { margin: 0; font: var(--wc-type-sh1); color: var(--color-heading); text-wrap: balance; overflow-wrap: anywhere; }
    .dr-screen__state { margin: 0; font: var(--wc-type-body-m); color: var(--color-body-m); }
  `,
})
export class ScreenPlaceholderPage {
  private readonly route = inject(ActivatedRoute);
  private readonly entitlement = inject(WcEntitlementService);
  private readonly session = inject(WcSessionService);
  private readonly data = toSignal(this.route.data, { initialValue: this.route.snapshot.data });

  protected readonly screenId = computed(() => String(this.data()['screenId'] ?? ''));
  protected readonly screen = computed(() => screenById(this.screenId()));
  protected readonly consoleLabel = computed(() => this.session.user()?.officeName ?? '');
  private readonly personas = computed(() => personasFromCapabilities(this.entitlement.granted()));
  protected readonly task = computed(() => {
    const s = this.screen();
    return s ? taskOn(s, this.personas()) : null;
  });

  protected modeTone(mode: string): WcTone {
    return MODE_TONE[mode] ?? 'neutral';
  }
}
