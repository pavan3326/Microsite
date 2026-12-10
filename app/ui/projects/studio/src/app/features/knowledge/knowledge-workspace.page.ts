import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { KnowledgeApi, KnowledgeOverview } from '@wc/api/lib/domains/knowledge/knowledge.api';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcSkeleton } from '@wc/ui/lib/feedback/skeleton.component';
import { WcState } from '@wc/ui/lib/feedback/state.component';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { firstValueFrom } from 'rxjs';
import { commercialProblemText } from '../commercial/commercial-context';
import { WcEntitlementService, personasFromCapabilities } from '@wc/core';
import { screenById, screenRoute, taskOn } from '../../core/consoles';

const SCREEN_META: Record<string, { title: string; description: string }> = {
  'DS-KNW-01': { title: 'Shared corporate annexures', description: 'Maintain company profiles, ISO/SOC certificates, and CVs reused across every RFP submission kit.' },
  'DS-KNW-02': { title: 'Standard upload template (non-MSOCK)', description: 'Upload structured knowledge batches for product lines without an MSOCK feed and fix rejected rows.' },
  'DS-KNW-03': { title: 'Release diff review', description: 'Review product release changes, impacted Deal Rooms, and approve new product-line versions.' },
  'DS-KNW-04': { title: 'Journey curation', description: 'Curate prospect journeys by opportunity type (New Logo vs. Existing Account) for each product line.' },
  'DS-KNW-05': { title: 'Feature catalogue curation', description: 'Maintain platform and optional features, delivery estimates, and release tags.' },
  'DS-KNW-06': { title: 'Answer & security library', description: 'Author canonical functional and security RFP answers with fit ratings and ownership.' },
  'DS-KNW-07': { title: 'Proof library with consent & expiry', description: 'Curate client proof assets, track expiry dates, and require Legal consent sign-off before use.' },
  'DS-KNW-08': { title: 'Collateral & media assets', description: 'Manage executive decks, architecture briefs, and video walkthroughs for Deal Rooms.' },
  'DS-KNW-09': { title: 'Template & page-block library', description: 'Curate reusable Deal Room templates and composable page blocks.' },
  'DS-KNW-10': { title: 'Team by region', description: 'Configure which regional sales, presales, and executive contacts appear in Deal Rooms.' },
  'DS-KNW-11': { title: 'Readiness check & publish line version', description: 'Verify product-line completeness and publish a versioned snapshot to sales and presales teams.' },
  'DS-KNW-12': { title: 'Library health', description: 'Resolve expiring proofs, conflicting entries, unowned answers, and stale assets.' },
  'DS-KNW-13': { title: 'Promote bid answers into the library', description: 'Promote winning RFP clarifications and specialist answers back into the canonical library.' },
  'DS-KNW-14': { title: 'Content performance', description: 'Track Deal Room views, RFP reuse frequency, and win-rate correlation by asset.' },
};

