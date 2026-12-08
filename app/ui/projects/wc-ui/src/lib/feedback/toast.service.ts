import { WcLabelPipe } from '../core/text';
import { TranslocoPipe } from '@jsverse/transloco';
import {
  ApplicationRef,
  ChangeDetectionStrategy,
  Component,
  ComponentRef,
  DestroyRef,
  ElementRef,
  EnvironmentInjector,
  Injectable,
  createComponent,
  inject,
  signal,
} from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { LucideX } from '@lucide/angular';
import { Observable, Subscription } from 'rxjs';
import { WcIcon } from '../core/icon.component';
import { WC_TONE_ICON } from '../core/status';
import { WcToastItem, WcToastOptions, WcToastQueue } from './toast-queue';

/**
 * B7.2 Toast service. Confirms that a reversible action finished (FB-01..FB-05):
 * `toast.show({ message: 'Note added to Birch account', undo: () => … })`.
 * Nothing actionable or critical lives only in a toast (FB-02) - mirror it in the notification
 * centre through `logged`. Alt+T moves focus to the visible toast.
 */
/** The shape of a message from an external notification bus. */
export interface WcToastSource {
  text: string;
  tone?: string;
  action?: { label: string; run: () => void };
}

@Injectable({ providedIn: 'root' })
export class WcToastService {
  private readonly appRef = inject(ApplicationRef);
  private readonly injector = inject(EnvironmentInjector);
  private readonly doc = inject(DOCUMENT);
  private host: ComponentRef<WcToastHost> | null = null;

  /** Bumped on every queue change; the host re-reads the queue. */
  readonly version = signal(0);
  readonly queue = new WcToastQueue(() => this.version.update((v) => v + 1));
  /** Every toast, for the notification centre (FB-05). */
  readonly logged = signal<WcToastItem[]>([]);

  show(options: WcToastOptions): WcToastItem {
    this.ensureHost();
    const item = this.queue.push(options);
    this.logged.update((l) => [item, ...l].slice(0, 50));
    return item;
  }

  dismiss(id?: number): void {
    this.queue.dismiss(id);
  }

  /**
   * Render messages published elsewhere, e.g. `@wc/core` `WcNotificationBus.messages$` (CR-B03).
   * Structural on purpose: @wc/ui never imports @wc/core. Wire once at app start:
   * `inject(WcToastService).connect(inject(WcNotificationBus).messages$)`.
   */
  connect(source: Observable<WcToastSource>): Subscription {
    return source.subscribe((m) =>
      this.show({ message: m.text, tone: m.tone === 'info' || m.tone === 'warning' ? 'info' : 'success', action: m.action }),
    );
  }

  private ensureHost(): void {
    if (this.host) {
      return;
    }
    this.host = createComponent(WcToastHost, { environmentInjector: this.injector });
    this.appRef.attachView(this.host.hostView);
    this.doc.body.appendChild(this.host.location.nativeElement);
  }
}

/** The fixed region that renders the visible toast (bottom-left of the content area, 04 FB table). */
@Component({
  selector: 'wc-toast-host',
  imports: [WcIcon, TranslocoPipe, WcLabelPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'wc-toast-host',
    '(document:keydown.alt.t)': 'focusToast($event)',
  },
  template: `
    <div class="wc-visually-hidden" aria-live="polite">{{ current()?.tone !== 'error' ? current()?.message : '' }}</div>
    <div class="wc-visually-hidden" aria-live="assertive">{{ current()?.tone === 'error' ? current()?.message : '' }}</div>
    @if (current(); as t) {
      <div #toast
        class="wc-toast"
        [class]="'wc-toast--' + (t.tone ?? 'success')"
        tabindex="-1"
        (mouseenter)="svc.queue.pause()"
        (mouseleave)="svc.queue.resume()"
        (focusin)="svc.queue.pause()"
        (focusout)="svc.queue.resume()"
      >
        <wc-icon class="wc-toast__icon" [icon]="icon(t)" size="sm" />
        <p class="wc-toast__message">{{ t.message }}</p>
        @if (t.undo) {
          <button type="button" class="wc-toast__action" (click)="run(t, t.undo)">{{ 'wc.toast.undo' | transloco }}</button>
        } @else if (t.action) {
          <button type="button" class="wc-toast__action" (click)="run(t, t.action.run)">{{ t.action.label | wcLabel }}</button>
        }
        <button type="button" class="wc-toast__close" [attr.aria-label]="'common.close' | transloco" (click)="svc.dismiss()">
          <wc-icon [icon]="closeIcon" size="xs" />
        </button>
      </div>
    }
  `,
  styles: `
    :host {
      position: fixed;
      z-index: 1000;
      inset-inline-start: var(--wc-toast-offset-start, 24px);
      bottom: calc(var(--wc-toast-offset-bottom, 24px) + env(safe-area-inset-bottom, 0px));
      width: min(480px, calc(100vw - 32px));
      pointer-events: none;
    }
    .wc-toast {
      --_c: var(--color-status-success);
      display: flex; align-items: flex-start; gap: var(--wc-space-3);
      min-width: min(360px, 100%); padding: 12px 8px 12px 12px;
      border: 1px solid var(--color-divider); border-inline-start: 4px solid var(--_c); border-radius: var(--wc-radius-control);
      background: var(--color-container); box-shadow: var(--wc-elevation-2); pointer-events: auto;
      animation: wc-toast-in var(--wc-motion-enter-s) var(--wc-ease-enter);
    }
    .wc-toast--info { --_c: var(--color-status-info); }
    .wc-toast--error { --_c: var(--color-status-error); }
    .wc-toast__icon { color: var(--_c); margin-top: 1px; }
    .wc-toast__message { flex: 1 1 auto; min-width: 0; color: var(--color-body-m); }
    .wc-toast__action {
      flex: none; padding: 0 8px; min-height: 24px; border: 0; background: none; color: var(--color-text-link);
      font: var(--wc-type-body-m-bold); cursor: pointer; border-radius: var(--wc-radius-inner);
    }
    .wc-toast__action:hover { background: var(--color-aurum-50); }
    .wc-toast__close {
      display: inline-grid; place-items: center; flex: none; width: max(28px, var(--wc-target-min)); height: max(28px, var(--wc-target-min));
      margin: -4px 0; padding: 0; border: 0; border-radius: var(--wc-radius-inner); background: none; color: var(--color-icon-default); cursor: pointer;
    }
    .wc-toast__close:hover { background: var(--color-slate-25); }
    @keyframes wc-toast-in { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
    @media (max-width: 599.98px) {
      :host { inset-inline-start: 16px; inset-inline-end: 16px; width: auto; bottom: calc(var(--wc-toast-offset-bottom-xs, 80px) + env(safe-area-inset-bottom, 0px)); }
    }
  `,
})
export class WcToastHost {
  protected readonly svc = inject(WcToastService);
  protected readonly closeIcon = LucideX;
  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly current = () => {
    this.svc.version();
    return this.svc.queue.current;
  };

  constructor() {
    inject(DestroyRef).onDestroy(() => this.svc.queue.destroy());
  }

  protected icon(t: WcToastItem) {
    return WC_TONE_ICON[t.tone ?? 'success'];
  }

  protected run(t: WcToastItem, fn: () => void): void {
    fn();
    this.svc.dismiss(t.id);
  }

  protected focusToast(e: Event): void {
    const toast = this.el.nativeElement.querySelector<HTMLElement>('.wc-toast');
    if (toast) {
      e.preventDefault();
      (toast.querySelector<HTMLElement>('button') ?? toast).focus();
    }
  }
}
