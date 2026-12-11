package com.intellect.dealstudio.bid;

import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.TreeSet;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** Bids, their lines, flags and sign-offs. Column names in dynamic updates come from code, never from a request. */
@Repository
public class BidDao {

    private final JdbcClient jdbc;

    public BidDao(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    // ------------------------------------------------------------------ records

    public record Person(long userId, String login, String name) {
    }

    public record BidRow(long bidId, String bidRef, String title, String accountName, String productLine,
                         String regionCode, String oppType, String stageCode, String release, Instant dueAt,
                         long scaleId, BigDecimal dayRate, String dayRateCcy, Integer totalLines, String status,
                         String buCode, long version, Person bidManager, Person commercialSigner,
                         Person productSigner, Person finalApprover, String scaleName, String oppRef) {
    }

    public record SectionRow(String code, String name, Person owner, Integer totalLines, int loaded, int approved) {
    }

    public record LineRow(long lineId, long bidId, String ref, String sectionCode, String sectionName, String priority,
                          String requirement, String answer, String fit, String band, String origin, String status,
                          Person owner, Person waitingFor, Instant stateSince, String sourceWhere,
                          String sourceRelease, String sourcePassage, String approvedText, String changedWhy,
                          String downgradeFrom, String downgradeReason, String nameFound, BigDecimal costDays,
                          String costNote, BigDecimal partnerCost, String partnerCostPer, String partnerCostNote,
                          String promiseRelease, String promiseDate, String claimSays, String claimSource,
                          String claimFix, String returnNote, Person returnNoteBy, Person approvedBy,
                          String approvedOnLabel, Instant approvedAt, long version, Set<String> flags,
                          Set<String> signedKinds, Long contentById, Person waitingForPerson) {
    }

    public record ScaleCode(String bankCode, String label, BigDecimal score, String moneyRule, String note) {
    }

    // ------------------------------------------------------------------ bids

    private static final String BID_SELECT = """
            SELECT b.BID_ID, b.BID_REF, b.TITLE, b.ACCOUNT_NAME, b.PRODUCT_LINE, b.REGION_CODE, b.OPP_TYPE, b.STAGE_CODE,
                   b.PRODUCT_RELEASE, b.DUE_AT, b.SCALE_ID, b.DAY_RATE, b.DAY_RATE_CCY, b.TOTAL_LINES, b.STATUS, b.BU_CODE,
                   b.VERSION_NO,
                   m.USER_ID, m.LOGIN, m.DISPLAY_NAME, c.USER_ID, c.LOGIN, c.DISPLAY_NAME,
                   p.USER_ID, p.LOGIN, p.DISPLAY_NAME, f.USER_ID, f.LOGIN, f.DISPLAY_NAME, sc.SCALE_NAME, b.OPP_REF
              FROM DS_BID_BID b
              JOIN DS_BID_RESPONSE_SCALE sc ON sc.SCALE_ID = b.SCALE_ID
              JOIN DS_IAM_USER m ON m.USER_ID = b.BID_MANAGER_ID
              JOIN DS_IAM_USER c ON c.USER_ID = b.COMMERCIAL_SIGNER_ID
              JOIN DS_IAM_USER p ON p.USER_ID = b.PRODUCT_SIGNER_ID
              LEFT JOIN DS_IAM_USER f ON f.USER_ID = b.FINAL_APPROVER_ID
            """;

    public List<BidRow> bids() {
        return jdbc.sql(BID_SELECT + " ORDER BY b.DUE_AT, b.BID_REF").query(BidDao::bid).list();
    }

    public Optional<BidRow> bid(String ref) {
        return jdbc.sql(BID_SELECT + " WHERE b.BID_REF = :ref").param("ref", ref).query(BidDao::bid).optional();
    }

    private static BidRow bid(ResultSet rs, int n) throws SQLException {
        return new BidRow(rs.getLong(1), rs.getString(2), rs.getString(3), rs.getString(4), rs.getString(5),
                rs.getString(6), rs.getString(7), rs.getString(8), rs.getString(9), instant(rs.getTimestamp(10)),
                rs.getLong(11), rs.getBigDecimal(12), rs.getString(13), (Integer) rs.getObject(14, Integer.class),
                rs.getString(15), rs.getString(16), rs.getLong(17),
                person(rs, 18), person(rs, 21), person(rs, 24), person(rs, 27), rs.getString(30), rs.getString(31));
    }

    public List<SectionRow> sections(long bidId) {
        return jdbc.sql("""
                SELECT s.SECTION_CODE, s.SECTION_NAME, u.USER_ID, u.LOGIN, u.DISPLAY_NAME, s.TOTAL_LINES,
                       (SELECT COUNT(*) FROM DS_BID_REQUIREMENT_LINE l WHERE l.SECTION_ID = s.SECTION_ID),
                       (SELECT COUNT(*) FROM DS_BID_REQUIREMENT_LINE l WHERE l.SECTION_ID = s.SECTION_ID AND l.STATUS = 'APPROVED')
                  FROM DS_BID_SECTION s LEFT JOIN DS_IAM_USER u ON u.USER_ID = s.OWNER_ID
                 WHERE s.BID_ID = :b ORDER BY s.SORT_ORDER""")
                .param("b", bidId)
                .query((rs, n) -> new SectionRow(rs.getString(1), rs.getString(2), person(rs, 3),
                        (Integer) rs.getObject(6, Integer.class), rs.getInt(7), rs.getInt(8)))
                .list();
    }

    public List<ScaleCode> scaleCodes(long scaleId) {
        return jdbc.sql("""
                SELECT BANK_CODE, LABEL, SCORE, MONEY_RULE, NOTE FROM DS_BID_SCALE_CODE
                 WHERE SCALE_ID = :s ORDER BY SORT_ORDER""")
                .param("s", scaleId)
                .query((rs, n) -> new ScaleCode(rs.getString(1), rs.getString(2), rs.getBigDecimal(3), rs.getString(4),
                        rs.getString(5)))
                .list();
    }

    /** Our fit code to the bank's code, for one scale. */
    public Map<String, String> scaleFits(long scaleId) {
        Map<String, String> out = new LinkedHashMap<>();
        jdbc.sql("SELECT OUR_FIT, BANK_CODE FROM DS_BID_SCALE_FIT WHERE SCALE_ID = :s")
                .param("s", scaleId)
                .query((rs, n) -> out.put(rs.getString(1), rs.getString(2)))
                .list();
        return out;
    }

    public Optional<Person> teamMember(long bidId, String login) {
        return jdbc.sql("""
                SELECT u.USER_ID, u.LOGIN, u.DISPLAY_NAME FROM DS_BID_TEAM t JOIN DS_IAM_USER u ON u.USER_ID = t.USER_ID
                 WHERE t.BID_ID = :b AND u.LOGIN = :l""")
                .param("b", bidId).param("l", login)
                .query((rs, n) -> person(rs, 1))
                .optional();
    }

    public List<ApprovalRule.SignoffRule> signoffRules() {
        return jdbc.sql("SELECT FLAG_CODE, SIGNER_KIND, PRIORITY FROM DS_BID_SIGNOFF_RULE ORDER BY PRIORITY")
                .query((rs, n) -> new ApprovalRule.SignoffRule(rs.getString(1), rs.getString(2), rs.getInt(3)))
                .list();
    }

    /** The product releases a dated line may promise: release code to its date label. */
    public Map<String, String> releases(String productLine) {
        Map<String, String> out = new LinkedHashMap<>();
        jdbc.sql("""
                SELECT VALUE_CODE, LABEL FROM DS_CFG_LIST_VALUE
                 WHERE LIST_CODE = 'PRODUCT_RELEASE' AND ACTIVE = 'Y'
                   AND (SCOPE_TYPE = 'GLOBAL' OR SCOPE_VALUE = :pl)
                 ORDER BY SORT_ORDER""")
                .param("pl", productLine)
                .query((rs, n) -> out.put(rs.getString(1), rs.getString(2)))
                .list();
        return out;
    }

    // ------------------------------------------------------------------ lines

    private static final String LINE_SELECT = """
            SELECT l.LINE_ID, l.BID_ID, l.LINE_REF, s.SECTION_CODE, s.SECTION_NAME, l.PRIORITY, l.REQUIREMENT_TEXT,
                   l.ANSWER_TEXT, l.OUR_FIT, l.BAND, l.ORIGIN, l.STATUS,
                   o.USER_ID, o.LOGIN, o.DISPLAY_NAME, w.USER_ID, w.LOGIN, w.DISPLAY_NAME,
                   l.STATE_SINCE, l.SOURCE_WHERE, l.SOURCE_RELEASE, l.SOURCE_PASSAGE, l.APPROVED_TEXT, l.CHANGED_WHY,
                   l.DOWNGRADE_FROM, l.DOWNGRADE_REASON, l.NAME_FOUND, l.COST_DAYS, l.COST_NOTE, l.PARTNER_COST,
                   l.PARTNER_COST_PER, l.PARTNER_COST_NOTE, l.PROMISE_RELEASE, l.PROMISE_DATE, l.CLAIM_SAYS,
                   l.CLAIM_SOURCE, l.CLAIM_FIX, l.RETURN_NOTE,
                   r.USER_ID, r.LOGIN, r.DISPLAY_NAME, a.USER_ID, a.LOGIN, a.DISPLAY_NAME,
                   l.APPROVED_ON_LABEL, l.APPROVED_AT, l.VERSION_NO, l.SIGNED_KINDS, l.CONTENT_BY_ID
              FROM DS_BID_REQUIREMENT_LINE l
              JOIN DS_BID_SECTION s ON s.SECTION_ID = l.SECTION_ID
              LEFT JOIN DS_IAM_USER o ON o.USER_ID = l.OWNER_ID
              LEFT JOIN DS_IAM_USER w ON w.USER_ID = l.WAITING_FOR_ID
              LEFT JOIN DS_IAM_USER r ON r.USER_ID = l.RETURN_NOTE_BY
              LEFT JOIN DS_IAM_USER a ON a.USER_ID = l.APPROVED_BY
            """;

    public List<LineRow> lines(long bidId) {
        Map<Long, Set<String>> flags = openFlags(bidId);
        return jdbc.sql(LINE_SELECT + " WHERE l.BID_ID = :b ORDER BY l.SORT_ORDER, l.LINE_REF")
                .param("b", bidId)
                .query((rs, n) -> line(rs, flags))
                .list();
    }

    public Optional<LineRow> line(long bidId, String ref) {
        Optional<Long> id = jdbc.sql("SELECT LINE_ID FROM DS_BID_REQUIREMENT_LINE WHERE BID_ID = :b AND LINE_REF = :r")
                .param("b", bidId).param("r", ref).query(Long.class).optional();
        if (id.isEmpty()) {
            return Optional.empty();
        }
        Map<Long, Set<String>> flags = openFlags(bidId);
        return jdbc.sql(LINE_SELECT + " WHERE l.LINE_ID = :id")
                .param("id", id.get())
                .query((rs, n) -> line(rs, flags))
                .optional();
    }

    private Map<Long, Set<String>> openFlags(long bidId) {
        Map<Long, Set<String>> out = new HashMap<>();
        jdbc.sql("""
                SELECT f.LINE_ID, f.FLAG_CODE FROM DS_BID_LINE_FLAG f
                  JOIN DS_BID_REQUIREMENT_LINE l ON l.LINE_ID = f.LINE_ID
                 WHERE l.BID_ID = :b AND f.CLEARED_AT IS NULL""")
                .param("b", bidId)
                .query((rs, n) -> out.computeIfAbsent(rs.getLong(1), k -> new TreeSet<>()).add(rs.getString(2)))
                .list();
        return out;
    }

    private static LineRow line(ResultSet rs, Map<Long, Set<String>> flags) throws SQLException {
        long id = rs.getLong(1);
        return new LineRow(id, rs.getLong(2), rs.getString(3), rs.getString(4), rs.getString(5), rs.getString(6),
                rs.getString(7), rs.getString(8), rs.getString(9), rs.getString(10), rs.getString(11), rs.getString(12),
                person(rs, 13), person(rs, 16), instant(rs.getTimestamp(19)), rs.getString(20), rs.getString(21),
                rs.getString(22), rs.getString(23), rs.getString(24), rs.getString(25), rs.getString(26),
                rs.getString(27), rs.getBigDecimal(28), rs.getString(29), rs.getBigDecimal(30), rs.getString(31),
                rs.getString(32), rs.getString(33), rs.getString(34), rs.getString(35), rs.getString(36),
                rs.getString(37), rs.getString(38), person(rs, 39), person(rs, 42), rs.getString(45),
                instant(rs.getTimestamp(46)), rs.getLong(47), Set.copyOf(flags.getOrDefault(id, Set.of())),
                kinds(rs.getString(48)), nullableLong(rs, 49), person(rs, 16));
    }

    private static Long nullableLong(ResultSet rs, int col) throws SQLException {
        long v = rs.getLong(col);
        return rs.wasNull() ? null : v;
    }

    /** A deal team member with the role they play on the bid ("Functional lead") and their job title. */
    public record TeamMember(long userId, String login, String name, String jobTitle, String bidRole) {
    }

    public List<TeamMember> teamMembers(long bidId) {
        return jdbc.sql("""
                SELECT u.USER_ID, u.LOGIN, u.DISPLAY_NAME, u.JOB_TITLE, t.TEAM_ROLE
                  FROM DS_BID_TEAM t JOIN DS_IAM_USER u ON u.USER_ID = t.USER_ID
                 WHERE t.BID_ID = :b ORDER BY u.DISPLAY_NAME, u.USER_ID""")
                .param("b", bidId)
                .query((rs, n) -> new TeamMember(rs.getLong(1), rs.getString(2), rs.getString(3), rs.getString(4),
                        rs.getString(5)))
                .list();
    }

    /** Everyone on the bid's team. */
    public List<Person> team(long bidId) {
        return jdbc.sql("""
                SELECT u.USER_ID, u.LOGIN, u.DISPLAY_NAME FROM DS_BID_TEAM t JOIN DS_IAM_USER u ON u.USER_ID = t.USER_ID
                 WHERE t.BID_ID = :b ORDER BY u.DISPLAY_NAME""")
                .param("b", bidId)
                .query((rs, n) -> person(rs, 1))
                .list();
    }

    /**
     * Updates the given columns where the version still matches, bumping it. Returns the rows changed (0 = stale).
     * Column names are constants chosen by the service.
     */
    public int updateLine(long lineId, long expectedVersion, Map<String, Object> columns, String actor) {
        List<String> sets = new ArrayList<>();
        Map<String, Object> params = new HashMap<>();
        int i = 0;
        for (Map.Entry<String, Object> e : columns.entrySet()) {
            if (!e.getKey().matches("[A-Z_]+")) {
                throw new IllegalArgumentException("Not a column name: " + e.getKey());
            }
            String p = "p" + i++;
            sets.add(e.getKey() + " = :" + p);
            params.put(p, e.getValue());
        }
        String sql = "UPDATE DS_BID_REQUIREMENT_LINE SET " + String.join(", ", sets)
                + (sets.isEmpty() ? "" : ", ")
                + "VERSION_NO = VERSION_NO + 1, UPDATED_BY = :actor, UPDATED_AT = CURRENT_TIMESTAMP"
                + " WHERE LINE_ID = :id AND VERSION_NO = :v";
        return jdbc.sql(sql).params(params).param("actor", actor).param("id", lineId).param("v", expectedVersion)
                .update();
    }

    public void raiseFlag(long lineId, String flag, String actor) {
        jdbc.sql("""
                INSERT INTO DS_BID_LINE_FLAG (LINE_ID, FLAG_CODE, RAISED_BY)
                SELECT :id, :f, :a FROM DUAL
                 WHERE NOT EXISTS (SELECT 1 FROM DS_BID_LINE_FLAG
                                    WHERE LINE_ID = :id AND FLAG_CODE = :f AND CLEARED_AT IS NULL)""")
                .param("id", lineId).param("f", flag).param("a", actor)
                .update();
    }

    public void clearFlag(long lineId, String flag, String actor) {
        jdbc.sql("""
                UPDATE DS_BID_LINE_FLAG SET CLEARED_BY = :a, CLEARED_AT = CURRENT_TIMESTAMP
                 WHERE LINE_ID = :id AND FLAG_CODE = :f AND CLEARED_AT IS NULL""")
                .param("id", lineId).param("f", flag).param("a", actor)
                .update();
    }

    public void recordSignoff(long lineId, String flag, long signerId, String decision, String note, long decidedBy) {
        jdbc.sql("""
                INSERT INTO DS_BID_SIGNOFF (LINE_ID, FLAG_CODE, SIGNER_ID, DECISION, NOTE, DECIDED_BY)
                VALUES (:l, :f, :s, :d, :n, :by)""")
                .param("l", lineId).param("f", flag).param("s", signerId).param("d", decision).param("n", note)
                .param("by", decidedBy)
                .update();
    }

    // ------------------------------------------------------------------ helpers

    private static Person person(ResultSet rs, int col) throws SQLException {
        long id = rs.getLong(col);
        return rs.wasNull() ? null : new Person(id, rs.getString(col + 1), rs.getString(col + 2));
    }

    private static Set<String> kinds(String csv) {
        Set<String> out = new TreeSet<>();
        if (csv != null) {
            for (String k : csv.split(",")) {
                if (!k.isBlank()) {
                    out.add(k.strip());
                }
            }
        }
        return Set.copyOf(out);
    }

    private static Instant instant(Timestamp t) {
        return t == null ? null : t.toInstant();
    }
}
