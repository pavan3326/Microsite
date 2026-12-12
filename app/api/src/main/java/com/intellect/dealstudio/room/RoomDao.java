package com.intellect.dealstudio.room;

import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.jdbc.support.KeyHolder;
import org.springframework.stereotype.Repository;

/**
 * Every read and write of the deal room (V150). Times are stored as UTC without a zone and read back as UTC, whatever
 * the server's own zone. A link "expires on" a day: the seat's LINK_EXPIRES_AT is that day at 23:59:59 UTC.
 */
@Repository
public class RoomDao {

    /** The buying-team role codes and the seat's BUYING_ROLE, both ways. */
    static final Map<String, String> ROLE_OF_SEAT = Map.of("BUSINESS_EVALUATOR", "PBE", "SPONSOR", "PSP",
            "IT_SECURITY", "PIT", "PROCUREMENT", "PPR");
    static final Map<String, String> SEAT_OF_ROLE = Map.of("PBE", "BUSINESS_EVALUATOR", "PSP", "SPONSOR",
            "PIT", "IT_SECURITY", "PPR", "PROCUREMENT");

    private final JdbcClient jdbc;

    public RoomDao(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    // ------------------------------------------------------------------ time helpers

    static Instant instant(ResultSet rs, String col) throws SQLException {
        LocalDateTime t = rs.getObject(col, LocalDateTime.class);
        return t == null ? null : t.toInstant(ZoneOffset.UTC);
    }

    static LocalDateTime utc(Instant i) {
        return i == null ? null : LocalDateTime.ofInstant(i, ZoneOffset.UTC);
    }

    static LocalDateTime endOf(LocalDate day) {
        return LocalDateTime.of(day, LocalTime.of(23, 59, 59));
    }

    // ------------------------------------------------------------------ rooms

    public record RoomRow(long roomId, String ref, Long bidId, String title, String bank, long ownerId, String status,
                          Long liveVersion, String selectionIds, long selectionVersion, String selectionBy,
                          Instant selectionAt, long planVersion, String buCode, String productLine, String regionCode,
                          String oppType) {
    }

    private static final String ROOM_SQL = """
            SELECT r.ROOM_ID, r.ROOM_REF, r.BID_ID, r.TITLE, r.BANK_NAME, r.OWNER_ID, r.STATUS, r.LIVE_VERSION,
                   r.SELECTION_IDS, r.SELECTION_VERSION, r.SELECTION_BY, r.SELECTION_AT, r.PLAN_VERSION, r.BU_CODE,
                   r.PRODUCT_LINE, r.REGION_CODE, COALESCE(b.OPP_TYPE, 'NEW_LOGO') AS OPP_TYPE
              FROM DS_ROOM_ROOM r LEFT JOIN DS_BID_BID b ON b.BID_ID = r.BID_ID""";

    private static RoomRow room(ResultSet rs) throws SQLException {
        Long live = rs.getObject("LIVE_VERSION") == null ? null : rs.getLong("LIVE_VERSION");
        Long bidId = rs.getObject("BID_ID") == null ? null : rs.getLong("BID_ID");
        return new RoomRow(rs.getLong("ROOM_ID"), rs.getString("ROOM_REF"), bidId, rs.getString("TITLE"),
                rs.getString("BANK_NAME"), rs.getLong("OWNER_ID"), rs.getString("STATUS"), live,
                rs.getString("SELECTION_IDS"), rs.getLong("SELECTION_VERSION"), rs.getString("SELECTION_BY"),
                instant(rs, "SELECTION_AT"), rs.getLong("PLAN_VERSION"), rs.getString("BU_CODE"),
                rs.getString("PRODUCT_LINE"), rs.getString("REGION_CODE"), rs.getString("OPP_TYPE"));
    }

    public Optional<RoomRow> room(String ref) {
        return jdbc.sql(ROOM_SQL + " WHERE r.ROOM_REF = :ref").param("ref", ref).query((rs, n) -> room(rs)).optional();
    }

    /**
     * Concierge isolation fix (11-Dec-2026): the opportunity this deal room is linked to (DS_ROOM_ROOM.OPP_REF, V220),
     * or empty when it has none. The concierge used to assume OPP-2027-014 for every room, so ROOM-1001's milestones
     * could appear in another room; it now reads the room's own link from here.
     */
    public Optional<String> opportunityRef(long roomId) {
        return jdbc.sql("SELECT OPP_REF FROM DS_ROOM_ROOM WHERE ROOM_ID = :id").param("id", roomId)
                .query((rs, n) -> Optional.ofNullable(rs.getString("OPP_REF"))).optional().flatMap(o -> o)
                .filter(s -> !s.isBlank());
    }

    public Optional<RoomRow> room(long roomId) {
        return jdbc.sql(ROOM_SQL + " WHERE r.ROOM_ID = :id").param("id", roomId).query((rs, n) -> room(rs)).optional();
    }

    public List<RoomRow> rooms() {
        return jdbc.sql(ROOM_SQL + " ORDER BY r.ROOM_ID").query((rs, n) -> room(rs)).list();
    }

    /** Locks the room row for a change to the live selection or plan, so two writers cannot both pass the version check. */
    public void lock(long roomId) {
        jdbc.sql("SELECT ROOM_ID FROM DS_ROOM_ROOM WHERE ROOM_ID = :id FOR UPDATE").param("id", roomId).query(Long.class).single();
    }

    public boolean onBidTeam(Long bidId, long userId) {
        if (bidId == null) {
            return false;
        }
        return jdbc.sql("SELECT COUNT(*) FROM DS_BID_TEAM WHERE BID_ID = :b AND USER_ID = :u")
                .param("b", bidId).param("u", userId).query(Long.class).single() > 0;
    }

    /** Creates a standalone quick room (no formal bid required) so approved pursuit rooms become real guest rooms. */
    public RoomRow createQuickRoom(String ref, String title, String bank, long ownerId, String buCode,
                                   String productLine, String regionCode, String createdBy) {
        KeyHolder key = new GeneratedKeyHolder();
        jdbc.sql("""
                INSERT INTO DS_ROOM_ROOM (ROOM_REF, BID_ID, TITLE, BANK_NAME, OWNER_ID, STATUS, SELECTION_IDS,
                                          SELECTION_VERSION, PLAN_VERSION, BU_CODE, PRODUCT_LINE, REGION_CODE,
                                          SCOPE_TYPE, SCOPE_VALUE, CREATED_BY)
                VALUES (:ref, NULL, :title, :bank, :owner, 'DRAFT', '[]', 1, 1, :bu, :pl, :reg, 'ROOM', :ref, :by)""")
                .param("ref", ref).param("title", title).param("bank", bank).param("owner", ownerId)
                .param("bu", buCode).param("pl", productLine).param("reg", regionCode).param("by", actor(createdBy))
                .update(key, new String[] { "ROOM_ID" });
        return room(ref).orElseThrow();
    }

    /** Inserts or replaces a composed room part (HOME, SETTINGS, GROUPS, JOURNEY, FEATURE). */
    public void upsertPart(long roomId, String kind, int no, String contentJson, String by) {
        int updated = jdbc.sql("""
                UPDATE DS_ROOM_PART SET CONTENT_JSON = :json, VERSION_NO = VERSION_NO + 1,
                       UPDATED_BY = :by, UPDATED_AT = SYSTIMESTAMP
                 WHERE ROOM_ID = :id AND PART_KIND = :kind AND PART_NO = :no""")
                .param("json", contentJson).param("by", actor(by)).param("id", roomId).param("kind", kind).param("no", no)
                .update();
        if (updated == 0) {
            jdbc.sql("""
                    INSERT INTO DS_ROOM_PART (ROOM_ID, PART_KIND, PART_NO, CONTENT_JSON, CREATED_BY)
                    VALUES (:id, :kind, :no, :json, :by)""")
                    .param("id", roomId).param("kind", kind).param("no", no).param("json", contentJson).param("by", actor(by))
                    .update();
        }
    }

    /** Resolves an internal user ID by display name, falling back to the given default user ID. */
    public long resolveOwnerId(String displayName, long fallbackUserId) {
        if (displayName == null || displayName.isBlank()) {
            return fallbackUserId;
        }
        return jdbc.sql("SELECT USER_ID FROM DS_IAM_USER WHERE LOWER(DISPLAY_NAME) = LOWER(:name) FETCH FIRST 1 ROWS ONLY")
                .param("name", displayName.trim()).query(Long.class).optional().orElse(fallbackUserId);
    }

    public int updateSelection(long roomId, long expectedVersion, String idsJson, String by, Instant at) {
        return jdbc.sql("""
                UPDATE DS_ROOM_ROOM SET SELECTION_IDS = :ids, SELECTION_VERSION = SELECTION_VERSION + 1, SELECTION_BY = :by,
                       SELECTION_AT = :at, UPDATED_BY = :by, UPDATED_AT = :at
                 WHERE ROOM_ID = :id AND SELECTION_VERSION = :v""")
                .param("ids", idsJson).param("by", actor(by)).param("at", utc(at)).param("id", roomId).param("v", expectedVersion)
                .update();
    }

    public int bumpPlan(long roomId, long expectedVersion) {
        return jdbc.sql("UPDATE DS_ROOM_ROOM SET PLAN_VERSION = PLAN_VERSION + 1 WHERE ROOM_ID = :id AND PLAN_VERSION = :v")
                .param("id", roomId).param("v", expectedVersion).update();
    }

    // ------------------------------------------------------------------ composition and snapshots

    public record Part(String kind, int no, String json) {
    }

    public List<Part> parts(long roomId) {
        return jdbc.sql("SELECT PART_KIND, PART_NO, CONTENT_JSON FROM DS_ROOM_PART WHERE ROOM_ID = :id ORDER BY PART_KIND, PART_NO")
                .param("id", roomId).query((rs, n) -> new Part(rs.getString(1), rs.getInt(2), rs.getString(3))).list();
    }

    public record Snapshot(long roomId, long version, String status, String requestedBy, Instant publishedAt, String json) {
    }

    private static Snapshot snapshot(ResultSet rs) throws SQLException {
        return new Snapshot(rs.getLong("ROOM_ID"), rs.getLong("VERSION_NO"), rs.getString("STATUS"),
                rs.getString("REQUESTED_BY"), instant(rs, "PUBLISHED_AT"), rs.getString("CONTENT_JSON"));
    }

    public Optional<Snapshot> snapshot(long roomId, long version) {
        return jdbc.sql("SELECT * FROM DS_ROOM_SNAPSHOT WHERE ROOM_ID = :r AND VERSION_NO = :v AND STATUS = 'PUBLISHED'")
                .param("r", roomId).param("v", version).query((rs, n) -> snapshot(rs)).optional();
    }

    public List<Snapshot> queued() {
        return jdbc.sql("SELECT * FROM DS_ROOM_SNAPSHOT WHERE STATUS = 'QUEUED' ORDER BY ROOM_ID, VERSION_NO")
                .query((rs, n) -> snapshot(rs)).list();
    }

    public long nextVersion(long roomId) {
        Long v = jdbc.sql("SELECT MAX(VERSION_NO) FROM DS_ROOM_SNAPSHOT WHERE ROOM_ID = :r").param("r", roomId)
                .query(Long.class).optional().orElse(null);
        return v == null ? 1 : v + 1;
    }

    public void insertPublished(long roomId, long version, String by, Instant at, int shared, String json) {
        jdbc.sql("""
                INSERT INTO DS_ROOM_SNAPSHOT (ROOM_ID, VERSION_NO, STATUS, REQUESTED_BY, REQUESTED_AT, PUBLISHED_AT, BUILT_AT,
                                              SHARED_LINES, CONTENT_JSON)
                VALUES (:r, :v, 'PUBLISHED', :by, :at, :at, :at, :n, :j)""")
                .param("r", roomId).param("v", version).param("by", actor(by)).param("at", utc(at)).param("n", shared)
                .param("j", json).update();
    }

    public int markBuilt(long roomId, long version, Instant builtAt, int shared, String json) {
        return jdbc.sql("""
                UPDATE DS_ROOM_SNAPSHOT SET STATUS = 'PUBLISHED', BUILT_AT = :b, SHARED_LINES = :n, CONTENT_JSON = :j
                 WHERE ROOM_ID = :r AND VERSION_NO = :v AND STATUS = 'QUEUED'""")
                .param("b", utc(builtAt)).param("n", shared).param("j", json).param("r", roomId).param("v", version).update();
    }

    /** Moves the room to a version, never backwards. */
    public void goLive(long roomId, long version, String by, Instant at) {
        jdbc.sql("""
                UPDATE DS_ROOM_ROOM SET LIVE_VERSION = :v, STATUS = 'LIVE', UPDATED_BY = :by, UPDATED_AT = :at
                 WHERE ROOM_ID = :r AND (LIVE_VERSION IS NULL OR LIVE_VERSION < :v)""")
                .param("v", version).param("by", actor(by)).param("at", utc(at)).param("r", roomId).update();
    }

    // ------------------------------------------------------------------ the bid, for publishing

    public record BidLine(String ref, String sectionCode, String sectionName, String priority, String requirement,
                          String answer, String approvedText, String fit, String status, String nameFound,
                          boolean nameFlag, String promiseRelease) {
    }

    public List<BidLine> bidLines(long bidId) {
        return jdbc.sql("""
                SELECT l.LINE_REF, s.SECTION_CODE, s.SECTION_NAME, l.PRIORITY, l.REQUIREMENT_TEXT, l.ANSWER_TEXT, l.APPROVED_TEXT,
                       l.OUR_FIT, l.STATUS, l.NAME_FOUND, l.PROMISE_RELEASE,
                       (SELECT COUNT(*) FROM DS_BID_LINE_FLAG f WHERE f.LINE_ID = l.LINE_ID AND f.FLAG_CODE = 'NAME'
                           AND f.CLEARED_AT IS NULL) AS NAME_FLAGS
                  FROM DS_BID_REQUIREMENT_LINE l JOIN DS_BID_SECTION s ON s.SECTION_ID = l.SECTION_ID
                 WHERE l.BID_ID = :b ORDER BY l.SORT_ORDER, l.LINE_ID""")
                .param("b", bidId)
                .query((rs, n) -> new BidLine(rs.getString("LINE_REF"), rs.getString("SECTION_CODE"), rs.getString("SECTION_NAME"),
                        rs.getString("PRIORITY"), rs.getString("REQUIREMENT_TEXT"), rs.getString("ANSWER_TEXT"),
                        rs.getString("APPROVED_TEXT"), rs.getString("OUR_FIT"), rs.getString("STATUS"),
                        rs.getString("NAME_FOUND"), rs.getLong("NAME_FLAGS") > 0, rs.getString("PROMISE_RELEASE")))
                .list();
    }

    public record ScaleCode(String code, String label, BigDecimal score, String moneyRule) {
    }

    public List<ScaleCode> scaleCodes(long bidId) {
        return jdbc.sql("""
                SELECT c.BANK_CODE, c.LABEL, c.SCORE, c.MONEY_RULE FROM DS_BID_SCALE_CODE c
                  JOIN DS_BID_BID b ON b.SCALE_ID = c.SCALE_ID WHERE b.BID_ID = :b ORDER BY c.SORT_ORDER, c.SCALE_CODE_ID""")
                .param("b", bidId)
                .query((rs, n) -> new ScaleCode(rs.getString(1), rs.getString(2), rs.getBigDecimal(3), rs.getString(4))).list();
    }

    /** Our fit -> the bank's code, on the bid's scale. */
    public Map<String, String> scaleFits(long bidId) {
        return jdbc.sql("SELECT f.OUR_FIT, f.BANK_CODE FROM DS_BID_SCALE_FIT f JOIN DS_BID_BID b ON b.SCALE_ID = f.SCALE_ID WHERE b.BID_ID = :b")
                .param("b", bidId).query((rs, n) -> Map.entry(rs.getString(1), rs.getString(2))).list().stream()
                .collect(Collectors.toMap(Map.Entry::getKey, Map.Entry::getValue));
    }

    /** Release code -> the month it ships, as a guest reads it ("Jun 2027"). */
    public Map<String, String> releaseMonths() {
        return jdbc.sql("SELECT VALUE_CODE, LABEL FROM DS_CFG_LIST_VALUE WHERE LIST_CODE = 'PRODUCT_RELEASE'")
                .query((rs, n) -> Map.entry(rs.getString(1), rs.getString(2))).list().stream()
                .collect(Collectors.toMap(Map.Entry::getKey, Map.Entry::getValue, (a, b) -> a));
    }

    // ------------------------------------------------------------------ plan

    public record Step(long stepId, String ref, String title, String side, String owner, LocalDate due, boolean done,
                       String doneBy, Instant doneAt) {
    }

    public List<Step> steps(long roomId) {
        return jdbc.sql("""
                SELECT STEP_ID, STEP_REF, TITLE, SIDE, OWNER_NAME, DUE_DATE, DONE, DONE_BY, DONE_AT
                  FROM DS_ROOM_PLAN_STEP WHERE ROOM_ID = :r ORDER BY SORT_ORDER, STEP_ID""")
                .param("r", roomId)
                .query((rs, n) -> new Step(rs.getLong(1), rs.getString(2), rs.getString(3), rs.getString(4), rs.getString(5),
                        rs.getObject(6, LocalDate.class), "Y".equals(rs.getString(7)), rs.getString(8), instant(rs, "DONE_AT")))
                .list();
    }

    public void tick(long stepId, boolean done, String by, Instant at) {
        jdbc.sql("""
                UPDATE DS_ROOM_PLAN_STEP SET DONE = :d, DONE_BY = :by, DONE_AT = :at, VERSION_NO = VERSION_NO + 1,
                       UPDATED_BY = :who, UPDATED_AT = :now WHERE STEP_ID = :id""")
                .param("d", done ? "Y" : "N").param("by", done ? actor(by) : null).param("at", done ? utc(at) : null)
                .param("who", actor(by)).param("now", utc(at)).param("id", stepId).update();
    }

    // ------------------------------------------------------------------ questions

    public record Question(long questionId, long no, String topic, String text, Long askedByGuestId, String askedByName,
                           String askedByRole, Instant askedAt, String idempotencyKey, String answer, String answeredByName,
                           String answeredByRole, Instant answeredAt, long version) {
    }

    private static Question question(ResultSet rs) throws SQLException {
        Long g = rs.getObject("ASKED_BY_GUEST_ID") == null ? null : rs.getLong("ASKED_BY_GUEST_ID");
        return new Question(rs.getLong("QUESTION_ID"), rs.getLong("QUESTION_NO"), rs.getString("TOPIC"), rs.getString("QUESTION_TEXT"),
                g, rs.getString("ASKED_BY_NAME"), rs.getString("ASKED_BY_ROLE"), instant(rs, "ASKED_AT"),
                rs.getString("IDEMPOTENCY_KEY"), rs.getString("ANSWER_TEXT"), rs.getString("ANSWERED_BY_NAME"),
                rs.getString("ANSWERED_BY_ROLE"), instant(rs, "ANSWERED_AT"), rs.getLong("VERSION_NO"));
    }

    public List<Question> questions(long roomId) {
        return jdbc.sql("SELECT * FROM DS_ROOM_QUESTION WHERE ROOM_ID = :r ORDER BY QUESTION_NO").param("r", roomId)
                .query((rs, n) -> question(rs)).list();
    }

    public Optional<Question> question(long roomId, long no) {
        return jdbc.sql("SELECT * FROM DS_ROOM_QUESTION WHERE ROOM_ID = :r AND QUESTION_NO = :n").param("r", roomId).param("n", no)
                .query((rs, n) -> question(rs)).optional();
    }

    public Optional<Question> questionByKey(long roomId, long guestId, String key) {
        return jdbc.sql("SELECT * FROM DS_ROOM_QUESTION WHERE ROOM_ID = :r AND ASKED_BY_GUEST_ID = :g AND IDEMPOTENCY_KEY = :k")
                .param("r", roomId).param("g", guestId).param("k", key).query((rs, n) -> question(rs)).optional();
    }

    public long ask(long roomId, String topic, String text, long guestId, String name, String role, Instant at, String key) {
        long no = jdbc.sql("SELECT COALESCE(MAX(QUESTION_NO), 0) + 1 FROM DS_ROOM_QUESTION WHERE ROOM_ID = :r").param("r", roomId)
                .query(Long.class).single();
        jdbc.sql("""
                INSERT INTO DS_ROOM_QUESTION (ROOM_ID, QUESTION_NO, TOPIC, QUESTION_TEXT, ASKED_BY_GUEST_ID, ASKED_BY_NAME,
                                              ASKED_BY_ROLE, ASKED_AT, IDEMPOTENCY_KEY, VERSION_NO)
                VALUES (:r, :no, :t, :x, :g, :n, :role, :at, :k, 1)""")
                .param("r", roomId).param("no", no).param("t", topic).param("x", text).param("g", guestId).param("n", name)
                .param("role", role).param("at", utc(at)).param("k", key).update();
        return no;
    }

    public int answer(long questionId, long expectedVersion, String text, String login, String name, String role, Instant at) {
        return jdbc.sql("""
                UPDATE DS_ROOM_QUESTION SET ANSWER_TEXT = :x, ANSWERED_BY_LOGIN = :l, ANSWERED_BY_NAME = :n, ANSWERED_BY_ROLE = :role,
                       ANSWERED_AT = :at, VERSION_NO = VERSION_NO + 1
                 WHERE QUESTION_ID = :id AND VERSION_NO = :v AND ANSWER_TEXT IS NULL""")
                .param("x", text).param("l", actor(login)).param("n", name).param("role", role).param("at", utc(at))
                .param("id", questionId).param("v", expectedVersion).update();
    }

    // ------------------------------------------------------------------ guests (seats), links and sessions

    public record Seat(long guestId, long roomId, String email, String name, String role, String state, LocalDate linkExpiresOn,
                       String invitedBy, Instant invitedAt, Instant lastSeenAt, String demoLogin, String idempotencyKey,
                       long version) {
    }

    private static Seat seat(ResultSet rs) throws SQLException {
        LocalDateTime exp = rs.getObject("LINK_EXPIRES_AT", LocalDateTime.class);
        Instant invited = instant(rs, "INVITED_AT");
        return new Seat(rs.getLong("GUEST_ID"), rs.getLong("ROOM_ID"), rs.getString("EMAIL"), rs.getString("DISPLAY_NAME"),
                ROLE_OF_SEAT.getOrDefault(rs.getString("BUYING_ROLE"), rs.getString("BUYING_ROLE")), rs.getString("STATUS"),
                exp.toLocalDate(), rs.getString("INVITED_BY"), invited != null ? invited : instant(rs, "CREATED_AT"),
                instant(rs, "LAST_SEEN_AT"), rs.getString("DEMO_LOGIN"), rs.getString("IDEMPOTENCY_KEY"), rs.getLong("VERSION_NO"));
    }

    public List<Seat> seats(long roomId) {
        return jdbc.sql("SELECT * FROM DS_IAM_GUEST WHERE ROOM_ID = :r ORDER BY GUEST_ID").param("r", roomId)
                .query((rs, n) -> seat(rs)).list();
    }

    public List<Seat> seatsByRoomRef(String roomRef) {
        if (roomRef == null || roomRef.isBlank()) {
            return List.of();
        }
        return jdbc.sql("""
                SELECT g.* FROM DS_IAM_GUEST g
                  JOIN DS_ROOM_ROOM r ON r.ROOM_ID = g.ROOM_ID
                 WHERE r.ROOM_REF = :ref
                 ORDER BY g.GUEST_ID""")
                .param("ref", roomRef).query((rs, n) -> seat(rs)).list();
    }

    public Optional<Seat> seat(long guestId) {
        return jdbc.sql("SELECT * FROM DS_IAM_GUEST WHERE GUEST_ID = :g").param("g", guestId).query((rs, n) -> seat(rs)).optional();
    }

    public Optional<Seat> seatByDemoLogin(String login) {
        return jdbc.sql("SELECT * FROM DS_IAM_GUEST WHERE DEMO_LOGIN = :l").param("l", login).query((rs, n) -> seat(rs)).optional();
    }

    public Optional<Seat> seatByKey(long roomId, String key) {
        return jdbc.sql("SELECT * FROM DS_IAM_GUEST WHERE ROOM_ID = :r AND IDEMPOTENCY_KEY = :k").param("r", roomId).param("k", key)
                .query((rs, n) -> seat(rs)).optional();
    }

    public long insertSeat(long roomId, String email, String name, String role, LocalDate expiresOn, String invitedBy,
                           String login, Instant at, String key, String buCode, String roomRef) {
        KeyHolder kh = new GeneratedKeyHolder();
        jdbc.sql("""
                INSERT INTO DS_IAM_GUEST (ROOM_ID, GUEST_KIND, EMAIL, DISPLAY_NAME, BUYING_ROLE, STATUS, INVITED_BY, LINK_EXPIRES_AT,
                                          INVITED_AT, IDEMPOTENCY_KEY, BU_CODE, SCOPE_VALUE, CREATED_BY, CREATED_AT)
                VALUES (:r, 'PROSPECT', :e, :n, :role, 'INVITED', :by, :exp, :at, :k, :bu, :sv, :login, :at)""")
                .param("r", roomId).param("e", email).param("n", name).param("role", SEAT_OF_ROLE.get(role)).param("by", actor(invitedBy))
                .param("exp", endOf(expiresOn)).param("at", utc(at)).param("k", key).param("bu", buCode).param("sv", roomRef)
                .param("login", actor(login)).update(kh, "GUEST_ID");
        return kh.getKey().longValue();
    }

    /**
     * A removed person invited again takes their old seat back (one seat per email in a room): a fresh invitation,
     * with the version moving on so any screen still showing the removed seat is stale.
     */
    public void reseat(long guestId, String name, String role, LocalDate expiresOn, String invitedBy, String login, Instant at,
                       String key) {
        jdbc.sql("""
                UPDATE DS_IAM_GUEST SET DISPLAY_NAME = :n, BUYING_ROLE = :role, STATUS = 'INVITED', INVITED_BY = :by,
                       LINK_EXPIRES_AT = :exp, INVITED_AT = :at, LAST_SEEN_AT = NULL, IDEMPOTENCY_KEY = :k,
                       VERSION_NO = VERSION_NO + 1, UPDATED_BY = :login, UPDATED_AT = :at WHERE GUEST_ID = :g""")
                .param("n", name).param("role", SEAT_OF_ROLE.get(role)).param("by", actor(invitedBy)).param("exp", endOf(expiresOn))
                .param("at", utc(at)).param("k", key).param("login", actor(login)).param("g", guestId).update();
    }

    /** One change to a seat at the version the seller saw. 0 rows: someone changed it first. */
    public int updateSeat(long guestId, long expectedVersion, String state, LocalDate expiresOn, String by, Instant at) {
        return jdbc.sql("""
                UPDATE DS_IAM_GUEST SET STATUS = :s, LINK_EXPIRES_AT = :exp, VERSION_NO = VERSION_NO + 1, UPDATED_BY = :by,
                       UPDATED_AT = :at WHERE GUEST_ID = :g AND VERSION_NO = :v""")
                .param("s", state).param("exp", endOf(expiresOn)).param("by", actor(by)).param("at", utc(at)).param("g", guestId)
                .param("v", expectedVersion).update();
    }

    /** A first sign-in by link makes the seat active. Not a seller's change, so the version stays. */
    public void seen(long guestId, boolean accepted, Instant at) {
        jdbc.sql("""
                UPDATE DS_IAM_GUEST SET LAST_SEEN_AT = :at,
                       STATUS = CASE WHEN :acc = 'Y' AND STATUS = 'INVITED' THEN 'ACTIVE' ELSE STATUS END
                 WHERE GUEST_ID = :g""")
                .param("at", utc(at)).param("acc", accepted ? "Y" : "N").param("g", guestId).update();
    }

    /**
     * A returning guest opened a section or downloaded a document: moves LAST_SEEN_AT on the room's matching seat
     * (any email case) without bumping VERSION_NO.
     */
    public int touchSeat(String roomRef, String email, Instant at) {
        if (roomRef == null || roomRef.isBlank() || email == null || email.isBlank() || at == null) {
            return 0;
        }
        return jdbc.sql("""
                UPDATE DS_IAM_GUEST SET LAST_SEEN_AT = :at
                 WHERE ROOM_ID IN (SELECT ROOM_ID FROM DS_ROOM_ROOM WHERE ROOM_REF = :ref)
                   AND LOWER(EMAIL) = LOWER(:email)
                   AND STATUS <> 'REMOVED'""")
                .param("at", utc(at)).param("ref", roomRef).param("email", email.trim()).update();
    }

    public record Invite(long inviteId, long guestId, long roomId, boolean revoked) {
    }

    public Optional<Invite> inviteByHash(String hash) {
        return jdbc.sql("SELECT INVITE_ID, GUEST_ID, ROOM_ID, REVOKED_AT FROM DS_ROOM_INVITE WHERE TOKEN_HASH = :h").param("h", hash)
                .query((rs, n) -> new Invite(rs.getLong(1), rs.getLong(2), rs.getLong(3), rs.getObject(4) != null)).optional();
    }

    /** The seat's live link, if it has one (for answering a retried invite with the same link). */
    public Optional<Long> liveInvite(long guestId) {
        return jdbc.sql("SELECT MAX(INVITE_ID) FROM DS_ROOM_INVITE WHERE GUEST_ID = :g AND REVOKED_AT IS NULL").param("g", guestId)
                .query(Long.class).optional();
    }

    /** A new link row; its token is derived from the id, so the hash is written straight after. */
    public long insertInvite(long guestId, long roomId, String by, Instant at, LocalDate expiresOn) {
        KeyHolder kh = new GeneratedKeyHolder();
        jdbc.sql("""
                INSERT INTO DS_ROOM_INVITE (GUEST_ID, ROOM_ID, TOKEN_HASH, ISSUED_BY, ISSUED_AT, EXPIRES_AT)
                VALUES (:g, :r, :h, :by, :at, :exp)""")
                .param("g", guestId).param("r", roomId).param("h", "pending:" + guestId + ":" + at.toEpochMilli() + ":" + System.nanoTime())
                .param("by", actor(by)).param("at", utc(at)).param("exp", endOf(expiresOn)).update(kh, "INVITE_ID");
        return kh.getKey().longValue();
    }

    public void setInviteHash(long inviteId, String hash) {
        jdbc.sql("UPDATE DS_ROOM_INVITE SET TOKEN_HASH = :h WHERE INVITE_ID = :i").param("h", hash).param("i", inviteId).update();
    }

    /** Ends every live link of the seat. */
    public void revokeInvites(long guestId, String by, Instant at) {
        jdbc.sql("""
                UPDATE DS_ROOM_INVITE SET REVOKED_AT = :at, REVOKED_BY = :by WHERE GUEST_ID = :g AND REVOKED_AT IS NULL""")
                .param("at", utc(at)).param("by", actor(by)).param("g", guestId).update();
    }

    public void acceptInvite(long inviteId, Instant at) {
        jdbc.sql("UPDATE DS_ROOM_INVITE SET ACCEPTED_AT = COALESCE(ACCEPTED_AT, :at) WHERE INVITE_ID = :i")
                .param("at", utc(at)).param("i", inviteId).update();
    }

    public void insertSession(long guestId, long roomId, String hash, Instant at, Instant expires) {
        jdbc.sql("""
                INSERT INTO DS_IAM_GUEST_SESSION (GUEST_ID, ROOM_ID, TOKEN_HASH, DEVICE_LABEL, STARTED_AT, EXPIRES_AT)
                VALUES (:g, :r, :h, 'web', :at, :exp)""")
                .param("g", guestId).param("r", roomId).param("h", hash).param("at", utc(at)).param("exp", utc(expires)).update();
    }

    public record Session(long guestId, long roomId, Instant expiresAt, boolean revoked) {
    }

    public Optional<Session> session(String hash) {
        return jdbc.sql("SELECT GUEST_ID, ROOM_ID, EXPIRES_AT, REVOKED_AT FROM DS_IAM_GUEST_SESSION WHERE TOKEN_HASH = :h")
                .param("h", hash)
                .query((rs, n) -> new Session(rs.getLong(1), rs.getLong(2), instant(rs, "EXPIRES_AT"), rs.getObject(4) != null))
                .optional();
    }

    public void endSession(String hash, Instant at) {
        jdbc.sql("UPDATE DS_IAM_GUEST_SESSION SET REVOKED_AT = :at WHERE TOKEN_HASH = :h AND REVOKED_AT IS NULL")
                .param("at", utc(at)).param("h", hash).update();
    }

    public void endSessions(long guestId, Instant at) {
        jdbc.sql("UPDATE DS_IAM_GUEST_SESSION SET REVOKED_AT = :at WHERE GUEST_ID = :g AND REVOKED_AT IS NULL")
                .param("at", utc(at)).param("g", guestId).update();
    }

    // ------------------------------------------------------------------ screen policy

    /** The room screens a buying-team role reaches, with the mode (lower case), by screen id. */
    public List<Map.Entry<String, String>> roomScreens(String role) {
        return jdbc.sql("SELECT SCREEN_ID, ACCESS_MODE FROM DS_CFG_SCREEN_ACCESS WHERE ROLE_CODE = :r AND SCREEN_ID LIKE 'DR-%' ORDER BY SCREEN_ID")
                .param("r", role).query((rs, n) -> Map.entry(rs.getString(1), rs.getString(2).toLowerCase())).list();
    }

    /** The modes these roles have on one screen. */
    public Set<String> modes(String screenId, Set<String> roles) {
        if (roles.isEmpty()) {
            return Set.of();
        }
        return Set.copyOf(jdbc.sql("SELECT ACCESS_MODE FROM DS_CFG_SCREEN_ACCESS WHERE SCREEN_ID = :s AND ROLE_CODE IN (:r)")
                .param("s", screenId).param("r", roles).query((rs, n) -> rs.getString(1).toLowerCase()).list());
    }

    /**
     * Who did it, as the audit columns hold it (60 characters). A display name or login can be longer than the column
     * (names up to 200, logins up to 120); the trail keeps the first 60 rather than failing the write.
     */
    static String actor(String who) {
        return who == null || who.length() <= 60 ? who : who.substring(0, 60);
    }
}
