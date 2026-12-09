package com.intellect.dealstudio.enablement;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.stream.Collectors;

import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * Every read and write of sandbox mapping, the developer kit, the enablement hub, practice rooms and partner deal
 * registrations (V200).
 *
 * 9 Dec 2026: these screens kept one JSON document between them ("studio-enablement-partner" in DS_WF_DOCUMENT).
 * We moved it to one table per thing, so writes to different records no longer queue behind one row lock and the
 * data can be queried. Each table is described once below: which JSON key reads which column, in the order the
 * screens have always received them. A column that is empty is left out of the record, as the document did.
 * Times are stored as UTC without a zone and read back as UTC, whatever the server's own zone.
 */
@Repository
public class EnablementPartnerDao {

    enum Kind { TEXT, INT, BOOL, TIME, DAY }

    record Field(String key, String column, Kind kind) {
    }

    /** One table: its name, identity column, reference column and prefix, and its fields in JSON order. */
    record Table(String name, String idColumn, String refColumn, String prefix, boolean versioned, List<Field> fields) {
    }

    static Field text(String key, String column) { return new Field(key, column, Kind.TEXT); }
    static Field num(String key, String column) { return new Field(key, column, Kind.INT); }
    static Field flag(String key, String column) { return new Field(key, column, Kind.BOOL); }
    static Field time(String key, String column) { return new Field(key, column, Kind.TIME); }
    static Field day(String key, String column) { return new Field(key, column, Kind.DAY); }

    static final Table MAPPING = new Table("DS_ENB_SANDBOX_MAPPING", "MAPPING_ID", "MAPPING_REF", "MAP-", true, List.of(
            text("productLine", "PRODUCT_LINE"), text("featureName", "FEATURE_NAME"), text("featureFlag", "FEATURE_FLAG"),
            text("demoPersona", "DEMO_PERSONA"), text("dataPack", "DATA_PACK"), num("maxDays", "MAX_DAYS"),
            num("dailyCostCapGbp", "DAILY_COST_CAP_GBP"), text("updatedBy", "CHANGED_BY_NAME"),
            time("updatedAt", "CHANGED_AT")));

    static final Table KEY = new Table("DS_ENB_DEVELOPER_KEY", "KEY_ID", "KEY_REF", "KEY-", false, List.of(
            text("label", "LABEL"), text("prefix", "KEY_PREFIX"), text("scope", "SCOPE_TEXT"), text("status", "STATUS"),
            text("issuedBy", "ISSUED_BY_NAME"), time("issuedAt", "ISSUED_AT"), day("expiresAt", "EXPIRES_ON")));

    static final Table PLAYBOOK = new Table("DS_ENB_PLAYBOOK", "PLAYBOOK_ID", "PLAYBOOK_REF", "PLB-", true, List.of(
            text("title", "TITLE"), text("kind", "KIND"), text("productLine", "PRODUCT_LINE"),
            text("summary", "SUMMARY_TEXT"), text("publishedBy", "PUBLISHED_BY_NAME"), time("publishedAt", "PUBLISHED_AT")));

    static final Table PRACTICE = new Table("DS_ENB_PRACTICE_ROOM", "PRACTICE_ID", "PRACTICE_REF", "PRC-", false, List.of(
            text("scenario", "SCENARIO"), text("focus", "FOCUS"), flag("prospectVisible", "PROSPECT_VISIBLE"),
            text("owner", "OWNER_NAME"), text("status", "STATUS"), time("createdAt", "OPENED_AT")));

    static final Table DEAL = new Table("DS_PTR_DEAL_REGISTRATION", "DEAL_ID", "DEAL_REF", "PTR-", true, List.of(
            text("bankName", "BANK_NAME"), text("partnerName", "PARTNER_NAME"), text("productLine", "PRODUCT_LINE"),
            num("estimatedValueGbp", "ESTIMATED_VALUE_GBP"), text("status", "STATUS"),
            text("coBrandedRoom", "CO_BRANDED_ROOM"), time("registeredAt", "REGISTERED_AT"),
            text("approvedBy", "APPROVED_BY_NAME"), time("approvedAt", "APPROVED_AT")));

    private final JdbcClient jdbc;

