import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, signal } from '@angular/core';
import { WC_INDICATOR_DELAY_MS } from './indicator-timing';

export type WcSkeletonPreset = 'table' | 'kpi-row' | 'record-header' | 'card' | 'form' | 'list' | 'chart';

/**
 * B5.10 Skeleton: keeps geometry while a region loads (1-3 s). Shimmer Slate 100 -> Slate 50,
 * static under reduced motion. Elements are aria-hidden; the loading region sets aria-busy.
 * LD-03 (ported from WealthConnect LS-02, D-014): invisible for the first 300 ms with its geometry kept, so an answer
 * that arrives sooner shows no skeleton at all; then it fades in. It is not held once its content arrives.
 */
@Component({
  selector: 'wc-skeleton',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wc-skeleton', 'aria-hidden': 'true', '[class]': '"wc-skeleton--" + (preset() ?? shape())', '[class.wc-skeleton--pending]': 'pending()' },
  template: `
    @switch (preset()) {
      @case ('table') {
        <div class="sk-row sk-row--head"><i class="sk"></i></div>
        @for (r of rowList(); track $index) {
          <div class="sk-row">
            <i class="sk sk-w30"></i><i class="sk sk-w15"></i><i class="sk sk-w20"></i><i class="sk sk-w10 sk-end"></i>
          </div>
        }
      }
      @case ('kpi-row') {
        <div class="sk-grid">
          @for (r of [1, 2, 3, 4]; track r) {
            <div class="sk-tile"><i class="sk sk-w50"></i><i class="sk sk-kpi"></i><i class="sk sk-w70"></i></div>
          }
        </div>
      }
      @case ('record-header') {
        <i class="sk sk-w30 sk-h1"></i><i class="sk sk-w50"></i><i class="sk sk-bar"></i><i class="sk sk-w70"></i>
      }
      @case ('form') {
        @for (r of rowList(); track $index) {
          <div class="sk-pair"><i class="sk sk-w20"></i><i class="sk sk-box"></i></div>
        }
      }
      @case ('list') {
        @for (r of rowList(); track $index) {
          <div class="sk-list"><i class="sk sk-circle"></i><div class="sk-col"><i class="sk sk-w50"></i><i class="sk sk-w30"></i></div></div>
        }
      }
      @case ('chart') {
        <div class="sk-chart">
          @for (h of [40, 65, 50, 80, 60, 90, 70]; track $index) {
            <i class="sk sk-barv" [style.height.%]="h"></i>
          }
        </div>
      }
      @case ('card') {
        <i class="sk sk-w70"></i><i class="sk sk-w50"></i><i class="sk sk-w90"></i><i class="sk sk-w30"></i>
      }
      @default {
        <i class="sk" [class.sk-circle]="shape() === 'circle'" [style.width]="width()" [style.height]="height()"></i>
      }
    }
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 10px; width: 100%; }
    :host { transition: opacity var(--wc-motion-enter-s) ease-out; }
    :host(.wc-skeleton--pending) { visibility: hidden; opacity: 0; }
    .sk {
      display: block; height: 12px; border-radius: var(--wc-radius-inner);
      background: linear-gradient(90deg, var(--color-slate-100) 25%, var(--color-slate-50) 50%, var(--color-slate-100) 75%);
      background-size: 200% 100%; animation: wc-shimmer 1.5s linear infinite;
    }
    :host(.wc-skeleton--block) .sk { border-radius: var(--wc-radius-control); }
    .sk-circle { width: 32px; height: 32px; border-radius: var(--wc-radius-pill); flex: none; }
    .sk-w10 { width: 10%; } .sk-w15 { width: 15%; } .sk-w20 { width: 20%; } .sk-w30 { width: 30%; }
    .sk-w50 { width: 50%; } .sk-w70 { width: 70%; } .sk-w90 { width: 90%; }
    .sk-h1 { height: 26px; } .sk-kpi { height: 28px; width: 60%; } .sk-bar { height: 6px; width: 100%; max-width: 720px; }
    .sk-box { height: 38px; border-radius: var(--wc-radius-control); }
    .sk-end { margin-inline-start: auto; }
    .sk-row { display: flex; align-items: center; gap: 24px; height: var(--wc-table-row-height); padding: 0 16px; border-bottom: 1px solid var(--color-divider); }
    .sk-row--head { background: var(--color-table-header); }
    .sk-row--head .sk { width: 40%; }
    .sk-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: var(--wc-grid-gutter); }
    .sk-tile { display: flex; flex-direction: column; gap: 10px; padding: 20px; border-radius: var(--wc-radius-card); background: var(--color-container); }
    .sk-pair { display: flex; flex-direction: column; gap: 8px; }
    .sk-list { display: flex; align-items: center; gap: 12px; min-height: 48px; }
    .sk-col { display: flex; flex-direction: column; gap: 8px; flex: 1; }
    .sk-chart { display: flex; align-items: flex-end; gap: 12px; height: 200px; padding: 0 8px; border-bottom: 1px solid var(--color-slate-100); }
    .sk-barv { flex: 1; border-radius: var(--wc-radius-inner) var(--wc-radius-inner) 0 0; }
    @keyframes wc-shimmer { from { background-position: 200% 0; } to { background-position: -200% 0; } }
    @media (prefers-reduced-motion: reduce) { .sk { animation: none; } :host { transition: none; } }
  `,
})
export class WcSkeleton {
  readonly shape = input<'text' | 'block' | 'circle'>('text');
  readonly width = input<string>('100%');
  readonly height = input<string>('12px');
  readonly preset = input<WcSkeletonPreset | null>(null);
  readonly rows = input<number>(5);

  protected readonly rowList = computed(() => Array.from({ length: this.rows() }));
  /** LD-03: hidden (space kept) until the region has been loading for 300 ms. */
  protected readonly pending = signal(true);

  constructor() {
    const t = setTimeout(() => this.pending.set(false), WC_INDICATOR_DELAY_MS);
    inject(DestroyRef).onDestroy(() => clearTimeout(t));
  }
}
