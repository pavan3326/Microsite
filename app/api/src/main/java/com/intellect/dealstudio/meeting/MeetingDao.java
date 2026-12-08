package com.intellect.dealstudio.meeting;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.Set;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.jdbc.support.KeyHolder;
import org.springframework.stereotype.Repository;

/** Internal meetings, their minutes, decisions and actions. */
@Repository
public class MeetingDao {

    private final JdbcClient jdbc;

    public MeetingDao(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public record Person(long userId, String login, String name) {
    }

    public record MeetingRow(long meetingId, long bidId, String bidRef, String meetingType, String title,
                             Instant meetingAt, String visibility, String summary, String pricePoints, String status,
                             long confirmedVersion, Person recordedBy, String buCode, String productLine,
                             String regionCode, String oppType, long version) {
    }

    public record MinutesRow(long minutesId, long meetingId, String source, String fileName, String mimeType,
                             Long fileSize, String sha256, String draftJson, String reader, String status,
                             Long confirmedVersion, long version, Instant createdAt, String createdBy) {
    }

    /** {@code dealName} is the bid's title, the name people know the deal by. */
    public record DecisionRow(long decisionId, long meetingId, String meetingTitle, Instant meetingAt, String text,
                              Person decidedBy, String reason, Integer sourceLine, Instant createdAt, String bidRef,
                              String dealName) {
    }

    public record ActionRow(long actionId, long meetingId, String meetingTitle, long bidId, String bidRef, String text,
                            Person owner, LocalDate dueDate, String status, String closingNote, Person closedBy,
                            Instant closedAt, Integer sourceLine, long version, String dealName) {
    }

    // ------------------------------------------------------------------ meetings

    private static final String MEETING_SELECT = """
            SELECT m.MEETING_ID, m.BID_ID, b.BID_REF, m.MEETING_TYPE, m.TITLE, m.MEETING_AT, m.VISIBILITY,
                   m.SUMMARY_TEXT, m.PRICE_POINTS, m.STATUS, m.CONFIRMED_VERSION,
                   u.USER_ID, u.LOGIN, u.DISPLAY_NAME, b.BU_CODE, b.PRODUCT_LINE, b.REGION_CODE, b.OPP_TYPE, m.VERSION_NO
              FROM DS_MTG_MEETING m
              JOIN DS_BID_BID b ON b.BID_ID = m.BID_ID
              JOIN DS_IAM_USER u ON u.USER_ID = m.RECORDED_BY_ID
            """;

    public Optional<MeetingRow> meeting(long id) {
        return jdbc.sql(MEETING_SELECT + " WHERE m.MEETING_ID = :id").param("id", id)
                .query((rs, n) -> meeting(rs)).optional();
    }

    public List<MeetingRow> meetings(long bidId) {
        return jdbc.sql(MEETING_SELECT + " WHERE m.BID_ID = :b ORDER BY m.MEETING_AT DESC, m.MEETING_ID DESC")
                .param("b", bidId).query((rs, n) -> meeting(rs)).list();
    }

    private static MeetingRow meeting(ResultSet rs) throws SQLException {
        return new MeetingRow(rs.getLong(1), rs.getLong(2), rs.getString(3), rs.getString(4), rs.getString(5),
                instant(rs.getTimestamp(6)), rs.getString(7), rs.getString(8), rs.getString(9), rs.getString(10),
                rs.getLong(11), new Person(rs.getLong(12), rs.getString(13), rs.getString(14)), rs.getString(15),
                rs.getString(16), rs.getString(17), rs.getString(18), rs.getLong(19));
    }

    public long insertMeeting(long bidId, String type, String title, Timestamp at, String visibility, String summary,
                              String pricePoints, long recordedBy, String bu, String scopeValue, String actor) {
        KeyHolder k = new GeneratedKeyHolder();
        jdbc.sql("""
                INSERT INTO DS_MTG_MEETING (BID_ID, MEETING_TYPE, TITLE, MEETING_AT, VISIBILITY, SUMMARY_TEXT, PRICE_POINTS,
                                            RECORDED_BY_ID, BU_CODE, SCOPE_VALUE, CREATED_BY)
                VALUES (:b, :t, :title, :at, :v, :s, :p, :r, :bu, :sv, :by)""")
                .param("b", bidId).param("t", type).param("title", title).param("at", at).param("v", visibility)
                .param("s", summary).param("p", pricePoints).param("r", recordedBy).param("bu", bu)
                .param("sv", scopeValue).param("by", actor)
                .update(k, "MEETING_ID");
        return k.getKey().longValue();
    }

    /** Version-guarded status change. Returns rows changed (0 = stale). */
    public int markMeeting(long id, long expectedVersion, String status, String actor) {
        return jdbc.sql("""
                UPDATE DS_MTG_MEETING SET STATUS = :st, VERSION_NO = VERSION_NO + 1, UPDATED_BY = :by, UPDATED_AT = SYSTIMESTAMP
                 WHERE MEETING_ID = :id AND VERSION_NO = :v""")
                .param("st", status).param("by", actor).param("id", id).param("v", expectedVersion).update();
    }

    /** Confirmation: the confirmed summary and the new minutes version. Version-guarded. */
    public int confirmMeeting(long id, long expectedVersion, String summary, long confirmedVersion, String actor) {
        return jdbc.sql("""
                UPDATE DS_MTG_MEETING SET STATUS = 'CONFIRMED', SUMMARY_TEXT = :s, CONFIRMED_VERSION = :cv,
                       VERSION_NO = VERSION_NO + 1, UPDATED_BY = :by, UPDATED_AT = SYSTIMESTAMP
                 WHERE MEETING_ID = :id AND VERSION_NO = :v""")
                .param("s", summary).param("cv", confirmedVersion).param("by", actor).param("id", id)
                .param("v", expectedVersion).update();
    }

    public void addAttendee(long meetingId, long userId, String actor) {
        jdbc.sql("INSERT INTO DS_MTG_ATTENDEE (MEETING_ID, USER_ID, ADDED_BY) VALUES (:m, :u, :by)")
                .param("m", meetingId).param("u", userId).param("by", actor).update();
    }

    public List<Person> attendees(long meetingId) {
        return jdbc.sql("""
                SELECT u.USER_ID, u.LOGIN, u.DISPLAY_NAME FROM DS_MTG_ATTENDEE a JOIN DS_IAM_USER u ON u.USER_ID = a.USER_ID
                 WHERE a.MEETING_ID = :m ORDER BY u.DISPLAY_NAME""")
                .param("m", meetingId).query((rs, n) -> new Person(rs.getLong(1), rs.getString(2), rs.getString(3))).list();
    }

    /** Meeting ids among {@code ids} this person attended. */
    public Set<Long> attended(Collection<Long> ids, long userId) {
        if (ids.isEmpty()) {
            return Set.of();
        }
        return Set.copyOf(jdbc.sql("SELECT MEETING_ID FROM DS_MTG_ATTENDEE WHERE USER_ID = :u AND MEETING_ID IN (:ids)")
                .param("u", userId).param("ids", ids).query(Long.class).list());
    }

    // ------------------------------------------------------------------ minutes

    private static final String MINUTES_SELECT = """
            SELECT MINUTES_ID, MEETING_ID, SOURCE_CODE, FILE_NAME, MIME_TYPE, FILE_SIZE, FILE_SHA256, DRAFT_JSON,
                   READER_CODE, STATUS, CONFIRMED_VERSION, VERSION_NO, CREATED_AT, CREATED_BY
              FROM DS_MTG_MINUTES
            """;

    public Optional<MinutesRow> openDraft(long meetingId) {
        return jdbc.sql(MINUTES_SELECT + " WHERE MEETING_ID = :m AND STATUS = 'DRAFT' ORDER BY MINUTES_ID DESC")
                .param("m", meetingId).query((rs, n) -> minutes(rs)).list().stream().findFirst();
    }

    private static MinutesRow minutes(ResultSet rs) throws SQLException {
        long size = rs.getLong(6);
        Long fileSize = rs.wasNull() ? null : size;
        long cv = rs.getLong(11);
        Long confirmed = rs.wasNull() ? null : cv;
        return new MinutesRow(rs.getLong(1), rs.getLong(2), rs.getString(3), rs.getString(4), rs.getString(5),
                fileSize, rs.getString(7), rs.getString(8), rs.getString(9), rs.getString(10), confirmed,
                rs.getLong(12), instant(rs.getTimestamp(13)), rs.getString(14));
    }

    /** The numbered text the reader read ("12: the line"), for drafts made before the source lines were kept. */
    public Optional<String> extractedText(long minutesId) {
        return jdbc.sql("SELECT EXTRACTED_TEXT FROM DS_MTG_MINUTES WHERE MINUTES_ID = :id").param("id", minutesId)
                .query((rs, n) -> Optional.ofNullable(rs.getString(1))).optional().flatMap(o -> o);
    }

    public void supersedeDrafts(long meetingId, String actor) {
        jdbc.sql("""
                UPDATE DS_MTG_MINUTES SET STATUS = 'SUPERSEDED', VERSION_NO = VERSION_NO + 1, UPDATED_BY = :by,
                       UPDATED_AT = SYSTIMESTAMP WHERE MEETING_ID = :m AND STATUS = 'DRAFT'""")
                .param("m", meetingId).param("by", actor).update();
    }

    public long insertMinutes(long meetingId, String source, String fileName, String mime, Long size, String sha256,
                              byte[] content, String extracted, String draftJson, String reader, String actor) {
        KeyHolder k = new GeneratedKeyHolder();
        jdbc.sql("""
                INSERT INTO DS_MTG_MINUTES (MEETING_ID, SOURCE_CODE, FILE_NAME, MIME_TYPE, FILE_SIZE, FILE_SHA256,
                                            FILE_CONTENT, EXTRACTED_TEXT, DRAFT_JSON, READER_CODE, CREATED_BY)
                VALUES (:m, :src, :fn, :mt, :sz, :sha, :c, :x, :d, :r, :by)""")
                .param("m", meetingId).param("src", source).param("fn", fileName).param("mt", mime).param("sz", size)
                .param("sha", sha256).param("c", content).param("x", extracted).param("d", draftJson)
                .param("r", reader).param("by", actor)
                .update(k, "MINUTES_ID");
        return k.getKey().longValue();
    }

    public int updateDraft(long minutesId, long expectedVersion, String draftJson, String actor) {
        return jdbc.sql("""
                UPDATE DS_MTG_MINUTES SET DRAFT_JSON = :d, VERSION_NO = VERSION_NO + 1, UPDATED_BY = :by,
                       UPDATED_AT = SYSTIMESTAMP WHERE MINUTES_ID = :id AND VERSION_NO = :v AND STATUS = 'DRAFT'""")
                .param("d", draftJson).param("by", actor).param("id", minutesId).param("v", expectedVersion).update();
    }

    public int confirmMinutes(long minutesId, long expectedVersion, long confirmedVersion, long by, String actor) {
        return jdbc.sql("""
                UPDATE DS_MTG_MINUTES SET STATUS = 'CONFIRMED', CONFIRMED_VERSION = :cv, CONFIRMED_BY_ID = :u,
                       CONFIRMED_AT = SYSTIMESTAMP, VERSION_NO = VERSION_NO + 1, UPDATED_BY = :by, UPDATED_AT = SYSTIMESTAMP
                 WHERE MINUTES_ID = :id AND VERSION_NO = :v AND STATUS = 'DRAFT'""")
                .param("cv", confirmedVersion).param("u", by).param("by", actor).param("id", minutesId)
                .param("v", expectedVersion).update();
    }

    // ------------------------------------------------------------------ decisions

    private static final String DECISION_SELECT = """
            SELECT d.DECISION_ID, d.MEETING_ID, m.TITLE, m.MEETING_AT, d.DECISION_TEXT, u.USER_ID, u.LOGIN, u.DISPLAY_NAME,
                   d.REASON_TEXT, d.SOURCE_LINE, d.CREATED_AT, b.BID_REF, b.TITLE
              FROM DS_MTG_DECISION d
              JOIN DS_MTG_MEETING m ON m.MEETING_ID = d.MEETING_ID
              JOIN DS_BID_BID b ON b.BID_ID = d.BID_ID
              LEFT JOIN DS_IAM_USER u ON u.USER_ID = d.DECIDED_BY_ID
            """;

    public List<DecisionRow> decisionsOfBid(long bidId) {
        return jdbc.sql(DECISION_SELECT + " WHERE d.BID_ID = :b ORDER BY m.MEETING_AT DESC, d.DECISION_ID")
                .param("b", bidId).query((rs, n) -> decision(rs)).list();
    }

    public List<DecisionRow> decisionsOfMeeting(long meetingId) {
        return jdbc.sql(DECISION_SELECT + " WHERE d.MEETING_ID = :m ORDER BY d.DECISION_ID")
                .param("m", meetingId).query((rs, n) -> decision(rs)).list();
    }

    private static DecisionRow decision(ResultSet rs) throws SQLException {
        return new DecisionRow(rs.getLong(1), rs.getLong(2), rs.getString(3), instant(rs.getTimestamp(4)), rs.getString(5),
                person(rs, 6), rs.getString(9), integer(rs, 10), instant(rs.getTimestamp(11)), rs.getString(12),
                rs.getString(13));
    }

    public long insertDecision(long meetingId, long minutesId, long bidId, String text, Long decidedBy, String reason,
                               Integer sourceLine, String bu, String actor) {
        KeyHolder k = new GeneratedKeyHolder();
        jdbc.sql("""
                INSERT INTO DS_MTG_DECISION (MEETING_ID, MINUTES_ID, BID_ID, DECISION_TEXT, DECIDED_BY_ID, REASON_TEXT,
                                             SOURCE_LINE, BU_CODE, CREATED_BY)
                VALUES (:m, :mi, :b, :t, :by, :r, :l, :bu, :actor)""")
                .param("m", meetingId).param("mi", minutesId).param("b", bidId).param("t", text).param("by", decidedBy)
                .param("r", reason).param("l", sourceLine).param("bu", bu).param("actor", actor)
                .update(k, "DECISION_ID");
        return k.getKey().longValue();
    }

    // ------------------------------------------------------------------ actions

    private static final String ACTION_SELECT = """
            SELECT a.ACTION_ID, a.MEETING_ID, m.TITLE, a.BID_ID, b.BID_REF, a.ACTION_TEXT,
                   o.USER_ID, o.LOGIN, o.DISPLAY_NAME, a.DUE_DATE, a.STATUS, a.CLOSING_NOTE,
                   c.USER_ID, c.LOGIN, c.DISPLAY_NAME, a.CLOSED_AT, a.SOURCE_LINE, a.VERSION_NO, b.TITLE
              FROM DS_MTG_ACTION a
              JOIN DS_MTG_MEETING m ON m.MEETING_ID = a.MEETING_ID
              JOIN DS_BID_BID b ON b.BID_ID = a.BID_ID
              JOIN DS_IAM_USER o ON o.USER_ID = a.OWNER_ID
              LEFT JOIN DS_IAM_USER c ON c.USER_ID = a.CLOSED_BY_ID
            """;

    public Optional<ActionRow> action(long id) {
        return jdbc.sql(ACTION_SELECT + " WHERE a.ACTION_ID = :id").param("id", id).query((rs, n) -> action(rs)).optional();
    }

    public List<ActionRow> actionsOfOwner(long userId) {
        return jdbc.sql(ACTION_SELECT + " WHERE a.OWNER_ID = :u ORDER BY a.DUE_DATE, a.ACTION_ID")
                .param("u", userId).query((rs, n) -> action(rs)).list();
    }

    public List<ActionRow> actionsOfBid(long bidId) {
        return jdbc.sql(ACTION_SELECT + " WHERE a.BID_ID = :b ORDER BY a.DUE_DATE, a.ACTION_ID")
                .param("b", bidId).query((rs, n) -> action(rs)).list();
    }

    public List<ActionRow> actionsOfMeeting(long meetingId) {
        return jdbc.sql(ACTION_SELECT + " WHERE a.MEETING_ID = :m ORDER BY a.ACTION_ID")
                .param("m", meetingId).query((rs, n) -> action(rs)).list();
    }

    private static ActionRow action(ResultSet rs) throws SQLException {
        java.sql.Date due = rs.getDate(10);
        return new ActionRow(rs.getLong(1), rs.getLong(2), rs.getString(3), rs.getLong(4), rs.getString(5), rs.getString(6),
                person(rs, 7), due == null ? null : due.toLocalDate(), rs.getString(11), rs.getString(12), person(rs, 13),
                instant(rs.getTimestamp(16)), integer(rs, 17), rs.getLong(18), rs.getString(19));
    }

    public long insertAction(long meetingId, long minutesId, long bidId, String text, long owner, LocalDate due,
                             Integer sourceLine, String bu, String actor) {
        KeyHolder k = new GeneratedKeyHolder();
        jdbc.sql("""
                INSERT INTO DS_MTG_ACTION (MEETING_ID, MINUTES_ID, BID_ID, ACTION_TEXT, OWNER_ID, DUE_DATE, SOURCE_LINE,
                                           BU_CODE, CREATED_BY)
                VALUES (:m, :mi, :b, :t, :o, :d, :l, :bu, :by)""")
                .param("m", meetingId).param("mi", minutesId).param("b", bidId).param("t", text).param("o", owner)
                .param("d", java.sql.Date.valueOf(due)).param("l", sourceLine).param("bu", bu).param("by", actor)
                .update(k, "ACTION_ID");
        return k.getKey().longValue();
    }

    /**
     * Version-guarded action update. {@code closingNow} stamps the closed time; an action already closed keeps its
     * time; an open action has none. {@code clearOverdue} (a new due date, or a reopened action) lets the job chase
     * it again.
     */
    public int updateAction(long id, long expectedVersion, String text, long owner, LocalDate due, String status,
                            String closingNote, Long closedBy, boolean closingNow, boolean clearOverdue, String actor) {
        String closed = closingNow ? "NOW" : closedBy != null ? "KEEP" : "NONE";
        return jdbc.sql("""
                UPDATE DS_MTG_ACTION SET ACTION_TEXT = :t, OWNER_ID = :o, DUE_DATE = :d, STATUS = :st, CLOSING_NOTE = :n,
                       CLOSED_BY_ID = :cb,
                       CLOSED_AT = CASE WHEN :closed = 'NOW' THEN SYSTIMESTAMP WHEN :closed = 'KEEP' THEN CLOSED_AT ELSE NULL END,
                       OVERDUE_RAISED_AT = CASE WHEN :clearOverdue = 'Y' THEN NULL ELSE OVERDUE_RAISED_AT END,
                       VERSION_NO = VERSION_NO + 1, UPDATED_BY = :by, UPDATED_AT = SYSTIMESTAMP
                 WHERE ACTION_ID = :id AND VERSION_NO = :v""")
                .param("t", text).param("o", owner).param("d", java.sql.Date.valueOf(due)).param("st", status)
                .param("n", closingNote).param("cb", closedBy).param("closed", closed)
                .param("clearOverdue", clearOverdue ? "Y" : "N").param("by", actor).param("id", id)
                .param("v", expectedVersion).update();
    }

    // ------------------------------------------------------------------ overdue job

    public record OverdueRow(long actionId, long meetingId, long bidId, String bidRef, long ownerId, String ownerLogin,
                             LocalDate dueDate, long recordedBy, String buCode, String productLine) {
    }

    /** Open actions past their due date that have not been raised as overdue yet. */
    public List<OverdueRow> overdueUnraised(LocalDate today) {
        return jdbc.sql("""
                SELECT a.ACTION_ID, a.MEETING_ID, a.BID_ID, b.BID_REF, a.OWNER_ID, o.LOGIN, a.DUE_DATE, m.RECORDED_BY_ID, a.BU_CODE,
                       b.PRODUCT_LINE
                  FROM DS_MTG_ACTION a
                  JOIN DS_MTG_MEETING m ON m.MEETING_ID = a.MEETING_ID
                  JOIN DS_BID_BID b ON b.BID_ID = a.BID_ID
                  JOIN DS_IAM_USER o ON o.USER_ID = a.OWNER_ID
                 WHERE a.STATUS NOT IN ('DONE', 'DROPPED') AND a.DUE_DATE < :today AND a.OVERDUE_RAISED_AT IS NULL
                 ORDER BY a.ACTION_ID""")
                .param("today", java.sql.Date.valueOf(today))
                .query((rs, n) -> new OverdueRow(rs.getLong(1), rs.getLong(2), rs.getLong(3), rs.getString(4), rs.getLong(5),
                        rs.getString(6), rs.getDate(7).toLocalDate(), rs.getLong(8), rs.getString(9), rs.getString(10)))
                .list();
    }

    /** Marks one action as raised. Returns 1 only for the caller that marked it, so the event goes out once. */
    public int markOverdue(long actionId) {
        return jdbc.sql("UPDATE DS_MTG_ACTION SET OVERDUE_RAISED_AT = SYSTIMESTAMP WHERE ACTION_ID = :id AND OVERDUE_RAISED_AT IS NULL")
                .param("id", actionId).update();
    }

    // ------------------------------------------------------------------ lists and team

    /** Active value codes of a configuration list. */
    public List<String> listValues(String listCode) {
        return jdbc.sql("SELECT VALUE_CODE FROM DS_CFG_LIST_VALUE WHERE LIST_CODE = :l AND ACTIVE = 'Y' ORDER BY SORT_ORDER")
                .param("l", listCode).query(String.class).list();
    }

    public List<Person> bidTeam(long bidId) {
        return jdbc.sql("""
                SELECT u.USER_ID, u.LOGIN, u.DISPLAY_NAME FROM DS_BID_TEAM t JOIN DS_IAM_USER u ON u.USER_ID = t.USER_ID
                 WHERE t.BID_ID = :b ORDER BY u.DISPLAY_NAME""")
                .param("b", bidId).query((rs, n) -> new Person(rs.getLong(1), rs.getString(2), rs.getString(3))).list();
    }

    public List<Long> bidsOnTeam(long userId) {
        return new ArrayList<>(jdbc.sql("SELECT BID_ID FROM DS_BID_TEAM WHERE USER_ID = :u").param("u", userId)
                .query(Long.class).list());
    }

    /** The modes in which these roles reach a screen (WORK, REVIEW, READ). */
    public Set<String> screenModes(String screenId, Collection<String> roles) {
        if (roles.isEmpty()) {
            return Set.of();
        }
        return Set.copyOf(jdbc.sql("SELECT DISTINCT ACCESS_MODE FROM DS_CFG_SCREEN_ACCESS WHERE SCREEN_ID = :s AND ROLE_CODE IN (:r)")
                .param("s", screenId).param("r", roles).query(String.class).list());
    }

    // ------------------------------------------------------------------ helpers

    private static Person person(ResultSet rs, int col) throws SQLException {
        long id = rs.getLong(col);
        return rs.wasNull() ? null : new Person(id, rs.getString(col + 1), rs.getString(col + 2));
    }

    private static Integer integer(ResultSet rs, int col) throws SQLException {
        int v = rs.getInt(col);
        return rs.wasNull() ? null : v;
    }

    private static Instant instant(Timestamp t) {
        return t == null ? null : t.toInstant();
    }
}
