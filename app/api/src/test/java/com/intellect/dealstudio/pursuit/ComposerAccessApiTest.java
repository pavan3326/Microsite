package com.intellect.dealstudio.pursuit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import java.util.Map;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.intellect.dealstudio.iam.CallerService;

/**
 * DEF-003 and item 6 (11-Dec-2026).
 *
 * <p>DEF-003: GET /rooms/templates and POST /rooms/{roomId}/compose-editorial sit under the guest /rooms/** prefix, so
 * the staff interceptor skipped them and every staff persona got 403. They now get the staff caller on exactly those
 * two paths and follow the screen policy: templates for DS-STU-01/02 (SEL, FAP), compose for DS-STU-02 WORK (SEL only).
 * Guest and anonymous callers are 401, and the guest concierge still refuses staff tokens.
 *
 * <p>Item 6: compose-editorial takes the opportunity from the room record, never a hard-coded OPP-2027-014; a room
 * without an opportunity is 400, and a body oppRef that is not the room's own is 400.
 */
@SpringBootTest(properties = "dealstudio.business-date=2027-01-11")
@AutoConfigureMockMvc
@Transactional
class ComposerAccessApiTest {

    static final String API = "/api/ds/v1";
    static final String TEMPLATES = API + "/rooms/templates";
    static final String COMPOSE_AH = API + "/rooms/RM-AH-2027/compose-editorial";

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired PursuitService pursuit;
    @Autowired CallerService callers;

    // ------------------------------------------------------------------ DEF-003: who may call

    @Test
    void theSalesLeadListsTemplatesAndComposesTheirRoom() throws Exception {
        JsonNode templates = call(get(TEMPLATES), bearer(staff("sam.okafor")), 200);
        assertThat(templates.isArray()).isTrue();
        assertThat(templates).hasSize(4);

        JsonNode draft = call(json(post(COMPOSE_AH), Map.of("templateCode", "EXECUTIVE_TRANSFORMATION")),
                bearer(staff("sam.okafor")), 200);
        assertThat(draft.get("roomId").asText()).isEqualTo("RM-AH-2027");
        assertThat(draft.get("sections")).hasSize(8);
        assertThat(draft.get("requiresHumanApprovalBeforePublish").asBoolean()).isTrue();
    }

    @Test
    void theApproverMayReadTemplatesButNotCompose() throws Exception {
        // DS-STU-02 gives FAP REVIEW, not WORK: they see the list, composing is the Sales lead's job.
        call(get(TEMPLATES), bearer(staff("jordan.lee")), 200);
        JsonNode refused = call(json(post(COMPOSE_AH), Map.of()), bearer(staff("jordan.lee")), 403);
        assertThat(code(refused)).isEqualTo("ACCESS-ROLE");
    }

    @Test
    void staffWithoutTheRoomAuthoringScreensAreRefused() throws Exception {
        // Commercial (COM) and Admin (ADM) hold neither DS-STU-01 nor DS-STU-02 in the screen policy.
        for (String login : new String[] {"sofia.costa", "casey.morgan"}) {
            assertThat(call(get(TEMPLATES), bearer(staff(login)), 403).get("status").asInt()).isEqualTo(403);
            assertThat(call(json(post(COMPOSE_AH), Map.of()), bearer(staff(login)), 403).get("status").asInt()).isEqualTo(403);
        }
    }

    @Test
    void guestTokensAndNoTokenGet401OnTheStaffRoomPaths() throws Exception {
        String guest = bearer(guest("harriet.cole"));
        call(get(TEMPLATES), guest, 401);
        call(json(post(COMPOSE_AH), Map.of()), guest, 401);
        call(get(TEMPLATES), null, 401);
        call(json(post(COMPOSE_AH), Map.of()), null, 401);
    }

    @Test
    void theGuestRoutesStayGuestOnly() throws Exception {
        // The narrow staff matcher must not open any guest page to staff, nor close it to guests.
        call(json(post(API + "/rooms/ROOM-1001/concierge/ask"), Map.of("question", "What is shared here?")),
                bearer(staff("sam.okafor")), 401);
        call(get(API + "/rooms/ROOM-1001"), bearer(staff("sam.okafor")), 401);
        call(get(API + "/rooms/ROOM-1001"), bearer(guest("harriet.cole")), 200);
        call(json(post(API + "/rooms/ROOM-1001/concierge/ask"), Map.of("question", "What is shared here?")),
                bearer(guest("harriet.cole")), 200);
    }

