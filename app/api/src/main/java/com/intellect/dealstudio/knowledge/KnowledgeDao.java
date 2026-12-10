package com.intellect.dealstudio.knowledge;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * Every read and write of the Knowledge Studio tables (V190).
 *
 * 9 Dec 2026: we moved the studio off its single JSON document ("knowledge-studio" in DS_WF_DOCUMENT) onto one table
 * per kind of item, so writes to different records no longer queue behind one row lock and the content can be
 * queried. Each kind is described once (table, ref prefix, and its columns in the order the API shows its keys), and
 * the reads build exactly the record the screens saw before: same keys, same order, optional keys left out until set.
 *
 * Times are stored as UTC without a zone, at full precision, and read back as the same instant.
 */
@Repository
public class KnowledgeDao {

    enum Type { TEXT, INT, BOOL, TIME }

    /** One API key and the column behind it. An optional key is left out of the record while its column is null. */
    record Col(String key, String column, Type type, boolean optional) {
        static Col text(String key, String column) { return new Col(key, column, Type.TEXT, false); }
        static Col num(String key, String column) { return new Col(key, column, Type.INT, false); }
        static Col bool(String key, String column) { return new Col(key, column, Type.BOOL, false); }
        static Col time(String key, String column) { return new Col(key, column, Type.TIME, false); }
        static Col optText(String key, String column) { return new Col(key, column, Type.TEXT, true); }
        static Col optTime(String key, String column) { return new Col(key, column, Type.TIME, true); }
    }

    /** One kind of studio item. A kind without a line (annexures) is shared by every line. */
    enum Kind {
        ANNEXURE("DS_KNW_ANNEXURE", "ANX-", false, true, List.of(
                Col.text("title", "TITLE"), Col.text("category", "CATEGORY"), Col.text("validUntil", "VALID_UNTIL"),
                Col.text("owner", "OWNER_NAME"), Col.time("updatedAt", "CHANGED_AT"), Col.text("status", "STATUS"))),
        UPLOAD("DS_KNW_UPLOAD", "UPL-", true, true, List.of(
                Col.text("fileName", "FILE_NAME"), Col.num("rowsAccepted", "ROWS_ACCEPTED"),
                Col.num("rowsRejected", "ROWS_REJECTED"), Col.text("status", "STATUS"),
                Col.text("uploadedBy", "UPLOADED_BY_NAME"), Col.time("uploadedAt", "UPLOADED_AT"))),
        RELEASE_DIFF("DS_KNW_RELEASE_DIFF", "DIF-", true, true, List.of(
                Col.text("release", "RELEASE_TAG"), Col.text("summary", "SUMMARY_TEXT"),
                Col.num("impactedRooms", "IMPACTED_ROOMS"), Col.text("status", "STATUS"),
                Col.optText("approvedBy", "APPROVED_BY_NAME"), Col.optTime("approvedAt", "APPROVED_AT"))),
        JOURNEY("DS_KNW_JOURNEY", "JRN-", true, true, List.of(
                Col.text("name", "JOURNEY_NAME"), Col.text("opportunityType", "OPP_TYPE"),
                Col.text("outcome", "OUTCOME_TEXT"), Col.text("status", "STATUS"),
                Col.text("updatedBy", "CHANGED_BY_NAME"), Col.time("updatedAt", "CHANGED_AT"))),
        FEATURE("DS_KNW_FEATURE", "FTR-", true, true, List.of(
                Col.text("name", "FEATURE_NAME"), Col.text("kind", "FEATURE_KIND"), Col.num("weeks", "WEEKS"),
                Col.text("releaseTag", "RELEASE_TAG"), Col.text("status", "STATUS"),
                Col.text("updatedBy", "CHANGED_BY_NAME"))),
        ANSWER("DS_KNW_ANSWER", "ANS-", true, true, List.of(
                Col.text("topic", "TOPIC"), Col.text("category", "CATEGORY"), Col.text("fit", "FIT"),
                Col.text("canonicalText", "CANONICAL_TEXT"), Col.text("owner", "OWNER_NAME"),
                Col.time("updatedAt", "CHANGED_AT"))),
        PROOF("DS_KNW_PROOF", "PRF-", true, true, List.of(
                Col.text("client", "CLIENT_NAME"), Col.text("headline", "HEADLINE"), Col.text("expiresAt", "EXPIRES_ON"),
                Col.text("consentStatus", "CONSENT_STATUS"), Col.text("owner", "OWNER_NAME"),
                Col.optText("approvedBy", "APPROVED_BY_NAME"))),
        COLLATERAL("DS_KNW_COLLATERAL", "COL-", true, true, List.of(
                Col.text("title", "TITLE"), Col.text("format", "ASSET_FORMAT"), Col.text("audience", "AUDIENCE"),
                Col.text("updatedBy", "CHANGED_BY_NAME"), Col.time("updatedAt", "CHANGED_AT"))),
        TEMPLATE("DS_KNW_TEMPLATE", "TPL-", true, true, List.of(
                Col.text("name", "TEMPLATE_NAME"), Col.text("blockType", "BLOCK_TYPE"), Col.text("status", "STATUS"),
                Col.text("updatedBy", "CHANGED_BY_NAME"))),
        REGIONAL_MEMBER("DS_KNW_REGIONAL_MEMBER", "RTM-", true, true, List.of(
                Col.text("region", "REGION_NAME"), Col.text("person", "PERSON_NAME"), Col.text("roleTitle", "ROLE_TITLE"),
                Col.bool("active", "ACTIVE"))),
        HEALTH("DS_KNW_HEALTH_ISSUE", "HLT-", true, true, List.of(
                Col.text("kind", "ISSUE_KIND"), Col.text("item", "ITEM_TEXT"), Col.text("severity", "SEVERITY"),
                Col.text("status", "STATUS"), Col.optText("resolvedBy", "RESOLVED_BY_NAME"))),
        BID_PROMOTION("DS_KNW_BID_PROMOTION", "PRM-", true, true, List.of(
                Col.text("sourceBid", "SOURCE_BID"), Col.text("topic", "TOPIC"), Col.text("answerText", "ANSWER_TEXT"),
                Col.text("suggestedBy", "SUGGESTED_BY_NAME"), Col.text("status", "STATUS"),
                Col.optText("promotedBy", "PROMOTED_BY_NAME"), Col.optTime("promotedAt", "PROMOTED_AT"))),
        // Performance figures carry no "version" key on screen; the row still has VERSION_NO like every table.
        PERFORMANCE("DS_KNW_PERFORMANCE", "PERF-", true, false, List.of(
                Col.text("asset", "ASSET_NAME"), Col.num("roomViews", "ROOM_VIEWS"), Col.num("rfpReuses", "RFP_REUSES"),
                Col.num("winRatePct", "WIN_RATE_PCT")));

