/*
 * Isolated @wc/ui harness: renders <wc-gallery> (or the record-frame test page at #record-long /
 * #record-short) without an application, so the design system can be viewed, tested and
 * screenshotted even when feature code elsewhere does not compile.
 * Run from this folder: npx ng serve   (http://localhost:4312)
 * `?market=in` renders it in the India market (D-003: en-IN, Asia/Kolkata, ₹ with lakh / crore); the default
 * is the library's UK market. The UI text is the PMS Workspace root bundle (the library's `wc.*` keys).
 */
import { ChangeDetectionStrategy, Component, Injectable, provideZonelessChangeDetection } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { WcGallery } from '../../src/lib/gallery/gallery.component';
import { WcRecordHarness } from './record-harness';
import { Translation, TranslocoLoader, provideTransloco } from '@jsverse/transloco';
import { provideWcMarket, wcIndiaMarket } from '../../src/lib/format/market';
import rootBundle from '../../../studio/public/i18n/en-GB.json';

@Component({
  selector: 'wc-harness-root',
  imports: [WcGallery, WcRecordHarness],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @switch (view) {
      @case ('#record-long') { <wc-record-harness /> }
      @case ('#record-short') { <wc-record-harness [short]="true" /> }
      @default { <wc-gallery /> }
    }
  `,
})
class HarnessRoot {
  protected readonly view = location.hash;
}

const india = new URLSearchParams(location.search).get('market') === 'in';

/** The library's text (`wc.*`) from the PMS Workspace root bundle, so components show words, not keys. */
@Injectable({ providedIn: 'root' })
class HarnessText implements TranslocoLoader {
  getTranslation(): Promise<Translation> {
    return Promise.resolve(rootBundle as Translation);
  }
}

bootstrapApplication(HarnessRoot, {
  providers: [
    provideZonelessChangeDetection(),
    provideRouter([]),
    provideTransloco({
      config: { availableLangs: ['en-GB'], defaultLang: 'en-GB', reRenderOnLangChange: false },
      loader: HarnessText,
    }),
    ...(india ? [provideWcMarket(wcIndiaMarket({ apiBasePath: '/api/pms/v1', recordNoun: 'client' }))] : []),
  ],
}).catch((err: unknown) => console.error(err));
