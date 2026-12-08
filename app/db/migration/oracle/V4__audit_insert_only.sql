-- Deal Studio V4 (Oracle): the audit trail is insert-only. Any update or delete fails.
CREATE OR REPLACE TRIGGER DS_AUD_EVENT_NO_CHANGE
BEFORE UPDATE OR DELETE ON DS_AUD_EVENT
FOR EACH ROW
BEGIN
    RAISE_APPLICATION_ERROR(-20001, 'The audit trail is insert-only. Rows cannot be changed or deleted.');
END;
/
