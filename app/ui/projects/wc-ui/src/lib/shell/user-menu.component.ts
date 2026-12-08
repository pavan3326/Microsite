import { WcLabelPipe } from '../core/text';
import { TranslocoPipe } from '@jsverse/transloco';
import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { CdkMenu, CdkMenuGroup, CdkMenuItem, CdkMenuItemCheckbox, CdkMenuItemRadio, CdkMenuTrigger } from '@angular/cdk/menu';
import { LucideCalendar, LucideHash,
  LucideAward,
  LucideCircleQuestionMark,
  LucideChevronDown,
  LucideDatabase,
  LucideKeyboard,
  LucideLogOut,
  LucideRotateCcw,
  LucideSparkles,
  LucideUsers,
} from '@lucide/angular';
import { WcIcon } from '../core/icon.component';
import { WcQuickCreateItem, WcQuickCreateKind, WcShellUser } from './shell.models';

/**
 * User menu (03 B1.5, PP-GLB-07): identity, role and business date; switch role; density; keyboard
 * shortcuts; My practice; sign out. Decision GAP-69 (5 Oct 2026): light only, no theme row (no dead
 * control); OS forced-colours mode is the high-contrast route. On phones it also
 * carries Quick create and the assistant, which leave the compact header (01 D11).
 *
 * TODO(wc-ui): swap the CDK menu markup to `wc-menu` when it ships.
 */
