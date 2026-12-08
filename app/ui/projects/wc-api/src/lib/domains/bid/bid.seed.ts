import { BID_LINE_RECORDS, BID_PEOPLE, BID_RECORD, BID_SCALE_RECORD, BID_SIGNOFF_RULES } from './bid.seed.generated';

/**
 * The bid demo's clock and stored rows. The workbench prototype's calendar: Mon 11 Jan 2027, the bid due Fri 15 Jan
 * 17:00 GMT. The rows are generated (`bid.seed.generated.ts`, `tools/gen-bid-seed.mjs`) from the same prototype file
 * as the API's demo migration.
 */
export const BID_DEMO = {
  businessDate: '2027-01-11',
  now: '2027-01-11T09:00:00Z',
  bid: BID_RECORD,
  scale: BID_SCALE_RECORD,
  lines: BID_LINE_RECORDS,
  people: BID_PEOPLE,
  signoffRules: BID_SIGNOFF_RULES,
} as const;
