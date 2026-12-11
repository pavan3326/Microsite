package com.intellect.dealstudio.commercial;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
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
 * Verifies relational persistence (V222) for commercial proposals, versions, discount requests, redlines, and price
 * books, including per-record optimistic locking, zero WorkflowStore document writes, and leadership reconciliation.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("local")
class CommercialDaoTest {
    private static final TypeReference<Map<String, Object>> MAP = new TypeReference<>() { };

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired JdbcTemplate jdbc;
    @Autowired JdbcClient client;
    @Autowired CommercialDao dao;

    @BeforeEach
    void reset() {
        jdbc.update("DELETE FROM DS_WF_RETRY");
        jdbc.update("DELETE FROM DS_WF_DOCUMENT WHERE DOC_NAME IN ('commercial', 'commercial-price-books')");
        CommercialTestData.reset(jdbc);
    }

    @Test
    void seededPriceBooksPersistAndEnforceOptimisticLocking() throws Exception {
        assertThat(dao.priceBooks()).hasSize(2);
        assertThat(dao.hasApprovedPriceBook("iGCB / Wealth")).isTrue();
        assertThat(dao.hasApprovedPriceBook("Unknown Line")).isFalse();

        String buh = bearer("elena.duarte");
        String com = bearer("sofia.costa");

        // Approve limits at version 1 -> bumps to version 2
        mvc.perform(post("/api/ds/v1/commercial/price-books/PB-WEALTH-UK/actions/approve-limits")
                .header("Authorization", buh).header("If-Match", "\"1\"")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("note", "Approved for Q1"))))
                .andExpect(status().isOk());

        // Stale version 1 must be rejected with 412 Precondition Failed
        mvc.perform(post("/api/ds/v1/commercial/price-books/PB-WEALTH-UK/actions/approve-limits")
                .header("Authorization", buh).header("If-Match", "\"1\"")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("note", "Stale attempt"))))
                .andExpect(status().isPreconditionFailed());

        // Direct SQL verification
        Map<String, Object> row = client.sql("""
                SELECT VERSION_NO, LIMITS_STATUS, APPROVED_BY_NAME, APPROVAL_NOTE
                  FROM DS_COM_PRICE_BOOK WHERE BOOK_ID = 'PB-WEALTH-UK'""").query().singleRow();
        assertThat(((Number) row.get("VERSION_NO")).intValue()).isEqualTo(2);
        assertThat(row.get("LIMITS_STATUS")).isEqualTo("approved");
        assertThat(row.get("APPROVED_BY_NAME")).isEqualTo("Elena Duarte");
        assertThat(row.get("APPROVAL_NOTE")).isEqualTo("Approved for Q1");

        // Verify PB-CORP-UK remained untouched at version 1 (per-record locking)
        int corpVersion = client.sql("SELECT VERSION_NO FROM DS_COM_PRICE_BOOK WHERE BOOK_ID = 'PB-CORP-UK'")
                .query(Integer.class).single();
        assertThat(corpVersion).isEqualTo(1);

        // Verify no DS_WF_DOCUMENT rows were created
        assertThat(client.sql("SELECT COUNT(*) FROM DS_WF_DOCUMENT WHERE DOC_NAME IN ('commercial', 'commercial-price-books')")
                .query(Long.class).single()).isZero();
        assertThat(com).isNotBlank();
    }

    @Test
    @SuppressWarnings("unchecked")
    void proposalLifecycleDiscountRedlineAndPipelineReconciliationPersistInRelationalTables() throws Exception {
        String com = bearer("sofia.costa");
        String buh = bearer("elena.duarte");
        String leg = bearer("clara.novak");

        Map<String, Object> createBody = Map.of(
                "roomId", "RM-AH-2027",
                "roomName", "Ashcombe & Hale Private Bank",
                "currency", "GBP",
                "features", List.of(
                        Map.of("id", "F-CORE", "name", "Core Wealth Platform", "kind", "platform", "weeks", 8, "price", 0),
                        Map.of("id", "O-SUIT", "name", "Suitability Engine", "kind", "optional", "weeks", 4, "price", 18000)),
                "infrastructure", Map.of(
                        "monthlyHosting", 5000,
                        "annualPlatform", 180000,
                        "implementationOnce", 60000,
                        "region", "UK South"));

        Map<String, Object> created = read(mvc.perform(post("/api/ds/v1/commercial/proposals")
                .header("Authorization", com)
                .header("Idempotency-Key", "dao-test-prop-1")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(createBody)))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString());
        String propId = String.valueOf(created.get("id"));
        assertThat(created.get("version")).isEqualTo(1);

        // Update terms -> version 2
        mvc.perform(put("/api/ds/v1/commercial/proposals/" + propId)
                .header("Authorization", com).header("If-Match", "\"1\"")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of(
                        "validUntil", "2027-03-15",
                        "discountPct", 4,
                        "assumptions", List.of("Includes UK FCA suitability workflow.")))))
                .andExpect(status().isOk());

        // Stale update at version 1 fails with 412 Precondition Failed
        mvc.perform(put("/api/ds/v1/commercial/proposals/" + propId)
                .header("Authorization", com).header("If-Match", "\"1\"")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of(
                        "validUntil", "2027-03-20",
                        "discountPct", 3,
                        "assumptions", List.of("Stale update")))))
                .andExpect(status().isPreconditionFailed());

        // Request 10% discount -> version 3
        Map<String, Object> requested = read(mvc.perform(post("/api/ds/v1/commercial/proposals/" + propId + "/discount-requests")
                .header("Authorization", com)
                .header("If-Match", "\"2\"")
                .header("Idempotency-Key", "dao-test-disc-1")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("discountPct", 10, "reason", "Strategic multi-year anchor bank"))))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString());
        String requestId = String.valueOf(((List<Map<String, Object>>) requested.get("discounts")).get(0).get("id"));

        // Approve discount -> version 4
        mvc.perform(post("/api/ds/v1/commercial/proposals/" + propId + "/discount-requests/" + requestId + "/actions/approve")
                .header("Authorization", buh)
                .header("If-Match", "\"3\"")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("note", "Within BU margin floor."))))
                .andExpect(status().isOk());

        // Add legal redline -> version 5
        mvc.perform(post("/api/ds/v1/commercial/proposals/" + propId + "/redlines")
                .header("Authorization", leg)
                .header("If-Match", "\"4\"")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of(
                        "clause", "Liability Cap",
                        "original", "12 months fees",
                        "proposed", "18 months fees",
                        "rationale", "Standard UK private bank requirement"))))
                .andExpect(status().isCreated());

        // Verify all 4 proposal-related tables via direct SQL
        Map<String, Object> propRow = client.sql("""
                SELECT VERSION_NO, STATUS, DISCOUNT_PCT, ROOM_ID FROM DS_COM_PROPOSAL WHERE PROPOSAL_ID = :id""")
                .param("id", propId).query().singleRow();
        assertThat(((Number) propRow.get("VERSION_NO")).intValue()).isEqualTo(5);
        assertThat(propRow.get("STATUS")).isEqualTo("draft");
        assertThat(((Number) propRow.get("DISCOUNT_PCT")).doubleValue()).isEqualTo(10.0);
        assertThat(propRow.get("ROOM_ID")).isEqualTo("RM-AH-2027");

        assertThat(client.sql("SELECT COUNT(*) FROM DS_COM_PROPOSAL_VERSION WHERE PROPOSAL_ID = :id")
                .param("id", propId).query(Long.class).single()).isEqualTo(4L);
        assertThat(client.sql("SELECT STATUS FROM DS_COM_DISCOUNT_REQUEST WHERE PROPOSAL_ID = :id AND REQUEST_ID = :req")
                .param("id", propId).param("req", requestId).query(String.class).single()).isEqualTo("approved");
        assertThat(client.sql("SELECT CLAUSE FROM DS_COM_REDLINE WHERE PROPOSAL_ID = :id")
                .param("id", propId).query(String.class).single()).isEqualTo("Liability Cap");

        // Verify Leadership Pipeline reconciles seamlessly from the new tables
        Map<String, Object> pipeline = read(mvc.perform(get("/api/ds/v1/engagement/leadership/pipeline")
                .header("Authorization", buh))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
        assertThat(((Number) pipeline.get("proposalCount")).intValue()).isGreaterThanOrEqualTo(1);
        List<Map<String, Object>> reconciliation = (List<Map<String, Object>>) pipeline.get("reconciliation");
        assertThat(reconciliation).anySatisfy(r -> {
            assertThat(r.get("roomId")).isEqualTo("RM-AH-2027");
            assertThat(r.get("proposalId")).isEqualTo(propId);
            assertThat(r.get("pendingDiscount")).isEqualTo(false);
        });

        // Verify Proposal Builder room reconciliation works alongside the new tables
        Map<String, Object> rooms = read(mvc.perform(get("/api/ds/v1/commercial/rooms")
                .header("Authorization", com))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
        List<Map<String, Object>> roomItems = (List<Map<String, Object>>) rooms.get("items");
        assertThat(roomItems).anySatisfy(r -> assertThat(r.get("roomId")).isEqualTo("RM-AH-2027"));

        // Verify DS_WF_DOCUMENT was never written for commercial or commercial-price-books
        assertThat(client.sql("SELECT COUNT(*) FROM DS_WF_DOCUMENT WHERE DOC_NAME IN ('commercial', 'commercial-price-books')")
                .query(Long.class).single()).isZero();
    }

    @Test
    @SuppressWarnings("unchecked")
    void executiveDiscountRefusesBuhAndAllowsFapApprovalAndRejectionWithOptimisticLocking() throws Exception {
        String com = bearer("sofia.costa");
        String buh = bearer("elena.duarte");
        String fap = bearer("jordan.lee");

        Map<String, Object> createBody = Map.of(
                "roomId", "RM-AH-2027",
                "roomName", "Ashcombe & Hale Private Bank",
                "currency", "GBP",
                "features", List.of(
                        Map.of("id", "F-CORE", "name", "Core Wealth Platform", "kind", "platform", "weeks", 8, "price", 0),
                        Map.of("id", "O-SUIT", "name", "Suitability Engine", "kind", "optional", "weeks", 4, "price", 18000)),
                "infrastructure", Map.of(
                        "monthlyHosting", 5000,
                        "annualPlatform", 180000,
                        "implementationOnce", 60000,
                        "region", "UK South"));

        Map<String, Object> created = read(mvc.perform(post("/api/ds/v1/commercial/proposals")
                .header("Authorization", com)
                .header("Idempotency-Key", "exec-disc-prop-1")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(createBody)))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString());
        String propId = String.valueOf(created.get("id"));
        double subtotal = ((Number) created.get("subtotal")).doubleValue();

        // Request 15% executive-tier discount -> version 2
        Map<String, Object> requested = read(mvc.perform(post("/api/ds/v1/commercial/proposals/" + propId + "/discount-requests")
                .header("Authorization", com)
                .header("If-Match", "\"1\"")
                .header("Idempotency-Key", "exec-disc-req-1")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("discountPct", 15, "reason", "Strategic flagship UK wealth mandate"))))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString());
        Map<String, Object> disc1 = ((List<Map<String, Object>>) requested.get("discounts")).get(0);
        String requestId = String.valueOf(disc1.get("id"));
        assertThat(disc1.get("approvalLevel")).isEqualTo("executive");

        // BUH cannot approve executive-level discount -> 403 Forbidden, state remains pending at version 2
        mvc.perform(post("/api/ds/v1/commercial/proposals/" + propId + "/discount-requests/" + requestId + "/actions/approve")
                .header("Authorization", buh)
                .header("If-Match", "\"2\"")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("note", "BUH attempting executive approval"))))
                .andExpect(status().isForbidden());

        assertThat(client.sql("SELECT STATUS FROM DS_COM_DISCOUNT_REQUEST WHERE PROPOSAL_ID = :id AND REQUEST_ID = :req")
                .param("id", propId).param("req", requestId).query(String.class).single()).isEqualTo("pending");
        assertThat(client.sql("SELECT VERSION_NO FROM DS_COM_PROPOSAL WHERE PROPOSAL_ID = :id")
                .param("id", propId).query(Integer.class).single()).isEqualTo(2);

        // FAP can list proposals and sees approveDiscount + marginPct
        Map<String, Object> fapList = read(mvc.perform(get("/api/ds/v1/commercial/proposals")
                .header("Authorization", fap))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
        List<Map<String, Object>> fapItems = (List<Map<String, Object>>) fapList.get("items");
        assertThat(fapItems).anySatisfy(p -> {
            assertThat(p.get("id")).isEqualTo(propId);
            assertThat(((Map<String, Object>) p.get("access")).get("approveDiscount")).isEqualTo(true);
            assertThat(p.get("marginPct")).isNotNull();
        });

        // Stale If-Match from FAP is rejected with 412 Precondition Failed
        mvc.perform(post("/api/ds/v1/commercial/proposals/" + propId + "/discount-requests/" + requestId + "/actions/approve")
                .header("Authorization", fap)
                .header("If-Match", "\"1\"")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("note", "Stale version check"))))
                .andExpect(status().isPreconditionFailed());

        // FAP approves executive discount at version 2 -> version 3
        Map<String, Object> approved = read(mvc.perform(post("/api/ds/v1/commercial/proposals/" + propId + "/discount-requests/" + requestId + "/actions/approve")
                .header("Authorization", fap)
                .header("If-Match", "\"2\"")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("note", "Approved under strategic UK wealth mandate."))))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
        assertThat(approved.get("version")).isEqualTo(3);
        assertThat(approved.get("status")).isEqualTo("draft");
        assertThat(((Number) approved.get("discountPct")).doubleValue()).isEqualTo(15.0);

        // Direct SQL verification of DS_COM_DISCOUNT_REQUEST, DS_COM_PROPOSAL, and DS_COM_PROPOSAL_VERSION
        Map<String, Object> discRow = client.sql("""
                SELECT STATUS, APPROVAL_LEVEL, DECISION_BY, DECISION_NOTE, VERSION_NO
                  FROM DS_COM_DISCOUNT_REQUEST WHERE PROPOSAL_ID = :id AND REQUEST_ID = :req""")
                .param("id", propId).param("req", requestId).query().singleRow();
        assertThat(discRow.get("STATUS")).isEqualTo("approved");
        assertThat(discRow.get("APPROVAL_LEVEL")).isEqualTo("executive");
        assertThat(discRow.get("DECISION_BY")).isEqualTo("Jordan Lee");
        assertThat(discRow.get("DECISION_NOTE")).isEqualTo("Approved under strategic UK wealth mandate.");
        assertThat(((Number) discRow.get("VERSION_NO")).intValue()).isEqualTo(2);

        Map<String, Object> propRow = client.sql("""
                SELECT VERSION_NO, STATUS, DISCOUNT_PCT, YEAR_ONE_TOTAL
                  FROM DS_COM_PROPOSAL WHERE PROPOSAL_ID = :id""")
                .param("id", propId).query().singleRow();
        assertThat(((Number) propRow.get("VERSION_NO")).intValue()).isEqualTo(3);
        assertThat(propRow.get("STATUS")).isEqualTo("draft");
        assertThat(((Number) propRow.get("DISCOUNT_PCT")).doubleValue()).isEqualTo(15.0);
        assertThat(((Number) propRow.get("YEAR_ONE_TOTAL")).doubleValue()).isEqualTo(subtotal * 0.85);

        Map<String, Object> verRow = client.sql("""
                SELECT VERSION_NUMBER, CREATED_BY_NAME, REASON, DISCOUNT_PCT
                  FROM DS_COM_PROPOSAL_VERSION WHERE PROPOSAL_ID = :id AND VERSION_NUMBER = 3""")
                .param("id", propId).query().singleRow();
        assertThat(verRow.get("CREATED_BY_NAME")).isEqualTo("Jordan Lee");
        assertThat(verRow.get("REASON")).isEqualTo("Discount approve · 15%");
        assertThat(((Number) verRow.get("DISCOUNT_PCT")).doubleValue()).isEqualTo(15.0);

        // Request a second executive discount (16%) -> version 4, then FAP rejects -> version 5
        Map<String, Object> requested2 = read(mvc.perform(post("/api/ds/v1/commercial/proposals/" + propId + "/discount-requests")
                .header("Authorization", com)
                .header("If-Match", "\"3\"")
                .header("Idempotency-Key", "exec-disc-req-2")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("discountPct", 16, "reason", "Additional procurement concession"))))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString());
        String requestId2 = String.valueOf(((List<Map<String, Object>>) requested2.get("discounts")).get(1).get("id"));

        mvc.perform(post("/api/ds/v1/commercial/proposals/" + propId + "/discount-requests/" + requestId2 + "/actions/reject")
                .header("Authorization", fap)
                .header("If-Match", "\"4\"")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("note", "Hold at 15% strategic floor."))))
                .andExpect(status().isOk());

        assertThat(client.sql("SELECT STATUS FROM DS_COM_DISCOUNT_REQUEST WHERE PROPOSAL_ID = :id AND REQUEST_ID = :req")
                .param("id", propId).param("req", requestId2).query(String.class).single()).isEqualTo("rejected");
        assertThat(client.sql("SELECT DISCOUNT_PCT FROM DS_COM_PROPOSAL WHERE PROPOSAL_ID = :id")
                .param("id", propId).query(Double.class).single()).isEqualTo(15.0);
        assertThat(client.sql("SELECT REASON FROM DS_COM_PROPOSAL_VERSION WHERE PROPOSAL_ID = :id AND VERSION_NUMBER = 5")
                .param("id", propId).query(String.class).single()).isEqualTo("Discount reject · 16%");

        // Enforce 28% margin floor even when FAP attempts to approve a pending executive discount
        Map<String, Object> requested3 = read(mvc.perform(post("/api/ds/v1/commercial/proposals/" + propId + "/discount-requests")
                .header("Authorization", com)
                .header("If-Match", "\"5\"")
                .header("Idempotency-Key", "exec-disc-req-3")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("discountPct", 17, "reason", "Deep discount for multi-year term"))))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString());
        String requestId3 = String.valueOf(((List<Map<String, Object>>) requested3.get("discounts")).get(2).get("id"));
        jdbc.update("UPDATE DS_COM_PROPOSAL SET MARGIN_PCT = 32.0 WHERE PROPOSAL_ID = ?", propId);

        mvc.perform(post("/api/ds/v1/commercial/proposals/" + propId + "/discount-requests/" + requestId3 + "/actions/approve")
                .header("Authorization", fap)
                .header("If-Match", "\"6\"")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("note", "Should fail margin floor check"))))
                .andExpect(status().isUnprocessableEntity());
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
