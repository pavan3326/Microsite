package com.intellect.dealstudio.workflow;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.intellect.dealstudio.audit.AuditService;
import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.ErrorCode;
import com.intellect.dealstudio.iam.Caller;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.*;
import java.util.function.Supplier;

/** Transactional, database-backed aggregate snapshots; no process-local source of truth. */
@Service
public class WorkflowStore {
    private final JdbcClient jdbc;
    private final ObjectMapper json;
    private final AuditService audit;

    public WorkflowStore(JdbcClient jdbc, ObjectMapper json, AuditService audit) {
        this.jdbc = jdbc;
        this.json = json;
        this.audit = audit;
    }

    @Transactional
    public Map<String, Object> read(String name, Supplier<Map<String, Object>> seed) {
        var found = jdbc.sql("SELECT BODY_JSON FROM DS_WF_DOCUMENT WHERE DOC_NAME = :name FOR UPDATE")
                .param("name", name).query(String.class).optional();
        if (found.isPresent()) return decode(found.get());
        Map<String, Object> initial = seed.get();
        jdbc.sql("INSERT INTO DS_WF_DOCUMENT(DOC_NAME, REVISION, BODY_JSON) VALUES (:name, 1, :body)")
                .param("name", name).param("body", encode(initial)).update();
        register(initial, true);
        return decode(encode(initial));
    }

    @Transactional
    public void save(String name, Map<String, Object> body) {
        int updated = jdbc.sql("UPDATE DS_WF_DOCUMENT SET BODY_JSON=:body, REVISION=REVISION+1 WHERE DOC_NAME=:name")
                .param("name", name).param("body", encode(body)).update();
        if (updated != 1) throw new IllegalStateException("Workflow aggregate was not opened: " + name);
        register(body, false);
    }

    @Transactional
    public void changed(Caller caller, String action, String type, String id, Map<String, ?> detail) {
        audit.record(new AuditService.Entry(caller.login(), action, type, id, null, null, null, detail));
        jdbc.sql("""
                INSERT INTO DS_WF_OUTBOX(EVENT_ID,ACTION,ENTITY_TYPE,ENTITY_ID,PAYLOAD_JSON)
                VALUES (:event,:action,:type,:id,:body)
                """).param("event", UUID.randomUUID().toString()).param("action", action)
                .param("type", type).param("id", id).param("body", encode(detail)).update();
        long exists = jdbc.sql("SELECT COUNT(*) FROM DS_WF_RESOURCE WHERE RESOURCE_ID=:id")
                .param("id", id).query(Long.class).single();
        if (exists > 0 && caller.userId() > 0) addTeam(id, caller.userId());
    }

    @Transactional
    public Map<String, Object> idempotent(Caller caller, String key, String operation, Object body,
                                         Supplier<Map<String, Object>> run) {
        if (key == null || key.isBlank()) throw new ApiException(ErrorCode.VAL_REQ, "Send an Idempotency-Key.", "Idempotency-Key");
        if (key.length() > 200) throw new ApiException(ErrorCode.VAL_RANGE, "The request key is too long.", "Idempotency-Key");
        // Include actor and operation; a key cannot replay another person's response.
        String id = hash(caller.login() + "|" + operation + "|" + key);
        String fingerprint = hash(encode(body));
        var kept = jdbc.sql("SELECT FINGERPRINT, RESPONSE_JSON FROM DS_WF_RETRY WHERE RETRY_ID=:id")
                .param("id", id).query((rs, n) -> Map.entry(rs.getString(1), rs.getString(2))).optional();
        if (kept.isPresent()) {
            if (!kept.get().getKey().equals(fingerprint)) {
                throw new ApiException(ErrorCode.VAL_RANGE, "This request key was used for different input.", "Idempotency-Key");
            }
            return decode(kept.get().getValue());
        }
        Map<String, Object> result = run.get();
        jdbc.sql("INSERT INTO DS_WF_RETRY(RETRY_ID,FINGERPRINT,RESPONSE_JSON) VALUES (:id,:fp,:body)")
                .param("id", id).param("fp", fingerprint).param("body", encode(result)).update();
        return result;
    }

