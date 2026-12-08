import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { WcErrorPage } from '@wc/ui/lib/shell';

/**
 * GLB-12 · Not found or no access. One wording for both, so the page never reveals whether a record
 * exists (04 NV-08). Rendered inside the shell: header and rail remain.
 */
@Component({
  selector: 'dr-not-available',
  imports: [WcErrorPage, RouterLink, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <wc-error-page kind="no-access" [requestedUrl]="requested()" [reference]="reference" data-testid="DR-GLB-12__page">
      <a routerLink="/" class="wc-shell-btn wc-shell-btn--primary" data-testid="DR-GLB-12__home">{{ 'nav.shell.errors.goHome' | transloco }}</a>
    </wc-error-page>
  `,
})
export class NotAvailablePage {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  protected readonly reference = 'REF-' + Math.random().toString(36).slice(2, 8).toUpperCase();
  protected readonly requested = computed(() => {
    const from = this.route.snapshot.queryParamMap.get('from');
    const url = from ?? this.router.url;
    return url === '/no-access' ? '' : url;
  });
}

/** Signed out (04 NV-09): outside the shell; Sign in returns to the start page. */
@Component({
  selector: 'dr-signed-out',
  imports: [WcErrorPage, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="app-signed-out">
      <wc-error-page kind="session-expired" [heading]="'nav.shell.errors.signedOut.heading' | transloco" [body]="'nav.shell.errors.signedOut.body' | transloco">
        <a href="/" class="wc-shell-btn wc-shell-btn--primary" data-testid="DR-GLB-12__sign-in">{{ 'nav.shell.errors.signedOut.signIn' | transloco }}</a>
      </wc-error-page>
    </div>
  `,
  styles: `
    .app-signed-out {
      padding: var(--wc-space-6) var(--wc-space-4);
    }
  `,
})
export class SignedOutPage {}
