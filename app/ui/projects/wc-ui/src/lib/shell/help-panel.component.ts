import { TranslocoPipe } from '@jsverse/transloco';
import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { LucideBookOpen, LucideKeyboard } from '@lucide/angular';
import { WcIcon } from '../core/icon.component';
import { WcLabelPipe, isWcTextKey } from '../core/text';
import { WcShortcutRow } from './shell.models';

/**
 * Shortcut sheet (03 B8.10): a real table per group, generated from the live shortcut registry so
 * it is never out of date.
 */
@Component({
  selector: 'wc-shortcut-sheet',
  imports: [TranslocoPipe, WcLabelPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wc-shell-keys' },
  template: `
    @for (group of groups(); track group.name) {
      <table class="wc-shell-keys__table">
        <caption>{{ group.label | wcLabel }}</caption>
        <thead>
          <tr><th scope="col">{{ 'wc.shortcuts.keys' | transloco }}</th><th scope="col">{{ 'wc.shortcuts.action' | transloco }}</th></tr>
        </thead>
        <tbody>
          @for (row of group.rows; track row.description) {
            <tr>
              <th scope="row">
                @for (k of row.display; track $index) {
                  @if (k === 'then') {
                    <span class="wc-shell-keys__then">{{ 'wc.shortcuts.then' | transloco }}</span>
                  } @else {
                    <kbd>{{ k }}</kbd>
                  }
                }
              </th>
              <td>{{ row.description | wcLabel }}</td>
            </tr>
          }
        </tbody>
      </table>
    }
  `,
})
export class WcShortcutSheet {
  readonly shortcuts = input.required<readonly WcShortcutRow[]>();

  protected readonly groups = computed(() => {
    const map = new Map<string, WcShortcutRow[]>();
    for (const row of this.shortcuts()) map.set(row.group, [...(map.get(row.group) ?? []), row]);
    return [...map].map(([name, rows]) => ({ name, label: shortcutGroupKey(name), rows }));
  });
}

/**
 * Help panel body (03 B8.10, PP-GLB-06), hosted in `wc-right-panel`: help for this page, the keyboard
 * shortcut sheet, and a link to Resources. Decision GAP-60 (5 Oct 2026): no help-search field this
 * release — there is no article store behind it, so it would be a dead control.
 */
@Component({
  selector: 'wc-help-panel',
  imports: [WcIcon, WcShortcutSheet, TranslocoPipe, WcLabelPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wc-shell-help' },
  template: `
    <!-- 4-Dec-2026 (eMACH Insights sweep): an application with no help articles can leave this section out rather than
         say "There is no help article for this page yet" on every page (showEmptyArticle). -->
    @if (article() || showEmptyArticle() || showResources()) {
    <section class="wc-shell-help__section">
      <h3>{{ 'wc.helpPanel.title' | transloco }}</h3>
      <p class="wc-shell-help__screen">{{ pageTitle() | wcLabel }}@if (screenId() && showScreenId()) { · {{ screenId() }} }</p>
      @if (article()) {
        <p data-testid="PP-GLB-06__article">{{ article() }}</p>
      } @else if (showEmptyArticle()) {
        <p data-testid="PP-GLB-06__no-article">{{ 'wc.helpPanel.noArticle' | transloco }}</p>
      }
      @if (showResources()) {
        <button type="button" class="wc-shell-textbtn" (click)="resources.emit()" data-testid="PP-GLB-06__resources">
          <wc-icon [icon]="icons.book" size="xs" />{{ 'wc.helpPanel.resources' | transloco }}
        </button>
      }
    </section>
    }
    <section class="wc-shell-help__section" id="wc-help-shortcuts">
      <h3><wc-icon [icon]="icons.keyboard" size="sm" /> {{ 'wc.helpPanel.shortcuts' | transloco }}</h3>
      <p class="wc-shell-help__note">{{ (singleKeyEnabled() ? 'wc.helpPanel.singleKeyOn' : 'wc.helpPanel.singleKeyOff') | transloco }}</p>
      <wc-shortcut-sheet [shortcuts]="shortcuts()" />
    </section>
  `,
})
export class WcHelpPanel {
  readonly pageTitle = input('');
  readonly screenId = input('');
  readonly article = input<string | null>(null);
  readonly shortcuts = input<readonly WcShortcutRow[]>([]);
  readonly singleKeyEnabled = input(true);
  /** An application with no Resources area hides the link (PMS, fix wave 3: it was a dead control). */
  readonly showResources = input(true);
  /** The screen code beside the page title; an application may keep codes off the screen (PMS, E-review U3). */
  readonly showScreenId = input(true);
  /** 4-Dec-2026: say "no help article yet" when there is none (default); off, the page-help section is left out. */
  readonly showEmptyArticle = input(true);
  readonly resources = output<void>();

  protected readonly icons = { book: LucideBookOpen, keyboard: LucideKeyboard };
}

/**
 * The shortcut registry groups by code (`Global`, `Go to`, …, `WcShortcutGroup`); the caption is the
 * key `wc.shortcuts.group.<lowerCamel code>`. A group already given as a text key is used as is.
 */
export function shortcutGroupKey(group: string): string {
  const asKey: unknown = group;
  if (isWcTextKey(asKey)) return asKey;
  const camel = group
    .trim()
    .split(/\s+/)
    .map((w, i) => (i === 0 ? w.toLowerCase() : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()))
    .join('');
  return `wc.shortcuts.group.${camel}`;
}
