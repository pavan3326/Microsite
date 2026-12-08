package com.intellect.dealstudio.jobs;

import java.util.Map;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;

/**
 * The transactional outbox. An event is written in the same transaction as the change that raised it; a relay
 * (not built yet) delivers undelivered rows and marks them. Event names come from the scope's event master.
 */
@Service
public class OutboxService {

    private final JdbcClient jdbc;
    private final ObjectMapper json;

    public OutboxService(JdbcClient jdbc, ObjectMapper json) {
        this.jdbc = jdbc;
        this.json = json;
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public void publish(String eventName, String aggregateType, String aggregateId, Map<String, ?> payload) {
        String body;
        try {
            body = json.writeValueAsString(payload);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Outbox payload could not be written as JSON", e);
        }
        jdbc.sql("""
                INSERT INTO DS_JOB_OUTBOX (EVENT_NAME, AGGREGATE_TYPE, AGGREGATE_ID, PAYLOAD_JSON)
                VALUES (:e, :t, :id, :p)""")
                .param("e", eventName).param("t", aggregateType).param("id", aggregateId).param("p", body)
                .update();
    }
}
