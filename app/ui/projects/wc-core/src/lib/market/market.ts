/*
 * The market configuration (D-003), re-exported for applications and the other libraries: locale, time zone,
 * currency, digit grouping, short form, financial year, API base path and record noun.
 *
 * It is defined in `@wc/ui/lib/format/market` because @wc/ui never imports @wc/core and its formatters read
 * it; @wc/core is where platform providers live, so applications write
 *   provideWcMarket(wcIndiaMarket({ apiBasePath: '/api/pms/v1', recordNoun: 'client' }))
 * next to `provideWcCore(environment)`. Provide nothing and the UK library default applies.
 */
import { wcMarket } from '@wc/ui/lib/format/market';

export {
  WC_MARKET,
  WC_MARKET_UK,
  provideWcMarket,
  resetWcMarket,
  setWcMarket,
  wcFinancialYear,
  wcIndiaMarket,
  wcMarket,
  wcMinorUnits,
  wcUaeMarket,
  WC_MINOR_UNITS,
} from '@wc/ui/lib/format/market';
export type { WcFinancialYear, WcMarket } from '@wc/ui/lib/format/market';

/** The API base path in force (`/api/uk/v1` by default, `/api/pms/v1` in the PMS apps). */
export function wcApiBasePath(): string {
  return wcMarket().apiBasePath;
}
