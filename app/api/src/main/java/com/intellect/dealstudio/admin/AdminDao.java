package com.intellect.dealstudio.admin;

import java.sql.Date;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * SQL for the admin area: people, grants and grant requests, the access review, lists and their values, the product
 * line registry and owner groups. Tables come from V1 (people, grants, lists, scopes) and V130 (requests, reviews,
 * product line details).
 */
@Repository
public class AdminDao {

    private final JdbcClient jdbc;

    public AdminDao(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    // ================================================================== people

    public record PersonRow(long userId, String login, String name, String email, String jobTitle, String region,
                            String source, String status, String bu, long version, Instant createdAt) {
    }

    private static final String PERSON = """
            SELECT USER_ID, LOGIN, DISPLAY_NAME, EMAIL, JOB_TITLE, REGION_CODE, SOURCE, STATUS, BU_CODE, VERSION_NO, CREATED_AT
              FROM DS_IAM_USER""";

    private static PersonRow person(ResultSet rs) throws SQLException {
        return new PersonRow(rs.getLong(1), rs.getString(2), rs.getString(3), rs.getString(4), rs.getString(5),
                rs.getString(6), rs.getString(7), rs.getString(8), rs.getString(9), rs.getLong(10), instant(rs.getTimestamp(11)));
    }

    public List<PersonRow> people() {
        return jdbc.sql(PERSON + " ORDER BY DISPLAY_NAME, LOGIN").query((rs, n) -> person(rs)).list();
    }

    public Optional<PersonRow> person(String login) {
        return jdbc.sql(PERSON + " WHERE LOGIN = :l").param("l", login).query((rs, n) -> person(rs)).optional();
    }

    public long addPerson(String login, String name, String email, String jobTitle, String region, String bu, String by) {
        jdbc.sql("""
                INSERT INTO DS_IAM_USER (LOGIN, DISPLAY_NAME, EMAIL, JOB_TITLE, REGION_CODE, SOURCE, BU_CODE, CREATED_BY)
                VALUES (:l, :n, :e, :j, :r, 'MANUAL', :bu, :by)""")
                .param("l", login).param("n", name).param("e", email).param("j", jobTitle).param("r", region)
                .param("bu", bu).param("by", by).update();
        return jdbc.sql("SELECT USER_ID FROM DS_IAM_USER WHERE LOGIN = :l").param("l", login).query(Long.class).single();
    }

    public int updatePerson(long userId, long version, String name, String email, String jobTitle, String region,
                            String status, String by) {
        return jdbc.sql("""
                UPDATE DS_IAM_USER SET DISPLAY_NAME = :n, EMAIL = :e, JOB_TITLE = :j, REGION_CODE = :r, STATUS = :s,
                       VERSION_NO = VERSION_NO + 1, UPDATED_BY = :by, UPDATED_AT = SYSTIMESTAMP
                 WHERE USER_ID = :id AND VERSION_NO = :v""")
                .param("n", name).param("e", email).param("j", jobTitle).param("r", region).param("s", status)
                .param("by", by).param("id", userId).param("v", version).update();
    }

    // ================================================================== roles and scopes

    public record RoleRow(String code, String name, String kind, String group, String description, boolean wholeScope) {
    }

    public List<RoleRow> roles() {
        return jdbc.sql("""
                SELECT ROLE_CODE, ROLE_NAME, ROLE_KIND, ROLE_GROUP, DESCRIPTION, READS_WHOLE_SCOPE FROM DS_IAM_ROLE
                 ORDER BY ROLE_GROUP, ROLE_NAME""")
                .query((rs, n) -> new RoleRow(rs.getString(1), rs.getString(2), rs.getString(3), rs.getString(4),
                        rs.getString(5), "Y".equals(rs.getString(6))))
                .list();
    }

    public record ScopeRow(String type, String code, String name, String bu, boolean active) {
    }

    public List<ScopeRow> scopes() {
        return jdbc.sql("""
                SELECT s.SCOPE_TYPE, s.SCOPE_CODE, s.SCOPE_NAME, COALESCE(s.BU_CODE, p.SCOPE_CODE), s.ACTIVE
                  FROM DS_CFG_SCOPE s LEFT JOIN DS_CFG_SCOPE p ON p.SCOPE_ID = s.PARENT_ID AND p.SCOPE_TYPE = 'BU'
                 ORDER BY s.SCOPE_TYPE, s.SCOPE_NAME""")
                .query((rs, n) -> new ScopeRow(rs.getString(1), rs.getString(2), rs.getString(3),
                        "BU".equals(rs.getString(1)) ? rs.getString(2) : rs.getString(4), "Y".equals(rs.getString(5))))
                .list();
    }

    public record DealRow(long bidId, String ref, String account, String title, String bu, String productLine,
                          String region, String oppType, String status) {
    }

    private static final String DEAL = """
            SELECT BID_ID, BID_REF, ACCOUNT_NAME, TITLE, BU_CODE, PRODUCT_LINE, REGION_CODE, OPP_TYPE, STATUS FROM DS_BID_BID""";

    private static DealRow deal(ResultSet rs) throws SQLException {
        return new DealRow(rs.getLong(1), rs.getString(2), rs.getString(3), rs.getString(4), rs.getString(5),
                rs.getString(6), rs.getString(7), rs.getString(8), rs.getString(9));
    }

    public List<DealRow> openDeals() {
        return jdbc.sql(DEAL + " WHERE STATUS = 'OPEN' ORDER BY BID_REF").query((rs, n) -> deal(rs)).list();
    }

    public Optional<DealRow> deal(String ref) {
        return jdbc.sql(DEAL + " WHERE BID_REF = :r").param("r", ref).query((rs, n) -> deal(rs)).optional();
    }

    public Optional<DealRow> deal(long bidId) {
        return jdbc.sql(DEAL + " WHERE BID_ID = :id").param("id", bidId).query((rs, n) -> deal(rs)).optional();
    }

    // ================================================================== grants

    public record GrantRow(long grantId, long userId, String login, String name, String role, String scopeType,
                           String scopeValue, String bu, String productLine, String region, String oppType, Long bidId,
                           LocalDate validTo, String grantedBy, String approvedBy, Instant reviewedAt, String revokedBy,
                           String revokeReason, long version, boolean active) {
    }

    private static final String GRANT = """
            SELECT g.GRANT_ID, g.USER_ID, u.LOGIN, u.DISPLAY_NAME, g.ROLE_CODE, g.SCOPE_TYPE, g.SCOPE_VALUE, g.BU_CODE,
                   g.PRODUCT_LINE, g.REGION_CODE, g.OPP_TYPE, g.BID_ID, g.VALID_TO, g.GRANTED_BY, g.APPROVED_BY,
                   g.REVIEWED_AT, g.REVOKED_BY, g.REVOKE_REASON, g.VERSION_NO,
                   CASE WHEN g.VALID_FROM <= CURRENT_TIMESTAMP AND (g.VALID_TO IS NULL OR g.VALID_TO >= TRUNC(CURRENT_TIMESTAMP))
                        THEN 'Y' ELSE 'N' END
              FROM DS_IAM_ROLE_GRANT g JOIN DS_IAM_USER u ON u.USER_ID = g.USER_ID""";

    private static GrantRow grant(ResultSet rs) throws SQLException {
        long bid = rs.getLong(12);
        Long bidId = rs.wasNull() ? null : bid;
        Date to = rs.getDate(13);
        return new GrantRow(rs.getLong(1), rs.getLong(2), rs.getString(3), rs.getString(4), rs.getString(5),
                rs.getString(6), rs.getString(7), rs.getString(8), rs.getString(9), rs.getString(10), rs.getString(11),
                bidId, to == null ? null : to.toLocalDate(), rs.getString(14), rs.getString(15),
                instant(rs.getTimestamp(16)), rs.getString(17), rs.getString(18), rs.getLong(19), "Y".equals(rs.getString(20)));
    }

    /** Every grant on the books (staff roles), with whether it is in force today. */
    public List<GrantRow> grants() {
        return jdbc.sql(GRANT + " WHERE g.ROOM_ID IS NULL ORDER BY u.DISPLAY_NAME, g.ROLE_CODE, g.GRANT_ID")
                .query((rs, n) -> grant(rs)).list();
    }

    public List<GrantRow> grantsOf(long userId) {
        return jdbc.sql(GRANT + " WHERE g.USER_ID = :u AND g.ROOM_ID IS NULL ORDER BY g.ROLE_CODE, g.GRANT_ID")
                .param("u", userId).query((rs, n) -> grant(rs)).list();
    }

    public Optional<GrantRow> grant(long grantId) {
        return jdbc.sql(GRANT + " WHERE g.GRANT_ID = :id").param("id", grantId).query((rs, n) -> grant(rs)).optional();
    }

    public long insertGrant(RequestRow r, String approvedBy) {
        jdbc.sql("""
                INSERT INTO DS_IAM_ROLE_GRANT (USER_ID, ROLE_CODE, SCOPE_TYPE, SCOPE_VALUE, BU_CODE, PRODUCT_LINE, REGION_CODE,
                                               OPP_TYPE, BID_ID, OWNER_GROUP_ID, VALID_TO, GRANTED_BY, APPROVED_BY, APPROVED_AT,
                                               CREATED_BY)
                VALUES (:u, :role, :st, :sv, :bu, :pl, :rg, :ot, :bid, :og, :to, :by, :ap, SYSTIMESTAMP, :by)""")
                .param("u", r.userId()).param("role", r.role()).param("st", r.scopeType()).param("sv", r.scopeValue())
                .param("bu", r.bu()).param("pl", r.productLine()).param("rg", r.region()).param("ot", r.oppType())
                .param("bid", r.bidId()).param("og", r.ownerGroupId())
                .param("to", r.validTo() == null ? null : Date.valueOf(r.validTo()))
                .param("by", r.requestedBy()).param("ap", approvedBy).update();
        return jdbc.sql("SELECT MAX(GRANT_ID) FROM DS_IAM_ROLE_GRANT WHERE USER_ID = :u AND ROLE_CODE = :r")
                .param("u", r.userId()).param("r", r.role()).query(Long.class).single();
    }

    /** The database's own date, so a grant closed "yesterday" is out of force for every reader at once. */
    public LocalDate dbToday() {
        return jdbc.sql("SELECT TRUNC(CURRENT_TIMESTAMP) FROM DUAL").query(Date.class).single().toLocalDate();
    }

    public int revokeGrant(long grantId, long version, String by, String reason) {
        LocalDate yesterday = dbToday().minusDays(1);
        return jdbc.sql("""
                UPDATE DS_IAM_ROLE_GRANT SET VALID_TO = :to, REVOKED_BY = :by, REVOKED_AT = SYSTIMESTAMP, REVOKE_REASON = :why,
                       VALID_FROM = CASE WHEN VALID_FROM > :to THEN :to ELSE VALID_FROM END,
                       VERSION_NO = VERSION_NO + 1, UPDATED_BY = :by, UPDATED_AT = SYSTIMESTAMP
                 WHERE GRANT_ID = :id AND VERSION_NO = :v""")
                .param("to", Date.valueOf(yesterday)).param("by", by).param("why", reason).param("id", grantId)
                .param("v", version).update();
    }

    public void markReviewed(long grantId) {
        jdbc.sql("UPDATE DS_IAM_ROLE_GRANT SET REVIEWED_AT = SYSTIMESTAMP WHERE GRANT_ID = :id").param("id", grantId).update();
    }

    // ================================================================== grant requests

    public record RequestRow(long id, long userId, String login, String name, String role, String scopeType,
                             String scopeValue, String bu, String productLine, String region, String oppType, Long bidId,
                             Long ownerGroupId, LocalDate validTo, String reason, String status, String requestedBy,
                             Instant requestedAt, String decidedBy, String decisionNote, Long grantId, boolean teamAdded,
                             long version) {
    }

    private static final String REQUEST = """
            SELECT r.REQUEST_ID, r.USER_ID, u.LOGIN, u.DISPLAY_NAME, r.ROLE_CODE, r.SCOPE_TYPE, r.SCOPE_VALUE, r.BU_CODE,
                   r.PRODUCT_LINE, r.REGION_CODE, r.OPP_TYPE, r.BID_ID, r.OWNER_GROUP_ID, r.VALID_TO, r.REASON, r.STATUS,
                   r.REQUESTED_BY, r.REQUESTED_AT, r.DECIDED_BY, r.DECISION_NOTE, r.GRANT_ID, r.TEAM_ADDED, r.VERSION_NO
              FROM DS_IAM_GRANT_REQUEST r JOIN DS_IAM_USER u ON u.USER_ID = r.USER_ID""";

    private static RequestRow request(ResultSet rs) throws SQLException {
        Long bid = nullableLong(rs, 12);
        Long og = nullableLong(rs, 13);
        Date to = rs.getDate(14);
        Long grant = nullableLong(rs, 21);
        return new RequestRow(rs.getLong(1), rs.getLong(2), rs.getString(3), rs.getString(4), rs.getString(5),
                rs.getString(6), rs.getString(7), rs.getString(8), rs.getString(9), rs.getString(10), rs.getString(11),
                bid, og, to == null ? null : to.toLocalDate(), rs.getString(15), rs.getString(16), rs.getString(17),
                instant(rs.getTimestamp(18)), rs.getString(19), rs.getString(20), grant, "Y".equals(rs.getString(22)),
                rs.getLong(23));
    }

    public List<RequestRow> requests(String status) {
        if (status == null) {
            return jdbc.sql(REQUEST + " ORDER BY r.REQUEST_ID").query((rs, n) -> request(rs)).list();
        }
        return jdbc.sql(REQUEST + " WHERE r.STATUS = :s ORDER BY r.REQUEST_ID")
                .param("s", status).query((rs, n) -> request(rs)).list();
    }

    public List<RequestRow> requestsOf(long userId) {
        return jdbc.sql(REQUEST + " WHERE r.USER_ID = :u ORDER BY r.REQUEST_ID DESC")
                .param("u", userId).query((rs, n) -> request(rs)).list();
    }

    public Optional<RequestRow> request(long id) {
        return jdbc.sql(REQUEST + " WHERE r.REQUEST_ID = :id").param("id", id).query((rs, n) -> request(rs)).optional();
    }

    public long insertRequest(long userId, String role, String scopeType, String scopeValue, String bu, String pl,
                              String region, String oppType, Long bidId, Long ownerGroupId, LocalDate validTo,
                              String reason, String by) {
        jdbc.sql("""
                INSERT INTO DS_IAM_GRANT_REQUEST (USER_ID, ROLE_CODE, SCOPE_TYPE, SCOPE_VALUE, BU_CODE, PRODUCT_LINE, REGION_CODE,
                                                  OPP_TYPE, BID_ID, OWNER_GROUP_ID, VALID_TO, REASON, REQUESTED_BY, CREATED_BY)
                VALUES (:u, :role, :st, :sv, :bu, :pl, :rg, :ot, :bid, :og, :to, :why, :by, :by)""")
                .param("u", userId).param("role", role).param("st", scopeType).param("sv", scopeValue).param("bu", bu)
                .param("pl", pl).param("rg", region).param("ot", oppType).param("bid", bidId).param("og", ownerGroupId)
                .param("to", validTo == null ? null : Date.valueOf(validTo)).param("why", reason).param("by", by).update();
        return jdbc.sql("SELECT MAX(REQUEST_ID) FROM DS_IAM_GRANT_REQUEST WHERE USER_ID = :u AND REQUESTED_BY = :by")
                .param("u", userId).param("by", by).query(Long.class).single();
    }

    public int decideRequest(long id, long version, String status, String by, String note, Long grantId, boolean teamAdded) {
        return jdbc.sql("""
                UPDATE DS_IAM_GRANT_REQUEST SET STATUS = :s, DECIDED_BY = :by, DECIDED_AT = SYSTIMESTAMP, DECISION_NOTE = :note,
                       GRANT_ID = :g, TEAM_ADDED = :team, VERSION_NO = VERSION_NO + 1, UPDATED_BY = :by, UPDATED_AT = SYSTIMESTAMP
                 WHERE REQUEST_ID = :id AND VERSION_NO = :v AND STATUS = 'PENDING'""")
                .param("s", status).param("by", by).param("note", note).param("g", grantId)
                .param("team", teamAdded ? "Y" : "N").param("id", id).param("v", version).update();
    }

    public Optional<RequestRow> requestForGrant(long grantId) {
        return jdbc.sql(REQUEST + " WHERE r.GRANT_ID = :g").param("g", grantId).query((rs, n) -> request(rs)).optional();
    }

    // ================================================================== deal team (deal-scope grants)

    public boolean onTeam(long bidId, long userId) {
        return jdbc.sql("SELECT COUNT(*) FROM DS_BID_TEAM WHERE BID_ID = :b AND USER_ID = :u")
                .param("b", bidId).param("u", userId).query(Integer.class).single() > 0;
    }

    public void addToTeam(long bidId, long userId, String teamRole, String by) {
        jdbc.sql("INSERT INTO DS_BID_TEAM (BID_ID, USER_ID, TEAM_ROLE, ADDED_BY) VALUES (:b, :u, :r, :by)")
                .param("b", bidId).param("u", userId).param("r", teamRole).param("by", by).update();
    }

    public void removeFromTeam(long bidId, long userId) {
        jdbc.sql("DELETE FROM DS_BID_TEAM WHERE BID_ID = :b AND USER_ID = :u").param("b", bidId).param("u", userId).update();
    }

    // ================================================================== access review

    public record ReviewRow(long id, String period, LocalDate dueDate, String status, String preparedBy,
                            Instant submittedAt, String confirmedBy, Instant confirmedAt, String confirmNote,
                            String returnNote, long version) {
    }

    private static final String REVIEW = """
            SELECT REVIEW_ID, PERIOD_CODE, DUE_DATE, STATUS, PREPARED_BY, SUBMITTED_AT, CONFIRMED_BY, CONFIRMED_AT,
                   CONFIRM_NOTE, RETURN_NOTE, VERSION_NO FROM DS_IAM_ACCESS_REVIEW""";

    private static ReviewRow review(ResultSet rs) throws SQLException {
        return new ReviewRow(rs.getLong(1), rs.getString(2), rs.getDate(3).toLocalDate(), rs.getString(4), rs.getString(5),
                instant(rs.getTimestamp(6)), rs.getString(7), instant(rs.getTimestamp(8)), rs.getString(9),
                rs.getString(10), rs.getLong(11));
    }

    public Optional<ReviewRow> review(String period) {
        return jdbc.sql(REVIEW + " WHERE PERIOD_CODE = :p").param("p", period).query((rs, n) -> review(rs)).optional();
    }

    public Optional<ReviewRow> review(long id) {
        return jdbc.sql(REVIEW + " WHERE REVIEW_ID = :id").param("id", id).query((rs, n) -> review(rs)).optional();
    }

    /** The last confirmed review before this period. */
    public Optional<ReviewRow> lastConfirmed(String beforePeriod) {
        return jdbc.sql(REVIEW + " WHERE STATUS = 'CONFIRMED' AND PERIOD_CODE < :p ORDER BY PERIOD_CODE DESC")
                .param("p", beforePeriod).query((rs, n) -> review(rs)).list().stream().findFirst();
    }

    public long startReview(String period, LocalDate due, String by) {
        jdbc.sql("INSERT INTO DS_IAM_ACCESS_REVIEW (PERIOD_CODE, DUE_DATE, PREPARED_BY, CREATED_BY) VALUES (:p, :d, :by, :by)")
                .param("p", period).param("d", Date.valueOf(due)).param("by", by).update();
        long id = review(period).orElseThrow().id();
        jdbc.sql("""
                INSERT INTO DS_IAM_ACCESS_REVIEW_ITEM (REVIEW_ID, GRANT_ID)
                SELECT :r, g.GRANT_ID FROM DS_IAM_ROLE_GRANT g JOIN DS_IAM_USER u ON u.USER_ID = g.USER_ID
                 WHERE g.ROOM_ID IS NULL AND g.VALID_FROM <= CURRENT_TIMESTAMP
                   AND (g.VALID_TO IS NULL OR g.VALID_TO >= TRUNC(CURRENT_TIMESTAMP))""")
                .param("r", id).update();
        return id;
    }

    public int setReview(long id, long version, String status, String confirmedBy, String confirmNote, String returnNote,
                         boolean submitted, String by) {
        Timestamp now = Timestamp.from(Instant.now());
        return jdbc.sql("""
                UPDATE DS_IAM_ACCESS_REVIEW SET STATUS = :s, CONFIRMED_BY = :cb, CONFIRMED_AT = :ca, CONFIRM_NOTE = :cn,
                       RETURN_NOTE = :rn, SUBMITTED_AT = COALESCE(:sa, SUBMITTED_AT),
                       VERSION_NO = VERSION_NO + 1, UPDATED_BY = :by, UPDATED_AT = SYSTIMESTAMP
                 WHERE REVIEW_ID = :id AND VERSION_NO = :v""")
                .param("s", status).param("cb", confirmedBy).param("ca", confirmedBy == null ? null : now)
                .param("cn", confirmNote).param("rn", returnNote).param("sa", submitted ? now : null)
                .param("by", by).param("id", id).param("v", version).update();
    }

    public void touchReview(long id, String by) {
        jdbc.sql("UPDATE DS_IAM_ACCESS_REVIEW SET VERSION_NO = VERSION_NO + 1, UPDATED_BY = :by, UPDATED_AT = SYSTIMESTAMP WHERE REVIEW_ID = :id")
                .param("by", by).param("id", id).update();
    }

    public record ItemRow(long id, long grantId, String decision, String decidedBy, String note) {
    }

    public List<ItemRow> items(long reviewId) {
        return jdbc.sql("""
                SELECT ITEM_ID, GRANT_ID, DECISION, DECIDED_BY, NOTE FROM DS_IAM_ACCESS_REVIEW_ITEM
                 WHERE REVIEW_ID = :r ORDER BY ITEM_ID""")
                .param("r", reviewId)
                .query((rs, n) -> new ItemRow(rs.getLong(1), rs.getLong(2), rs.getString(3), rs.getString(4), rs.getString(5)))
                .list();
    }

    public void decideItem(long itemId, String decision, String by, String note) {
        jdbc.sql("""
                UPDATE DS_IAM_ACCESS_REVIEW_ITEM SET DECISION = :d, DECIDED_BY = :by, DECIDED_AT = SYSTIMESTAMP, NOTE = :n
                 WHERE ITEM_ID = :id""")
                .param("d", decision).param("by", by).param("n", note).param("id", itemId).update();
    }

    // ================================================================== lists

    public record ListRow(String code, String name, String ownerRole, String usualScope, boolean fixed) {
    }

    private static final String LIST = "SELECT LIST_CODE, LIST_NAME, OWNER_ROLE, USUAL_SCOPE, FIXED FROM DS_CFG_LIST";

    private static ListRow list(ResultSet rs) throws SQLException {
        return new ListRow(rs.getString(1), rs.getString(2), rs.getString(3), rs.getString(4), "Y".equals(rs.getString(5)));
    }

    public List<ListRow> lists() {
        return jdbc.sql(LIST + " ORDER BY LIST_NAME").query((rs, n) -> list(rs)).list();
    }

    public Optional<ListRow> list(String code) {
        return jdbc.sql(LIST + " WHERE LIST_CODE = :c").param("c", code).query((rs, n) -> list(rs)).optional();
    }

    public record ValueRow(long id, String list, String code, String label, int order, boolean active, boolean locked,
                           String scopeType, String scopeValue, long version) {
    }

    private static final String VALUE = """
            SELECT LIST_VALUE_ID, LIST_CODE, VALUE_CODE, LABEL, SORT_ORDER, ACTIVE, PROTECTED, SCOPE_TYPE, SCOPE_VALUE, VERSION_NO
              FROM DS_CFG_LIST_VALUE""";

    private static ValueRow value(ResultSet rs) throws SQLException {
        return new ValueRow(rs.getLong(1), rs.getString(2), rs.getString(3), rs.getString(4), rs.getInt(5),
                "Y".equals(rs.getString(6)), "Y".equals(rs.getString(7)), rs.getString(8), rs.getString(9), rs.getLong(10));
    }

    public List<ValueRow> values(String list) {
        return jdbc.sql(VALUE + " WHERE LIST_CODE = :c ORDER BY SORT_ORDER, LIST_VALUE_ID").param("c", list)
                .query((rs, n) -> value(rs)).list();
    }

    public List<ValueRow> allValues() {
        return jdbc.sql(VALUE + " ORDER BY LIST_CODE, SORT_ORDER, LIST_VALUE_ID").query((rs, n) -> value(rs)).list();
    }

    public Optional<ValueRow> value(String list, long id) {
        return jdbc.sql(VALUE + " WHERE LIST_CODE = :c AND LIST_VALUE_ID = :id").param("c", list).param("id", id)
                .query((rs, n) -> value(rs)).optional();
    }

    public long addValue(String list, String code, String label, int order, String scopeType, String scopeValue,
                         String bu, String by) {
        jdbc.sql("""
                INSERT INTO DS_CFG_LIST_VALUE (LIST_CODE, VALUE_CODE, LABEL, SORT_ORDER, BU_CODE, SCOPE_TYPE, SCOPE_VALUE, CREATED_BY)
                VALUES (:l, :c, :lab, :o, :bu, :st, :sv, :by)""")
                .param("l", list).param("c", code).param("lab", label).param("o", order).param("bu", bu)
                .param("st", scopeType).param("sv", scopeValue).param("by", by).update();
        return jdbc.sql("SELECT MAX(LIST_VALUE_ID) FROM DS_CFG_LIST_VALUE WHERE LIST_CODE = :l AND VALUE_CODE = :c")
                .param("l", list).param("c", code).query(Long.class).single();
    }

    public int updateValue(long id, long version, String label, int order, boolean active, String by) {
        return jdbc.sql("""
                UPDATE DS_CFG_LIST_VALUE SET LABEL = :lab, SORT_ORDER = :o, ACTIVE = :a,
                       RETIRED_BY = CASE WHEN :a = 'N' THEN :by ELSE NULL END,
                       RETIRED_AT = CASE WHEN :a = 'N' THEN COALESCE(RETIRED_AT, SYSTIMESTAMP) ELSE NULL END,
                       VERSION_NO = VERSION_NO + 1, UPDATED_BY = :by, UPDATED_AT = SYSTIMESTAMP
                 WHERE LIST_VALUE_ID = :id AND VERSION_NO = :v""")
                .param("lab", label).param("o", order).param("a", active ? "Y" : "N").param("by", by).param("id", id)
                .param("v", version).update();
    }

    /** Moves another value's order without changing its version (a reorder is one change, to the value moved). */
    public void setOrder(long id, int order) {
        jdbc.sql("UPDATE DS_CFG_LIST_VALUE SET SORT_ORDER = :o WHERE LIST_VALUE_ID = :id").param("o", order).param("id", id).update();
    }

    /**
     * How many records hold each value of a list, for the lists the service stores as codes. A list with no known
     * home answers an empty map.
     */
    public Map<String, Integer> usage(String list) {
        String sql = switch (list) {
            case "MEETING_TYPE" -> "SELECT MEETING_TYPE, COUNT(*) FROM DS_MTG_MEETING GROUP BY MEETING_TYPE";
            case "MEETING_VISIBILITY" -> "SELECT VISIBILITY, COUNT(*) FROM DS_MTG_MEETING GROUP BY VISIBILITY";
            case "ACTION_STATUS" -> "SELECT STATUS, COUNT(*) FROM DS_MTG_ACTION GROUP BY STATUS";
            case "PRODUCT_RELEASE" -> "SELECT PRODUCT_RELEASE, COUNT(*) FROM DS_BID_BID WHERE PRODUCT_RELEASE IS NOT NULL GROUP BY PRODUCT_RELEASE";
            case "OPPORTUNITY_TYPE" -> "SELECT OPP_TYPE, COUNT(*) FROM DS_CFG_PRODUCT_LINE_OPP_TYPE GROUP BY OPP_TYPE";
            default -> null;
        };
        Map<String, Integer> out = new LinkedHashMap<>();
        if (sql != null) {
            jdbc.sql(sql).query((rs, n) -> out.put(rs.getString(1), rs.getInt(2))).list();
        }
        return out;
    }

    // ================================================================== product lines

    public record LineRow(String code, String name, String bu, String summary, String currentRelease,
                          String knowledgeSource, String status, String registeredBy, long version) {
    }

    private static final String LINE = """
            SELECT s.SCOPE_CODE, s.SCOPE_NAME, p.BU_CODE, p.SUMMARY, p.CURRENT_RELEASE, p.KNOWLEDGE_SOURCE, p.STATUS,
                   p.REGISTERED_BY, p.VERSION_NO
              FROM DS_CFG_PRODUCT_LINE p JOIN DS_CFG_SCOPE s ON s.SCOPE_TYPE = 'PRODUCT_LINE' AND s.SCOPE_CODE = p.PRODUCT_LINE""";

    private static LineRow line(ResultSet rs) throws SQLException {
        return new LineRow(rs.getString(1), rs.getString(2), rs.getString(3), rs.getString(4), rs.getString(5),
                rs.getString(6), rs.getString(7), rs.getString(8), rs.getLong(9));
    }

    public List<LineRow> lines() {
        return jdbc.sql(LINE + " ORDER BY s.SCOPE_NAME").query((rs, n) -> line(rs)).list();
    }

    public Optional<LineRow> line(String code) {
        return jdbc.sql(LINE + " WHERE p.PRODUCT_LINE = :c").param("c", code).query((rs, n) -> line(rs)).optional();
    }

    public List<String> lineRegions(String code) {
        return jdbc.sql("SELECT REGION_CODE FROM DS_CFG_PRODUCT_LINE_REGION WHERE PRODUCT_LINE = :c ORDER BY REGION_CODE")
                .param("c", code).query(String.class).list();
    }

    public List<String> lineOppTypes(String code) {
        return jdbc.sql("SELECT OPP_TYPE FROM DS_CFG_PRODUCT_LINE_OPP_TYPE WHERE PRODUCT_LINE = :c ORDER BY OPP_TYPE")
                .param("c", code).query(String.class).list();
    }

    public boolean scopeExists(String type, String code) {
        return jdbc.sql("SELECT COUNT(*) FROM DS_CFG_SCOPE WHERE SCOPE_TYPE = :t AND SCOPE_CODE = :c")
                .param("t", type).param("c", code).query(Integer.class).single() > 0;
    }

    public boolean scopeNameTaken(String type, String name) {
        return jdbc.sql("SELECT COUNT(*) FROM DS_CFG_SCOPE WHERE SCOPE_TYPE = :t AND UPPER(SCOPE_NAME) = UPPER(:n)")
                .param("t", type).param("n", name).query(Integer.class).single() > 0;
    }

    public void registerLine(String code, String name, String bu, String by) {
        jdbc.sql("""
                INSERT INTO DS_CFG_SCOPE (SCOPE_TYPE, SCOPE_CODE, SCOPE_NAME, PARENT_ID, BU_CODE, CREATED_BY)
                SELECT 'PRODUCT_LINE', :c, :n, SCOPE_ID, :bu, :by FROM DS_CFG_SCOPE WHERE SCOPE_TYPE = 'BU' AND SCOPE_CODE = :bu""")
                .param("c", code).param("n", name).param("bu", bu).param("by", by).update();
        jdbc.sql("""
                INSERT INTO DS_CFG_PRODUCT_LINE (PRODUCT_LINE, REGISTERED_BY, BU_CODE, SCOPE_VALUE, CREATED_BY)
                VALUES (:c, :by, :bu, :c, :by)""")
                .param("c", code).param("by", by).param("bu", bu).update();
    }

    public int updateLine(String code, long version, String name, String summary, String release, String source,
                          String status, String by) {
        jdbc.sql("UPDATE DS_CFG_SCOPE SET SCOPE_NAME = :n, VERSION_NO = VERSION_NO + 1, UPDATED_BY = :by, UPDATED_AT = SYSTIMESTAMP WHERE SCOPE_TYPE = 'PRODUCT_LINE' AND SCOPE_CODE = :c AND SCOPE_NAME <> :n")
                .param("n", name).param("by", by).param("c", code).update();
        return jdbc.sql("""
                UPDATE DS_CFG_PRODUCT_LINE SET SUMMARY = :s, CURRENT_RELEASE = :r, KNOWLEDGE_SOURCE = :k, STATUS = :st,
                       VERSION_NO = VERSION_NO + 1, UPDATED_BY = :by, UPDATED_AT = SYSTIMESTAMP
                 WHERE PRODUCT_LINE = :c AND VERSION_NO = :v""")
                .param("s", summary).param("r", release).param("k", source).param("st", status).param("by", by)
                .param("c", code).param("v", version).update();
    }

    public void setLineRegions(String code, List<String> regions) {
        jdbc.sql("DELETE FROM DS_CFG_PRODUCT_LINE_REGION WHERE PRODUCT_LINE = :c").param("c", code).update();
        for (String r : regions) {
            jdbc.sql("INSERT INTO DS_CFG_PRODUCT_LINE_REGION (PRODUCT_LINE, REGION_CODE) VALUES (:c, :r)")
                    .param("c", code).param("r", r).update();
        }
    }

    public void setLineOppTypes(String code, List<String> types) {
        jdbc.sql("DELETE FROM DS_CFG_PRODUCT_LINE_OPP_TYPE WHERE PRODUCT_LINE = :c").param("c", code).update();
        for (String t : types) {
            jdbc.sql("INSERT INTO DS_CFG_PRODUCT_LINE_OPP_TYPE (PRODUCT_LINE, OPP_TYPE) VALUES (:c, :t)")
                    .param("c", code).param("t", t).update();
        }
    }

    // ================================================================== owner groups

    public record GroupRow(long id, String productLine, String name, long version) {
    }

    public Optional<GroupRow> group(String productLine) {
        return jdbc.sql("SELECT OWNER_GROUP_ID, PRODUCT_LINE, GROUP_NAME, VERSION_NO FROM DS_IAM_OWNER_GROUP WHERE PRODUCT_LINE = :p")
                .param("p", productLine)
                .query((rs, n) -> new GroupRow(rs.getLong(1), rs.getString(2), rs.getString(3), rs.getLong(4)))
                .optional();
    }

    public GroupRow ensureGroup(String productLine, String lineName, String bu, String by) {
        return group(productLine).orElseGet(() -> {
            jdbc.sql("""
                    INSERT INTO DS_IAM_OWNER_GROUP (PRODUCT_LINE, GROUP_NAME, BU_CODE, SCOPE_VALUE, CREATED_BY)
                    VALUES (:p, :n, :bu, :p, :by)""")
                    .param("p", productLine).param("n", lineName + " owner group").param("bu", bu).param("by", by).update();
            return group(productLine).orElseThrow();
        });
    }

    public int renameGroup(long id, long version, String name, String by) {
        return jdbc.sql("""
                UPDATE DS_IAM_OWNER_GROUP SET GROUP_NAME = :n, VERSION_NO = VERSION_NO + 1, UPDATED_BY = :by, UPDATED_AT = SYSTIMESTAMP
                 WHERE OWNER_GROUP_ID = :id AND VERSION_NO = :v""")
                .param("n", name).param("by", by).param("id", id).param("v", version).update();
    }

    // ================================================================== idempotency

    public record Kept(String fingerprint, int status, String location, String body) {
    }

    public Optional<Kept> kept(String login, String operation, String key) {
        return jdbc.sql("""
                SELECT FINGERPRINT, STATUS_CODE, LOCATION, BODY_JSON FROM DS_ADM_IDEMPOTENCY
                 WHERE ACTOR_LOGIN = :l AND OPERATION = :o AND IDEM_KEY = :k""")
                .param("l", login).param("o", operation).param("k", key)
                .query((rs, n) -> new Kept(rs.getString(1), rs.getInt(2), rs.getString(3), rs.getString(4)))
                .optional();
    }

    public void keep(String login, String operation, String key, String fingerprint, int status, String location, String body) {
        jdbc.sql("""
                INSERT INTO DS_ADM_IDEMPOTENCY (ACTOR_LOGIN, OPERATION, IDEM_KEY, FINGERPRINT, STATUS_CODE, LOCATION, BODY_JSON)
                VALUES (:l, :o, :k, :f, :s, :loc, :b)""")
                .param("l", login).param("o", operation).param("k", key).param("f", fingerprint).param("s", status)
                .param("loc", location).param("b", body).update();
    }

    // ================================================================== helpers

    static Instant instant(Timestamp t) {
        return t == null ? null : t.toInstant();
    }

    static Long nullableLong(ResultSet rs, int i) throws SQLException {
        long v = rs.getLong(i);
        return rs.wasNull() ? null : v;
    }

    /** Several values as one IN list's parameter (never empty, so the SQL stays valid). */
    static List<String> nonEmpty(List<String> in) {
        return in.isEmpty() ? new ArrayList<>(List.of("\u0000")) : in;
    }
}