/** C08 Knowledge & Content Studio (DS-KNW-01 through DS-KNW-14). */
@Component({
  selector: 'ds-knowledge-workspace',
  imports: [FormsModule, RouterLink, WcButton, WcSkeleton, WcState, WcPageHeader],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../pursuit/pursuit.scss'],
  template: `
    <div class="ps-page">
      <wc-page-header [title]="meta.title" [description]="meta.description" />

      @if (state() === 'loading') {
        <wc-skeleton preset="list" [rows]="5" />
      } @else if (state() === 'error') {
        <wc-state variant="error" heading="Could not load Knowledge Studio" [body]="error()" />
      } @else if (data(); as d) {
        <section class="ps-card">
          <div class="ps-row">
            <span class="ps-eyebrow">Product line</span>
            <select class="ps-select" style="max-width: 280px" [ngModel]="productLine()" (ngModelChange)="switchLine($event)">
              @for (pl of d.productLines; track pl) {
                <option [value]="pl">{{ pl }}</option>
              }
            </select>
          </div>
        </section>

        @switch (screenId) {
          @case ('DS-KNW-01') {
            @if (d.access.ced) {
              <section class="ps-card">
                <h2 class="ps-h2">Upload shared corporate annexure</h2>
                <div class="ps-form-grid">
                  <input class="ps-input" placeholder="Document title" [ngModel]="f1()" (ngModelChange)="f1.set($event)" />
                  <input class="ps-input" placeholder="Category (Certificate / Profile / CV)" [ngModel]="f2()" (ngModelChange)="f2.set($event)" />
                  <input class="ps-input" type="date" [ngModel]="f3()" (ngModelChange)="f3.set($event)" />
                </div>
                <div class="ps-actions"><button type="button" wcButton variant="primary" [disabled]="busy()" (click)="addAnnexure()">Add annexure</button></div>
              </section>
            }
            <section class="ps-card">
              <h2 class="ps-h2">Corporate annexures ({{ d.annexures.length }})</h2>
              <div class="ps-list">
                @for (a of d.annexures; track a.id) {
                  <div class="ps-item"><div class="ps-row"><strong>{{ a.title }}</strong><span class="ps-pill ps-pill--pass">{{ a.category }}</span></div><div class="ps-small">Valid until {{ a.validUntil }} · Owner: {{ a.owner }}</div></div>
                }
              </div>
            </section>
          }

          @case ('DS-KNW-02') {
            @if (d.access.pla || d.access.ced) {
              <section class="ps-card">
                <h2 class="ps-h2">Upload standard knowledge template</h2>
                <div class="ps-form-grid">
                  <input class="ps-input" placeholder="Filename e.g. iGTB-Liquidity-R27.xlsx" [ngModel]="f1()" (ngModelChange)="f1.set($event)" />
                  <input class="ps-input" type="number" placeholder="Rows accepted" [ngModel]="n1()" (ngModelChange)="n1.set(+$event)" />
                  <input class="ps-input" type="number" placeholder="Rows rejected" [ngModel]="n2()" (ngModelChange)="n2.set(+$event)" />
                </div>
                <div class="ps-actions"><button type="button" wcButton variant="primary" [disabled]="busy()" (click)="addUpload()">Record upload batch</button></div>
              </section>
            }
            <section class="ps-card">
              <h2 class="ps-h2">Upload history ({{ d.uploads.length }})</h2>
              <div class="ps-list">
                @for (u of d.uploads; track u.id) {
                  <div class="ps-item"><div class="ps-row"><strong>{{ u.fileName }}</strong><span class="ps-pill" [class.ps-pill--pass]="u.rowsRejected === 0" [class.ps-pill--warn]="u.rowsRejected > 0">{{ u.status }}</span></div><div class="ps-small">{{ u.rowsAccepted }} accepted · {{ u.rowsRejected }} rejected · Uploaded by {{ u.uploadedBy }}</div></div>
                }
              </div>
            </section>
          }

          @case ('DS-KNW-03') {
            <section class="ps-card">
              <h2 class="ps-h2">Release diffs ({{ d.releaseDiffs.length }})</h2>
              <div class="ps-list">
                @for (rf of d.releaseDiffs; track rf.id) {
                  <div class="ps-item">
                    <div class="ps-row"><strong>{{ rf.release }}</strong><span class="ps-pill" [class.ps-pill--pass]="rf.status === 'approved'" [class.ps-pill--warn]="rf.status !== 'approved'">{{ rf.status }}</span></div>
                    <p class="ps-body">{{ rf.summary }}</p>
                    <div class="ps-small">Impacted Deal Rooms: {{ rf.impactedRooms }}</div>
                    @if (d.access.plp && rf.status !== 'approved') {
                      <div class="ps-actions"><button type="button" wcButton variant="primary" [disabled]="busy()" (click)="approveDiff(rf.id, rf.version)">Approve release diff</button></div>
                    }
                  </div>
                }
              </div>
            </section>
          }

          @case ('DS-KNW-04') {
            @if (d.access.ced) {
              <section class="ps-card">
                <h2 class="ps-h2">Add prospect journey</h2>
                <div class="ps-form-grid">
                  <input class="ps-input" placeholder="Journey name" [ngModel]="f1()" (ngModelChange)="f1.set($event)" />
                  <select class="ps-select" [ngModel]="f2()" (ngModelChange)="f2.set($event)"><option value="New Logo">New Logo</option><option value="Existing Account">Existing Account</option></select>
                  <input class="ps-input ps-field--full" placeholder="Measurable prospect outcome" [ngModel]="f3()" (ngModelChange)="f3.set($event)" />
                </div>
                <div class="ps-actions"><button type="button" wcButton variant="primary" [disabled]="busy()" (click)="addJourney()">Add journey</button></div>
              </section>
            }
            <section class="ps-card">
              <h2 class="ps-h2">Curated journeys ({{ d.journeys.length }})</h2>
              <div class="ps-list">
                @for (j of d.journeys; track j.id) {
                  <div class="ps-item"><div class="ps-row"><strong>{{ j.name }}</strong><span class="ps-pill">{{ j.opportunityType }}</span></div><p class="ps-body">{{ j.outcome }}</p></div>
                }
              </div>
            </section>
          }

          @case ('DS-KNW-05') {
            @if (d.access.ced || d.access.sbo || d.access.cmo) {
              <section class="ps-card">
                <h2 class="ps-h2">Add feature to catalogue</h2>
                <div class="ps-form-grid">
                  <input class="ps-input" placeholder="Feature name" [ngModel]="f1()" (ngModelChange)="f1.set($event)" />
                  <select class="ps-select" [ngModel]="f2()" (ngModelChange)="f2.set($event)"><option value="platform">Platform</option><option value="optional">Optional</option></select>
                  <input class="ps-input" type="number" placeholder="Delivery weeks" [ngModel]="n1()" (ngModelChange)="n1.set(+$event)" />
                </div>
                <div class="ps-actions"><button type="button" wcButton variant="primary" [disabled]="busy()" (click)="addFeature()">Add feature</button></div>
              </section>
            }
            <section class="ps-card">
              <h2 class="ps-h2">Feature catalogue ({{ d.features.length }})</h2>
              <div class="ps-list">
                @for (ft of d.features; track ft.id) {
                  <div class="ps-item"><div class="ps-row"><strong>{{ ft.name }}</strong><span class="ps-pill">{{ ft.kind }} · {{ ft.weeks }} wks</span></div><div class="ps-small">Release {{ ft.releaseTag }} · Updated by {{ ft.updatedBy }}</div></div>
                }
              </div>
            </section>
          }

          @case ('DS-KNW-06') {
            @if (d.access.ced || d.access.tec) {
              <section class="ps-card">
                <h2 class="ps-h2">Add canonical answer</h2>
                <div class="ps-form-grid">
                  <input class="ps-input" placeholder="Requirement topic" [ngModel]="f1()" (ngModelChange)="f1.set($event)" />
                  <select class="ps-select" [ngModel]="f2()" (ngModelChange)="f2.set($event)"><option value="Functional">Functional</option><option value="Security">Security</option><option value="Architecture">Architecture</option></select>
                  <textarea class="ps-textarea ps-field--full" rows="2" placeholder="Canonical RFP answer text" [ngModel]="f3()" (ngModelChange)="f3.set($event)"></textarea>
                </div>
                <div class="ps-actions"><button type="button" wcButton variant="primary" [disabled]="busy()" (click)="addAnswer()">Save canonical answer</button></div>
              </section>
            }
            <section class="ps-card">
              <h2 class="ps-h2">Answer &amp; security library ({{ d.answers.length }})</h2>
              <div class="ps-list">
                @for (a of d.answers; track a.id) {
                  <div class="ps-item"><div class="ps-row"><strong>{{ a.topic }}</strong><span class="ps-pill ps-pill--pass">{{ a.category }} · Fit {{ a.fit }}</span></div><p class="ps-body">{{ a.canonicalText }}</p><div class="ps-small">Owner: {{ a.owner }}</div></div>
                }
              </div>
            </section>
          }

          @case ('DS-KNW-07') {
            @if (d.access.ced) {
              <section class="ps-card">
                <h2 class="ps-h2">Add client proof asset</h2>
                <div class="ps-form-grid">
                  <input class="ps-input" placeholder="Client or anonymised label" [ngModel]="f1()" (ngModelChange)="f1.set($event)" />
                  <input class="ps-input" type="date" [ngModel]="f3()" (ngModelChange)="f3.set($event)" />
                  <input class="ps-input ps-field--full" placeholder="Proof headline & outcome" [ngModel]="f2()" (ngModelChange)="f2.set($event)" />
                </div>
                <div class="ps-actions"><button type="button" wcButton variant="primary" [disabled]="busy()" (click)="addProof()">Add proof asset</button></div>
              </section>
            }
            <section class="ps-card">
              <h2 class="ps-h2">Proof library ({{ d.proofs.length }})</h2>
              <div class="ps-list">
                @for (p of d.proofs; track p.id) {
                  <div class="ps-item">
                    <div class="ps-row"><strong>{{ p.client }}</strong><span class="ps-pill" [class.ps-pill--pass]="p.consentStatus === 'approved'" [class.ps-pill--warn]="p.consentStatus !== 'approved'">{{ p.consentStatus }}</span></div>
                    <p class="ps-body">{{ p.headline }}</p>
                    <div class="ps-small">Expires {{ p.expiresAt }} · Owner: {{ p.owner }}</div>
                    @if (d.access.leg && p.consentStatus !== 'approved') {
                      <div class="ps-actions"><button type="button" wcButton variant="primary" [disabled]="busy()" (click)="approveConsent(p.id, p.version)">Approve Legal consent</button></div>
                    }
                  </div>
                }
              </div>
            </section>
          }

          @case ('DS-KNW-08') {
            @if (d.access.ced) {
              <section class="ps-card">
                <h2 class="ps-h2">Add collateral or media asset</h2>
                <div class="ps-form-grid">
                  <input class="ps-input" placeholder="Asset title" [ngModel]="f1()" (ngModelChange)="f1.set($event)" />
                  <input class="ps-input" placeholder="Format (PDF Deck / Video / Brief)" [ngModel]="f2()" (ngModelChange)="f2.set($event)" />
                  <input class="ps-input" placeholder="Target audience" [ngModel]="f3()" (ngModelChange)="f3.set($event)" />
                </div>
                <div class="ps-actions"><button type="button" wcButton variant="primary" [disabled]="busy()" (click)="addCollateral()">Add collateral</button></div>
              </section>
            }
            <section class="ps-card">
              <h2 class="ps-h2">Collateral &amp; media ({{ d.collateral.length }})</h2>
              <div class="ps-list">
                @for (c of d.collateral; track c.id) {
                  <div class="ps-item"><div class="ps-row"><strong>{{ c.title }}</strong><span class="ps-pill">{{ c.format }}</span></div><div class="ps-small">Audience: {{ c.audience }} · {{ c.updatedBy }}</div></div>
                }
              </div>
            </section>
          }

          @case ('DS-KNW-09') {
            @if (d.access.ced) {
              <section class="ps-card">
                <h2 class="ps-h2">Add room template / page block</h2>
                <div class="ps-form-grid">
                  <input class="ps-input" placeholder="Template name" [ngModel]="f1()" (ngModelChange)="f1.set($event)" />
                  <input class="ps-input" placeholder="Block composition" [ngModel]="f2()" (ngModelChange)="f2.set($event)" />
                </div>
                <div class="ps-actions"><button type="button" wcButton variant="primary" [disabled]="busy()" (click)="addTemplate()">Add template</button></div>
              </section>
            }
            <section class="ps-card">
              <h2 class="ps-h2">Templates &amp; page blocks ({{ d.templates.length }})</h2>
              <div class="ps-list">
                @for (t of d.templates; track t.id) {
                  <div class="ps-item"><div class="ps-row"><strong>{{ t.name }}</strong><span class="ps-pill ps-pill--pass">{{ t.status }}</span></div><div class="ps-small">{{ t.blockType }}</div></div>
                }
              </div>
            </section>
          }

          @case ('DS-KNW-10') {
            @if (d.access.rgo) {
              <section class="ps-card">
                <h2 class="ps-h2">Add regional team member</h2>
                <div class="ps-form-grid">
                  <input class="ps-input" placeholder="Region (UK / ME / APAC)" [ngModel]="f1()" (ngModelChange)="f1.set($event)" />
                  <input class="ps-input" placeholder="Full name" [ngModel]="f2()" (ngModelChange)="f2.set($event)" />
                  <input class="ps-input" placeholder="Role title shown in Deal Rooms" [ngModel]="f3()" (ngModelChange)="f3.set($event)" />
                </div>
                <div class="ps-actions"><button type="button" wcButton variant="primary" [disabled]="busy()" (click)="addRegionalMember()">Add member</button></div>
              </section>
            }
            <section class="ps-card">
              <h2 class="ps-h2">Regional team directory ({{ d.regionalTeams.length }})</h2>
              <div class="ps-list">
                @for (m of d.regionalTeams; track m.id) {
                  <div class="ps-item"><div class="ps-row"><strong>{{ m.person }}</strong><span class="ps-pill">{{ m.region }}</span></div><div class="ps-small">{{ m.roleTitle }}</div></div>
                }
              </div>
            </section>
          }

          @case ('DS-KNW-11') {
            <section class="ps-card" data-testid="DS-KNW-11__readiness">
              <div class="ps-row">
                <h2 class="ps-h2">Readiness of {{ d.productLine }} ({{ d.readiness.publishedTag }})</h2>
                <span class="ps-pill" [class.ps-pill--pass]="d.readiness.checksPassed === d.readiness.checksTotal" [class.ps-pill--warn]="d.readiness.checksPassed !== d.readiness.checksTotal" data-testid="DS-KNW-11__count">{{ d.readiness.checksPassed }} of {{ d.readiness.checksTotal }} checks passed</span>
              </div>
              <p class="ps-body">Sales leads can generate rooms for a line once the minimum set is in place. Each gap shows where it is fixed.</p>
              <div class="ps-list" data-testid="DS-KNW-11__checks">
                @for (ck of d.readiness.checks ?? []; track ck.code) {
                  <div class="ps-item" [attr.data-testid]="'DS-KNW-11__check-' + ck.code">
                    <div class="ps-row"><strong>{{ ck.label }}</strong><span class="ps-pill" [class.ps-pill--pass]="ck.passed" [class.ps-pill--warn]="!ck.passed">{{ ck.passed ? 'In place' : 'Gap' }}</span></div>
                    <div class="ps-small">{{ ck.detail }}</div>
                    @if (!ck.passed) {
                      @if (fixLink(ck.fixScreen); as link) {
                        <div class="ps-actions"><a wcButton variant="ghost" size="small" [routerLink]="link" [queryParams]="{ productLine: d.productLine }" [attr.data-testid]="'DS-KNW-11__fix-' + ck.code">Fix on {{ fixName(ck.fixScreen) }}</a></div>
                      } @else {
                        <div class="ps-small">Fixed on {{ fixName(ck.fixScreen) }}, by the person who owns it.</div>
                      }
                    }
                  </div>
                }
              </div>
              <div class="ps-small">Status: {{ d.readiness.status === 'published' ? 'Published' : 'Ready to publish' }} @if (d.readiness.publishedBy) { · Last published by {{ d.readiness.publishedBy }} }</div>
              @if (d.access.pla) {
                <div class="ps-actions"><button type="button" wcButton variant="tertiary" [disabled]="busy()" (click)="runCheck(d.readiness.version)" data-testid="DS-KNW-11__run">Run readiness check</button></div>
              }
              @if (d.access.plp) {
                @if (d.readiness.checksPassed === d.readiness.checksTotal) {
                  <div class="ps-form-grid">
                    <input class="ps-input ps-field--full" placeholder="Publish release note" aria-label="Publish release note" [ngModel]="f1()" (ngModelChange)="f1.set($event)" />
                  </div>
                  <div class="ps-actions"><button type="button" wcButton variant="primary" [disabled]="busy()" (click)="publishVersion(d.readiness.version)" data-testid="DS-KNW-11__publish">Publish line version</button></div>
                } @else {
                  <p class="ps-notice" data-testid="DS-KNW-11__blocked">The line opens once every check passes.</p>
                }
              }
            </section>
          }

          @case ('DS-KNW-12') {
            <section class="ps-card">
              <h2 class="ps-h2">Library health findings ({{ d.health.length }})</h2>
              <div class="ps-list">
                @for (h of d.health; track h.id) {
                  <div class="ps-item">
                    <div class="ps-row"><strong>{{ h.kind }}</strong><span class="ps-pill" [class.ps-pill--pass]="h.status === 'resolved'" [class.ps-pill--warn]="h.status !== 'resolved'">{{ h.status }}</span></div>
                    <p class="ps-body">{{ h.item }}</p>
                    @if (d.access.ced && h.status !== 'resolved') {
                      <div class="ps-actions"><button type="button" wcButton variant="primary" [disabled]="busy()" (click)="resolveHealth(h.id, h.version)">Mark resolved</button></div>
                    }
                  </div>
                }
              </div>
            </section>
          }

          @case ('DS-KNW-13') {
            <section class="ps-card">
              <h2 class="ps-h2">Winning bid answers ready to promote ({{ d.bidPromotions.length }})</h2>
              <div class="ps-list">
                @for (pr of d.bidPromotions; track pr.id) {
                  <div class="ps-item">
                    <div class="ps-row"><strong>{{ pr.topic }} ({{ pr.sourceBid }})</strong><span class="ps-pill" [class.ps-pill--pass]="pr.status === 'promoted'" [class.ps-pill--warn]="pr.status !== 'promoted'">{{ pr.status }}</span></div>
                    <p class="ps-body">{{ pr.answerText }}</p>
                    <div class="ps-small">Suggested by {{ pr.suggestedBy }}</div>
                    @if (d.access.ced && pr.status !== 'promoted') {
                      <div class="ps-actions"><button type="button" wcButton variant="primary" [disabled]="busy()" (click)="promote(pr.id, pr.version)">Promote into library</button></div>
                    }
                  </div>
                }
              </div>
            </section>
          }

          @default {
            <section class="ps-card">
              <h2 class="ps-h2">Content performance ({{ d.performance.length }} tracked assets)</h2>
              <div class="ps-list">
                @for (pf of d.performance; track pf.id) {
                  <div class="ps-item">
                    <div class="ps-row"><strong>{{ pf.asset }}</strong><span class="ps-pill ps-pill--pass">{{ pf.winRatePct }}% win correlation</span></div>
                    <div class="ps-small">{{ pf.roomViews }} Deal Room views · Reused in {{ pf.rfpReuses }} RFP responses</div>
                  </div>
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
export class KnowledgeWorkspacePage {
  private readonly api = inject(KnowledgeApi);
  private readonly route = inject(ActivatedRoute);
  private readonly entitlement = inject(WcEntitlementService);
  protected readonly screenId = String(this.route.snapshot.data['screenId'] ?? 'DS-KNW-01');
  protected readonly meta = SCREEN_META[this.screenId] ?? SCREEN_META['DS-KNW-01'];

  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly error = signal('');
  protected readonly actionError = signal('');
  protected readonly notice = signal('');
  protected readonly busy = signal(false);
  // A readiness gap links here with ?productLine=, so the fix opens on the line that has the gap.
  protected readonly productLine = signal(this.route.snapshot.queryParamMap.get('productLine') || 'iGCB / Wealth');
  protected readonly data = signal<KnowledgeOverview | null>(null);
  protected readonly f1 = signal('');
  protected readonly f2 = signal('');
  protected readonly f3 = signal('');
  protected readonly n1 = signal(24);
  protected readonly n2 = signal(0);

  constructor() { void this.load(); }

  protected async load(): Promise<void> {
    this.state.set('loading'); this.error.set('');
    try {
      const res = await firstValueFrom(this.api.overview(this.screenId, this.productLine()));
      this.data.set(res);
      this.productLine.set(res.productLine);
      this.state.set('ready');
    } catch (e) {
      this.error.set(commercialProblemText(e, 'Could not load Knowledge Studio.'));
      this.state.set('error');
    }
  }

  protected switchLine(line: string): void {
    this.productLine.set(line);
    void this.load();
  }

  private async run(work: () => Promise<unknown>, okMsg: string): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true); this.notice.set(''); this.actionError.set('');
    try {
      await work();
      this.f1.set(''); this.f2.set(''); this.f3.set('');
      this.notice.set(okMsg);
      this.data.set(await firstValueFrom(this.api.overview(this.screenId, this.productLine())));
    } catch (e) {
      this.actionError.set(commercialProblemText(e, 'Action could not be completed.'));
    } finally { this.busy.set(false); }
  }

  protected addAnnexure = () => this.run(() => firstValueFrom(this.api.addAnnexure({ title: this.f1().trim(), category: this.f2().trim() || 'Certificate', validUntil: this.f3() || '2027-12-31' })), 'Annexure added.');
  protected addUpload = () => this.run(() => firstValueFrom(this.api.addUpload(this.productLine(), { fileName: this.f1().trim(), rowsAccepted: Number(this.n1()), rowsRejected: Number(this.n2()) })), 'Upload batch recorded.');
  protected approveDiff = (id: string, v: number) => this.run(() => firstValueFrom(this.api.approveDiff(this.productLine(), id, v)), 'Release diff approved.');
  protected addJourney = () => this.run(() => firstValueFrom(this.api.addJourney(this.productLine(), { name: this.f1().trim(), opportunityType: this.f2() || 'New Logo', outcome: this.f3().trim() })), 'Journey added.');
  protected addFeature = () => this.run(() => firstValueFrom(this.api.addFeature(this.productLine(), { name: this.f1().trim(), kind: this.f2() || 'optional', weeks: Number(this.n1()) || 4, releaseTag: 'R27.1' })), 'Feature added.');
  protected addAnswer = () => this.run(() => firstValueFrom(this.api.addAnswer(this.productLine(), { topic: this.f1().trim(), category: this.f2() || 'Functional', fit: 'S', canonicalText: this.f3().trim() })), 'Canonical answer saved.');
  protected addProof = () => this.run(() => firstValueFrom(this.api.addProof(this.productLine(), { client: this.f1().trim(), headline: this.f2().trim(), expiresAt: this.f3() || '2027-12-31' })), 'Proof asset added (queued for Legal consent).');
  protected approveConsent = (id: string, v: number) => this.run(() => firstValueFrom(this.api.approveProofConsent(this.productLine(), id, v)), 'Legal consent approved.');
  protected addCollateral = () => this.run(() => firstValueFrom(this.api.addCollateral(this.productLine(), { title: this.f1().trim(), format: this.f2() || 'PDF Deck', audience: this.f3() || 'Executive' })), 'Collateral asset added.');
  protected addTemplate = () => this.run(() => firstValueFrom(this.api.addTemplate(this.productLine(), { name: this.f1().trim(), blockType: this.f2() || 'Hero + Journeys' })), 'Template added.');
  protected addRegionalMember = () => this.run(() => firstValueFrom(this.api.addRegionalMember(this.productLine(), { region: this.f1() || 'UK', person: this.f2().trim(), roleTitle: this.f3().trim() })), 'Regional team member added.');
  protected runCheck = (v: number) => this.run(() => firstValueFrom(this.api.runReadinessCheck(this.productLine(), v)), 'Readiness check run.');
  /** A gap links to the screen that fixes it when this person works there; otherwise it only names it. */
  protected fixLink(screenId: string): string | null {
    const s = screenById(screenId);
    const personas = personasFromCapabilities(this.entitlement.granted());
    return s && taskOn(s, personas) ? screenRoute(s) : null;
  }
  protected fixName(screenId: string): string { return screenById(screenId)?.menu ?? screenId; }
  protected publishVersion = (v: number) => this.run(() => firstValueFrom(this.api.publishLineVersion(this.productLine(), v, this.f1().trim())), 'Product-line version published.');
  protected resolveHealth = (id: string, v: number) => this.run(() => firstValueFrom(this.api.resolveHealthIssue(this.productLine(), id, v)), 'Health issue marked resolved.');
  protected promote = (id: string, v: number) => this.run(() => firstValueFrom(this.api.promoteBidAnswer(this.productLine(), id, v)), 'Bid answer promoted into canonical library.');
}