        final String table;
        final String prefix;
        final boolean perLine;
        final boolean showsVersion;
        final List<Col> cols;

        Kind(String table, String prefix, boolean perLine, boolean showsVersion, List<Col> cols) {
            this.table = table;
            this.prefix = prefix;
            this.perLine = perLine;
            this.showsVersion = showsVersion;
            this.cols = cols;
        }

        Col col(String key) {
            return cols.stream().filter(c -> c.key().equals(key)).findFirst()
                    .orElseThrow(() -> new IllegalArgumentException(name() + " has no key " + key));
        }

        String select() {
            StringBuilder sql = new StringBuilder("SELECT ITEM_REF, VERSION_NO");
            cols.forEach(c -> sql.append(", ").append(c.column()));
            return sql.append(" FROM ").append(table).toString();
        }

        String scope() {
            return perLine ? " WHERE PRODUCT_LINE = :line" : " WHERE 1 = 1";
        }
    }

    private final JdbcClient jdbc;

    public KnowledgeDao(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    // ------------------------------------------------------------------ time helpers

    static LocalDateTime utc(Instant i) {
        return i == null ? null : LocalDateTime.ofInstant(i, ZoneOffset.UTC);
    }

    private static String iso(ResultSet rs, String col) throws SQLException {
        LocalDateTime t = rs.getObject(col, LocalDateTime.class);
        return t == null ? null : t.toInstant(ZoneOffset.UTC).toString();
    }

    // ------------------------------------------------------------------ items

    private static Map<String, Object> record(Kind kind, ResultSet rs) throws SQLException {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", rs.getString("ITEM_REF"));
        if (kind.showsVersion) m.put("version", rs.getInt("VERSION_NO"));
        for (Col c : kind.cols) {
            Object v = switch (c.type()) {
                case TEXT -> rs.getString(c.column());
                case INT -> rs.getObject(c.column()) == null ? null : rs.getInt(c.column());
                case BOOL -> rs.getString(c.column()) == null ? null : "Y".equals(rs.getString(c.column()));
                case TIME -> iso(rs, c.column());
            };
            if (v == null && c.optional()) continue;
            m.put(c.key(), v);
        }
        return m;
    }

    /** The kind's records for a line (ignored for shared kinds), in the order the screens show them. */
    public List<Map<String, Object>> list(Kind kind, String line) {
        var sql = jdbc.sql(kind.select() + kind.scope() + " ORDER BY SORT_ORDER, ITEM_REF");
        if (kind.perLine) sql = sql.param("line", line);
        return new ArrayList<>(sql.query((rs, n) -> record(kind, rs)).list());
    }

    /** Locks one record for change and returns it as the API shows it. */
    public Optional<Map<String, Object>> lockItem(Kind kind, String line, String ref) {
        var sql = jdbc.sql(kind.select() + kind.scope() + " AND ITEM_REF = :ref FOR UPDATE").param("ref", ref);
        if (kind.perLine) sql = sql.param("line", line);
        return sql.query((rs, n) -> record(kind, rs)).optional();
    }

    /**
     * Serialises the creates that number items in one scope (a line, or the shared annexures), so two people adding
     * at once cannot take the same ref. Changes to existing records never take this lock.
     */
    public void lockNumbering(Kind kind, String line) {
        if (kind.perLine) {
            jdbc.sql("SELECT PRODUCT_LINE FROM DS_KNW_LINE WHERE PRODUCT_LINE = :line FOR UPDATE")
                    .param("line", line).query(String.class).single();
        } else {
            jdbc.sql("SELECT ITEM_REF FROM " + kind.table + " FOR UPDATE").query(String.class).list();
        }
    }

    /**
     * Adds a record at the top of its list with the next ref of its scope, and returns that ref. Call
     * {@link #lockNumbering} first, in the same transaction. Values are keyed by API key.
     */
    public String insert(Kind kind, String line, Map<String, Object> values, String createdBy) {
        var counts = jdbc.sql("SELECT COUNT(*), MIN(SORT_ORDER) FROM " + kind.table + kind.scope());
        if (kind.perLine) counts = counts.param("line", line);
        long[] cm = counts.query((rs, n) -> new long[] { rs.getLong(1), rs.getObject(2) == null ? 1 : rs.getLong(2) }).single();
        String ref = kind.prefix + (cm[0] + 1);
        StringBuilder cols = new StringBuilder("ITEM_REF, SORT_ORDER, VERSION_NO, CREATED_BY");
        StringBuilder vals = new StringBuilder(":ref, :sort, 1, :by");
        if (kind.perLine) {
            cols.append(", PRODUCT_LINE");
            vals.append(", :line");
        }
        Map<String, Object> params = new LinkedHashMap<>();
        for (Col c : kind.cols) {
            if (!values.containsKey(c.key())) continue;
            cols.append(", ").append(c.column());
            vals.append(", :").append(c.column());
            params.put(c.column(), bind(c, values.get(c.key())));
        }
        var sql = jdbc.sql("INSERT INTO " + kind.table + " (" + cols + ") VALUES (" + vals + ")")
                .param("ref", ref).param("sort", cm[1] - 1).param("by", createdBy);
        if (kind.perLine) sql = sql.param("line", line);
        for (var e : params.entrySet()) sql = sql.param(e.getKey(), e.getValue());
        sql.update();
        return ref;
    }

    /**
     * Changes a locked record: sets the given values (by API key), moves VERSION_NO on by one and stamps the change.
     * Refuses (returns false) if someone else moved the version since it was read.
     */
    public boolean update(Kind kind, String line, String ref, int version, Map<String, Object> values, String by) {
        StringBuilder set = new StringBuilder("VERSION_NO = VERSION_NO + 1, UPDATED_BY = :by, UPDATED_AT = SYSTIMESTAMP");
        Map<String, Object> params = new LinkedHashMap<>();
        for (var e : values.entrySet()) {
            Col c = kind.col(e.getKey());
            set.append(", ").append(c.column()).append(" = :").append(c.column());
            params.put(c.column(), bind(c, e.getValue()));
        }
        var sql = jdbc.sql("UPDATE " + kind.table + " SET " + set + kind.scope() + " AND ITEM_REF = :ref AND VERSION_NO = :v")
                .param("by", by).param("ref", ref).param("v", version);
        if (kind.perLine) sql = sql.param("line", line);
        for (var e : params.entrySet()) sql = sql.param(e.getKey(), e.getValue());
        return sql.update() == 1;
    }

    private static Object bind(Col c, Object v) {
        if (v == null) return null;
        return switch (c.type()) {
            case TEXT -> v.toString();
            case INT -> ((Number) v).intValue();
            case BOOL -> Boolean.TRUE.equals(v) ? "Y" : "N";
            case TIME -> utc(v instanceof Instant i ? i : Instant.parse(v.toString()));
        };
    }

    // ------------------------------------------------------------------ readiness (one row per line)

    private static final String READINESS_SQL = """
            SELECT VERSION_NO, PUBLISHED_TAG, STATUS, CHECKS_PASSED, CHECKS_TOTAL, NOTE_TEXT, PUBLISHED_BY_NAME,
                   PUBLISHED_AT
              FROM DS_KNW_READINESS WHERE PRODUCT_LINE = :line""";

    private static Map<String, Object> readiness(ResultSet rs) throws SQLException {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("version", rs.getInt("VERSION_NO"));
        m.put("publishedTag", rs.getString("PUBLISHED_TAG"));
        m.put("status", rs.getString("STATUS"));
        if (rs.getObject("CHECKS_PASSED") != null) m.put("checksPassed", rs.getInt("CHECKS_PASSED"));
        if (rs.getObject("CHECKS_TOTAL") != null) m.put("checksTotal", rs.getInt("CHECKS_TOTAL"));
        if (rs.getString("NOTE_TEXT") != null) m.put("note", rs.getString("NOTE_TEXT"));
        if (rs.getString("PUBLISHED_BY_NAME") != null) m.put("publishedBy", rs.getString("PUBLISHED_BY_NAME"));
        String at = iso(rs, "PUBLISHED_AT");
        if (at != null) m.put("publishedAt", at);
        return m;
    }

    /** The line's readiness as the API shows it; empty if the line has none yet. */
    public Optional<Map<String, Object>> readiness(String line) {
        return jdbc.sql(READINESS_SQL).param("line", line).query((rs, n) -> readiness(rs)).optional();
    }

    public Optional<Map<String, Object>> lockReadiness(String line) {
        return jdbc.sql(READINESS_SQL + " FOR UPDATE").param("line", line).query((rs, n) -> readiness(rs)).optional();
    }

    /** Records a publish on an existing readiness row. False if the version moved since it was read. */
    public boolean publish(String line, int version, String tag, String note, String byName, Instant at, String by) {
        return jdbc.sql("""
                UPDATE DS_KNW_READINESS
                   SET VERSION_NO = VERSION_NO + 1, PUBLISHED_TAG = :tag, STATUS = 'published', NOTE_TEXT = :note,
                       PUBLISHED_BY_NAME = :name, PUBLISHED_AT = :at, UPDATED_BY = :by, UPDATED_AT = SYSTIMESTAMP
                 WHERE PRODUCT_LINE = :line AND VERSION_NO = :v""")
                .param("tag", tag).param("note", note).param("name", byName).param("at", utc(at)).param("by", by)
                .param("line", line).param("v", version).update() == 1;
    }

    /** Records the result of a readiness check run. False if the version moved since it was read. */
    public boolean recordCheck(String line, int version, int passed, int total, String by) {
        return jdbc.sql("""
                UPDATE DS_KNW_READINESS
                   SET VERSION_NO = VERSION_NO + 1, CHECKS_PASSED = :p, CHECKS_TOTAL = :t, UPDATED_BY = :by,
                       UPDATED_AT = SYSTIMESTAMP
                 WHERE PRODUCT_LINE = :line AND VERSION_NO = :v""")
                .param("p", passed).param("t", total).param("by", by).param("line", line).param("v", version)
                .update() == 1;
    }

    /** The first publish of a line that has no readiness row yet (only without demo data). */
    public void publishFirst(String line, int newVersion, String tag, String note, String byName, Instant at, String by) {
        jdbc.sql("""
                INSERT INTO DS_KNW_READINESS (PRODUCT_LINE, PUBLISHED_TAG, STATUS, NOTE_TEXT, PUBLISHED_BY_NAME,
                                              PUBLISHED_AT, VERSION_NO, CREATED_BY)
                VALUES (:line, :tag, 'published', :note, :name, :at, :v, :by)""")
                .param("line", line).param("tag", tag).param("note", note).param("name", byName)
                .param("at", utc(at)).param("v", newVersion).param("by", by).update();
    }
}
