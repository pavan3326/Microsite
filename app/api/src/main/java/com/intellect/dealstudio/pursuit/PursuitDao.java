package com.intellect.dealstudio.pursuit;

import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * Every read and write of the pursuit hub (V170): quick rooms with their checks, versions and guests, opportunities,
 * delivery handovers, campaign rooms, the shared id counter and the room visit log.
 *
 * <p>9 Dec 2026: these moved here from the "pursuit" and "room_telemetry" JSON documents in DS_WF_DOCUMENT. One row
 * per area put every write behind one row lock and none of it could be queried. We now keep one row per record, lock
 * only the record being changed and check its version column.
 *
 * <p>The service still works on plain maps shaped exactly like the answers the screens read, so the contract does not
 * move. This class turns rows into those maps (keys in the order the screens have always received them, null values
 * left out) and maps back into rows. Times are stored as UTC to the nanosecond and read back as the same ISO text.
 * A number read back is a whole number when it has no fraction.
 */
@Repository
public class PursuitDao {

    /** Opportunity text fields a person may deliberately leave empty; Oracle cannot keep an empty text, so we list them. */
    static final List<String> BLANKABLE = List.of("productPillar", "demoType", "demoDate", "painPoints", "dealType",
            "estCloseDate", "competitor", "sowStatus", "legalStatus", "rfpDueDate");

    private final JdbcClient jdbc;

