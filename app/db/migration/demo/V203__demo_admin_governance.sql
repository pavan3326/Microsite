-- Deal Studio V203 (demo data): the records the admin governance console showed when it kept a JSON document
-- (9 Dec 2026). Same references, text and times, in the same order. Loaded only with the demo location.

INSERT INTO DS_ADMG_ROLE_GRANT (GRANT_REF, SORT_NO, LOGIN, DISPLAY_NAME, ROLE_CODE, SCOPE_TEXT, STATUS, LAST_REVIEWED_BY_NAME, LAST_REVIEWED_AT, CREATED_BY) VALUES ('GRT-1', 1, 'sam.okafor', 'Sam Okafor', 'SEL', 'WEALTH / UK', 'active', 'Security Gov', TIMESTAMP '2027-01-05 10:00:00', 'SEED');
INSERT INTO DS_ADMG_ROLE_GRANT (GRANT_REF, SORT_NO, LOGIN, DISPLAY_NAME, ROLE_CODE, SCOPE_TEXT, STATUS, CREATED_BY) VALUES ('GRT-2', 2, 'asha.rao', 'Asha Rao', 'FNL', 'WEALTH / UK', 'active', 'SEED');
INSERT INTO DS_ADMG_ROLE_GRANT (GRANT_REF, SORT_NO, LOGIN, DISPLAY_NAME, ROLE_CODE, SCOPE_TEXT, STATUS, CREATED_BY) VALUES ('GRT-3', 3, 'sofia.costa', 'Sofia Costa', 'COM', 'WEALTH / UK', 'active', 'SEED');

INSERT INTO DS_ADMG_OWNER_GROUP (OWNER_GROUP_REF, SORT_NO, PRODUCT_LINE, PLA_NAME, CED_NAME, PLP_NAME, CMO_NAME, SBO_NAME, CREATED_BY) VALUES ('OWN-1', 1, 'iGCB / Wealth', 'Platform Admin', 'Elena Novak', 'Daniel Mensah', 'Sofia Costa', 'Vikram Desai', 'SEED');

INSERT INTO DS_ADMG_LIST_VALUE (LIST_VALUE_REF, SORT_NO, LIST_CODE, SCOPE_TEXT, VALUE_TEXT, STATUS, UPDATED_BY_NAME, CREATED_BY) VALUES ('LOV-1', 1, 'PURSUIT_STAGE', 'Global', 'P3 — Proposal & Commercial', 'active', 'Sales Ops', 'SEED');
INSERT INTO DS_ADMG_LIST_VALUE (LIST_VALUE_REF, SORT_NO, LIST_CODE, SCOPE_TEXT, VALUE_TEXT, STATUS, UPDATED_BY_NAME, CREATED_BY) VALUES ('LOV-2', 2, 'OUTCOME_REASON', 'UK', 'Regulatory Residency Fit', 'active', 'Sales Ops', 'SEED');

INSERT INTO DS_ADMG_APPROVAL_CHAIN (CHAIN_REF, SORT_NO, CHAIN_NAME, TRIGGER_RULE, STEPS_TEXT, SOD_CHECKED, UPDATED_BY_NAME, CREATED_BY) VALUES ('CHN-1', 1, 'Standard Commercial Discount', 'Discount > 5% and <= 12%', 'COM -> BUH', 'Y', 'Platform Admin', 'SEED');
INSERT INTO DS_ADMG_APPROVAL_CHAIN (CHAIN_REF, SORT_NO, CHAIN_NAME, TRIGGER_RULE, STEPS_TEXT, SOD_CHECKED, UPDATED_BY_NAME, CREATED_BY) VALUES ('CHN-2', 2, 'Executive Discount & Margin Floor', 'Discount > 12% or Margin < 28%', 'COM -> BUH -> FAP', 'Y', 'Platform Admin', 'SEED');

