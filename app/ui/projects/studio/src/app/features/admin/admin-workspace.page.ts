import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { AdminGovernanceApi, AdminOverview } from '@wc/api/lib/domains/admin/admin-governance.api';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcSkeleton } from '@wc/ui/lib/feedback/skeleton.component';
import { WcState } from '@wc/ui/lib/feedback/state.component';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { firstValueFrom } from 'rxjs';
import { commercialProblemText } from '../commercial/commercial-context';

const ADMIN_META: Record<string, { title: string; description: string }> = {
  'DS-ADM-01': { title: 'Users, roles & permissions by scope', description: 'Grant scoped roles across business units, product lines, and regions, and confirm quarterly access reviews.' },
  'DS-ADM-02': { title: 'Owner group assignment per product line', description: 'Assign the Product Line Admin, Content Editor, Approver, Commercial Owner, and Sandbox Owner for each line.' },
  'DS-ADM-03': { title: 'Metadata & list-of-values maintenance', description: 'Maintain scoped sales stages, outcome reasons, lead sources, and platform lists of values.' },
  'DS-ADM-04': { title: 'Workflow & approval chain designer', description: 'Configure discount thresholds, escalation paths, and segregation-of-duties approval chains.' },
  'DS-ADM-05': { title: 'Languages & terminology register', description: 'Manage supported languages and business-line terminology overrides.' },
  'DS-ADM-06': { title: 'Notification & communication templates', description: 'Edit room invites, reminders, and executive digests with live variable previews.' },
  'DS-ADM-07': { title: 'Integration hub & health board', description: 'Monitor connected CRM, identity, and MSOCK feeds, sync status, and error counts.' },
  'DS-ADM-08': { title: 'Configuration release', description: 'Bundle configuration changes, preview impact, require Security/Product approval, promote, or roll back.' },
  'DS-ADM-09': { title: 'Bank response-scale library', description: 'Maintain reusable bank RFP response scales, fit mappings, and commercial money rules.' },
  'DS-ADM-10': { title: 'Audit search & evidence export', description: 'Search the immutable audit trail across all Deal Studio actions and export compliance evidence packs.' },
  'DS-ADM-11': { title: 'Product line registry', description: 'Register new Intellect product lines with their supported regions and opportunity types.' },
};