    public PursuitDao(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    // ------------------------------------------------------------------ value helpers

    static LocalDateTime utc(Object iso) {
        if (iso == null) return null;
        String text = iso.toString();
        if (text.isBlank()) return null;
        return LocalDateTime.ofInstant(Instant.parse(text), ZoneOffset.UTC);
    }

    static String iso(ResultSet rs, String col) throws SQLException {
        LocalDateTime t = rs.getObject(col, LocalDateTime.class);
        return t == null ? null : t.toInstant(ZoneOffset.UTC).toString();
    }

    /** A stored number as the answer carried it: whole numbers as integers, anything with a fraction as a double. */
    static Number number(ResultSet rs, String col) throws SQLException {
        BigDecimal value = rs.getBigDecimal(col);
        if (value == null) return null;
        BigDecimal plain = value.stripTrailingZeros();
        if (plain.scale() <= 0) {
            long whole = plain.longValueExact();
            return whole >= Integer.MIN_VALUE && whole <= Integer.MAX_VALUE ? (Number) (int) whole : (Number) whole;
        }
        return value.doubleValue();
    }

    static Double decimal(ResultSet rs, String col) throws SQLException {
        BigDecimal value = rs.getBigDecimal(col);
        return value == null ? null : value.doubleValue();
    }

    static BigDecimal toNumber(Object value) {
        return value instanceof Number n && Double.isFinite(n.doubleValue()) ? new BigDecimal(n.toString()) : null;
    }

    static String flag(Object value) {
        if (value == null) return null;
        return Boolean.FALSE.equals(value) ? "N" : "Y";
    }

    static String text(Object value) {
        return value == null ? null : value.toString();
    }

    /** Text that is always present in the answer: Oracle keeps "" as null, so null reads back as "". */
    static String always(ResultSet rs, String col) throws SQLException {
        String value = rs.getString(col);
        return value == null ? "" : value;
    }

    static void put(Map<String, Object> m, String key, Object value) {
        if (value != null) m.put(key, value);
    }

    @SuppressWarnings("unchecked")
    static List<Map<String, Object>> records(Object raw) {
        return raw instanceof List<?> xs ? (List<Map<String, Object>>) xs : List.of();
    }

    @SuppressWarnings("unchecked")
    static Map<String, Object> object(Object raw) {
        return raw instanceof Map<?, ?> m ? (Map<String, Object>) m : Map.of();
    }

    static String actor(String login) {
        return login == null || login.isBlank() ? "SYSTEM" : (login.length() > 60 ? login.substring(0, 60) : login);
    }

    // ------------------------------------------------------------------ the shared id counter

    /** The next shared number (101, 102 ...). Locks the counter row until the caller's transaction ends. */
    public int nextSeq(String by) {
        long last = jdbc.sql("SELECT LAST_NO FROM DS_PUR_COUNTER WHERE COUNTER_CODE = 'SEQ' FOR UPDATE")
                .query(Long.class).single();
        jdbc.sql("UPDATE DS_PUR_COUNTER SET LAST_NO = :v, VERSION_NO = VERSION_NO + 1, UPDATED_BY = :by, UPDATED_AT = SYSTIMESTAMP WHERE COUNTER_CODE = 'SEQ'")
                .param("v", last + 1).param("by", actor(by)).update();
        return (int) (last + 1);
    }

    // ------------------------------------------------------------------ access scoping (DS_WF_RESOURCE)

    /**
     * Registers a new room or opportunity for WorkflowGate.resource, exactly as WorkflowStore.register did when the
     * record was saved into the pursuit document: Wealth business unit, the lending line only when the product line
     * says lending, UK region, NEW_LOGO only for a new-logo engagement, and a deal team of every active demo person
     * plus the record's owner.
     */
    public void register(String id, Object productLine, Object engagementType, Object owner) {
        if (jdbc.sql("SELECT COUNT(*) FROM DS_WF_RESOURCE WHERE RESOURCE_ID = :id").param("id", id).query(Long.class).single() > 0) {
            return;
        }
        String line = Objects.toString(productLine, "Intellect Wealth").toLowerCase().contains("lend") ? "EMACH_LENDING" : "EMACH_WEALTH";
        jdbc.sql("""
                INSERT INTO DS_WF_RESOURCE (RESOURCE_ID, BU_CODE, PRODUCT_LINE, REGION_CODE, OPP_TYPE)
                VALUES (:id, 'WEALTH', :line, 'UK', :type)""")
                .param("id", id).param("line", line)
                .param("type", "new-logo".equals(engagementType) ? "NEW_LOGO" : "EXISTING").update();
        jdbc.sql("""
                INSERT INTO DS_WF_TEAM (RESOURCE_ID, USER_ID)
                SELECT :id, USER_ID FROM DS_IAM_USER WHERE SOURCE = 'DEMO' AND STATUS = 'ACTIVE'""")
                .param("id", id).update();
        if (owner instanceof String name) {
            jdbc.sql("""
                    INSERT INTO DS_WF_TEAM (RESOURCE_ID, USER_ID)
                    SELECT :id, u.USER_ID FROM DS_IAM_USER u WHERE (u.LOGIN = :name OR u.DISPLAY_NAME = :name)
                       AND NOT EXISTS (SELECT 1 FROM DS_WF_TEAM t WHERE t.RESOURCE_ID = :id AND t.USER_ID = u.USER_ID)""")
                    .param("id", id).param("name", name).update();
        }
    }

    // ------------------------------------------------------------------ quick rooms

    private static final String ROOM_SQL = "SELECT * FROM DS_PUR_ROOM";

    private static Map<String, Object> roomRow(ResultSet rs) throws SQLException {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", rs.getString("ROOM_ID"));
        m.put("version", rs.getInt("VERSION_NO"));
        put(m, "accountName", rs.getString("ACCOUNT_NAME"));
        put(m, "websiteUrl", rs.getString("WEBSITE_URL"));
        put(m, "productLine", rs.getString("PRODUCT_LINE"));
        put(m, "engagementType", rs.getString("ENGAGEMENT_TYPE"));
        put(m, "templateId", rs.getString("TEMPLATE_ID"));
        put(m, "templateName", rs.getString("TEMPLATE_NAME"));
        put(m, "status", rs.getString("STATUS"));
        put(m, "primaryColor", rs.getString("PRIMARY_COLOR"));
        put(m, "accentColor", rs.getString("ACCENT_COLOR"));
        put(m, "monogram", rs.getString("MONOGRAM"));
        put(m, "expiryDays", number(rs, "EXPIRY_DAYS"));
        put(m, "expiresAt", iso(rs, "EXPIRES_AT"));
        put(m, "shareUrl", rs.getString("SHARE_URL"));
        put(m, "rfpFileName", rs.getString("RFP_FILE_NAME"));
        put(m, "notes", rs.getString("NOTES"));
        put(m, "ownerName", rs.getString("OWNER_NAME"));
        put(m, "updatedAt", iso(rs, "UPDATED_AT"));
        put(m, "approvedBy", rs.getString("APPROVED_BY"));
        put(m, "approvedAt", iso(rs, "APPROVED_AT"));
        m.put("ndaRequired", !"N".equals(rs.getString("NDA_REQUIRED")));
        put(m, "ndaSummary", rs.getString("NDA_SUMMARY"));
        return m;
    }

    /** Every room, newest first, each with its guard checks, versions and guests. */
    public List<Map<String, Object>> rooms() {
        List<Map<String, Object>> rooms = jdbc.sql(ROOM_SQL + " ORDER BY ROOM_NO DESC").query((rs, n) -> roomWithNote(rs)).list();
        Map<String, Map<String, Object>> byId = new LinkedHashMap<>();
        rooms.forEach(r -> byId.put((String) r.get("id"), r));
        children(byId, null);
        return rooms;
    }

    /** One room, or empty. With {@code lock} the room row stays locked until the transaction ends. */
    public Optional<Map<String, Object>> room(String id, boolean lock) {
        Optional<Map<String, Object>> room = jdbc.sql(ROOM_SQL + " WHERE ROOM_ID = :id" + (lock ? " FOR UPDATE" : ""))
                .param("id", id).query((rs, n) -> roomWithNote(rs)).optional();
        room.ifPresent(r -> {
            Map<String, Map<String, Object>> byId = new LinkedHashMap<>();
            byId.put(id, r);
            children(byId, id);
        });
        return room;
    }

    /**
     * The opportunities a pursuit room is linked to (item 6, 11-Dec-2026). compose-editorial used to fall back to the
     * hard-coded OPP-2027-014 when the caller sent no oppRef, so any room could be composed from Ashcombe &amp; Hale's
     * Knowledge Book. The opportunity now comes from the room record: DS_PUR_ROOM.OPP_REF (V220) when set, otherwise
     * the DS_PUR_OPPORTUNITY rows whose ROOM_ID points at this room (V170). Empty when the room is not linked or does
     * not exist; the caller decides what that means.
     */
    public List<String> roomOpportunityRefs(String roomId) {
        Optional<String> direct = jdbc.sql("SELECT OPP_REF FROM DS_PUR_ROOM WHERE ROOM_ID = :id")
                .param("id", roomId).query((rs, n) -> Optional.ofNullable(rs.getString("OPP_REF")))
                .optional().flatMap(o -> o);
        if (direct.isPresent()) {
            return List.of(direct.get());
        }
        return jdbc.sql("SELECT OPP_REF FROM DS_PUR_OPPORTUNITY WHERE ROOM_ID = :id ORDER BY OPP_REF")
                .param("id", roomId).query(String.class).list();
    }

    private static Map<String, Object> roomWithNote(ResultSet rs) throws SQLException {
        Map<String, Object> m = roomRow(rs);
        m.put("guards", new ArrayList<Map<String, Object>>());
        m.put("versions", new ArrayList<Map<String, Object>>());
        m.put("guests", new ArrayList<Map<String, Object>>());
        m.put("sections", new ArrayList<Map<String, Object>>());
        m.put("documents", new ArrayList<Map<String, Object>>());
        put(m, "reviewNote", rs.getString("REVIEW_NOTE"));
        return m;
    }

    @SuppressWarnings("unchecked")
    private void children(Map<String, Map<String, Object>> byId, String onlyRoom) {
        String where = onlyRoom == null ? "" : " WHERE ROOM_ID = :id";
        var guards = jdbc.sql("SELECT * FROM DS_PUR_ROOM_GUARD" + where + " ORDER BY ROOM_ID, LIST_POS");
        var versions = jdbc.sql("SELECT * FROM DS_PUR_ROOM_VERSION" + where + " ORDER BY ROOM_ID, LIST_POS");
        var guests = jdbc.sql("SELECT * FROM DS_PUR_ROOM_GUEST" + where + " ORDER BY ROOM_ID, LIST_POS");
        var sections = jdbc.sql("SELECT * FROM DS_PUR_ROOM_SECTION" + where + " ORDER BY ROOM_ID, LIST_POS");
        var docs = jdbc.sql("SELECT ROOM_ID, DOC_ID, LIST_POS, TITLE, CATEGORY, SUMMARY, FILE_NAME, MIME_TYPE, SIZE_BYTES, REQUIRES_NDA, STORAGE_KEY, SHA256, DOWNLOADS, LAST_DOWNLOADED_AT, UPDATED_AT, CREATED_AT, CASE WHEN STORAGE_KEY IS NOT NULL THEN 'Y' ELSE 'N' END AS HAS_CONTENT FROM DS_PUR_ROOM_DOC" + where + " ORDER BY ROOM_ID, LIST_POS");
        if (onlyRoom != null) {
            guards = guards.param("id", onlyRoom);
            versions = versions.param("id", onlyRoom);
            guests = guests.param("id", onlyRoom);
            sections = sections.param("id", onlyRoom);
            docs = docs.param("id", onlyRoom);
        }
        guards.query((ResultSet rs) -> {
            Map<String, Object> g = new LinkedHashMap<>();
            g.put("id", rs.getString("GUARD_ID"));
            put(g, "label", rs.getString("LABEL"));
            put(g, "detail", rs.getString("DETAIL"));
            put(g, "status", rs.getString("STATUS"));
            add(byId, rs.getString("ROOM_ID"), "guards", g);
        });
        versions.query((ResultSet rs) -> {
            Map<String, Object> v = new LinkedHashMap<>();
            v.put("versionNumber", rs.getInt("VERSION_NUMBER"));
            put(v, "status", rs.getString("STATUS"));
            put(v, "summary", rs.getString("SUMMARY"));
            put(v, "createdBy", rs.getString("AUTHOR_NAME"));
            put(v, "createdAt", iso(rs, "AUTHORED_AT"));
            put(v, "approvedBy", rs.getString("APPROVED_BY"));
            put(v, "approvedAt", iso(rs, "APPROVED_AT"));
            add(byId, rs.getString("ROOM_ID"), "versions", v);
        });
        guests.query((ResultSet rs) -> {
            Map<String, Object> g = new LinkedHashMap<>();
            g.put("id", rs.getString("GUEST_ID"));
            put(g, "name", rs.getString("GUEST_NAME"));
            put(g, "email", rs.getString("EMAIL"));
            put(g, "role", rs.getString("ROLE_CODE"));
            put(g, "roleTitle", rs.getString("ROLE_TITLE"));
            put(g, "status", rs.getString("STATUS"));
            put(g, "inviteUrl", rs.getString("INVITE_URL"));
            put(g, "expiresAt", iso(rs, "EXPIRES_AT"));
            put(g, "lastVisitAt", iso(rs, "LAST_VISIT_AT"));
            add(byId, rs.getString("ROOM_ID"), "guests", g);
        });
        sections.query((ResultSet rs) -> {
            Map<String, Object> s = new LinkedHashMap<>();
            s.put("id", rs.getString("SECTION_ID"));
            s.put("kind", rs.getString("SECTION_KIND"));
            s.put("title", rs.getString("TITLE"));
            put(s, "heading", rs.getString("HEADING"));
            put(s, "body", rs.getString("BODY"));
            s.put("audience", always(rs, "AUDIENCE").isEmpty() ? "ALL" : rs.getString("AUDIENCE"));
            s.put("visible", !"N".equals(rs.getString("VISIBLE")));
            s.put("order", rs.getInt("LIST_POS"));
            add(byId, rs.getString("ROOM_ID"), "sections", s);
        });
        docs.query((ResultSet rs) -> {
            add(byId, rs.getString("ROOM_ID"), "documents", docMetaRow(rs));
        });
    }

    private static Map<String, Object> docMetaRow(ResultSet rs) throws SQLException {
        Map<String, Object> d = new LinkedHashMap<>();
        d.put("id", rs.getString("DOC_ID"));
        d.put("title", rs.getString("TITLE"));
        d.put("category", rs.getString("CATEGORY"));
        put(d, "summary", rs.getString("SUMMARY"));
        d.put("fileName", rs.getString("FILE_NAME"));
        put(d, "mimeType", rs.getString("MIME_TYPE"));
        long sizeBytes = rs.getLong("SIZE_BYTES");
        d.put("sizeBytes", sizeBytes);
        d.put("sizeLabel", formatSize(sizeBytes));
        d.put("requiresNda", "Y".equals(rs.getString("REQUIRES_NDA")));
        d.put("downloads", rs.getInt("DOWNLOADS"));
        put(d, "lastDownloadedAt", iso(rs, "LAST_DOWNLOADED_AT"));
        String updated = iso(rs, "UPDATED_AT");
        d.put("updatedAt", updated != null ? updated : iso(rs, "CREATED_AT"));
        d.put("hasFileContent", "Y".equals(rs.getString("HAS_CONTENT")));
        return d;
    }

    private static String formatSize(long bytes) {
        if (bytes <= 0) return "1 KB";
        if (bytes < 1024) return bytes + " B";
        if (bytes < 1024 * 1024) return Math.max(1, Math.round(bytes / 1024.0)) + " KB";
        return String.format(java.util.Locale.ROOT, "%.1f MB", bytes / (1024.0 * 1024.0));
    }

    @SuppressWarnings("unchecked")
    private static void add(Map<String, Map<String, Object>> byId, String roomId, String list, Map<String, Object> item) {
        Map<String, Object> room = byId.get(roomId);
        if (room != null) ((List<Map<String, Object>>) room.get(list)).add(item);
    }

    public void insertRoom(Map<String, Object> r, String by) {
        jdbc.sql("""
                INSERT INTO DS_PUR_ROOM (ROOM_ID, ACCOUNT_NAME, WEBSITE_URL, PRODUCT_LINE, ENGAGEMENT_TYPE, TEMPLATE_ID,
                    TEMPLATE_NAME, STATUS, PRIMARY_COLOR, ACCENT_COLOR, MONOGRAM, EXPIRY_DAYS, EXPIRES_AT, SHARE_URL,
                    RFP_FILE_NAME, NOTES, OWNER_NAME, REVIEW_NOTE, APPROVED_BY, APPROVED_AT, NDA_REQUIRED, NDA_SUMMARY,
                    VERSION_NO, CREATED_BY, UPDATED_BY, UPDATED_AT)
                VALUES (:id, :account, :website, :line, :engagement, :template, :templateName, :status, :primary, :accent,
                    :monogram, :expiryDays, :expiresAt, :shareUrl, :rfp, :notes, :owner, :reviewNote, :approvedBy,
                    :approvedAt, :ndaRequired, :ndaSummary, :version, :by, :by, :updatedAt)""")
                .params(roomParams(r, by)).update();
        replaceRoomChildren(r, by);
    }

    /** Saves a changed room. Refuses (returns false) when the row no longer carries {@code expectedVersion}. */
    public boolean updateRoom(Map<String, Object> r, long expectedVersion, String by) {
        Map<String, Object> p = roomParams(r, by);
        p.put("expected", expectedVersion);
        int n = jdbc.sql("""
                UPDATE DS_PUR_ROOM SET ACCOUNT_NAME = :account, WEBSITE_URL = :website, PRODUCT_LINE = :line,
                    ENGAGEMENT_TYPE = :engagement, TEMPLATE_ID = :template, TEMPLATE_NAME = :templateName, STATUS = :status,
                    PRIMARY_COLOR = :primary, ACCENT_COLOR = :accent, MONOGRAM = :monogram, EXPIRY_DAYS = :expiryDays,
                    EXPIRES_AT = :expiresAt, SHARE_URL = :shareUrl, RFP_FILE_NAME = :rfp, NOTES = :notes,
                    OWNER_NAME = :owner, REVIEW_NOTE = :reviewNote, APPROVED_BY = :approvedBy, APPROVED_AT = :approvedAt,
                    NDA_REQUIRED = :ndaRequired, NDA_SUMMARY = :ndaSummary,
                    VERSION_NO = :version, UPDATED_BY = :by, UPDATED_AT = :updatedAt
                 WHERE ROOM_ID = :id AND VERSION_NO = :expected""")
                .params(p).update();
        if (n != 1) return false;
        replaceRoomChildren(r, by);
        return true;
    }

    private static Map<String, Object> roomParams(Map<String, Object> r, String by) {
        Map<String, Object> p = new LinkedHashMap<>();
        p.put("id", r.get("id"));
        p.put("account", text(r.get("accountName")));
        p.put("website", text(r.get("websiteUrl")));
        p.put("line", text(r.get("productLine")));
        p.put("engagement", text(r.get("engagementType")));
        p.put("template", text(r.get("templateId")));
        p.put("templateName", text(r.get("templateName")));
        p.put("status", text(r.get("status")));
        p.put("primary", text(r.get("primaryColor")));
        p.put("accent", text(r.get("accentColor")));
        p.put("monogram", text(r.get("monogram")));
        p.put("expiryDays", toNumber(r.get("expiryDays")));
        p.put("expiresAt", utc(r.get("expiresAt")));
        p.put("shareUrl", text(r.get("shareUrl")));
        p.put("rfp", text(r.get("rfpFileName")));
        p.put("notes", text(r.get("notes")));
        p.put("owner", text(r.get("ownerName")));
        p.put("reviewNote", text(r.get("reviewNote")));
        p.put("approvedBy", text(r.get("approvedBy")));
        p.put("approvedAt", utc(r.get("approvedAt")));
        p.put("ndaRequired", Boolean.FALSE.equals(r.get("ndaRequired")) ? "N" : "Y");
        p.put("ndaSummary", text(r.get("ndaSummary")));
        p.put("version", toNumber(r.get("version")));
        p.put("by", actor(by));
        p.put("updatedAt", utc(r.get("updatedAt")));
        return p;
    }

    private void replaceRoomChildren(Map<String, Object> r, String by) {
        String id = (String) r.get("id");
        for (String table : List.of("DS_PUR_ROOM_GUARD", "DS_PUR_ROOM_VERSION", "DS_PUR_ROOM_GUEST", "DS_PUR_ROOM_SECTION")) {
            jdbc.sql("DELETE FROM " + table + " WHERE ROOM_ID = :id").param("id", id).update();
        }
        int pos = 0;
        for (Map<String, Object> g : records(r.get("guards"))) {
            jdbc.sql("""
                    INSERT INTO DS_PUR_ROOM_GUARD (ROOM_ID, GUARD_ID, LIST_POS, LABEL, DETAIL, STATUS, CREATED_BY)
                    VALUES (:room, :id, :pos, :label, :detail, :status, :by)""")
                    .param("room", id).param("id", text(g.get("id"))).param("pos", ++pos).param("label", text(g.get("label")))
                    .param("detail", text(g.get("detail"))).param("status", text(g.get("status"))).param("by", actor(by)).update();
        }
        pos = 0;
        for (Map<String, Object> v : records(r.get("versions"))) {
            jdbc.sql("""
                    INSERT INTO DS_PUR_ROOM_VERSION (ROOM_ID, VERSION_NUMBER, LIST_POS, STATUS, SUMMARY, AUTHOR_NAME,
                        AUTHORED_AT, APPROVED_BY, APPROVED_AT, CREATED_BY)
                    VALUES (:room, :no, :pos, :status, :summary, :author, :authoredAt, :approvedBy, :approvedAt, :by)""")
                    .param("room", id).param("no", toNumber(v.get("versionNumber"))).param("pos", ++pos)
                    .param("status", text(v.get("status"))).param("summary", text(v.get("summary")))
                    .param("author", text(v.get("createdBy"))).param("authoredAt", utc(v.get("createdAt")))
                    .param("approvedBy", text(v.get("approvedBy"))).param("approvedAt", utc(v.get("approvedAt")))
                    .param("by", actor(by)).update();
        }
        pos = 0;
        for (Map<String, Object> g : records(r.get("guests"))) {
            jdbc.sql("""
                    INSERT INTO DS_PUR_ROOM_GUEST (ROOM_ID, GUEST_ID, LIST_POS, GUEST_NAME, EMAIL, ROLE_CODE, ROLE_TITLE,
                        STATUS, INVITE_URL, EXPIRES_AT, LAST_VISIT_AT, CREATED_BY)
                    VALUES (:room, :id, :pos, :name, :email, :role, :title, :status, :url, :expiresAt, :lastVisitAt, :by)""")
                    .param("room", id).param("id", text(g.get("id"))).param("pos", ++pos).param("name", text(g.get("name")))
                    .param("email", text(g.get("email"))).param("role", text(g.get("role"))).param("title", text(g.get("roleTitle")))
                    .param("status", text(g.get("status"))).param("url", text(g.get("inviteUrl")))
                    .param("expiresAt", utc(g.get("expiresAt"))).param("lastVisitAt", utc(g.get("lastVisitAt")))
                    .param("by", actor(by)).update();
        }
        pos = 0;
        for (Map<String, Object> s : records(r.get("sections"))) {
            jdbc.sql("""
                    INSERT INTO DS_PUR_ROOM_SECTION (ROOM_ID, SECTION_ID, LIST_POS, SECTION_KIND, TITLE, HEADING, BODY, AUDIENCE, VISIBLE, CREATED_BY)
                    VALUES (:room, :id, :pos, :kind, :title, :heading, :body, :audience, :visible, :by)""")
                    .param("room", id).param("id", text(s.get("id"))).param("pos", ++pos)
                    .param("kind", text(s.get("kind")) == null ? "custom" : text(s.get("kind")))
                    .param("title", text(s.get("title"))).param("heading", text(s.get("heading")))
                    .param("body", text(s.get("body")))
                    .param("audience", text(s.get("audience")) == null ? "ALL" : text(s.get("audience")))
                    .param("visible", Boolean.FALSE.equals(s.get("visible")) ? "N" : "Y")
                    .param("by", actor(by)).update();
        }
    }

    public List<Map<String, Object>> roomDocuments(String roomId) {
        return jdbc.sql("SELECT ROOM_ID, DOC_ID, LIST_POS, TITLE, CATEGORY, SUMMARY, FILE_NAME, MIME_TYPE, SIZE_BYTES, REQUIRES_NDA, STORAGE_KEY, SHA256, DOWNLOADS, LAST_DOWNLOADED_AT, UPDATED_AT, CREATED_AT, CASE WHEN STORAGE_KEY IS NOT NULL THEN 'Y' ELSE 'N' END AS HAS_CONTENT FROM DS_PUR_ROOM_DOC WHERE ROOM_ID = :id ORDER BY LIST_POS")
                .param("id", roomId).query((rs, n) -> docMetaRow(rs)).list();
    }

    public Optional<Map<String, Object>> roomDocument(String roomId, String docId) {
        return jdbc.sql("SELECT ROOM_ID, DOC_ID, LIST_POS, TITLE, CATEGORY, SUMMARY, FILE_NAME, MIME_TYPE, SIZE_BYTES, REQUIRES_NDA, STORAGE_KEY, SHA256, DOWNLOADS, LAST_DOWNLOADED_AT, UPDATED_AT, CREATED_AT, CASE WHEN STORAGE_KEY IS NOT NULL THEN 'Y' ELSE 'N' END AS HAS_CONTENT FROM DS_PUR_ROOM_DOC WHERE ROOM_ID = :room AND DOC_ID = :doc")
                .param("room", roomId).param("doc", docId).query((rs, n) -> {
                    Map<String, Object> m = docMetaRow(rs);
                    put(m, "storageKey", rs.getString("STORAGE_KEY"));
                    put(m, "sha256", rs.getString("SHA256"));
                    return m;
                }).optional();
    }

    public void insertRoomDocument(String roomId, Map<String, Object> doc, String storageKey, String sha256, Instant at, String by) {
        int nextPos = jdbc.sql("SELECT COALESCE(MAX(LIST_POS), 0) + 1 FROM DS_PUR_ROOM_DOC WHERE ROOM_ID = :id")
                .param("id", roomId).query(Integer.class).single();
        jdbc.sql("""
                INSERT INTO DS_PUR_ROOM_DOC (ROOM_ID, DOC_ID, LIST_POS, TITLE, CATEGORY, SUMMARY, FILE_NAME, MIME_TYPE,
                    SIZE_BYTES, REQUIRES_NDA, STORAGE_KEY, SHA256, DOWNLOADS, CREATED_BY, UPDATED_AT)
                VALUES (:room, :id, :pos, :title, :category, :summary, :fileName, :mimeType,
                    :sizeBytes, :requiresNda, :storageKey, :sha256, 0, :by, :at)""")
                .param("room", roomId).param("id", text(doc.get("id"))).param("pos", nextPos)
                .param("title", text(doc.get("title"))).param("category", text(doc.get("category")))
                .param("summary", text(doc.get("summary"))).param("fileName", text(doc.get("fileName")))
                .param("mimeType", text(doc.get("mimeType"))).param("sizeBytes", toNumber(doc.get("sizeBytes")))
                .param("requiresNda", Boolean.TRUE.equals(doc.get("requiresNda")) ? "Y" : "N")
                .param("storageKey", storageKey).param("sha256", sha256).param("by", actor(by))
                .param("at", LocalDateTime.ofInstant(at, ZoneOffset.UTC)).update();
    }

    public Optional<String> deleteRoomDocument(String roomId, String docId) {
        Optional<String> existingKey = jdbc.sql("SELECT STORAGE_KEY FROM DS_PUR_ROOM_DOC WHERE ROOM_ID = :room AND DOC_ID = :doc")
                .param("room", roomId).param("doc", docId).query((rs, n) -> rs.getString("STORAGE_KEY")).optional();
        int deleted = jdbc.sql("DELETE FROM DS_PUR_ROOM_DOC WHERE ROOM_ID = :room AND DOC_ID = :doc")
                .param("room", roomId).param("doc", docId).update();
        if (deleted != 1) {
            return Optional.empty();
        }
        return Optional.of(existingKey.orElse(""));
    }

    public void recordDocumentDownload(String roomId, String docId, Instant at) {
        jdbc.sql("UPDATE DS_PUR_ROOM_DOC SET DOWNLOADS = DOWNLOADS + 1, LAST_DOWNLOADED_AT = :at WHERE ROOM_ID = :room AND DOC_ID = :doc")
                .param("at", LocalDateTime.ofInstant(at, ZoneOffset.UTC)).param("room", roomId).param("doc", docId).update();
    }

    /** All non-blank object storage keys currently referenced by room documents. */
    public Set<String> allDocumentStorageKeys() {
        List<String> keys = jdbc.sql("SELECT DISTINCT STORAGE_KEY FROM DS_PUR_ROOM_DOC WHERE STORAGE_KEY IS NOT NULL")
                .query(String.class).list();
        Set<String> result = new LinkedHashSet<>();
        for (String key : keys) {
            if (key != null && !key.isBlank()) {
                result.add(key);
            }
        }
        return result;
    }

    /**
     * A guest opened the room: moves lastVisitAt on every guest of that pursuit room with this email (any case).
     * Takes the room's row lock first, so it never interleaves with a seller saving the same room.
     */
    public int touchGuest(String roomId, String email, Instant at) {
        boolean exists = jdbc.sql("SELECT ROOM_ID FROM DS_PUR_ROOM WHERE ROOM_ID = :id FOR UPDATE")
                .param("id", roomId).query(String.class).optional().isPresent();
        if (!exists) return 0;
        return jdbc.sql("UPDATE DS_PUR_ROOM_GUEST SET LAST_VISIT_AT = :at WHERE ROOM_ID = :id AND LOWER(EMAIL) = LOWER(:email)")
                .param("at", LocalDateTime.ofInstant(at, ZoneOffset.UTC)).param("id", roomId).param("email", email).update();
    }

    /** The account name, product line, brand colours and monogram of one room, for the deal room built from it. */
    public record RoomBrand(String id, String accountName, String productLine, String primaryColor, String accentColor, String monogram) {
    }

    public record RoomNdaPolicy(boolean required, String summary) {
    }

    public Optional<RoomBrand> roomBrand(String id) {
        return jdbc.sql("SELECT ROOM_ID, ACCOUNT_NAME, PRODUCT_LINE, PRIMARY_COLOR, ACCENT_COLOR, MONOGRAM FROM DS_PUR_ROOM WHERE ROOM_ID = :id")
                .param("id", id).query((rs, n) -> new RoomBrand(rs.getString(1), rs.getString(2), rs.getString(3),
                        rs.getString(4), rs.getString(5), rs.getString(6))).optional();
    }

    public Optional<RoomNdaPolicy> roomNdaPolicy(String id) {
        return jdbc.sql("SELECT NDA_REQUIRED, NDA_SUMMARY FROM DS_PUR_ROOM WHERE ROOM_ID = :id")
                .param("id", id).query((rs, n) -> new RoomNdaPolicy(!"N".equalsIgnoreCase(rs.getString(1)), rs.getString(2))).optional();
    }

    // ------------------------------------------------------------------ opportunities

    private static Map<String, Object> oppRow(ResultSet rs) throws SQLException {
        Set<String> blanks = new LinkedHashSet<>();
        String rawBlanks = rs.getString("BLANK_FIELDS");
        if (rawBlanks != null) blanks.addAll(Arrays.asList(rawBlanks.split(",")));
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("ref", rs.getString("OPP_REF"));
        m.put("version", rs.getInt("VERSION_NO"));
        put(m, "accountName", rs.getString("ACCOUNT_NAME"));
        put(m, "contactName", rs.getString("CONTACT_NAME"));
        put(m, "topic", rs.getString("TOPIC"));
        put(m, "leadSource", rs.getString("LEAD_SOURCE"));
        put(m, "businessUnit", rs.getString("BUSINESS_UNIT"));
        put(m, "leadCategory", rs.getString("LEAD_CATEGORY"));
        put(m, "lob", rs.getString("LINE_OF_BUSINESS"));
        put(m, "stage", rs.getString("STAGE"));
        put(m, "outcome", rs.getString("OUTCOME"));
        put(m, "ownerName", rs.getString("OWNER_NAME"));
        put(m, "updatedAt", iso(rs, "UPDATED_AT"));
        blankable(m, blanks, "productPillar", rs.getString("PRODUCT_PILLAR"));
        blankable(m, blanks, "demoType", rs.getString("DEMO_TYPE"));
        blankable(m, blanks, "demoDate", rs.getString("DEMO_DATE"));
        blankable(m, blanks, "painPoints", rs.getString("PAIN_POINTS"));
        String ddr = rs.getString("DDR_SUBMITTED");
        if (ddr != null) m.put("ddrSubmitted", "Y".equals(ddr));
        blankable(m, blanks, "dealType", rs.getString("DEAL_TYPE"));
        blankable(m, blanks, "estCloseDate", rs.getString("EST_CLOSE_DATE"));
        put(m, "estRevenue", number(rs, "EST_REVENUE"));
        put(m, "currency", rs.getString("CURRENCY_CODE"));
        blankable(m, blanks, "competitor", rs.getString("COMPETITOR"));
        put(m, "fitmentPct", number(rs, "FITMENT_PCT"));
        Number sponsor = number(rs, "DWP_SPONSOR_ACCESS");
        if (sponsor != null) {
            Map<String, Object> f = new LinkedHashMap<>();
            f.put("sponsorAccess", sponsor);
            put(f, "solutionFit", number(rs, "DWP_SOLUTION_FIT"));
            put(f, "commercialAlignment", number(rs, "DWP_COMMERCIAL_ALIGNMENT"));
            put(f, "competitiveEdge", number(rs, "DWP_COMPETITIVE_EDGE"));
            m.put("dwpFactors", f);
        }
        put(m, "dwpScore", number(rs, "DWP_SCORE"));
        blankable(m, blanks, "sowStatus", rs.getString("SOW_STATUS"));
        blankable(m, blanks, "legalStatus", rs.getString("LEGAL_STATUS"));
        Map<String, Object> bid = new LinkedHashMap<>();
        put(bid, "verdict", rs.getString("BID_VERDICT"));
        put(bid, "callDate", rs.getString("BID_CALL_DATE"));
        blankable(bid, blanks, "rfpDueDate", rs.getString("BID_RFP_DUE_DATE"));
        bid.put("winThemes", always(rs, "BID_WIN_THEMES"));
        bid.put("competitiveEdge", always(rs, "BID_COMPETITIVE_EDGE"));
        bid.put("commercialNotes", always(rs, "BID_COMMERCIAL_NOTES"));
        put(bid, "recommendedBy", rs.getString("BID_RECOMMENDED_BY"));
        put(bid, "recommendedAt", iso(rs, "BID_RECOMMENDED_AT"));
        put(bid, "agreedBy", rs.getString("BID_AGREED_BY"));
        put(bid, "agreedAt", iso(rs, "BID_AGREED_AT"));
        bid.put("agreed", "Y".equals(rs.getString("BID_AGREED")));
        m.put("bidDecision", bid);
        String closeOutcome = rs.getString("CLOSE_OUTCOME");
        if (closeOutcome != null) {
            Map<String, Object> c = new LinkedHashMap<>();
            c.put("outcome", closeOutcome);
            put(c, "actualCloseDate", rs.getString("CLOSE_DATE"));
            put(c, "actualRevenue", number(rs, "CLOSE_REVENUE"));
            put(c, "lostReason", rs.getString("CLOSE_LOST_REASON"));
            c.put("competitor", always(rs, "CLOSE_COMPETITOR"));
            put(c, "summary", rs.getString("CLOSE_SUMMARY"));
            put(c, "closedBy", rs.getString("CLOSED_BY"));
            put(c, "closedAt", iso(rs, "CLOSED_AT"));
            m.put("closure", c);
        }
        put(m, "roomId", rs.getString("ROOM_ID"));
        return m;
    }

    private static void blankable(Map<String, Object> m, Set<String> blanks, String key, String value) {
        if (value != null) m.put(key, value);
        else if (blanks.contains(key)) m.put(key, "");
    }

    /** Every opportunity, newest first. */
    public List<Map<String, Object>> opportunities() {
        return jdbc.sql("SELECT * FROM DS_PUR_OPPORTUNITY ORDER BY OPP_NO DESC").query((rs, n) -> oppRow(rs)).list();
    }

    /** One opportunity, or empty. With {@code lock} its row stays locked until the transaction ends. */
    public Optional<Map<String, Object>> opportunity(String ref, boolean lock) {
        return jdbc.sql("SELECT * FROM DS_PUR_OPPORTUNITY WHERE OPP_REF = :ref" + (lock ? " FOR UPDATE" : ""))
                .param("ref", ref).query((rs, n) -> oppRow(rs)).optional();
    }

    public void insertOpportunity(Map<String, Object> o, String by) {
        jdbc.sql("INSERT INTO DS_PUR_OPPORTUNITY (OPP_REF, " + OPP_COLUMNS + ", VERSION_NO, CREATED_BY, UPDATED_BY, UPDATED_AT) "
                        + "VALUES (:ref, " + OPP_VALUES + ", :version, :by, :by, :updatedAt)")
                .params(oppParams(o, by)).update();
    }

    /** Saves a changed opportunity. Refuses (returns false) when the row no longer carries {@code expectedVersion}. */
    public boolean updateOpportunity(Map<String, Object> o, long expectedVersion, String by) {
        StringBuilder set = new StringBuilder();
        String[] cols = OPP_COLUMNS.split(",\\s*");
        String[] vals = OPP_VALUES.split(",\\s*");
        for (int i = 0; i < cols.length; i++) set.append(cols[i]).append(" = ").append(vals[i]).append(", ");
        Map<String, Object> p = oppParams(o, by);
        p.put("expected", expectedVersion);
        return jdbc.sql("UPDATE DS_PUR_OPPORTUNITY SET " + set + "VERSION_NO = :version, UPDATED_BY = :by, UPDATED_AT = :updatedAt "
                        + "WHERE OPP_REF = :ref AND VERSION_NO = :expected")
                .params(p).update() == 1;
    }

    private static final String OPP_COLUMNS = "ACCOUNT_NAME, CONTACT_NAME, TOPIC, LEAD_SOURCE, BUSINESS_UNIT, LEAD_CATEGORY, LINE_OF_BUSINESS, "
            + "STAGE, OUTCOME, OWNER_NAME, PRODUCT_PILLAR, DEMO_TYPE, DEMO_DATE, PAIN_POINTS, DDR_SUBMITTED, DEAL_TYPE, "
            + "EST_CLOSE_DATE, EST_REVENUE, CURRENCY_CODE, COMPETITOR, FITMENT_PCT, DWP_SPONSOR_ACCESS, DWP_SOLUTION_FIT, "
            + "DWP_COMMERCIAL_ALIGNMENT, DWP_COMPETITIVE_EDGE, DWP_SCORE, SOW_STATUS, LEGAL_STATUS, ROOM_ID, BID_VERDICT, "
            + "BID_CALL_DATE, BID_RFP_DUE_DATE, BID_WIN_THEMES, BID_COMPETITIVE_EDGE, BID_COMMERCIAL_NOTES, BID_RECOMMENDED_BY, "
            + "BID_RECOMMENDED_AT, BID_AGREED, BID_AGREED_BY, BID_AGREED_AT, CLOSE_OUTCOME, CLOSE_DATE, CLOSE_REVENUE, "
            + "CLOSE_LOST_REASON, CLOSE_COMPETITOR, CLOSE_SUMMARY, CLOSED_BY, CLOSED_AT, BLANK_FIELDS";
    private static final String OPP_VALUES = ":account, :contact, :topic, :leadSource, :businessUnit, :leadCategory, :lob, "
            + ":stage, :outcome, :owner, :productPillar, :demoType, :demoDate, :painPoints, :ddr, :dealType, "
            + ":estCloseDate, :estRevenue, :currency, :competitor, :fitment, :dwpSponsor, :dwpFit, "
            + ":dwpCommercial, :dwpEdge, :dwpScore, :sowStatus, :legalStatus, :roomId, :verdict, "
            + ":callDate, :rfpDueDate, :winThemes, :bidEdge, :commercialNotes, :recommendedBy, "
            + ":recommendedAt, :agreed, :agreedBy, :agreedAt, :closeOutcome, :closeDate, :closeRevenue, "
            + ":lostReason, :closeCompetitor, :closeSummary, :closedBy, :closedAt, :blanks";

    private static Map<String, Object> oppParams(Map<String, Object> o, String by) {
        List<String> blanks = new ArrayList<>();
        Map<String, Object> bid = object(o.get("bidDecision"));
        Map<String, Object> close = object(o.get("closure"));
        Map<String, Object> dwp = object(o.get("dwpFactors"));
        Map<String, Object> p = new LinkedHashMap<>();
        p.put("ref", o.get("ref"));
        p.put("account", text(o.get("accountName")));
        p.put("contact", text(o.get("contactName")));
        p.put("topic", text(o.get("topic")));
        p.put("leadSource", text(o.get("leadSource")));
        p.put("businessUnit", text(o.get("businessUnit")));
        p.put("leadCategory", text(o.get("leadCategory")));
        p.put("lob", text(o.get("lob")));
        p.put("stage", text(o.get("stage")));
        p.put("outcome", text(o.get("outcome")));
        p.put("owner", text(o.get("ownerName")));
        p.put("productPillar", blankable(o, "productPillar", blanks));
        p.put("demoType", blankable(o, "demoType", blanks));
        p.put("demoDate", blankable(o, "demoDate", blanks));
        p.put("painPoints", blankable(o, "painPoints", blanks));
        p.put("ddr", flag(o.get("ddrSubmitted")));
        p.put("dealType", blankable(o, "dealType", blanks));
        p.put("estCloseDate", blankable(o, "estCloseDate", blanks));
        p.put("estRevenue", toNumber(o.get("estRevenue")));
        p.put("currency", text(o.get("currency")));
        p.put("competitor", blankable(o, "competitor", blanks));
        p.put("fitment", toNumber(o.get("fitmentPct")));
        p.put("dwpSponsor", toNumber(dwp.get("sponsorAccess")));
        p.put("dwpFit", toNumber(dwp.get("solutionFit")));
        p.put("dwpCommercial", toNumber(dwp.get("commercialAlignment")));
        p.put("dwpEdge", toNumber(dwp.get("competitiveEdge")));
        p.put("dwpScore", toNumber(o.get("dwpScore")));
        p.put("sowStatus", blankable(o, "sowStatus", blanks));
        p.put("legalStatus", blankable(o, "legalStatus", blanks));
        p.put("roomId", text(o.get("roomId")));
        p.put("verdict", Objects.toString(bid.get("verdict"), "pending"));
        p.put("callDate", text(bid.get("callDate")));
        p.put("rfpDueDate", blankable(bid, "rfpDueDate", blanks));
        p.put("winThemes", text(bid.get("winThemes")));
        p.put("bidEdge", text(bid.get("competitiveEdge")));
        p.put("commercialNotes", text(bid.get("commercialNotes")));
        p.put("recommendedBy", text(bid.get("recommendedBy")));
        p.put("recommendedAt", utc(bid.get("recommendedAt")));
        p.put("agreed", Boolean.TRUE.equals(bid.get("agreed")) ? "Y" : "N");
        p.put("agreedBy", text(bid.get("agreedBy")));
        p.put("agreedAt", utc(bid.get("agreedAt")));
        p.put("closeOutcome", text(close.get("outcome")));
        p.put("closeDate", text(close.get("actualCloseDate")));
        p.put("closeRevenue", toNumber(close.get("actualRevenue")));
        p.put("lostReason", text(close.get("lostReason")));
        p.put("closeCompetitor", text(close.get("competitor")));
        p.put("closeSummary", text(close.get("summary")));
        p.put("closedBy", text(close.get("closedBy")));
        p.put("closedAt", utc(close.get("closedAt")));
        p.put("blanks", blanks.isEmpty() ? null : String.join(",", blanks));
        p.put("version", toNumber(o.get("version")));
        p.put("by", actor(by));
        p.put("updatedAt", utc(o.get("updatedAt")));
        return p;
    }

    private static String blankable(Map<String, Object> m, String key, List<String> blanks) {
        Object value = m.get(key);
        if ("".equals(value)) {
            blanks.add(key);
            return null;
        }
        return text(value);
    }

    // ------------------------------------------------------------------ delivery handovers

    private static Map<String, Object> handoverRow(ResultSet rs) throws SQLException {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("opportunityRef", rs.getString("OPP_REF"));
        m.put("version", rs.getInt("VERSION_NO"));
        put(m, "accountName", rs.getString("ACCOUNT_NAME"));
        put(m, "topic", rs.getString("TOPIC"));
        put(m, "stage", rs.getString("STAGE"));
        put(m, "outcome", rs.getString("OUTCOME"));
        put(m, "roomId", rs.getString("ROOM_ID"));
        put(m, "contractValue", number(rs, "CONTRACT_VALUE"));
        put(m, "currency", rs.getString("CURRENCY_CODE"));
        put(m, "status", rs.getString("STATUS"));
        m.put("deliveryLead", always(rs, "DELIVERY_LEAD"));
        m.put("kickoffDate", always(rs, "KICKOFF_DATE"));
        m.put("notes", always(rs, "NOTES"));
        put(m, "updatedAt", iso(rs, "UPDATED_AT"));
        m.put("checklist", new ArrayList<Map<String, Object>>());
        put(m, "baselinedBy", rs.getString("BASELINED_BY"));
        put(m, "baselinedAt", iso(rs, "BASELINED_AT"));
        return m;
    }

    /** Every saved handover, by opportunity reference. Opportunities without a saved handover are not in the map. */
    @SuppressWarnings("unchecked")
    public Map<String, Map<String, Object>> handovers() {
        Map<String, Map<String, Object>> byRef = new LinkedHashMap<>();
        jdbc.sql("SELECT * FROM DS_PUR_HANDOVER ORDER BY OPP_REF").query((rs, n) -> handoverRow(rs)).list()
                .forEach(h -> byRef.put((String) h.get("opportunityRef"), h));
        jdbc.sql("SELECT * FROM DS_PUR_HANDOVER_CHECK ORDER BY OPP_REF, LIST_POS").query((ResultSet rs) -> {
            Map<String, Object> h = byRef.get(rs.getString("OPP_REF"));
            if (h != null) ((List<Map<String, Object>>) h.get("checklist")).add(checkRow(rs));
        });
        return byRef;
    }

    @SuppressWarnings("unchecked")
    public Optional<Map<String, Object>> handover(String ref) {
        Optional<Map<String, Object>> found = jdbc.sql("SELECT * FROM DS_PUR_HANDOVER WHERE OPP_REF = :ref")
                .param("ref", ref).query((rs, n) -> handoverRow(rs)).optional();
        found.ifPresent(h -> jdbc.sql("SELECT * FROM DS_PUR_HANDOVER_CHECK WHERE OPP_REF = :ref ORDER BY LIST_POS")
                .param("ref", ref).query((ResultSet rs) -> {
                    ((List<Map<String, Object>>) h.get("checklist")).add(checkRow(rs));
                }));
        return found;
    }

    private static Map<String, Object> checkRow(ResultSet rs) throws SQLException {
        Map<String, Object> c = new LinkedHashMap<>();
        c.put("id", always(rs, "ITEM_ID"));
        c.put("label", always(rs, "LABEL"));
        c.put("done", "Y".equals(rs.getString("DONE")));
        return c;
    }

    /**
     * Saves a handover: the first save inserts it, later saves need the row to still carry {@code expectedVersion}.
     * Returns false when another save got there first. The caller holds the opportunity's row lock.
     */
    public boolean saveHandover(Map<String, Object> h, long expectedVersion, String by) {
        String ref = (String) h.get("opportunityRef");
        Map<String, Object> p = new LinkedHashMap<>();
        p.put("ref", ref);
        p.put("account", text(h.get("accountName")));
        p.put("topic", text(h.get("topic")));
        p.put("stage", text(h.get("stage")));
        p.put("outcome", text(h.get("outcome")));
        p.put("roomId", text(h.get("roomId")));
        p.put("contract", toNumber(h.get("contractValue")));
        p.put("currency", text(h.get("currency")));
        p.put("status", text(h.get("status")));
        p.put("lead", text(h.get("deliveryLead")));
        p.put("kickoff", text(h.get("kickoffDate")));
        p.put("notes", text(h.get("notes")));
        p.put("baselinedBy", text(h.get("baselinedBy")));
        p.put("baselinedAt", utc(h.get("baselinedAt")));
        p.put("version", toNumber(h.get("version")));
        p.put("by", actor(by));
        p.put("updatedAt", utc(h.get("updatedAt")));
        p.put("expected", expectedVersion);
        boolean exists = jdbc.sql("SELECT COUNT(*) FROM DS_PUR_HANDOVER WHERE OPP_REF = :ref").param("ref", ref)
                .query(Long.class).single() > 0;
        if (exists) {
            int n = jdbc.sql("""
                    UPDATE DS_PUR_HANDOVER SET ACCOUNT_NAME = :account, TOPIC = :topic, STAGE = :stage, OUTCOME = :outcome,
                        ROOM_ID = :roomId, CONTRACT_VALUE = :contract, CURRENCY_CODE = :currency, STATUS = :status,
                        DELIVERY_LEAD = :lead, KICKOFF_DATE = :kickoff, NOTES = :notes, BASELINED_BY = :baselinedBy,
                        BASELINED_AT = :baselinedAt, VERSION_NO = :version, UPDATED_BY = :by, UPDATED_AT = :updatedAt
                     WHERE OPP_REF = :ref AND VERSION_NO = :expected""").params(p).update();
            if (n != 1) return false;
            jdbc.sql("DELETE FROM DS_PUR_HANDOVER_CHECK WHERE OPP_REF = :ref").param("ref", ref).update();
        } else {
            jdbc.sql("""
                    INSERT INTO DS_PUR_HANDOVER (OPP_REF, ACCOUNT_NAME, TOPIC, STAGE, OUTCOME, ROOM_ID, CONTRACT_VALUE,
                        CURRENCY_CODE, STATUS, DELIVERY_LEAD, KICKOFF_DATE, NOTES, BASELINED_BY, BASELINED_AT, VERSION_NO,
                        CREATED_BY, UPDATED_BY, UPDATED_AT)
                    VALUES (:ref, :account, :topic, :stage, :outcome, :roomId, :contract, :currency, :status, :lead,
                        :kickoff, :notes, :baselinedBy, :baselinedAt, :version, :by, :by, :updatedAt)""").params(p).update();
        }
        int pos = 0;
        for (Map<String, Object> item : records(h.get("checklist"))) {
            jdbc.sql("""
                    INSERT INTO DS_PUR_HANDOVER_CHECK (OPP_REF, LIST_POS, ITEM_ID, LABEL, DONE, CREATED_BY)
                    VALUES (:ref, :pos, :id, :label, :done, :by)""")
                    .param("ref", ref).param("pos", ++pos).param("id", text(item.get("id"))).param("label", text(item.get("label")))
                    .param("done", Boolean.TRUE.equals(item.get("done")) ? "Y" : "N").param("by", actor(by)).update();
        }
        return true;
    }

    // ------------------------------------------------------------------ campaign rooms

    private static Map<String, Object> campaignRow(ResultSet rs) throws SQLException {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", rs.getString("CAMPAIGN_ID"));
        m.put("version", rs.getInt("VERSION_NO"));
        put(m, "title", rs.getString("TITLE"));
        put(m, "eventName", rs.getString("EVENT_NAME"));
        put(m, "productLine", rs.getString("PRODUCT_LINE"));
        put(m, "status", rs.getString("STATUS"));
        put(m, "shareUrl", rs.getString("SHARE_URL"));
        put(m, "expiresAt", iso(rs, "EXPIRES_AT"));
        put(m, "createdBy", rs.getString("CREATED_BY_NAME"));
        put(m, "updatedAt", iso(rs, "UPDATED_AT"));
        m.put("invites", new ArrayList<Map<String, Object>>());
        m.put("leads", new ArrayList<Map<String, Object>>());
        return m;
    }

    /** Every campaign room, newest first, with its invites and leads. */
    public List<Map<String, Object>> campaigns() {
        List<Map<String, Object>> list = jdbc.sql("SELECT * FROM DS_PUR_CAMPAIGN ORDER BY CAMPAIGN_NO DESC")
                .query((rs, n) -> campaignRow(rs)).list();
        Map<String, Map<String, Object>> byId = new LinkedHashMap<>();
        list.forEach(c -> byId.put((String) c.get("id"), c));
        campaignChildren(byId, null);
        return list;
    }

    public Optional<Map<String, Object>> campaign(String id, boolean lock) {
        Optional<Map<String, Object>> found = jdbc.sql("SELECT * FROM DS_PUR_CAMPAIGN WHERE CAMPAIGN_ID = :id" + (lock ? " FOR UPDATE" : ""))
                .param("id", id).query((rs, n) -> campaignRow(rs)).optional();
        found.ifPresent(c -> {
            Map<String, Map<String, Object>> byId = new LinkedHashMap<>();
            byId.put(id, c);
            campaignChildren(byId, id);
        });
        return found;
    }

    @SuppressWarnings("unchecked")
    private void campaignChildren(Map<String, Map<String, Object>> byId, String only) {
        String where = only == null ? "" : " WHERE CAMPAIGN_ID = :id";
        var invites = jdbc.sql("SELECT * FROM DS_PUR_CAMPAIGN_INVITE" + where + " ORDER BY CAMPAIGN_ID, LIST_POS");
        var leads = jdbc.sql("SELECT * FROM DS_PUR_CAMPAIGN_LEAD" + where + " ORDER BY CAMPAIGN_ID, LIST_POS");
        if (only != null) {
            invites = invites.param("id", only);
            leads = leads.param("id", only);
        }
        invites.query((ResultSet rs) -> {
            Map<String, Object> c = byId.get(rs.getString("CAMPAIGN_ID"));
            if (c == null) return;
            Map<String, Object> i = new LinkedHashMap<>();
            put(i, "email", rs.getString("EMAIL"));
            put(i, "status", rs.getString("STATUS"));
            put(i, "invitedAt", iso(rs, "INVITED_AT"));
            ((List<Map<String, Object>>) c.get("invites")).add(i);
        });
        leads.query((ResultSet rs) -> {
            Map<String, Object> c = byId.get(rs.getString("CAMPAIGN_ID"));
            if (c == null) return;
            Map<String, Object> l = new LinkedHashMap<>();
            put(l, "id", rs.getString("LEAD_ID"));
            put(l, "accountName", rs.getString("ACCOUNT_NAME"));
            put(l, "email", rs.getString("EMAIL"));
            put(l, "campaignTitle", rs.getString("CAMPAIGN_TITLE"));
            put(l, "status", rs.getString("STATUS"));
            put(l, "capturedAt", iso(rs, "CAPTURED_AT"));
            ((List<Map<String, Object>>) c.get("leads")).add(l);
        });
    }

    public void insertCampaign(Map<String, Object> c, String by) {
        jdbc.sql("""
                INSERT INTO DS_PUR_CAMPAIGN (CAMPAIGN_ID, TITLE, EVENT_NAME, PRODUCT_LINE, STATUS, SHARE_URL, EXPIRES_AT,
                    CREATED_BY_NAME, VERSION_NO, CREATED_BY, UPDATED_BY, UPDATED_AT)
                VALUES (:id, :title, :event, :line, :status, :url, :expiresAt, :creator, :version, :by, :by, :updatedAt)""")
                .param("id", c.get("id")).param("title", text(c.get("title"))).param("event", text(c.get("eventName")))
                .param("line", text(c.get("productLine"))).param("status", text(c.get("status")))
                .param("url", text(c.get("shareUrl"))).param("expiresAt", utc(c.get("expiresAt")))
                .param("creator", text(c.get("createdBy"))).param("version", toNumber(c.get("version")))
                .param("by", actor(by)).param("updatedAt", utc(c.get("updatedAt"))).update();
        replaceCampaignChildren(c, by);
    }

    /** Saves a campaign's new invites and leads. Refuses (returns false) when the version moved on. */
    public boolean updateCampaign(Map<String, Object> c, long expectedVersion, String by) {
        int n = jdbc.sql("""
                UPDATE DS_PUR_CAMPAIGN SET VERSION_NO = :version, UPDATED_BY = :by, UPDATED_AT = :updatedAt
                 WHERE CAMPAIGN_ID = :id AND VERSION_NO = :expected""")
                .param("version", toNumber(c.get("version"))).param("by", actor(by)).param("updatedAt", utc(c.get("updatedAt")))
                .param("id", c.get("id")).param("expected", expectedVersion).update();
        if (n != 1) return false;
        replaceCampaignChildren(c, by);
        return true;
    }

    private void replaceCampaignChildren(Map<String, Object> c, String by) {
        String id = (String) c.get("id");
        jdbc.sql("DELETE FROM DS_PUR_CAMPAIGN_INVITE WHERE CAMPAIGN_ID = :id").param("id", id).update();
        jdbc.sql("DELETE FROM DS_PUR_CAMPAIGN_LEAD WHERE CAMPAIGN_ID = :id").param("id", id).update();
        int pos = 0;
        for (Map<String, Object> i : records(c.get("invites"))) {
            jdbc.sql("""
                    INSERT INTO DS_PUR_CAMPAIGN_INVITE (CAMPAIGN_ID, LIST_POS, EMAIL, STATUS, INVITED_AT, CREATED_BY)
                    VALUES (:id, :pos, :email, :status, :at, :by)""")
                    .param("id", id).param("pos", ++pos).param("email", text(i.get("email"))).param("status", text(i.get("status")))
                    .param("at", utc(i.get("invitedAt"))).param("by", actor(by)).update();
        }
        pos = 0;
        for (Map<String, Object> l : records(c.get("leads"))) {
            jdbc.sql("""
                    INSERT INTO DS_PUR_CAMPAIGN_LEAD (CAMPAIGN_ID, LIST_POS, LEAD_ID, ACCOUNT_NAME, EMAIL, CAMPAIGN_TITLE,
                        STATUS, CAPTURED_AT, CREATED_BY)
                    VALUES (:id, :pos, :lead, :account, :email, :title, :status, :at, :by)""")
                    .param("id", id).param("pos", ++pos).param("lead", text(l.get("id"))).param("account", text(l.get("accountName")))
                    .param("email", text(l.get("email"))).param("title", text(l.get("campaignTitle")))
                    .param("status", text(l.get("status"))).param("at", utc(l.get("capturedAt"))).param("by", actor(by)).update();
        }
    }

    // ------------------------------------------------------------------ the room visit log

    /** How many visits we keep per room; older ones are dropped. */
    public static final int KEEP_EVENTS = 50;

    /** The visits filed under one pursuit room, newest first. */
    public List<Map<String, Object>> roomEvents(String pursuitRoomId) {
        return jdbc.sql("SELECT * FROM DS_PUR_ROOM_EVENT WHERE PURSUIT_ROOM_ID = :id ORDER BY EVENT_NO DESC")
                .param("id", pursuitRoomId).query((rs, n) -> {
                    Map<String, Object> e = new LinkedHashMap<>();
                    e.put("id", rs.getString("EVENT_ID"));
                    put(e, "kind", rs.getString("EVENT_KIND"));
                    put(e, "label", rs.getString("LABEL"));
                    put(e, "occurredAt", iso(rs, "OCCURRED_AT"));
                    e.put("person", always(rs, "PERSON_NAME"));
                    return e;
                }).list();
    }

    /**
     * Files one visit under a pursuit room and keeps only the newest {@link #KEEP_EVENTS}. The event id counts the
     * visits already kept (EV-LIVE-n-millis), as the log always has.
     */
    public void recordEvent(String pursuitRoomId, String kind, String label, String person, Instant at, long millis) {
        long kept = jdbc.sql("SELECT COUNT(*) FROM DS_PUR_ROOM_EVENT WHERE PURSUIT_ROOM_ID = :id")
                .param("id", pursuitRoomId).query(Long.class).single();
        String eventId = "EV-LIVE-" + (Math.min(kept, KEEP_EVENTS) + 1) + "-" + millis;
        jdbc.sql("""
                INSERT INTO DS_PUR_ROOM_EVENT (PURSUIT_ROOM_ID, EVENT_ID, EVENT_KIND, LABEL, OCCURRED_AT, PERSON_NAME, CREATED_BY)
                VALUES (:room, :event, :kind, :label, :at, :person, 'ROOM')""")
                .param("room", pursuitRoomId).param("event", eventId).param("kind", kind).param("label", label)
                .param("at", LocalDateTime.ofInstant(at, ZoneOffset.UTC)).param("person", person).update();
        List<Long> numbers = jdbc.sql("SELECT EVENT_NO FROM DS_PUR_ROOM_EVENT WHERE PURSUIT_ROOM_ID = :id ORDER BY EVENT_NO DESC")
                .param("id", pursuitRoomId).query(Long.class).list();
        for (Long old : numbers.subList(Math.min(KEEP_EVENTS, numbers.size()), numbers.size())) {
            jdbc.sql("DELETE FROM DS_PUR_ROOM_EVENT WHERE EVENT_NO = :no").param("no", old).update();
        }
    }
}
