package com.intellect.dealstudio.bid;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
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
import com.intellect.dealstudio.bid.BidWorkbenchExtDao.PersonRef;

/**
 * The bid workbench extras tables (9 Dec 2026 move off the JSON document): demo rows, person resolution, and
 * writes made through the service that read back through a fresh DAO.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("local")
class BidWorkbenchExtDaoTest {
    private static final TypeReference<Map<String, Object>> MAP = new TypeReference<>() { };

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired JdbcTemplate jdbc;
    @Autowired JdbcClient client;
    @Autowired BidWorkbenchExtDao dao;

    @BeforeEach
    void reset() {
        BidWorkbenchExtTestData.reset(jdbc);
    }

    @Test
    void demoRowsBelongToTheDemoBid() {
        long bidId = dao.bid("BID-2027-001").orElseThrow().bidId();
        assertThat(dao.sections(bidId)).extracting(BidWorkbenchExtDao.CockpitSection::code).containsExactly("A", "B", "C", "D");
        assertThat(dao.kitParts(bidId)).hasSize(8);
        assertThat(dao.kitParts(bidId).get(3).owner()).isEqualTo("Vikram Desai");
        assertThat(dao.kitParts(bidId).get(7).fileName()).isNull();
        assertThat(dao.expertQueries(bidId)).singleElement()
                .satisfies(q -> {
                    assertThat(q.ref()).isEqualTo("EXP-101");
                    assertThat(q.expertName()).isEqualTo("Elena Novak (Product Library)");
                    assertThat(q.askedBy()).isEqualTo("Asha Rao");
                });
        assertThat(dao.clarifications(bidId).get(0).changesPromise()).isTrue();
        assertThat(dao.sizing(bidId, false).orElseThrow().updatedBy()).isEqualTo("Vikram Desai");
        assertThat(dao.technical(bidId, false).orElseThrow().updatedBy()).isEqualTo("Li Wei");
        // Demo people are stored by id, everyone else by name.
        assertThat(client.sql("SELECT COUNT(*) FROM DS_BIDX_KIT_PART WHERE OWNER_ID IS NOT NULL").query(Long.class).single()).isEqualTo(6L);
        assertThat(client.sql("SELECT COUNT(*) FROM DS_BIDX_KIT_PART WHERE OWNER_NAME IS NOT NULL").query(Long.class).single()).isEqualTo(2L);
        assertThat(dao.bid("BID-1999-999")).isEmpty();
    }

    @Test
    void namesResolveToUsersAndReadBackAsWritten() {
        long asha = client.sql("SELECT USER_ID FROM DS_IAM_USER WHERE LOGIN = 'asha.rao'").query(Long.class).single();
        assertThat(dao.person("Asha Rao")).isEqualTo(new PersonRef(asha, null));
        assertThat(dao.person("asha.rao")).isEqualTo(new PersonRef(asha, "asha.rao"));
        assertThat(dao.person("Someone Else")).isEqualTo(new PersonRef(null, "Someone Else"));

        long bidId = dao.bid("BID-2027-001").orElseThrow().bidId();
        Instant at = Instant.now().truncatedTo(ChronoUnit.MICROS);
        dao.lockWorkbench(bidId, "test");
        long id = dao.addExpertQuery(bidId, "C.02", dao.person("asha.rao"), "Who owns this?", new PersonRef(asha, null), at, "test");
        var q = dao.expertQuery(id).orElseThrow();
        assertThat(q.ref()).isEqualTo("EXP-102");
        assertThat(q.expertName()).isEqualTo("asha.rao");
        assertThat(q.askedAt()).isEqualTo(at);
        dao.answerExpertQuery(id, q.version(), "Asha does.", new PersonRef(asha, null), at, true, "test");
        var answered = dao.expertQuery(id).orElseThrow();
        assertThat(answered.version()).isEqualTo(2);
        assertThat(answered.status()).isEqualTo("answered");
        assertThat(answered.answeredBy()).isEqualTo("Asha Rao");
        assertThat(answered.promoteToLibrary()).isTrue();
        // Newest first, as the screen lists them.
        assertThat(dao.expertQueries(bidId).get(0).ref()).isEqualTo("EXP-102");
    }

    @Test
    void writesThroughTheServicePersist() throws Exception {
        String bid = bearer("tom.hale");
        mvc.perform(put("/api/ds/v1/bids/BID-2027-001/kit/KIT-8")
                .header("Authorization", bid).header("If-Match", "\"1\"")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("status", "ready", "fileName", "08-Compliance-Signed.pdf"))))
                .andExpect(status().isOk());
        mvc.perform(post("/api/ds/v1/bids/BID-2027-001/clarifications")
                .header("Authorization", bid)
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("question", "Confirm the archive period."))))
                .andExpect(status().isCreated());
        String sizing = bearer("kenji.sato");
        mvc.perform(put("/api/ds/v1/bids/BID-2027-001/deliverables/sizing")
                .header("Authorization", sizing).header("If-Match", "\"1\"")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("concurrentUsers", 1200, "peakTps", 300, "storageTb", 10))))
                .andExpect(status().isOk());

        // Read back with plain queries, not through the service or its DAO.
        Map<String, Object> kit = client.sql("""
                SELECT k.STATUS, k.FILE_NAME, k.VERSION_NO, u.LOGIN FROM DS_BIDX_KIT_PART k
                  JOIN DS_IAM_USER u ON u.USER_ID = k.UPDATED_BY_ID
                  JOIN DS_BID_BID b ON b.BID_ID = k.BID_ID
                 WHERE b.BID_REF = 'BID-2027-001' AND k.PART_REF = 'KIT-8'""").query().singleRow();
        assertThat(kit).containsEntry("STATUS", "ready").containsEntry("FILE_NAME", "08-Compliance-Signed.pdf")
                .containsEntry("LOGIN", "tom.hale");
        assertThat(((Number) kit.get("VERSION_NO")).intValue()).isEqualTo(2);
        Map<String, Object> clr = client.sql("""
                SELECT c.LINE_REF, c.STATUS, u.LOGIN FROM DS_BIDX_CLARIFICATION c
                  JOIN DS_IAM_USER u ON u.USER_ID = c.LOGGED_BY_ID WHERE c.CLARIFICATION_REF = 'CLR-2'""").query().singleRow();
        assertThat(clr).containsEntry("LINE_REF", "General").containsEntry("STATUS", "open").containsEntry("LOGIN", "tom.hale");
        Map<String, Object> siz = client.sql("SELECT CONCURRENT_USERS, EST_MONTHLY_INFRA_GBP, RECOMMENDED_TIER, UPDATED_BY_NAME FROM DS_BIDX_SIZING")
                .query().singleRow();
        assertThat(((Number) siz.get("CONCURRENT_USERS")).intValue()).isEqualTo(1200);
        assertThat(((Number) siz.get("EST_MONTHLY_INFRA_GBP")).intValue()).isEqualTo(14400);
        assertThat(siz).containsEntry("RECOMMENDED_TIER", "Enterprise Active-Active HA").containsEntry("UPDATED_BY_NAME", null);
        // The area no longer writes a workflow document.
        assertThat(client.sql("SELECT COUNT(*) FROM DS_WF_DOCUMENT WHERE DOC_NAME = 'bid-workbench-ext'").query(Long.class).single()).isZero();
    }

    private String bearer(String login) throws Exception {
        String body = mvc.perform(post("/api/ds/v1/session/actions/demo-sign-in")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("login", login))))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return "Bearer " + json.readValue(body, MAP).get("token");
    }
}