    public Map<String, Object> fixture(String name) {
        try (var in = getClass().getResourceAsStream("/workflow-" + name + ".json")) {
            if (in == null) throw new IllegalStateException("Missing workflow fixture: " + name);
            return json.readValue(in, new TypeReference<LinkedHashMap<String, Object>>() {});
        } catch (java.io.IOException e) {
            throw new IllegalStateException("Cannot read workflow fixture " + name, e);
        }
    }

    private void register(Map<String, Object> state, boolean seeded) {
        for (String collection : List.of("rooms", "opportunities")) {
            Object values = state.get(collection);
            if (!(values instanceof Collection<?> records)) continue;
            for (Object value : records) {
                if (!(value instanceof Map<?, ?> record)) continue;
                Object rawId = record.containsKey("ref") ? record.get("ref") : record.get("id");
                if (!(rawId instanceof String id)) continue;
                if (jdbc.sql("SELECT COUNT(*) FROM DS_WF_RESOURCE WHERE RESOURCE_ID=:id")
                        .param("id", id).query(Long.class).single() > 0) continue;
                String line = Objects.toString(record.get("productLine"), "Intellect Wealth");
                line = line.toLowerCase().contains("lend") ? "EMACH_LENDING" : "EMACH_WEALTH";
                String region = Objects.toString(record.get("regionHint"), "UK");
                region = region.equals("UK") || region.equals("ME") ? region : "UK";
                jdbc.sql("""
                        INSERT INTO DS_WF_RESOURCE(RESOURCE_ID,BU_CODE,PRODUCT_LINE,REGION_CODE,OPP_TYPE)
                        VALUES (:id,'WEALTH',:line,:region,:type)
                        """).param("id", id).param("line", line).param("region", region)
                        .param("type", "new-logo".equals(record.get("engagementType")) ? "NEW_LOGO" : "EXISTING").update();
                // Demo team membership is explicit and removable, not an always-true team predicate.
                jdbc.sql("""
                        INSERT INTO DS_WF_TEAM(RESOURCE_ID,USER_ID)
                        SELECT :id,USER_ID FROM DS_IAM_USER WHERE SOURCE='DEMO' AND STATUS='ACTIVE'
                        """).param("id", id).update();
                Object owner = record.containsKey("createdBy") ? record.get("createdBy") : record.get("ownerName");
                if (owner instanceof String name) {
                    jdbc.sql("SELECT USER_ID FROM DS_IAM_USER WHERE LOGIN=:name OR DISPLAY_NAME=:name")
                            .param("name", name).query(Long.class).list().forEach(user -> addTeam(id, user));
                }
            }
        }
    }

    private void addTeam(String id, long user) {
        if (jdbc.sql("SELECT COUNT(*) FROM DS_WF_TEAM WHERE RESOURCE_ID=:id AND USER_ID=:user")
                .param("id", id).param("user", user).query(Long.class).single() == 0) {
            jdbc.sql("INSERT INTO DS_WF_TEAM(RESOURCE_ID,USER_ID) VALUES (:id,:user)")
                    .param("id", id).param("user", user).update();
        }
    }

    private String encode(Object body) {
        try { return json.writeValueAsString(body); }
        catch (java.io.IOException e) { throw new IllegalStateException("Cannot serialize workflow data", e); }
    }

    private Map<String, Object> decode(String raw) {
        try { return json.readValue(raw, new TypeReference<LinkedHashMap<String, Object>>() {}); }
        catch (java.io.IOException e) { throw new IllegalStateException("Cannot decode workflow data", e); }
    }

    private static String hash(String value) {
        try { return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8))); }
        catch (java.security.NoSuchAlgorithmException e) { throw new IllegalStateException(e); }
    }
}
