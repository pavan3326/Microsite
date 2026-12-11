package com.intellect.dealstudio.commercial;

import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;

/**
 * Relational persistence for commercial proposals, versions, discount requests, redlines, and price books (V222).
 *
 * <p>Replaces the single-document JSON blobs ("commercial" and "commercial-price-books") in DS_WF_DOCUMENT with
 * per-record row locking ({@code FOR UPDATE}) and optimistic concurrency checks ({@code VERSION_NO}).
 */
@Repository
public class CommercialDao {

    private static final TypeReference<List<Map<String, Object>>> MAP_LIST_TYPE = new TypeReference<>() { };
    private static final TypeReference<Map<String, Object>> MAP_TYPE = new TypeReference<>() { };
    private static final TypeReference<List<String>> STRING_LIST_TYPE = new TypeReference<>() { };

    private final JdbcClient jdbc;
    private final ObjectMapper json;

    public CommercialDao(JdbcClient jdbc, ObjectMapper json) {
        this.jdbc = jdbc;
        this.json = json;
    }

    // ------------------------------------------------------------------ Price Books

    public List<Map<String, Object>> priceBooks() {
        return jdbc.sql("SELECT * FROM DS_COM_PRICE_BOOK ORDER BY SORT_ORDER, BOOK_ID")
                .query((rs, n) -> priceBookRow(rs))
                .list();
    }

    public List<Map<String, Object>> approvedPriceBooks() {
        return jdbc.sql("""
                SELECT * FROM DS_COM_PRICE_BOOK
                 WHERE LIMITS_STATUS = 'approved'
                 ORDER BY SORT_ORDER, BOOK_ID""")
                .query((rs, n) -> priceBookRow(rs))
                .list();
    }

    public Optional<Map<String, Object>> findApprovedPriceBook(String productLine) {
        if (productLine == null || productLine.isBlank()) return Optional.empty();
        return jdbc.sql("""
                SELECT * FROM DS_COM_PRICE_BOOK
                 WHERE LOWER(PRODUCT_LINE) = LOWER(:line)
                   AND LIMITS_STATUS = 'approved'
                 ORDER BY SORT_ORDER, BOOK_ID""")
                .param("line", productLine.trim())
                .query((rs, n) -> priceBookRow(rs))
                .list()
                .stream()
                .findFirst();
    }

    public Optional<Map<String, Object>> lockPriceBook(String bookId) {
        return jdbc.sql("SELECT * FROM DS_COM_PRICE_BOOK WHERE BOOK_ID = :id FOR UPDATE")
                .param("id", bookId)
                .query((rs, n) -> priceBookRow(rs))
                .optional();
    }

    public boolean hasApprovedPriceBook(String productLine) {
        if (productLine == null || productLine.isBlank()) return false;
        Long count = jdbc.sql("""
                SELECT COUNT(*) FROM DS_COM_PRICE_BOOK
                 WHERE PRODUCT_LINE = :line AND LIMITS_STATUS = 'approved'""")
                .param("line", productLine)
                .query(Long.class)
                .single();
        return count != null && count > 0;
    }

    public boolean updatePriceBook(Map<String, Object> book, int expectedVersion, String actorLogin) {
        return jdbc.sql("""
                UPDATE DS_COM_PRICE_BOOK
                   SET PRICING_MODEL = :pricingModel,
                       BASE_PLATFORM_ANNUAL = :basePlatformAnnual,
                       OPTIONAL_FEATURE_ANNUAL = :optionalFeatureAnnual,
                       STANDARD_LIMIT_PCT = :standardLimitPct,
                       BUSINESS_UNIT_LIMIT_PCT = :businessUnitLimitPct,
                       EXECUTIVE_LIMIT_PCT = :executiveLimitPct,
                       MARGIN_FLOOR_PCT = :marginFloorPct,
                       LIMITS_STATUS = :limitsStatus,
                       UPDATED_BY_NAME = :updatedByName,
                       UPDATED_AT = :updatedAt,
                       VERSION_NO = :version,
                       UPDATED_BY = :actor
                 WHERE BOOK_ID = :id AND VERSION_NO = :expected""")
                .param("pricingModel", text(book.get("pricingModel")))
                .param("basePlatformAnnual", toDecimal(book.get("basePlatformAnnual")))
                .param("optionalFeatureAnnual", toDecimal(book.get("optionalFeatureAnnual")))
                .param("standardLimitPct", toDecimal(book.get("standardLimitPct")))
                .param("businessUnitLimitPct", toDecimal(book.get("businessUnitLimitPct")))
                .param("executiveLimitPct", toDecimal(book.get("executiveLimitPct")))
                .param("marginFloorPct", toDecimal(book.get("marginFloorPct")))
                .param("limitsStatus", text(book.get("limitsStatus")))
                .param("updatedByName", text(book.get("updatedBy")))
                .param("updatedAt", utc(book.get("updatedAt")))
                .param("version", toInt(book.get("version")))
                .param("actor", actor(actorLogin))
                .param("id", book.get("id"))
                .param("expected", expectedVersion)
                .update() == 1;
    }

