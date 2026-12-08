package com.intellect.dealstudio.submission;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Optional;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** The final approver's decisions, the lock, and the committed RFP import the export writes back into. */
@Repository
public class SubmissionDao {

    private final JdbcClient jdbc;

    public SubmissionDao(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public record Decision(long id, String decision, String note, long byId, String byLogin, String byName, Instant at,
                           Integer linesLocked) {
    }

    /** Newest first. */
    public List<Decision> decisions(long bidId) {
        return jdbc.sql("""
                SELECT d.DECISION_ID, d.DECISION, d.NOTE, u.USER_ID, u.LOGIN, u.DISPLAY_NAME, d.DECIDED_AT, d.LINES_LOCKED
                  FROM DS_BID_SUBMISSION_DECISION d JOIN DS_IAM_USER u ON u.USER_ID = d.DECIDED_BY
                 WHERE d.BID_ID = :b ORDER BY d.DECIDED_AT DESC, d.DECISION_ID DESC""")
                .param("b", bidId)
                .query((rs, n) -> new Decision(rs.getLong(1), rs.getString(2), rs.getString(3), rs.getLong(4),
                        rs.getString(5), rs.getString(6), rs.getTimestamp(7).toInstant(),
                        (Integer) rs.getObject(8, Integer.class)))
                .list();
    }

    public void insertDecision(long bidId, String decision, String note, long byId, Instant at, Integer linesLocked,
                               String checkSummary, String buCode, String productLine, String actor) {
        jdbc.sql("""
                INSERT INTO DS_BID_SUBMISSION_DECISION (BID_ID, DECISION, NOTE, DECIDED_BY, DECIDED_AT, LINES_LOCKED,
                       CHECK_SUMMARY, BU_CODE, SCOPE_VALUE, CREATED_BY)
                VALUES (:b, :d, :n, :by, :at, :locked, :summary, :bu, :pl, :actor)""")
                .param("b", bidId).param("d", decision).param("n", note).param("by", byId)
                .param("at", Timestamp.from(at)).param("locked", linesLocked).param("summary", checkSummary)
                .param("bu", buCode).param("pl", productLine).param("actor", actor)
                .update();
    }

    /** Holds the bid row until the transaction ends, so two final decisions cannot cross. */
    public String lockBidRow(long bidId) {
        return jdbc.sql("SELECT STATUS FROM DS_BID_BID WHERE BID_ID = :b FOR UPDATE").param("b", bidId)
                .query(String.class).single();
    }

    /** Locks every approved line of the bid. Returns how many were locked. */
    public int lockLines(long bidId, Instant at, String actor) {
        return jdbc.sql("""
                UPDATE DS_BID_REQUIREMENT_LINE
                   SET STATUS = 'LOCKED', STATE_SINCE = :at, WAITING_FOR_ID = NULL, VERSION_NO = VERSION_NO + 1,
                       UPDATED_BY = :actor, UPDATED_AT = CURRENT_TIMESTAMP
                 WHERE BID_ID = :b AND STATUS = 'APPROVED'""")
                .param("b", bidId).param("at", Timestamp.from(at)).param("actor", actor)
                .update();
    }

    /** OPEN to SUBMITTED, only from the version read. Returns the rows changed (0: someone got there first). */
    public int markSubmitted(long bidId, long version, String actor) {
        return jdbc.sql("""
                UPDATE DS_BID_BID SET STATUS = 'SUBMITTED', VERSION_NO = VERSION_NO + 1, UPDATED_BY = :actor,
                       UPDATED_AT = CURRENT_TIMESTAMP
                 WHERE BID_ID = :b AND STATUS = 'OPEN' AND VERSION_NO = :v""")
                .param("b", bidId).param("v", version).param("actor", actor)
                .update();
    }

    public void bumpBidVersion(long bidId, String actor) {
        jdbc.sql("UPDATE DS_BID_BID SET VERSION_NO = VERSION_NO + 1, UPDATED_BY = :actor, UPDATED_AT = CURRENT_TIMESTAMP"
                + " WHERE BID_ID = :b").param("b", bidId).param("actor", actor).update();
    }

    // ------------------------------------------------------------------ the RFP as imported

    /** The committed import of a bid's RFP: the bank's own file and where its header and reference column are. */
    public record SourceFile(String fileName, String kind, byte[] content, String sheetName, Integer headerRow,
                             Integer colRef) {
    }

    public Optional<SourceFile> committedImport(long bidId) {
        return jdbc.sql("""
                SELECT FILE_NAME, FILE_KIND, FILE_CONTENT, SHEET_NAME, HEADER_ROW, COL_REF FROM DS_BID_IMPORT
                 WHERE BID_ID = :b AND STATUS = 'COMMITTED' ORDER BY IMPORT_ID DESC""")
                .param("b", bidId)
                .query((rs, n) -> new SourceFile(rs.getString(1), rs.getString(2), rs.getBytes(3), rs.getString(4),
                        (Integer) rs.getObject(5, Integer.class), (Integer) rs.getObject(6, Integer.class)))
                .list().stream().findFirst();
    }

    /** One fixed row of the committed import: the spreadsheet rows it came from and the line it became. */
    public record SourceRow(String sourceRows, String lineRef) {
    }

    public List<SourceRow> committedRows(long bidId) {
        return jdbc.sql("""
                SELECT r.SOURCE_ROWS, r.LINE_REF FROM DS_BID_IMPORT_ROW r
                  JOIN DS_BID_IMPORT i ON i.IMPORT_ID = r.IMPORT_ID
                 WHERE i.BID_ID = :b AND i.STATUS = 'COMMITTED'
                   AND i.IMPORT_ID = (SELECT MAX(i2.IMPORT_ID) FROM DS_BID_IMPORT i2 WHERE i2.BID_ID = :b AND i2.STATUS = 'COMMITTED')
                 ORDER BY r.SORT_ORDER""")
                .param("b", bidId)
                .query((rs, n) -> new SourceRow(rs.getString(1), rs.getString(2)))
                .list();
    }
}
