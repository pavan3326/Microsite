package com.intellect.dealstudio.engagement;

import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * Every read and write of leadership learning and pilot measures (V172).
 *
 * <p>9 Dec 2026: these moved here from the "engagement" and "pilot-measures" JSON documents in DS_WF_DOCUMENT, so a
 * lesson or a measure is its own row with its own version and lock. Rows come back as maps shaped exactly like the
 * answers the screens read (keys in their usual order, null values left out).
 */
@Repository
public class EngagementDao {

    /** Where a lesson came from: written by sales operations, or drafted from a closed opportunity. */
    public static final String RECORDED = "RECORDED";
    public static final String FROM_OPPORTUNITY = "OPPORTUNITY";

    private final JdbcClient jdbc;

    public EngagementDao(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    private static String iso(ResultSet rs, String col) throws SQLException {
        LocalDateTime t = rs.getObject(col, LocalDateTime.class);
        return t == null ? null : t.toInstant(ZoneOffset.UTC).toString();
    }

    private static LocalDateTime utc(Object iso) {
        return iso == null || iso.toString().isBlank() ? null : LocalDateTime.ofInstant(Instant.parse(iso.toString()), ZoneOffset.UTC);
    }

    private static void put(Map<String, Object> m, String key, Object value) {
        if (value != null) m.put(key, value);
    }

    private static String text(Object value) {
        return value == null ? null : value.toString();
    }

    private static BigDecimal toNumber(Object value) {
        return value instanceof Number n && Double.isFinite(n.doubleValue()) ? new BigDecimal(n.toString()) : null;
    }

    private static String actor(String login) {
        return login == null || login.isBlank() ? "SYSTEM" : (login.length() > 60 ? login.substring(0, 60) : login);
    }

    // ------------------------------------------------------------------ lessons

    private static Map<String, Object> lessonRow(ResultSet rs) throws SQLException {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", rs.getString("LESSON_ID"));
        boolean recorded = RECORDED.equals(rs.getString("ENTRY_KIND"));
        // A drafted lesson has always carried its outcome before its version, and its competitor last.
        if (recorded) {
            m.put("version", rs.getInt("VERSION_NO"));
            put(m, "outcome", rs.getString("OUTCOME"));
        } else {
            put(m, "outcome", rs.getString("OUTCOME"));
            m.put("version", rs.getInt("VERSION_NO"));
        }
        put(m, "accountName", rs.getString("ACCOUNT_NAME"));
        put(m, "reason", rs.getString("REASON"));
        put(m, "lesson", rs.getString("LESSON_TEXT"));
        put(m, "stage", rs.getString("STAGE"));
        if (recorded) put(m, "competitor", rs.getString("COMPETITOR"));
        put(m, "recordedAt", iso(rs, "RECORDED_AT"));
        m.put("applied", "Y".equals(rs.getString("APPLIED")));
        if (!recorded) put(m, "competitor", rs.getString("COMPETITOR"));
        put(m, "destination", rs.getString("DESTINATION"));
        put(m, "note", rs.getString("ACTION_NOTE"));
        return m;
    }

    /** Every kept lesson, in the order they were kept. */
    public List<Map<String, Object>> lessons() {
        return jdbc.sql("SELECT * FROM DS_ENG_LESSON ORDER BY LESSON_NO").query((rs, n) -> lessonRow(rs)).list();
    }

    /** One kept lesson, its row locked until the transaction ends. */
    public Optional<Map<String, Object>> lockLesson(String id) {
        return jdbc.sql("SELECT * FROM DS_ENG_LESSON WHERE LESSON_ID = :id FOR UPDATE").param("id", id)
                .query((rs, n) -> lessonRow(rs)).optional();
    }

    /** Keeps a lesson for the first time (a drafted lesson someone just acted on). */
    public void insertLesson(Map<String, Object> l, String kind, String by) {
        jdbc.sql("""
                INSERT INTO DS_ENG_LESSON (LESSON_ID, ENTRY_KIND, OUTCOME, ACCOUNT_NAME, REASON, LESSON_TEXT, STAGE, COMPETITOR,
                    RECORDED_AT, APPLIED, DESTINATION, ACTION_NOTE, VERSION_NO, CREATED_BY)
                VALUES (:id, :kind, :outcome, :account, :reason, :lesson, :stage, :competitor, :recordedAt, :applied,
                    :destination, :note, :version, :by)""")
                .params(lessonParams(l, by)).param("kind", kind).update();
    }

    /** Saves an action on a kept lesson. Refuses (returns false) when the version moved on. */
    public boolean updateLesson(Map<String, Object> l, long expectedVersion, String by) {
        return jdbc.sql("""
                UPDATE DS_ENG_LESSON SET APPLIED = :applied, DESTINATION = :destination, ACTION_NOTE = :note,
                    VERSION_NO = :version, UPDATED_BY = :by, UPDATED_AT = SYSTIMESTAMP
                 WHERE LESSON_ID = :id AND VERSION_NO = :expected""")
                .params(lessonParams(l, by)).param("expected", expectedVersion).update() == 1;
    }

    private static Map<String, Object> lessonParams(Map<String, Object> l, String by) {
        Map<String, Object> p = new LinkedHashMap<>();
        p.put("id", l.get("id"));
        p.put("outcome", text(l.get("outcome")));
        p.put("account", text(l.get("accountName")));
        p.put("reason", text(l.get("reason")));
        p.put("lesson", text(l.get("lesson")));
        p.put("stage", text(l.get("stage")));
        p.put("competitor", text(l.get("competitor")));
        p.put("recordedAt", utc(l.get("recordedAt")));
        p.put("applied", Boolean.TRUE.equals(l.get("applied")) ? "Y" : "N");
        p.put("destination", text(l.get("destination")));
        p.put("note", text(l.get("note")));
        p.put("version", toNumber(l.get("version")));
        p.put("by", actor(by));
        return p;
    }

    // ------------------------------------------------------------------ pilot measures

    private static Map<String, Object> measureRow(ResultSet rs) throws SQLException {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", rs.getString("MEASURE_ID"));
        m.put("version", rs.getInt("VERSION_NO"));
        put(m, "name", rs.getString("MEASURE_NAME"));
        put(m, "unit", rs.getString("UNIT"));
        put(m, "baseline", decimal(rs, "BASELINE"));
        put(m, "target", decimal(rs, "TARGET"));
        put(m, "actual", decimal(rs, "ACTUAL"));
        put(m, "direction", rs.getString("DIRECTION"));
        String notes = rs.getString("NOTES");
        m.put("notes", notes == null ? "" : notes);
        put(m, "updatedBy", rs.getString("UPDATED_BY_NAME"));
        put(m, "updatedAt", iso(rs, "UPDATED_AT"));
        return m;
    }

    private static Double decimal(ResultSet rs, String col) throws SQLException {
        BigDecimal value = rs.getBigDecimal(col);
        return value == null ? null : value.doubleValue();
    }

    public List<Map<String, Object>> measures() {
        return jdbc.sql("SELECT * FROM DS_ENG_PILOT_MEASURE ORDER BY SORT_ORDER, MEASURE_ID").query((rs, n) -> measureRow(rs)).list();
    }

    /** One measure, its row locked until the transaction ends. */
    public Optional<Map<String, Object>> lockMeasure(String id) {
        return jdbc.sql("SELECT * FROM DS_ENG_PILOT_MEASURE WHERE MEASURE_ID = :id FOR UPDATE").param("id", id)
                .query((rs, n) -> measureRow(rs)).optional();
    }

    /** Saves new figures. Refuses (returns false) when the version moved on. */
    public boolean updateMeasure(Map<String, Object> m, long expectedVersion, String by) {
        return jdbc.sql("""
                UPDATE DS_ENG_PILOT_MEASURE SET BASELINE = :baseline, TARGET = :target, ACTUAL = :actual, NOTES = :notes,
                    UPDATED_BY_NAME = :name, VERSION_NO = :version, UPDATED_BY = :by, UPDATED_AT = :at
                 WHERE MEASURE_ID = :id AND VERSION_NO = :expected""")
                .param("baseline", toNumber(m.get("baseline"))).param("target", toNumber(m.get("target")))
                .param("actual", toNumber(m.get("actual"))).param("notes", text(m.get("notes")))
                .param("name", text(m.get("updatedBy"))).param("version", toNumber(m.get("version")))
                .param("by", actor(by)).param("at", utc(m.get("updatedAt"))).param("id", m.get("id"))
                .param("expected", expectedVersion).update() == 1;
    }
}
