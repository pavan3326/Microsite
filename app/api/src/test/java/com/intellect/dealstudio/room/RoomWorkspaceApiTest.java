package com.intellect.dealstudio.room;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import java.util.HashMap;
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

/**
 * The room pages kept as a workflow document (brand, hosting, documents, proposal, sandbox, capabilities), reached with
 * the same guest sign-in as the rest of the room and refused by the same screen policy. Merged 9 Dec 2026: these pages
 * came from the Replit build with their own sign-in; they now use the room's one guest session.
 */
@SpringBootTest(properties = "dealstudio.business-date=2027-01-11")
@AutoConfigureMockMvc
@Transactional
class RoomWorkspaceApiTest {

    static final String API = "/api/ds/v1";
    static final String ROOM = API + "/rooms/ROOM-1001";

    private final Map<String, String> guests = new HashMap<>();

    @Autowired
    MockMvc mvc;
    @Autowired
    ObjectMapper json;

    @Test
    void theWorkspacePagesUseTheRoomsOneGuestSignIn() throws Exception {
        JsonNode caps = call(get(ROOM + "/capabilities"), "harriet.cole", 200);
        assertThat(caps.get("domains").size()).isPositive();
        call(get(ROOM + "/brand"), null, 401);
    }

    @Test
    void theScreenPolicyDecidesWhoReadsAndWhoChanges() throws Exception {
        // The procurement lead has no brand page; the sponsor reads hosting but changes are the IT lead's.
        assertThat(call(get(ROOM + "/brand"), "martin.doyle", 403).at("/errors/0/code").asText()).isEqualTo("ACCESS-SCREEN");
        JsonNode readOnly = call(put(ROOM + "/infrastructure").header("If-Match", "\"1\"").contentType(MediaType.APPLICATION_JSON)
                .content(infra("uk-london")), "jonathan.reeve", 403);
        assertThat(readOnly.at("/errors/0/code").asText()).isEqualTo("ROOM-READ-ONLY");
        // Another room is not disclosed.
        call(get(API + "/rooms/ROOM-9999/brand"), "harriet.cole", 404);
    }

    @Test
    void brandSandboxNdaAndProposalChangesPersist() throws Exception {
        JsonNode brand = call(put(ROOM + "/brand").header("If-Match", "\"1\"").contentType(MediaType.APPLICATION_JSON)
                .content("{\"primaryColor\":\"#123456\",\"accentColor\":\"#ABCDEF\",\"paletteId\":\"custom\",\"logoText\":\"A&H\"}"),
                "harriet.cole", 200);
        assertThat(brand.get("version").asInt()).isEqualTo(2);
        assertThat(call(get(ROOM + "/brand"), "harriet.cole", 200).get("primaryColor").asText()).isEqualTo("#123456");

        JsonNode launched = call(post(ROOM + "/sandbox/actions/launch").contentType(MediaType.APPLICATION_JSON)
                .content("{\"roleId\":\"role-rm\"}"), "harriet.cole", 200);
        assertThat(launched.at("/lastLaunch/roleId").asText()).isEqualTo("role-rm");
        assertThat(launched.at("/lastLaunch/by").asText()).isEqualTo("Harriet Cole");

        call(post(ROOM + "/documents/DOC-SEC-01/actions/download"), "priyanka.shah", 403);
        JsonNode signed = call(post(ROOM + "/documents/nda/actions/accept").header("If-Match", "\"1\"")
                .contentType(MediaType.APPLICATION_JSON).content("{\"signerName\":\"Priyanka Shah\"}"), "priyanka.shah", 200);
        assertThat(signed.at("/nda/accepted").asBoolean()).isTrue();
        assertThat(call(post(ROOM + "/documents/DOC-SEC-01/actions/download"), "priyanka.shah", 200).get("id").asText())
                .isEqualTo("DOC-SEC-01");

        JsonNode changed = call(post(ROOM + "/proposal/actions/request-change").header("If-Match", "\"2\"")
                .contentType(MediaType.APPLICATION_JSON).content("{\"note\":\"Please clarify the data migration plan.\"}"),
                "jonathan.reeve", 200);
        assertThat(changed.get("status").asText()).isEqualTo("change_requested");
        JsonNode accepted = call(post(ROOM + "/proposal/actions/accept").header("If-Match", "\"3\"")
                .contentType(MediaType.APPLICATION_JSON).content("{\"note\":\"Approved for evaluation.\"}"), "jonathan.reeve", 200);
        assertThat(accepted.get("status").asText()).isEqualTo("accepted");
    }

    @Test
    void hostingChoicesRecalculateTheEstimate() throws Exception {
        JsonNode changed = call(put(ROOM + "/infrastructure").header("If-Match", "\"1\"").contentType(MediaType.APPLICATION_JSON)
                .content(infra("eu-frankfurt")), "priyanka.shah", 200);
        assertThat(changed.get("version").asInt()).isEqualTo(2);
        assertThat(changed.at("/estimate/residencyOk").asBoolean()).isFalse();
        assertThat(changed.at("/estimate/yearOneTotal").asInt()).isPositive();
    }

    // ------------------------------------------------------------------ helpers

    private static String infra(String region) {
        return "{\"hosting\":\"saas\",\"region\":\"" + region + "\",\"database\":\"managed-ha\",\"advisers\":200,"
                + "\"clients\":50000,\"resilience\":\"high-999\",\"environments\":\"prod-uat-sit\"}";
    }

    private String guest(String login) throws Exception {
        if (!guests.containsKey(login)) {
            MvcResult r = mvc.perform(post(API + "/guest-session/actions/demo-sign-in")
                    .contentType(MediaType.APPLICATION_JSON).content("{\"login\":\"" + login + "\"}")).andReturn();
            assertThat(r.getResponse().getStatus()).as("guest sign-in for " + login).isEqualTo(200);
            guests.put(login, json.readTree(r.getResponse().getContentAsString()).get("token").asText());
        }
        return guests.get(login);
    }

    private JsonNode call(MockHttpServletRequestBuilder req, String login, int status) throws Exception {
        if (login != null) {
            req.header("Authorization", "Bearer " + guest(login));
        }
        MvcResult r = mvc.perform(req).andReturn();
        String body = r.getResponse().getContentAsString();
        assertThat(r.getResponse().getStatus()).as(body).isEqualTo(status);
        return body.isEmpty() ? json.nullNode() : json.readTree(body);
    }
}
