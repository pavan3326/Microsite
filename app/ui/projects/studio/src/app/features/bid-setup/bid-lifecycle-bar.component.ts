import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { WcEntitlementService, personasFromCapabilities } from '@wc/core';
import { screenById, screenRoute, taskOn } from '../../core/consoles';

export type BidLifecycleStep = 'import' | 'workbench' | 'cockpit' | 'submission' | 'room';

interface StepDef {
  readonly id: BidLifecycleStep;
  readonly num: number;
  readonly label: string;
  readonly screenId: string;
  readonly usesBidParam: boolean;
}

const STEPS: readonly StepDef[] = [
  { id: 'import', num: 1, label: 'RFP Import', screenId: 'DS-BID-02', usesBidParam: true },
  { id: 'workbench', num: 2, label: 'Fitment & Review', screenId: 'DS-BID-04', usesBidParam: true },
  { id: 'cockpit', num: 3, label: 'Bid Cockpit', screenId: 'DS-BID-08', usesBidParam: true },
  { id: 'submission', num: 4, label: 'Submission', screenId: 'DS-BID-11', usesBidParam: true },
  { id: 'room', num: 5, label: 'Deal Room', screenId: 'DS-STU-02', usesBidParam: false },
];

/**
 * Unified presales-to-room handoff bar (Wave 3).
 * Preserves ?bid= across every bid screen so presales, reviewers, and bid managers move
 * from RFP import -> fitment -> cockpit -> submission -> Deal Room without redundant navigation.
 */
@Component({
  selector: 'ds-bid-lifecycle-bar',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav class="blb" aria-label="RFP to Deal Room workflow" data-testid="ds-bid-lifecycle-bar">
      <ol class="blb__steps">
        @for (s of items(); track s.id; let i = $index) {
          <li class="blb__item" [class.is-active]="s.id === active()" [class.is-done]="i < activeIndex()">
            @if (s.route && s.id !== active()) {
              <a class="blb__link" [routerLink]="s.route" [queryParams]="s.queryParams" [attr.data-testid]="'blb-step-' + s.id">
                <span class="blb__num">{{ s.num }}</span>
                <span class="blb__label">{{ s.label }}</span>
              </a>
            } @else {
              <span class="blb__link blb__link--static" [attr.aria-current]="s.id === active() ? 'step' : null" [attr.data-testid]="'blb-step-' + s.id">
                <span class="blb__num">{{ s.num }}</span>
                <span class="blb__label">{{ s.label }}</span>
              </span>
            }
          </li>
        }
      </ol>
      @if (statusText()) {
        <span class="blb__status" data-testid="blb-status">{{ statusText() }}</span>
      }
    </nav>
  `,
  styles: `
    .blb {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: var(--wc-space-2) var(--wc-space-4);
      padding: var(--wc-space-2) var(--wc-space-4);
      margin-bottom: var(--wc-space-3);
      border-radius: var(--wc-radius-card);
      background: var(--color-container);
      box-shadow: inset 0 0 0 1px var(--color-divider);
    }
    .blb__steps {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--wc-space-2);
    }
    .blb__item {
      display: inline-flex;
      align-items: center;
    }
    .blb__item + .blb__item::before {
      content: '›';
      margin-right: var(--wc-space-2);
      color: var(--color-body-s);
      font-weight: 600;
    }
    .blb__link {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 10px;
      border-radius: 999px;
      font: var(--wc-type-body-s);
      color: var(--color-body-m);
      text-decoration: none;
      transition: background 120ms ease, color 120ms ease;
    }
    a.blb__link:hover {
      background: var(--color-surface-subtle, rgba(0, 0, 0, 0.04));
      color: var(--color-text-link);
    }
    .blb__link--static {
      cursor: default;
      opacity: 0.72;
    }
    .blb__item.is-active .blb__link {
      opacity: 1;
      font-weight: 700;
      color: var(--color-heading);
      background: var(--color-accent-subtle, rgba(0, 102, 204, 0.1));
    }
    .blb__item.is-done .blb__num {
      background: var(--color-status-success-bg, #e6f4ea);
      color: var(--color-status-success-fg, #137333);
    }
    .blb__num {
      display: inline-grid;
      place-items: center;
      width: 18px;
      height: 18px;
      border-radius: 50%;
      font-size: 11px;
      font-weight: 700;
      background: var(--color-divider);
      color: var(--color-heading);
    }
    .blb__item.is-active .blb__num {
      background: var(--color-text-link);
      color: #fff;
    }
    .blb__status {
      font: var(--wc-type-body-s);
      font-weight: 600;
      color: var(--color-body-m);
      white-space: nowrap;
    }
  `,
})
export class BidLifecycleBar {
  private readonly entitlement = inject(WcEntitlementService);
  private readonly personas = computed(() => personasFromCapabilities(this.entitlement.granted()));

  readonly active = input.required<BidLifecycleStep>();
  readonly bidRef = input<string>('');
  readonly statusText = input<string>('');

  protected readonly activeIndex = computed(() => STEPS.findIndex((s) => s.id === this.active()));

  protected readonly items = computed(() => {
    const personas = this.personas();
    const bid = this.bidRef().trim();
    return STEPS.map((step) => {
      const screen = screenById(step.screenId);
      const allowed = !!screen && taskOn(screen, personas) !== null;
      return {
        ...step,
        route: allowed && screen ? screenRoute(screen) : null,
        queryParams: step.usesBidParam && bid ? { bid } : null,
      };
    });
  });
}
