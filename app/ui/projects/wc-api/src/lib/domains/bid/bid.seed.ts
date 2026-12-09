import type { BidRecord, LineRecord } from './bid.records';
import { BID_EXTRA_LINES, BID_EXTRA_PEOPLE, BID_EXTRA_SECTIONS } from './bid-complete.seed.generated';
import { BID_LINE_RECORDS, BID_PEOPLE, BID_RECORD, BID_SCALE_RECORD, BID_SIGNOFF_RULES } from './bid.seed.generated';

/**
 * The first demo bid with the service's demo migration V160 applied (9 Dec 2026): the bank's RFP is fully imported,
 * every section's total is the lines it holds, and the sizing engineer and legal own a section each. The lines from the
 * workbench prototype stay generated (`bid.seed.generated.ts`); V160's rows come from `bid-complete.seed.generated.ts`.
 */
/** V162 (fix 16): answers name a release in plain words. The same three replacements as the migration. */
const RELEASE_WORDS: readonly (readonly [string, string])[] = [
  ['planned for release R27.1, due in June 2027', 'planned for our June 2027 release'],
  ['planned for release R27.2, due in September 2027', 'planned for our September 2027 release'],
  ['planned for release R27.3, due in December 2027', 'planned for our December 2027 release'],
];
const inWords = (text: string | null): string | null => (text == null ? text : RELEASE_WORDS.reduce((t, [a, b]) => t.split(a).join(b), text));

const LINES: readonly LineRecord[] = [...BID_LINE_RECORDS, ...BID_EXTRA_LINES].map((l) => ({ ...l, answer: inWords(l.answer) }));
const RECORD: BidRecord = {
  ...BID_RECORD,
  totalLines: LINES.length,
  team: [...BID_RECORD.team, ...BID_EXTRA_PEOPLE.map((p) => p.login)],
  sections: [...BID_RECORD.sections, ...BID_EXTRA_SECTIONS].map((s) => ({
    ...s,
    totalLines: LINES.filter((l) => l.sectionCode === s.code).length,
  })),
};

/**
 * The bid demo's clock and stored rows. The workbench prototype's calendar: Mon 11 Jan 2027, the bid due Fri 15 Jan
 * 17:00 GMT.
 */
export const BID_DEMO = {
  businessDate: '2027-01-11',
  now: '2027-01-11T09:00:00Z',
  bid: RECORD,
  scale: BID_SCALE_RECORD,
  lines: LINES,
  people: [...BID_PEOPLE, ...BID_EXTRA_PEOPLE],
  signoffRules: BID_SIGNOFF_RULES,
} as const;
