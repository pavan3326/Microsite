import { TranslocoPipe } from '@jsverse/transloco';
import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { LucideBellOff, LucideCheckCheck } from '@lucide/angular';
import { WcIcon } from '../core/icon.component';
import { WcNotificationAction, WcNotificationView } from './shell.models';

/**
 * Notification centre body (03 B8.7, PP-GLB-04), hosted in `wc-right-panel`. Newest first, grouped
 * Today / Earlier; unread in bold with a 4 px Aurum bar; each entry opens its action target (which
 * marks it read). Mark read/unread per entry; Mark all as read; All · Unread filter.
 * No Acknowledge, Dismiss or Snooze — those stay on the queue row.
 */
@Component({
  selector: 'wc-notification-centre',
  imports: [WcIcon, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wc-shell-nc' },
  template: `
    <div class="wc-shell-nc__bar">
      <div class="wc-shell-seg" role="radiogroup" [attr.aria-label]="'wc.notifications.show' | transloco">
        <button type="button" role="radio" [attr.aria-checked]="!unreadOnly()" (click)="unreadOnlyChange.emit(false)" data-testid="PP-GLB-04__filter-all">{{ 'wc.notifications.all' | transloco }}</button>
        <button type="button" role="radio" [attr.aria-checked]="unreadOnly()" (click)="unreadOnlyChange.emit(true)" data-testid="PP-GLB-04__filter-unread">
          {{ unreadCount() ? ('wc.notifications.unreadCount' | transloco: { count: unreadCount() }) : ('wc.notifications.unread' | transloco) }}
        </button>
      </div>
      <button type="button" class="wc-shell-textbtn" [disabled]="!unreadCount()" (click)="markAllRead.emit()" data-testid="PP-GLB-04__mark-all-read">
        <wc-icon [icon]="icons.checkAll" size="xs" />{{ 'wc.notifications.markAllRead' | transloco }}
      </button>
    </div>

    @if (recentActions().length) {
      <!-- 04 FB-05: a toast's action stays reachable from its notification entry (Decision TA-14: snooze Undo). -->
      <h3 class="wc-shell-nc__group">{{ 'wc.notifications.recentActions' | transloco }}</h3>
      <ul class="wc-shell-nc__list" data-testid="PP-GLB-04__recent">
        @for (a of recentActions(); track a.id) {
          <li class="wc-shell-nc__item">
            <span class="wc-shell-nc__main">
              <span class="wc-shell-nc__title">{{ a.text }}</span>
            </span>
            <button type="button" class="wc-shell-textbtn wc-shell-nc__toggle" (click)="runAction.emit(a.id)" [attr.data-testid]="'PP-GLB-04__action-' + a.id">{{ a.actionLabel }}</button>
          </li>
        }
      </ul>
    }
    @if (error()) {
      <div class="wc-shell-nc__state" role="status">
        <p>{{ 'wc.notifications.error' | transloco }}</p>
        <button type="button" class="wc-shell-textbtn" (click)="retry.emit()" data-testid="PP-GLB-04__retry">{{ 'common.tryAgain' | transloco }}</button>
      </div>
    } @else if (loading() && !items().length) {
      <ul class="wc-shell-nc__list" aria-hidden="true">
        @for (i of [1, 2, 3, 4]; track i) {
          <li class="wc-shell-nc__skeleton"></li>
        }
      </ul>
    } @else if (!visible().length) {
      <div class="wc-shell-nc__state" data-testid="PP-GLB-04__empty">
        <wc-icon [icon]="icons.bellOff" size="lg" />
        <p>{{ 'wc.notifications.empty' | transloco }}</p>
      </div>
    } @else {
      @for (group of grouped(); track group.label) {
        <h3 class="wc-shell-nc__group">{{ group.label | transloco }}</h3>
        <ul class="wc-shell-nc__list">
          @for (n of group.items; track n.id) {
            <li class="wc-shell-nc__item" [class.wc-shell-nc__item--unread]="!n.read">
              <span class="wc-shell-sev" [attr.data-sev]="n.severity.toLowerCase()" [attr.title]="'wc.severity.' + n.severity.toLowerCase() | transloco"></span>
              <a class="wc-shell-nc__main" [attr.href]="n.route" (click)="$event.preventDefault(); open.emit(n)" [attr.data-testid]="'PP-GLB-04__item-' + n.id">
                <span class="wc-visually-hidden">{{ (n.read ? 'wc.notifications.severityAria' : 'wc.notifications.severityAriaUnread') | transloco: { severity: ('wc.severity.' + n.severity.toLowerCase() | transloco) } }} </span>
                <span class="wc-shell-nc__title">{{ n.title }}</span>
                <span class="wc-shell-nc__subject">{{ n.subjectLabel }}@if (n.grounding) { · {{ n.grounding }}}</span>
                <span class="wc-shell-nc__meta">
                  <time [attr.datetime]="n.raisedAt" [attr.title]="n.absoluteTime">{{ n.relativeTime }}</time>
                  @if (n.stage) {
                    · {{ 'wc.alertStage.' + n.stage.toLowerCase() | transloco }}
                  }
                  @if (n.resolution) {
                    · {{ n.resolution }}
                  }
                </span>
              </a>
              <button
                type="button"
                class="wc-shell-textbtn wc-shell-nc__toggle"
                (click)="n.read ? markUnread.emit(n) : markRead.emit(n)"
                [attr.aria-label]="(n.read ? 'wc.notifications.markUnreadAria' : 'wc.notifications.markReadAria') | transloco: { title: n.title, subject: n.subjectLabel }"
                [attr.data-testid]="'PP-GLB-04__toggle-' + n.id"
              >
                {{ (n.read ? 'wc.notifications.markUnread' : 'wc.notifications.markRead') | transloco }}
              </button>
            </li>
          }
        </ul>
      }
    }
    <div class="wc-shell-nc__foot">
      <button type="button" class="wc-shell-textbtn" (click)="openQueues.emit()" data-testid="PP-GLB-04__open-queues">{{ footerLabel() || ('wc.notifications.openQueues' | transloco) }}</button>
    </div>
  `,
})
export class WcNotificationCentre {
  readonly items = input.required<readonly WcNotificationView[]>();
  readonly unreadCount = input(0);
  readonly unreadOnly = input(false);
  readonly loading = input(false);
  readonly error = input(false);
  /** Recent reversible actions with their action still allowed (04 FB-05), newest first. */
  readonly recentActions = input<readonly WcNotificationAction[]>([]);
  /** The footer link's wording (PMS: "Go to Today"); defaults to the library's "Open action queues". */
  readonly footerLabel = input('');

  readonly open = output<WcNotificationView>();
  readonly runAction = output<string>();
  readonly markRead = output<WcNotificationView>();
  readonly markUnread = output<WcNotificationView>();
  readonly markAllRead = output<void>();
  readonly unreadOnlyChange = output<boolean>();
  readonly openQueues = output<void>();
  readonly retry = output<void>();

  protected readonly icons = { checkAll: LucideCheckCheck, bellOff: LucideBellOff };

  protected readonly visible = computed(() => (this.unreadOnly() ? this.items().filter((n) => !n.read) : this.items()));
  protected readonly grouped = computed(() => {
    const list = this.visible();
    return [
      { label: 'wc.notifications.today', items: list.filter((n) => n.isToday) },
      { label: 'wc.notifications.earlier', items: list.filter((n) => !n.isToday) },
    ].filter((g) => g.items.length);
  });
}
