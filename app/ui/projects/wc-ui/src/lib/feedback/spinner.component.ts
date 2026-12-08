import { TranslocoPipe } from '@jsverse/transloco';
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, input, signal } from '@angular/core';
import { MatProgressSpinner } from '@angular/material/progress-spinner';

export type WcSpinnerSize = 'sm' | 'md' | 'lg';

const DIAMETER: Record<WcSpinnerSize, number> = { sm: 16, md: 24, lg: 36 };

/**
 * B5.9 Spinner. Indeterminate wait for a component or a button (1-10 s).
 * Hidden for the first `delay` ms (no spinner flash, LD-03); the label becomes visible after 3 s.
 */
@Component({
  selector: 'wc-spinner',
  imports: [MatProgressSpinner, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'wc-spinner',
    role: 'status',
    '[class.wc-spinner--inverse]': 'inverse()',
    '[class.wc-spinner--visible]': 'visible()',
  },
  template: `
    @if (visible()) {
      <mat-progress-spinner
        mode="indeterminate"
        [diameter]="diameter()"
        [strokeWidth]="size() === 'sm' ? 2 : 3"
        aria-hidden="true"
      />
      <span [class.wc-visually-hidden]="!showLabel() || hideLabel()" class="wc-spinner__label">{{ label() || ('wc.spinner.loading' | transloco) }}</span>
    }
  `,
  styles: `
    :host {
      display: inline-flex;
      align-items: center;
      gap: var(--wc-space-2);
      color: var(--wc-color-text-secondary);
      font: var(--wc-type-body-s);
      vertical-align: middle;
    }
    :host(.wc-spinner--inverse) {
      --mat-progress-spinner-active-indicator-color: var(--color-slate-0);
      color: var(--color-slate-0);
    }
  `,
})
export class WcSpinner implements OnInit {
  readonly size = input<WcSpinnerSize>('md');
  /** Accessible text; defaults to the library's "Loading…". */
  readonly label = input<string>('');
  readonly delay = input<number>(300);
  readonly inverse = input<boolean>(false);
  /** Keep the label visually hidden (when visible text next to the spinner already says it). */
  readonly hideLabel = input<boolean>(false);

  protected readonly diameter = computed(() => DIAMETER[this.size()]);
  protected readonly visible = signal(false);
  protected readonly showLabel = signal(false);
  private readonly destroyRef = inject(DestroyRef);

  ngOnInit(): void {
    const show = setTimeout(() => this.visible.set(true), this.delay());
    const label = setTimeout(() => this.showLabel.set(true), 3000);
    this.destroyRef.onDestroy(() => {
      clearTimeout(show);
      clearTimeout(label);
    });
  }
}
