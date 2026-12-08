import { ChangeDetectionStrategy, Component, ElementRef, inject, signal } from '@angular/core';
import { LucideRows3, LucideRows4 } from '@lucide/angular';
import { WcButton } from '../actions/button.component';
import { WcBreakpoints } from '../core/breakpoints';
import { WcGalleryActions } from './sections/actions.section';
import { WcGalleryChecker } from './sections/checker.section';
import { WcGalleryData } from './sections/data.section';
import { WcGalleryDomain } from './sections/domain.section';
import { WcGalleryFeedback } from './sections/feedback.section';
import { WcGalleryForms } from './sections/forms.section';
import { WcGalleryFoundations } from './sections/foundations.section';
import { WcGalleryNavigation } from './sections/navigation.section';
import { WcGalleryTables } from './sections/tables.section';

const SECTIONS = [
  { id: 'foundations', label: 'Foundations' },
  { id: 'actions', label: 'Actions' },
  { id: 'inputs', label: 'Inputs' },
  { id: 'data', label: 'Data display' },
  { id: 'feedback', label: 'Feedback' },
  { id: 'overlays', label: 'Overlays' },
  { id: 'navigation', label: 'Navigation' },
  { id: 'tables', label: 'Tables' },
  { id: 'domain', label: 'Domain' },
  { id: 'checker', label: 'Work lists & checks' },
];

/**
 * The living component gallery for @wc/ui: every component in every state with neutral sample data
 * (today 6 Oct 2026; valuations as at 3 Oct 2026). Route-less and standalone: the harness renders it
 * (projects/wc-ui/harness), and an application may mount it at /dev/gallery.
 */
@Component({
  selector: 'wc-gallery',
  imports: [
    WcButton,
    WcGalleryFoundations,
    WcGalleryActions,
    WcGalleryForms,
    WcGalleryData,
    WcGalleryFeedback,
    WcGalleryNavigation,
    WcGalleryTables,
    WcGalleryDomain,
    WcGalleryChecker,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wc-gallery', '[class.wc-density-compact]': 'compact()' },
  template: `
    <header class="gl-top">
      <div class="gl-title">
        <p class="gl-kicker">eMACH Wealth UI · &#64;wc/ui</p>
        <h1 class="gl-h1">Component gallery</h1>
        <p class="gl-meta">Symphony design system · Angular 22 · {{ band() }} band · Sample data · Today 6 Oct 2026</p>
      </div>
      <div class="gl-tools">
        <button wcButton variant="ghost" [icon]="compact() ? icons.rows4 : icons.rows3" [attr.aria-pressed]="compact()" (click)="compact.set(!compact())">
          {{ compact() ? 'Comfortable density' : 'Compact density' }}
        </button>
      </div>
    </header>
    <div class="gl-body">
      <nav class="gl-nav" aria-label="Gallery sections">
        @for (s of sections; track s.id) {
          <button type="button" class="gl-link" [class.is-active]="active() === s.id" (click)="go(s.id)">{{ s.label }}</button>
        }
      </nav>
      <main class="gl-main">
        <wc-gallery-foundations />
        <wc-gallery-actions />
        <wc-gallery-forms />
        <wc-gallery-data />
        <wc-gallery-feedback />
        <wc-gallery-navigation />
        <wc-gallery-tables />
        <wc-gallery-domain />
        <wc-gallery-checker />
      </main>
    </div>
  `,
  styles: `
    :host { display: block; min-height: 100vh; background: var(--color-bg); }
    .gl-top {
      display: flex; align-items: flex-end; justify-content: space-between; flex-wrap: wrap; gap: 16px;
      padding: 24px 32px 20px; background: linear-gradient(180deg, var(--color-header-from), var(--color-header-to)); color: var(--color-slate-0);
    }
    .gl-kicker { font: var(--wc-type-body-s-bold); color: var(--color-aurum-400); text-transform: uppercase; letter-spacing: 0.06em; }
    .gl-h1 { font: var(--wc-type-h1); color: var(--color-slate-0); }
    .gl-meta { font: var(--wc-type-body-s); color: color-mix(in srgb, var(--color-slate-0) 78%, transparent); }
    .gl-tools { display: flex; flex-wrap: wrap; gap: 8px; --color-btn-active: var(--color-aurum-300); --color-btn-text: var(--color-slate-950); --color-btn-hover: var(--color-aurum-200); --color-btn-pressed: var(--color-aurum-400); --wc-color-focus-ring: var(--wc-color-focus-ring-inverse); }
    .gl-body { display: grid; grid-template-columns: 200px minmax(0, 1fr); gap: 32px; max-width: 1680px; margin: 0 auto; padding: 24px 32px 64px; }
    .gl-nav { position: sticky; top: 16px; align-self: start; display: flex; flex-direction: column; gap: 2px; padding: 8px; border-radius: var(--wc-radius-card); background: var(--color-container); }
    .gl-link {
      min-height: max(38px, var(--wc-target-min)); padding: 0 12px; border: 0; border-radius: var(--wc-radius-control); background: none;
      color: var(--color-slate-950); font: var(--wc-type-body-m); text-align: left; cursor: pointer;
    }
    .gl-link:hover { background: var(--color-menu-hover); }
    .gl-link.is-active { background: var(--color-menu-selected); color: var(--color-menu-text-selected); font-weight: 700; }
    .gl-main { min-width: 0; }
    @media (max-width: 1679.98px) {
      .gl-body { grid-template-columns: minmax(0, 1fr); gap: 16px; padding: 16px 20px 64px; }
      .gl-nav { position: sticky; top: var(--wc-shell-header-h, 0px); z-index: 5; flex-direction: row; overflow-x: auto; border-radius: var(--wc-radius-control); box-shadow: var(--wc-elevation-1); }
      .gl-link { flex: none; }
    }
    @media (max-width: 599.98px) {
      .gl-top { padding: 20px 16px 16px; }
      .gl-body { padding: 12px 16px 96px; }
    }
  `,
})
export class WcGallery {
  private readonly bp = inject(WcBreakpoints);
  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly sections = SECTIONS;
  protected readonly active = signal('foundations');
  protected readonly compact = signal(false);
  protected readonly band = () => this.bp.band().toUpperCase();
  protected readonly icons = { rows3: LucideRows3, rows4: LucideRows4 };

  protected go(id: string): void {
    this.active.set(id);
    this.el.nativeElement.querySelector(`#${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}
