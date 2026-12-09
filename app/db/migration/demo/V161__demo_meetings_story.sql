-- Deal Studio V161 (demo data): the demo meetings tell the same story as the bid plan (slice 1 review, 9 Dec 2026).
-- Written by hand to match app/db/tools/generate_seed.py DEMO_MEETINGS, which the stand-in's meeting seed is generated
-- from (ui tools/gen-meeting-seed.py). Change both together.
-- 1. The kick-off decision names the owners the plan holds (it said "Section C goes to Daniel"; the plan gives C to Asha).
-- 2. The integration action names section E, where integration lives (it said section B, portfolio management).
-- 3. A solution review held on 8 Jan 2027 with no minutes yet, so the minutes reader can be shown on a real meeting.

UPDATE DS_MTG_DECISION
   SET DECISION_TEXT = 'Sections A to D go to Asha, E and F to Li Wei, sizing to Kenji and the legal terms to Clara.',
       REASON_TEXT = 'Each lead owns the sections in their own field.'
 WHERE BID_ID = (SELECT BID_ID FROM DS_BID_BID WHERE BID_REF = 'BID-2027-001')
   AND DECISION_TEXT = 'Section C goes to Daniel, with Asha as backup.';

UPDATE DS_MTG_ACTION
   SET ACTION_TEXT = 'Draft the integration answers in section E.'
 WHERE BID_ID = (SELECT BID_ID FROM DS_BID_BID WHERE BID_REF = 'BID-2027-001')
   AND ACTION_TEXT = 'Draft the integration answers in section B.';

INSERT INTO DS_MTG_MEETING (BID_ID, MEETING_TYPE, TITLE, MEETING_AT, VISIBILITY, SUMMARY_TEXT, PRICE_POINTS, STATUS, CONFIRMED_VERSION, RECORDED_BY_ID, BU_CODE, SCOPE_VALUE, CREATED_BY)
SELECT (SELECT BID_ID FROM DS_BID_BID WHERE BID_REF = 'BID-2027-001'), 'SOLUTION_REVIEW', 'Solution review', TIMESTAMP '2027-01-08 14:00:00', 'DEAL_TEAM', NULL, NULL, 'RECORDED', 0,
       (SELECT USER_ID FROM DS_IAM_USER WHERE LOGIN = 'asha.rao'), 'WEALTH', 'EMACH_WEALTH', 'SEED' FROM DUAL;
INSERT INTO DS_MTG_ATTENDEE (MEETING_ID, USER_ID, ADDED_BY) SELECT (SELECT MEETING_ID FROM DS_MTG_MEETING WHERE BID_ID = (SELECT BID_ID FROM DS_BID_BID WHERE BID_REF = 'BID-2027-001') AND TITLE = 'Solution review' AND MEETING_AT = TIMESTAMP '2027-01-08 14:00:00'), (SELECT USER_ID FROM DS_IAM_USER WHERE LOGIN = 'asha.rao'), 'SEED' FROM DUAL;
INSERT INTO DS_MTG_ATTENDEE (MEETING_ID, USER_ID, ADDED_BY) SELECT (SELECT MEETING_ID FROM DS_MTG_MEETING WHERE BID_ID = (SELECT BID_ID FROM DS_BID_BID WHERE BID_REF = 'BID-2027-001') AND TITLE = 'Solution review' AND MEETING_AT = TIMESTAMP '2027-01-08 14:00:00'), (SELECT USER_ID FROM DS_IAM_USER WHERE LOGIN = 'li.wei'), 'SEED' FROM DUAL;
INSERT INTO DS_MTG_ATTENDEE (MEETING_ID, USER_ID, ADDED_BY) SELECT (SELECT MEETING_ID FROM DS_MTG_MEETING WHERE BID_ID = (SELECT BID_ID FROM DS_BID_BID WHERE BID_REF = 'BID-2027-001') AND TITLE = 'Solution review' AND MEETING_AT = TIMESTAMP '2027-01-08 14:00:00'), (SELECT USER_ID FROM DS_IAM_USER WHERE LOGIN = 'kenji.sato'), 'SEED' FROM DUAL;
INSERT INTO DS_MTG_ATTENDEE (MEETING_ID, USER_ID, ADDED_BY) SELECT (SELECT MEETING_ID FROM DS_MTG_MEETING WHERE BID_ID = (SELECT BID_ID FROM DS_BID_BID WHERE BID_REF = 'BID-2027-001') AND TITLE = 'Solution review' AND MEETING_AT = TIMESTAMP '2027-01-08 14:00:00'), (SELECT USER_ID FROM DS_IAM_USER WHERE LOGIN = 'daniel.mensah'), 'SEED' FROM DUAL;
