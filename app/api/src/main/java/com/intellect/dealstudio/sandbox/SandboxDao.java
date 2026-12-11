package com.intellect.dealstudio.sandbox;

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
 * Relational persistence for sandbox provisioning requests and Day-0 readiness checks (V242).
 *
 * <p>Replaces the single-document JSON blob ("sandbox") in DS_WF_DOCUMENT with per-record row locking
 * ({@code FOR UPDATE}) and optimistic concurrency checks ({@code VERSION_NO}).
 */
@Repository
public class SandboxDao {

    private static final TypeReference<List<String>> STRING_LIST_TYPE = new TypeReference<>() { };

    private final JdbcClient jdbc;
    private final ObjectMapper json;

    public SandboxDao(JdbcClient jdbc, ObjectMapper json) {
        this.jdbc = jdbc;
        this.json = json;
    }

    public List<Map<String, Object>> requests() {
        List<Map<String, Object>> rows = jdbc.sql("SELECT * FROM DS_SBX_REQUEST ORDER BY REQUEST_NO DESC")
                .query((rs, n) -> requestBaseRow(rs))
                .list();
        return hydrateRequests(rows);
    }

    public List<Map<String, Object>> requestsByRoomIds(Collection<String> roomIds) {
        if (roomIds == null || roomIds.isEmpty()) return List.of();
        List<Map<String, Object>> rows = jdbc.sql("""
                SELECT * FROM DS_SBX_REQUEST
                 WHERE ROOM_ID IN (:roomIds)
                 ORDER BY REQUEST_NO DESC""")
                .param("roomIds", roomIds)
                .query((rs, n) -> requestBaseRow(rs))
                .list();
        return hydrateRequests(rows);
    }

    public long requestCount() {
        Long count = jdbc.sql("SELECT COUNT(*) FROM DS_SBX_REQUEST").query(Long.class).single();
        return count == null ? 0L : count;
    }

    public Optional<Map<String, Object>> lockRequest(String requestId) {
        Optional<Map<String, Object>> base = jdbc.sql("SELECT * FROM DS_SBX_REQUEST WHERE REQUEST_ID = :id FOR UPDATE")
                .param("id", requestId)
                .query((rs, n) -> requestBaseRow(rs))
                .optional();
        if (base.isEmpty()) return Optional.empty();
        Map<String, Object> row = base.get();
        row.put("readiness", readinessChecks(requestId));
        return Optional.of(row);
    }

    public void insertRequest(Map<String, Object> request, String actorLogin) {
        jdbc.sql("""
                INSERT INTO DS_SBX_REQUEST (
                    REQUEST_ID, VERSION_NO, ROOM_ID, ROOM_NAME, SELECTED_FEATURES_JSON, REGION,
                    REQUESTED_DAYS, ENTITIES_JSON, SHARED_MULTI_ENTITY, DAY0_TARGET, NOTES,
                    STATUS, REQUESTED_BY, REQUESTED_AT, EXPIRES_AT, LIFECYCLE_NOTE, INTERNAL_ONLY,
                    CREATED_BY
                ) VALUES (
                    :id, :version, :roomId, :roomName, :selectedFeaturesJson, :region,
                    :requestedDays, :entitiesJson, :sharedMultiEntity, :day0Target, :notes,
                    :status, :requestedBy, :requestedAt, :expiresAt, :lifecycleNote, :internalOnly,
                    :actor
                )""")
                .param("id", request.get("id"))
                .param("version", toInt(request.get("version"), 1))
                .param("roomId", text(request.get("roomId")))
                .param("roomName", text(request.get("roomName")))
                .param("selectedFeaturesJson", encode(request.get("selectedFeatures")))
                .param("region", text(request.get("region")))
                .param("requestedDays", toInt(request.get("requestedDays"), 1))
                .param("entitiesJson", encode(request.get("entities")))
                .param("sharedMultiEntity", Boolean.TRUE.equals(request.get("sharedMultiEntity")) ? 1 : 0)
                .param("day0Target", text(request.get("day0Target")))
                .param("notes", text(request.get("notes")))
                .param("status", text(request.get("status")))
                .param("requestedBy", text(request.get("requestedBy")))
                .param("requestedAt", utc(request.get("requestedAt")))
                .param("expiresAt", utc(request.get("expiresAt")))
                .param("lifecycleNote", text(request.get("lifecycleNote")))
                .param("internalOnly", Boolean.FALSE.equals(request.get("internalOnly")) ? 0 : 1)
                .param("actor", actor(actorLogin))
                .update();
    }

    public boolean updateLifecycle(Map<String, Object> request, int expectedVersion, String actorLogin) {
        return jdbc.sql("""
                UPDATE DS_SBX_REQUEST
                   SET VERSION_NO = :version,
                       STATUS = :status,
                       EXPIRES_AT = :expiresAt,
                       REQUESTED_DAYS = :requestedDays,
                       LIFECYCLE_NOTE = :lifecycleNote,
                       UPDATED_BY = :actor,
                       UPDATED_AT = SYSTIMESTAMP
                 WHERE REQUEST_ID = :id AND VERSION_NO = :expected""")
                .param("version", toInt(request.get("version"), expectedVersion + 1))
                .param("status", text(request.get("status")))
                .param("expiresAt", utc(request.get("expiresAt")))
                .param("requestedDays", toInt(request.get("requestedDays"), 1))
                .param("lifecycleNote", text(request.get("lifecycleNote")))
                .param("actor", actor(actorLogin))
                .param("id", request.get("id"))
                .param("expected", expectedVersion)
                .update() == 1;
    }

