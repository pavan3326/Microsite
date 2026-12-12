package com.intellect.dealstudio.engagement;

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

/**
 * DEF-004 (11-Dec-2026).
 *
 * <p>Bad input: GET /engagements/client-milestones?orgId=1001 answered 500 because a missing required parameter
 * reached the catch-all handler. A missing or wrongly typed request parameter is now 400 (VAL-REQ / VAL-FMT) on every
 * endpoint. No orgId mode was added: oppRef stays required.
 *
 * <p>Isolation: clientShareableMilestones must return only CLIENT_SHAREABLE engagements and outcomes, only for the
 * requested opportunity, never INTERNAL or RESTRICTED ones.
 */
@SpringBootTest(properties = "dealstudio.business-date=2027-01-11")
@AutoConfigureMockMvc
@Transactional
class ClientMilestonesApiTest {

    static final String MILESTONES = "/api/ds/v1/engagements/client-milestones";

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired JdbcClient jdbc;

    // ------------------------------------------------------------------ bad input is 400, not 500

    @Test
    void aMissingRequiredParameterIs400NamingIt() throws Exception {
        String sam = staff("sam.okafor");
        JsonNode orgOnly = call(get(MILESTONES + "?orgId=1001"), sam, 400);
        assertThat(orgOnly.at("/errors/0/code").asText()).isEqualTo("VAL-REQ");
        assertThat(orgOnly.at("/errors/0/field").asText()).isEqualTo("oppRef");
        assertThat(orgOnly.get("detail").asText()).doesNotContain("Exception");
        assertThat(call(get(MILESTONES), sam, 400).at("/errors/0/code").asText()).isEqualTo("VAL-REQ");
    }

    @Test
    void aWronglyTypedParameterIs400OnAnyEndpoint() throws Exception {
        JsonNode bad = call(get("/api/ds/v1/signals?orgId=not-a-number"), staff("sam.okafor"), 400);
        assertThat(bad.at("/errors/0/code").asText()).isEqualTo("VAL-FMT");
        assertThat(bad.at("/errors/0/field").asText()).isEqualTo("orgId");
    }

    // ------------------------------------------------------------------ published-only isolation

    @Test
    void onlyClientShareableItemsOfTheRequestedOpportunityAreReturned() throws Exception {
        long orgId = jdbc.sql("SELECT ORG_ID FROM DS_ORG_ORGANISATION WHERE ORG_REF = 'ORG-AH-2027'").query(Long.class).single();
        // A RESTRICTED engagement on the same opportunity, and an INTERNAL one: neither may appear.
        long restricted = engagement(orgId, "ENG-T-RESTR", "Restricted pricing war-room", "RESTRICTED", "OPP-2027-014");
        long internal = engagement(orgId, "ENG-T-INT", "Internal bid strategy review", "INTERNAL", "OPP-2027-014");
        // A client-shareable engagement that belongs to a different opportunity only.
        engagement(orgId, "ENG-T-OTHER", "Other opportunity workshop", "CLIENT_SHAREABLE", "OPP-2027-019");
        // An INTERNAL outcome on a client-shareable engagement (ENG-AH-002) must be filtered out of its outcomes.
        long eng002 = jdbc.sql("SELECT ENG_ID FROM DS_ENG_RECORD WHERE ENG_REF = 'ENG-AH-002'").query(Long.class).single();
        outcome(eng002, "Internal margin note for this deal", "INTERNAL");
        outcome(restricted, "Restricted follow-up", "CLIENT_SHAREABLE");
        outcome(internal, "Internal follow-up", "CLIENT_SHAREABLE");

        JsonNode items = call(get(MILESTONES + "?oppRef=OPP-2027-014"), staff("sam.okafor"), 200);
        List<String> refs = new ArrayList<>();
        items.forEach(i -> refs.add(i.get("ref").asText()));
        // V246 seeds ENG-AH-001 INTERNAL, ENG-AH-002 and ENG-AH-003 CLIENT_SHAREABLE on OPP-2027-014.
        assertThat(refs).containsExactly("ENG-AH-002", "ENG-AH-003");

        String text = items.toString();
        assertThat(text).doesNotContain("Restricted", "Internal bid strategy", "Internal margin note",
                "Other opportunity workshop", "ENG-AH-001");
        items.forEach(i -> i.get("outcomes").forEach(o ->
                assertThat(o.get("visibility").asText()).isEqualTo("CLIENT_SHAREABLE")));

        JsonNode other = call(get(MILESTONES + "?oppRef=OPP-2027-019"), staff("sam.okafor"), 200);
        assertThat(other).hasSize(1);
        assertThat(other.get(0).get("ref").asText()).isEqualTo("ENG-T-OTHER");

        assertThat(call(get(MILESTONES + "?oppRef=OPP-DOES-NOT-EXIST"), staff("sam.okafor"), 200)).isEmpty();
    }

    // ------------------------------------------------------------------ helpers

    private long engagement(long orgId, String ref, String title, String confidentiality, String oppRef) {
        jdbc.sql("""
                INSERT INTO DS_ENG_RECORD (ENG_REF, ORG_ID, TYPE_CODE, TITLE, STATUS, OWNER_TEAM, OWNER_LOGIN,
                                           CURRENT_PLANNED_AT, CONFIDENTIALITY, CREATED_BY, UPDATED_BY)
                VALUES (:ref, :org, 'WKSP_FUNCTIONAL', :title, 'SCHEDULED', 'PRESALES', 'asha.rao',
                        TIMESTAMP '2026-12-20 10:00:00', :conf, 'test', 'test')""")
                .param("ref", ref).param("org", orgId).param("title", title).param("conf", confidentiality).update();
        long id = jdbc.sql("SELECT ENG_ID FROM DS_ENG_RECORD WHERE ENG_REF = :ref").param("ref", ref).query(Long.class).single();
        jdbc.sql("INSERT INTO DS_ENG_OPPORTUNITY (ENG_ID, OPP_REF, VISIBILITY_SCOPE) VALUES (:id, :opp, :conf)")
                .param("id", id).param("opp", oppRef).param("conf", confidentiality).update();
        return id;
    }

    private void outcome(long engId, String summary, String visibility) {
        jdbc.sql("""
                INSERT INTO DS_ENG_OUTCOME (ENG_ID, OUTCOME_KIND, SUMMARY, OWNER_LOGIN, STATUS, VISIBILITY, CREATED_BY)
                VALUES (:id, 'ACTION', :summary, 'asha.rao', 'OPEN', :vis, 'test')""")
                .param("id", engId).param("summary", summary).param("vis", visibility).update();
    }

    private JsonNode call(MockHttpServletRequestBuilder req, String token, int status) throws Exception {
        MvcResult r = mvc.perform(req.header("Authorization", "Bearer " + token)).andReturn();
        String body = r.getResponse().getContentAsString();
        assertThat(r.getResponse().getStatus()).as(body).isEqualTo(status);
        return json.readTree(body);
    }

    private String staff(String login) throws Exception {
        MvcResult r = mvc.perform(post("/api/ds/v1/session/actions/demo-sign-in")
                .contentType(MediaType.APPLICATION_JSON).content("{\"login\":\"" + login + "\"}")).andReturn();
        assertThat(r.getResponse().getStatus()).as("staff sign-in for " + login).isEqualTo(200);
        return json.readTree(r.getResponse().getContentAsString()).get("token").asText();
    }
}
