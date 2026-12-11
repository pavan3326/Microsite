package com.intellect.dealstudio.audit;

import java.util.Map;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;

/**
 * Writes the audit trail. The table is insert-only (a trigger refuses update and delete).
 * A change is audited inside the change's own transaction, so the two stand or fall together.
 * A refusal is audited in its own transaction, so it is kept even though the request fails.
 */
@Service
public class AuditService {

    private final JdbcClient jdbc;
    private final ObjectMapper json;

    public AuditService(JdbcClient jdbc, ObjectMapper json) {
        this.jdbc = jdbc;
        this.json = json;
    }

    public record Entry(String actorLogin, String action, String entityType, String entityId,
                        String buCode, String scopeType, String scopeValue, Map<String, ?> detail) {
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public void record(Entry e) {
        insert(e);
    }

    /** For refusals: called after the request's transaction is over, so it commits on its own. */
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void recordRefusal(Entry e) {
        insert(e);
    }

    private void insert(Entry e) {
        jdbc.sql("""
                INSERT INTO DS_AUD_EVENT (ACTOR_LOGIN, ACTOR_KIND, ACTION, ENTITY_TYPE, ENTITY_ID, BU_CODE, SCOPE_TYPE,
                                          SCOPE_VALUE, DETAIL_JSON)
                VALUES (:actor, :kind, :action, :type, :id, :bu, :st, :sv, :detail)""")
                .param("actor", e.actorLogin()).param("action", e.action())
                .param("kind", kind(e.actorLogin()))
                .param("type", e.entityType()).param("id", e.entityId())
                .param("bu", e.buCode()).param("st", e.scopeType()).param("sv", e.scopeValue())
                .param("detail", toJson(e.detail()))
                .update();
    }

    /** "system:..." is automation, "guest:..." a buying-team guest in a room (V150), anyone else our staff. */
    private static String kind(String actor) {
        if (actor != null && actor.startsWith("system:")) {
            return "SYSTEM";
        }
        return actor != null && actor.startsWith("guest:") ? "GUEST" : "STAFF";
    }

    private String toJson(Object o) {
        try {
            return json.writeValueAsString(o == null ? Map.of() : o);
        } catch (JsonProcessingException ex) {
            throw new IllegalStateException("Audit detail could not be written as JSON", ex);
        }
    }
}
