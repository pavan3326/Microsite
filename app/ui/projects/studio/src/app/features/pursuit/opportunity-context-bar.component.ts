import { ChangeDetectionStrategy, Component, effect, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { SpineApi } from '@wc/api/lib/domains/spine/spine.api';
import type { SpineOpportunityContext } from '@wc/api/lib/domains/spine/spine.models';
import { WcToastService } from '@wc/ui/lib/feedback/toast.service';
import { firstValueFrom } from 'rxjs';

/**
 * Wave 2.5 (F37): Unified Workspace Context Header for an Opportunity.
 * Surfaces canonical Organisation, multi-product scope (Primary / Secondary / Discovery),
 * Stakeholders (with separate Deal Room invite status), Knowledge Book facts, and open
 * Change Impacts progressively without complicating Quick Room intake.
 */
@Component({
  selector: 'ds-opportunity-context-bar',
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .spine-bar {
      display: grid;
      gap: 0.75rem;
      padding: 0.85rem 1rem;
      margin: 0.75rem 0;
      border-radius: 10px;
      background: var(--wc-surface-subtle, #f6f8f6);
      border: 1px solid var(--wc-border-subtle, #dce3dc);
    }
    .spine-bar__top {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem 1rem;
      align-items: center;
      justify-content: space-between;
    }
    .spine-bar__pills {
      display: flex;
      flex-wrap: wrap;
      gap: 0.4rem;
      align-items: center;
    }
    .spine-pill {
      display: inline-flex;
      align-items: center;
      gap: 0.3rem;
      padding: 0.2rem 0.6rem;
      border-radius: 999px;
      font-size: 0.78rem;
      font-weight: 600;
      background: #ffffff;
      border: 1px solid #d4ddd4;
      color: #1f3326;
    }
    .spine-pill--primary {
      background: #1d4a33;
      color: #ffffff;
      border-color: #1d4a33;
    }
    .spine-pill--warn {
      background: #fff7e6;
      color: #8a5300;
      border-color: #f0c987;
    }
    .spine-bar__toggle {
      background: none;
      border: 1px solid #c5d1c5;
      border-radius: 6px;
      padding: 0.25rem 0.65rem;
      font-size: 0.78rem;
      font-weight: 600;
      color: #1d4a33;
      cursor: pointer;
    }
    .spine-drawer {
      display: grid;
      gap: 0.75rem;
      padding-top: 0.65rem;
      border-top: 1px solid #dce3dc;
      font-size: 0.84rem;
    }
    .spine-row {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
      align-items: center;
    }
    .spine-input {
      padding: 0.35rem 0.55rem;
      border: 1px solid #c5d1c5;
      border-radius: 6px;
      font-size: 0.82rem;
      background: #ffffff;
    }
  `,
  template: `
    @if (context(); as c) {
      <section class="spine-bar" aria-label="Unified opportunity context" data-testid="DS-SPINE-CONTEXT">
        <div class="spine-bar__top">
          <div class="spine-bar__pills">
            @if (c.organisation; as org) {
              <span class="spine-pill">{{ org.displayName }} ({{ org.ref }})</span>
            }
            @for (p of c.products; track p.id) {
              @if (p.assocRole !== 'REMOVED') {
                <span class="spine-pill" [class.spine-pill--primary]="p.assocRole === 'PRIMARY'">
                  {{ p.productName }} · {{ p.assocRole }}
                </span>
              }
            }
            @if (c.products.length === 0) {
              <span class="spine-pill">No product mapped yet</span>
            }
            <span class="spine-pill">{{ c.stakeholders.length }} stakeholder(s)</span>
            <span class="spine-pill">{{ c.facts.length }} Knowledge Book fact(s)</span>
            <span class="spine-pill">{{ c.linkedRooms.length }} Deal Room(s)</span>
            @if (c.openImpactCount > 0) {
              <span class="spine-pill spine-pill--warn" data-testid="DS-SPINE-IMPACTS">
                {{ c.openImpactCount }} open change impact(s)
              </span>
            }
          </div>
          <button type="button" class="spine-bar__toggle" (click)="expanded.set(!expanded())">
            {{ expanded() ? 'Hide connected context' : 'Connected context & products' }}
          </button>
        </div>

        @if (expanded()) {
          <div class="spine-drawer">
            <div class="spine-row">
              <strong>Add product to pursuit:</strong>
              <input type="text" class="spine-input" placeholder="Product name (e.g. WealthForce.ai)" [ngModel]="newProductName()" (ngModelChange)="newProductName.set($event)" />
              <select class="spine-input" [ngModel]="newProductRole()" (ngModelChange)="newProductRole.set($event)">
                <option value="PRIMARY">Primary</option>
                <option value="SECONDARY">Secondary</option>
                <option value="DISCOVERY">Discovery</option>
              </select>
              @if (newProductRole() === 'DISCOVERY') {
                <input type="text" class="spine-input" placeholder="Discovery reason (required)" [ngModel]="newJustification()" (ngModelChange)="newJustification.set($event)" />
              }
              <button type="button" class="spine-bar__toggle" [disabled]="saving() || !newProductName().trim()" (click)="addProduct()">
                Add product
              </button>
            </div>

            @if (c.impacts.length > 0) {
              <div>
                <strong>Cross-module change impacts:</strong>
                <ul style="margin: 0.35rem 0 0 1.1rem; padding: 0;">
                  @for (imp of c.impacts; track imp.id) {
                    <li style="margin-bottom: 0.25rem;">
                      <span>[{{ imp.status }}] {{ imp.summary }}</span>
                      @if (imp.status === 'OPEN') {
                        <button type="button" class="spine-bar__toggle" style="margin-left: 0.5rem;" (click)="resolveImpact(imp.id)">
                          Mark resolved
                        </button>
                      }
                    </li>
                  }
                </ul>
              </div>
            }
          </div>
        }
      </section>
    }
  `,
})
export class OpportunityContextBar {
  private readonly api = inject(SpineApi);
  private readonly toast = inject(WcToastService);

  readonly oppRef = input.required<string>();
  protected readonly context = signal<SpineOpportunityContext | null>(null);
  protected readonly expanded = signal(false);
  protected readonly saving = signal(false);
  protected readonly newProductName = signal('');
  protected readonly newProductRole = signal<'PRIMARY' | 'SECONDARY' | 'DISCOVERY'>('SECONDARY');
  protected readonly newJustification = signal('');

  constructor() {
    effect(() => {
      const ref = this.oppRef();
      if (ref) void this.load(ref);
    });
  }

  private async load(ref: string): Promise<void> {
    try {
      this.context.set(await firstValueFrom(this.api.getOpportunityContext(ref)));
    } catch {
      this.context.set(null);
    }
  }

  protected async addProduct(): Promise<void> {
    const name = this.newProductName().trim();
    if (!name || this.saving()) return;
    this.saving.set(true);
    try {
      const code = name.toUpperCase().replace(/[^A-Z0-9]+/g, '_').slice(0, 40);
      await firstValueFrom(
        this.api.addOpportunityProduct(this.oppRef(), {
          productCode: code || 'PRODUCT',
          productName: name,
          assocRole: this.newProductRole(),
          justification: this.newJustification().trim() || undefined,
        }),
      );
      this.newProductName.set('');
      this.newJustification.set('');
      this.toast.show({ tone: 'success', message: `${name} added to opportunity scope.` });
      await this.load(this.oppRef());
    } catch {
      this.toast.show({ tone: 'error', message: 'Could not add product mapping. Check required fields.' });
    } finally {
      this.saving.set(false);
    }
  }

  protected async resolveImpact(impactId: number): Promise<void> {
    try {
      await firstValueFrom(this.api.resolveImpact(this.oppRef(), impactId));
      await this.load(this.oppRef());
    } catch {
      this.toast.show({ tone: 'error', message: 'Could not resolve impact item.' });
    }
  }
}
