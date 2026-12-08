import { WcLabelPipe } from '../core/text';
import { TranslocoPipe } from '@jsverse/transloco';
import { Clipboard } from '@angular/cdk/clipboard';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, input, output, signal } from '@angular/core';
import { LucideCheck, LucideCopy } from '@lucide/angular';
import { WcIcon } from '../core/icon.component';
import { formatDate, formatMoney, formatPercent } from '../format/format';

export interface WcPair {
  term: string;
  value: string | number | Date | null;
  kind?: 'text' | 'money' | 'date' | 'percent';
  copyable?: boolean;
  /** Shown masked with a Show link-button (NI number, account number - UX 73). */
  masked?: boolean;
  maskedText?: string;
  /** Internal-only pair: no effect since Present mode was removed (eMACH PMS, 6 Oct 2026); kept so callers' data still type-checks. */
  internalOnly?: boolean;
  /** Not applicable (rendered as text, never blank). */
  na?: boolean;
  /** Client does not know. */
  unknown?: boolean;
}

/**
 * B5.6 Description list: labelled attributes of a record. Empty values render "—" read as
 * "Not provided", never blank (FD-01). Copy buttons swap to "Copied" for 2 s (no toast).
 * Masked values reveal for 30 s through `reveal` (the owner writes the audit entry).
 */
@Component({
  selector: 'wc-description-list',
  imports: [WcIcon, TranslocoPipe, WcLabelPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wc-dl', '[class]': '"wc-dl--" + variant() + " wc-dl--cols-" + columns()' },
  template: `
    <dl class="wc-dl__list">
      @for (p of pairs(); track p.term) {
        <div class="wc-dl__pair">
          <dt class="wc-dl__term">{{ p.term | wcLabel }}</dt>
          <dd class="wc-dl__value" [class.is-numeric]="p.kind === 'money' || p.kind === 'percent'">
            @if (p.na) {
              <span>{{ 'wc.descriptionList.notApplicable' | transloco }}</span>
            } @else if (p.unknown) {
              <span>{{ 'wc.descriptionList.notKnown' | transloco }}</span>
            } @else if (p.value === null || p.value === '') {
              <span aria-hidden="true">—</span><span class="wc-visually-hidden">{{ 'wc.descriptionList.notProvided' | transloco }}</span>
            } @else if (p.masked && !revealed().has(p.term)) {
              <span [attr.aria-label]="'wc.descriptionList.hidden' | transloco: { term: p.term }">{{ p.maskedText ?? '••••••' }}</span>
              <button type="button" class="wc-dl__action" [attr.aria-label]="'wc.descriptionList.showTerm' | transloco: { term: p.term }" (click)="show(p)">{{ 'wc.descriptionList.show' | transloco }}</button>
            } @else {
              <span>{{ text(p) }}</span>
              @if (p.copyable) {
                <button type="button" class="wc-dl__copy" [attr.aria-label]="'wc.descriptionList.copyTerm' | transloco: { term: p.term }" (click)="copy(p)">
                  <wc-icon [icon]="copied() === p.term ? checkIcon : copyIcon" size="xs" />
                  @if (copied() === p.term) {<span class="wc-dl__copied" aria-live="polite">{{ 'wc.descriptionList.copied' | transloco }}</span>}
                </button>
              }
            }
          </dd>
        </div>
      }
    </dl>
  `,
  styles: `
    :host { display: block; }
    .wc-dl__list { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--wc-space-4) var(--wc-space-6); margin: 0; }
    @media (min-width: 600px) {
      :host(.wc-dl--columns.wc-dl--cols-2) .wc-dl__list { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      :host(.wc-dl--columns.wc-dl--cols-3) .wc-dl__list,
      :host(.wc-dl--columns.wc-dl--cols-4) .wc-dl__list { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    }
    @media (min-width: 1024px) {
      :host(.wc-dl--columns.wc-dl--cols-3) .wc-dl__list { grid-template-columns: repeat(3, minmax(0, 1fr)); }
      :host(.wc-dl--columns.wc-dl--cols-4) .wc-dl__list { grid-template-columns: repeat(4, minmax(0, 1fr)); }
    }
    .wc-dl__pair { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
    .wc-dl__term { font: var(--wc-type-body-s-bold); color: var(--wc-color-text-secondary); }
    .wc-dl__value { display: flex; align-items: center; gap: var(--wc-space-2); min-width: 0; margin: 0; color: var(--color-body-m); overflow-wrap: anywhere; }
    .wc-dl__value.is-numeric { font-variant-numeric: var(--wc-numeric); }
    :host(.wc-dl--dense) .wc-dl__value { font: var(--wc-type-body-s); }
    :host(.wc-dl--dense) .wc-dl__list { gap: var(--wc-space-2) var(--wc-space-4); }
    :host(.wc-dl--inline) .wc-dl__list { gap: 0; }
    :host(.wc-dl--inline) .wc-dl__pair {
      display: grid; grid-template-columns: 40% minmax(0, 1fr); gap: var(--wc-space-3);
      align-items: baseline; padding: 8px 0; border-bottom: 1px solid var(--color-divider);
    }
    :host(.wc-dl--inline) .wc-dl__value.is-numeric { justify-content: flex-end; }
    .wc-dl__copy {
      display: inline-flex; align-items: center; gap: 4px; min-width: 24px; height: 24px; padding: 0 4px; border: 0;
      border-radius: var(--wc-radius-inner); background: none; color: var(--color-icon-action); cursor: pointer;
    }
    .wc-dl__copy:hover { background: var(--color-aurum-50); }
    .wc-dl__copied { font: var(--wc-type-body-s-bold); color: var(--color-status-success); }
    .wc-dl__action { padding: 0; border: 0; background: none; color: var(--color-text-link); font-weight: 700; cursor: pointer; }
  `,
})
export class WcDescriptionList {
  readonly pairs = input.required<WcPair[]>();
  readonly variant = input<'stacked' | 'columns' | 'inline' | 'dense'>('stacked');
  readonly columns = input<2 | 3 | 4>(2);
  /** Emitted when a masked value is revealed - the owner records the reveal in the audit log. */
  readonly reveal = output<WcPair>();

  protected readonly revealed = signal<Set<string>>(new Set());
  protected readonly copied = signal<string | null>(null);
  protected readonly copyIcon = LucideCopy;
  protected readonly checkIcon = LucideCheck;
  private readonly clipboard = inject(Clipboard);
  private readonly timers: ReturnType<typeof setTimeout>[] = [];

  constructor() {
    inject(DestroyRef).onDestroy(() => this.timers.forEach(clearTimeout));
  }

  protected text(p: WcPair): string {
    switch (p.kind) {
      case 'money':
        return formatMoney(p.value as number);
      case 'percent':
        return formatPercent(p.value as number);
      case 'date':
        return formatDate(p.value as Date | string);
      default:
        return String(p.value);
    }
  }

  protected copy(p: WcPair): void {
    this.clipboard.copy(this.text(p));
    this.copied.set(p.term);
    this.timers.push(setTimeout(() => this.copied.set(null), 2000));
  }

  protected show(p: WcPair): void {
    this.revealed.update((s) => new Set(s).add(p.term));
    this.reveal.emit(p);
    this.timers.push(
      setTimeout(() => {
        this.revealed.update((s) => {
          const n = new Set(s);
          n.delete(p.term);
          return n;
        });
      }, 30_000),
    );
  }
}
