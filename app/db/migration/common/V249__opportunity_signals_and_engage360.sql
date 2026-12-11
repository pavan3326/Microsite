-- Symphony v8 (Intellect Engage360): Pre-RFP Opportunity Discovery Signals (Slide 9).
-- Human-in-the-loop Observe -> Connect -> Validate -> Act lifecycle. No automatic outreach.
CREATE TABLE DS_OPP_SIGNAL (
    SIGNAL_ID          VARCHAR2(40)  PRIMARY KEY,
    ORG_ID             NUMBER(18),
    ORG_NAME           VARCHAR2(200) NOT NULL,
    SIGNAL_CATEGORY    VARCHAR2(40)  NOT NULL,
    HEADLINE           VARCHAR2(260) NOT NULL,
    EVIDENCE_SUMMARY   VARCHAR2(1200) NOT NULL,
    SOURCE_CITATION    VARCHAR2(260) NOT NULL,
    SOURCE_URL         VARCHAR2(500),
    MATCHED_PRODUCTS   VARCHAR2(400) NOT NULL,
    CONFIDENCE_BAND    VARCHAR2(20)  DEFAULT 'MEDIUM' NOT NULL,
    UNCERTAINTY_NOTE   VARCHAR2(500),
    STATUS             VARCHAR2(20)  DEFAULT 'OBSERVED' NOT NULL,
    VALIDATED_BY       VARCHAR2(120),
    VALIDATED_AT       TIMESTAMP,
    VALIDATION_NOTE    VARCHAR2(500),
    CONVERTED_OPP_REF  VARCHAR2(60),
    CREATED_AT         TIMESTAMP     DEFAULT CURRENT_TIMESTAMP NOT NULL
);

INSERT INTO DS_OPP_SIGNAL (
    SIGNAL_ID, ORG_ID, ORG_NAME, SIGNAL_CATEGORY, HEADLINE, EVIDENCE_SUMMARY,
    SOURCE_CITATION, SOURCE_URL, MATCHED_PRODUCTS, CONFIDENCE_BAND, UNCERTAINTY_NOTE, STATUS
) VALUES (
    'SIG-2026-001', 1001, 'Bank Danamon Indonesia', 'STRATEGY',
    'Affluent wealth digital onboarding & RM advisory expansion announced in FY26 investor briefing',
    'Annual strategy update highlights a 35% target increase in mass-affluent AUM and unification of relationship manager advisory desks across Jakarta and Surabaya.',
    'FY26 Annual Investor Briefing · p.18', 'https://www.danamon.co.id/investor-relations',
    'WealthForce.ai, Digital Investment, RM Advisory', 'HIGH',
    'Budget timing for external platform RFP not yet formally confirmed; validate with Head of Wealth.', 'OBSERVED'
);

INSERT INTO DS_OPP_SIGNAL (
    SIGNAL_ID, ORG_ID, ORG_NAME, SIGNAL_CATEGORY, HEADLINE, EVIDENCE_SUMMARY,
    SOURCE_CITATION, SOURCE_URL, MATCHED_PRODUCTS, CONFIDENCE_BAND, UNCERTAINTY_NOTE, STATUS
) VALUES (
    'SIG-2026-002', 1001, 'Bank Danamon Indonesia', 'REGULATION',
    'OJK real-time suitability & cross-border KYC disclosure rules taking effect Q3 2027',
    'Updated regulatory circular mandates automated pre-trade suitability logs and unified audit trails for all wealth and corporate treasury products.',
    'OJK Regulatory Circular POJK-2026-14', 'https://www.ojk.go.id',
    'WealthForce.ai Compliance, Core Treasury', 'HIGH',
    'Internal compliance team may evaluate tactical patch vs full platform replacement.', 'VALIDATED'
);

INSERT INTO DS_OPP_SIGNAL (
    SIGNAL_ID, ORG_ID, ORG_NAME, SIGNAL_CATEGORY, HEADLINE, EVIDENCE_SUMMARY,
    SOURCE_CITATION, SOURCE_URL, MATCHED_PRODUCTS, CONFIDENCE_BAND, UNCERTAINTY_NOTE, STATUS
) VALUES (
    'SIG-2026-003', 1002, 'Ashcombe & Hale Private Bank', 'TECHNOLOGY',
    'Legacy portfolio accounting platform approaching end-of-support window in late 2027',
    'CTO keynote at UK Private Banking Forum noted migration away from monolithic batch valuations toward real-time cloud-native portfolio engines.',
    'UK Private Banking Forum Keynote · Oct 2026', 'https://ukprivatebankingforum.example',
    'Intellect Wealth Core, Real-Time Portfolio Engine', 'MEDIUM',
    'Confirm whether custody integration is in Phase 1 or Phase 2 scope.', 'OBSERVED'
);

INSERT INTO DS_OPP_SIGNAL (
    SIGNAL_ID, ORG_ID, ORG_NAME, SIGNAL_CATEGORY, HEADLINE, EVIDENCE_SUMMARY,
    SOURCE_CITATION, SOURCE_URL, MATCHED_PRODUCTS, CONFIDENCE_BAND, UNCERTAINTY_NOTE, STATUS
) VALUES (
    'SIG-2026-004', NULL, 'Nordic Merchant Bank', 'LEADERSHIP',
    'Newly appointed Chief Digital Officer previously led composable banking rollout',
    'Executive appointment announcement emphasizes API-first corporate liquidity and embedded SME onboarding across four Nordic markets.',
    'Nordic Banking Press Release · Nov 2026', 'https://nordicmerchant.example/news',
    'eMACH.ai Digital Banking, Corporate Liquidity', 'MEDIUM',
    'Early relationship stage — no active opportunity or prior executive contact yet.', 'OBSERVED'
);