INSERT INTO DS_ADMG_TERM (TERM_REF, SORT_NO, LANGUAGE_CODE, TERM_KEY, TERM_TEXT, PRODUCT_LINE, CREATED_BY) VALUES ('TRM-1', 1, 'en-GB', 'microsite', 'Deal Room', 'iGCB / Wealth', 'SEED');
INSERT INTO DS_ADMG_TERM (TERM_REF, SORT_NO, LANGUAGE_CODE, TERM_KEY, TERM_TEXT, PRODUCT_LINE, CREATED_BY) VALUES ('TRM-2', 2, 'en-GB', 'internal_team', 'Intellect Pursuit Team', 'Global', 'SEED');

INSERT INTO DS_ADMG_MESSAGE_TEMPLATE (TEMPLATE_REF, SORT_NO, TEMPLATE_NAME, CHANNEL, SUBJECT_TEXT, BODY_TEXT, UPDATED_BY_NAME, CREATED_BY) VALUES ('NTF-1', 1, 'Buyer Deal Room Invite', 'Email', 'Your Intellect Deal Room for {{bankName}} is ready', 'Hello {{buyerName}}, explore your tailored journeys, features, and hosting model.', 'Marketing Ops', 'SEED');

INSERT INTO DS_ADMG_CONNECTED_SYSTEM (SYSTEM_REF, SORT_NO, SYSTEM_NAME, DIRECTION, STATUS, LAST_SYNC_AT, ERROR_COUNT, CREATED_BY) VALUES ('INT-1', 1, 'Salesforce CRM', 'Bi-directional', 'healthy', TIMESTAMP '2027-01-11 08:45:00', 0, 'SEED');
INSERT INTO DS_ADMG_CONNECTED_SYSTEM (SYSTEM_REF, SORT_NO, SYSTEM_NAME, DIRECTION, STATUS, LAST_SYNC_AT, ERROR_COUNT, CREATED_BY) VALUES ('INT-2', 2, 'Corporate OIDC / Okta', 'Inbound', 'healthy', TIMESTAMP '2027-01-11 08:55:00', 0, 'SEED');

INSERT INTO DS_ADMG_CONFIG_RELEASE (RELEASE_REF, SORT_NO, RELEASE_TAG, SUMMARY_TEXT, IMPACTED_AREAS, STATUS, APPROVED_BY_NAME, PROMOTED_BY_NAME, CREATED_BY) VALUES ('REL-1', 1, 'CFG-2027.01', 'Initial UK Wealth discount guardrails and 8-part bid kit policy', 'Commercial & Bid Workbench', 'promoted', 'Security Gov', 'Platform Admin', 'SEED');

INSERT INTO DS_ADMG_RESPONSE_SCALE (SCALE_REF, SORT_NO, BANK_NAME, CODES_TEXT, COMMERCIAL_RULE, MONEY_CONFIRMED, CONFIRMED_BY_NAME, CREATED_BY) VALUES ('SCL-1', 1, 'Ashcombe & Hale UK', 'S=Standard, C=Configure, E=Extend, R=Roadmap, N=Not Supported', 'E & R require priced day estimate and Product sign-off', 'Y', 'Sofia Costa', 'SEED');

INSERT INTO DS_ADMG_PRODUCT_LINE (LINE_REF, SORT_NO, LINE_CODE, LINE_NAME, REGIONS_TEXT, OPPORTUNITY_TYPES, STATUS, CREATED_BY) VALUES ('PL-1', 1, 'EMACH_WEALTH', 'iGCB / Wealth', 'UK, ME, APAC', 'New Logo, Existing Account', 'active', 'SEED');
INSERT INTO DS_ADMG_PRODUCT_LINE (LINE_REF, SORT_NO, LINE_CODE, LINE_NAME, REGIONS_TEXT, OPPORTUNITY_TYPES, STATUS, CREATED_BY) VALUES ('PL-2', 2, 'IGTB_LIQUIDITY', 'iGTB / Corporate Liquidity', 'UK, EU, US', 'New Logo, Expansion', 'active', 'SEED');
