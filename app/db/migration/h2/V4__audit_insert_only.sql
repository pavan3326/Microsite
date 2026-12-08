-- Deal Studio V4 (H2, tests and local runs): the audit trail is insert-only.
-- H2 has no PL/SQL, so the same rule is a Java trigger shipped with the API.
CREATE TRIGGER DS_AUD_EVENT_NO_UPDATE BEFORE UPDATE ON DS_AUD_EVENT FOR EACH ROW CALL 'com.intellect.dealstudio.audit.H2AuditInsertOnlyTrigger';
CREATE TRIGGER DS_AUD_EVENT_NO_DELETE BEFORE DELETE ON DS_AUD_EVENT FOR EACH ROW CALL 'com.intellect.dealstudio.audit.H2AuditInsertOnlyTrigger';
