package com.intellect.dealstudio.bid;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Optional;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * Bid workbench extras: expert queries, cockpit sections and chases, technical and sizing, deviations,
 * pre-bid questions, kit parts and clarifications.
 *
 * 9 Dec 2026: we moved these from one JSON document ("bid-workbench-ext" in DS_WF_DOCUMENT) to the DS_BIDX_
 * tables (V210), one row per record, each tied to its bid by BID_ID. One document meant every write in the area
 * waited on one row lock, and none of it could be referenced or reported. Updates now lock only the record they
 * change; creates lock the bid's DS_BIDX_WORKBENCH row so record numbers stay in sequence.
 *
 * People are stored as a user id where the name is a user, and as text otherwise (see {@link PersonRef}).
 * Every select reads the shown name as NVL(text, user display name).
 */
@Repository
public class BidWorkbenchExtDao {

    private final JdbcClient jdbc;

    public BidWorkbenchExtDao(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** A person as stored: the user id when the name is a user, the text when it differs from the user's display name. */
    public record PersonRef(Long userId, String name) {
    }

    public record Bid(long bidId, String bidRef, String title, Instant dueAt) {
    }

    public record Workbench(String cockpitTitle, Instant dueAt) {
    }

    public record CockpitSection(String code, String name, String owner, int totalLines, int approvedLines,
                                 int flaggedLines) {
    }

    public record Chase(String ref, String sectionCode, String note, String sentBy, Instant sentAt) {
    }

    public record ExpertQuery(long queryId, String ref, int version, String lineRef, String expertName, String question,
                              String askedBy, Instant askedAt, String status, String answer, boolean promoteToLibrary,
                              String answeredBy, Instant answeredAt) {
    }

    public record Technical(int version, String architectureSummary, String securityPosture, String status,
                            String updatedBy, Instant updatedAt) {
    }

    public record Sizing(int version, int concurrentUsers, int peakTps, int storageTb, String recommendedTier,
                         int estimatedMonthlyInfraGbp, String status, String updatedBy, Instant updatedAt) {
    }

    public record Deviation(String ref, String clause, String position, String risk, String status, String author,
                            Instant loggedAt) {
    }

    public record PrebidQuestion(long questionId, String ref, int version, String section, String question,
                                 String raisedBy, Instant raisedAt, String status, String bankAnswer,
                                 Instant answeredAt) {
    }

    public record KitPart(long partId, String ref, int version, int number, String title, String owner, String status,
                          String fileName, String updatedBy, Instant updatedAt) {
    }

    public record Clarification(long clarificationId, String ref, int version, String lineRef, String question,
                                boolean changesPromise, String answer, String status, String loggedBy,
                                Instant loggedAt, String answeredBy, Instant answeredAt, String signedOffBy,
                                Instant signedOffAt) {
    }

    // ------------------------------------------------------------------ bid and workbench

    /** The bid by its public reference, the way BidDao resolves it. */
    public Optional<Bid> bid(String bidRef) {
        return jdbc.sql("SELECT BID_ID, BID_REF, TITLE, DUE_AT FROM DS_BID_BID WHERE BID_REF = :ref")
                .param("ref", bidRef)
                .query((rs, n) -> new Bid(rs.getLong(1), rs.getString(2), rs.getString(3), instant(rs.getTimestamp(4))))
                .optional();
    }

    public Optional<Workbench> workbench(long bidId) {
        return jdbc.sql("SELECT COCKPIT_TITLE, SUBMISSION_DUE_AT FROM DS_BIDX_WORKBENCH WHERE BID_ID = :b")
                .param("b", bidId)
                .query((rs, n) -> new Workbench(rs.getString(1), instant(rs.getTimestamp(2))))
                .optional();
    }

    /** Opens the bid's workbench row if it has none, then locks it, so two creates cannot take the same number. */
    public void lockWorkbench(long bidId, String login) {
        long found = jdbc.sql("SELECT COUNT(*) FROM DS_BIDX_WORKBENCH WHERE BID_ID = :b").param("b", bidId)
                .query(Long.class).single();
        if (found == 0) {
            jdbc.sql("INSERT INTO DS_BIDX_WORKBENCH (BID_ID, CREATED_BY) VALUES (:b, :by)")
                    .param("b", bidId).param("by", login).update();
        }
        jdbc.sql("SELECT BID_ID FROM DS_BIDX_WORKBENCH WHERE BID_ID = :b FOR UPDATE").param("b", bidId)
                .query(Long.class).single();
    }

    /**
     * Resolves a name to a person. A user whose login or display name matches gets their id; the text is kept
     * only when it is not exactly their display name, so the name always reads back as written.
     */
    public PersonRef person(String name) {
        if (name == null || name.isEmpty()) return new PersonRef(null, name);
        List<String[]> users = jdbc.sql("""
                SELECT USER_ID, DISPLAY_NAME FROM DS_IAM_USER WHERE DISPLAY_NAME = :n OR LOGIN = :n
                 ORDER BY CASE WHEN DISPLAY_NAME = :n THEN 0 ELSE 1 END, USER_ID""")
                .param("n", name)
                .query((rs, i) -> new String[] {rs.getString(1), rs.getString(2)}).list();
        if (users.isEmpty()) return new PersonRef(null, name);
        String[] u = users.get(0);
        return new PersonRef(Long.valueOf(u[0]), name.equals(u[1]) ? null : name);
    }

    /** The signed-in person: always their user id, with the name kept only if it differs from the stored one. */
    public PersonRef caller(long userId, String displayName) {
        String stored = jdbc.sql("SELECT DISPLAY_NAME FROM DS_IAM_USER WHERE USER_ID = :u").param("u", userId)
                .query(String.class).optional().orElse(null);
        if (stored == null) return new PersonRef(null, displayName);
        return new PersonRef(userId, displayName != null && displayName.equals(stored) ? null : displayName);
    }

    private int nextSeq(String table, long bidId) {
        Integer max = jdbc.sql("SELECT MAX(SEQ_NO) FROM " + table + " WHERE BID_ID = :b").param("b", bidId)
                .query(Integer.class).optional().orElse(null);
        return max == null ? 1 : max + 1;
    }

    // ------------------------------------------------------------------ cockpit

    public List<CockpitSection> sections(long bidId) {
        return jdbc.sql("""
                SELECT s.SECTION_CODE, s.SECTION_NAME, NVL(s.OWNER_NAME, u.DISPLAY_NAME), s.TOTAL_LINES,
                       s.APPROVED_LINES, s.FLAGGED_LINES
                  FROM DS_BIDX_COCKPIT_SECTION s LEFT JOIN DS_IAM_USER u ON u.USER_ID = s.OWNER_ID
                 WHERE s.BID_ID = :b ORDER BY s.SORT_ORDER, s.SECTION_CODE""")
                .param("b", bidId)
                .query((rs, n) -> new CockpitSection(rs.getString(1), rs.getString(2), rs.getString(3), rs.getInt(4),
                        rs.getInt(5), rs.getInt(6)))
                .list();
    }

    public List<Chase> chases(long bidId) {
        return jdbc.sql("""
                SELECT c.CHASE_REF, c.SECTION_CODE, c.NOTE_TEXT, NVL(c.SENT_BY_NAME, u.DISPLAY_NAME), c.SENT_AT
                  FROM DS_BIDX_CHASE c LEFT JOIN DS_IAM_USER u ON u.USER_ID = c.SENT_BY_ID
                 WHERE c.BID_ID = :b ORDER BY c.SEQ_NO DESC""")
                .param("b", bidId)
                .query((rs, n) -> new Chase(rs.getString(1), rs.getString(2), rs.getString(3), rs.getString(4),
                        instant(rs.getTimestamp(5))))
                .list();
    }

    /** Adds a chase; the caller holds the workbench lock. */
    public String addChase(long bidId, String sectionCode, String note, PersonRef by, Instant at, String login) {
        int seq = nextSeq("DS_BIDX_CHASE", bidId);
        String ref = "CHS-" + seq;
        jdbc.sql("""
                INSERT INTO DS_BIDX_CHASE (BID_ID, CHASE_REF, SEQ_NO, SECTION_CODE, NOTE_TEXT, SENT_BY_ID, SENT_BY_NAME,
                                           SENT_AT, CREATED_BY)
                VALUES (:b, :ref, :seq, :section, :note, :byId, :byName, :at, :login)""")
                .param("b", bidId).param("ref", ref).param("seq", seq).param("section", sectionCode)
                .param("note", note).param("byId", by.userId()).param("byName", by.name()).param("at", ts(at))
                .param("login", login).update();
        return ref;
    }

    // ------------------------------------------------------------------ expert queries

    private static final String EXPERT_SELECT = """
            SELECT q.QUERY_ID, q.QUERY_REF, q.VERSION_NO, q.LINE_REF, NVL(q.EXPERT_NAME, e.DISPLAY_NAME), q.QUESTION_TEXT,
                   NVL(q.ASKED_BY_NAME, a.DISPLAY_NAME), q.ASKED_AT, q.STATUS, q.ANSWER_TEXT, q.PROMOTE_TO_LIBRARY,
                   NVL(q.ANSWERED_BY_NAME, w.DISPLAY_NAME), q.ANSWERED_AT
              FROM DS_BIDX_EXPERT_QUERY q
              LEFT JOIN DS_IAM_USER e ON e.USER_ID = q.EXPERT_ID
              LEFT JOIN DS_IAM_USER a ON a.USER_ID = q.ASKED_BY_ID
              LEFT JOIN DS_IAM_USER w ON w.USER_ID = q.ANSWERED_BY_ID
            """;

    public List<ExpertQuery> expertQueries(long bidId) {
        return jdbc.sql(EXPERT_SELECT + " WHERE q.BID_ID = :b ORDER BY q.SEQ_NO DESC").param("b", bidId)
                .query((rs, n) -> expert(rs)).list();
    }

    public long openExpertQueries(long bidId) {
        return jdbc.sql("SELECT COUNT(*) FROM DS_BIDX_EXPERT_QUERY WHERE BID_ID = :b AND STATUS = 'open'")
                .param("b", bidId).query(Long.class).single();
    }

    /** Finds and locks one query for a change. */
    public Optional<ExpertQuery> lockExpertQuery(long bidId, String ref) {
        return jdbc.sql("SELECT QUERY_ID FROM DS_BIDX_EXPERT_QUERY WHERE BID_ID = :b AND QUERY_REF = :ref FOR UPDATE")
                .param("b", bidId).param("ref", ref).query(Long.class).optional()
                .flatMap(this::expertQuery);
    }

    public Optional<ExpertQuery> expertQuery(long queryId) {
        return jdbc.sql(EXPERT_SELECT + " WHERE q.QUERY_ID = :id").param("id", queryId)
                .query((rs, n) -> expert(rs)).optional();
    }

    /** Adds a query; the caller holds the workbench lock. */
    public long addExpertQuery(long bidId, String lineRef, PersonRef expert, String question, PersonRef askedBy,
                               Instant at, String login) {
        int seq = nextSeq("DS_BIDX_EXPERT_QUERY", bidId);
        jdbc.sql("""
                INSERT INTO DS_BIDX_EXPERT_QUERY (BID_ID, QUERY_REF, SEQ_NO, LINE_REF, EXPERT_ID, EXPERT_NAME,
                       QUESTION_TEXT, ASKED_BY_ID, ASKED_BY_NAME, ASKED_AT, STATUS, PROMOTE_TO_LIBRARY, CREATED_BY)
                VALUES (:b, :ref, :seq, :line, :expertId, :expertName, :question, :byId, :byName, :at, 'open', 0, :login)""")
                .param("b", bidId).param("ref", "EXP-" + (seq + 100)).param("seq", seq).param("line", lineRef)
                .param("expertId", expert.userId()).param("expertName", expert.name()).param("question", question)
                .param("byId", askedBy.userId()).param("byName", askedBy.name()).param("at", ts(at))
                .param("login", login).update();
        return idOf("SELECT QUERY_ID FROM DS_BIDX_EXPERT_QUERY WHERE BID_ID = :b AND SEQ_NO = :seq", bidId, seq);
    }

    public void answerExpertQuery(long queryId, long version, String answer, PersonRef by, Instant at,
                                  boolean promote, String login) {
        int n = jdbc.sql("""
                UPDATE DS_BIDX_EXPERT_QUERY SET ANSWER_TEXT = :answer, ANSWERED_BY_ID = :byId, ANSWERED_BY_NAME = :byName,
                       ANSWERED_AT = :at, PROMOTE_TO_LIBRARY = :promote, STATUS = 'answered',
                       VERSION_NO = VERSION_NO + 1, UPDATED_BY = :login, UPDATED_AT = :at
                 WHERE QUERY_ID = :id AND VERSION_NO = :v""")
                .param("answer", answer).param("byId", by.userId()).param("byName", by.name()).param("at", ts(at))
                .param("promote", promote ? 1 : 0).param("login", login).param("id", queryId).param("v", version)
                .update();
        requireOne(n);
    }

    private static ExpertQuery expert(ResultSet rs) throws SQLException {
        return new ExpertQuery(rs.getLong(1), rs.getString(2), rs.getInt(3), rs.getString(4), rs.getString(5),
                rs.getString(6), rs.getString(7), instant(rs.getTimestamp(8)), rs.getString(9), rs.getString(10),
                rs.getInt(11) == 1, rs.getString(12), instant(rs.getTimestamp(13)));
    }

    // ------------------------------------------------------------------ technical and sizing

    public Optional<Technical> technical(long bidId, boolean lock) {
        if (lock) {
            jdbc.sql("SELECT BID_ID FROM DS_BIDX_TECHNICAL WHERE BID_ID = :b FOR UPDATE").param("b", bidId)
                    .query(Long.class).optional();
        }
        return jdbc.sql("""
                SELECT t.VERSION_NO, t.ARCHITECTURE_SUMMARY, t.SECURITY_POSTURE, t.STATUS,
                       NVL(t.UPDATED_BY_NAME, u.DISPLAY_NAME), t.UPDATED_AT
                  FROM DS_BIDX_TECHNICAL t LEFT JOIN DS_IAM_USER u ON u.USER_ID = t.UPDATED_BY_ID
                 WHERE t.BID_ID = :b""")
                .param("b", bidId)
                .query((rs, n) -> new Technical(rs.getInt(1), rs.getString(2), rs.getString(3), rs.getString(4),
                        rs.getString(5), instant(rs.getTimestamp(6))))
                .optional();
    }

    /** Saves the technical proposal. {@code version} is the version read, or 0 when the bid has none yet. */
    public void saveTechnical(long bidId, long version, String summary, String posture, String status, PersonRef by,
                              Instant at, String login) {
        if (version == 0) {
            jdbc.sql("""
                    INSERT INTO DS_BIDX_TECHNICAL (BID_ID, ARCHITECTURE_SUMMARY, SECURITY_POSTURE, STATUS, UPDATED_BY_ID,
                           UPDATED_BY_NAME, VERSION_NO, CREATED_BY, UPDATED_BY, UPDATED_AT)
                    VALUES (:b, :summary, :posture, :status, :byId, :byName, 2, :login, :login, :at)""")
                    .param("b", bidId).param("summary", summary).param("posture", posture).param("status", status)
                    .param("byId", by.userId()).param("byName", by.name()).param("login", login).param("at", ts(at))
                    .update();
            return;
        }
        requireOne(jdbc.sql("""
                UPDATE DS_BIDX_TECHNICAL SET ARCHITECTURE_SUMMARY = :summary, SECURITY_POSTURE = :posture, STATUS = :status,
                       UPDATED_BY_ID = :byId, UPDATED_BY_NAME = :byName, VERSION_NO = VERSION_NO + 1,
                       UPDATED_BY = :login, UPDATED_AT = :at
                 WHERE BID_ID = :b AND VERSION_NO = :v""")
                .param("summary", summary).param("posture", posture).param("status", status)
                .param("byId", by.userId()).param("byName", by.name()).param("login", login).param("at", ts(at))
                .param("b", bidId).param("v", version).update());
    }

    public Optional<Sizing> sizing(long bidId, boolean lock) {
        if (lock) {
            jdbc.sql("SELECT BID_ID FROM DS_BIDX_SIZING WHERE BID_ID = :b FOR UPDATE").param("b", bidId)
                    .query(Long.class).optional();
        }
        return jdbc.sql("""
                SELECT s.VERSION_NO, s.CONCURRENT_USERS, s.PEAK_TPS, s.STORAGE_TB, s.RECOMMENDED_TIER,
                       s.EST_MONTHLY_INFRA_GBP, s.STATUS, NVL(s.UPDATED_BY_NAME, u.DISPLAY_NAME), s.UPDATED_AT
                  FROM DS_BIDX_SIZING s LEFT JOIN DS_IAM_USER u ON u.USER_ID = s.UPDATED_BY_ID
                 WHERE s.BID_ID = :b""")
                .param("b", bidId)
                .query((rs, n) -> new Sizing(rs.getInt(1), rs.getInt(2), rs.getInt(3), rs.getInt(4), rs.getString(5),
                        rs.getInt(6), rs.getString(7), rs.getString(8), instant(rs.getTimestamp(9))))
                .optional();
    }

    /** Saves the sizing. {@code version} is the version read, or 0 when the bid has none yet. */
    public void saveSizing(long bidId, long version, int users, int tps, int storageTb, String tier, int monthlyGbp,
                           String status, PersonRef by, Instant at, String login) {
        if (version == 0) {
            jdbc.sql("""
                    INSERT INTO DS_BIDX_SIZING (BID_ID, CONCURRENT_USERS, PEAK_TPS, STORAGE_TB, RECOMMENDED_TIER,
                           EST_MONTHLY_INFRA_GBP, STATUS, UPDATED_BY_ID, UPDATED_BY_NAME, VERSION_NO, CREATED_BY,
                           UPDATED_BY, UPDATED_AT)
                    VALUES (:b, :users, :tps, :tb, :tier, :gbp, :status, :byId, :byName, 2, :login, :login, :at)""")
                    .param("b", bidId).param("users", users).param("tps", tps).param("tb", storageTb).param("tier", tier)
                    .param("gbp", monthlyGbp).param("status", status).param("byId", by.userId())
                    .param("byName", by.name()).param("login", login).param("at", ts(at)).update();
            return;
        }
        requireOne(jdbc.sql("""
                UPDATE DS_BIDX_SIZING SET CONCURRENT_USERS = :users, PEAK_TPS = :tps, STORAGE_TB = :tb,
                       RECOMMENDED_TIER = :tier, EST_MONTHLY_INFRA_GBP = :gbp, STATUS = :status, UPDATED_BY_ID = :byId,
                       UPDATED_BY_NAME = :byName, VERSION_NO = VERSION_NO + 1, UPDATED_BY = :login, UPDATED_AT = :at
                 WHERE BID_ID = :b AND VERSION_NO = :v""")
                .param("users", users).param("tps", tps).param("tb", storageTb).param("tier", tier)
                .param("gbp", monthlyGbp).param("status", status).param("byId", by.userId())
                .param("byName", by.name()).param("login", login).param("at", ts(at)).param("b", bidId)
                .param("v", version).update());
    }

    // ------------------------------------------------------------------ deviations

    public List<Deviation> deviations(long bidId) {
        return jdbc.sql("""
                SELECT d.DEVIATION_REF, d.CLAUSE_REF, d.POSITION_TEXT, d.RISK, d.STATUS, NVL(d.AUTHOR_NAME, u.DISPLAY_NAME),
                       d.LOGGED_AT
                  FROM DS_BIDX_DEVIATION d LEFT JOIN DS_IAM_USER u ON u.USER_ID = d.AUTHOR_ID
                 WHERE d.BID_ID = :b ORDER BY d.SEQ_NO DESC""")
                .param("b", bidId)
                .query((rs, n) -> new Deviation(rs.getString(1), rs.getString(2), rs.getString(3), rs.getString(4),
                        rs.getString(5), rs.getString(6), instant(rs.getTimestamp(7))))
                .list();
    }

    /** Adds a deviation; the caller holds the workbench lock. */
    public void addDeviation(long bidId, String clause, String position, String risk, PersonRef author, Instant at,
                             String login) {
        int seq = nextSeq("DS_BIDX_DEVIATION", bidId);
        jdbc.sql("""
                INSERT INTO DS_BIDX_DEVIATION (BID_ID, DEVIATION_REF, SEQ_NO, CLAUSE_REF, POSITION_TEXT, RISK, STATUS,
                       AUTHOR_ID, AUTHOR_NAME, LOGGED_AT, CREATED_BY)
                VALUES (:b, :ref, :seq, :clause, :position, :risk, 'logged', :byId, :byName, :at, :login)""")
                .param("b", bidId).param("ref", "DEV-" + seq).param("seq", seq).param("clause", clause)
                .param("position", position).param("risk", risk).param("byId", author.userId())
                .param("byName", author.name()).param("at", ts(at)).param("login", login).update();
    }

    // ------------------------------------------------------------------ pre-bid questions

    private static final String PREBID_SELECT = """
            SELECT q.QUESTION_ID, q.QUESTION_REF, q.VERSION_NO, q.SECTION_REF, q.QUESTION_TEXT,
                   NVL(q.RAISED_BY_NAME, u.DISPLAY_NAME), q.RAISED_AT, q.STATUS, q.BANK_ANSWER, q.ANSWERED_AT
              FROM DS_BIDX_PREBID_QUESTION q LEFT JOIN DS_IAM_USER u ON u.USER_ID = q.RAISED_BY_ID
            """;

    public List<PrebidQuestion> prebidQuestions(long bidId) {
        return jdbc.sql(PREBID_SELECT + " WHERE q.BID_ID = :b ORDER BY q.SEQ_NO DESC").param("b", bidId)
                .query((rs, n) -> prebid(rs)).list();
    }

    public long openPrebidQuestions(long bidId) {
        return jdbc.sql("SELECT COUNT(*) FROM DS_BIDX_PREBID_QUESTION WHERE BID_ID = :b AND STATUS <> 'answered'")
                .param("b", bidId).query(Long.class).single();
    }

    public Optional<PrebidQuestion> lockPrebidQuestion(long bidId, String ref) {
        return jdbc.sql("SELECT QUESTION_ID FROM DS_BIDX_PREBID_QUESTION WHERE BID_ID = :b AND QUESTION_REF = :ref FOR UPDATE")
                .param("b", bidId).param("ref", ref).query(Long.class).optional()
                .flatMap(this::prebidQuestion);
    }

    public Optional<PrebidQuestion> prebidQuestion(long questionId) {
        return jdbc.sql(PREBID_SELECT + " WHERE q.QUESTION_ID = :id").param("id", questionId)
                .query((rs, n) -> prebid(rs)).optional();
    }

    /** Adds a pre-bid question; the caller holds the workbench lock. */
    public long addPrebidQuestion(long bidId, String section, String question, PersonRef by, Instant at, String login) {
        int seq = nextSeq("DS_BIDX_PREBID_QUESTION", bidId);
        jdbc.sql("""
                INSERT INTO DS_BIDX_PREBID_QUESTION (BID_ID, QUESTION_REF, SEQ_NO, SECTION_REF, QUESTION_TEXT,
                       RAISED_BY_ID, RAISED_BY_NAME, RAISED_AT, STATUS, CREATED_BY)
                VALUES (:b, :ref, :seq, :section, :question, :byId, :byName, :at, 'submitted', :login)""")
                .param("b", bidId).param("ref", "PBQ-" + seq).param("seq", seq).param("section", section)
                .param("question", question).param("byId", by.userId()).param("byName", by.name())
                .param("at", ts(at)).param("login", login).update();
        return idOf("SELECT QUESTION_ID FROM DS_BIDX_PREBID_QUESTION WHERE BID_ID = :b AND SEQ_NO = :seq", bidId, seq);
    }

    public void answerPrebidQuestion(long questionId, long version, String answer, Instant at, String login) {
        requireOne(jdbc.sql("""
                UPDATE DS_BIDX_PREBID_QUESTION SET BANK_ANSWER = :answer, STATUS = 'answered', ANSWERED_AT = :at,
                       VERSION_NO = VERSION_NO + 1, UPDATED_BY = :login, UPDATED_AT = :at
                 WHERE QUESTION_ID = :id AND VERSION_NO = :v""")
                .param("answer", answer).param("at", ts(at)).param("login", login).param("id", questionId)
                .param("v", version).update());
    }

    private static PrebidQuestion prebid(ResultSet rs) throws SQLException {
        return new PrebidQuestion(rs.getLong(1), rs.getString(2), rs.getInt(3), rs.getString(4), rs.getString(5),
                rs.getString(6), instant(rs.getTimestamp(7)), rs.getString(8), rs.getString(9),
                instant(rs.getTimestamp(10)));
    }

    // ------------------------------------------------------------------ kit parts

    private static final String KIT_SELECT = """
            SELECT k.KIT_PART_ID, k.PART_REF, k.VERSION_NO, k.PART_NO, k.TITLE, NVL(k.OWNER_NAME, o.DISPLAY_NAME), k.STATUS,
                   k.FILE_NAME, NVL(k.UPDATED_BY_NAME, u.DISPLAY_NAME), k.UPDATED_AT
              FROM DS_BIDX_KIT_PART k
              LEFT JOIN DS_IAM_USER o ON o.USER_ID = k.OWNER_ID
              LEFT JOIN DS_IAM_USER u ON u.USER_ID = k.UPDATED_BY_ID
            """;

    public List<KitPart> kitParts(long bidId) {
        return jdbc.sql(KIT_SELECT + " WHERE k.BID_ID = :b ORDER BY k.PART_NO, k.PART_REF").param("b", bidId)
                .query((rs, n) -> kit(rs)).list();
    }

    public Optional<KitPart> lockKitPart(long bidId, String ref) {
        return jdbc.sql("SELECT KIT_PART_ID FROM DS_BIDX_KIT_PART WHERE BID_ID = :b AND PART_REF = :ref FOR UPDATE")
                .param("b", bidId).param("ref", ref).query(Long.class).optional()
                .flatMap(id -> jdbc.sql(KIT_SELECT + " WHERE k.KIT_PART_ID = :id").param("id", id)
                        .query((rs, n) -> kit(rs)).optional());
    }

    public void updateKitPart(long partId, long version, String status, String fileName, PersonRef by, Instant at,
                              String login) {
        requireOne(jdbc.sql("""
                UPDATE DS_BIDX_KIT_PART SET STATUS = :status, FILE_NAME = :file, UPDATED_BY_ID = :byId,
                       UPDATED_BY_NAME = :byName, VERSION_NO = VERSION_NO + 1, UPDATED_BY = :login, UPDATED_AT = :at
                 WHERE KIT_PART_ID = :id AND VERSION_NO = :v""")
                .param("status", status).param("file", fileName).param("byId", by.userId()).param("byName", by.name())
                .param("login", login).param("at", ts(at)).param("id", partId).param("v", version).update());
    }

    private static KitPart kit(ResultSet rs) throws SQLException {
        return new KitPart(rs.getLong(1), rs.getString(2), rs.getInt(3), rs.getInt(4), rs.getString(5), rs.getString(6),
                rs.getString(7), rs.getString(8), rs.getString(9), instant(rs.getTimestamp(10)));
    }

    // ------------------------------------------------------------------ clarifications

    private static final String CLARIFICATION_SELECT = """
            SELECT c.CLARIFICATION_ID, c.CLARIFICATION_REF, c.VERSION_NO, c.LINE_REF, c.QUESTION_TEXT, c.CHANGES_PROMISE,
                   c.ANSWER_TEXT, c.STATUS, NVL(c.LOGGED_BY_NAME, l.DISPLAY_NAME), c.LOGGED_AT,
                   NVL(c.ANSWERED_BY_NAME, a.DISPLAY_NAME), c.ANSWERED_AT, NVL(c.SIGNED_OFF_BY_NAME, s.DISPLAY_NAME),
                   c.SIGNED_OFF_AT
              FROM DS_BIDX_CLARIFICATION c
              LEFT JOIN DS_IAM_USER l ON l.USER_ID = c.LOGGED_BY_ID
              LEFT JOIN DS_IAM_USER a ON a.USER_ID = c.ANSWERED_BY_ID
              LEFT JOIN DS_IAM_USER s ON s.USER_ID = c.SIGNED_OFF_BY_ID
            """;

    public List<Clarification> clarifications(long bidId) {
        return jdbc.sql(CLARIFICATION_SELECT + " WHERE c.BID_ID = :b ORDER BY c.SEQ_NO DESC").param("b", bidId)
                .query((rs, n) -> clarification(rs)).list();
    }

    public Optional<Clarification> lockClarification(long bidId, String ref) {
        return jdbc.sql("SELECT CLARIFICATION_ID FROM DS_BIDX_CLARIFICATION WHERE BID_ID = :b AND CLARIFICATION_REF = :ref FOR UPDATE")
                .param("b", bidId).param("ref", ref).query(Long.class).optional()
                .flatMap(this::clarification);
    }

    public Optional<Clarification> clarification(long id) {
        return jdbc.sql(CLARIFICATION_SELECT + " WHERE c.CLARIFICATION_ID = :id").param("id", id)
                .query((rs, n) -> clarification(rs)).optional();
    }

    /** Logs a clarification; the caller holds the workbench lock. */
    public long addClarification(long bidId, String lineRef, String question, boolean changesPromise, PersonRef by,
                                 Instant at, String login) {
        int seq = nextSeq("DS_BIDX_CLARIFICATION", bidId);
        jdbc.sql("""
                INSERT INTO DS_BIDX_CLARIFICATION (BID_ID, CLARIFICATION_REF, SEQ_NO, LINE_REF, QUESTION_TEXT,
                       CHANGES_PROMISE, STATUS, LOGGED_BY_ID, LOGGED_BY_NAME, LOGGED_AT, CREATED_BY)
                VALUES (:b, :ref, :seq, :line, :question, :promise, 'open', :byId, :byName, :at, :login)""")
                .param("b", bidId).param("ref", "CLR-" + seq).param("seq", seq).param("line", lineRef)
                .param("question", question).param("promise", changesPromise ? 1 : 0).param("byId", by.userId())
                .param("byName", by.name()).param("at", ts(at)).param("login", login).update();
        return idOf("SELECT CLARIFICATION_ID FROM DS_BIDX_CLARIFICATION WHERE BID_ID = :b AND SEQ_NO = :seq", bidId, seq);
    }

    public void answerClarification(long id, long version, String answer, boolean changesPromise, String status,
                                    PersonRef by, Instant at, String login) {
        requireOne(jdbc.sql("""
                UPDATE DS_BIDX_CLARIFICATION SET ANSWER_TEXT = :answer, CHANGES_PROMISE = :promise, STATUS = :status,
                       ANSWERED_BY_ID = :byId, ANSWERED_BY_NAME = :byName, ANSWERED_AT = :at,
                       VERSION_NO = VERSION_NO + 1, UPDATED_BY = :login, UPDATED_AT = :at
                 WHERE CLARIFICATION_ID = :id AND VERSION_NO = :v""")
                .param("answer", answer).param("promise", changesPromise ? 1 : 0).param("status", status)
                .param("byId", by.userId()).param("byName", by.name()).param("at", ts(at)).param("login", login)
                .param("id", id).param("v", version).update());
    }

    public void signOffClarification(long id, long version, PersonRef by, Instant at, String login) {
        requireOne(jdbc.sql("""
                UPDATE DS_BIDX_CLARIFICATION SET STATUS = 'signed_off', SIGNED_OFF_BY_ID = :byId,
                       SIGNED_OFF_BY_NAME = :byName, SIGNED_OFF_AT = :at, VERSION_NO = VERSION_NO + 1,
                       UPDATED_BY = :login, UPDATED_AT = :at
                 WHERE CLARIFICATION_ID = :id AND VERSION_NO = :v""")
                .param("byId", by.userId()).param("byName", by.name()).param("at", ts(at)).param("login", login)
                .param("id", id).param("v", version).update());
    }

    private static Clarification clarification(ResultSet rs) throws SQLException {
        return new Clarification(rs.getLong(1), rs.getString(2), rs.getInt(3), rs.getString(4), rs.getString(5),
                rs.getInt(6) == 1, rs.getString(7), rs.getString(8), rs.getString(9), instant(rs.getTimestamp(10)),
                rs.getString(11), instant(rs.getTimestamp(12)), rs.getString(13), instant(rs.getTimestamp(14)));
    }

    // ------------------------------------------------------------------ helpers

    private long idOf(String sql, long bidId, int seq) {
        return jdbc.sql(sql).param("b", bidId).param("seq", seq).query(Long.class).single();
    }

    /** The record is locked before this runs, so a miss means the version moved under us: never expected. */
    private static void requireOne(int updated) {
        if (updated != 1) throw new IllegalStateException("Bid workbench record changed while locked.");
    }

    private static Timestamp ts(Instant i) {
        return i == null ? null : Timestamp.from(i);
    }

    private static Instant instant(Timestamp t) {
        return t == null ? null : t.toInstant();
    }
}