    public EnablementPartnerDao(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    // ------------------------------------------------------------------ reads

    private static String select(Table t) {
        return "SELECT " + t.refColumn() + (t.versioned() ? ", VERSION_NO" : "") + ", "
                + t.fields().stream().map(Field::column).collect(Collectors.joining(", ")) + " FROM " + t.name();
    }

    private static Map<String, Object> row(Table t, ResultSet rs) throws SQLException {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", rs.getString(t.refColumn()));
        if (t.versioned()) m.put("version", rs.getInt("VERSION_NO"));
        for (Field f : t.fields()) {
            Object v = switch (f.kind()) {
                case TEXT -> rs.getString(f.column());
                case INT -> { int n = rs.getInt(f.column()); yield rs.wasNull() ? null : n; }
                case BOOL -> { String s = rs.getString(f.column()); yield s == null ? null : "Y".equals(s); }
                case TIME -> { LocalDateTime d = rs.getObject(f.column(), LocalDateTime.class);
                    yield d == null ? null : d.toInstant(ZoneOffset.UTC).toString(); }
                case DAY -> { LocalDate d = rs.getObject(f.column(), LocalDate.class); yield d == null ? null : d.toString(); }
            };
            if (v != null) m.put(f.key(), v);
        }
        return m;
    }

    /** Every record, in the order the screen lists them: newest first, then the demo order. */
    public List<Map<String, Object>> list(Table t) {
        return jdbc.sql(select(t) + " ORDER BY SORT_NO, " + t.idColumn() + " DESC").query((rs, n) -> row(t, rs)).list();
    }

    public Optional<Map<String, Object>> find(Table t, String ref) {
        return jdbc.sql(select(t) + " WHERE " + t.refColumn() + " = :ref").param("ref", ref)
                .query((rs, n) -> row(t, rs)).optional();
    }

    /** Reads a record and locks its row, so two writers cannot both pass the version check. */
    public Optional<Map<String, Object>> lock(Table t, String ref) {
        return jdbc.sql(select(t) + " WHERE " + t.refColumn() + " = :ref FOR UPDATE").param("ref", ref)
                .query((rs, n) -> row(t, rs)).optional();
    }

    // ------------------------------------------------------------------ writes

    private static Object value(Field f, Object v) {
        if (v == null) return null;
        return switch (f.kind()) {
            case BOOL -> Boolean.TRUE.equals(v) ? "Y" : "N";
            case TIME -> LocalDateTime.ofInstant(v instanceof Instant i ? i : Instant.parse(v.toString()), ZoneOffset.UTC);
            case DAY -> v instanceof LocalDate d ? d : LocalDate.parse(v.toString());
            default -> v;
        };
    }

    private static Field field(Table t, String key) {
        return t.fields().stream().filter(f -> f.key().equals(key)).findFirst()
                .orElseThrow(() -> new IllegalArgumentException(t.name() + " has no field " + key));
    }

    /**
     * Adds a record at the top of the list and returns its reference. The reference is the prefix and one more than
     * the number of records, as the screens have always numbered them. If two people add at the same moment, the
     * second one waits for the first, finds the reference taken, counts again and takes the next number.
     */
    public String insert(Table t, Map<String, Object> values, Map<String, Object> extraColumns, String actor) {
        StringBuilder cols = new StringBuilder(t.refColumn() + ", SORT_NO, CREATED_BY");
        StringBuilder vals = new StringBuilder(":ref, :sort, :actor");
        Map<String, Object> params = new LinkedHashMap<>();
        int i = 0;
        for (Map.Entry<String, Object> e : values.entrySet()) {
            Field f = field(t, e.getKey());
            cols.append(", ").append(f.column());
            vals.append(", :v").append(i);
            params.put("v" + i++, value(f, e.getValue()));
        }
        for (Map.Entry<String, Object> e : extraColumns.entrySet()) {
            cols.append(", ").append(e.getKey());
            vals.append(", :v").append(i);
            params.put("v" + i++, e.getValue());
        }
        String sql = "INSERT INTO " + t.name() + " (" + cols + ") VALUES (" + vals + ")";
        for (int attempt = 0; ; attempt++) {
            long count = jdbc.sql("SELECT COUNT(*) FROM " + t.name()).query(Long.class).single();
            long sort = jdbc.sql("SELECT COALESCE(MIN(SORT_NO), 1) - 1 FROM " + t.name()).query(Long.class).single();
            String ref = t.prefix() + (count + 1);
            try {
                var spec = jdbc.sql(sql).param("ref", ref).param("sort", sort).param("actor", actor);
                for (Map.Entry<String, Object> p : params.entrySet()) spec = spec.param(p.getKey(), p.getValue());
                spec.update();
                return ref;
            } catch (DuplicateKeyException e) {
                if (attempt >= 5) throw e;
            }
        }
    }

    /**
     * Changes the given fields of a locked record and moves its version on by one. Answers the rows changed: 0 means
     * someone else changed the record first.
     */
    public int update(Table t, String ref, int expectedVersion, Map<String, Object> values, String actor, Instant at) {
        StringBuilder set = new StringBuilder();
        Map<String, Object> params = new LinkedHashMap<>();
        int i = 0;
        for (Map.Entry<String, Object> e : values.entrySet()) {
            Field f = field(t, e.getKey());
            set.append(f.column()).append(" = :v").append(i).append(", ");
            params.put("v" + i++, value(f, e.getValue()));
        }
        var spec = jdbc.sql("UPDATE " + t.name() + " SET " + set
                        + "VERSION_NO = VERSION_NO + 1, UPDATED_BY = :actor, UPDATED_AT = :at WHERE "
                        + t.refColumn() + " = :ref AND VERSION_NO = :v")
                .param("actor", actor).param("at", LocalDateTime.ofInstant(at, ZoneOffset.UTC))
                .param("ref", ref).param("v", expectedVersion);
        for (Map.Entry<String, Object> p : params.entrySet()) spec = spec.param(p.getKey(), p.getValue());
        return spec.update();
    }

    /** The partner user who registered a deal, if a person registered it in the studio. */
    public Optional<Long> registeredBy(String dealRef) {
        return jdbc.sql("SELECT REGISTERED_BY_ID FROM DS_PTR_DEAL_REGISTRATION WHERE DEAL_REF = :ref")
                .param("ref", dealRef).query((rs, n) -> { long id = rs.getLong(1); return rs.wasNull() ? null : id; })
                .list().stream().filter(java.util.Objects::nonNull).findFirst();
    }
}
