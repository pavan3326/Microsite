import { ChangeDetectorRef, DestroyRef, Injectable, Pipe, PipeTransform, inject, signal } from '@angular/core';
import { filter } from 'rxjs';
import { TranslocoService } from '@jsverse/transloco';

/**
 * A text key rather than literal text: dotted lowerCamel segments, no spaces (same rule as `@wc/core`
 * `isTextKey`; wc-ui depends only on `@jsverse/transloco`, never on `@wc/core`).
 */
export function isWcTextKey(v: unknown): v is string {
  return typeof v === 'string' && /^[a-z][A-Za-z0-9]*(\.[A-Za-z0-9-]+)+$/.test(v);
}

/**
 * `{{ value | wcLabel }}`: translates `value` when it is a text key (`wc.recordHeader.details`),
 * otherwise shows it as given. For library inputs that may carry either a key or a feature's own text.
 */
/** Root bundle prefixes that are always loaded; any other first segment names a lazily loaded scope. */
const ROOT_PREFIXES = new Set(['common', 'wc', 'val', 'nav']);

/**
 * Tracks text loading for the library: a signal that ticks whenever a bundle finishes loading, and
 * on-demand loading of a key's scope bundle, so text resolved before its bundle arrived updates by itself.
 */
@Injectable({ providedIn: 'root' })
export class WcTextState {
  private readonly i18n = inject(TranslocoService);
  private readonly requested = new Set<string>();
  readonly version = signal(0);

  constructor() {
    this.i18n.events$
      .pipe(filter((e) => e.type === 'translationLoadSuccess'))
      .subscribe(() => this.version.update((v) => v + 1));
  }

  /** Translates a key; if its scope bundle has not been requested yet, requests it (the result then updates). */
  translate(key: string, params?: Record<string, unknown>): string {
    this.version();
    const text = this.i18n.translate(key, params);
    if (text === key) this.ensureScope(key);
    return text;
  }

  ensureScope(key: string): void {
    const scope = key.split('.')[0];
    if (ROOT_PREFIXES.has(scope)) return;
    const path = `${scope}/${this.i18n.getActiveLang()}`;
    if (this.requested.has(path)) return;
    this.requested.add(path);
    this.i18n.load(path).subscribe({ error: () => this.requested.delete(path) });
  }
}

/**
 * `{{ value | wcLabel }}`: translates `value` when it is a text key (`wc.recordHeader.details`),
 * otherwise shows it as given. For library inputs that may carry either a key or a feature's own text.
 * It redraws its view when a bundle finishes loading, so a key resolved too early never sticks.
 */
@Pipe({ name: 'wcLabel', pure: false })
export class WcLabelPipe implements PipeTransform {
  private readonly text = inject(WcTextState);
  private readonly cdr = inject(ChangeDetectorRef);

  constructor() {
    const sub = inject(TranslocoService)
      .events$.pipe(filter((e) => e.type === 'translationLoadSuccess'))
      .subscribe(() => this.cdr.markForCheck());
    inject(DestroyRef).onDestroy(() => sub.unsubscribe());
  }

  transform(value: string | null | undefined, params?: Record<string, unknown>): string {
    if (value === null || value === undefined) return '';
    return isWcTextKey(value) ? this.text.translate(value, params) : value;
  }
}
