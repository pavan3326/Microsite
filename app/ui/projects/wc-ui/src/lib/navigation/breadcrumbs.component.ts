import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { MatMenu, MatMenuItem, MatMenuTrigger } from '@angular/material/menu';
import { MatTooltip } from '@angular/material/tooltip';
import { RouterLink } from '@angular/router';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { LucideChevronRight } from '@lucide/angular';
/** A text key rather than literal text (same rule as @wc/core isTextKey; wc-ui does not depend on wc-core). */
const isTextKey = (v: string): boolean => /^[a-z][A-Za-z0-9]*(\.[A-Za-z0-9-]+)+$/.test(v);
import { WcIcon } from '../core/icon.component';

/** Compatible with the shell's WcCrumb ({ label, route }). */
export interface WcBreadcrumb {
  label: string;
  link?: string | unknown[];
  route?: string | null;
}

/**
 * B2.1 Breadcrumbs: hierarchy from level 3 down ("Clients › Accounts › Birch account").
 * Links are Aurum 800 (they sit on the Slate 50 canvas, DV-05); the last item is the current page,
 * not a link. More than 4 items collapse the middle into a "…" menu. Crumbs truncate at 32 characters.
 */
@Component({
  selector: 'wc-breadcrumbs',
  imports: [RouterLink, MatMenu, MatMenuItem, MatMenuTrigger, WcIcon, MatTooltip, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wc-breadcrumbs' },
  template: `
    <nav [attr.aria-label]="'wc.breadcrumbs.label' | transloco">
      <ol class="wc-bc__list">
        @for (c of visible(); track $index; let last = $last; let first = $first) {
          @if (!first && collapsed().length && $index === 1) {
            <li class="wc-bc__item">
              <button type="button" class="wc-bc__more wc-hit" [attr.aria-label]="'wc.breadcrumbs.more' | transloco" [matMenuTriggerFor]="more">…</button>
              <wc-icon [icon]="sep" size="xs" class="wc-bc__sep" />
            </li>
          }
          <li class="wc-bc__item">
            @if (last) {
              <span aria-current="page" class="wc-bc__current" [matTooltip]="tip(c.label)">{{ short(c.label) }}</span>
            } @else if (c.link ?? c.route) {
              <a class="wc-bc__link wc-hit" [routerLink]="c.link ?? c.route ?? null" [matTooltip]="tip(c.label)">{{ short(c.label) }}</a>
              <wc-icon [icon]="sep" size="xs" class="wc-bc__sep" />
            } @else {
              <!-- i18n-ok: comment. A step with no route (e.g. Present mode, Decision GAP-62 follow-up) is plain text, not a dead link. -->
              <span class="wc-bc__text" [matTooltip]="tip(c.label)">{{ short(c.label) }}</span>
              <wc-icon [icon]="sep" size="xs" class="wc-bc__sep" />
            }
          </li>
        }
      </ol>
    </nav>
    <mat-menu #more="matMenu">
      @for (c of collapsed(); track $index) {
        <a mat-menu-item [routerLink]="c.link ?? c.route ?? null">{{ c.label }}</a>
      }
    </mat-menu>
  `,
  styles: `
    :host { display: block; }
    .wc-bc__list { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; margin: 0; padding: 0; list-style: none; font: var(--wc-type-body-s); }
    .wc-bc__item { display: inline-flex; align-items: center; gap: 4px; }
    .wc-bc__link { color: var(--wc-color-link-on-canvas); font-weight: 700; text-decoration: none; }
    .wc-bc__text { color: var(--wc-color-text-secondary); }
    .wc-bc__link:hover { text-decoration: underline; text-underline-offset: 2px; }
    .wc-bc__current { color: var(--color-slate-950); }
    .wc-bc__sep { color: var(--color-slate-500); }
    .wc-bc__more {
      min-width: 24px; height: 20px; padding: 0 4px; border: 0; border-radius: var(--wc-radius-inner);
      background: none; color: var(--wc-color-link-on-canvas); font-weight: 700; cursor: pointer;
    }
    .wc-bc__more:hover { background: var(--color-aurum-100); }
  `,
})
export class WcBreadcrumbs {
  readonly crumbs = input.required<WcBreadcrumb[]>();
  private readonly text = inject(TranslocoService);
  /** Route titles and breadcrumbs may be text keys (WS-01); they are translated here. */
  private readonly items = computed(() => this.crumbs().map((c) => (isTextKey(c.label) ? { ...c, label: this.text.translate(c.label) } : c)));

  protected readonly sep = LucideChevronRight;
  protected readonly collapsed = computed(() => {
    const c = this.items();
    return c.length > 4 ? c.slice(1, c.length - 2) : [];
  });
  protected readonly visible = computed(() => {
    const c = this.items();
    return c.length > 4 ? [c[0], ...c.slice(c.length - 2)] : c;
  });

  /** The full label as a tooltip when it is truncated. */
  protected tip(label: string): string {
    return label.length > 32 ? label : '';
  }

  protected short(label: string): string {
    return label.length > 32 ? `${label.slice(0, 31)}…` : label;
  }
}