@Component({
  selector: 'wc-user-menu',
  imports: [CdkMenuTrigger, CdkMenu, CdkMenuItem, CdkMenuItemRadio, CdkMenuItemCheckbox, CdkMenuGroup, WcIcon, TranslocoPipe, WcLabelPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <!-- 01-Dec-2026 (release gate, WCAG 2.5.3 label in name): the accessible name starts with the visible text (name, role · date). -->
    <button
      type="button"
      class="wc-shell-user"
      [class.wc-shell-user--compact]="compact()"
      [cdkMenuTriggerFor]="menu"
      [cdkMenuPosition]="[{ originX: 'end', originY: 'bottom', overlayX: 'end', overlayY: 'top', offsetY: 8 }]"
      aria-haspopup="menu"
      [attr.aria-label]="compact() ? ('wc.userMenu.triggerCompact' | transloco: { name: user().name, role: user().role }) : ('wc.userMenu.trigger' | transloco: { name: user().name, role: user().role, date: user().businessDate })"
      data-testid="PP-GLB-07__trigger"
    >
      @if (!compact()) {
        <span class="wc-shell-user__who">
          <b>{{ user().name }}</b>
          <small>{{ user().role }} · {{ user().businessDate }}</small>
        </span>
      }
      <span class="wc-shell-avatar" aria-hidden="true">{{ user().initials }}</span>
      @if (!compact()) {
        <wc-icon [icon]="icons.chevron" size="xs" />
      }
    </button>

    <ng-template #menu>
      <div cdkMenu class="wc-shell-menu wc-shell-menu--user" data-testid="PP-GLB-07__menu">
        <div class="wc-shell-menu__head">
          <b>{{ user().name }}</b>
          <small>{{ 'wc.userMenu.roleDate' | transloco: { role: user().role, date: user().businessDate } }}</small>
        </div>

        @if (quickCreate().length) {
          <div class="wc-shell-menu__sep" role="separator"></div>
          <div class="wc-shell-menu__label" id="wc-um-create">{{ 'wc.quickCreate.create' | transloco }}</div>
          <div cdkMenuGroup aria-labelledby="wc-um-create">
            @for (item of quickCreate(); track item.kind) {
              <button cdkMenuItem class="wc-shell-menu__item" (cdkMenuItemTriggered)="create.emit(item.kind)" [attr.data-testid]="'PP-GLB-07__create-' + item.kind">
                <wc-icon [icon]="item.icon" size="sm" />{{ item.label | wcLabel }}
              </button>
            }
          </div>
        }
        @if (showAssistant()) {
          <button cdkMenuItem class="wc-shell-menu__item" (cdkMenuItemTriggered)="assistant.emit()" data-testid="PP-GLB-07__assistant">
            <wc-icon [icon]="icons.sparkles" size="sm" />{{ 'wc.userMenu.askAssistant' | transloco }}
          </button>
        }

        @if (roles().length > 1) {
          <div class="wc-shell-menu__sep" role="separator"></div>
          <!-- Wave 8 (eMACH PMS, 26 Oct 2026): the role in force first ("Acting as: Head of Equity"), then the others. -->
          <div class="wc-shell-menu__label" id="wc-um-role" data-testid="PP-GLB-07__acting-as">{{ 'wc.userMenu.actingAs' | transloco: { role: activeRole() } }}</div>
          <div cdkMenuGroup aria-labelledby="wc-um-role">
            @for (role of roles(); track role) {
              <button
                cdkMenuItemRadio
                class="wc-shell-menu__item wc-shell-menu__item--radio"
                [cdkMenuItemChecked]="role === activeRole()"
                (cdkMenuItemTriggered)="role !== activeRole() && roleChange.emit(role)"
                [attr.data-testid]="'PP-GLB-07__role-' + role.toLowerCase()"
              >
                <span class="wc-shell-menu__radio" aria-hidden="true"></span>{{ role }}
              </button>
            }
          </div>
        }

        @if (languages().length > 1) {
          <div class="wc-shell-menu__sep" role="separator"></div>
          <div class="wc-shell-menu__label" id="wc-um-lang">{{ 'wc.userMenu.language' | transloco }}</div>
          <div cdkMenuGroup aria-labelledby="wc-um-lang">
            @for (l of languages(); track l) {
              <button
                cdkMenuItemRadio
                class="wc-shell-menu__item wc-shell-menu__item--radio"
                [cdkMenuItemChecked]="l === lang()"
                (cdkMenuItemTriggered)="langChange.emit(l)"
                [attr.lang]="l === 'ar' ? 'ar' : 'en'"
                [attr.data-testid]="'PP-GLB-07__lang-' + l"
              >
                <span class="wc-shell-menu__radio" aria-hidden="true"></span>{{ 'wc.userMenu.langOption.' + (l === 'ar' ? 'ar' : 'en') | transloco }}
              </button>
            }
          </div>
          <button cdkMenuItemCheckbox class="wc-shell-menu__item" [cdkMenuItemChecked]="hijri()" (cdkMenuItemTriggered)="hijriChange.emit(!hijri())" data-testid="PP-GLB-07__hijri">
            <wc-icon [icon]="icons.calendar" size="sm" />
            <span class="wc-shell-menu__grow">{{ 'wc.userMenu.hijri' | transloco }}</span>
            <span class="wc-shell-menu__state">{{ (hijri() ? 'wc.userMenu.on' : 'wc.userMenu.off') | transloco }}</span>
          </button>
          <button cdkMenuItemCheckbox class="wc-shell-menu__item" [cdkMenuItemChecked]="numerals() === 'arab'" (cdkMenuItemTriggered)="numeralsChange.emit(numerals() === 'arab' ? 'latn' : 'arab')" data-testid="PP-GLB-07__numerals">
            <wc-icon [icon]="icons.hash" size="sm" />
            <span class="wc-shell-menu__grow">{{ 'wc.userMenu.arabicDigits' | transloco }}</span>
            <span class="wc-shell-menu__state">{{ (numerals() === 'arab' ? 'wc.userMenu.on' : 'wc.userMenu.off') | transloco }}</span>
          </button>
        }

        <!-- 30-Nov-2026 UX fix 19: colour theme (System / Light / Dark), offered when the application passes themes. -->
        @if (themes().length > 1) {
          <div class="wc-shell-menu__sep" role="separator"></div>
          <div class="wc-shell-menu__label" id="wc-um-theme">{{ 'wc.userMenu.theme' | transloco }}</div>
          <div cdkMenuGroup aria-labelledby="wc-um-theme">
            @for (t of themes(); track t) {
              <button
                cdkMenuItemRadio
                class="wc-shell-menu__item wc-shell-menu__item--radio"
                [cdkMenuItemChecked]="t === theme()"
                (cdkMenuItemTriggered)="themeChange.emit(t)"
                [attr.data-testid]="'PP-GLB-07__theme-' + t"
              >
                <span class="wc-shell-menu__radio" aria-hidden="true"></span>{{ 'wc.userMenu.themeOption.' + t | transloco }}
              </button>
            }
          </div>
        }

        <div class="wc-shell-menu__sep" role="separator"></div>
        <div class="wc-shell-menu__label" id="wc-um-density">{{ 'wc.userMenu.density' | transloco }}</div>
        <div cdkMenuGroup aria-labelledby="wc-um-density">
          @for (d of densities; track d) {
            <button
              cdkMenuItemRadio
              class="wc-shell-menu__item wc-shell-menu__item--radio"
              [cdkMenuItemChecked]="d === density()"
              (cdkMenuItemTriggered)="densityChange.emit(d)"
              [attr.data-testid]="'PP-GLB-07__density-' + d.toLowerCase()"
            >
              <span class="wc-shell-menu__radio" aria-hidden="true"></span>{{ 'wc.userMenu.densityOption.' + d.toLowerCase() | transloco }}
            </button>
          }
        </div>

        <div class="wc-shell-menu__sep" role="separator"></div>
        <button
          cdkMenuItemCheckbox
          class="wc-shell-menu__item"
          [cdkMenuItemChecked]="singleKeyShortcuts()"
          (cdkMenuItemTriggered)="singleKeyShortcutsChange.emit(!singleKeyShortcuts())"
          data-testid="PP-GLB-07__single-key"
        >
          <wc-icon [icon]="icons.keyboard" size="sm" />
          <span class="wc-shell-menu__grow">{{ 'wc.userMenu.singleKey' | transloco }}</span>
          <span class="wc-shell-menu__state">{{ (singleKeyShortcuts() ? 'wc.userMenu.on' : 'wc.userMenu.off') | transloco }}</span>
        </button>
        <button cdkMenuItem class="wc-shell-menu__item" (cdkMenuItemTriggered)="shortcuts.emit()" data-testid="PP-GLB-07__shortcuts">
          <wc-icon [icon]="icons.keyboard" size="sm" /><span class="wc-shell-menu__grow">{{ 'wc.helpPanel.shortcuts' | transloco }}</span><kbd>?</kbd>
        </button>
        @if (showHelp()) {
          <button cdkMenuItem class="wc-shell-menu__item" (cdkMenuItemTriggered)="help.emit()" data-testid="PP-GLB-07__help">
            <wc-icon [icon]="icons.help" size="sm" />{{ 'wc.header.help' | transloco }}
          </button>
        }
        @if (showMyPractice()) {
          <button cdkMenuItem class="wc-shell-menu__item" (cdkMenuItemTriggered)="myPractice.emit()" data-testid="PP-GLB-07__my-practice">
            <wc-icon [icon]="icons.award" size="sm" />{{ 'wc.userMenu.myPractice' | transloco }}
          </button>
        }

        @if (showDevTools()) {
          <div class="wc-shell-menu__sep" role="separator"></div>
          <button cdkMenuItem class="wc-shell-menu__item" (cdkMenuItemTriggered)="resetDemo.emit()" data-testid="PP-GLB-07__reset-demo">
            <wc-icon [icon]="icons.reset" size="sm" />
            <span class="wc-shell-menu__grow">{{ 'wc.userMenu.resetDemo' | transloco }}<small>{{ 'wc.userMenu.devOnly' | transloco }}</small></span>
          </button>
        }

        <!-- 4-Dec-2026 (eMACH Insights sweep): the account actions stay in view at the foot of the menu. At 1440x900 the
             menu scrolled (860 px of content in 818) and "Sign out" sat below the fold. -->
        <div class="wc-shell-menu__foot">
        <div class="wc-shell-menu__sep" role="separator"></div>
        @if (showSwitchSource()) {
          <button cdkMenuItem class="wc-shell-menu__item" (cdkMenuItemTriggered)="switchSource.emit()" data-testid="PP-GLB-07__switch-source">
            <wc-icon [icon]="icons.source" size="sm" />{{ 'wc.userMenu.switchSource' | transloco }}
          </button>
        }
        @if (showSwitchUser()) {
          <button cdkMenuItem class="wc-shell-menu__item" (cdkMenuItemTriggered)="switchUser.emit()" data-testid="PP-GLB-07__switch-user">
            <wc-icon [icon]="icons.users" size="sm" />{{ 'wc.userMenu.switchUser' | transloco }}
          </button>
        }
        <button cdkMenuItem class="wc-shell-menu__item" (cdkMenuItemTriggered)="signOut.emit()" data-testid="PP-GLB-07__sign-out">
          <wc-icon [icon]="icons.logout" size="sm" />{{ 'wc.userMenu.signOut' | transloco }}
        </button>
        </div>
      </div>
    </ng-template>
  `,
})
export class WcUserMenu {
  readonly user = input.required<WcShellUser>();
  readonly roles = input<readonly string[]>([]);
  readonly activeRole = input<string>('');
  readonly density = input<'Comfortable' | 'Compact'>('Comfortable');
  readonly singleKeyShortcuts = input(true);
  readonly showDevTools = input(false);
  /** Avatar only (below 1024 px). */
  readonly compact = input(false);
  /** Phone: Quick create items and the assistant move into this menu. */
  readonly quickCreate = input<readonly WcQuickCreateItem[]>([]);
  readonly showAssistant = input(false);
  /** Below 1024 px Help leaves the header and lives here. */
  readonly showHelp = input(false);
  /** The WealthConnect "My practice" item. Applications without that area turn it off (eMACH PMS, 6 Oct 2026). */
  readonly showMyPractice = input(true);
  /** "Switch user" (eMACH PMS wave 8): back to the demo sign-in page's people. Off unless the application has one. */
  readonly showSwitchUser = input(false);
  /** "Switch data source": back to sign-in with the current source kept (applications with several data sources). */
  readonly showSwitchSource = input(false);

  /** UI languages to offer (eMACH Insights, 26 Nov 2026: `['en-GB', 'ar']`); one or none hides the group. */
  readonly languages = input<readonly string[]>([]);
  readonly lang = input('en-GB');
  /** Show the Hijri date beside Gregorian dates. */
  readonly hijri = input(false);
  /** Digits: `latn` (0-9, the default) or `arab` (٠-٩). */
  readonly numerals = input<'latn' | 'arab'>('latn');
  readonly langChange = output<string>();
  readonly hijriChange = output<boolean>();
  readonly numeralsChange = output<'latn' | 'arab'>();
  /** 30-Nov-2026 UX fix 19: colour themes to offer (e.g. `['system', 'light', 'dark']`); one or none hides the group. */
  readonly themes = input<readonly string[]>([]);
  readonly theme = input('light');
  readonly themeChange = output<string>();

  readonly roleChange = output<string>();
  readonly switchSource = output<void>();
  readonly switchUser = output<void>();
  readonly densityChange = output<'Comfortable' | 'Compact'>();
  readonly singleKeyShortcutsChange = output<boolean>();
  readonly shortcuts = output<void>();
  readonly myPractice = output<void>();
  readonly resetDemo = output<void>();
  readonly signOut = output<void>();
  readonly create = output<WcQuickCreateKind>();
  readonly assistant = output<void>();
  readonly help = output<void>();

  protected readonly densities = ['Comfortable', 'Compact'] as const;
  protected readonly icons = {
    chevron: LucideChevronDown,
    keyboard: LucideKeyboard,
    award: LucideAward,
    reset: LucideRotateCcw,
    logout: LucideLogOut,
    sparkles: LucideSparkles,
    help: LucideCircleQuestionMark,
    users: LucideUsers,
    source: LucideDatabase,
    calendar: LucideCalendar,
    hash: LucideHash,
  };
}
