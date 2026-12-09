-- Deal Studio V201 (demo data): the sandbox mappings, developer key, playbooks, practice room and partner deal the
-- enablement and partner screens showed when they kept a JSON document (9 Dec 2026). Same references, text, numbers
-- and times, in the same order. Loaded only with the demo location.

INSERT INTO DS_ENB_SANDBOX_MAPPING (MAPPING_REF, SORT_NO, PRODUCT_LINE, FEATURE_NAME, FEATURE_FLAG, DEMO_PERSONA, DATA_PACK, MAX_DAYS, DAILY_COST_CAP_GBP, CHANGED_BY_NAME, CHANGED_AT, CREATED_BY) VALUES ('MAP-1', 1, 'iGCB / Wealth', 'Client Onboarding & Digital KYC', 'wealth.onboarding.v2', 'UK Private Banker + HNW Client', 'uk-hnw-synthetic-500', 45, 22, 'Sandbox Owner', TIMESTAMP '2027-01-09 10:00:00', 'SEED');
INSERT INTO DS_ENB_SANDBOX_MAPPING (MAPPING_REF, SORT_NO, PRODUCT_LINE, FEATURE_NAME, FEATURE_FLAG, DEMO_PERSONA, DATA_PACK, MAX_DAYS, DAILY_COST_CAP_GBP, CHANGED_BY_NAME, CHANGED_AT, CREATED_BY) VALUES ('MAP-2', 2, 'iGCB / Wealth', 'Automated Tax-Loss Harvesting', 'wealth.cgt.harvesting', 'Discretionary Portfolio Manager', 'uk-portfolios-multi-ccy', 30, 28, 'Sandbox Owner', TIMESTAMP '2027-01-09 10:30:00', 'SEED');

INSERT INTO DS_ENB_DEVELOPER_KEY (KEY_REF, SORT_NO, LABEL, KEY_PREFIX, SCOPE_TEXT, STATUS, ISSUED_BY_NAME, ISSUED_AT, EXPIRES_ON, CREATED_BY) VALUES ('KEY-1', 1, 'Ashcombe Integration Eval', 'sbx_live_84ac91ef02••••', 'sandbox:read sandbox:orders', 'active', 'Platform Ops', TIMESTAMP '2027-01-09 11:00:00', DATE '2027-02-28', 'SEED');

INSERT INTO DS_ENB_PLAYBOOK (PLAYBOOK_REF, SORT_NO, TITLE, KIND, PRODUCT_LINE, SUMMARY_TEXT, PUBLISHED_BY_NAME, PUBLISHED_AT, CREATED_BY) VALUES ('PLB-1', 1, 'UK Wealth Discovery Call Playbook', 'Playbook', 'iGCB / Wealth', 'Lead with adviser onboarding speed, UK data residency in eu-west-2, and live sandbox proof within 48 hours.', 'Enablement Team', TIMESTAMP '2027-01-08 09:00:00', 'SEED');
INSERT INTO DS_ENB_PLAYBOOK (PLAYBOOK_REF, SORT_NO, TITLE, KIND, PRODUCT_LINE, SUMMARY_TEXT, PUBLISHED_BY_NAME, PUBLISHED_AT, CREATED_BY) VALUES ('PLB-2', 2, 'Competing Against Legacy Core Suites', 'Battle Card', 'iGCB / Wealth', 'Highlight modular eMACH.ai deployment without rip-and-replace and transparent 18-week migration milestones.', 'Enablement Team', TIMESTAMP '2027-01-08 10:00:00', 'SEED');

INSERT INTO DS_ENB_PRACTICE_ROOM (PRACTICE_REF, SORT_NO, SCENARIO, FOCUS, PROSPECT_VISIBLE, OWNER_NAME, STATUS, OPENED_AT, CREATED_BY) VALUES ('PRC-1', 1, 'Private Bank CIO Security Deep-Dive', 'Residency & SOC 2 Objection Handling', 'N', 'Sam Okafor', 'active', TIMESTAMP '2027-01-09 13:00:00', 'SEED');

INSERT INTO DS_PTR_DEAL_REGISTRATION (DEAL_REF, SORT_NO, BANK_NAME, PARTNER_NAME, PRODUCT_LINE, ESTIMATED_VALUE_GBP, STATUS, CO_BRANDED_ROOM, REGISTERED_AT, REGISTERED_BY_ID, CREATED_BY) VALUES ('PTR-1', 1, 'Caledonian Private Wealth', 'Accenture UK FS', 'iGCB / Wealth', 620000, 'pending_approval', 'Pending approval', TIMESTAMP '2027-01-10 11:30:00', NULL, 'SEED');