/** C11 Admin & Configuration Console (DS-ADM-01 through DS-ADM-11). */
@Component({
  selector: 'ds-admin-workspace',
  imports: [FormsModule, WcButton, WcSkeleton, WcState, WcPageHeader],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../pursuit/pursuit.scss'],
  template: `
    <div class="ps-page">
      <wc-page-header [title]="meta.title" [description]="meta.description" />

      @if (state() === 'loading') {
        <wc-skeleton preset="list" [rows]="5" />
      } @else if (state() === 'error') {
        <wc-state variant="error" heading="Could not load Admin console" [body]="error()" />
      } @else if (data(); as d) {
        @switch (screenId) {
          @case ('DS-ADM-01') {
            @if (d.access.adm) {
              <section class="ps-card">
                <h2 class="ps-h2">Grant scoped role</h2>
                <div class="ps-form-grid">
                  <input class="ps-input" placeholder="Login e.g. priya.mehta" [ngModel]="f1()" (ngModelChange)="f1.set($event)" />
                  <input class="ps-input" placeholder="Display name" [ngModel]="f2()" (ngModelChange)="f2.set($event)" />
                  <input class="ps-input" placeholder="Role code (SEL / FNL / BID / COM / ADM)" [ngModel]="f3()" (ngModelChange)="f3.set($event)" />
                  <input class="ps-input" placeholder="Scope e.g. WEALTH / UK" [ngModel]="f4()" (ngModelChange)="f4.set($event)" />
                </div>
                <div class="ps-actions"><button type="button" wcButton variant="primary" [disabled]="busy()" (click)="grantRole()">Grant role</button></div>
              </section>
            }
            <section class="ps-card">
              <h2 class="ps-h2">Scoped role grants ({{ d.users.length }})</h2>
              <div class="ps-list">
                @for (u of d.users; track u.id) {
                  <div class="ps-item">
                    <div class="ps-row"><strong>{{ u.displayName }} ({{ u.login }})</strong><span class="ps-pill ps-pill--pass">{{ u.roleCode }} · {{ u.scope }}</span></div>
                    <div class="ps-small">Status: {{ u.status }} @if (u.lastReviewedBy) { · Quarterly review confirmed by {{ u.lastReviewedBy }} }</div>
                    @if (d.access.sec) {
                      <div class="ps-actions"><button type="button" wcButton variant="ghost" [disabled]="busy()" (click)="confirmReview(u.id, u.version)">Confirm quarterly review</button></div>
                    }
                  </div>
                }
              </div>
            </section>
          }

          @case ('DS-ADM-02') {
            @if (d.access.adm || d.access.pla) {
              <section class="ps-card">
                <h2 class="ps-h2">Assign product-line owner group</h2>
                <div class="ps-form-grid">
                  <input class="ps-input" placeholder="Product line" [ngModel]="f1()" (ngModelChange)="f1.set($event)" />
                  <input class="ps-input" placeholder="PLA (Product Line Admin)" [ngModel]="f2()" (ngModelChange)="f2.set($event)" />
                  <input class="ps-input" placeholder="CED (Content Editor)" [ngModel]="f3()" (ngModelChange)="f3.set($event)" />
                  <input class="ps-input" placeholder="PLP (Approver)" [ngModel]="f4()" (ngModelChange)="f4.set($event)" />
                </div>
                <div class="ps-actions"><button type="button" wcButton variant="primary" [disabled]="busy()" (click)="saveOwnerGroup()">Save owner group</button></div>
              </section>
            }
            <section class="ps-card">
              <h2 class="ps-h2">Owner groups ({{ d.ownerGroups.length }})</h2>
              <div class="ps-list">
                @for (g of d.ownerGroups; track g.id) {
                  <div class="ps-item"><div class="ps-row"><strong>{{ g.productLine }}</strong><span class="ps-pill">5 roles assigned</span></div><div class="ps-small">PLA: {{ g.pla }} · CED: {{ g.ced }} · PLP: {{ g.plp }} · CMO: {{ g.cmo }} · SBO: {{ g.sbo }}</div></div>
                }
              </div>
            </section>
          }

          @case ('DS-ADM-03') {
            @if (d.access.adm || d.access.sop) {
              <section class="ps-card">
                <h2 class="ps-h2">Add list-of-values entry</h2>
                <div class="ps-form-grid">
                  <input class="ps-input" placeholder="List code e.g. OUTCOME_REASON" [ngModel]="f1()" (ngModelChange)="f1.set($event)" />
                  <input class="ps-input" placeholder="Scope e.g. Global / UK" [ngModel]="f2()" (ngModelChange)="f2.set($event)" />
                  <input class="ps-input" placeholder="Value label" [ngModel]="f3()" (ngModelChange)="f3.set($event)" />
                </div>
                <div class="ps-actions"><button type="button" wcButton variant="primary" [disabled]="busy()" (click)="addMetadata()">Add value</button></div>
              </section>
            }
            <section class="ps-card">
              <h2 class="ps-h2">Metadata &amp; LOV entries ({{ d.metadataLists.length }})</h2>
              <div class="ps-list">
                @for (m of d.metadataLists; track m.id) {
                  <div class="ps-item"><div class="ps-row"><strong>{{ m.listCode }} · {{ m.value }}</strong><span class="ps-pill ps-pill--pass">{{ m.scope }}</span></div><div class="ps-small">Status: {{ m.status }} · Updated by {{ m.updatedBy }}</div></div>
                }
              </div>
            </section>
          }

          @case ('DS-ADM-04') {
            @if (d.access.adm) {
              <section class="ps-card">
                <h2 class="ps-h2">Add approval chain</h2>
                <div class="ps-form-grid">
                  <input class="ps-input" placeholder="Chain name" [ngModel]="f1()" (ngModelChange)="f1.set($event)" />
                  <input class="ps-input" placeholder="Trigger rule e.g. Discount > 12%" [ngModel]="f2()" (ngModelChange)="f2.set($event)" />
                  <input class="ps-input ps-field--full" placeholder="Approval steps e.g. COM -> BUH -> FAP" [ngModel]="f3()" (ngModelChange)="f3.set($event)" />
                </div>
                <div class="ps-actions"><button type="button" wcButton variant="primary" [disabled]="busy()" (click)="addChain()">Add chain</button></div>
              </section>
            }
            <section class="ps-card">
              <h2 class="ps-h2">Approval chains ({{ d.approvalChains.length }})</h2>
              <div class="ps-list">
                @for (c of d.approvalChains; track c.id) {
                  <div class="ps-item"><div class="ps-row"><strong>{{ c.name }}</strong>@if (c.sodChecked) { <span class="ps-pill ps-pill--pass">SoD verified</span> } @else { <span class="ps-pill">SoD not checked</span> }</div><div class="ps-small">Trigger: {{ c.triggerRule }} · Steps: {{ c.steps }}</div></div>
                }
              </div>
            </section>
          }

          @case ('DS-ADM-05') {
            @if (d.access.adm) {
              <section class="ps-card">
                <h2 class="ps-h2">Add terminology entry</h2>
                <div class="ps-form-grid">
                  <input class="ps-input" placeholder="Language (en-GB / ar-AE)" [ngModel]="f1()" (ngModelChange)="f1.set($event)" />
                  <input class="ps-input" placeholder="Term key" [ngModel]="f2()" (ngModelChange)="f2.set($event)" />
                  <input class="ps-input" placeholder="Approved display term" [ngModel]="f3()" (ngModelChange)="f3.set($event)" />
                </div>
                <div class="ps-actions"><button type="button" wcButton variant="primary" [disabled]="busy()" (click)="addTerm()">Save term</button></div>
              </section>
            }
            <section class="ps-card">
              <h2 class="ps-h2">Languages &amp; terminology ({{ d.terminology.length }})</h2>
              <div class="ps-list">
                @for (t of d.terminology; track t.id) {
                  <div class="ps-item"><div class="ps-row"><strong>{{ t.key }} -> {{ t.term }}</strong><span class="ps-pill">{{ t.language }} · {{ t.productLine }}</span></div></div>
                }
              </div>
            </section>
          }

          @case ('DS-ADM-06') {
            @if (d.access.mkt) {
              <section class="ps-card">
                <h2 class="ps-h2">Add communication template</h2>
                <div class="ps-form-grid">
                  <input class="ps-input" placeholder="Template name" [ngModel]="f1()" (ngModelChange)="f1.set($event)" />
                  <input class="ps-input" placeholder="Subject line" [ngModel]="f2()" (ngModelChange)="f2.set($event)" />
                  <textarea class="ps-textarea ps-field--full" rows="2" placeholder="Template body with {{ '{{' }}bankName{{ '}}' }} variables" [ngModel]="f3()" (ngModelChange)="f3.set($event)"></textarea>
                </div>
                <div class="ps-actions"><button type="button" wcButton variant="primary" [disabled]="busy()" (click)="addTemplate()">Save template</button></div>
              </section>
            }
            <section class="ps-card">
              <h2 class="ps-h2">Notification templates ({{ d.templates.length }})</h2>
              <div class="ps-list">
                @for (t of d.templates; track t.id) {
                  <div class="ps-item"><div class="ps-row"><strong>{{ t.name }}</strong><span class="ps-pill">{{ t.channel }}</span></div><div class="ps-small">Subject: {{ t.subject }}</div><p class="ps-body">{{ t.body }}</p></div>
                }
              </div>
            </section>
          }

          @case ('DS-ADM-07') {
            @if (d.access.adm) {
              <section class="ps-card">
                <h2 class="ps-h2">Register system integration</h2>
                <div class="ps-form-grid">
                  <input class="ps-input" placeholder="System e.g. Salesforce CRM / Okta SSO" [ngModel]="f1()" (ngModelChange)="f1.set($event)" />
                  <input class="ps-input" placeholder="Direction (Inbound / Bi-directional)" [ngModel]="f2()" (ngModelChange)="f2.set($event)" />
                </div>
                <div class="ps-actions"><button type="button" wcButton variant="primary" [disabled]="busy()" (click)="addIntegration()">Connect system</button></div>
              </section>
            }
            <section class="ps-card">
              <h2 class="ps-h2">Integration health board ({{ d.integrations.length }})</h2>
              <div class="ps-list">
                @for (i of d.integrations; track i.id) {
                  <div class="ps-item"><div class="ps-row"><strong>{{ i.system }}</strong><span class="ps-pill" [class.ps-pill--pass]="i.status === 'healthy'" [class.ps-pill--warn]="i.status !== 'healthy'">{{ i.status }}</span></div><div class="ps-small">{{ i.direction }} · Last sync: {{ i.lastSyncAt }} · Errors: {{ i.errorCount }}</div></div>
                }
              </div>
            </section>
          }

          @case ('DS-ADM-08') {
            @if (d.access.adm) {
              <section class="ps-card">
                <h2 class="ps-h2">Bundle configuration release</h2>
                <div class="ps-form-grid">
                  <input class="ps-input" placeholder="Release tag e.g. CFG-2027.02" [ngModel]="f1()" (ngModelChange)="f1.set($event)" />
                  <input class="ps-input" placeholder="Impacted areas" [ngModel]="f2()" (ngModelChange)="f2.set($event)" />
                  <input class="ps-input ps-field--full" placeholder="Change summary" [ngModel]="f3()" (ngModelChange)="f3.set($event)" />
                </div>
                <div class="ps-actions"><button type="button" wcButton variant="primary" [disabled]="busy()" (click)="createRelease()">Bundle release</button></div>
              </section>
            }
            <section class="ps-card">
              <h2 class="ps-h2">Configuration releases ({{ d.releases.length }})</h2>
              <div class="ps-list">
                @for (r of d.releases; track r.id) {
                  <div class="ps-item">
                    <div class="ps-row"><strong>{{ r.tag }}</strong><span class="ps-pill" [class.ps-pill--pass]="r.status === 'promoted'" [class.ps-pill--warn]="r.status !== 'promoted'">{{ r.status }}</span></div>
                    <p class="ps-body">{{ r.summary }}</p>
                    <div class="ps-small">Impacted: {{ r.impactedAreas }} @if (r.approvedBy) { · Approved by {{ r.approvedBy }} }</div>
                    <div class="ps-actions">
                      @if ((d.access.sec || d.access.plp) && r.status === 'draft') {
                        <button type="button" wcButton variant="primary" [disabled]="busy()" (click)="releaseAct(r.id, 'approve', r.version)">Approve release</button>
                      }
                      @if (d.access.adm && r.status === 'approved') {
                        <button type="button" wcButton variant="primary" [disabled]="busy()" (click)="releaseAct(r.id, 'promote', r.version)">Promote to live</button>
                      }
                      @if (d.access.adm && r.status === 'promoted') {
                        <button type="button" wcButton variant="ghost" [disabled]="busy()" (click)="releaseAct(r.id, 'rollback', r.version)">Roll back</button>
                      }
                    </div>
                  </div>
                }
              </div>
            </section>
          }

          @case ('DS-ADM-09') {
            @if (d.access.sop) {
              <section class="ps-card">
                <h2 class="ps-h2">Add bank response scale</h2>
                <div class="ps-form-grid">
                  <input class="ps-input" placeholder="Bank name" [ngModel]="f1()" (ngModelChange)="f1.set($event)" />
                  <input class="ps-input" placeholder="Codes e.g. S=Standard, C=Config, X=Custom, N=No" [ngModel]="f2()" (ngModelChange)="f2.set($event)" />
                  <input class="ps-input ps-field--full" placeholder="Commercial money rule" [ngModel]="f3()" (ngModelChange)="f3.set($event)" />
                </div>
                <div class="ps-actions"><button type="button" wcButton variant="primary" [disabled]="busy()" (click)="addScale()">Add scale</button></div>
              </section>
            }
            <section class="ps-card">
              <h2 class="ps-h2">Bank response-scale library ({{ d.scales.length }})</h2>
              <div class="ps-list">
                @for (s of d.scales; track s.id) {
                  <div class="ps-item">
                    <div class="ps-row"><strong>{{ s.bankName }}</strong><span class="ps-pill" [class.ps-pill--pass]="s.moneyConfirmed" [class.ps-pill--warn]="!s.moneyConfirmed">{{ s.moneyConfirmed ? 'Money rules confirmed' : 'Awaiting COM review' }}</span></div>
                    <p class="ps-body">{{ s.codes }}</p>
                    <div class="ps-small">Commercial rule: {{ s.commercialRule }}</div>
                    @if (d.access.com && !s.moneyConfirmed) {
                      <div class="ps-actions"><button type="button" wcButton variant="primary" [disabled]="busy()" (click)="confirmScale(s.id, s.version)">Confirm money rules</button></div>
                    }
                  </div>
                }
              </div>
            </section>
          }

          @case ('DS-ADM-10') {
            <section class="ps-card">
              <div class="ps-row">
                <h2 class="ps-h2">Immutable audit trail ({{ d.auditEntries.length }} events)</h2>
                <button type="button" wcButton variant="primary" (click)="exportEvidence()">Export evidence pack (JSON)</button>
              </div>
              <div class="ps-form-grid">
                <input class="ps-input" placeholder="Filter by actor, action, or entity..." [ngModel]="searchQuery()" (ngModelChange)="searchQuery.set($event)" />
                <div class="ps-actions"><button type="button" wcButton variant="ghost" [disabled]="busy()" (click)="load()">Search audit log</button></div>
              </div>
              <div class="ps-list">
                @for (ev of d.auditEntries; track ev.id) {
                  <div class="ps-item">
                    <div class="ps-row"><strong>{{ ev.action }}</strong><span class="ps-pill">{{ ev.entityType }} · {{ ev.entityId }}</span></div>
                    <div class="ps-small">Actor: {{ ev.actorLogin }} ({{ ev.actorKind }}) · {{ ev.occurredAt }}</div>
                  </div>
                }
              </div>
            </section>
          }

          @default {
            @if (d.access.adm || d.access.pla) {
              <section class="ps-card">
                <h2 class="ps-h2">Register product line</h2>
                <div class="ps-form-grid">
                  <input class="ps-input" placeholder="Code e.g. EMACH_TREASURY" [ngModel]="f1()" (ngModelChange)="f1.set($event)" />
                  <input class="ps-input" placeholder="Product line name" [ngModel]="f2()" (ngModelChange)="f2.set($event)" />
                  <input class="ps-input" placeholder="Regions e.g. UK, ME, APAC" [ngModel]="f3()" (ngModelChange)="f3.set($event)" />
                </div>
                <div class="ps-actions"><button type="button" wcButton variant="primary" [disabled]="busy()" (click)="registerLine()">Register product line</button></div>
              </section>
            }
            <section class="ps-card">
              <h2 class="ps-h2">Registered product lines ({{ d.productLines.length }})</h2>
              <div class="ps-list">
                @for (pl of d.productLines; track pl.id) {
                  <div class="ps-item"><div class="ps-row"><strong>{{ pl.name }} ({{ pl.code }})</strong><span class="ps-pill ps-pill--pass">{{ pl.status }}</span></div><div class="ps-small">Regions: {{ pl.regions }} · Opportunity types: {{ pl.opportunityTypes }}</div></div>
                }
              </div>
            </section>
          }
        }

        @if (notice()) { <p class="ps-notice">{{ notice() }}</p> }
        @if (actionError()) { <p class="ps-error">{{ actionError() }}</p> }
      }
    </div>
  `,
})
export class AdminWorkspacePage {
  private readonly api = inject(AdminGovernanceApi);
  private readonly route = inject(ActivatedRoute);
  protected readonly screenId = String(this.route.snapshot.data['screenId'] ?? 'DS-ADM-01');
  protected readonly meta = ADMIN_META[this.screenId] ?? ADMIN_META['DS-ADM-01'];

  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly error = signal('');
  protected readonly actionError = signal('');
  protected readonly notice = signal('');
  protected readonly busy = signal(false);
  protected readonly data = signal<AdminOverview | null>(null);
  protected readonly searchQuery = signal('');
  protected readonly f1 = signal('');
  protected readonly f2 = signal('');
  protected readonly f3 = signal('');
  protected readonly f4 = signal('');

