package com.intellect.dealstudio.iam;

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
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

/** Session, sign-out, the deal team, configuration lists, the demo people and stable flag order. */
@SpringBootTest(properties = "dealstudio.jobs.enabled=false")
@AutoConfigureMockMvc
@Transactional
class SessionApiTest {

    static final String BID = "/api/ds/v1/bids/BID-2027-001";

    @Autowired
    private MockMvc mvc;
    @Autowired
    private ObjectMapper json;
    @Autowired
    private JdbcClient jdbc;

    @Test
    void signOutEndsTheSessionAndIsAudited() throws Exception {
        String t = token("asha.rao");
        assertThat(call(get("/api/ds/v1/session"), t).getResponse().getStatus()).isEqualTo(200);
        MvcResult out = call(post("/api/ds/v1/session/actions/sign-out"), t);
        assertThat(out.getResponse().getStatus()).isEqualTo(204);
        assertThat(out.getResponse().getContentAsString()).isEmpty();
        MvcResult after = call(get("/api/ds/v1/session"), t);
        assertThat(after.getResponse().getStatus()).isEqualTo(401);
        assertThat(json.readTree(after.getResponse().getContentAsString()).at("/errors/0/code").asText()).isEqualTo("AUTH-INVALID");
        assertThat(jdbc.sql("SELECT COUNT(*) FROM DS_AUD_EVENT WHERE ACTION = 'session.signed_out' AND ACTOR_LOGIN = 'asha.rao'")
                .query(Integer.class).single()).isEqualTo(1);
        assertThat(jdbc.sql("SELECT COUNT(*) FROM DS_IAM_SIGNED_OUT WHERE LOGIN = 'asha.rao'").query(Integer.class).single())
                .as("only the hash is kept").isEqualTo(1);
        // Signing in again gives a new session that works.
        assertThat(call(get("/api/ds/v1/session"), token("asha.rao")).getResponse().getStatus()).isEqualTo(200);
        assertThat(mvc.perform(post("/api/ds/v1/session/actions/sign-out")).andReturn().getResponse().getStatus()).isEqualTo(401);
    }

    @Test
    void theSessionSaysWhereEachRoleIsGrantedAndTheBusinessDate() throws Exception {
        JsonNode tom = ok(get("/api/ds/v1/session"), "tom.hale");
        assertThat(tom.at("/grants/0/role").asText()).isEqualTo("BID");
        assertThat(tom.at("/grants/0/scope/kind").asText()).isEqualTo("productLine");
        assertThat(tom.at("/grants/0/scope/code").asText()).isEqualTo("EMACH_WEALTH");
        assertThat(tom.at("/grants/0/scope/name").asText()).isEqualTo("eMACH.ai Wealth");
        assertThat(tom.at("/grants/0/scope/businessUnit").asText()).isEqualTo("WEALTH");
        assertThat(tom.get("businessDate").asText()).matches("\\d{4}-\\d{2}-\\d{2}");
        assertThat(ok(get("/api/ds/v1/session"), "sofia.costa").at("/grants/0/scope/kind").asText()).isEqualTo("businessUnit");
        assertThat(ok(get("/api/ds/v1/session"), "riya.shah").at("/grants/0/scope/kind").asText()).isEqualTo("global");
    }

    @Test
    void everyStaffPersonaHasADemoPersonWhoCanSignIn() throws Exception {
        List<String> logins = List.of("kenji.sato", "clara.novak", "omar.haddad", "grace.lindqvist", "samuel.osei",
                "nadia.rahman", "lucas.moreau", "aisha.bello", "ben.carter", "ivan.kowalski", "lena.varga", "paolo.ricci");
        List<String> roles = new ArrayList<>();
        for (String l : logins) {
            roles.add(ok(get("/api/ds/v1/session"), l).at("/roles/0").asText());
        }
        assertThat(roles).containsExactly("SIZ", "LEG", "PLA", "CED", "PLP", "CMO", "SBO", "RGO", "SOP", "OPS", "ENB", "MKT");
        JsonNode aisha = ok(get("/api/ds/v1/session"), "aisha.bello");
        assertThat(aisha.at("/grants/0/scope/kind").asText()).isEqualTo("region");
        assertThat(aisha.at("/grants/0/scope/name").asText()).isEqualTo("Middle East");
        // Every staff persona in the masters now has exactly one demo person whose first role it is.
        assertThat(jdbc.sql("""
                SELECT COUNT(DISTINCT g.ROLE_CODE) FROM DS_IAM_ROLE_GRANT g JOIN DS_IAM_USER u ON u.USER_ID = g.USER_ID
                  JOIN DS_IAM_ROLE r ON r.ROLE_CODE = g.ROLE_CODE WHERE u.SOURCE = 'DEMO' AND r.ROLE_KIND = 'STAFF'""")
                .query(Integer.class).single()).isEqualTo(22);
    }

