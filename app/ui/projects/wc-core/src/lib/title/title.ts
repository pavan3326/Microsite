import { InjectionToken, Injectable, computed, effect, inject, signal } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { ActivatedRouteSnapshot, RouterStateSnapshot, TitleStrategy } from '@angular/router';
import { TranslocoService } from '@jsverse/transloco';
import { isTextKey } from '../i18n/i18n';
import { WC_MARKET } from '../market/market';

export const WC_PRODUCT_NAME = 'WealthConnect';

/**
 * The product name at the end of the document title: literal text or a text key. Default WealthConnect;
 * each eMACH PMS application provides its own (6 Oct 2026).
 */
export const WC_PRODUCT = new InjectionToken<string>('WC_PRODUCT', { providedIn: 'root', factory: () => WC_PRODUCT_NAME });
const SEPARATOR = ' – ';

/** Route data every page carries (Engineering Guide §2). */
export interface WcRouteData {
  readonly title?: string;
  readonly breadcrumb?: string;
  readonly screenId?: string;
}

/**
 * Document title "{Page} – {Record} – WealthConnect", prefixed "Error: " while an error summary is
 * shown (04 NV-01). The page part comes from route data; record pages call `setRecord()` once the
 * record name is known; forms call `setError()`.
 */
@Injectable({ providedIn: 'root' })
export class WcTitleService {
  private readonly title = inject(Title);
  private readonly product = inject(WC_PRODUCT);
  /** Only a key needs the text service; the literal default leaves WealthConnect's behaviour unchanged. */
  private readonly text = isTextKey(this.product) ? inject(TranslocoService, { optional: true }) : null;
  private readonly page = signal<string>('');
  private readonly record = signal<string | null>(null);
  private readonly error = signal(false);
  private readonly announceSeq = signal(0);
  /** Ticks when a text bundle arrives, so a product name that is a key resolves once and is never asked for early. */
  private readonly textLoads = signal(0);

  readonly pageTitle = this.page.asReadonly();
  readonly recordName = this.record.asReadonly();

  readonly documentTitle = computed(() => {
    this.textLoads();
    // Before the root bundle has loaded there is no product name yet: asking would log a missing key at boot.
    // (A scope bundle can arrive first, so the test is the key itself, flat or nested, not "anything loaded".)
    const bundle: unknown = this.text?.getTranslation(this.text.getActiveLang()) ?? {};
    const at = (o: unknown, k: string): unknown => (o && typeof o === 'object' ? (o as Record<string, unknown>)[k] : undefined);
    const loaded = at(bundle, this.product) !== undefined || this.product.split('.').reduce(at, bundle) !== undefined;
    const product = this.text ? (loaded ? this.text.translate(this.product) : '') : this.product;
    const parts = [this.page(), this.record(), product].filter((p): p is string => !!p);
    // A record page whose H1 is the record name ("Birch account") would repeat itself.
    const unique = parts.filter((p, i) => parts.indexOf(p) === i);
    return (this.error() ? 'Error: ' : '') + unique.join(SEPARATOR);
  });

  /** The polite live-region text after a route change: "Client book, page loaded" (03 B1.1). */
  readonly announcement = computed(() => {
    this.announceSeq();
    const page = this.page();
    return page ? `${page}, page loaded` : '';
  });

  constructor() {
    effect(() => this.title.setTitle(this.documentTitle()));
    this.text?.events$.subscribe((e) => e.type === 'translationLoadSuccess' && this.textLoads.update((n) => n + 1));
  }

  setPage(page: string): void {
    this.page.set(page);
    this.error.set(false);
    this.announceSeq.update((n) => n + 1);
  }

  setRecord(name: string | null): void {
    this.record.set(name);
  }

  setError(hasError: boolean): void {
    this.error.set(hasError);
  }
}

/** Router integration: every navigation sets the page part and clears the record part. */
@Injectable()
export class WcTitleStrategy extends TitleStrategy {
  private readonly titles = inject(WcTitleService);
  private readonly text = inject(TranslocoService, { optional: true });
  private readonly market = inject(WC_MARKET);

  override updateTitle(snapshot: RouterStateSnapshot): void {
    const page = this.buildTitle(snapshot) ?? deepestData(snapshot.root, 'title') ?? '';
    // The record route parameter follows the market's record noun (D-003): `householdId` (UK default), `clientId` (PMS).
    const recordStillOpen = deepestParam(snapshot.root, `${this.market.recordNoun}Id`) ?? deepestParam(snapshot.root, 'caseId');
    if (!recordStillOpen) {
      this.titles.setRecord(null);
    }
    this.titles.setPage(isTextKey(page) && this.text ? this.text.translate(page) : page);
  }
}

function deepestData(route: ActivatedRouteSnapshot, key: keyof WcRouteData): string | undefined {
  let value: string | undefined;
  let current: ActivatedRouteSnapshot | null = route;
  while (current) {
    const v = current.data[key];
    if (typeof v === 'string') value = v;
    current = current.firstChild;
  }
  return value;
}

function deepestParam(route: ActivatedRouteSnapshot, key: string): string | undefined {
  let value: string | undefined;
  let current: ActivatedRouteSnapshot | null = route;
  while (current) {
    const v = current.paramMap.get(key);
    if (v) value = v;
    current = current.firstChild;
  }
  return value;
}
