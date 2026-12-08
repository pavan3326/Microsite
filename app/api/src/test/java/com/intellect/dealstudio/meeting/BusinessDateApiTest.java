package com.intellect.dealstudio.meeting;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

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
import com.intellect.dealstudio.jobs.OverdueActionJob;

/**
 * With the business date fixed for a demo, "overdue" is judged on that date, not the real clock: on 25 Nov 2026 the
 * kick-off action due 1 Dec is not late yet, and the overdue job raises nothing.
 */
@SpringBootTest(properties = {"dealstudio.jobs.enabled=false", "dealstudio.business-date=2026-11-25"})
@AutoConfigureMockMvc
@Transactional
class BusinessDateApiTest {

    @Autowired
    private MockMvc mvc;
    @Autowired
    private ObjectMapper json;
    @Autowired
    private OverdueActionJob overdue;

    @Test
    void overdueUsesTheBusinessDate() throws Exception {
        String token = token("daniel.mensah");
        JsonNode mine = body(mvc.perform(get("/api/ds/v1/actions/mine").header("Authorization", "Bearer " + token)).andReturn());
        JsonNode a = mine.get("items").get(0);
        assertThat(a.get("dueDate").asText()).isEqualTo("2026-12-01");
        assertThat(a.get("overdue").asBoolean()).isFalse();
        overdue.enqueue();
        assertThat(overdue.runReady()).isZero();
        JsonNode session = body(mvc.perform(get("/api/ds/v1/session").header("Authorization", "Bearer " + token)).andReturn());
        assertThat(session.get("businessDate").asText()).isEqualTo("2026-11-25");
    }

    private String token(String login) throws Exception {
        return body(mvc.perform(post("/api/ds/v1/session/actions/demo-sign-in").contentType(MediaType.APPLICATION_JSON)
                .content("{\"login\":\"" + login + "\"}")).andReturn()).get("token").asText();
    }

    private JsonNode body(MvcResult r) throws Exception {
        assertThat(r.getResponse().getStatus()).as(r.getResponse().getContentAsString()).isEqualTo(200);
        return json.readTree(r.getResponse().getContentAsString());
    }
}