    public boolean approvePriceBookLimits(Map<String, Object> book, int expectedVersion, String actorLogin) {
        return jdbc.sql("""
                UPDATE DS_COM_PRICE_BOOK
                   SET LIMITS_STATUS = :limitsStatus,
                       APPROVED_BY_NAME = :approvedBy,
                       APPROVED_AT = :approvedAt,
                       APPROVAL_NOTE = :approvalNote,
                       VERSION_NO = :version,
                       UPDATED_BY = :actor
                 WHERE BOOK_ID = :id AND VERSION_NO = :expected""")
                .param("limitsStatus", text(book.get("limitsStatus")))
                .param("approvedBy", text(book.get("approvedBy")))
                .param("approvedAt", utc(book.get("approvedAt")))
                .param("approvalNote", text(book.get("approvalNote")))
                .param("version", toInt(book.get("version")))
                .param("actor", actor(actorLogin))
                .param("id", book.get("id"))
                .param("expected", expectedVersion)
                .update() == 1;
    }

    // ------------------------------------------------------------------ Proposals

    public List<Map<String, Object>> proposals() {
        List<Map<String, Object>> rows = jdbc.sql("SELECT * FROM DS_COM_PROPOSAL ORDER BY PROPOSAL_NO DESC")
                .query((rs, n) -> proposalBaseRow(rs))
                .list();
        return hydrateProposals(rows);
    }

    public List<Map<String, Object>> proposalsByRoomIds(Collection<String> roomIds) {
        if (roomIds == null || roomIds.isEmpty()) return List.of();
        List<Map<String, Object>> rows = jdbc.sql("""
                SELECT * FROM DS_COM_PROPOSAL
                 WHERE ROOM_ID IN (:roomIds)
                 ORDER BY PROPOSAL_NO DESC""")
                .param("roomIds", roomIds)
                .query((rs, n) -> proposalBaseRow(rs))
                .list();
        return hydrateProposals(rows);
    }

    public long proposalCount() {
        Long count = jdbc.sql("SELECT COUNT(*) FROM DS_COM_PROPOSAL").query(Long.class).single();
        return count == null ? 0L : count;
    }

    public Optional<Map<String, Object>> lockProposal(String proposalId) {
        Optional<Map<String, Object>> base = jdbc.sql("SELECT * FROM DS_COM_PROPOSAL WHERE PROPOSAL_ID = :id FOR UPDATE")
                .param("id", proposalId)
                .query((rs, n) -> proposalBaseRow(rs))
                .optional();
        if (base.isEmpty()) return Optional.empty();
        Map<String, Object> row = base.get();
        row.put("discounts", discountRequests(proposalId));
        row.put("redlines", redlines(proposalId));
        row.put("versions", versions(proposalId));
        return Optional.of(row);
    }

