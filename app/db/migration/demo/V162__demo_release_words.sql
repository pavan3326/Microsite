-- Deal Studio demo, slice-1 fix 16 (9 Dec 2026): answers name a release in plain words, the way the bank reads them.
-- "planned for release R27.1, due in June 2027" becomes "planned for our June 2027 release". The stand-in applies the
-- same three replacements in wc-api domains/bid/bid.seed.ts (RELEASE_WORDS), so parity stays at 0 differences.
UPDATE DS_BID_REQUIREMENT_LINE SET ANSWER_TEXT = REPLACE(ANSWER_TEXT, 'planned for release R27.1, due in June 2027', 'planned for our June 2027 release') WHERE ANSWER_TEXT LIKE '%planned for release R27.1, due in June 2027%';
UPDATE DS_BID_REQUIREMENT_LINE SET ANSWER_TEXT = REPLACE(ANSWER_TEXT, 'planned for release R27.2, due in September 2027', 'planned for our September 2027 release') WHERE ANSWER_TEXT LIKE '%planned for release R27.2, due in September 2027%';
UPDATE DS_BID_REQUIREMENT_LINE SET ANSWER_TEXT = REPLACE(ANSWER_TEXT, 'planned for release R27.3, due in December 2027', 'planned for our December 2027 release') WHERE ANSWER_TEXT LIKE '%planned for release R27.3, due in December 2027%';
