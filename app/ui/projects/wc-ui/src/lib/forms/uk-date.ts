/**
 * Former name of `market-date.ts` (D-003). The typed-date rules are market-neutral (day first, as in both the
 * UK and India); these aliases keep existing imports working. New code imports from `market-date.ts`.
 */
export {
  WC_DATE_FORMATS as WC_UK_DATE_FORMATS,
  WcDateAdapter as WcUkDateAdapter,
  formatWcDateInput as formatUkDateInput,
  parseWcDate as parseUkDate,
} from './market-date';
