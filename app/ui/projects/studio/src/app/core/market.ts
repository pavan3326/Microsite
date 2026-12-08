import { WC_MARKET_UK, WcMarket } from '@wc/core';

/**
 * Deal Studio runs in the UK market in the demo: en-GB, Europe/London, GBP, as the sample bid is priced. The API base
 * path is Deal Studio's own: `/api/ds/v1`. Another market is one `wc*Market(...)` call here, with no screen changes.
 * Provided in `app.config.ts` with `provideWcMarket(APP_MARKET)`; the mock runtime and the specs use it too.
 */
export const APP_MARKET: WcMarket = { ...WC_MARKET_UK, apiBasePath: '/api/ds/v1', recordNoun: 'household' };