    public void insertProposal(Map<String, Object> proposal, String actorLogin) {
        jdbc.sql("""
                INSERT INTO DS_COM_PROPOSAL (
                    PROPOSAL_ID, VERSION_NO, ROOM_ID, ROOM_NAME, CURRENCY, STATUS, VALID_UNTIL,
                    FEATURES_JSON, INFRASTRUCTURE_JSON, SUBTOTAL, YEAR_ONE_TOTAL, DISCOUNT_PCT,
                    MONTHLY_HOSTING, ANNUAL_PLATFORM, IMPLEMENTATION_ONCE, MARGIN_PCT, ASSUMPTIONS_JSON,
                    CREATED_BY
                ) VALUES (
                    :id, :version, :roomId, :roomName, :currency, :status, :validUntil,
                    :featuresJson, :infrastructureJson, :subtotal, :yearOneTotal, :discountPct,
                    :monthlyHosting, :annualPlatform, :implementationOnce, :marginPct, :assumptionsJson,
                    :actor
                )""")
                .param("id", proposal.get("id"))
                .param("version", toInt(proposal.get("version")))
                .param("roomId", text(proposal.get("roomId")))
                .param("roomName", text(proposal.get("roomName")))
                .param("currency", text(proposal.get("currency")))
                .param("status", text(proposal.get("status")))
                .param("validUntil", text(proposal.get("validUntil")))
                .param("featuresJson", encode(proposal.get("features")))
                .param("infrastructureJson", encode(proposal.get("infrastructure")))
                .param("subtotal", toDecimal(proposal.get("subtotal")))
                .param("yearOneTotal", toDecimal(proposal.get("yearOneTotal")))
                .param("discountPct", toDecimal(proposal.get("discountPct")))
                .param("monthlyHosting", toDecimal(proposal.get("monthlyHosting")))
                .param("annualPlatform", toDecimal(proposal.get("annualPlatform")))
                .param("implementationOnce", toDecimal(proposal.get("implementationOnce")))
                .param("marginPct", toDecimal(proposal.get("marginPct")))
                .param("assumptionsJson", encode(proposal.get("assumptions")))
                .param("actor", actor(actorLogin))
                .update();
    }

    public boolean updateProposal(Map<String, Object> proposal, int expectedVersion, String actorLogin) {
        return jdbc.sql("""
                UPDATE DS_COM_PROPOSAL
                   SET VERSION_NO = :version,
                       STATUS = :status,
                       VALID_UNTIL = :validUntil,
                       SUBTOTAL = :subtotal,
                       YEAR_ONE_TOTAL = :yearOneTotal,
                       DISCOUNT_PCT = :discountPct,
                       ASSUMPTIONS_JSON = :assumptionsJson,
                       UPDATED_BY = :actor,
                       UPDATED_AT = SYSTIMESTAMP
                 WHERE PROPOSAL_ID = :id AND VERSION_NO = :expected""")
                .param("version", toInt(proposal.get("version")))
                .param("status", text(proposal.get("status")))
                .param("validUntil", text(proposal.get("validUntil")))
                .param("subtotal", toDecimal(proposal.get("subtotal")))
                .param("yearOneTotal", toDecimal(proposal.get("yearOneTotal")))
                .param("discountPct", toDecimal(proposal.get("discountPct")))
                .param("assumptionsJson", encode(proposal.get("assumptions")))
                .param("actor", actor(actorLogin))
                .param("id", proposal.get("id"))
                .param("expected", expectedVersion)
                .update() == 1;
    }

    public boolean updateProposalStatusAndVersion(String proposalId, String status, int nextVersion,
                                                  int expectedVersion, String actorLogin) {
        return jdbc.sql("""
                UPDATE DS_COM_PROPOSAL
                   SET VERSION_NO = :version,
                       STATUS = :status,
                       UPDATED_BY = :actor,
                       UPDATED_AT = SYSTIMESTAMP
                 WHERE PROPOSAL_ID = :id AND VERSION_NO = :expected""")
                .param("version", nextVersion)
                .param("status", status)
                .param("actor", actor(actorLogin))
                .param("id", proposalId)
                .param("expected", expectedVersion)
                .update() == 1;
    }

    // ------------------------------------------------------------------ Versions

    public List<Map<String, Object>> versions(String proposalId) {
        return jdbc.sql("""
                SELECT * FROM DS_COM_PROPOSAL_VERSION
                 WHERE PROPOSAL_ID = :id
                 ORDER BY VERSION_NUMBER ASC""")
                .param("id", proposalId)
                .query((rs, n) -> versionRow(rs))
                .list();
    }

