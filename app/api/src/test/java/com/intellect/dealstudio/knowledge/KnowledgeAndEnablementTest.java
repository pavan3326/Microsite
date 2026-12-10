package com.intellect.dealstudio.knowledge;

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
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;

/** Integration tests for Task #13: Knowledge Studio (DS-KNW-01..14), Sandbox Mapping/Dev Kit, Enablement & Partner Portal. */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("local")
class KnowledgeAndEnablementTest {
    private static final TypeReference<Map<String, Object>> MAP = new TypeReference<>() { };

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired JdbcTemplate jdbc;

    @BeforeEach
    void clean() {
        // Knowledge and enablement both moved to their own tables on 9 Dec 2026, so we put both back to the
        // demo rows. The document delete stays for the areas still on DS_WF_DOCUMENT.
        jdbc.update("DELETE FROM DS_WF_DOCUMENT");
        KnowledgeDaoTest.resetKnowledge(jdbc);
        com.intellect.dealstudio.enablement.EnablementPartnerTestData.reset(jdbc);
    }

    @Test
    void knowledgeOverviewEnforcesScreenAllowlistAndPerScreenDataIsolation() throws Exception {
        String bid = bearer("tom.hale");
        String sel = bearer("sam.okafor");
        String tec = bearer("li.wei");

        // Non-DS-KNW-* screenId must be rejected (prevents cross-screen bypass)
        mvc.perform(get("/api/ds/v1/knowledge/overview?screenId=DS-PTR-01")
                .header("Authorization", sel)).andExpect(status().isUnprocessableEntity());
        mvc.perform(get("/api/ds/v1/knowledge/overview?screenId=DS-SBX-04")
                .header("Authorization", sel)).andExpect(status().isUnprocessableEntity());

        // BID on DS-KNW-01 receives annexures ONLY, not performance/proofs/bidPromotions
        Map<String, Object> knw01 = read(mvc.perform(get("/api/ds/v1/knowledge/overview?screenId=DS-KNW-01")
                .header("Authorization", bid)).andExpect(status().isOk()).andReturn());
        assertThat((List<?>) knw01.get("annexures")).isNotEmpty();
        assertThat((List<?>) knw01.get("performance")).isEmpty();
        assertThat((List<?>) knw01.get("proofs")).isEmpty();
        assertThat((List<?>) knw01.get("bidPromotions")).isEmpty();

        // BID cannot write annexures (CED only)
        mvc.perform(post("/api/ds/v1/knowledge/annexures")
                .header("Authorization", bid)
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("title", "Unauthorised", "category", "Profile"))))
                .andExpect(status().isForbidden());

        // TEC can write to Answer & Security Library (DS-KNW-06)
        Map<String, Object> added = read(mvc.perform(post("/api/ds/v1/knowledge/answers")
                .header("Authorization", tec)
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("topic", "Zero-Trust mTLS", "category", "Security", "canonicalText", "All service-to-service traffic uses mTLS 1.3."))))
                .andExpect(status().isCreated()).andReturn());
        assertThat(added.get("topic")).isEqualTo("Zero-Trust mTLS");
    }

    @Test
    void enablementPartnerAndSandboxEndpointsEnforceRolesAndPersist() throws Exception {
        String sel = bearer("sam.okafor");
        String fnl = bearer("asha.rao");

        // DS-ENB-01 readable by SEL; SEL cannot publish (ENB only)
        Map<String, Object> hub = read(mvc.perform(get("/api/ds/v1/studio-ext/enablement/hub")
                .header("Authorization", sel)).andExpect(status().isOk()).andReturn());
        assertThat((List<?>) hub.get("items")).isNotEmpty();
        mvc.perform(post("/api/ds/v1/studio-ext/enablement/hub")
                .header("Authorization", sel)
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("title", "Blocked", "summary", "Not ENB"))))
                .andExpect(status().isForbidden());

        // DS-ENB-02 SEL can create a practice room
        Map<String, Object> practice = read(mvc.perform(post("/api/ds/v1/studio-ext/enablement/practice-rooms")
                .header("Authorization", sel)
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("scenario", "UK Wealth Discovery Dry Run", "focus", "Pricing objections"))))
                .andExpect(status().isCreated()).andReturn());
        assertThat(practice.get("prospectVisible")).isEqualTo(false);

        // DS-PTR-01 FNL cannot approve partner deals; SEL can approve
        mvc.perform(post("/api/ds/v1/studio-ext/partner/deals/PTR-1/actions/approve")
                .header("Authorization", fnl).header("If-Match", "\"1\""))
                .andExpect(status().isForbidden());
        Map<String, Object> approved = read(mvc.perform(post("/api/ds/v1/studio-ext/partner/deals/PTR-1/actions/approve")
                .header("Authorization", sel).header("If-Match", "\"1\""))
                .andExpect(status().isOk()).andReturn());
        assertThat(approved.get("status")).isEqualTo("approved");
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
