import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, input, output, signal } from '@angular/core';
import { DomSanitizer, type SafeHtml } from '@angular/platform-browser';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { WcBreakpoints } from '../core/breakpoints';
import { type WcChartChoices, type WcDataShape, type WcGalleryKind, wcChartChoices } from './chart-fit';
import { CHART_THUMBS } from './chart-thumbs';

interface Tile {
  readonly kind: WcGalleryKind;
  readonly label: string;
  readonly use: string;
  readonly thumb: SafeHtml;
}

/**
 * Chart gallery picker (`wc-chart-gallery`, 26 Nov 2026). Generic: it knows only the chart registry (chart-fit.ts) and the
 * shape a host passes, so Report Studio and the Dashboards add-widget builder reuse it unchanged. Shows ONLY the kinds that suit the current result (the chart
 * registry's `wcChartChoices` on the query's shape), ranked: one Recommended, a short "Also good" list, the rest that
 * work but are not great under a collapsed "More options", and the plain views (table, pivot) apart from the charts.
 * Kinds that do not suit are not rendered. A "Why only these?" link says the data shape in one sentence.
 *
 * Works in two places: as a section of a side panel (`variant="panel"`, about 320 px: thumbnail grid) and as a popover
 * anchored to a canvas toolbar button (`variant="popover"`); on phones, and whenever `compact` is set, a list. Keyboard:
 * one tab stop in the tiles (the selected one), arrows move, Home / End jump, Enter or Space picks; the search box
 * filters by name and use.
 */