    public void insertVersion(String proposalId, Map<String, Object> ver) {
        jdbc.sql("""
                INSERT INTO DS_COM_PROPOSAL_VERSION (
                    PROPOSAL_ID, VERSION_NUMBER, CREATED_AT, CREATED_BY_NAME, REASON,
                    SUBTOTAL, YEAR_ONE_TOTAL, DISCOUNT_PCT, FEATURES_JSON, ASSUMPTIONS_JSON, REDLINES_JSON
                ) VALUES (
                    :proposalId, :num, :createdAt, :createdBy, :reason,
                    :subtotal, :yearOneTotal, :discountPct, :featuresJson, :assumptionsJson, :redlinesJson
                )""")
                .param("proposalId", proposalId)
                .param("num", toInt(ver.get("number")))
                .param("createdAt", utc(ver.get("createdAt")))
                .param("createdBy", text(ver.get("createdBy")))
                .param("reason", text(ver.get("reason")))
                .param("subtotal", toDecimal(ver.get("subtotal")))
                .param("yearOneTotal", toDecimal(ver.get("yearOneTotal")))
                .param("discountPct", toDecimal(ver.get("discountPct")))
                .param("featuresJson", encode(ver.get("features")))
                .param("assumptionsJson", encode(ver.get("assumptions")))
                .param("redlinesJson", encode(ver.get("redlines")))
                .update();
    }

    // ------------------------------------------------------------------ Discount Requests

    public List<Map<String, Object>> discountRequests(String proposalId) {
        return jdbc.sql("""
                SELECT * FROM DS_COM_DISCOUNT_REQUEST
                 WHERE PROPOSAL_ID = :id
                 ORDER BY DISCOUNT_ROW_ID ASC""")
                .param("id", proposalId)
                .query((rs, n) -> discountRow(rs))
                .list();
    }

    public void insertDiscountRequest(String proposalId, Map<String, Object> req) {
        jdbc.sql("""
                INSERT INTO DS_COM_DISCOUNT_REQUEST (
                    PROPOSAL_ID, REQUEST_ID, DISCOUNT_PCT, REASON, STATUS,
                    SUBMITTED_BY, SUBMITTED_AT, APPROVAL_LEVEL, VERSION_NO
                ) VALUES (
                    :proposalId, :requestId, :discountPct, :reason, :status,
                    :submittedBy, :submittedAt, :approvalLevel, 1
                )""")
                .param("proposalId", proposalId)
                .param("requestId", text(req.get("id")))
                .param("discountPct", toDecimal(req.get("discountPct")))
                .param("reason", text(req.get("reason")))
                .param("status", text(req.get("status")))
                .param("submittedBy", text(req.get("submittedBy")))
                .param("submittedAt", utc(req.get("submittedAt")))
                .param("approvalLevel", text(req.get("approvalLevel")))
                .update();
    }

    public boolean decideDiscountRequest(String proposalId, String requestId, Map<String, Object> decided) {
        return jdbc.sql("""
                UPDATE DS_COM_DISCOUNT_REQUEST
                   SET STATUS = :status,
                       DECISION_BY = :decisionBy,
                       DECISION_AT = :decisionAt,
                       DECISION_NOTE = :decisionNote,
                       VERSION_NO = VERSION_NO + 1
                 WHERE PROPOSAL_ID = :proposalId
                   AND REQUEST_ID = :requestId
                   AND STATUS = 'pending'""")
                .param("status", text(decided.get("status")))
                .param("decisionBy", text(decided.get("decisionBy")))
                .param("decisionAt", utc(decided.get("decisionAt")))
                .param("decisionNote", text(decided.get("decisionNote")))
                .param("proposalId", proposalId)
                .param("requestId", requestId)
                .update() == 1;
    }

    // ------------------------------------------------------------------ Redlines

