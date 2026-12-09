package com.intellect.dealstudio.library;

import java.sql.Date;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.StringJoiner;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.jdbc.support.KeyHolder;
import org.springframework.stereotype.Repository;

/** The library's tables: answers, promotions, proof and its uses, idempotency keys and the library settings. */
@Repository
public class LibraryDao {

    private final JdbcClient jdbc;

    public LibraryDao(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public record Person(long id, String login, String name) {
    }

    // ================================================================== answers

    public record AnswerRow(long id, String ref, String kind, String topic, String question, String answerText,
                            String status, Person owner, String sourceText, String sourceRelease, LocalDate reviewDue,
                            Person lastReviewedBy, Instant lastReviewedAt, Person submittedBy, Person approvedBy,
                            Instant approvedAt, String approvalNote, String retireReason, int useCount,
                            String bu, String productLine, String region, long version,
                            String promotedBidRef, String promotedLineRef) {
    }

    private static final String ANSWER_SELECT = """
            SELECT a.ANSWER_ID, a.ANSWER_REF, a.KIND, a.TOPIC, a.QUESTION, a.ANSWER_TEXT, a.STATUS,
                   o.USER_ID, o.LOGIN, o.DISPLAY_NAME, a.SOURCE_TEXT, a.SOURCE_RELEASE, a.REVIEW_DUE,
                   r.USER_ID, r.LOGIN, r.DISPLAY_NAME, a.LAST_REVIEWED_AT,
                   s.USER_ID, s.LOGIN, s.DISPLAY_NAME,
                   p.USER_ID, p.LOGIN, p.DISPLAY_NAME, a.APPROVED_AT, a.APPROVAL_NOTE, a.RETIRE_REASON, a.USE_COUNT,
                   a.BU_CODE, a.PRODUCT_LINE, a.REGION_CODE, a.VERSION_NO,
                   (SELECT b.BID_REF FROM DS_LIB_PROMOTION pr JOIN DS_BID_BID b ON b.BID_ID = pr.BID_ID WHERE pr.ANSWER_ID = a.ANSWER_ID),
                   (SELECT l.LINE_REF FROM DS_LIB_PROMOTION pr JOIN DS_BID_REQUIREMENT_LINE l ON l.LINE_ID = pr.LINE_ID WHERE pr.ANSWER_ID = a.ANSWER_ID)
              FROM DS_LIB_ANSWER a
              JOIN DS_IAM_USER o ON o.USER_ID = a.OWNER_ID
              LEFT JOIN DS_IAM_USER r ON r.USER_ID = a.LAST_REVIEWED_BY
              LEFT JOIN DS_IAM_USER s ON s.USER_ID = a.SUBMITTED_BY
              LEFT JOIN DS_IAM_USER p ON p.USER_ID = a.APPROVED_BY
            """;

    private static AnswerRow answerRow(ResultSet rs, int n) throws SQLException {
        Date due = rs.getDate(13);
        return new AnswerRow(rs.getLong(1), rs.getString(2), rs.getString(3), rs.getString(4), rs.getString(5),
                rs.getString(6), rs.getString(7), person(rs, 8), rs.getString(11), rs.getString(12),
                due == null ? null : due.toLocalDate(), person(rs, 14), instant(rs, 17), person(rs, 18), person(rs, 21),
                instant(rs, 24), rs.getString(25), rs.getString(26), rs.getInt(27), rs.getString(28), rs.getString(29),
                rs.getString(30), rs.getLong(31), rs.getString(32), rs.getString(33));
    }

    /** Answers whose text matches the search's condition (all answers when it has none), in a stable order. */
    public List<AnswerRow> answers(AnswerSearch.Condition where) {
        String sql = ANSWER_SELECT + (where.sql().isEmpty() ? "" : " WHERE " + where.sql())
                + " ORDER BY a.TOPIC, a.QUESTION, a.ANSWER_REF";
        JdbcClient.StatementSpec spec = jdbc.sql(sql);
        for (Map.Entry<String, Object> p : where.params().entrySet()) {
            spec = spec.param(p.getKey(), p.getValue());
        }
        return spec.query(LibraryDao::answerRow).list();
    }

    public Optional<AnswerRow> answer(String ref) {
        return jdbc.sql(ANSWER_SELECT + " WHERE a.ANSWER_REF = :ref").param("ref", ref)
                .query(LibraryDao::answerRow).optional();
    }

    public record NewAnswer(String kind, String topic, String question, String answerText, String status, long ownerId,
                            String sourceText, String sourceRelease, LocalDate reviewDue, Long submittedBy,
                            String bu, String productLine, String region) {
    }

    /** Inserts the answer and gives it the next reference, ANS-0001 style. Returns the reference. */
    public String insertAnswer(NewAnswer a, String actor) {
        KeyHolder kh = new GeneratedKeyHolder();
        String temp = "NEW-" + java.util.UUID.randomUUID().toString().substring(0, 30);
        jdbc.sql("""
                INSERT INTO DS_LIB_ANSWER (ANSWER_REF, KIND, TOPIC, QUESTION, ANSWER_TEXT, STATUS, OWNER_ID, SOURCE_TEXT,
                       SOURCE_RELEASE, REVIEW_DUE, SUBMITTED_BY, BU_CODE, PRODUCT_LINE, REGION_CODE, SCOPE_VALUE, CREATED_BY)
                VALUES (:ref, :kind, :topic, :q, :a, :status, :owner, :src, :rel, :due, :sub, :bu, :pl, :region, :pl, :actor)""")
                .param("ref", temp).param("kind", a.kind()).param("topic", a.topic()).param("q", a.question())
                .param("a", a.answerText()).param("status", a.status()).param("owner", a.ownerId())
                .param("src", a.sourceText()).param("rel", a.sourceRelease()).param("due", Date.valueOf(a.reviewDue()))
                .param("sub", a.submittedBy()).param("bu", a.bu()).param("pl", a.productLine()).param("region", a.region())
                .param("actor", actor)
                .update(kh, "ANSWER_ID");
        long id = kh.getKey().longValue();
        String ref = String.format("ANS-%04d", id);
        jdbc.sql("UPDATE DS_LIB_ANSWER SET ANSWER_REF = :ref WHERE ANSWER_ID = :id").param("ref", ref).param("id", id).update();
        return ref;
    }

    /**
     * Writes the given columns and bumps the version, only from the version read. Returns the rows changed: 0 means
     * someone else changed the answer first. Column names come from the service, never from the request.
     */
    public int updateAnswer(long id, long version, Map<String, Object> columns, String actor) {
        return update("DS_LIB_ANSWER", "ANSWER_ID", id, version, columns, actor);
    }

    public void countUse(long id, Instant at) {
        jdbc.sql("UPDATE DS_LIB_ANSWER SET USE_COUNT = USE_COUNT + 1, LAST_USED_AT = :at WHERE ANSWER_ID = :id")
                .param("at", Timestamp.from(at)).param("id", id).update();
    }

    // ================================================================== people

    public Optional<Person> person(String login) {
        return jdbc.sql("SELECT USER_ID, LOGIN, DISPLAY_NAME FROM DS_IAM_USER WHERE LOGIN = :l AND STATUS = 'ACTIVE'")
                .param("l", login).query((rs, n) -> new Person(rs.getLong(1), rs.getString(2), rs.getString(3))).optional();
    }

    public record Holder(String login, String name, String role, String bu, String productLine, String region) {
    }

    /** Active people holding one of the roles, with each grant's scope (to test against a record's scope). */
    public List<Holder> holders(Collection<String> roles) {
        return jdbc.sql("""
                SELECT u.LOGIN, u.DISPLAY_NAME, g.ROLE_CODE, g.BU_CODE, g.PRODUCT_LINE, g.REGION_CODE
                  FROM DS_IAM_ROLE_GRANT g JOIN DS_IAM_USER u ON u.USER_ID = g.USER_ID
                 WHERE g.ROLE_CODE IN (:roles) AND u.STATUS = 'ACTIVE'
                   AND (g.VALID_TO IS NULL OR g.VALID_TO > CURRENT_TIMESTAMP)
                 ORDER BY u.DISPLAY_NAME, g.ROLE_CODE""")
                .param("roles", roles)
                .query((rs, n) -> new Holder(rs.getString(1), rs.getString(2), rs.getString(3), rs.getString(4),
                        rs.getString(5), rs.getString(6)))
                .list();
    }

    /** Product lines and regions on the scope ladder, code to name. */
    public Map<String, String> scopes(String scopeType) {
        Map<String, String> out = new LinkedHashMap<>();
        jdbc.sql("SELECT SCOPE_CODE, SCOPE_NAME FROM DS_CFG_SCOPE WHERE SCOPE_TYPE = :t ORDER BY SCOPE_NAME")
                .param("t", scopeType)
                .query((rs, n) -> out.put(rs.getString(1), rs.getString(2))).list();
        return out;
    }

    public Map<String, String> productLineBus() {
        Map<String, String> out = new LinkedHashMap<>();
        jdbc.sql("SELECT SCOPE_CODE, BU_CODE FROM DS_CFG_SCOPE WHERE SCOPE_TYPE = 'PRODUCT_LINE'")
                .query((rs, n) -> out.put(rs.getString(1), rs.getString(2))).list();
        return out;
    }

    // ================================================================== settings

    /** A library setting's JSON for a business unit, or null when none is set. */
    public String setting(String key, String bu) {
        return jdbc.sql("""
                SELECT SETTING_VALUE FROM DS_CFG_SETTING
                 WHERE AREA = 'library' AND SETTING_KEY = :k AND SCOPE_TYPE = 'BU' AND SCOPE_VALUE = :bu""")
                .param("k", key).param("bu", bu).query(String.class).optional().orElse(null);
    }

    // ================================================================== client names (for the scrub)

    /** Every client name we know: bid and opportunity accounts, names the bid checks found, and proof clients. */
    public List<String> knownClientNames() {
        return jdbc.sql("""
                SELECT ACCOUNT_NAME FROM DS_BID_BID
                UNION SELECT ACCOUNT_NAME FROM DS_BID_OPPORTUNITY
                UNION SELECT NAME_FOUND FROM DS_BID_REQUIREMENT_LINE WHERE NAME_FOUND IS NOT NULL
                UNION SELECT CLIENT_NAME FROM DS_LIB_PROOF WHERE CLIENT_NAME IS NOT NULL
                ORDER BY 1""")
                .query(String.class).list();
    }

    // ================================================================== bid lines and promotions

    public record BidLine(long bidId, String bidRef, String bidTitle, String account, String bu, String productLine,
                          String region, String bidStatus, long lineId, String lineRef, String sectionCode,
                          String sectionName, String requirement, String answer, String status, String origin,
                          String sourceWhere, String sourceRelease, Person owner, Instant approvedAt, String nameFound) {
    }

    private static final String LINE_SELECT = """
            SELECT b.BID_ID, b.BID_REF, b.TITLE, b.ACCOUNT_NAME, b.BU_CODE, b.PRODUCT_LINE, b.REGION_CODE, b.STATUS,
                   l.LINE_ID, l.LINE_REF, s.SECTION_CODE, s.SECTION_NAME, l.REQUIREMENT_TEXT, l.ANSWER_TEXT, l.STATUS,
                   l.ORIGIN, l.SOURCE_WHERE, l.SOURCE_RELEASE, o.USER_ID, o.LOGIN, o.DISPLAY_NAME, l.APPROVED_AT,
                   l.NAME_FOUND
              FROM DS_BID_REQUIREMENT_LINE l
              JOIN DS_BID_BID b ON b.BID_ID = l.BID_ID
              JOIN DS_BID_SECTION s ON s.SECTION_ID = l.SECTION_ID
              LEFT JOIN DS_IAM_USER o ON o.USER_ID = l.OWNER_ID
            """;

    private static BidLine bidLine(ResultSet rs, int n) throws SQLException {
        return new BidLine(rs.getLong(1), rs.getString(2), rs.getString(3), rs.getString(4), rs.getString(5),
                rs.getString(6), rs.getString(7), rs.getString(8), rs.getLong(9), rs.getString(10), rs.getString(11),
                rs.getString(12), rs.getString(13), rs.getString(14), rs.getString(15), rs.getString(16),
                rs.getString(17), rs.getString(18), person(rs, 19), instant(rs, 22), rs.getString(23));
    }

    /** Approved or locked lines with an answer that have not been promoted yet, bid by bid in the bank's order. */
    public List<BidLine> promotable() {
        return jdbc.sql(LINE_SELECT + """
                 WHERE l.STATUS IN ('APPROVED','LOCKED') AND l.ANSWER_TEXT IS NOT NULL
                   AND NOT EXISTS (SELECT 1 FROM DS_LIB_PROMOTION p WHERE p.LINE_ID = l.LINE_ID)
                 ORDER BY b.BID_REF, s.SORT_ORDER, l.SORT_ORDER, l.LINE_REF""")
                .query(LibraryDao::bidLine).list();
    }

    public Optional<BidLine> bidLine(String bidRef, String lineRef) {
        return jdbc.sql(LINE_SELECT + " WHERE b.BID_REF = :b AND l.LINE_REF = :l").param("b", bidRef).param("l", lineRef)
                .query(LibraryDao::bidLine).optional();
    }

    public boolean promoted(long lineId) {
        return jdbc.sql("SELECT COUNT(*) FROM DS_LIB_PROMOTION WHERE LINE_ID = :l").param("l", lineId)
                .query(Integer.class).single() > 0;
    }

    public void insertPromotion(long bidId, long lineId, long answerId, Long lineOwnerId, long by, Instant at,
                                String namesRemoved, String bu, String productLine, String actor) {
        jdbc.sql("""
                INSERT INTO DS_LIB_PROMOTION (BID_ID, LINE_ID, ANSWER_ID, LINE_OWNER_ID, PROMOTED_BY, PROMOTED_AT,
                       NAMES_REMOVED, BU_CODE, PRODUCT_LINE, SCOPE_VALUE, CREATED_BY)
                VALUES (:b, :l, :a, :o, :by, :at, :names, :bu, :pl, :pl, :actor)""")
                .param("b", bidId).param("l", lineId).param("a", answerId).param("o", lineOwnerId).param("by", by)
                .param("at", Timestamp.from(at)).param("names", namesRemoved).param("bu", bu).param("pl", productLine)
                .param("actor", actor)
                .update();
    }

    public record PromotionRow(String bidRef, String bidTitle, String lineRef, String requirement, String lineAnswer,
                               Person lineOwner, String answerRef, String answerStatus, String question,
                               Person promotedBy, Instant promotedAt, String namesRemoved, String bu,
                               String productLine) {
    }

    /** Every promotion, newest first. */
    public List<PromotionRow> promotions() {
        return jdbc.sql("""
                SELECT b.BID_REF, b.TITLE, l.LINE_REF, l.REQUIREMENT_TEXT, l.ANSWER_TEXT,
                       o.USER_ID, o.LOGIN, o.DISPLAY_NAME, a.ANSWER_REF, a.STATUS, a.QUESTION,
                       u.USER_ID, u.LOGIN, u.DISPLAY_NAME, p.PROMOTED_AT, p.NAMES_REMOVED, p.BU_CODE, p.PRODUCT_LINE
                  FROM DS_LIB_PROMOTION p
                  JOIN DS_BID_BID b ON b.BID_ID = p.BID_ID
                  JOIN DS_BID_REQUIREMENT_LINE l ON l.LINE_ID = p.LINE_ID
                  JOIN DS_LIB_ANSWER a ON a.ANSWER_ID = p.ANSWER_ID
                  JOIN DS_IAM_USER u ON u.USER_ID = p.PROMOTED_BY
                  LEFT JOIN DS_IAM_USER o ON o.USER_ID = p.LINE_OWNER_ID
                 ORDER BY p.PROMOTED_AT DESC, p.PROMOTION_ID DESC""")
                .query((rs, n) -> new PromotionRow(rs.getString(1), rs.getString(2), rs.getString(3), rs.getString(4),
                        rs.getString(5), person(rs, 6), rs.getString(9), rs.getString(10), rs.getString(11),
                        person(rs, 12), instant(rs, 15), rs.getString(16), rs.getString(17), rs.getString(18)))
                .list();
    }

    // ================================================================== proof

    public record ProofRow(long id, String ref, String kind, String title, String summary, String clientName,
                           String clientLabel, String consent, LocalDate useUntil, String segment, String status,
                           Person owner, String legalNote, Person legalBy, Instant legalAt, String retireReason,
                           int useCount, String bu, String productLine, String region, long version) {
    }

    private static final String PROOF_SELECT = """
            SELECT p.PROOF_ID, p.PROOF_REF, p.KIND, p.TITLE, p.SUMMARY, p.CLIENT_NAME, p.CLIENT_LABEL, p.CONSENT_TEXT,
                   p.USE_UNTIL, p.SEGMENT, p.STATUS, o.USER_ID, o.LOGIN, o.DISPLAY_NAME, p.LEGAL_NOTE,
                   g.USER_ID, g.LOGIN, g.DISPLAY_NAME, p.LEGAL_AT, p.RETIRE_REASON, p.USE_COUNT, p.BU_CODE,
                   p.PRODUCT_LINE, p.REGION_CODE, p.VERSION_NO
              FROM DS_LIB_PROOF p
              JOIN DS_IAM_USER o ON o.USER_ID = p.OWNER_ID
              LEFT JOIN DS_IAM_USER g ON g.USER_ID = p.LEGAL_BY
            """;

    private static ProofRow proofRow(ResultSet rs, int n) throws SQLException {
        return new ProofRow(rs.getLong(1), rs.getString(2), rs.getString(3), rs.getString(4), rs.getString(5),
                rs.getString(6), rs.getString(7), rs.getString(8), rs.getDate(9).toLocalDate(), rs.getString(10),
                rs.getString(11), person(rs, 12), rs.getString(15), person(rs, 16), instant(rs, 19), rs.getString(20),
                rs.getInt(21), rs.getString(22), rs.getString(23), rs.getString(24), rs.getLong(25));
    }

    public List<ProofRow> proofs() {
        return jdbc.sql(PROOF_SELECT + " ORDER BY p.TITLE, p.PROOF_REF").query(LibraryDao::proofRow).list();
    }

    public Optional<ProofRow> proof(String ref) {
        return jdbc.sql(PROOF_SELECT + " WHERE p.PROOF_REF = :ref").param("ref", ref).query(LibraryDao::proofRow).optional();
    }

    public record NewProof(String kind, String title, String summary, String clientName, String clientLabel,
                           String consent, LocalDate useUntil, String segment, long ownerId, String bu,
                           String productLine, String region) {
    }

    public String insertProof(NewProof p, String actor) {
        KeyHolder kh = new GeneratedKeyHolder();
        String temp = "NEW-" + java.util.UUID.randomUUID().toString().substring(0, 30);
        jdbc.sql("""
                INSERT INTO DS_LIB_PROOF (PROOF_REF, KIND, TITLE, SUMMARY, CLIENT_NAME, CLIENT_LABEL, CONSENT_TEXT,
                       USE_UNTIL, SEGMENT, STATUS, OWNER_ID, BU_CODE, PRODUCT_LINE, REGION_CODE, SCOPE_VALUE, CREATED_BY)
                VALUES (:ref, :kind, :title, :summary, :client, :label, :consent, :until, :segment, 'DRAFT', :owner,
                        :bu, :pl, :region, :pl, :actor)""")
                .param("ref", temp).param("kind", p.kind()).param("title", p.title()).param("summary", p.summary())
                .param("client", p.clientName()).param("label", p.clientLabel()).param("consent", p.consent())
                .param("until", Date.valueOf(p.useUntil())).param("segment", p.segment()).param("owner", p.ownerId())
                .param("bu", p.bu()).param("pl", p.productLine()).param("region", p.region()).param("actor", actor)
                .update(kh, "PROOF_ID");
        long id = kh.getKey().longValue();
        String ref = String.format("PRF-%04d", id);
        jdbc.sql("UPDATE DS_LIB_PROOF SET PROOF_REF = :ref WHERE PROOF_ID = :id").param("ref", ref).param("id", id).update();
        return ref;
    }

    public int updateProof(long id, long version, Map<String, Object> columns, String actor) {
        return update("DS_LIB_PROOF", "PROOF_ID", id, version, columns, actor);
    }

    public void recordProofUse(long proofId, long userId, String usedFor, Instant at) {
        jdbc.sql("INSERT INTO DS_LIB_PROOF_USE (PROOF_ID, USED_BY, USED_FOR, USED_AT) VALUES (:p, :u, :f, :at)")
                .param("p", proofId).param("u", userId).param("f", usedFor).param("at", Timestamp.from(at)).update();
        jdbc.sql("UPDATE DS_LIB_PROOF SET USE_COUNT = USE_COUNT + 1 WHERE PROOF_ID = :p").param("p", proofId).update();
    }

    // ================================================================== idempotency

    public record Idem(String operation, String requestHash, String ref) {
    }

    public Optional<Idem> idempotency(String key, String login) {
        return jdbc.sql("SELECT OPERATION, REQUEST_HASH, RESOURCE_REF FROM DS_LIB_IDEMPOTENCY WHERE IDEM_KEY = :k AND ACTOR_LOGIN = :l")
                .param("k", key).param("l", login)
                .query((rs, n) -> new Idem(rs.getString(1), rs.getString(2), rs.getString(3))).optional();
    }

    public void saveIdempotency(String key, String login, String operation, String hash, String ref) {
        jdbc.sql("""
                INSERT INTO DS_LIB_IDEMPOTENCY (IDEM_KEY, ACTOR_LOGIN, OPERATION, REQUEST_HASH, RESOURCE_REF)
                VALUES (:k, :l, :o, :h, :r)""")
                .param("k", key).param("l", login).param("o", operation).param("h", hash).param("r", ref).update();
    }

    // ================================================================== helpers

    private int update(String table, String idColumn, long id, long version, Map<String, Object> columns, String actor) {
        StringJoiner set = new StringJoiner(", ");
        List<Object[]> params = new ArrayList<>();
        int i = 0;
        for (Map.Entry<String, Object> e : columns.entrySet()) {
            String p = "c" + i++;
            set.add(e.getKey() + " = :" + p);
            Object v = e.getValue();
            if (v instanceof LocalDate d) {
                v = Date.valueOf(d);
            } else if (v instanceof Instant t) {
                v = Timestamp.from(t);
            }
            params.add(new Object[] {p, v});
        }
        set.add("VERSION_NO = VERSION_NO + 1");
        set.add("UPDATED_BY = :actor");
        set.add("UPDATED_AT = CURRENT_TIMESTAMP");
        JdbcClient.StatementSpec spec = jdbc.sql("UPDATE " + table + " SET " + set + " WHERE " + idColumn
                + " = :id AND VERSION_NO = :v").param("id", id).param("v", version).param("actor", actor);
        for (Object[] p : params) {
            spec = spec.param((String) p[0], p[1]);
        }
        return spec.update();
    }

    private static Person person(ResultSet rs, int col) throws SQLException {
        long id = rs.getLong(col);
        return rs.wasNull() ? null : new Person(id, rs.getString(col + 1), rs.getString(col + 2));
    }

    private static Instant instant(ResultSet rs, int col) throws SQLException {
        Timestamp t = rs.getTimestamp(col);
        return t == null ? null : t.toInstant();
    }
}
