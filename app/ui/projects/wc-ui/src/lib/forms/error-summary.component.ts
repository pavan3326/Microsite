import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { AbstractControl, FormArray, FormGroup } from '@angular/forms';
import { Subscription } from 'rxjs';
import { WC_ERROR_MESSAGES, WcErrorMessages, resolveErrorMessage, wcMissingVerb } from './error-messages';

export interface WcSummaryError {
  name: string;
  message: string;
}

/**
 * B7.3 Error summary (GOV.UK pattern). After a failed submit it lists every field error in field
 * order with the same words as the inline message (ER-03), takes focus, and prefixes the page title
 * with "Error: ". Each link focuses its field (the first option for radio groups). It shrinks as
 * errors are fixed and disappears when none remain (focus is then not moved).
 */
@Component({
  selector: 'wc-error-summary',
  imports: [TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'wc-error-summary',
    '[attr.tabindex]': '-1',
    '[attr.role]': 'errors().length ? "alert" : null',
    '[attr.aria-labelledby]': 'errors().length ? headingId : null',
    '[hidden]': '!errors().length',
  },
  template: `
    @if (errors().length) {
      <h2 class="wc-error-summary__title" [id]="headingId">{{ 'wc.errorSummary.title' | transloco }}</h2>
      <ul class="wc-error-summary__list">
        @for (e of errors(); track e.name) {
          <li><a [href]="'#' + e.name" (click)="goTo($event, e.name)">{{ e.message }}</a></li>
        }
      </ul>
    }
  `,
  styles: `
    :host {
      display: block;
      padding: 16px 20px;
      border: 4px solid var(--color-error-600);
      border-radius: var(--wc-radius-control);
      background: var(--color-container);
    }
    :host([hidden]) { display: none; }
    :host(:focus-visible) { outline-offset: 3px; }
    .wc-error-summary__title { font: var(--wc-type-sh2); color: var(--color-heading); margin-bottom: var(--wc-space-3); }
    .wc-error-summary__list { margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: var(--wc-space-2); }
    a { color: var(--color-error-600); font-weight: 700; text-decoration: underline; text-underline-offset: 2px; }
    a:hover { color: var(--color-error-700); }
  `,
})
export class WcErrorSummary {
  readonly form = input.required<FormGroup>();
  /** Visible labels by control name, for the default wording ("Enter date of birth"). */
  readonly labels = input<Record<string, string>>({});
  /** Per-control wording overrides, the same maps passed to each wc-field. */
  readonly messages = input<Record<string, WcErrorMessages>>({});
  readonly submitted = input<boolean>(false);
  /** Page title restored when errors clear (defaults to the title at first show). */
  readonly pageTitle = input<string>('');

  protected readonly headingId = `wc-error-summary-${Math.random().toString(36).slice(2, 8)}`;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly doc = inject(DOCUMENT);
  private readonly registry = inject(WC_ERROR_MESSAGES, { optional: true });
  private readonly i18n = inject(TranslocoService);
  private readonly tick = signal(0);
  private baseTitle = '';

  readonly errors = computed<WcSummaryError[]>(() => {
    this.tick();
    if (!this.submitted()) {
      return [];
    }
    const out: WcSummaryError[] = [];
    const t = (k: string, p?: Record<string, unknown>) => this.i18n.translate(k, p);
    // Walk nested FormGroups and FormArrays in field order; a group's own (cross-field) error is listed
    // before its children's. Names are dotted paths ("address.postcode"); labels and messages are looked
    // up by path, then by the control's own name.
    const walk = (control: AbstractControl, path: string, leaf: string) => {
      if (path && control.invalid && control.errors && !control.disabled) {
        const label = this.labels()[path] ?? this.labels()[leaf] ?? leaf;
        const overrides = this.messages()[path] ?? this.messages()[leaf] ?? {};
        out.push({ name: path, message: resolveErrorMessage(control.errors, label, overrides, this.registry, wcMissingVerb(control), t) });
      }
      if (control instanceof FormGroup || control instanceof FormArray) {
        for (const [name, child] of Object.entries(control.controls) as [string, AbstractControl][]) {
          walk(child, path ? `${path}.${name}` : name, name);
        }
      }
    };
    walk(this.form(), '', '');
    return out;
  });

  constructor() {
    let sub: Subscription | undefined;
    effect(() => {
      const f = this.form();
      untracked(() => {
        sub?.unsubscribe();
        sub = f.events.subscribe(() => this.tick.update((n) => n + 1));
      });
    });
    inject(DestroyRef).onDestroy(() => {
      sub?.unsubscribe();
      if (this.baseTitle) {
        this.doc.title = this.baseTitle;
      }
    });

    let wasShown = false;
    effect(() => {
      const shown = this.errors().length > 0;
      untracked(() => {
        if (shown) {
          const prefix = this.i18n.translate('wc.errorSummary.pageTitle', { title: '' });
          const current = this.doc.title.startsWith(prefix) ? this.doc.title.slice(prefix.length) : this.doc.title;
          this.baseTitle = this.baseTitle || this.pageTitle() || current;
          this.doc.title = this.i18n.translate('wc.errorSummary.pageTitle', { title: this.baseTitle });
        } else if (wasShown && this.baseTitle) {
          this.doc.title = this.baseTitle;
        }
        wasShown = shown;
      });
    });
  }

  /** Call from the submit handler after a failed submit. */
  focus(): void {
    this.tick.update((n) => n + 1);
    setTimeout(() => this.host.nativeElement.focus());
  }

  protected goTo(event: Event, name: string): void {
    event.preventDefault();
    const target = this.findTarget(name);
    target?.focus();
    target?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }

  /**
   * The focusable element for a control path: walk `formGroupName` / `formArrayName` containers for the
   * dotted path, then the control holder; inside a holder, the first input (the first option of a radio
   * or checkbox group), combobox or tab stop.
   */
  private findTarget(name: string): HTMLElement | null {
    const form = this.host.nativeElement.closest('form');
    const parts = name.split('.');
    const leaf = parts.pop() as string;
    let scope: ParentNode = form ?? this.doc;
    for (const part of parts) {
      const next = scope.querySelector<HTMLElement>(`[formgroupname="${part}"], [formarrayname="${part}"]`);
      if (!next) {
        break;
      }
      scope = next;
    }
    const holder =
      scope.querySelector<HTMLElement>(`[formcontrolname="${leaf}"], [formgroupname="${leaf}"], [formarrayname="${leaf}"], [name="${leaf}"]`) ??
      (form ?? this.doc).querySelector<HTMLElement>(`[name="${name}"]`);
    if (holder?.matches('input, textarea, select')) {
      return holder;
    }
    return holder?.querySelector<HTMLElement>('input:not([type=hidden]):not([disabled]), textarea, [role="combobox"], [tabindex="0"], button:not([disabled])') ?? null;
  }
}
