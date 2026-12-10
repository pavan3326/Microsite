package com.intellect.dealstudio.admin;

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

/** Integration tests for Task #14: Admin, RBAC Governance & Audit Console (DS-ADM-01..11). */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("local")
class AdminGovernanceTest {
    private static final TypeReference<Map<String, Object>> MAP = new TypeReference<>() { };

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired JdbcTemplate jdbc;

    @BeforeEach
    void clean() {
        // The console moved to its own tables on 9 Dec 2026, so we put those back to the demo rows.
        AdminGovernanceTestData.reset(jdbc);
    }

    @Test
    void adminOverviewEnforcesScreenAllowlistAndPerScreenIsolation() throws Exception {
        String bid = bearer("tom.hale");
        String com = bearer("sofia.costa");
        String sel = bearer("sam.okafor");

        // Non-DS-ADM-* screenId rejected with 422
        mvc.perform(get("/api/ds/v1/admin/overview?screenId=DS-SEL-01")
                .header("Authorization", sel)).andExpect(status().isUnprocessableEntity());

        // BID on DS-ADM-09 receives scales ONLY (no users, releases, or auditEntries)
        Map<String, Object> adm09 = read(mvc.perform(get("/api/ds/v1/admin/overview?screenId=DS-ADM-09")
                .header("Authorization", bid)).andExpect(status().isOk()).andReturn());
        assertThat((List<?>) adm09.get("scales")).isNotEmpty();
        assertThat((List<?>) adm09.get("users")).isEmpty();
        assertThat((List<?>) adm09.get("auditEntries")).isEmpty();
        assertThat((List<?>) adm09.get("releases")).isEmpty();

        // COM on DS-ADM-04 receives approvalChains ONLY
        Map<String, Object> adm04 = read(mvc.perform(get("/api/ds/v1/admin/overview?screenId=DS-ADM-04")
                .header("Authorization", com)).andExpect(status().isOk()).andReturn());
        assertThat((List<?>) adm04.get("approvalChains")).isNotEmpty();
        assertThat((List<?>) adm04.get("users")).isEmpty();

        // BID cannot create a scale (SOP only) or grant roles (ADM only)
        mvc.perform(post("/api/ds/v1/admin/scales")
                .header("Authorization", bid)
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("bankName", "Blocked", "codes", "S/N", "commercialRule", "None"))))
                .andExpect(status().isForbidden());
        mvc.perform(post("/api/ds/v1/admin/users/grants")
                .header("Authorization", bid)
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("login", "x", "displayName", "X", "roleCode", "ADM"))))
                .andExpect(status().isForbidden());

        // COM can confirm commercial money rules on DS-ADM-09
        Map<String, Object> confirmed = read(mvc.perform(post("/api/ds/v1/admin/scales/SCL-1/actions/confirm-money")
                .header("Authorization", com).header("If-Match", "\"1\""))
                .andExpect(status().isOk()).andReturn());
        assertThat(confirmed.get("moneyConfirmed")).isEqualTo(true);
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
