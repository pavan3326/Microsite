import { WcLabelPipe } from '../core/text';
import { TranslocoPipe } from '@jsverse/transloco';
import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { LucideX } from '@lucide/angular';
import { WcIcon } from '../core/icon.component';
import { WC_TONE_ICON } from '../core/status';
import { WcFeedbackTone } from '../core/types';

const SESSION_PREFIX = 'wc-banner-dismissed:';

/**
 * B7.1 Inline banner: a persistent condition at a scope (page, section, form, record). Tinted
 * status-100 background, 4 px leading bar and a status icon; title and body in Slate 950 for
 * readability. Warning and error banners must carry an action (FB-07, projected). Only info and
 * success are dismissible; a non-blocking warning may be dismissed for the session (FB-08) and
 * returns next session; error and blocking banners never dismiss.
 */
@Component({
  selector: 'wc-banner',
  imports: [WcIcon, TranslocoPipe, WcLabelPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'wc-banner',
    '[class]': '"wc-banner--" + tone() + " wc-banner--" + scope()',
    '[attr.role]': 'role()',
    '[hidden]': 'isDismissed()',
  },
  template: `
    <wc-icon class="wc-banner__icon" [icon]="icon()" size="sm" />
    <div class="wc-banner__text">
      <p class="wc-banner__title">{{ title() | wcLabel }}</p>
      @if (body()) {
        <p class="wc-banner__body">{{ body() | wcLabel }}</p>
      }
      <ng-content />
      <div class="wc-banner__actions"><ng-content select="[wcBannerAction]" /></div>
    </div>
    @if (canDismiss()) {
      <button type="button" class="wc-banner__close" [attr.aria-label]="'wc.banner.dismiss' | transloco: { title: title() }" (click)="dismiss()">
        <wc-icon [icon]="closeIcon" size="xs" />
      </button>
    }
  `,
  styles: `
    :host {
      --_tint: var(--wc-color-status-info-tint);
      --_c: var(--color-status-info);
      display: flex;
      align-items: flex-start;
      gap: var(--wc-space-3);
      padding: 12px 16px 12px 12px;
      border-inline-start: 4px solid var(--_c);
      border-radius: var(--wc-radius-control);
      background: var(--_tint);
      color: var(--color-slate-950);
    }
    :host([hidden]) { display: none; }
    :host(.wc-banner--success) { --_tint: var(--wc-color-status-success-tint); --_c: var(--color-status-success); }
    :host(.wc-banner--warning) { --_tint: var(--wc-color-status-warning-tint); --_c: var(--color-status-warning); }
    :host(.wc-banner--error),
    :host(.wc-banner--blocking) { --_tint: var(--wc-color-status-error-tint); --_c: var(--color-status-error); }
    .wc-banner__icon { color: var(--_c); margin-top: 1px; }
    .wc-banner__text { display: flex; flex-direction: column; gap: 2px; flex: 1 1 auto; min-width: 0; }
    .wc-banner__title { font: var(--wc-type-body-m-bold); }
    .wc-banner__body { font: var(--wc-type-body-m); }
    .wc-banner__actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--wc-space-2) var(--wc-space-4); }
    .wc-banner__actions:empty { display: none; }
    .wc-banner__actions:not(:empty) { margin-top: 6px; }
    .wc-banner__close {
      display: inline-grid; place-items: center; flex: none; width: max(28px, var(--wc-target-min)); height: max(28px, var(--wc-target-min));
      margin: -4px -8px -4px 0; padding: 0; border: 0; border-radius: var(--wc-radius-inner); background: none; color: var(--color-icon-default); cursor: pointer;
    }
    .wc-banner__close:hover { background: color-mix(in srgb, var(--color-slate-950) 6%, transparent); }
  `,
})
export class WcBanner {
  readonly tone = input.required<WcFeedbackTone>();
  readonly scope = input<'page' | 'section' | 'form' | 'blocking'>('section');
  readonly title = input.required<string>();
  readonly body = input<string>('');
  readonly dismissible = input<boolean>(false);
  /** Persists a dismissal for the browser session (FB-08). */
  readonly dismissKey = input<string>('');
  /** True when the banner appears as the result of the user's own action (role="alert"). */
  readonly announce = input<boolean>(false);
  readonly dismissed = output<void>();

  protected readonly closeIcon = LucideX;
  private readonly localDismissed = signal(false);
  protected readonly icon = computed(() => WC_TONE_ICON[this.scope() === 'blocking' ? 'error' : this.tone()]);
  protected readonly role = computed(() => (this.announce() && this.tone() === 'error' ? 'alert' : 'status'));
  protected readonly canDismiss = computed(
    () => this.dismissible() && this.scope() !== 'blocking' && this.tone() !== 'error',
  );
  protected readonly isDismissed = computed(() => {
    if (this.localDismissed()) {
      return true;
    }
    const key = this.dismissKey();
    return !!key && this.canDismiss() && readSession(SESSION_PREFIX + key);
  });

  protected dismiss(): void {
    this.localDismissed.set(true);
    const key = this.dismissKey();
    if (key) {
      try {
        sessionStorage.setItem(SESSION_PREFIX + key, '1');
      } catch {
        /* storage unavailable: dismissal lasts for this view only */
      }
    }
    this.dismissed.emit();
  }
}

function readSession(key: string): boolean {
  try {
    return sessionStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}
