package com.intellect.dealstudio.signals;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import java.util.ArrayList;
import java.util.List;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.transaction.annotation.Transactional;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

/**
 * DEF-002 (11-Dec-2026): GET /leadership/portfolio-health returned 500 because its "attention needed" query named
 * OUTCOME_TYPE, OWNER_NAME and DUE_DATE, which DS_ENG_OUTCOME (V246) does not have. With the V246 seed (two open,
 * client-shareable outcomes on ENG-AH-002) the endpoint must answer 200 and carry those outcomes under the JSON keys
 * leadership-pipeline.page.ts reads: id, kind, title, owner, dueDate.
 */
@SpringBootTest(properties = "dealstudio.business-date=2027-01-11")
@AutoConfigureMockMvc
@Transactional
class LeadershipPortfolioHealthApiTest {

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;

    @Test
    void portfolioHealthAnswers200WithTheSeededOpenOutcomesUnderTheUiKeys() throws Exception {
        MvcResult r = mvc.perform(get("/api/ds/v1/leadership/portfolio-health")
                .header("Authorization", "Bearer " + staff("elena.duarte"))).andReturn();
        assertThat(r.getResponse().getStatus()).as(r.getResponse().getContentAsString()).isEqualTo(200);
        JsonNode body = json.readTree(r.getResponse().getContentAsString());

        assertThat(body.has("kpis")).isTrue();
        assertThat(body.has("pursuitHealth")).isTrue();
        assertThat(body.has("teamAllocation")).isTrue();

        List<JsonNode> outcomes = new ArrayList<>();
        body.get("attentionNeeded").forEach(n -> {
            if (n.get("id").asText().startsWith("OUT-")) outcomes.add(n);
        });
        assertThat(outcomes).hasSizeGreaterThanOrEqualTo(2);
        for (JsonNode o : outcomes) {
            assertThat(o.fieldNames()).toIterable().contains("id", "kind", "title", "owner", "dueDate");
        }
        // Ordered by DUE_AT: the 16 Dec residency action comes before the 17 Dec Consumer Duty question.
        assertThat(outcomes.get(0).get("kind").asText()).isEqualTo("ACTION");
        assertThat(outcomes.get(0).get("owner").asText()).isEqualTo("li.wei");
        assertThat(outcomes.get(0).get("title").asText()).contains("UK cloud residency");
        assertThat(outcomes.get(0).get("dueDate").asText()).startsWith("2026-12-16");
        assertThat(outcomes.get(1).get("kind").asText()).isEqualTo("QUESTION");
        assertThat(outcomes.get(1).get("owner").asText()).isEqualTo("asha.rao");
    }

    private String staff(String login) throws Exception {
        MvcResult r = mvc.perform(post("/api/ds/v1/session/actions/demo-sign-in")
                .contentType(MediaType.APPLICATION_JSON).content("{\"login\":\"" + login + "\"}")).andReturn();
        assertThat(r.getResponse().getStatus()).as("staff sign-in for " + login).isEqualTo(200);
        return json.readTree(r.getResponse().getContentAsString()).get("token").asText();
    }
}
