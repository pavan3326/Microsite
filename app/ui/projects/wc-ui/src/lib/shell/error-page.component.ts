import { TranslocoPipe } from '@jsverse/transloco';
import { ChangeDetectionStrategy, Component, ElementRef, afterNextRender, computed, input, output, viewChild } from '@angular/core';
import { LucideLock, LucideSearchX, LucideServerCrash, LucideWifiOff, LucideLogOut } from '@lucide/angular';
import { WcIcon } from '../core/icon.component';

export type WcErrorKind = 'not-found' | 'no-access' | 'unavailable' | 'session-expired' | 'offline';

/** Text keys (wc.json `wc.errorPage.*`); `code` is a protocol code, not text. */
interface ErrorCopy {
  band: string;
  code: string | null;
  heading: string;
  body: string;
}

/**
 * Full-page system states (03 B1.8, 04 NV-08/09). Forest band with the title, 2 px Aurum rule,
 * heading, explanation, actions (projected), reference. Inside the shell the header and rail remain
 * (04 FB table row 9).
 */
@Component({
  selector: 'wc-error-page',
  imports: [WcIcon, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wc-shell-errpage' },
  template: `
    <div class="wc-shell-errpage__card">
      <div class="wc-shell-errpage__band" aria-hidden="true">
        <span>{{ copy().band | transloco }}</span>
        @if (copy().code) {
          <span class="wc-shell-errpage__tag">{{ copy().code }}</span>
        }
      </div>
      <div class="wc-shell-errpage__content">
        <span class="wc-shell-errpage__icon" aria-hidden="true"><wc-icon [icon]="icon()" size="lg" /></span>
        <h1 #headingEl tabindex="-1">{{ heading() || (copy().heading | transloco) }}</h1>
        <p>{{ body() || (copy().body | transloco) }}</p>
        @if (requestedUrl()) {
          <p class="wc-shell-errpage__small">{{ 'wc.errorPage.requested' | transloco: { url: requestedUrl() } }}</p>
        }
        <div class="wc-shell-errpage__actions"><ng-content /></div>
        @if (reference()) {
          <p class="wc-shell-errpage__ref">{{ 'wc.state.reference' | transloco: { reference: reference() } }}</p>
        }
      </div>
    </div>
  `,
})
export class WcErrorPage {
  readonly kind = input.required<WcErrorKind>();
  readonly heading = input('');
  readonly body = input('');
  readonly reference = input('');
  readonly requestedUrl = input('');
  readonly retry = output<void>();

  private readonly headingEl = viewChild<ElementRef<HTMLElement>>('headingEl');

  protected readonly copy = computed<ErrorCopy>(() => COPY[this.kind()]);
  protected readonly icon = computed(() => ICONS[this.kind()]);

  constructor() {
    afterNextRender(() => this.headingEl()?.nativeElement.focus({ preventScroll: true }));
  }
}

const COPY: Record<WcErrorKind, ErrorCopy> = {
  // 30-Nov-2026 (eMACH Insights UX review fix 6): not found and no access get their own band, so the two read differently.
  'not-found': {
    band: 'wc.errorPage.notFound.band',
    code: null,
    heading: 'wc.errorPage.notAvailable.heading',
    body: 'wc.errorPage.notAvailable.body',
  },
  'no-access': {
    band: 'wc.errorPage.noAccess.band',
    code: null,
    heading: 'wc.errorPage.notAvailable.heading',
    body: 'wc.errorPage.notAvailable.body',
  },
  unavailable: {
    band: 'wc.errorPage.unavailable.band',
    code: 'HTTP 503', // i18n-ok: protocol status code
    heading: 'wc.errorPage.unavailable.heading',
    body: 'wc.errorPage.unavailable.body',
  },
  'session-expired': {
    band: 'wc.errorPage.sessionExpired.band',
    code: null,
    heading: 'wc.errorPage.sessionExpired.heading',
    body: 'wc.errorPage.sessionExpired.body',
  },
  offline: {
    band: 'wc.errorPage.offline.band',
    code: null,
    heading: 'wc.errorPage.offline.heading',
    body: 'wc.errorPage.offline.body',
  },
};

const ICONS = {
  'not-found': LucideSearchX,
  'no-access': LucideLock,
  unavailable: LucideServerCrash,
  'session-expired': LucideLogOut,
  offline: LucideWifiOff,
};
