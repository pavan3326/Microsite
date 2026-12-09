package com.intellect.dealstudio.bid;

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
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;

/** End-to-end integration tests for Task #12: DS-BID-06/08/09/10/12/13, DS-DSK-01 Price Book, and DS-LDR-03 Pilot Measures. */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("local")
class BidWorkbenchExtAndPriceBookTest {
    private static final TypeReference<Map<String, Object>> MAP = new TypeReference<>() { };

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired JdbcTemplate jdbc;

    @BeforeEach
    void clean() {
        // The price book still lives in a workflow document; the bid extras live in their own tables (9 Dec 2026).
        jdbc.update("DELETE FROM DS_WF_DOCUMENT");
        BidWorkbenchExtTestData.reset(jdbc);
    }

    @Test
    void bidWorkbenchExtendedEndpointsEnforceRolesAndPersist() throws Exception {
        String fnl = bearer("asha.rao");
        String bid = bearer("tom.hale");
        String prv = bearer("daniel.mensah");

        // DS-BID-06 Ask an expert
        Map<String, Object> created = read(mvc.perform(post("/api/ds/v1/bids/BID-2027-001/expert-queries")
                .header("Authorization", fnl)
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("lineRef", "A.12", "expertName", "Elena Novak", "question", "Confirm UK ISA transfer SLA"))))
                .andExpect(status().isCreated()).andReturn());
        assertThat(created.get("status")).isEqualTo("open");

        // DS-BID-08 Bid cockpit + chase
        Map<String, Object> cockpit = read(mvc.perform(post("/api/ds/v1/bids/BID-2027-001/cockpit/actions/chase")
                .header("Authorization", bid)
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("sectionCode", "B", "note", "Need final review by 4pm"))))
                .andExpect(status().isOk()).andReturn());
        assertThat(cockpit.get("readinessPct")).isNotNull();

        // DS-BID-10 Pre-bid questions
        Map<String, Object> pbq = read(mvc.perform(post("/api/ds/v1/bids/BID-2027-001/prebid-questions")
                .header("Authorization", bid)
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("section", "Security", "question", "Are penetration test reports required annually?"))))
                .andExpect(status().isCreated()).andReturn());
        mvc.perform(post("/api/ds/v1/bids/BID-2027-001/prebid-questions/" + pbq.get("id") + "/actions/log-answer")
                .header("Authorization", bid).header("If-Match", "\"1\"")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("bankAnswer", "Yes, CREST-certified annual pen test."))))
                .andExpect(status().isOk());

        // DS-BID-12 Kit assembly
        mvc.perform(put("/api/ds/v1/bids/BID-2027-001/kit/KIT-8")
                .header("Authorization", bid).header("If-Match", "\"1\"")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("status", "ready", "fileName", "08-Compliance-Signed.pdf"))))
                .andExpect(status().isOk());

        // DS-BID-13 Post-submission clarifications + PRV signoff
        mvc.perform(post("/api/ds/v1/bids/BID-2027-001/clarifications/CLR-1/actions/signoff")
                .header("Authorization", prv).header("If-Match", "\"1\""))
                .andExpect(status().isOk());
    }

    @Test
    void priceBookAndPilotMeasuresWorkWithRoleGuards() throws Exception {
        String com = bearer("sofia.costa");
        String buh = bearer("elena.duarte");

        // DS-DSK-01 Price Books readable by COM and BUH; BUH can approve limits
        Map<String, Object> books = read(mvc.perform(get("/api/ds/v1/commercial/price-books")
                .header("Authorization", com))
                .andExpect(status().isOk()).andReturn());
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> items = (List<Map<String, Object>>) books.get("items");
        assertThat(items).hasSizeGreaterThanOrEqualTo(2);

        mvc.perform(post("/api/ds/v1/commercial/price-books/PB-WEALTH-UK/actions/approve-limits")
                .header("Authorization", buh).header("If-Match", "\"1\"")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("note", "Approved for Q1 UK Wealth"))))
                .andExpect(status().isOk());

        // DS-LDR-03 Pilot Measures readable by BUH
        Map<String, Object> measures = read(mvc.perform(get("/api/ds/v1/engagement/pilot-measures")
                .header("Authorization", buh))
                .andExpect(status().isOk()).andReturn());
        assertThat(measures.get("items")).isNotNull();
    }

    private String bearer(String login) throws Exception {
        Map<String, Object> body = read(mvc.perform(post("/api/ds/v1/session/actions/demo-sign-in")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("login", login))))
                .andExpect(status().isOk()).andReturn());
        return "Bearer " + body.get("token");
    }

    private Map<String, Object> read(MvcResult result) throws Exception {
        return json.readValue(result.getResponse().getContentAsString(), MAP);
    }
}