    @Test
    void theDealTeamListsPeopleWithTheirBidRole() throws Exception {
        JsonNode team = ok(get(BID + "/team"), "tom.hale");
        assertThat(team.get("total").asInt()).isEqualTo(9); // V160 (slice-1 fix 1): the sizing engineer and legal join the deal team.
        JsonNode daniel = null;
        for (JsonNode p : team.get("items")) {
            if ("daniel.mensah".equals(p.get("login").asText())) {
                daniel = p;
            }
        }
        assertThat(daniel).isNotNull();
        assertThat(daniel.get("bidRole").asText()).isEqualTo("Product reviewer");
        assertThat(daniel.get("roles").toString()).isEqualTo("[\"FNL\",\"PRV\"]");
        assertThat(ok(get(BID + "/team"), "li.wei").get("total").asInt()).as("a meeting reader sees it too").isEqualTo(9);
        assertThat(ok(get(BID + "/team"), "elena.duarte").get("total").asInt()).isEqualTo(9);
        assertThat(code(fail(get(BID + "/team"), "noor.haddad", 403))).isEqualTo("ACCESS-OUT-OF-SCOPE");
        assertThat(code(fail(get(BID + "/team"), "casey.morgan", 403))).isEqualTo("ACCESS-NO-PERMISSION");
        assertThat(code(fail(get("/api/ds/v1/bids/NOPE/team"), "tom.hale", 404))).isEqualTo("NOT-FOUND");
    }

    @Test
    void aConfigurationListIsReadFromTheService() throws Exception {
        JsonNode types = ok(get("/api/ds/v1/lists/MEETING_TYPE"), "sam.okafor");
        assertThat(types.get("name").asText()).isEqualTo("Internal meeting types");
        List<String> codes = new ArrayList<>();
        types.get("values").forEach(v -> codes.add(v.get("code").asText()));
        assertThat(codes).contains("PRICING_REVIEW", "SOLUTION_REVIEW", "BID_KICK_OFF");
        assertThat(ok(get("/api/ds/v1/lists/MEETING_VISIBILITY"), "asha.rao").get("values")).hasSize(3);
        assertThat(code(fail(get("/api/ds/v1/lists/NOPE"), "asha.rao", 404))).isEqualTo("NOT-FOUND");
    }

    @Test
    void lineFlagsComeInTheSameSortedOrderEveryTime() throws Exception {
        JsonNode lines = ok(get(BID + "/lines"), "sofia.costa");
        int multi = 0;
        for (JsonNode l : lines.get("items")) {
            List<String> f = new ArrayList<>();
            l.path("flags").forEach(x -> f.add(x.asText()));
            assertThat(f).isSorted();
            multi += f.size() > 1 ? 1 : 0;
        }
        assertThat(multi).as("some lines carry more than one flag").isPositive();
    }

    // ------------------------------------------------------------------ helpers

    private String token(String login) throws Exception {
        MvcResult r = mvc.perform(post("/api/ds/v1/session/actions/demo-sign-in").contentType(MediaType.APPLICATION_JSON)
                .content("{\"login\":\"" + login + "\"}")).andReturn();
        assertThat(r.getResponse().getStatus()).as("demo sign-in for " + login).isEqualTo(200);
        return json.readTree(r.getResponse().getContentAsString()).get("token").asText();
    }

    private MvcResult call(MockHttpServletRequestBuilder req, String token) throws Exception {
        return mvc.perform(req.header("Authorization", "Bearer " + token)).andReturn();
    }

    private JsonNode ok(MockHttpServletRequestBuilder req, String login) throws Exception {
        MvcResult r = call(req, token(login));
        assertThat(r.getResponse().getStatus()).as(r.getResponse().getContentAsString()).isEqualTo(200);
        return json.readTree(r.getResponse().getContentAsString());
    }

    private JsonNode fail(MockHttpServletRequestBuilder req, String login, int status) throws Exception {
        MvcResult r = call(req, token(login));
        assertThat(r.getResponse().getStatus()).as(r.getResponse().getContentAsString()).isEqualTo(status);
        return json.readTree(r.getResponse().getContentAsString());
    }

    private static String code(JsonNode problem) {
        return problem.at("/errors/0/code").asText();
    }
}