  constructor() { void this.load(); }

  protected async load(): Promise<void> {
    this.state.set('loading'); this.error.set('');
    try {
      this.data.set(await firstValueFrom(this.api.overview(this.screenId, this.searchQuery())));
      this.state.set('ready');
    } catch (e) {
      this.error.set(commercialProblemText(e, 'Could not load Admin console.'));
      this.state.set('error');
    }
  }

  private async run(work: () => Promise<unknown>, okMsg: string): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true); this.notice.set(''); this.actionError.set('');
    try {
      await work();
      this.f1.set(''); this.f2.set(''); this.f3.set(''); this.f4.set('');
      this.notice.set(okMsg);
      this.data.set(await firstValueFrom(this.api.overview(this.screenId, this.searchQuery())));
    } catch (e) {
      this.actionError.set(commercialProblemText(e, 'Admin action could not be completed.'));
    } finally { this.busy.set(false); }
  }

  protected grantRole = () => this.run(() => firstValueFrom(this.api.grantRole({ login: this.f1().trim(), displayName: this.f2().trim(), roleCode: this.f3().trim() || 'SEL', scope: this.f4().trim() || 'WEALTH / UK' })), 'Scoped role granted and audited.');
  protected confirmReview = (id: string, v: number) => this.run(() => firstValueFrom(this.api.confirmAccessReview(id, v)), 'Quarterly access review confirmed.');
  protected saveOwnerGroup = () => this.run(() => firstValueFrom(this.api.saveOwnerGroup({ productLine: this.f1().trim(), pla: this.f2().trim(), ced: this.f3().trim(), plp: this.f4().trim(), cmo: 'Commercial Owner', sbo: 'Sandbox Owner' })), 'Owner group saved.');
  protected addMetadata = () => this.run(() => firstValueFrom(this.api.addMetadataValue({ listCode: this.f1().trim(), scope: this.f2().trim() || 'Global', value: this.f3().trim() })), 'Metadata value added.');
  protected addChain = () => this.run(() => firstValueFrom(this.api.addApprovalChain({ name: this.f1().trim(), triggerRule: this.f2().trim(), steps: this.f3().trim() })), 'Approval chain saved.');
  protected addTerm = () => this.run(() => firstValueFrom(this.api.addTerminology({ language: this.f1().trim() || 'en-GB', key: this.f2().trim(), term: this.f3().trim(), productLine: 'iGCB / Wealth' })), 'Terminology saved.');
  protected addTemplate = () => this.run(() => firstValueFrom(this.api.addTemplate({ name: this.f1().trim(), channel: 'Email', subject: this.f2().trim(), body: this.f3().trim() })), 'Communication template saved.');
  protected addIntegration = () => this.run(() => firstValueFrom(this.api.addIntegration({ system: this.f1().trim(), direction: this.f2().trim() || 'Bi-directional' })), 'Integration registered.');
  protected createRelease = () => this.run(() => firstValueFrom(this.api.createRelease({ tag: this.f1().trim(), impactedAreas: this.f2().trim() || 'RBAC & Workflows', summary: this.f3().trim() })), 'Configuration release bundled.');
  protected releaseAct = (id: string, act: 'approve' | 'promote' | 'rollback', v: number) => this.run(() => firstValueFrom(this.api.releaseAction(id, act, v)), `Release ${act} completed.`);
  protected addScale = () => this.run(() => firstValueFrom(this.api.addScale({ bankName: this.f1().trim(), codes: this.f2().trim(), commercialRule: this.f3().trim() })), 'Bank response scale added.');
  protected confirmScale = (id: string, v: number) => this.run(() => firstValueFrom(this.api.confirmScaleMoney(id, v)), 'Commercial money rules confirmed.');
  protected registerLine = () => this.run(() => firstValueFrom(this.api.registerProductLine({ code: this.f1().trim(), name: this.f2().trim(), regions: this.f3().trim() || 'UK, ME', opportunityTypes: 'New Logo, Existing Account' })), 'Product line registered.');

  protected exportEvidence(): void {
    const entries = this.data()?.auditEntries ?? [];
    if (typeof document === 'undefined') return;
    const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), count: entries.length, entries }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `deal-studio-audit-evidence-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    this.notice.set(`Exported ${entries.length} immutable audit records.`);
  }
}