    public List<Map<String, Object>> redlines(String proposalId) {
        return jdbc.sql("""
                SELECT * FROM DS_COM_REDLINE
                 WHERE PROPOSAL_ID = :id
                 ORDER BY REDLINE_ROW_ID ASC""")
                .param("id", proposalId)
                .query((rs, n) -> redlineRow(rs))
                .list();
    }

    public void insertRedline(String proposalId, Map<String, Object> line) {
        jdbc.sql("""
                INSERT INTO DS_COM_REDLINE (
                    PROPOSAL_ID, REDLINE_ID, CLAUSE, ORIGINAL_TEXT, PROPOSED_TEXT,
                    RATIONALE, STATUS, AUTHOR_NAME, CREATED_AT, VERSION_NO
                ) VALUES (
                    :proposalId, :redlineId, :clause, :originalText, :proposedText,
                    :rationale, :status, :authorName, :createdAt, 1
                )""")
                .param("proposalId", proposalId)
                .param("redlineId", text(line.get("id")))
                .param("clause", text(line.get("clause")))
                .param("originalText", text(line.get("original")))
                .param("proposedText", text(line.get("proposed")))
                .param("rationale", text(line.get("rationale")))
                .param("status", text(line.get("status")))
                .param("authorName", text(line.get("author")))
                .param("createdAt", utc(line.get("createdAt")))
                .update();
    }

    public boolean resolveRedline(String proposalId, String redlineId, String status,
                                  String resolvedBy, Instant resolvedAt, String decisionNote) {
        return jdbc.sql("""
                UPDATE DS_COM_REDLINE
                   SET STATUS = :status,
                       RESOLVED_BY = :resolvedBy,
                       RESOLVED_AT = :resolvedAt,
                       DECISION_NOTE = :decisionNote,
                       VERSION_NO = VERSION_NO + 1
                 WHERE PROPOSAL_ID = :proposalId
                   AND REDLINE_ID = :redlineId
                   AND STATUS = 'open'""")
                .param("status", status)
                .param("resolvedBy", resolvedBy)
                .param("resolvedAt", resolvedAt == null ? null : java.sql.Timestamp.from(resolvedAt))
                .param("decisionNote", decisionNote == null || decisionNote.isBlank() ? null : decisionNote)
                .param("proposalId", proposalId)
                .param("redlineId", redlineId)
                .update() == 1;
    }

    // ------------------------------------------------------------------ Hydration & Row Mapping

    private List<Map<String, Object>> hydrateProposals(List<Map<String, Object>> rows) {
        if (rows.isEmpty()) return List.of();
        List<String> ids = rows.stream().map(r -> String.valueOf(r.get("id"))).toList();
        Map<String, List<Map<String, Object>>> discountsByProp = new LinkedHashMap<>();
        Map<String, List<Map<String, Object>>> redlinesByProp = new LinkedHashMap<>();
        Map<String, List<Map<String, Object>>> versionsByProp = new LinkedHashMap<>();

        jdbc.sql("""
                SELECT * FROM DS_COM_DISCOUNT_REQUEST
                 WHERE PROPOSAL_ID IN (:ids)
                 ORDER BY DISCOUNT_ROW_ID ASC""")
                .param("ids", ids)
                .query((rs, n) -> Map.entry(rs.getString("PROPOSAL_ID"), discountRow(rs)))
                .list()
                .forEach(e -> discountsByProp.computeIfAbsent(e.getKey(), k -> new ArrayList<>()).add(e.getValue()));

        jdbc.sql("""
                SELECT * FROM DS_COM_REDLINE
                 WHERE PROPOSAL_ID IN (:ids)
                 ORDER BY REDLINE_ROW_ID ASC""")
                .param("ids", ids)
                .query((rs, n) -> Map.entry(rs.getString("PROPOSAL_ID"), redlineRow(rs)))
                .list()
                .forEach(e -> redlinesByProp.computeIfAbsent(e.getKey(), k -> new ArrayList<>()).add(e.getValue()));

        jdbc.sql("""
                SELECT * FROM DS_COM_PROPOSAL_VERSION
                 WHERE PROPOSAL_ID IN (:ids)
                 ORDER BY VERSION_NUMBER ASC""")
                .param("ids", ids)
                .query((rs, n) -> Map.entry(rs.getString("PROPOSAL_ID"), versionRow(rs)))
                .list()
                .forEach(e -> versionsByProp.computeIfAbsent(e.getKey(), k -> new ArrayList<>()).add(e.getValue()));

        for (Map<String, Object> row : rows) {
            String pid = String.valueOf(row.get("id"));
            row.put("discounts", discountsByProp.getOrDefault(pid, List.of()));
            row.put("redlines", redlinesByProp.getOrDefault(pid, List.of()));
            row.put("versions", versionsByProp.getOrDefault(pid, List.of()));
        }
        return rows;
    }

