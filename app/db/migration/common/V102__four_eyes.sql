-- Deal Studio V102: segregation of duties on line sign-off (product decision D1).
-- Nobody signs off a line they own or wrote. CONTENT_BY_ID records who last wrote the line's content (the answer,
-- the fit, the days, the partner cost or the promise); the line owner is already on the line. The setting is per business unit and defaults to on when no row exists.
ALTER TABLE DS_BID_REQUIREMENT_LINE ADD CONTENT_BY_ID NUMBER;
ALTER TABLE DS_BID_REQUIREMENT_LINE ADD CONSTRAINT DS_BID_LINE_CONTBY_FK FOREIGN KEY (CONTENT_BY_ID) REFERENCES DS_IAM_USER (USER_ID);

INSERT INTO DS_CFG_SETTING (AREA, SETTING_KEY, SETTING_VALUE, OWNER_ROLE, BU_CODE, SCOPE_TYPE, SCOPE_VALUE, CREATED_BY)
VALUES ('bid', 'segregationOfDuties', '{"enabled":true}', 'SEC', 'WEALTH', 'BU', 'WEALTH', 'SEED');