    public List<Map<String, Object>> readinessChecks(String requestId) {
        return jdbc.sql("""
                SELECT * FROM DS_SBX_READINESS_CHECK
                 WHERE REQUEST_ID = :id
                 ORDER BY CHECK_ROW_ID ASC""")
                .param("id", requestId)
                .query((rs, n) -> readinessRow(rs))
                .list();
    }

    public void upsertReadinessCheck(String requestId, Map<String, Object> check) {
        jdbc.sql("DELETE FROM DS_SBX_READINESS_CHECK WHERE REQUEST_ID = :requestId AND CHECK_KEY = :checkKey")
                .param("requestId", requestId)
                .param("checkKey", text(check.get("key")))
                .update();
        jdbc.sql("""
                INSERT INTO DS_SBX_READINESS_CHECK (
                    REQUEST_ID, CHECK_KEY, CHECK_LABEL, PASSED, CHECKED_AT, CHECKED_BY, CHECK_NOTE
                ) VALUES (
                    :requestId, :checkKey, :checkLabel, :passed, :checkedAt, :checkedBy, :checkNote
                )""")
                .param("requestId", requestId)
                .param("checkKey", text(check.get("key")))
                .param("checkLabel", text(check.get("label")))
                .param("passed", Boolean.TRUE.equals(check.get("passed")) ? 1 : 0)
                .param("checkedAt", utc(check.get("checkedAt")))
                .param("checkedBy", text(check.get("checkedBy")))
                .param("checkNote", text(check.get("note")))
                .update();
    }

    // ------------------------------------------------------------------ Hydration & Row Mappers

    private List<Map<String, Object>> hydrateRequests(List<Map<String, Object>> rows) {
        if (rows.isEmpty()) return rows;
        List<String> ids = rows.stream().map(r -> String.valueOf(r.get("id"))).toList();
        Map<String, List<Map<String, Object>>> readinessByRequest = new LinkedHashMap<>();
        jdbc.sql("""
                SELECT * FROM DS_SBX_READINESS_CHECK
                 WHERE REQUEST_ID IN (:ids)
                 ORDER BY CHECK_ROW_ID ASC""")
                .param("ids", ids)
                .query((rs, n) -> Map.entry(rs.getString("REQUEST_ID"), readinessRow(rs)))
                .list()
                .forEach(e -> readinessByRequest.computeIfAbsent(e.getKey(), k -> new ArrayList<>()).add(e.getValue()));

        for (Map<String, Object> row : rows) {
            String id = String.valueOf(row.get("id"));
            row.put("readiness", readinessByRequest.getOrDefault(id, List.of()));
        }
        return rows;
    }

    private Map<String, Object> requestBaseRow(ResultSet rs) throws SQLException {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", rs.getString("REQUEST_ID"));
        m.put("version", rs.getInt("VERSION_NO"));
        m.put("roomId", rs.getString("ROOM_ID"));
        m.put("roomName", rs.getString("ROOM_NAME"));
        m.put("selectedFeatures", decode(rs.getString("SELECTED_FEATURES_JSON"), STRING_LIST_TYPE, List.of()));
        m.put("region", rs.getString("REGION"));
        m.put("requestedDays", rs.getInt("REQUESTED_DAYS"));
        m.put("entities", decode(rs.getString("ENTITIES_JSON"), STRING_LIST_TYPE, List.of()));
        m.put("sharedMultiEntity", rs.getInt("SHARED_MULTI_ENTITY") == 1);
        put(m, "day0Target", rs.getString("DAY0_TARGET"));
        put(m, "notes", rs.getString("NOTES"));
        m.put("status", rs.getString("STATUS"));
        m.put("requestedBy", rs.getString("REQUESTED_BY"));
        m.put("requestedAt", iso(rs, "REQUESTED_AT"));
        m.put("expiresAt", iso(rs, "EXPIRES_AT"));
        put(m, "lifecycleNote", rs.getString("LIFECYCLE_NOTE"));
        m.put("readiness", List.of());
        m.put("internalOnly", rs.getInt("INTERNAL_ONLY") == 1);
        return m;
    }

    private static Map<String, Object> readinessRow(ResultSet rs) throws SQLException {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("key", rs.getString("CHECK_KEY"));
        m.put("label", rs.getString("CHECK_LABEL"));
        m.put("passed", rs.getInt("PASSED") == 1);
        m.put("checkedAt", iso(rs, "CHECKED_AT"));
        m.put("checkedBy", rs.getString("CHECKED_BY"));
        put(m, "note", rs.getString("CHECK_NOTE"));
        return m;
    }

    // ------------------------------------------------------------------ Helpers

    private String encode(Object value) {
        try {
            return json.writeValueAsString(value);
        } catch (Exception e) {
            throw new IllegalStateException("Could not encode sandbox JSON payload", e);
        }
    }

    private <T> T decode(String raw, TypeReference<T> type, T fallback) {
        if (raw == null || raw.isBlank()) return fallback;
        try {
            return json.readValue(raw, type);
        } catch (Exception e) {
            throw new IllegalStateException("Could not decode sandbox JSON payload", e);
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

    private static int toInt(Object value, int fallback) {
        return value instanceof Number n ? n.intValue() : fallback;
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