    private Map<String, Object> priceBookRow(ResultSet rs) throws SQLException {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", rs.getString("BOOK_ID"));
        m.put("version", rs.getInt("VERSION_NO"));
        m.put("productLine", rs.getString("PRODUCT_LINE"));
        m.put("currency", rs.getString("CURRENCY"));
        m.put("pricingModel", rs.getString("PRICING_MODEL"));
        m.put("basePlatformAnnual", decimal(rs, "BASE_PLATFORM_ANNUAL"));
        m.put("optionalFeatureAnnual", decimal(rs, "OPTIONAL_FEATURE_ANNUAL"));
        m.put("standardLimitPct", decimal(rs, "STANDARD_LIMIT_PCT"));
        m.put("businessUnitLimitPct", decimal(rs, "BUSINESS_UNIT_LIMIT_PCT"));
        m.put("executiveLimitPct", decimal(rs, "EXECUTIVE_LIMIT_PCT"));
        m.put("marginFloorPct", decimal(rs, "MARGIN_FLOOR_PCT"));
        m.put("limitsStatus", rs.getString("LIMITS_STATUS"));
        put(m, "updatedBy", rs.getString("UPDATED_BY_NAME"));
        put(m, "updatedAt", iso(rs, "UPDATED_AT"));
        put(m, "approvedBy", rs.getString("APPROVED_BY_NAME"));
        put(m, "approvedAt", iso(rs, "APPROVED_AT"));
        put(m, "approvalNote", rs.getString("APPROVAL_NOTE"));
        m.put("tiers", decode(rs.getString("TIERS_JSON"), MAP_LIST_TYPE, List.of()));
        return m;
    }

    private Map<String, Object> proposalBaseRow(ResultSet rs) throws SQLException {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", rs.getString("PROPOSAL_ID"));
        m.put("version", rs.getInt("VERSION_NO"));
        m.put("roomId", rs.getString("ROOM_ID"));
        m.put("roomName", rs.getString("ROOM_NAME"));
        m.put("currency", rs.getString("CURRENCY"));
        m.put("status", rs.getString("STATUS"));
        m.put("validUntil", rs.getString("VALID_UNTIL"));
        m.put("features", decode(rs.getString("FEATURES_JSON"), MAP_LIST_TYPE, List.of()));
        m.put("infrastructure", decode(rs.getString("INFRASTRUCTURE_JSON"), MAP_TYPE, Map.of()));
        m.put("subtotal", decimal(rs, "SUBTOTAL"));
        m.put("yearOneTotal", decimal(rs, "YEAR_ONE_TOTAL"));
        m.put("discountPct", decimal(rs, "DISCOUNT_PCT"));
        m.put("monthlyHosting", decimal(rs, "MONTHLY_HOSTING"));
        m.put("annualPlatform", decimal(rs, "ANNUAL_PLATFORM"));
        m.put("implementationOnce", decimal(rs, "IMPLEMENTATION_ONCE"));
        m.put("marginPct", decimal(rs, "MARGIN_PCT"));
        m.put("assumptions", decode(rs.getString("ASSUMPTIONS_JSON"), STRING_LIST_TYPE, List.of()));
        return m;
    }

