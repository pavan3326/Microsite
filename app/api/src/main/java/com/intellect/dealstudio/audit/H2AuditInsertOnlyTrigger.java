package com.intellect.dealstudio.audit;

import java.sql.Connection;
import java.sql.SQLException;

import org.h2.api.Trigger;

/**
 * The H2 twin of the Oracle trigger DS_AUD_EVENT_NO_CHANGE: local runs and tests keep the audit trail insert-only too.
 * Registered by db/migration/h2/V4.
 */
public class H2AuditInsertOnlyTrigger implements Trigger {

    @Override
    public void fire(Connection conn, Object[] oldRow, Object[] newRow) throws SQLException {
        throw new SQLException("The audit trail is insert-only. Rows cannot be changed or deleted.", "45000", 20001);
    }
}
