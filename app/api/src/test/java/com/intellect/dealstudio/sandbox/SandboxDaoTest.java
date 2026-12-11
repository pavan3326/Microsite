package com.intellect.dealstudio.sandbox;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;

/**
 * Verifies relational persistence (V242) for sandbox requests and Day-0 readiness checks,
 * including per-record optimistic locking across multiple sandbox environments and zero
 * WorkflowBootstrap / DS_WF_DOCUMENT writes for "sandbox".
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("local")
class SandboxDaoTest {
    private static final TypeReference<Map<String, Object>> MAP = new TypeReference<>() { };

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired JdbcTemplate jdbc;
    @Autowired JdbcClient client;
    @Autowired SandboxDao dao;

    @BeforeEach
    void reset() {
        jdbc.update("DELETE FROM DS_WF_RETRY");
        jdbc.update("DELETE FROM DS_SBX_READINESS_CHECK");
        jdbc.update("DELETE FROM DS_SBX_REQUEST");
    }

    @Test
    void workflowBootstrapDoesNotSeedSandboxDocument() {
        Long count = client.sql("SELECT COUNT(*) FROM DS_WF_DOCUMENT WHERE DOC_NAME = 'sandbox'")
                .query(Long.class).single();
        assertThat(count).isZero();
    }

    @Test
    void multipleSandboxRequestsEnforceIndependentPerRecordOptimisticLocking() throws Exception {
        String sel = bearer("sam.okafor");
        String ops = bearer("ivan.kowalski");

        Map<String, Object> first = read(mvc.perform(post("/api/ds/v1/sandbox/requests")
                .header("Authorization", sel)
                .header("Idempotency-Key", "sbx-dao-create-1")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of(
                        "roomId", "RM-AH-2027",
                        "roomName", "Ashcombe & Hale Private Bank",
                        "selectedFeatures", List.of("Core Wealth Platform", "Suitability Engine"),
                        "region", "UK South",
                        "requestedDays", 30,
                        "entities", List.of("Ashcombe UK Ltd", "Ashcombe Jersey Ltd"),
                        "day0Target", "2027-02-01",
                        "notes", "Primary UK evaluation workspace"))))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString());

        Map<String, Object> second = read(mvc.perform(post("/api/ds/v1/sandbox/requests")
                .header("Authorization", sel)
                .header("Idempotency-Key", "sbx-dao-create-2")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of(
                        "roomId", "RM-AH-2027",
                        "roomName", "Ashcombe & Hale Private Bank",
                        "selectedFeatures", List.of("Core Wealth Platform"),
                        "region", "UK West",
                        "requestedDays", 14,
                        "entities", List.of("Ashcombe UK Ltd")))))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString());

        String firstId = String.valueOf(first.get("id"));
        String secondId = String.valueOf(second.get("id"));
        assertThat(firstId).isNotEqualTo(secondId);
        assertThat(first.get("version")).isEqualTo(1);
        assertThat(first.get("sharedMultiEntity")).isEqualTo(true);
        assertThat(second.get("version")).isEqualTo(1);
        assertThat(second.get("sharedMultiEntity")).isEqualTo(false);

        // Claim first request at version 1 -> bumps first to version 2
        Map<String, Object> claimedFirst = read(mvc.perform(post("/api/ds/v1/sandbox/requests/" + firstId + "/actions/claim")
                .header("Authorization", ops)
                .header("If-Match", "\"1\"")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("note", "Picked up by UK ops"))))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
        assertThat(claimedFirst.get("version")).isEqualTo(2);
        assertThat(claimedFirst.get("status")).isEqualTo("in-progress");
        assertThat(claimedFirst.get("lifecycleNote")).isEqualTo("Picked up by UK ops");

        // Stale update on first request with If-Match "1" fails with 412 Precondition Failed
        mvc.perform(post("/api/ds/v1/sandbox/requests/" + firstId + "/actions/mark-failed")
                .header("Authorization", ops)
                .header("If-Match", "\"1\"")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("note", "Stale attempt"))))
                .andExpect(status().isPreconditionFailed());

        // Second request remained untouched at version 1 and can be claimed independently
        Map<String, Object> claimedSecond = read(mvc.perform(post("/api/ds/v1/sandbox/requests/" + secondId + "/actions/claim")
                .header("Authorization", ops)
                .header("If-Match", "\"1\"")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("note", "Parallel sandbox setup"))))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
        assertThat(claimedSecond.get("version")).isEqualTo(2);
        assertThat(claimedSecond.get("status")).isEqualTo("in-progress");

        // Direct DAO optimistic lock check rejects stale expectedVersion
        assertThat(dao.updateLifecycle(claimedFirst, 1, "ivan.kowalski")).isFalse();

        // Direct SQL check confirms both rows exist independently
        assertThat(client.sql("SELECT COUNT(*) FROM DS_SBX_REQUEST").query(Long.class).single()).isEqualTo(2L);
        assertThat(client.sql("SELECT COUNT(*) FROM DS_WF_DOCUMENT WHERE DOC_NAME = 'sandbox'")
                .query(Long.class).single()).isZero();
    }

    @Test
    @SuppressWarnings("unchecked")
    void fullLifecycleAndDay0ReadinessPersistInRelationalTables() throws Exception {
        String sel = bearer("sam.okafor");
        String ops = bearer("ivan.kowalski");
        String sbo = bearer("lucas.moreau");

        Map<String, Object> created = read(mvc.perform(post("/api/ds/v1/sandbox/requests")
                .header("Authorization", sel)
                .header("Idempotency-Key", "sbx-dao-lifecycle-1")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of(
                        "roomId", "RM-AH-2027",
                        "roomName", "Ashcombe & Hale Private Bank",
                        "selectedFeatures", List.of("Core Wealth Platform", "Portfolio Analytics"),
                        "region", "UK South",
                        "requestedDays", 30,
                        "entities", List.of("Ashcombe UK Ltd")))))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString());
        String id = String.valueOf(created.get("id"));

        // claim (v1 -> v2) -> mark-failed (v2 -> v3) -> retry (v3 -> v4)
        mvc.perform(post("/api/ds/v1/sandbox/requests/" + id + "/actions/claim")
                .header("Authorization", ops).header("If-Match", "\"1\"")
                .contentType(MediaType.APPLICATION_JSON).content("{}")).andExpect(status().isOk());
        mvc.perform(post("/api/ds/v1/sandbox/requests/" + id + "/actions/mark-failed")
                .header("Authorization", ops).header("If-Match", "\"2\"")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("note", "Synthetic pack checksum mismatch"))))
                .andExpect(status().isOk());
        mvc.perform(post("/api/ds/v1/sandbox/requests/" + id + "/actions/retry")
                .header("Authorization", ops).header("If-Match", "\"3\"")
                .contentType(MediaType.APPLICATION_JSON).content("{}")).andExpect(status().isOk());

        // Record all 5 Day-0 readiness checks (v4 -> v9), including updating one check from false -> true
        mvc.perform(post("/api/ds/v1/sandbox/requests/" + id + "/actions/day0-check")
                .header("Authorization", ops).header("If-Match", "\"4\"")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("readinessKey", "scope", "passed", false, "note", "Pending flag"))))
                .andExpect(status().isOk());

        int version = 5;
        for (String key : List.of("scope", "identity", "data", "security", "day0")) {
            Map<String, Object> step = read(mvc.perform(post("/api/ds/v1/sandbox/requests/" + id + "/actions/day0-check")
                    .header("Authorization", ops).header("If-Match", "\"" + version + "\"")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(json.writeValueAsString(Map.of("readinessKey", key, "passed", true, "note", "Verified " + key))))
                    .andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
            version++;
            assertThat(step.get("version")).isEqualTo(version);
            if ("day0".equals(key)) {
                assertThat(step.get("status")).isEqualTo("ready");
            } else {
                assertThat(step.get("status")).isEqualTo("awaiting-readiness");
            }
        }

        // Extend by 15 days (v10 -> v11), expire (v11 -> v12), reclaim (v12 -> v13)
        Map<String, Object> extended = read(mvc.perform(post("/api/ds/v1/sandbox/requests/" + id + "/actions/extend")
                .header("Authorization", ops).header("If-Match", "\"" + version + "\"")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("days", 15, "note", "Client evaluation extended"))))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
        assertThat(extended.get("requestedDays")).isEqualTo(45);
        version++;

        mvc.perform(post("/api/ds/v1/sandbox/requests/" + id + "/actions/expire")
                .header("Authorization", ops).header("If-Match", "\"" + version + "\"")
                .contentType(MediaType.APPLICATION_JSON).content("{}")).andExpect(status().isOk());
        version++;

        mvc.perform(post("/api/ds/v1/sandbox/requests/" + id + "/actions/reclaim")
                .header("Authorization", ops).header("If-Match", "\"" + version + "\"")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("note", "Reclaimed after sign-off"))))
                .andExpect(status().isOk());
        version++;

        // Verify relational tables directly via SQL
        Map<String, Object> row = client.sql("""
                SELECT VERSION_NO, STATUS, REQUESTED_DAYS, LIFECYCLE_NOTE
                  FROM DS_SBX_REQUEST WHERE REQUEST_ID = :id""")
                .param("id", id).query().singleRow();
        assertThat(((Number) row.get("VERSION_NO")).intValue()).isEqualTo(version);
        assertThat(row.get("STATUS")).isEqualTo("reclaimed");
        assertThat(((Number) row.get("REQUESTED_DAYS")).intValue()).isEqualTo(45);
        assertThat(row.get("LIFECYCLE_NOTE")).isEqualTo("Reclaimed after sign-off");

        assertThat(client.sql("SELECT COUNT(*) FROM DS_SBX_READINESS_CHECK WHERE REQUEST_ID = :id AND PASSED = 1")
                .param("id", id).query(Long.class).single()).isEqualTo(5L);

        // Verify SBO can list the hydrated record from relational tables
        Map<String, Object> listed = read(mvc.perform(get("/api/ds/v1/sandbox/requests")
                .header("Authorization", sbo))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
        List<Map<String, Object>> items = (List<Map<String, Object>>) listed.get("items");
        assertThat(items).hasSize(1);
        assertThat(items.get(0).get("id")).isEqualTo(id);
        assertThat((List<?>) items.get(0).get("readiness")).hasSize(5);

        // Confirm zero DS_WF_DOCUMENT writes for sandbox
        assertThat(client.sql("SELECT COUNT(*) FROM DS_WF_DOCUMENT WHERE DOC_NAME = 'sandbox'")
                .query(Long.class).single()).isZero();
    }

    private String bearer(String login) throws Exception {
        String body = mvc.perform(post("/api/ds/v1/session/actions/demo-sign-in")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("login", login))))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return "Bearer " + json.readValue(body, MAP).get("token");
    }

    private Map<String, Object> read(String raw) throws Exception {
        return json.readValue(raw, MAP);
    }
}
