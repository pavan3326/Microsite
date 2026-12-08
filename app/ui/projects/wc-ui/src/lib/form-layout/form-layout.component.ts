import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector, afterNextRender, computed, inject, input, output, signal } from '@angular/core';
import { WC_FORM_LAYOUT_BANDS, WcFormLayoutMode, WcFormNavItem } from './form-layout.models';
import { WcFormNav } from './form-nav.component';

/**
 * Workspace form layout (08 §2): section navigator · section cards · summary, with a pinned action
 * bar. The navigator is sticky, marks the section in view (scroll-spy) and each section's completion
 * state, and jumps on click (emitting `sectionSelect` first, so a feature can reveal a collapsed
 * section). The band follows the layout's own width (see WcFormLayoutMode). Slots: default (the
 * `wc-form-section`s), `wc-form-summary`, `[wcFormActions]` (the action bar content).
 * The action bar is sticky in normal flow, so the content always reserves its height.
 */
@Component({
  selector: 'wc-form-layout',
  imports: [WcFormNav],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wc-form-layout', '[class]': '"wc-form-layout--" + mode()', '[class.has-nav]': 'items().length > 0' },
  template: `
    @if (items().length) {
      <div class="wc-fl__navslot">
        <wc-form-nav [items]="items()" [current]="current()" [mode]="mode() === 'wide' ? 'list' : 'row'" [label]="navLabel()" [testIdPrefix]="testIdPrefix()" (choose)="go($event)" />
      </div>
    }
    <div class="wc-fl__main"><ng-content /></div>
    <div class="wc-fl__summary"><ng-content select="wc-form-summary" /></div>
    <div class="wc-fl__actions"><div class="wc-fl__actions-inner"><ng-content select="[wcFormActions]" /></div></div>
  `,
  styleUrl: './form-layout.component.scss',
})
export class WcFormLayout {
  /** Navigator entries, in page order; empty hides the navigator. */
  readonly items = input<WcFormNavItem[]>([]);
  readonly navLabel = input<string>('');
  /** Screen id for `data-testid` on navigator items (`<screenId>__nav-<sectionId>`). */
  readonly testIdPrefix = input<string>('');
  /**
   * `top` keeps the navigator as a chip row above the form even in the wide band - for a form that
   * already sits beside a left navigator (e.g. inside the client record's section rail).
   */
  readonly navPlacement = input<'auto' | 'top'>('auto');
  /**
   * The narrowest layout width (px) that still gets the medium band. Lower it, with a narrower summary
   * (`--wc-form-summary-w`), where a frame's own rail leaves less room (e.g. the client record at 1366).
   */
  readonly mediumMin = input<number>(WC_FORM_LAYOUT_BANDS.medium);
  /** Emitted before the jump, so the owner can reveal a section that is not rendered yet. */
  readonly sectionSelect = output<string>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly width = signal(0);
  readonly mode = computed<WcFormLayoutMode>(() => {
    const w = this.width();
    const band: WcFormLayoutMode = w === 0 || w >= WC_FORM_LAYOUT_BANDS.wide ? 'wide' : w >= this.mediumMin() ? 'medium' : 'narrow';
    return band === 'wide' && this.navPlacement() === 'top' ? 'medium' : band;
  });
  protected readonly current = signal('');

  private readonly sections = new Map<string, HTMLElement>();
  private readonly visible = new Set<string>();
  private observer: IntersectionObserver | null = null;
  private spyPausedUntil = 0;

  constructor() {
    const destroy = inject(DestroyRef);
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(([e]) => this.width.set(Math.round(e.contentRect.width)));
      ro.observe(this.host.nativeElement);
      destroy.onDestroy(() => ro.disconnect());
    }
    if (typeof IntersectionObserver !== 'undefined') {
      const top = this.stickyTop() + 8;
      this.observer = new IntersectionObserver((entries) => this.onIntersect(entries), { rootMargin: `-${top}px 0px -55% 0px` });
      destroy.onDestroy(() => this.observer?.disconnect());
    }
    if (typeof window !== 'undefined') {
      const onScroll = () => this.atBottom();
      window.addEventListener('scroll', onScroll, { passive: true });
      destroy.onDestroy(() => window.removeEventListener('scroll', onScroll));
    }
  }

  /** Called by each `wc-form-section` as it renders and is destroyed. */
  register(id: string, el: HTMLElement): () => void {
    this.sections.set(id, el);
    this.observer?.observe(el);
    if (!this.current()) {
      this.current.set(id);
    }
    return () => {
      this.sections.delete(id);
      this.visible.delete(id);
      this.observer?.unobserve(el);
    };
  }

  /** Jump to a section: reveal (owner), scroll it under the sticky header, focus its heading. */
  go(id: string): void {
    this.sectionSelect.emit(id);
    this.current.set(id);
    this.spyPausedUntil = Date.now() + 900;
    // A section revealed by the owner registers on its first render: allow one extra turn for it.
    const jump = (retry: boolean) => {
      const el = this.sections.get(id);
      if (!el) {
        if (retry) {
          setTimeout(() => jump(false));
        }
        return;
      }
      const reduce = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
      el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
      el.querySelector<HTMLElement>('[data-wc-section-heading]')?.focus({ preventScroll: true });
    };
    afterNextRender(() => jump(true), { injector: this.injector });
  }

  private onIntersect(entries: IntersectionObserverEntry[]): void {
    for (const e of entries) {
      const id = [...this.sections].find(([, el]) => el === e.target)?.[0];
      if (id) {
        if (e.isIntersecting) {
          this.visible.add(id);
        } else {
          this.visible.delete(id);
        }
      }
    }
    if (Date.now() < this.spyPausedUntil) {
      return;
    }
    const first = this.inPageOrder().find((id) => this.visible.has(id));
    if (first) {
      this.current.set(first);
    }
  }

  /** A short last section never reaches the spy line: at the bottom of the page it becomes current. */
  private atBottom(): void {
    if (Date.now() < this.spyPausedUntil) {
      return;
    }
    const doc = document.documentElement;
    if (window.innerHeight + window.scrollY >= doc.scrollHeight - 4) {
      const ids = this.inPageOrder();
      if (ids.length) {
        this.current.set(ids[ids.length - 1]);
      }
    }
  }

  private inPageOrder(): string[] {
    return [...this.sections]
      .sort(([, a], [, b]) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))
      .map(([id]) => id);
  }

  private stickyTop(): number {
    const v = typeof getComputedStyle !== 'undefined' ? getComputedStyle(this.host.nativeElement).getPropertyValue('--wc-shell-header-h') : '';
    return parseInt(v, 10) || 64;
  }
}