@Component({
  selector: 'wc-chart-gallery',
  imports: [NgTemplateOutlet, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wc-chart-gallery', '[class.is-compact]': 'isCompact()', '[class.is-popover]': 'variant() === "popover"' },
  template: `
    <div class="wc-cg__head">
      <h3 class="wc-cg__title" [id]="headingId">{{ 'wc.chartGallery.title' | transloco }}</h3>
      @if (why()) {
        <button type="button" class="wc-cg__why" [attr.aria-expanded]="showWhy()" (click)="showWhy.set(!showWhy())" data-testid="wc-chart-gallery__why">{{ 'wc.chartGallery.whyLink' | transloco }}</button>
      }
    </div>
    @if (showWhy() && why()) {
      <p class="wc-cg__whytext" data-testid="wc-chart-gallery__why-text">{{ why() }}</p>
    }
    <input
      class="wc-cg__search"
      type="search"
      [placeholder]="'wc.chartGallery.search' | transloco"
      [attr.aria-label]="'wc.chartGallery.search' | transloco"
      [value]="query()"
      (input)="query.set($any($event.target).value)"
      (keydown.arrowdown)="focusFirst($event)"
      data-testid="wc-chart-gallery__search"
    />

    <div class="wc-cg__body" role="group" [attr.aria-labelledby]="headingId" (keydown)="onKey($event)">
      @if (!chartCount()) {
        <p class="wc-cg__none" data-testid="wc-chart-gallery__none">{{ 'wc.chartGallery.none' | transloco }}</p>
      } @else if (query() && !shownCount()) {
        <p class="wc-cg__none">{{ 'wc.chartGallery.noMatch' | transloco: { q: query() } }}</p>
      }
      @if (recommendedTile(); as t) {
        <section class="wc-cg__sec">
          <h4 class="wc-cg__sech">{{ 'wc.chartGallery.recommended' | transloco }}</h4>
          <ng-container *ngTemplateOutlet="tile; context: { $implicit: t, rec: true }" />
        </section>
      }
      @if (alsoTiles().length) {
        <section class="wc-cg__sec">
          <h4 class="wc-cg__sech">{{ 'wc.chartGallery.alsoGood' | transloco }}</h4>
          <div class="wc-cg__grid">
            @for (t of alsoTiles(); track t.kind) {
              <ng-container *ngTemplateOutlet="tile; context: { $implicit: t, rec: false }" />
            }
          </div>
        </section>
      }
      @if (moreTiles().length) {
        <details class="wc-cg__more" [open]="moreOpen()" (toggle)="moreOpen.set($any($event.target).open)">
          <summary class="wc-cg__sech">{{ 'wc.chartGallery.more' | transloco: { n: moreTiles().length } }}</summary>
          <div class="wc-cg__grid">
            @for (t of moreTiles(); track t.kind) {
              <ng-container *ngTemplateOutlet="tile; context: { $implicit: t, rec: false }" />
            }
          </div>
        </details>
      }
      @if (viewTiles().length) {
        <section class="wc-cg__sec wc-cg__views">
          <h4 class="wc-cg__sech">{{ 'wc.chartGallery.views' | transloco }}</h4>
          <div class="wc-cg__grid">
            @for (t of viewTiles(); track t.kind) {
              <ng-container *ngTemplateOutlet="tile; context: { $implicit: t, rec: false }" />
            }
          </div>
        </section>
      }
    </div>

    <ng-template #tile let-t let-rec="rec">
      <button
        type="button"
        class="wc-cg__tile"
        [class.is-rec]="rec"
        [class.is-on]="selected() === t.kind"
        [attr.aria-pressed]="selected() === t.kind"
        [attr.tabindex]="tabStop() === t.kind ? 0 : -1"
        [attr.data-kind]="t.kind"
        [attr.data-testid]="'wc-chart-gallery__kind-' + t.kind"
        [attr.title]="t.use"
        (click)="choose(t.kind)"
      >
        <svg class="wc-cg__thumb" viewBox="0 0 48 32" aria-hidden="true" focusable="false" [innerHTML]="t.thumb"></svg>
        <span class="wc-cg__text">
          <span class="wc-cg__name">{{ t.label }}</span>
          @if (rec || isCompact()) {
            <span class="wc-cg__use">{{ t.use }}</span>
          }
        </span>
        @if (rec) {
          <span class="wc-cg__badge">{{ 'wc.chartGallery.recommendedBadge' | transloco }}</span>
        }
      </button>
    </ng-template>
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: var(--wc-space-2); min-width: 0; }
    :host(.is-popover) { width: min(360px, calc(100vw - 32px)); max-height: min(560px, 70vh); overflow: auto; padding: var(--wc-space-3); border: 1px solid var(--color-slate-300); border-radius: var(--wc-radius-card); background: var(--color-container); box-shadow: 0 8px 24px rgba(6, 30, 41, 0.14); }
    .wc-cg__head { display: flex; align-items: baseline; justify-content: space-between; gap: var(--wc-space-2); }
    .wc-cg__title { margin: 0; font: var(--wc-type-sh2); color: var(--color-heading); }
    .wc-cg__why { padding: 0; border: 0; background: none; font: var(--wc-type-body-s); color: var(--color-text-link); text-decoration: underline; cursor: pointer; }
    .wc-cg__whytext { margin: 0; font: var(--wc-type-body-s); color: var(--color-body-m); }
    .wc-cg__search { width: 100%; height: 32px; padding: 0 var(--wc-space-2); border: 1px solid var(--color-slate-300); border-radius: var(--wc-radius-control); font: var(--wc-type-body-m); color: var(--color-body-m); background: var(--color-container); }
    .wc-cg__body { display: flex; flex-direction: column; gap: var(--wc-space-3); }
    .wc-cg__sec, .wc-cg__more { display: flex; flex-direction: column; gap: var(--wc-space-1); }
    .wc-cg__sech { margin: 0; font: var(--wc-type-label); color: var(--color-subheading); }
    .wc-cg__more > summary { cursor: pointer; padding: 2px 0; }
    .wc-cg__more[open] > summary { margin-bottom: var(--wc-space-1); }
    .wc-cg__grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(88px, 1fr)); gap: var(--wc-space-1); }
    .wc-cg__none { margin: 0; font: var(--wc-type-body-s); color: var(--wc-color-text-secondary); }
    .wc-cg__tile { position: relative; display: flex; flex-direction: column; align-items: center; gap: 4px; min-width: 0; padding: 8px 6px; border: 1px solid var(--color-slate-300); border-radius: var(--wc-radius-control); background: var(--color-container); color: var(--color-body-m); cursor: pointer; text-align: center; }
    .wc-cg__tile:hover { border-color: var(--color-slate-600); }
    .wc-cg__tile.is-on { border-color: var(--color-aurum-900); box-shadow: inset 0 0 0 1px var(--color-aurum-900); background: var(--color-aurum-50, var(--color-slate-50)); }
    .wc-cg__tile:focus-visible { outline: var(--wc-focus-ring-width, 2px) solid var(--wc-color-focus-ring); outline-offset: 2px; }
    .wc-cg__tile.is-rec { flex-direction: row; align-items: center; text-align: start; gap: var(--wc-space-2); padding: 8px 10px; }
    .wc-cg__thumb { flex: none; width: 48px; height: 32px; }
    .wc-cg__tile.is-rec .wc-cg__thumb { width: 60px; height: 40px; }
    .wc-cg__text { display: flex; flex-direction: column; min-width: 0; }
    .wc-cg__name { font: var(--wc-type-body-s-bold); color: var(--color-slate-950); overflow-wrap: anywhere; }
    .wc-cg__use { font: var(--wc-type-body-s); color: var(--wc-color-text-secondary); }
    .wc-cg__badge { position: absolute; top: 6px; inset-inline-end: 6px; padding: 0 6px; border-radius: var(--wc-radius-pill); background: var(--color-aurum-100); color: var(--color-aurum-900); font: var(--wc-type-body-xs); }
    .wc-cg__tile.is-rec .wc-cg__text { padding-inline-end: 88px; }
    :host(.is-compact) .wc-cg__grid { grid-template-columns: 1fr; }
    :host(.is-compact) .wc-cg__tile { flex-direction: row; text-align: start; gap: var(--wc-space-2); padding: 6px 8px; }
    :host(.is-compact) .wc-cg__thumb { width: 36px; height: 24px; }
    .wc-cg__thumb ::ng-deep .a { fill: var(--wc-graph-color-1, var(--graph-color-1)); }
    .wc-cg__thumb ::ng-deep .b { fill: var(--wc-graph-color-2, var(--graph-color-2)); }
    .wc-cg__thumb ::ng-deep .c { fill: var(--wc-graph-color-3, var(--graph-color-3)); }
    .wc-cg__thumb ::ng-deep .g { fill: var(--color-slate-400); stroke: var(--color-slate-400); }
    .wc-cg__thumb ::ng-deep .s { fill: var(--color-container); }
    .wc-cg__thumb ::ng-deep .l { fill: none; stroke: var(--wc-graph-color-1, var(--graph-color-1)); stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
    .wc-cg__thumb ::ng-deep .l2 { fill: none; stroke: var(--wc-graph-color-2, var(--graph-color-2)); stroke-width: 2; stroke-dasharray: 3 2; }
    .wc-cg__thumb ::ng-deep .k { fill: none; stroke: var(--color-slate-700); stroke-width: 1.5; }
    .wc-cg__thumb ::ng-deep .ga { stroke: var(--wc-graph-color-1, var(--graph-color-1)); }
  `,
})
export class WcChartGallery {
  /** The shape of the current query and result (null before there is one). */
  readonly shape = input<WcDataShape | null>(null);
  /** The kind on the canvas. */
  readonly selected = input<WcGalleryKind | null>(null);
  /** Override the registry's recommendation (null = the registry's). */
  readonly recommended = input<WcGalleryKind | null>(null);
  /** One sentence on the data shape, for "Why only these?" (e.g. "1 amount by 4 regions — these charts fit"). */
  readonly why = input<string>('');
  readonly variant = input<'panel' | 'popover'>('panel');
  /** Force the compact list (also on phones). */
  readonly compact = input(false);
  readonly kindChange = output<WcGalleryKind>();

  private readonly i18n = inject(TranslocoService);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly bp = inject(WcBreakpoints);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private static seq = 0;
  protected readonly headingId = `wc-cg-${++WcChartGallery.seq}`;

  protected readonly query = signal('');
  protected readonly showWhy = signal(false);
  protected readonly moreOpen = signal(false);
  protected readonly isCompact = computed(() => this.compact() || this.bp.isXs());

  protected readonly choices = computed<WcChartChoices | null>(() => {
    const s = this.shape();
    return s ? wcChartChoices(s) : null;
  });

  private tile(kind: WcGalleryKind): Tile {
    // Static schematic markup from chart-thumbs.ts (no data, no user text): trusted.
    return { kind, label: this.i18n.translate(`wc.chartKinds.kind.${kind}`), use: this.i18n.translate(`wc.chartKinds.use.${kind}`), thumb: this.sanitizer.bypassSecurityTrustHtml(CHART_THUMBS[kind] ?? CHART_THUMBS['table']) };
  }

  private matches(t: Tile): boolean {
    const q = this.query().trim().toLowerCase();
    return !q || t.label.toLowerCase().includes(q) || t.use.toLowerCase().includes(q) || t.kind.includes(q);
  }

  private readonly recKind = computed(() => this.recommended() ?? this.choices()?.recommended ?? null);
  protected readonly recommendedTile = computed(() => {
    const k = this.recKind();
    const t = k ? this.tile(k) : null;
    return t && this.matches(t) ? t : null;
  });
  protected readonly alsoTiles = computed(() => {
    const c = this.choices();
    const rec = this.recKind();
    const kinds = c ? [...(c.recommended && c.recommended !== rec ? [c.recommended] : []), ...c.alsoGood].filter((k) => k !== rec) : [];
    return kinds.map((k) => this.tile(k)).filter((t) => this.matches(t));
  });
  protected readonly moreTiles = computed(() => (this.choices()?.more ?? []).filter((k) => k !== this.recKind()).map((k) => this.tile(k)).filter((t) => this.matches(t)));
  protected readonly viewTiles = computed(() => (this.choices()?.views ?? ['table']).map((k) => this.tile(k)).filter((t) => this.matches(t)));
  protected readonly chartCount = computed(() => {
    const c = this.choices();
    return c ? (c.recommended ? 1 : 0) + c.alsoGood.length + c.more.length : 0;
  });
  protected readonly shownCount = computed(() => (this.recommendedTile() ? 1 : 0) + this.alsoTiles().length + this.moreTiles().length + this.viewTiles().length);

  /** Tiles in reading order (the "More options" ones only while open). */
  private readonly order = computed(() => [...(this.recommendedTile() ? [this.recommendedTile()!.kind] : []), ...this.alsoTiles().map((t) => t.kind), ...(this.moreOpen() ? this.moreTiles().map((t) => t.kind) : []), ...this.viewTiles().map((t) => t.kind)]);
  /** The one tab stop: the selected kind when shown, else the first tile. */
  protected readonly tabStop = computed(() => {
    const o = this.order();
    const s = this.selected();
    return s && o.includes(s) ? s : (o[0] ?? null);
  });

  protected choose(kind: WcGalleryKind): void {
    this.kindChange.emit(kind);
  }

  protected focusFirst(e: Event): void {
    e.preventDefault();
    this.focusKind(this.tabStop());
  }

  private focusKind(kind: WcGalleryKind | null): void {
    if (!kind) return;
    this.host.nativeElement.querySelector<HTMLElement>(`.wc-cg__tile[data-kind="${kind}"]`)?.focus();
  }

  protected onKey(e: KeyboardEvent): void {
    const el = e.target as HTMLElement;
    const kind = el.closest<HTMLElement>('.wc-cg__tile')?.dataset['kind'] as WcGalleryKind | undefined;
    if (!kind) return;
    const o = this.order();
    const i = o.indexOf(kind);
    let next: number | null = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = Math.min(o.length - 1, i + 1);
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = Math.max(0, i - 1);
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = o.length - 1;
    if (next === null) return;
    e.preventDefault();
    this.focusKind(o[next]);
  }
}