    // ------------------------------------------------------------------ item 6: the opportunity comes from the room

    @Test
    void theOpportunityIsTakenFromEachRoomNotADefault() throws Exception {
        String sam = bearer(staff("sam.okafor"));
        assertThat(call(json(post(COMPOSE_AH), Map.of()), sam, 200).get("oppRef").asText()).isEqualTo("OPP-2027-014");
        // RM-MW-2027 is linked to OPP-2027-019 by V232; before the fix it would have been composed from OPP-2027-014.
        assertThat(call(json(post(API + "/rooms/RM-MW-2027/compose-editorial"), Map.of()), sam, 200).get("oppRef").asText())
                .isEqualTo("OPP-2027-019");
        // No body at all behaves the same.
        assertThat(call(post(COMPOSE_AH), sam, 200).get("oppRef").asText()).isEqualTo("OPP-2027-014");
    }

    @Test
    void aRoomWithNoOpportunityIs400() throws Exception {
        Map<String, Object> created = pursuit.createRoom(callers.load("sam.okafor"), "compose-no-opp-0001", Map.of(
                "accountName", "Orphan Private Bank",
                "websiteUrl", "https://orphan.example",
                "templateId", "tpl-uk-private-wealth",
                "engagementType", "new-logo",
                "expiryDays", 30,
                "primaryColor", "#1B4332",
                "accentColor", "#BF9659"));
        String roomId = String.valueOf(created.get("id"));
        JsonNode refused = call(json(post(API + "/rooms/" + roomId + "/compose-editorial"), Map.of()),
                bearer(staff("sam.okafor")), 400);
        assertThat(code(refused)).isEqualTo("VAL-REQ");
        assertThat(refused.at("/errors/0/field").asText()).isEqualTo("oppRef");
    }

    @Test
    void anotherOpportunitysRefInTheBodyIs400() throws Exception {
        JsonNode refused = call(json(post(COMPOSE_AH), Map.of("oppRef", "OPP-2027-019")), bearer(staff("sam.okafor")), 400);
        assertThat(code(refused)).isEqualTo("VAL-FMT");
        // The room's own ref in the body is accepted.
        call(json(post(COMPOSE_AH), Map.of("oppRef", "OPP-2027-014")), bearer(staff("sam.okafor")), 200);
    }

    @Test
    void anUnknownRoomIs404() throws Exception {
        call(json(post(API + "/rooms/RM-NOPE-0000/compose-editorial"), Map.of()), bearer(staff("sam.okafor")), 404);
    }

    // ------------------------------------------------------------------ helpers

    private MockHttpServletRequestBuilder json(MockHttpServletRequestBuilder req, Object body) throws Exception {
        return req.contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(body));
    }

    private JsonNode call(MockHttpServletRequestBuilder req, String authorization, int status) throws Exception {
        if (authorization != null) req.header("Authorization", authorization);
        MvcResult r = mvc.perform(req).andReturn();
        String body = r.getResponse().getContentAsString();
        assertThat(r.getResponse().getStatus()).as(body).isEqualTo(status);
        return body.isEmpty() ? json.createObjectNode() : json.readTree(body);
    }

    private static String bearer(String token) {
        return "Bearer " + token;
    }

    private static String code(JsonNode problem) {
        return problem.at("/errors/0/code").asText();
    }

    private String staff(String login) throws Exception {
        return token(API + "/session/actions/demo-sign-in", login);
    }

    private String guest(String login) throws Exception {
        return token(API + "/guest-session/actions/demo-sign-in", login);
    }

    private String token(String path, String login) throws Exception {
        MvcResult r = mvc.perform(post(path).contentType(MediaType.APPLICATION_JSON)
                .content("{\"login\":\"" + login + "\"}")).andReturn();
        assertThat(r.getResponse().getStatus()).as("sign-in for " + login).isEqualTo(200);
        return json.readTree(r.getResponse().getContentAsString()).get("token").asText();
    }
}
