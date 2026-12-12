-- Engage360 V264: provenance columns for the AI use cases A08 (multi-product fitment), A09 (cited response
-- synthesis), A11 (client collateral draft), A12 (engagement intelligence) and A13 (outcome learning &
-- handover), built on the V260 use-case framework (branch feat/ai-usecases-delivery, 12-Dec-2026).
-- V264-V266 are this branch's share of the V260-V269 range reserved for the AI use-case work.
--
-- Why (Digital Experts spec v0.2):
--   * section 02 output envelope "evidence[] (source_id, version, locator ...)" and BR-03 "validate result schema
--     and source references": every fitment row now records the run that produced it, the requirement row it
--     assesses (table + id + locator) and the TABLE:ID refs of the evidence it relied on.
--   * AI-23 Fit-gap "standard/configuration/customisation/integration/gap/unknown": FIT_CLASS keeps the spec's
--     six-way class next to the existing FIT / PARTIAL / GAP / UNKNOWN status the workbench already shows.
--   * AI-23 "partial fit records unmet obligations" + "justify and flag dependencies": DETAIL_JSON holds the
--     unmet obligations, dependencies and unresolved questions.
--   * section 02 review states "draft, in review, approved, rejected, superseded": a re-run supersedes the open
--     proposals of the earlier run (REVIEW_STATUS) instead of piling up duplicates.
--   * Every output row records LIVE_MODEL or DETERMINISTIC_FIXTURE so the UI can label simulated AI.
-- Runs on H2 (MODE=Oracle) and Oracle 19c: plain ALTER TABLE ... ADD (...), no BOOLEAN, no IF NOT EXISTS.

ALTER TABLE DS_AI_RFP_FITMENT ADD (
    RUN_ID          NUMBER(19),
    SOURCE_TABLE    VARCHAR2(40),
    SOURCE_ID       NUMBER(19),
    SOURCE_LOCATOR  VARCHAR2(400),
    FIT_CLASS       VARCHAR2(20),
    EVIDENCE_REFS   VARCHAR2(2000),
    DETAIL_JSON     CLOB,
    REVIEW_STATUS   VARCHAR2(20) DEFAULT 'PROPOSED' NOT NULL,
    EXECUTION_MODE  VARCHAR2(30)
);

ALTER TABLE DS_AI_RFP_FITMENT ADD CONSTRAINT FK_AI_FIT_RUN FOREIGN KEY (RUN_ID) REFERENCES DS_AI_USECASE_RUN (RUN_ID);

ALTER TABLE DS_AI_RFP_FITMENT ADD CONSTRAINT CK_AI_FIT_CLASS CHECK (FIT_CLASS IS NULL OR FIT_CLASS IN
    ('STANDARD', 'CONFIGURATION', 'CUSTOMISATION', 'INTEGRATION', 'GAP', 'UNKNOWN'));

ALTER TABLE DS_AI_RFP_FITMENT ADD CONSTRAINT CK_AI_FIT_REVIEW CHECK (REVIEW_STATUS IN
    ('PROPOSED', 'ACCEPTED', 'REJECTED', 'SUPERSEDED'));

ALTER TABLE DS_AI_RFP_FITMENT ADD CONSTRAINT CK_AI_FIT_MODE CHECK (EXECUTION_MODE IS NULL OR EXECUTION_MODE IN
    ('LIVE_MODEL', 'DETERMINISTIC_FIXTURE'));

CREATE INDEX IDX_AI_FIT_RUN ON DS_AI_RFP_FITMENT (RUN_ID);

ALTER TABLE DS_AI_DERIVED_ARTIFACT ADD (
    RUN_ID             NUMBER(19),
    EXECUTION_MODE     VARCHAR2(30),
    EVIDENCE_REFS_JSON CLOB
);

ALTER TABLE DS_AI_DERIVED_ARTIFACT ADD CONSTRAINT FK_AI_ART_RUN FOREIGN KEY (RUN_ID) REFERENCES DS_AI_USECASE_RUN (RUN_ID);

ALTER TABLE DS_AI_DERIVED_ARTIFACT ADD CONSTRAINT CK_AI_ART_MODE CHECK (EXECUTION_MODE IS NULL OR EXECUTION_MODE IN
    ('LIVE_MODEL', 'DETERMINISTIC_FIXTURE'));

CREATE INDEX IDX_AI_ART_RUN ON DS_AI_DERIVED_ARTIFACT (RUN_ID);