    private Map<String, Object> versionRow(ResultSet rs) throws SQLException {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("number", rs.getInt("VERSION_NUMBER"));
        m.put("createdAt", iso(rs, "CREATED_AT"));
        m.put("createdBy", rs.getString("CREATED_BY_NAME"));
        m.put("reason", rs.getString("REASON"));
        m.put("subtotal", decimal(rs, "SUBTOTAL"));
        m.put("yearOneTotal", decimal(rs, "YEAR_ONE_TOTAL"));
        m.put("discountPct", decimal(rs, "DISCOUNT_PCT"));
        m.put("features", decode(rs.getString("FEATURES_JSON"), MAP_LIST_TYPE, List.of()));
        m.put("assumptions", decode(rs.getString("ASSUMPTIONS_JSON"), STRING_LIST_TYPE, List.of()));
        m.put("redlines", decode(rs.getString("REDLINES_JSON"), MAP_LIST_TYPE, List.of()));
        return m;
    }

    private static Map<String, Object> discountRow(ResultSet rs) throws SQLException {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", rs.getString("REQUEST_ID"));
        m.put("discountPct", decimal(rs, "DISCOUNT_PCT"));
        m.put("reason", rs.getString("REASON"));
        m.put("status", rs.getString("STATUS"));
        m.put("submittedBy", rs.getString("SUBMITTED_BY"));
        m.put("submittedAt", iso(rs, "SUBMITTED_AT"));
        m.put("approvalLevel", rs.getString("APPROVAL_LEVEL"));
        put(m, "decisionBy", rs.getString("DECISION_BY"));
        put(m, "decisionAt", iso(rs, "DECISION_AT"));
        put(m, "decisionNote", rs.getString("DECISION_NOTE"));
        return m;
    }

    private static Map<String, Object> redlineRow(ResultSet rs) throws SQLException {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", rs.getString("REDLINE_ID"));
        m.put("clause", rs.getString("CLAUSE"));
        m.put("original", rs.getString("ORIGINAL_TEXT"));
        m.put("proposed", rs.getString("PROPOSED_TEXT"));
        m.put("rationale", rs.getString("RATIONALE"));
        m.put("status", rs.getString("STATUS"));
        m.put("author", rs.getString("AUTHOR_NAME"));
        m.put("createdAt", iso(rs, "CREATED_AT"));
        put(m, "resolvedBy", rs.getString("RESOLVED_BY"));
        put(m, "resolvedAt", iso(rs, "RESOLVED_AT"));
        put(m, "decisionNote", rs.getString("DECISION_NOTE"));
        return m;
    }

    // ------------------------------------------------------------------ Helpers

    private String encode(Object value) {
        try {
            return json.writeValueAsString(value);
        } catch (Exception e) {
            throw new IllegalStateException("Could not encode commercial JSON payload", e);
        }
    }

    private <T> T decode(String raw, TypeReference<T> type, T fallback) {
        if (raw == null || raw.isBlank()) return fallback;
        try {
            return json.readValue(raw, type);
        } catch (Exception e) {
            throw new IllegalStateException("Could not decode commercial JSON payload", e);
        }
    }

    private static String iso(ResultSet rs, String col) throws SQLException {
        LocalDateTime t = rs.getObject(col, LocalDateTime.class);
        return t == null ? null : t.toInstant(ZoneOffset.UTC).toString();
    }

    private static LocalDateTime utc(Object iso) {
        if (iso == null || iso.toString().isBlank()) return null;
        return LocalDateTime.ofInstant(Instant.parse(iso.toString()), ZoneOffset.UTC);
    }

    private static Double decimal(ResultSet rs, String col) throws SQLException {
        BigDecimal value = rs.getBigDecimal(col);
        return value == null ? null : value.doubleValue();
    }

    private static BigDecimal toDecimal(Object value) {
        return value instanceof Number n && Double.isFinite(n.doubleValue())
                ? BigDecimal.valueOf(n.doubleValue())
                : BigDecimal.ZERO;
    }

    private static int toInt(Object value) {
        return value instanceof Number n ? n.intValue() : 1;
    }

    private static String text(Object value) {
        return value == null ? null : value.toString();
    }

    private static String actor(String login) {
        if (login == null || login.isBlank()) return "SYSTEM";
        return login.length() > 60 ? login.substring(0, 60) : login;
    }

    private static void put(Map<String, Object> m, String key, Object value) {
        if (value != null) m.put(key, value);
    }
}
