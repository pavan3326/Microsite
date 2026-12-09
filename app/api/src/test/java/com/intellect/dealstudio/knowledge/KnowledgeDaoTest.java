package com.intellect.dealstudio.knowledge;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.List;
import java.util.Map;

import javax.sql.DataSource;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.core.io.ClassPathResource;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.intellect.dealstudio.knowledge.KnowledgeDao.Kind;

/**
 * The Knowledge Studio tables (V190, demo rows V191), 9 Dec 2026. Reads give back the records the screens saw from the
 * old JSON document; writes through the service land in the tables and read back through a fresh DAO query.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("local")
class KnowledgeDaoTest {
    private static final List<String> TABLES = List.of("DS_KNW_ANNEXURE", "DS_KNW_UPLOAD", "DS_KNW_RELEASE_DIFF",
            "DS_KNW_JOURNEY", "DS_KNW_FEATURE", "DS_KNW_ANSWER", "DS_KNW_PROOF", "DS_KNW_COLLATERAL", "DS_KNW_TEMPLATE",
            "DS_KNW_REGIONAL_MEMBER", "DS_KNW_READINESS", "DS_KNW_HEALTH_ISSUE", "DS_KNW_BID_PROMOTION",
            "DS_KNW_PERFORMANCE");
    private static final String WEALTH = "iGCB / Wealth";
    private static final String LIQUIDITY = "iGTB / Corporate Liquidity";

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired JdbcTemplate jdbc;
    @Autowired JdbcClient client;
    @Autowired KnowledgeDao dao;

    /** Empties the knowledge tables and loads the demo rows again, exactly as the demo migration does. */
    static void resetKnowledge(JdbcTemplate jdbc) {
        TABLES.forEach(t -> jdbc.update("DELETE FROM " + t));
        DataSource ds = jdbc.getDataSource();
        ResourceDatabasePopulator seed = new ResourceDatabasePopulator(
                new ClassPathResource("db/migration/demo/V191__demo_knowledge.sql"));
        seed.setSqlScriptEncoding("UTF-8");
        seed.execute(ds);
    }

    @BeforeEach
    void reset() {
        resetKnowledge(jdbc);
    }

    @Test
    void demoRowsReadAsTheOldDocumentShowedThem() {
        List<Map<String, Object>> annexures = dao.list(Kind.ANNEXURE, null);
        assertThat(annexures).extracting(m -> m.get("id")).containsExactly("ANX-1", "ANX-2");
        assertThat(annexures.get(0)).containsExactly(
                Map.entry("id", "ANX-1"), Map.entry("version", 1),
                Map.entry("title", "Intellect Design Arena Corporate Profile 2027"), Map.entry("category", "Company Profile"),
                Map.entry("validUntil", "2027-12-31"), Map.entry("owner", "Elena Novak"),
                Map.entry("updatedAt", "2027-01-05T09:00:00Z"), Map.entry("status", "current"));
        assertThat(dao.list(Kind.UPLOAD, LIQUIDITY).get(0).get("fileName")).isEqualTo("iGTB---Corporate-Liquidity-Template.xlsx");
        assertThat(dao.list(Kind.PROOF, WEALTH).get(0).get("headline")).isEqualTo("42% faster RM onboarding and \u00a314B migrated in 18 weeks.");
        assertThat(dao.list(Kind.RELEASE_DIFF, WEALTH).get(0)).doesNotContainKey("approvedBy");
        assertThat(dao.list(Kind.PERFORMANCE, WEALTH).get(0)).doesNotContainKey("version").containsEntry("winRatePct", 68);
        assertThat(dao.list(Kind.REGIONAL_MEMBER, WEALTH).get(0)).containsEntry("active", true);
        assertThat(dao.readiness(WEALTH).orElseThrow()).containsEntry("version", 1).containsEntry("publishedTag", "v2027.1")
                .doesNotContainKey("publishedBy");
    }

    @Test
    void writesThroughTheServicePersistAndReadBackFromTheTables() throws Exception {
        String ced = bearer("grace.lindqvist");
        String plp = bearer("samuel.osei");

        Map<String, Object> journey = post("/api/ds/v1/knowledge/journeys", LIQUIDITY, ced, null,
                Map.of("name", "Cash Pooling Set-up", "outcome", "Pool 40 entities in a week."), 201);
        assertThat(journey.get("id")).isEqualTo("JRN-3");

        // A fresh query on the table, not the service: the row is there with what the API returned.
        Map<String, Object> row = client.sql("""
                SELECT ITEM_REF, JOURNEY_NAME, OPP_TYPE, STATUS, CHANGED_BY_NAME, SORT_ORDER, VERSION_NO
                  FROM DS_KNW_JOURNEY WHERE PRODUCT_LINE = :line AND ITEM_REF = 'JRN-3'""")
                .param("line", LIQUIDITY).query().singleRow();
        assertThat(row).containsEntry("JOURNEY_NAME", "Cash Pooling Set-up").containsEntry("OPP_TYPE", "New Logo")
                .containsEntry("STATUS", "published").containsEntry("CHANGED_BY_NAME", "Grace Lindqvist");
        assertThat(((Number) row.get("SORT_ORDER")).intValue()).isZero();
        List<Map<String, Object>> journeys = dao.list(Kind.JOURNEY, LIQUIDITY);
        assertThat(journeys).extracting(m -> m.get("id")).containsExactly("JRN-3", "JRN-1", "JRN-2");
        assertThat(journeys.get(0)).isEqualTo(journey);
        // Other lines number their own items and do not see this one.
        assertThat(dao.list(Kind.JOURNEY, WEALTH)).extracting(m -> m.get("id")).containsExactly("JRN-1", "JRN-2");

        Map<String, Object> approved = post("/api/ds/v1/knowledge/release-diffs/DIF-1/actions/approve", LIQUIDITY,
                plp, "\"1\"", null, 200);
        assertThat(approved).containsEntry("version", 2).containsEntry("status", "approved");
        Map<String, Object> diff = client.sql("SELECT VERSION_NO, STATUS, APPROVED_BY_NAME FROM DS_KNW_RELEASE_DIFF WHERE PRODUCT_LINE = :line AND ITEM_REF = 'DIF-1'")
                .param("line", LIQUIDITY).query().singleRow();
        assertThat(((Number) diff.get("VERSION_NO")).intValue()).isEqualTo(2);
        assertThat(diff).containsEntry("STATUS", "approved").containsEntry("APPROVED_BY_NAME", "Samuel Osei");
        assertThat(dao.list(Kind.RELEASE_DIFF, LIQUIDITY).get(0)).isEqualTo(approved);
        // The same diff on another line is untouched.
        assertThat(dao.list(Kind.RELEASE_DIFF, WEALTH).get(0)).containsEntry("version", 1);
        // A writer holding the old version is refused at the table too.
        assertThat(dao.update(Kind.RELEASE_DIFF, LIQUIDITY, "DIF-1", 1, Map.of("status", "approved"), "test")).isFalse();

        Map<String, Object> promoted = post("/api/ds/v1/knowledge/promotions/PRM-1/actions/promote", WEALTH,
                ced, "\"1\"", null, 200);
        assertThat(promoted).containsEntry("status", "promoted").containsEntry("promotedBy", "Grace Lindqvist");
        Map<String, Object> answer = dao.list(Kind.ANSWER, WEALTH).get(0);
        assertThat(answer).containsEntry("id", "ANS-3").containsEntry("category", "Promoted from BID-2027-001");

        Map<String, Object> published = post("/api/ds/v1/knowledge/readiness/actions/publish", WEALTH,
                plp, "\"1\"", Map.of("note", "January release"), 200);
        assertThat(published).containsEntry("version", 2).containsEntry("publishedTag", "v2027.2");
        assertThat(dao.readiness(WEALTH).orElseThrow()).isEqualTo(published);
        assertThat(client.sql("SELECT COUNT(*) FROM DS_WF_DOCUMENT WHERE DOC_NAME = 'knowledge-studio'").query(Long.class).single()).isZero();
    }

    private Map<String, Object> post(String path, String line, String auth, String ifMatch, Map<String, Object> body, int expect) throws Exception {
        var req = post(path).param("productLine", line).header("Authorization", auth).contentType(MediaType.APPLICATION_JSON)
                .content(body == null ? "" : json.writeValueAsString(body));
        if (ifMatch != null) req = req.header("If-Match", ifMatch);
        String raw = mvc.perform(req).andExpect(status().is(expect)).andReturn().getResponse().getContentAsString();
        return json.readValue(raw, new TypeReference<>() { });
    }

    private org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder post(String url) {
        return org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post(url);
    }

    private String bearer(String login) throws Exception {
        String raw = mvc.perform(post("/api/ds/v1/session/actions/demo-sign-in").contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("login", login)))).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        return "Bearer " + json.readValue(raw, new TypeReference<Map<String, Object>>() { }).get("token");
    }
}
